/**
 * Cloudflare Worker 入口：/api/ 交給全域唯一的 ChessHub Durable Object，/media/ 由 media.js 處理 Range，其他路徑回前端靜態檔。
 * POST /api/session 先在 Worker 驗大廳票證，再把驗證過的帳號轉給 Durable Object 建立 session。
 * 轉給 Durable Object 的是新建的請求，只帶需要的欄位，不帶用戶端的其他標頭。
 */
import { createLobbyVerifier, TicketError } from './lobbyTicket.js';
import { bearerToken, createHub, errorResponse } from './hub.js';
import { GameError } from './rules.js';
import { serveMedia } from './media.js';

const ACCOUNT_HEADER = 'x-lobby-account';
const HUB_NAME = 'main';
const CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000;

export const encodeAccount = (account) =>
  encodeURIComponent(JSON.stringify({ id: account.id, name: account.name, ticket: account.ticket }));
export const decodeAccount = (value) => JSON.parse(decodeURIComponent(value));

const allowedOrigins = (env) =>
  new Set(String(env.ALLOWED_ORIGINS ?? '').split(',').map((value) => value.trim()).filter(Boolean));

let cachedVerifier = null;
function verifierFor(env) {
  if (cachedVerifier?.origin !== env.LOBBY_ORIGIN) {
    cachedVerifier = { origin: env.LOBBY_ORIGIN, verify: createLobbyVerifier({ origin: env.LOBBY_ORIGIN }) };
  }
  return cachedVerifier.verify;
}

const hubStub = (env) => env.HUB.get(env.HUB.idFromName(HUB_NAME));

async function forward(env, request, headers) {
  const init = { method: request.method, headers };
  if (request.method !== 'GET' && request.method !== 'HEAD') init.body = await request.text();
  return hubStub(env).fetch(new Request(request.url, init));
}

async function handleSession(request, env, verify) {
  const ticket = bearerToken(request);
  if (!ticket) return errorResponse(401, '缺少大廳票證');
  let account;
  try {
    account = await verify(ticket);
  } catch (error) {
    if (error instanceof TicketError) return errorResponse(401, error.message);
    throw error;
  }
  // 標頭只能放 Latin-1，暱稱可能是中文，所以編碼後再放
  return forward(env, request, new Headers({ [ACCOUNT_HEADER]: encodeAccount(account) }));
}

/** deps.verify 只在測試時替換。 */
export async function handleApi(request, env, { verify = verifierFor(env) } = {}) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  // 同源部署：瀏覽器帶來的 Origin 必須是本站
  if (origin && !allowedOrigins(env).has(origin)) return errorResponse(403, '來源網站不在允許清單');

  try {
    if (url.pathname === '/api/session') {
      if (request.method !== 'POST') return errorResponse(405, '只接受 POST');
      return await handleSession(request, env, verify);
    }
    if (url.pathname === '/api/ws') {
      if (request.headers.get('upgrade') !== 'websocket') return errorResponse(426, '需要 WebSocket');
      return hubStub(env).fetch(new Request(url.toString(), { headers: { upgrade: 'websocket' } }));
    }
    const headers = new Headers();
    const authorization = request.headers.get('authorization');
    if (authorization) headers.set('authorization', authorization);
    return await forward(env, request, headers);
  } catch (error) {
    console.error('request failed', error);
    return errorResponse(500, '伺服器錯誤');
  }
}

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/media/')) return serveMedia(request, env.ASSETS);
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    return handleApi(request, env);
  },
};

const send = (ws, message) => {
  try {
    ws.send(JSON.stringify(message));
  } catch {
    // 連線已關閉時 send 會丟錯，關閉事件會另外清理
  }
};

/**
 * 全站唯一實例：所有對局、session 與票證紀錄都在這裡，Durable Object 依序處理請求，對局狀態不會互相覆蓋。
 * WebSocket 用 hibernation API；每條連線的登入玩家與正在看的對局存在 attachment。
 */
export class ChessHub {
  constructor(state) {
    this.state = state;
    this.hub = createHub({ storage: state.storage, notify: (change) => this.broadcast(change) });
    state.blockConcurrencyWhile(async () => {
      if ((await state.storage.getAlarm()) == null) await state.storage.setAlarm(Date.now() + CLEANUP_INTERVAL_MS);
    });
  }

  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/ws') return this.acceptSocket();
    if (pathname === '/api/session') {
      try {
        const session = await this.hub.login(decodeAccount(request.headers.get(ACCOUNT_HEADER)));
        return new Response(JSON.stringify(session), { headers: { 'content-type': 'application/json; charset=utf-8' } });
      } catch (error) {
        if (error instanceof GameError) return errorResponse(error.status, error.message);
        throw error;
      }
    }

    const token = bearerToken(request);
    const player = await this.hub.authenticate(token);
    if (!player) return errorResponse(401, '尚未登入或登入已過期');
    if (pathname === '/api/logout' && request.method === 'POST') {
      await this.hub.logout(token);
      return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json; charset=utf-8' } });
    }
    return this.hub.handle(player, request);
  }

  async alarm() {
    await this.hub.cleanup();
    await this.state.storage.setAlarm(Date.now() + CLEANUP_INTERVAL_MS);
  }

  acceptSocket() {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.state.acceptWebSocket(server);
    server.serializeAttachment({ player: null, watching: null });
    return new Response(null, { status: 101, webSocket: client });
  }

  /** 用戶端訊息：auth { token }、watch { gameId }、unwatch。登入前只接受 auth。 */
  async webSocketMessage(ws, raw) {
    let message;
    try {
      message = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw));
    } catch {
      send(ws, { type: 'error', message: '訊息格式錯誤' });
      return;
    }
    const attachment = ws.deserializeAttachment() ?? { player: null, watching: null };

    if (message.type === 'auth') {
      const player = await this.hub.authenticate(typeof message.token === 'string' ? message.token : '');
      if (!player) {
        send(ws, { type: 'error', message: '尚未登入或登入已過期' });
        ws.close(4401, 'unauthorized');
        return;
      }
      ws.serializeAttachment({ ...attachment, player });
      send(ws, { type: 'ready', player });
      return;
    }
    if (!attachment.player) {
      ws.close(4401, 'unauthorized');
      return;
    }

    if (message.type === 'watch' && typeof message.gameId === 'string') {
      const snapshot = await this.hub.snapshot(message.gameId);
      if (!snapshot) {
        send(ws, { type: 'error', message: '找不到這局' });
        return;
      }
      const previous = attachment.watching;
      ws.serializeAttachment({ ...attachment, watching: message.gameId });
      send(ws, { type: 'game', ...snapshot });
      if (previous && previous !== message.gameId) await this.broadcastSpectators(previous);
      await this.broadcastSpectators(message.gameId);
    } else if (message.type === 'unwatch') {
      const previous = attachment.watching;
      ws.serializeAttachment({ ...attachment, watching: null });
      if (previous) await this.broadcastSpectators(previous);
    }
  }

  async webSocketClose(ws) {
    const watching = ws.deserializeAttachment()?.watching;
    ws.serializeAttachment({ player: null, watching: null });
    if (watching) await this.broadcastSpectators(watching);
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }

  sockets() {
    return this.state.getWebSockets().map((ws) => ({ ws, attachment: ws.deserializeAttachment() ?? {} }));
  }

  async broadcast({ gameId, uids }) {
    const sockets = this.sockets().filter(({ attachment }) => attachment.player);
    const watchers = sockets.filter(({ attachment }) => attachment.watching === gameId);
    if (watchers.length > 0) {
      const snapshot = await this.hub.snapshot(gameId);
      if (snapshot) watchers.forEach(({ ws }) => send(ws, { type: 'game', ...snapshot }));
    }
    sockets
      .filter(({ attachment }) => uids.includes(attachment.player.uid))
      .forEach(({ ws }) => send(ws, { type: 'games-changed' }));
  }

  /** 觀眾 = 正在看這局、但不是這局玩家的已登入連線，同一帳號只算一次。 */
  async broadcastSpectators(gameId) {
    const snapshot = await this.hub.snapshot(gameId);
    if (!snapshot) return;
    const { game } = snapshot;
    const players = new Set([game.player1.uid, game.player2.uid, game.invitedUid].filter(Boolean));
    const watchers = this.sockets().filter(({ attachment }) => attachment.player && attachment.watching === gameId);
    const spectators = [
      ...new Map(
        watchers
          .map(({ attachment }) => attachment.player)
          .filter((player) => !players.has(player.uid))
          .map((player) => [player.uid, player]),
      ).values(),
    ];
    watchers.forEach(({ ws }) => send(ws, { type: 'spectators', gameId, spectators }));
  }
}
