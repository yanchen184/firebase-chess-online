const { randomInt } = require('crypto');

const MAX_GUESSES = 10;

class GuessError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const isValidNumber = (value) => typeof value === 'string' && /^\d{4}$/.test(value) && new Set(value).size === 4;

/** Four distinct digits; the first digit is not 0. */
const generateSecret = () => {
  const digits = [];
  while (digits.length < 4) {
    const digit = String(randomInt(digits.length === 0 ? 1 : 0, 10));
    if (!digits.includes(digit)) digits.push(digit);
  }
  return digits.join('');
};

const scoreGuess = (secret, guess) => [...guess].reduce(
  (score, digit, index) => {
    if (secret[index] === digit) return { ...score, a: score.a + 1 };
    if (secret.includes(digit)) return { ...score, b: score.b + 1 };
    return score;
  },
  { a: 0, b: 0 }
);

/**
 * Validates a guess and computes the game update.
 * @param {Object} input
 * @param {Object} input.game - Current game document
 * @param {string|null} input.storedSecret - Secret from gameSecrets/{gameId}, if it exists
 * @param {*} input.guess - Guess sent by the client
 * @param {string} input.uid - Caller's uid
 * @param {string} input.now - ISO timestamp for the guess record
 * @returns {{secret: string, updates: Object, removeLegacySecret: boolean,
 *   result: {a: number, b: number, isWin: boolean, isGameOver: boolean, remainingGuesses: number}}}
 */
const planGuess = ({ game, storedSecret, guess, uid, now }) => {
  if (game.gameType !== '1a2b') throw new GuessError('failed-precondition', 'Not a 1A2B game');
  if (game.status !== 'active') throw new GuessError('failed-precondition', 'Game not active');
  const player = [['player1', game.player1], ['player2', game.player2]].find(([, info]) => info && info.uid === uid);
  if (!player) throw new GuessError('permission-denied', 'You are not a player in this game');
  if (player[0] !== game.currentTurn) throw new GuessError('failed-precondition', 'Not your turn');
  if (!isValidNumber(guess)) throw new GuessError('invalid-argument', 'Invalid guess. Must be 4 unique digits.');

  const legacySecret = isValidNumber(game.secretNumber) ? game.secretNumber : null;
  const secret = storedSecret || legacySecret || generateSecret();
  const { a, b } = scoreGuess(secret, guess);
  const remainingGuesses = (Number.isInteger(game.remainingGuesses) ? game.remainingGuesses : MAX_GUESSES) - 1;
  const isWin = a === 4;
  const isGameOver = isWin || remainingGuesses <= 0;

  const updates = {
    guesses: [...(game.guesses || []), { guess, a, b, player: player[0], playerName: player[1].displayName || null, timestamp: now }],
    remainingGuesses,
    currentTurn: player[0] === 'player1' ? 'player2' : 'player1',
  };
  if (isGameOver) {
    Object.assign(updates, {
      status: 'completed',
      winner: isWin ? player[0] : 'draw',
      winReason: isWin ? 'Guessed the number' : 'Ran out of guesses',
      secretNumber: secret,
    });
  }
  return {
    secret,
    updates,
    removeLegacySecret: Boolean(legacySecret) && !isGameOver,
    result: { a, b, isWin, isGameOver, remainingGuesses },
  };
};

module.exports = { GuessError, MAX_GUESSES, generateSecret, isValidNumber, planGuess, scoreGuess };
