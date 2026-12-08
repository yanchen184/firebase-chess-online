import { describe, expect, it } from 'vitest';
import { createLobbyVerifier } from '../src/lobbyTicket.js';
import { SESSION_TTL_MS, createHub } from '../src/hub.js';
import worker, { ChessHub, handleApi } from '../src/worker.js';
import { ISSUER, claims, createSigner } from './tickets.js';

const SITE = 'https://chess.test';
const signer = await createSigner();
const verify = createLobbyVerifier({ origin: ISSUER, fetcher: async () => ({ ok: true, json: async () => ({ keys: [signer.jwk] }) }) });

function memoryStorage() {
  const data = new Map();
  let alarm = null;
  return {
    data,
    get: async (key) => structuredClone(data.get(key)),
    put: async (key, value) => void data.set(key, structuredClone(value)),
    delete: async (key) => data.delete(key),
    list: async ({ prefix }) => new Map([...data].filter(([key]) => key.startsWith(prefix)).map(([k, v]) => [k, structuredClone(v)])),
    getAlarm: async () => alarm,
    setAlarm: async (at) => void (alarm = at),
  };
}

class FakeSocket {
  constructor() {
    this.sent = [];
    this.attachment = null;
    this.closed = null;
  }
  send(text) {
    this.sent.push(JSON.parse(text));
  }
  close(code) {
    this.closed = code;
  }
  serializeAttachment(value) {
    this.attachment = structuredClone(value);
  }
  deserializeAttachment() {
    return structuredClone(this.attachment);
  }
}

/** 與正式環境相同的路徑：Worker → Durable Object 存根 → ChessHub。 */
function setup() {
  const storage = memoryStorage();
  const sockets = [];
  const state = {
    storage,
    blockConcurrencyWhile: (fn) => fn(),
    getWebSockets: () => sockets,
    acceptWebSocket: (ws) => sockets.push(ws),
  };
  const hub = new ChessHub(state);
  const env = {
    ALLOWED_ORIGINS: SITE,
    ASSETS: { fetch: async () => new Response('asset') },
    HUB: { idFromName: (name) => name, get: () => ({ fetch: (request) => hub.fetch(request) }) },
  };
  const call = async (path, { token, method = 'GET', body, origin = SITE } = {}) => {
    const headers = {};
    if (origin) headers.origin = origin;
    if (token) headers.authorization = `Bearer ${token}`;
    const init = { method, headers };
    if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
    const response = await handleApi(new Request(`${SITE}${path}`, init), env, { verify });
    return { status: response.status, body: await response.json() };
  };
  const login = async (sub, name) => (await call('/api/session', { method: 'POST', token: await signer.sign(claims({ sub, name })) })).body;
  /** 模擬一條已登入的 WebSocket 連線。 */
  const connect = async (token) => {
    const ws = new FakeSocket();
    ws.serializeAttachment({ player: null, watching: null });
    sockets.push(ws);
    await hub.webSocketMessage(ws, JSON.stringify({ type: 'auth', token }));
    return ws;
  };
  return { env, hub, storage, call, login, connect, sockets };
}

const post = (call, path, token, body = {}) => call(path, { token, method: 'POST', body });

describe('登入', () => {
  it('大廳票證換 session：身分來自票證，同一張票不能再用', async () => {
    const { call } = setup();
    const ticket = await signer.sign(claims({ sub: 'alice', name: '愛麗絲' }));
    const first = await call('/api/session', { method: 'POST', token: ticket });
    expect(first.status).toBe(200);
    expect(first.body.player).toEqual({ uid: 'alice', displayName: '愛麗絲' });
    expect(first.body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const again = await call('/api/session', { method: 'POST', token: ticket });
    expect(again).toEqual({ status: 401, body: { error: '票證已使用過' } });
    expect((await call('/api/me', { token: first.body.token })).body.player.uid).toBe('alice');
  });

  it('缺票、別款遊戲的票、過期票、偽造簽章都拒絕', async () => {
    const { call } = setup();
    expect((await call('/api/session', { method: 'POST' })).status).toBe(401);
    const other = await signer.sign(claims({ aud: 'spire' }));
    expect((await call('/api/session', { method: 'POST', token: other })).status).toBe(401);
    const expired = await signer.sign(claims({ exp: Math.floor(Date.now() / 1000) - 3600 }));
    expect((await call('/api/session', { method: 'POST', token: expired })).status).toBe(401);
    const forger = await createSigner();
    expect((await call('/api/session', { method: 'POST', token: await forger.sign(claims()) })).status).toBe(401);
  });

  it('沒有 session、錯的 session、登出後的 session 都回 401', async () => {
    const { call, login } = setup();
    expect((await call('/api/me')).status).toBe(401);
    expect((await call('/api/me', { token: 'nope' })).status).toBe(401);
    const { token } = await login('alice', '愛麗絲');
    expect((await post(call, '/api/logout', token)).status).toBe(200);
    expect((await call('/api/me', { token })).status).toBe(401);
  });

  it('拒絕其他網站來源，不帶來源的請求照常處理', async () => {
    const { call, login } = setup();
    const { token } = await login('alice', '愛麗絲');
    expect((await call('/api/me', { token, origin: 'https://evil.test' })).status).toBe(403);
    expect((await call('/api/me', { token, origin: null })).status).toBe(200);
  });

  it('非 /api/ 路徑交給靜態檔', async () => {
    const { env } = setup();
    expect(await (await worker.fetch(new Request(`${SITE}/`), env)).text()).toBe('asset');
  });
});

describe('對局', () => {
  async function startGame(ctx, gameType = 'chess') {
    const alice = await ctx.login('alice', '愛麗絲');
    const bob = await ctx.login('bob', '鮑伯');
    const created = await post(ctx.call, '/api/games', alice.token, { gameType, opponent: 'bob' });
    expect(created.status).toBe(201);
    const joined = await post(ctx.call, `/api/games/${created.body.game.id}/join`, bob.token);
    expect(joined.status).toBe(200);
    return { alice, bob, id: created.body.game.id };
  }

  it('建局時受邀者名稱用對方登入過的大廳顯示名稱，沒登入過顯示對手', async () => {
    const ctx = setup();
    const alice = await ctx.login('alice', '愛麗絲');
    await ctx.login('bob', '鮑伯');
    const known = await post(ctx.call, '/api/games', alice.token, { gameType: 'chess', opponent: 'bob' });
    expect(known.body.game).toMatchObject({ black: '鮑伯', blackPlayer: { displayName: '鮑伯' } });
    const unknown = await post(ctx.call, '/api/games', alice.token, { gameType: '1a2b', opponent: 'carol' });
    expect(unknown.body.game.player2).toEqual({ uid: null, displayName: '對手' });
  });

  it('兩人下到將死：列表、棋步、系統訊息與聊天都由伺服器寫入', async () => {
    const ctx = setup();
    const { alice, bob, id } = await startGame(ctx);
    expect((await ctx.call('/api/games', { token: bob.token })).body.games.map((game) => game.id)).toEqual([id]);

    const moves = [[alice, 'f2', 'f3'], [bob, 'e7', 'e5'], [alice, 'g2', 'g4'], [bob, 'd8', 'h4']];
    for (const [player, from, to] of moves) {
      expect((await post(ctx.call, `/api/games/${id}/move`, player.token, { from, to })).status).toBe(200);
    }
    await post(ctx.call, `/api/games/${id}/messages`, alice.token, { text: '好棋' });
    const { body } = await ctx.call(`/api/games/${id}`, { token: alice.token });
    expect(body.game).toMatchObject({ status: 'completed', winner: 'black', winReason: 'Checkmate' });
    expect(body.messages.filter((m) => m.isSystem).map((m) => m.type)).toEqual(['move', 'move', 'move', 'move', 'game-result']);
    expect(body.messages.at(-1)).toMatchObject({ text: '好棋', uid: 'alice', playerStatus: 'white' });
  });

  it('不合法的操作回錯誤且不改變對局', async () => {
    const ctx = setup();
    const { alice, bob, id } = await startGame(ctx);
    const eve = await ctx.login('eve', '伊芙');
    expect((await post(ctx.call, `/api/games/${id}/move`, bob.token, { from: 'e7', to: 'e5' })).status).toBe(409);
    expect((await post(ctx.call, `/api/games/${id}/resign`, eve.token)).status).toBe(403);
    expect((await post(ctx.call, `/api/games/${id}/move`, alice.token, '{bad')).status).toBe(400);
    expect((await post(ctx.call, `/api/games/${id}/move`, alice.token, { from: 'e2', to: 'e4', pad: 'x'.repeat(3000) })).status).toBe(413);
    expect((await ctx.call('/api/games/missing', { token: alice.token })).status).toBe(404);
    expect((await post(ctx.call, `/api/games/${id}/bogus`, alice.token)).status).toBe(404);
    const { body } = await ctx.call(`/api/games/${id}`, { token: eve.token });
    expect(body.game.moves).toHaveLength(0);
  });

  it('再來一局：交換執子直接開局，雙方都看得到，同時按也只建一局', async () => {
    const ctx = setup();
    const { alice, bob, id } = await startGame(ctx);
    const eve = await ctx.login('eve', '伊芙');
    expect((await post(ctx.call, `/api/games/${id}/rematch`, alice.token)).status).toBe(409);
    await post(ctx.call, `/api/games/${id}/resign`, alice.token);
    expect((await post(ctx.call, `/api/games/${id}/rematch`, eve.token)).status).toBe(403);

    const [first, second] = await Promise.all([
      post(ctx.call, `/api/games/${id}/rematch`, bob.token),
      post(ctx.call, `/api/games/${id}/rematch`, alice.token),
    ]);
    const next = first.body.game;
    expect(second.body.game.id).toBe(next.id);
    expect(next).toMatchObject({
      status: 'active', currentTurn: 'white', rematchOf: id,
      whitePlayer: { uid: 'bob' }, blackPlayer: { uid: 'alice' }, white: '鮑伯', black: '愛麗絲',
    });
    expect(next.moves).toEqual([]);
    expect([...ctx.storage.data.keys()].filter((key) => key.startsWith('game:'))).toHaveLength(2);
    for (const player of [alice, bob]) {
      const { games } = (await ctx.call('/api/games', { token: player.token })).body;
      expect(games.map((game) => game.id)).toEqual([next.id, id]);
      expect(games[1].rematchId).toBe(next.id);
    }
    expect((await post(ctx.call, `/api/games/${next.id}/move`, bob.token, { from: 'e2', to: 'e4' })).status).toBe(200);
  });

  it('1A2B：答案在終局前不出現在任何回應', async () => {
    const ctx = setup();
    const { bob, id } = await startGame(ctx, '1a2b');
    const guessed = await post(ctx.call, `/api/games/${id}/guess`, bob.token, { guess: '1234' });
    expect(guessed.status).toBe(200);
    expect(guessed.body.game.secretNumber).toBeNull();
    expect(guessed.body.result.remainingGuesses).toBe(9);
    expect(ctx.storage.data.get(`game:${id}`).secretNumber).toMatch(/^[1-9]\d{3}$/);
    expect((await ctx.call(`/api/games/${id}`, { token: bob.token })).body.game.secretNumber).toBeNull();
  });
});

describe('即時推送', () => {
  it('觀看中的連線收到對局更新，相關玩家收到列表變動，觀眾名單排除玩家', async () => {
    const ctx = setup();
    const alice = await ctx.login('alice', '愛麗絲');
    const bob = await ctx.login('bob', '鮑伯');
    const eve = await ctx.login('eve', '伊芙');
    const bobWs = await ctx.connect(bob.token);
    expect(bobWs.sent[0]).toEqual({ type: 'ready', player: { uid: 'bob', displayName: '鮑伯' } });

    const { body } = await post(ctx.call, '/api/games', alice.token, { gameType: 'chess', opponent: 'bob' });
    expect(bobWs.sent.at(-1)).toEqual({ type: 'games-changed' });

    const eveWs = await ctx.connect(eve.token);
    await ctx.hub.webSocketMessage(bobWs, JSON.stringify({ type: 'watch', gameId: body.game.id }));
    await ctx.hub.webSocketMessage(eveWs, JSON.stringify({ type: 'watch', gameId: body.game.id }));
    expect(eveWs.sent.find((m) => m.type === 'game').game.id).toBe(body.game.id);
    expect(bobWs.sent.at(-1)).toEqual({ type: 'spectators', gameId: body.game.id, spectators: [{ uid: 'eve', displayName: '伊芙' }] });

    await post(ctx.call, `/api/games/${body.game.id}/join`, bob.token);
    expect(eveWs.sent.at(-1).game.status).toBe('active');

    await ctx.hub.webSocketClose(eveWs);
    expect(bobWs.sent.at(-1).spectators).toEqual([]);
  });

  it('沒登入的連線不能觀看，錯的 token 會被關閉', async () => {
    const ctx = setup();
    const ws = await ctx.connect('wrong');
    expect(ws.closed).toBe(4401);
    const anon = new FakeSocket();
    anon.serializeAttachment({ player: null, watching: null });
    await ctx.hub.webSocketMessage(anon, JSON.stringify({ type: 'watch', gameId: 'x' }));
    expect(anon.closed).toBe(4401);
  });
});

describe('清理', () => {
  it('過期的 session 失效並在清理時刪除', async () => {
    const storage = memoryStorage();
    let clock = 1_000;
    const hub = createHub({ storage, now: () => clock });
    const { token } = await hub.login({ id: 'alice', name: '愛麗絲', ticket: { id: 'j1', expiresAt: 999_999 } });
    expect(await hub.authenticate(token)).toEqual({ uid: 'alice', displayName: '愛麗絲' });
    await hub.login({ id: 'bob', name: '鮑伯', ticket: { id: 'j2', expiresAt: 999_999 } });
    clock += SESSION_TTL_MS;
    expect(await hub.authenticate(token)).toBeNull();
    expect(await hub.cleanup()).toBe(1);
    expect([...storage.data.keys()].filter((key) => key.startsWith('session:'))).toHaveLength(0);
  });
});
