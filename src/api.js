/**
 * 對局伺服器（Cloudflare Worker，同源 /api/）的用戶端。
 * 身分只來自大廳：向大廳要票證 → POST /api/session 換成 session token → 之後的請求帶 Bearer token。
 * token 過期時（401）會用新的大廳票證重新登入一次再重送。
 */
import { lobbySession, lobbyTicket } from './lobby';

const TOKEN_KEY = 'chess.sessionToken';
const RECONNECT_MIN_MS = 1000;
const RECONNECT_MAX_MS = 15000;

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const readToken = () => {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};

const writeToken = (token) => {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // 瀏覽器不允許 localStorage 時，token 只留在這次頁面
  }
  memoryToken = token;
};

let memoryToken = null;
const currentToken = () => readToken() || memoryToken;

async function send(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, data.error || `伺服器回應 ${response.status}`);
  return data;
}

let signingIn = null;
// 每次登出加一；登出前就已發出的換票結果回來時不再寫入 token。
let sessionEpoch = 0;
// 使用者登出後，背景請求與即時連線不得自行用大廳票證重新登入。
let signedOut = false;

const exchangeTicket = () => {
  signingIn = signingIn || (async () => {
    const epoch = sessionEpoch;
    try {
      const ticket = await lobbyTicket();
      const { token, player } = await send('/api/session', { method: 'POST', token: ticket });
      if (epoch !== sessionEpoch) throw new ApiError(401, '已登出');
      writeToken(token);
      return player;
    } finally {
      signingIn = null;
    }
  })();
  return signingIn;
};

/** 用大廳票證建立對局伺服器的 session；未登入大廳時丟出錯誤。 */
export function signInWithLobby() {
  signedOut = false;
  return exchangeTicket();
}

/** 背景請求需要 session 時才換票；使用者已登出就直接拒絕。 */
const ensureSession = () => {
  if (signedOut) return Promise.reject(new ApiError(401, '已登出'));
  return exchangeTicket();
};

/** 已登入的 API 請求；token 失效時重新換票一次。 */
export async function apiRequest(path, options = {}) {
  if (!currentToken()) await ensureSession();
  try {
    return await send(path, { ...options, token: currentToken() });
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    writeToken(null);
    await ensureSession();
    return send(path, { ...options, token: currentToken() });
  }
}

/** 開頁時還原身分：先用現有 token，失效就看大廳是否已登入；都沒有回 null。 */
export async function restoreSession() {
  const token = currentToken();
  if (token) {
    try {
      return (await send('/api/me', { token })).player;
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
      writeToken(null);
    }
  }
  const lobbyUser = await lobbySession();
  return lobbyUser ? signInWithLobby() : null;
}

/** 結束對局伺服器的 session；伺服器連不上時仍清掉本機 token。 */
export async function signOut() {
  const token = currentToken();
  sessionEpoch += 1;
  signedOut = true;
  writeToken(null);
  if (!token) return;
  try {
    await send('/api/logout', { method: 'POST', token });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
  }
}

const socketUrl = () => {
  const { protocol, host } = window.location;
  return `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/api/ws`;
};

/**
 * 即時推送連線：連上後送 auth，gameId 有值時再送 watch。斷線會自動重連。
 * onMessage 收到伺服器訊息：ready、game、games-changed、spectators、error。
 * @param {{gameId?: string, onMessage: (message: object) => void}} options
 * @returns {() => void} 關閉連線
 */
export function openRealtime({ gameId, onMessage }) {
  let socket = null;
  let closed = false;
  let retryMs = RECONNECT_MIN_MS;
  let retryTimer = null;

  const scheduleReconnect = () => {
    if (closed) return;
    retryTimer = setTimeout(connect, retryMs);
    retryMs = Math.min(retryMs * 2, RECONNECT_MAX_MS);
  };

  async function connect() {
    if (closed) return;
    try {
      if (!currentToken()) await ensureSession();
    } catch (error) {
      onMessage({ type: 'error', message: error.message });
      scheduleReconnect();
      return;
    }
    socket = new WebSocket(socketUrl());
    socket.onopen = () => {
      socket.send(JSON.stringify({ type: 'auth', token: currentToken() }));
    };
    socket.onmessage = (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.type === 'ready') {
        retryMs = RECONNECT_MIN_MS;
        if (gameId) socket.send(JSON.stringify({ type: 'watch', gameId }));
      }
      onMessage(message);
    };
    socket.onclose = (event) => {
      socket = null;
      if (event.code === 4401) writeToken(null);
      scheduleReconnect();
    };
  }

  connect();
  return () => {
    closed = true;
    clearTimeout(retryTimer);
    if (socket) socket.close(1000, 'bye');
  };
}
