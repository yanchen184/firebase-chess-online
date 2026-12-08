/**
 * 對局操作：全部交給對局伺服器驗證與計算，前端只送玩家的意圖。
 */
import { apiRequest } from '../api';

const PLAYER_CODE_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

/**
 * 邀請欄位只收玩家代碼（大廳帳號 id）。
 * @param {string} input
 * @returns {string} 去掉空白後的玩家代碼
 */
export const parseInvite = (input) => {
  const value = (input || '').trim();
  if (!PLAYER_CODE_PATTERN.test(value)) throw new Error('請輸入有效的對手玩家代碼');
  return value;
};

/** 等待畫面上受邀者的稱呼。 */
export const inviteeLabel = (game) => (game.invitedUid ? `玩家代碼 ${game.invitedUid}` : '受邀玩家');

/** 使用者是否為這局等待中的受邀者。 */
export const isInvitedPlayer = (game, user) => Boolean(game && user && game.invitedUid === user.uid);

const gamePath = (gameId, action) => `/api/games/${encodeURIComponent(gameId)}${action ? `/${action}` : ''}`;

/**
 * @param {'chess'|'1a2b'} gameType
 * @param {string} opponent 對手玩家代碼
 * @returns {Promise<Object>} 新建的對局
 */
export const createGame = async (gameType, opponent) =>
  (await apiRequest('/api/games', { method: 'POST', body: { gameType, opponent } })).game;

/** 自己建立、加入或受邀的對局，最近更新的在前。 */
export const listGames = async () => (await apiRequest('/api/games')).games;

/** @returns {Promise<{game: Object, messages: Array<Object>}>} */
export const getGame = (gameId) => apiRequest(gamePath(gameId));

export const joinGame = async (gameId) => (await apiRequest(gamePath(gameId, 'join'), { method: 'POST' })).game;

/** 棋盤、記譜與勝負由伺服器依存檔局面計算。 */
export const makeChessMove = async (gameId, { from, to, promotionPiece }) =>
  (await apiRequest(gamePath(gameId, 'move'), { method: 'POST', body: { from, to, promotionPiece } })).game;

export const resignGame = async (gameId) => (await apiRequest(gamePath(gameId, 'resign'), { method: 'POST' })).game;
export const requestRematch = async (gameId) => (await apiRequest(gamePath(gameId, 'rematch'), { method: 'POST' })).game;

/** @param {'offer'|'accept'|'decline'} action */
export const respondDraw = async (gameId, action) =>
  (await apiRequest(gamePath(gameId, 'draw'), { method: 'POST', body: { action } })).game;

/** @returns {Promise<{game: Object, result: {a: number, b: number, isWin: boolean, isGameOver: boolean, remainingGuesses: number}}>} */
export const make1A2BGuess = (gameId, guess) => apiRequest(gamePath(gameId, 'guess'), { method: 'POST', body: { guess } });

export const sendChatMessage = (gameId, text) => apiRequest(gamePath(gameId, 'messages'), { method: 'POST', body: { text } });
