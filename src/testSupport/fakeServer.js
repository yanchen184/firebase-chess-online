/**
 * 測試用對局伺服器：在 jsdom 裡跑 server/src 的 ChessHub 與 handleApi。
 * global.fetch 的 /api/ 請求與 global.WebSocket 都接到這台伺服器；大廳票證用 fakeLobby 的「ticket:<id>:<序號>」格式。
 */
import { TextDecoder, TextEncoder } from 'util';
import { webcrypto } from 'crypto';

const SITE = 'http://localhost';

/** jsdom 環境沒有的 Web API，只實作伺服器程式用到的部分。 */
class FakeHeaders {
  constructor(init = {}) {
    this.map = new Map();
    const entries = init instanceof FakeHeaders ? [...init.map] : Object.entries(init);
    entries.forEach(([key, value]) => this.set(key, value));
  }
  get(key) {
    return this.map.get(key.toLowerCase()) ?? null;
  }
  set(key, value) {
    this.map.set(key.toLowerCase(), String(value));
  }
}

class FakeRequest {
  constructor(url, { method = 'GET', headers, body } = {}) {
    this.url = url;
    this.method = method;
    this.headers = new FakeHeaders(headers);
    this.body = body ?? '';
  }
  async text() {
    return this.body;
  }
}

class FakeResponse {
  constructor(body = null, { status = 200, headers } = {}) {
    this.body = body ?? '';
    this.status = status;
    this.ok = status >= 200 && status < 300;
    this.headers = new FakeHeaders(headers);
  }
  async text() {
    return this.body;
  }
  async json() {
    return JSON.parse(this.body);
  }
}

Object.assign(global, { TextEncoder, TextDecoder, Headers: FakeHeaders, Request: FakeRequest, Response: FakeResponse });
Object.defineProperty(global, 'crypto', { value: webcrypto, configurable: true });

// 伺服器模組在 polyfill 之後才載入
const { ChessHub, handleApi } = require('../../server/src/worker.js');
const { TicketError } = require('../../server/src/lobbyTicket.js');

const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

function memoryStorage() {
  const data = new Map();
  let alarm = null;
  return {
    data,
    get: async (key) => clone(data.get(key)),
    put: async (key, value) => void data.set(key, clone(value)),
    delete: async (key) => data.delete(key),
    list: async ({ prefix }) => new Map([...data].filter(([key]) => key.startsWith(prefix)).map(([k, v]) => [k, clone(v)])),
    getAlarm: async () => alarm,
    setAlarm: async (at) => void (alarm = at),
  };
}

/** 大廳帳號 id → 暱稱；fakeLobby 的票證只帶 id。 */
const accounts = new Map();
export const registerLobbyAccounts = (users) => {
  users.forEach((user) => accounts.set(user.uid, user.displayName));
};

const verify = async (ticket) => {
  const match = /^ticket:([A-Za-z0-9-]+):([A-Za-z0-9]+)$/.exec(ticket);
  if (!match || !accounts.has(match[1])) throw new TicketError('票證無效');
  return { id: match[1], name: accounts.get(match[1]), ticket: { id: ticket, expiresAt: Math.floor(Date.now() / 1000) + 60 } };
};

let server = null;

/** 伺服器端的連線，對應 Durable Object 的 hibernation WebSocket。 */
class ServerSocket {
  constructor(client) {
    this.client = client;
    this.attachment = null;
  }
  send(text) {
    this.client.deliver(text);
  }
  close(code, reason) {
    this.client.closeFromServer(code, reason);
  }
  serializeAttachment(value) {
    this.attachment = clone(value);
  }
  deserializeAttachment() {
    return clone(this.attachment);
  }
}

/** 瀏覽器端的 WebSocket；訊息一律非同步送達，跟真的網路一樣。 */
class FakeWebSocket {
  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.hub = server;
    this.peer = new ServerSocket(this);
    this.peer.serializeAttachment({ player: null, watching: null });
    this.hub.sockets.push(this.peer);
    setTimeout(() => {
      if (this.readyState !== 0) return;
      this.readyState = 1;
      this.onopen?.({});
    }, 0);
  }
  send(text) {
    if (this.readyState !== 1) throw new Error('WebSocket is not open');
    const { hub, peer } = this;
    setTimeout(() => hub.chess.webSocketMessage(peer, text), 0);
  }
  deliver(text) {
    setTimeout(() => this.readyState === 1 && this.onmessage?.({ data: text }), 0);
  }
  detach() {
    this.hub.sockets = this.hub.sockets.filter((socket) => socket !== this.peer);
  }
  closeFromServer(code, reason) {
    if (this.readyState > 1) return;
    this.readyState = 3;
    this.detach();
    setTimeout(() => this.onclose?.({ code, reason }), 0);
  }
  close(code = 1000, reason = '') {
    if (this.readyState > 1) return;
    this.readyState = 3;
    const { hub, peer } = this;
    this.detach();
    setTimeout(() => {
      hub.chess.webSocketClose(peer, code, reason, true);
      this.onclose?.({ code, reason });
    }, 0);
  }
}

/** 每個測試開始前呼叫：清空伺服器資料並接上 fetch 與 WebSocket。 */
export function resetServer() {
  const storage = memoryStorage();
  const hub = { storage, sockets: [] };
  const state = {
    storage,
    blockConcurrencyWhile: (fn) => fn(),
    getWebSockets: () => hub.sockets,
    acceptWebSocket: () => {},
  };
  hub.chess = new ChessHub(state);
  hub.env = {
    ALLOWED_ORIGINS: SITE,
    HUB: { idFromName: (name) => name, get: () => ({ fetch: (request) => hub.chess.fetch(request) }) },
  };
  server = hub;
  global.WebSocket = FakeWebSocket;
  global.fetch = jest.fn(async (path, init = {}) => {
    const url = new URL(path, SITE);
    if (!url.pathname.startsWith('/api/')) throw new Error(`測試中沒有 ${url} 這個網址`);
    return handleApi(new FakeRequest(url.toString(), init), hub.env, { verify });
  });
  window.localStorage.clear();
}

/** 目前掛在伺服器上的瀏覽器連線數。 */
export const openSocketCount = () => server.sockets.length;

/** 直接讀伺服器存的對局（含不公開的欄位）。 */
export const readGame = (id) => clone(server.storage.data.get(`game:${id}`));
export const readMessages = (id) => clone(server.storage.data.get(`msgs:${id}`)) ?? [];

/** 改寫伺服器上的對局，用來擺出特定局面。 */
export const seedGame = (id, changes) => {
  server.storage.data.set(`game:${id}`, { ...readGame(id), ...clone(changes) });
};

let serial = 0;

/** 另一個玩家（不開畫面）直接打 API；用來代替對手的瀏覽器。 */
export async function apiAs(user) {
  serial += 1;
  const call = async (path, { method = 'GET', body, token } = {}) => {
    const headers = token ? { authorization: `Bearer ${token}` } : {};
    const init = { method, headers };
    if (body !== undefined) init.body = JSON.stringify(body);
    const response = await handleApi(new FakeRequest(`${SITE}${path}`, init), server.env, { verify });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data;
  };
  const { token } = await call('/api/session', { method: 'POST', token: `ticket:${user.uid}:api${serial}` });
  return (path, options = {}) => call(path, { ...options, token });
}
