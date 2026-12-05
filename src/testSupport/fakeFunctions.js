/**
 * 測試用的 firebase/functions。guess1A2B 以 functions/numberGuess.js 的 planGuess 在假 Firestore 上執行，
 * 呼叫者是 fakeAuth 目前登入的使用者。
 */
import { readSignedInUser } from './fakeAuth';
import { readDocument, seedDocument } from './fakeFirestore';

const { GuessError, planGuess } = require('../../functions/numberGuess');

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

const handlers = { guess1A2B };

export const getFunctions = () => ({});
export const connectFunctionsEmulator = () => {};
export const httpsCallable = (functions, name) => async (data) => {
  try {
    return { data: handlers[name](data) };
  } catch (error) {
    if (error instanceof GuessError) throw callableError(error.code, error.message);
    throw error;
  }
};
