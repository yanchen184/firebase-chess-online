const test = require('node:test');
const assert = require('node:assert/strict');
const { generateSecret, isValidNumber, planGuess, scoreGuess } = require('./numberGuess');

const game = (overrides = {}) => ({
  gameType: '1a2b',
  status: 'active',
  currentTurn: 'player2',
  player1: { uid: 'alice', displayName: 'Alice' },
  player2: { uid: 'bob', displayName: 'Bob' },
  guesses: [],
  remainingGuesses: 10,
  ...overrides,
});
const now = '2026-12-06T00:00:00.000Z';
const expectError = (fn, message) => assert.throws(fn, (error) => error.message === message);

test('generateSecret 產生 4 位不重複且首位非 0 的數字', () => {
  for (let i = 0; i < 500; i += 1) {
    const secret = generateSecret();
    assert.match(secret, /^[1-9]\d{3}$/);
    assert.equal(new Set(secret).size, 4);
  }
});

test('scoreGuess 計算 A 與 B', () => {
  assert.deepEqual(scoreGuess('1234', '1243'), { a: 2, b: 2 });
  assert.deepEqual(scoreGuess('1234', '5678'), { a: 0, b: 0 });
  assert.deepEqual(scoreGuess('1234', '1234'), { a: 4, b: 0 });
});

test('isValidNumber 只接受 4 位不重複數字字串', () => {
  assert.equal(isValidNumber('0123'), true);
  ['1123', '123', '12345', 'abcd', 1234, null].forEach((value) => assert.equal(isValidNumber(value), false));
});

test('進行中的猜測不把答案寫進對局文件', () => {
  const plan = planGuess({ game: game(), storedSecret: '1234', guess: '1243', uid: 'bob', now });
  assert.deepEqual(plan.result, { a: 2, b: 2, isWin: false, isGameOver: false, remainingGuesses: 9 });
  assert.equal(plan.updates.currentTurn, 'player1');
  assert.equal('secretNumber' in plan.updates, false);
  assert.deepEqual(plan.updates.guesses, [{ guess: '1243', a: 2, b: 2, player: 'player2', playerName: 'Bob', timestamp: now }]);
});

test('沒有答案時產生新答案，舊版對局的明文答案會搬走並移除', () => {
  const fresh = planGuess({ game: game(), storedSecret: null, guess: '5678', uid: 'bob', now });
  assert.equal(isValidNumber(fresh.secret), true);
  assert.equal(fresh.removeLegacySecret, false);

  const legacy = planGuess({ game: game({ secretNumber: '9876' }), storedSecret: null, guess: '5678', uid: 'bob', now });
  assert.equal(legacy.secret, '9876');
  assert.equal(legacy.removeLegacySecret, true);
  assert.deepEqual([legacy.result.a, legacy.result.b], [1, 2]);
});

test('猜中時結束對局並公開答案', () => {
  const plan = planGuess({ game: game(), storedSecret: '1234', guess: '1234', uid: 'bob', now });
  assert.equal(plan.result.isWin, true);
  assert.equal(plan.removeLegacySecret, false);
  assert.deepEqual(
    [plan.updates.status, plan.updates.winner, plan.updates.winReason, plan.updates.secretNumber],
    ['completed', 'player2', 'Guessed the number', '1234']
  );
});

test('用完次數時以和局結束並公開答案', () => {
  const plan = planGuess({ game: game({ remainingGuesses: 1 }), storedSecret: '1234', guess: '5678', uid: 'bob', now });
  assert.equal(plan.result.isGameOver, true);
  assert.deepEqual([plan.updates.winner, plan.updates.winReason, plan.updates.secretNumber], ['draw', 'Ran out of guesses', '1234']);
});

test('拒絕非參與者、非輪到的玩家、非進行中對局與不合法猜測', () => {
  expectError(() => planGuess({ game: game(), storedSecret: '1234', guess: '5678', uid: 'carol', now }), 'You are not a player in this game');
  expectError(() => planGuess({ game: game(), storedSecret: '1234', guess: '5678', uid: 'alice', now }), 'Not your turn');
  expectError(() => planGuess({ game: game({ status: 'waiting' }), storedSecret: '1234', guess: '5678', uid: 'bob', now }), 'Game not active');
  expectError(() => planGuess({ game: game({ gameType: 'chess' }), storedSecret: '1234', guess: '5678', uid: 'bob', now }), 'Not a 1A2B game');
  expectError(() => planGuess({ game: game(), storedSecret: '1234', guess: '1123', uid: 'bob', now }), 'Invalid guess. Must be 4 unique digits.');
});
