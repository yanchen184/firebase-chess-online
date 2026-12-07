import '@testing-library/jest-dom';
import { fireEvent, waitFor } from '@testing-library/react';
import Game1A2B from '../pages/Game1A2B';
import { analyzeGuess, isValidGuess } from '../utils/1a2b';
import { ALICE, BOB, CAROL, openGamePage, prepareBrowser } from '../testSupport/clients';
import { readGame, readMessages, seedGame } from '../testSupport/fakeServer';
import { createInvite, startGame as startMatch } from '../testSupport/matches';

const { generateSecret } = require('../../server/src/rules.js');

const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min));

/** 開一局 1A2B，答案固定為 1234。 */
const startGame = () => startMatch({ secretNumber: '1234' }, '1a2b');

const guess = (api, id, value) => api(`/api/games/${id}/guess`, { method: 'POST', body: { guess: value } });

const submitGuess = (ui, value) => {
  fireEvent.change(ui.getByPlaceholderText('輸入4位不同的數字'), { target: { value } });
  fireEvent.click(ui.getByRole('button', { name: '提交' }));
};

beforeEach(() => {
  prepareBrowser();
});

test('GUESS-01 位置與數字都對算 A，只有數字對算 B', () => {
  expect(analyzeGuess('1234', '1234')).toMatchObject({ a: 4, b: 0 });
  expect(analyzeGuess('1243', '1234')).toMatchObject({ a: 2, b: 2 });
  expect(analyzeGuess('5678', '1234')).toMatchObject({ a: 0, b: 0 });
});

test('GUESS-02 只接受四位不重複數字，伺服器出的題目也符合', () => {
  expect(['1234', '1123', '123', 'abcd'].map((value) => Boolean(isValidGuess(value)))).toEqual([true, false, false, false]);
  Array.from({ length: 200 }, () => generateSecret(randomInt)).forEach((number) => {
    expect(number).toMatch(/^[1-9]\d{3}$/);
    expect(isValidGuess(number)).toBe(true);
  });
});

test('GUESS-03 受邀者先猜、雙方輪流，猜中即獲勝', async () => {
  const { id, alice, bob } = await startGame();
  await expect(guess(alice, id, '5678')).rejects.toThrow('還沒輪到你');
  await guess(bob, id, '5678');
  expect((await guess(alice, id, '1234')).result).toMatchObject({ a: 4, isWin: true, isGameOver: true });
  expect(readGame(id)).toMatchObject({ status: 'completed', winner: 'player1', winReason: 'Guessed the number' });
});

test('GUESS-04 雙方合計 10 次都沒猜中就是和局', async () => {
  const { id, alice, bob } = await startGame();
  for (let turn = 0; turn < 10; turn += 1) {
    await guess(turn % 2 === 0 ? bob : alice, id, '5678');
  }
  expect(readGame(id)).toMatchObject({ status: 'completed', winner: 'draw', remainingGuesses: 0 });
});

test('GUESS-05 受邀者在 1A2B 頁提交猜測，猜測歷史與聊天室都顯示結果', async () => {
  const { id } = await startGame();
  const { ui } = await openGamePage(BOB, id, Game1A2B);
  expect(ui.queryByTestId('crash')).toBeNull();
  submitGuess(ui, '1243');
  await waitFor(() => expect(readGame(id)).toMatchObject({ currentTurn: 'player1', guesses: [{ guess: '1243', a: 2, b: 2 }] }));
  expect(await ui.findByText('2A2B')).toBeInTheDocument();
  expect(await ui.findByText(/猜了/)).toHaveTextContent(`${BOB.displayName} 猜了 1243：2A2B`);
});

test('GUESS-06 對局進行中 API 回應不含答案，終局才公開', async () => {
  const { id, alice, bob } = await startMatch({}, '1a2b');
  expect((await alice(`/api/games/${id}`)).game.secretNumber).toBeNull();

  await guess(bob, id, '5678');
  const secret = readGame(id).secretNumber;
  expect(secret).toMatch(/^[1-9]\d{3}$/);
  expect((await bob(`/api/games/${id}`)).game.secretNumber).toBeNull();
  expect((await alice('/api/games')).games[0].secretNumber).toBeNull();

  const { game } = await guess(alice, id, secret);
  expect(game).toMatchObject({ status: 'completed', winner: 'player1', secretNumber: secret });
});

test('GUESS-08 非輪到的玩家看得到停用的輸入框與等待文字，輪到時可輸入', async () => {
  const { id } = await startGame();
  const alice = await openGamePage(ALICE, id, Game1A2B);
  expect(alice.ui.getByPlaceholderText('輸入4位不同的數字')).toBeDisabled();
  expect(alice.ui.getByText(`等待 ${BOB.displayName} 猜測`)).toBeInTheDocument();

  const bob = await openGamePage(BOB, id, Game1A2B);
  expect(bob.ui.getByPlaceholderText('輸入4位不同的數字')).toBeEnabled();
  expect(bob.ui.getByText('(你的回合)')).toBeInTheDocument();
  submitGuess(bob.ui, '5678');
  expect(await bob.ui.findByText(`等待 ${ALICE.displayName} 猜測`)).toBeInTheDocument();
  expect(bob.ui.getByPlaceholderText('輸入4位不同的數字')).toBeDisabled();

  const carol = await openGamePage(CAROL, id, Game1A2B);
  expect(carol.ui.queryByPlaceholderText('輸入4位不同的數字')).toBeNull();
});

test('GUESS-09 等待中：建立者看到受邀玩家代碼，受邀者可從 1A2B 頁加入', async () => {
  const { id } = await createInvite('1a2b');
  const alice = await openGamePage(ALICE, id, Game1A2B);
  expect(alice.ui.getByText(`等待 玩家代碼 ${BOB.uid} 加入，可把本頁網址傳給對方`)).toBeInTheDocument();

  const carol = await openGamePage(CAROL, id, Game1A2B);
  expect(carol.ui.getByText('等待受邀玩家加入')).toBeInTheDocument();
  expect(carol.ui.queryByRole('button', { name: '加入對局' })).toBeNull();

  const bob = await openGamePage(BOB, id, Game1A2B);
  fireEvent.click(bob.ui.getByRole('button', { name: '加入對局' }));
  await waitFor(() => expect(readGame(id)).toMatchObject({ status: 'active', player2: { uid: BOB.uid } }));
  expect(await bob.ui.findByText('(你的回合)')).toBeInTheDocument();
  expect(bob.ui.getByPlaceholderText('輸入4位不同的數字')).toBeEnabled();
});

test('GUESS-10 終局時雙方都看到答案，結果文字依觀看者而定', async () => {
  const { id } = await startGame();
  const bob = await openGamePage(BOB, id, Game1A2B);
  submitGuess(bob.ui, '1234');
  expect(await bob.ui.findByText('恭喜！你猜出了正確的數字！')).toBeInTheDocument();
  expect(bob.ui.getByText('1234', { selector: '.secret-number span' })).toBeInTheDocument();
  expect(bob.ui.queryByPlaceholderText('輸入4位不同的數字')).toBeNull();

  const alice = await openGamePage(ALICE, id, Game1A2B);
  expect(alice.ui.getByText(`${BOB.displayName} 先猜出答案，你輸了`)).toBeInTheDocument();
  expect(alice.ui.getByText('1234', { selector: '.secret-number span' })).toBeInTheDocument();
  expect(readMessages(id).filter(({ type }) => type === 'game-result')).toHaveLength(1);
});

test('GUESS-11 和局時雙方看到和局文字與答案', async () => {
  const { id, bob } = await startMatch({ secretNumber: '1234', remainingGuesses: 1 }, '1a2b');
  await guess(bob, id, '5678');
  const alice = await openGamePage(ALICE, id, Game1A2B);
  expect(alice.ui.getByText('雙方都沒在 10 次內猜出答案，和局')).toBeInTheDocument();
  expect(alice.ui.getByText('1234', { selector: '.secret-number span' })).toBeInTheDocument();
});

test('GUESS-12 1A2B 雙方玩家開頁不會被登記成觀眾，旁觀者才會', async () => {
  const { id } = await startGame();
  for (const player of [ALICE, BOB]) {
    const page = await openGamePage(player, id, Game1A2B);
    await waitFor(() => expect(page.ui.getByText('觀眾 (0)')).toBeInTheDocument());
  }
  const carol = await openGamePage(CAROL, id, Game1A2B);
  expect(await carol.ui.findByText('觀眾 (1)')).toBeInTheDocument();
});
