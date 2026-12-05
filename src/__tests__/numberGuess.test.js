import '@testing-library/jest-dom';
import { fireEvent, waitFor } from '@testing-library/react';
import Game1A2B from '../pages/Game1A2B';
import { createGame, joinGame, make1A2BGuess } from '../services/GameService';
import { analyzeGuess, isValidGuess } from '../utils/1a2b';
import { ALICE, BOB, CAROL, openGamePage, prepareBrowser } from '../testSupport/clients';
import { signInAs } from '../testSupport/fakeAuth';
import { readDocument, resetFirestore, seedDocument } from '../testSupport/fakeFirestore';

const { generateSecret } = require('../../functions/numberGuess');

jest.mock('firebase/firestore', () => require('../testSupport/fakeFirestore'));
jest.mock('firebase/auth', () => require('../testSupport/fakeAuth'));
jest.mock('firebase/functions', () => require('../testSupport/fakeFunctions'));
jest.mock('../services/firebase', () => ({ auth: {}, db: {}, functions: {} }));

const gameOf = (id) => readDocument(`games/${id}`);

const startGame = async () => {
  const id = await createGame(ALICE, BOB, '1a2b');
  await joinGame(id, BOB);
  seedDocument(`gameSecrets/${id}`, { secretNumber: '1234' });
  return id;
};

const guessAs = (user, id, guess) => {
  signInAs(user);
  return make1A2BGuess(id, guess);
};

const submitGuess = (ui, guess) => {
  fireEvent.change(ui.getByPlaceholderText('輸入4位不同的數字'), { target: { value: guess } });
  fireEvent.click(ui.getByRole('button', { name: '提交' }));
};

beforeEach(() => {
  resetFirestore();
  prepareBrowser();
  signInAs(null);
});

test('GUESS-01 位置與數字都對算 A，只有數字對算 B', () => {
  expect(analyzeGuess('1234', '1234')).toMatchObject({ a: 4, b: 0 });
  expect(analyzeGuess('1243', '1234')).toMatchObject({ a: 2, b: 2 });
  expect(analyzeGuess('5678', '1234')).toMatchObject({ a: 0, b: 0 });
});

test('GUESS-02 只接受四位不重複數字，系統題目也符合', () => {
  expect(['1234', '1123', '123', 'abcd'].map((guess) => Boolean(isValidGuess(guess)))).toEqual([true, false, false, false]);
  Array.from({ length: 200 }, generateSecret).forEach((number) => {
    expect(number).toMatch(/^[1-9]\d{3}$/);
    expect(isValidGuess(number)).toBe(true);
  });
});

test('GUESS-03 服務層由 player2 先猜、雙方輪流，猜中即獲勝', async () => {
  const id = await startGame();
  await expect(guessAs(ALICE, id, '5678')).rejects.toThrow('Not your turn');
  await guessAs(BOB, id, '5678');
  expect(await guessAs(ALICE, id, '1234')).toMatchObject({ a: 4, isWin: true, isGameOver: true });
  expect(gameOf(id)).toMatchObject({ status: 'completed', winner: 'player1', winReason: 'Guessed the number' });
});

test('GUESS-04 雙方合計 10 次都沒猜中就是和局', async () => {
  const id = await startGame();
  for (let turn = 0; turn < 10; turn += 1) {
    await guessAs(turn % 2 === 0 ? BOB : ALICE, id, '5678');
  }
  expect(gameOf(id)).toMatchObject({ status: 'completed', winner: 'draw', remainingGuesses: 0 });
});

test('GUESS-05 player2 打開 1A2B 對局頁可提交猜測，猜測歷史與聊天室都顯示結果', async () => {
  const id = await startGame();
  const { ui } = await openGamePage(BOB, id, Game1A2B);
  expect(ui.queryByTestId('crash')).toBeNull();
  submitGuess(ui, '1243');
  await waitFor(() => expect(gameOf(id)).toMatchObject({ currentTurn: 'player1', guesses: [{ guess: '1243', a: 2, b: 2 }] }));
  expect(await ui.findByText('2A2B')).toBeInTheDocument();
  expect(await ui.findByText(/猜了/)).toHaveTextContent(`${BOB.displayName} 猜了 1243：2A2B`);
});

test('GUESS-06 對局進行中答案只存在 gameSecrets，終局才寫回對局文件', async () => {
  const id = await createGame(ALICE, BOB, '1a2b');
  await joinGame(id, BOB);
  expect(gameOf(id)).not.toHaveProperty('secretNumber');

  await guessAs(BOB, id, '5678');
  const secret = readDocument(`gameSecrets/${id}`).secretNumber;
  expect(secret).toMatch(/^[1-9]\d{3}$/);
  expect(gameOf(id)).not.toHaveProperty('secretNumber');

  await guessAs(ALICE, id, secret);
  expect(gameOf(id)).toMatchObject({ status: 'completed', winner: 'player1', secretNumber: secret });
});

test('GUESS-07 舊對局文件裡的明文答案在第一次猜測時搬到 gameSecrets 並從對局文件移除', async () => {
  const id = await createGame(ALICE, BOB, '1a2b');
  await joinGame(id, BOB);
  seedDocument(`games/${id}`, { ...gameOf(id), secretNumber: '9876' });

  expect(await guessAs(BOB, id, '5678')).toMatchObject({ a: 1, b: 2, isGameOver: false });
  expect(readDocument(`gameSecrets/${id}`)).toEqual({ secretNumber: '9876' });
  expect(gameOf(id)).not.toHaveProperty('secretNumber');
  expect(await guessAs(ALICE, id, '9876')).toMatchObject({ isWin: true });
});

test('GUESS-08 非輪到的玩家看得到停用的輸入框與等待文字，輪到時可輸入', async () => {
  const id = await startGame();
  const alice = await openGamePage(ALICE, id, Game1A2B);
  expect(alice.ui.getByPlaceholderText('輸入4位不同的數字')).toBeDisabled();
  expect(alice.ui.getByText(`等待 ${BOB.displayName} 猜測`)).toBeInTheDocument();
  expect(alice.ui.queryByText(/設定好秘密數字/)).toBeNull();
  alice.unmount();

  const bob = await openGamePage(BOB, id, Game1A2B);
  expect(bob.ui.getByPlaceholderText('輸入4位不同的數字')).toBeEnabled();
  expect(bob.ui.getByText('(你的回合)')).toBeInTheDocument();
  submitGuess(bob.ui, '5678');
  await waitFor(() => expect(bob.ui.getByPlaceholderText('輸入4位不同的數字')).toBeDisabled());
  expect(bob.ui.getByText(`等待 ${ALICE.displayName} 猜測`)).toBeInTheDocument();
  bob.unmount();

  const carol = await openGamePage(CAROL, id, Game1A2B);
  expect(carol.ui.queryByPlaceholderText('輸入4位不同的數字')).toBeNull();
});

test('GUESS-09 等待中：建立者看到等待受邀者文字，受邀者可從 1A2B 頁加入', async () => {
  const id = await createGame(ALICE, BOB, '1a2b');
  const alice = await openGamePage(ALICE, id, Game1A2B);
  expect(alice.ui.getByText(`等待 ${BOB.email} 加入，可把本頁網址傳給對方`)).toBeInTheDocument();
  alice.unmount();

  const carol = await openGamePage(CAROL, id, Game1A2B);
  expect(carol.ui.getByText('等待受邀玩家加入')).toBeInTheDocument();
  expect(carol.ui.queryByRole('button', { name: '加入對局' })).toBeNull();
  carol.unmount();

  const bob = await openGamePage(BOB, id, Game1A2B);
  fireEvent.click(bob.ui.getByRole('button', { name: '加入對局' }));
  await waitFor(() => expect(gameOf(id)).toMatchObject({ status: 'active', player2: { uid: BOB.uid } }));
  expect(await bob.ui.findByText('(你的回合)')).toBeInTheDocument();
  expect(bob.ui.getByPlaceholderText('輸入4位不同的數字')).toBeEnabled();
});

test('GUESS-10 終局時雙方都看到答案，結果文字依觀看者而定', async () => {
  const id = await startGame();
  const bob = await openGamePage(BOB, id, Game1A2B);
  submitGuess(bob.ui, '1234');
  expect(await bob.ui.findByText('恭喜！你猜出了正確的數字！')).toBeInTheDocument();
  expect(bob.ui.getByText('1234', { selector: '.secret-number span' })).toBeInTheDocument();
  expect(bob.ui.queryByPlaceholderText('輸入4位不同的數字')).toBeNull();
  bob.unmount();

  const alice = await openGamePage(ALICE, id, Game1A2B);
  expect(alice.ui.getByText(`${BOB.displayName} 先猜出答案，你輸了`)).toBeInTheDocument();
  expect(alice.ui.getByText('1234', { selector: '.secret-number span' })).toBeInTheDocument();
});

test('GUESS-12 1A2B 雙方玩家開頁不會被登記成觀眾，旁觀者才會', async () => {
  const id = await startGame();
  for (const player of [ALICE, BOB]) {
    const page = await openGamePage(player, id, Game1A2B);
    await waitFor(() => expect(page.ui.getByText('觀眾 (0)')).toBeInTheDocument());
    expect(readDocument(`games/${id}/spectators/${player.uid}`)).toBeFalsy();
    page.unmount();
  }
  await openGamePage(CAROL, id, Game1A2B);
  await waitFor(() => expect(readDocument(`games/${id}/spectators/${CAROL.uid}`)).toMatchObject({ uid: CAROL.uid }));
});

test('GUESS-11 和局時雙方看到和局文字與答案', async () => {
  const id = await startGame();
  seedDocument(`games/${id}`, { ...gameOf(id), remainingGuesses: 1 });
  await guessAs(BOB, id, '5678');
  const alice = await openGamePage(ALICE, id, Game1A2B);
  expect(alice.ui.getByText('雙方都沒在 10 次內猜出答案，和局')).toBeInTheDocument();
  expect(alice.ui.getByText('1234', { selector: '.secret-number span' })).toBeInTheDocument();
});
