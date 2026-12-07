/**
 * 遊戲王大廳統一帳號：登入頁、session 與票證由大廳提供，身分由 Cloud Functions 的 lobbyLogin 驗票後決定。
 */

export const LOBBY_ORIGIN = (process.env.REACT_APP_LOBBY_ORIGIN || '').trim() || 'https://game.yanchen.app';
/** 大廳 games.json 的遊戲 id，也是票證的 aud。 */
export const LOBBY_GAME_ID = 'chess';
/** 大廳帳號在 Firebase Auth 的 uid 前綴，與 functions/lobbyLogin.js 一致。 */
export const LOBBY_UID_PREFIX = 'lobby-';

let sdkPromise = null;

const loadSdk = () => {
  sdkPromise = sdkPromise || import(/* webpackIgnore: true */ `${LOBBY_ORIGIN}/sdk/yc-game-auth.js`).catch((error) => {
    sdkPromise = null;
    throw error;
  });
  return sdkPromise;
};

/** 讀大廳 session；沒登入大廳回 null，連不上大廳時丟出錯誤。 */
export const lobbySession = async () => (await (await loadSdk()).session()).user;

/** 向大廳要一張給西洋棋的 5 分鐘票證；未登入大廳時丟出錯誤。 */
export const lobbyTicket = async () => (await (await loadSdk()).ticket(LOBBY_GAME_ID)).ticket;

/** 轉到大廳登入頁，登入後回到目前網址。 */
export const goToLobbyLogin = async () => {
  window.location.assign((await loadSdk()).loginUrl(window.location.href));
};

export const lobbyLogout = async () => {
  await (await loadSdk()).logout();
};

export const isLobbyUser = (user) => Boolean(user && typeof user.uid === 'string' && user.uid.startsWith(LOBBY_UID_PREFIX));
