/**
 * 用大廳票證換 Firebase 自訂登入 token。大廳帳號對應的 Firebase uid 是「lobby-<大廳帳號 id>」。
 */

const { TicketError } = require('./lobbyAuth');

const LOBBY_UID_PREFIX = 'lobby-';
const LOBBY_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

class LobbyLoginError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LobbyLoginError';
  }
}

// 大廳目前不驗證 email，票證沒有 email_verified: true 時不把 email 寫進 Firebase 帳號，
// 否則任何人都能用別人的 email 註冊大廳，拿到帶那個 email 的 Firebase 身分。
async function ensureUser(auth, uid, { name, email, emailVerified }) {
  try {
    return await auth.getUser(uid);
  } catch (error) {
    if (error.code !== 'auth/user-not-found') throw error;
  }
  if (!email || !emailVerified) return auth.createUser({ uid, displayName: name });
  try {
    return await auth.createUser({ uid, displayName: name, email, emailVerified: true });
  } catch (error) {
    if (error.code !== 'auth/email-already-exists') throw error;
    return auth.createUser({ uid, displayName: name });
  }
}

/**
 * @param {{ ticket?: unknown }} data
 * @param {{
 *   verifier: { verify: (ticket: string) => Promise<{ id: string, name: string, email: string | null, emailVerified: boolean, jti: string, expiresAt: number }> },
 *   auth: object,
 *   tickets: { consume: (jti: string, expiresAt: number) => Promise<boolean> },
 * }} deps
 *   tickets.consume 第一次見到 jti 時記錄並回傳 true，已記錄過回傳 false。
 * @returns {Promise<{ token: string, uid: string }>}
 */
async function lobbyLogin(data, { verifier, auth, tickets }) {
  const ticket = data && data.ticket;
  if (typeof ticket !== 'string' || ticket === '') throw new LobbyLoginError('缺少大廳票證');

  let account;
  try {
    account = await verifier.verify(ticket);
  } catch (error) {
    if (error instanceof TicketError) throw new LobbyLoginError(error.message);
    throw error;
  }
  if (!LOBBY_ID_PATTERN.test(account.id)) throw new LobbyLoginError('票證帳號格式不符');
  if (!(await tickets.consume(account.jti, account.expiresAt))) throw new LobbyLoginError('票證已使用過');

  const uid = `${LOBBY_UID_PREFIX}${account.id}`;
  await ensureUser(auth, uid, account);
  const token = await auth.createCustomToken(uid, { lobby: true });
  return { token, uid };
}

module.exports = { lobbyLogin, LobbyLoginError, LOBBY_UID_PREFIX };
