/**
 * 對局中心：登入 session、票證去重、對局與聊天的讀寫。
 * 身分只來自大廳票證換到的 session；請求內容裡的名稱或帳號一律不採用。
 * storage 提供 get / put / delete / list({ prefix })，呼叫端必須保證請求依序執行（Durable Object 會保證）。
 */
import { CLOCK_SKEW_SECONDS } from './lobbyTicket.js';
import {
  GameError,
  chatMessage,
  createGame,
  draw,
  gameView,
  guessNumber,
  joinGame,
  makeMove,
  rematch,
  resign,
} from './rules.js';

export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const MAX_MESSAGES = 200;
const MAX_BODY_BYTES = 2048;
const USED_TICKETS_KEY = 'usedTickets';
const GAME_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

export const errorResponse = (status, message) => json(status, { error: message });

const toBase64Url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return toBase64Url(new Uint8Array(digest));
}

const randomToken = () => toBase64Url(crypto.getRandomValues(new Uint8Array(32)));

/** [min, max) 的整數，來源是 crypto.getRandomValues。 */
export function cryptoRandomInt(min, max) {
  const range = max - min;
  const limit = Math.floor(0x100000000 / range) * range;
  const buffer = new Uint32Array(1);
  do crypto.getRandomValues(buffer);
  while (buffer[0] >= limit);
  return min + (buffer[0] % range);
}

async function readBody(request) {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) throw new GameError(413, '請求內容太大');
  if (text.trim() === '') return {};
  try {
    const body = JSON.parse(text);
    if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new Error('not an object');
    return body;
  } catch {
    throw new GameError(400, '請求內容不是有效的 JSON');
  }
}

export const bearerToken = (request) => {
  const header = request.headers.get('authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
};

const sessionKey = async (token) => `session:${await sha256(token)}`;
const gameKey = (id) => `game:${id}`;
const messagesKey = (id) => `msgs:${id}`;
const userKey = (uid) => `user:${uid}`;
const nameKey = (uid) => `name:${uid}`;

/**
 * notify(change) 在對局或聊天變動寫入後被呼叫並等待完成：{ gameId, uids }，uids 是要重新整理對局列表的玩家。
 */
export function createHub({ storage, now = () => Date.now(), newId = () => crypto.randomUUID(), randomInt = cryptoRandomInt, notify = () => {} }) {
  /** 每張票證只能用一次：jti 記到票證過期為止（驗票已拒絕過期票證）。 */
  async function consumeTicket(ticket) {
    if (!ticket || typeof ticket.id !== 'string' || typeof ticket.expiresAt !== 'number') {
      throw new GameError(401, '票證缺少編號');
    }
    const used = (await storage.get(USED_TICKETS_KEY)) ?? {};
    if (Object.hasOwn(used, ticket.id)) throw new GameError(401, '票證已使用過');
    const nowSeconds = Math.floor(now() / 1000);
    const live = Object.entries(used).filter(([, expiresAt]) => expiresAt + CLOCK_SKEW_SECONDS >= nowSeconds);
    await storage.put(USED_TICKETS_KEY, { ...Object.fromEntries(live), [ticket.id]: ticket.expiresAt });
  }

  /** account 是驗票結果 { id, name, ticket }。 */
  async function login(account) {
    await consumeTicket(account.ticket);
    const token = randomToken();
    const player = { uid: account.id, displayName: account.name };
    const expiresAt = now() + SESSION_TTL_MS;
    await storage.put(await sessionKey(token), { player, expiresAt });
    await storage.put(nameKey(player.uid), player.displayName);
    return { token, player, expiresAt };
  }

  async function authenticate(token) {
    if (!token) return null;
    const key = await sessionKey(token);
    const session = await storage.get(key);
    if (!session) return null;
    if (session.expiresAt <= now()) {
      await storage.delete(key);
      return null;
    }
    return session.player;
  }

  async function logout(token) {
    await storage.delete(await sessionKey(token));
  }

  /** 同一局的寫入一次只跑一個：讀檔到寫回之間不會被另一個請求插隊。 */
  const queues = new Map();
  function serialized(gameId, task) {
    const previous = queues.get(gameId) ?? Promise.resolve();
    const run = previous.then(task, task);
    const tail = run.catch(() => {});
    queues.set(gameId, tail);
    tail.then(() => {
      if (queues.get(gameId) === tail) queues.delete(gameId);
    });
    return run;
  }

  async function loadGame(id) {
    if (typeof id !== 'string' || !GAME_ID_PATTERN.test(id)) throw new GameError(404, '找不到這局');
    const game = await storage.get(gameKey(id));
    if (!game) throw new GameError(404, '找不到這局');
    return game;
  }

  async function appendMessages(gameId, entries) {
    if (entries.length === 0) return;
    const existing = (await storage.get(messagesKey(gameId))) ?? [];
    const timestamp = now();
    const added = entries.map((entry) => ({ id: newId(), timestamp, ...entry }));
    await storage.put(messagesKey(gameId), [...existing, ...added].slice(-MAX_MESSAGES));
  }

  async function addToUser(uid, gameId) {
    const ids = (await storage.get(userKey(uid))) ?? [];
    if (!ids.includes(gameId)) await storage.put(userKey(uid), [gameId, ...ids]);
  }

  async function saveTransition(previous, { game, events }) {
    await storage.put(gameKey(game.id), game);
    await appendMessages(game.id, events.map((event) => ({ isSystem: true, ...event })));
    const uids = [game.player1.uid, game.player2.uid ?? previous.invitedUid].filter(Boolean);
    await notify({ gameId: game.id, uids });
    return json(200, { game: gameView(game) });
  }

  /** 新局寫進雙方的對局列表；舊局記下 rematchId，讓對手頁面也看得到新局入口。 */
  async function startRematch(player, game, at) {
    const transition = rematch(game, player.uid, { id: newId(), now: at });
    if (!transition.rematch) {
      return json(200, { game: gameView(await loadGame(game.rematchId)) });
    }
    const next = transition.rematch;
    await storage.put(gameKey(next.id), next);
    await addToUser(next.player1.uid, next.id);
    await addToUser(next.player2.uid, next.id);
    await saveTransition(game, transition);
    await notify({ gameId: next.id, uids: [next.player1.uid, next.player2.uid] });
    return json(201, { game: gameView(next) });
  }

  async function listGames(player) {
    const ids = (await storage.get(userKey(player.uid))) ?? [];
    const games = await Promise.all(ids.map((id) => storage.get(gameKey(id))));
    return games
      .filter(Boolean)
      .map(gameView)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async function handleGameAction(player, game, action, request) {
    const at = now();
    if (action === 'join') return saveTransition(game, joinGame(game, player, at));
    if (action === 'resign') return saveTransition(game, resign(game, player.uid, at));
    if (action === 'rematch') return startRematch(player, game, at);
    const body = await readBody(request);
    if (action === 'move') return saveTransition(game, makeMove(game, player.uid, body, at));
    if (action === 'draw') return saveTransition(game, draw(game, player.uid, body.action, at));
    if (action === 'guess') {
      const transition = guessNumber(game, player.uid, body.guess, { now: at, randomInt });
      await saveTransition(game, transition);
      return json(200, { game: gameView(transition.game), result: transition.result });
    }
    if (action === 'messages') {
      await appendMessages(game.id, [chatMessage(game, player, body.text)]);
      await notify({ gameId: game.id, uids: [] });
      return json(200, { ok: true });
    }
    throw new GameError(404, '找不到這個 API');
  }

  /** 已登入玩家的 API。 */
  async function handle(player, request) {
    try {
      const { pathname } = new URL(request.url);
      const parts = pathname.split('/').filter(Boolean).slice(1);
      const { method } = request;

      if (method === 'GET' && parts.length === 1 && parts[0] === 'me') return json(200, { player });
      if (parts[0] !== 'games') return errorResponse(404, '找不到這個 API');

      if (parts.length === 1 && method === 'GET') return json(200, { games: await listGames(player) });
      if (parts.length === 1 && method === 'POST') {
        const body = await readBody(request);
        const invitedUid = typeof body.opponent === 'string' ? body.opponent.trim() : '';
        const invitedName = invitedUid ? await storage.get(nameKey(invitedUid)) : undefined;
        const game = createGame({ id: newId(), gameType: body.gameType, invitedUid, invitedName, player, now: now() });
        await storage.put(gameKey(game.id), game);
        await addToUser(player.uid, game.id);
        await addToUser(game.invitedUid, game.id);
        await notify({ gameId: game.id, uids: [player.uid, game.invitedUid] });
        return json(201, { game: gameView(game) });
      }

      if (parts.length === 3 && method === 'POST') {
        return await serialized(parts[1], async () => handleGameAction(player, await loadGame(parts[1]), parts[2], request));
      }
      const game = await loadGame(parts[1]);
      if (parts.length === 2 && method === 'GET') {
        const messages = (await storage.get(messagesKey(game.id))) ?? [];
        return json(200, { game: gameView(game), messages });
      }
      return errorResponse(404, '找不到這個 API');
    } catch (error) {
      if (error instanceof GameError) return errorResponse(error.status, error.message);
      throw error;
    }
  }

  /** 對局給觀戰者看的內容：與玩家看到的相同（答案在終局前都不公開）。 */
  async function snapshot(gameId) {
    const game = await storage.get(gameKey(gameId));
    if (!game) return null;
    const messages = (await storage.get(messagesKey(gameId))) ?? [];
    return { game: gameView(game), messages };
  }

  /** 刪掉過期的 session。 */
  async function cleanup() {
    const sessions = await storage.list({ prefix: 'session:' });
    const expired = [...sessions].filter(([, session]) => session.expiresAt <= now()).map(([key]) => key);
    await Promise.all(expired.map((key) => storage.delete(key)));
    return expired.length;
  }

  return { login, authenticate, logout, handle, snapshot, cleanup };
}
