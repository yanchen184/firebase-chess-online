const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');
const { GuessError, planGuess } = require('./numberGuess');

initializeApp();

/**
 * Scores a 1A2B guess. The secret is kept in gameSecrets/{gameId}, which clients cannot read,
 * and is copied to the game document only when the game ends.
 */
exports.guess1A2B = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in required');
  }
  const { gameId, guess } = request.data || {};
  if (typeof gameId !== 'string' || gameId.length === 0 || gameId.includes('/')) {
    throw new HttpsError('invalid-argument', 'Invalid game id');
  }

  const db = getFirestore();
  const gameRef = db.collection('games').doc(gameId);
  const secretRef = db.collection('gameSecrets').doc(gameId);
  try {
    return await db.runTransaction(async (transaction) => {
      const [gameSnap, secretSnap] = await Promise.all([transaction.get(gameRef), transaction.get(secretRef)]);
      if (!gameSnap.exists) {
        throw new GuessError('not-found', 'Game not found');
      }
      const plan = planGuess({
        game: gameSnap.data(),
        storedSecret: secretSnap.exists ? secretSnap.get('secretNumber') : null,
        guess,
        uid: request.auth.uid,
        now: new Date().toISOString(),
      });
      if (!secretSnap.exists) {
        transaction.set(secretRef, { secretNumber: plan.secret });
      }
      transaction.update(gameRef, {
        ...plan.updates,
        ...(plan.removeLegacySecret ? { secretNumber: FieldValue.delete() } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return plan.result;
    });
  } catch (error) {
    if (error instanceof GuessError) {
      throw new HttpsError(error.code, error.message);
    }
    throw error;
  }
});
