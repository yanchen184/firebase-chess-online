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

async function ensureUser(auth, uid, { name, email }) {
  try {
    return await auth.getUser(uid);
  } catch (error) {
    if (error.code !== 'auth/user-not-found') throw error;
  }
  try {
    return await auth.createUser({ uid, displayName: name, ...(email ? { email } : {}) });
  } catch (error) {
    if (error.code !== 'auth/email-already-exists') throw error;
    return auth.createUser({ uid, displayName: name });
  }
}

/**
 * @param {{ ticket?: unknown }} data
 * @param {{ verifier: { verify: (ticket: string) => Promise<{ id: string, name: string, email: string | null }> }, auth: object }} deps
 * @returns {Promise<{ token: string, uid: string }>}
 */
async function lobbyLogin(data, { verifier, auth }) {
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

  const uid = `${LOBBY_UID_PREFIX}${account.id}`;
  await ensureUser(auth, uid, account);
  const token = await auth.createCustomToken(uid, { lobby: true });
  return { token, uid };
}

module.exports = { lobbyLogin, LobbyLoginError, LOBBY_UID_PREFIX };
