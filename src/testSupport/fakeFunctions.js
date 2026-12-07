/**
 * 測試用的 firebase/functions。guess1A2B 以 functions/numberGuess.js 的 planGuess 在假 Firestore 上執行，
 * 呼叫者是 fakeAuth 目前登入的使用者。
 */
import { readSignedInUser } from './fakeAuth';
import { readDocument, seedDocument } from './fakeFirestore';

const { GuessError, planGuess } = require('../../functions/numberGuess');
const { TicketError } = require('../../functions/lobbyAuth');
const { lobbyLogin, LobbyLoginError } = require('../../functions/lobbyLogin');

const callableError = (code, message) => Object.assign(new Error(message), { code: `functions/${code}` });

const guess1A2B = ({ gameId, guess }) => {
  const user = readSignedInUser();
  if (!user) throw callableError('unauthenticated', 'Sign in required');
  const game = readDocument(`games/${gameId}`);
  if (!game) throw callableError('not-found', 'Game not found');
  const stored = readDocument(`gameSecrets/${gameId}`);
  const plan = planGuess({
    game,
    storedSecret: stored ? stored.secretNumber : null,
    guess,
    uid: user.uid,
    now: new Date().toISOString(),
  });
  if (!stored) seedDocument(`gameSecrets/${gameId}`, { secretNumber: plan.secret });
  const { secretNumber, ...rest } = game;
  seedDocument(`games/${gameId}`, { ...(plan.removeLegacySecret ? rest : game), ...plan.updates });
  return plan.result;
};

/** 伺服器端的 Firebase Auth（Admin SDK）帳號表，lobbyLogin 在這裡建帳號。 */
let adminUsers = new Map();
export const readAdminUsers = () => [...adminUsers.values()];
export const resetAdminUsers = (users = []) => {
  adminUsers = new Map(users.map((u) => [u.uid, u]));
  usedTickets = new Set();
};

const adminAuth = {
  async getUser(uid) {
    if (!adminUsers.has(uid)) throw Object.assign(new Error('not found'), { code: 'auth/user-not-found' });
    return adminUsers.get(uid);
  },
  async createUser(props) {
    if (props.email && [...adminUsers.values()].some((u) => u.email === props.email)) {
      throw Object.assign(new Error('taken'), { code: 'auth/email-already-exists' });
    }
    adminUsers.set(props.uid, props);
    return props;
  },
  async createCustomToken(uid) {
    const { displayName = null, email = null } = adminUsers.get(uid);
    return `custom:${JSON.stringify({ uid, displayName, email })}`;
  },
};

/** 大廳帳號表：票證「ticket:<id>:<序號>」對應的大廳使用者，序號當 jti；其他票證視為簽章無效。 */
let lobbyAccounts = new Map();
export const setLobbyAccounts = (accounts) => {
  lobbyAccounts = new Map(accounts.map((a) => [a.id, a]));
};

const stubVerifier = {
  async verify(ticket) {
    const [prefix, id, serial] = ticket.split(':');
    const account = prefix === 'ticket' && serial ? lobbyAccounts.get(id) : null;
    if (!account) throw new TicketError('票證簽章無效');
    return { email: null, ...account, jti: `t${serial}`, expiresAt: Math.floor(Date.now() / 1000) + 300 };
  },
};

/** 伺服器端已用過的票證 jti（對應 Firestore lobbyTickets）。 */
let usedTickets = new Set();
const ticketLedger = {
  async consume(jti) {
    if (usedTickets.has(jti)) return false;
    usedTickets = new Set([...usedTickets, jti]);
    return true;
  },
};

const lobbyLoginHandler = (data) => lobbyLogin(data, { verifier: stubVerifier, auth: adminAuth, tickets: ticketLedger });

const handlers = { guess1A2B, lobbyLogin: lobbyLoginHandler };

export const getFunctions = () => ({});
export const connectFunctionsEmulator = () => {};
export const httpsCallable = (functions, name) => async (data) => {
  try {
    return { data: await handlers[name](data) };
  } catch (error) {
    if (error instanceof GuessError) throw callableError(error.code, error.message);
    if (error instanceof LobbyLoginError) throw callableError('unauthenticated', error.message);
    throw error;
  }
};
