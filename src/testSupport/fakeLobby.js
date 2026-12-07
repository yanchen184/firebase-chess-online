/** 測試用的大廳 SDK 包裝（取代 src/lobby.js）。票證格式是「ticket:<大廳帳號 id>:<序號>」，每次取票序號遞增，由 fakeFunctions 的 lobbyLogin 驗證。 */
export const LOBBY_GAME_ID = 'chess';
export const LOBBY_UID_PREFIX = 'lobby-';

let state = { unavailable: false, user: null };
let loginRedirects = 0;
let logouts = 0;

/** 設定大廳狀態：user 為大廳登入者（null 表示未登入），unavailable 表示連不上大廳。 */
export const setLobbyState = (next) => {
  state = { unavailable: false, user: null, ...next };
};
export const resetLobby = () => {
  setLobbyState({});
  loginRedirects = 0;
  logouts = 0;
};
export const readLobbyCalls = () => ({ loginRedirects, logouts });

let ticketSerial = 0;

const unreachable = () => Promise.reject(new Error('Failed to fetch dynamically imported module'));

export const lobbySession = async () => (state.unavailable ? unreachable() : state.user);
export const lobbyTicket = async () => {
  if (state.unavailable) return unreachable();
  if (!state.user) throw new Error('請先登入。');
  ticketSerial += 1;
  return state.ticket || `ticket:${state.user.id}:${ticketSerial}`;
};
export const goToLobbyLogin = async () => {
  loginRedirects += 1;
};
export const lobbyLogout = async () => {
  logouts += 1;
  state = { ...state, user: null };
};
export const isLobbyUser = (user) => Boolean(user && typeof user.uid === 'string' && user.uid.startsWith(LOBBY_UID_PREFIX));
