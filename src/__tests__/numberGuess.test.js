import '@testing-library/jest-dom';
import { fireEvent, waitFor } from '@testing-library/react';
import Game1A2B from '../pages/Game1A2B';
import { createGame, joinGame, make1A2BGuess } from '../services/GameService';
import { analyzeGuess, generateNumberFor1A2B, isValidGuess } from '../utils/1a2b';
import { ALICE, BOB, openGamePage, prepareBrowser } from '../testSupport/clients';
import { readDocument, resetFirestore, seedDocument } from '../testSupport/fakeFirestore';

jest.mock('firebase/firestore', () => require('../testSupport/fakeFirestore'));
jest.mock('firebase/auth', () => require('../testSupport/fakeAuth'));
jest.mock('../services/firebase', () => ({ auth: {}, db: {} }));

const gameOf = (id) => readDocument(`games/${id}`);

const startGame = async () => {
  const id = await createGame(ALICE, BOB, '1a2b');
  await joinGame(id, BOB);
  seedDocument(`games/${id}`, { ...gameOf(id), secretNumber: '1234' });
  return id;
};

beforeEach(() => {
  resetFirestore();
  prepareBrowser();
});

test('GUESS-01 位置與數字都對算 A，只有數字對算 B', () => {
  expect(analyzeGuess('1234', '1234')).toMatchObject({ a: 4, b: 0 });
  expect(analyzeGuess('1243', '1234')).toMatchObject({ a: 2, b: 2 });
  expect(analyzeGuess('5678', '1234')).toMatchObject({ a: 0, b: 0 });
});

test('GUESS-02 只接受四位不重複數字，系統題目也符合', () => {
  expect(['1234', '1123', '123', 'abcd'].map((guess) => Boolean(isValidGuess(guess)))).toEqual([true, false, false, false]);
  Array.from({ length: 200 }, generateNumberFor1A2B).forEach((number) => {
    expect(String(number)).toMatch(/^[1-9]\d{3}$/);
    expect(isValidGuess(String(number))).toBe(true);
  });
});

test('GUESS-03 服務層由 player2 先猜、雙方輪流，猜中即獲勝', async () => {
  const id = await startGame();
  await expect(make1A2BGuess(id, '5678', ALICE.uid)).rejects.toThrow('Not your turn');
  await make1A2BGuess(id, '5678', BOB.uid);
  expect(await make1A2BGuess(id, '1234', ALICE.uid)).toMatchObject({ a: 4, isWin: true, isGameOver: true });
  expect(gameOf(id)).toMatchObject({ status: 'completed', winReason: 'Guessed the number' });
});

test('GUESS-04 雙方合計 10 次都沒猜中就是和局', async () => {
  const id = await startGame();
  for (let turn = 0; turn < 10; turn += 1) {
    await make1A2BGuess(id, '5678', turn % 2 === 0 ? BOB.uid : ALICE.uid);
  }
  expect(gameOf(id)).toMatchObject({ status: 'completed', winner: 'draw', remainingGuesses: 0 });
});

test('GUESS-05 player2 打開 1A2B 對局頁可提交猜測，猜測歷史與聊天室都顯示結果', async () => {
  const id = await startGame();
  const { ui } = await openGamePage(BOB, id, Game1A2B);
  expect(ui.queryByTestId('crash')).toBeNull();
  fireEvent.change(ui.getByPlaceholderText('輸入4位不同的數字'), { target: { value: '1243' } });
  fireEvent.click(ui.getByRole('button', { name: '提交' }));
  await waitFor(() => expect(gameOf(id)).toMatchObject({ currentTurn: 'player1', guesses: [{ guess: '1243', a: 2, b: 2 }] }));
  expect(await ui.findByText('2A2B')).toBeInTheDocument();
  expect(await ui.findByText(/猜了/)).toHaveTextContent(`${BOB.displayName} 猜了 1243：2A2B`);
});

test('GUESS-G2 缺口：答案以明文存在雙方頁面都會讀取的對局文件', async () => {
  const id = await createGame(ALICE, BOB, '1a2b');
  await joinGame(id, BOB);
  expect(gameOf(id)).toMatchObject({ status: 'active', secretNumber: expect.stringMatching(/^\d{4}$/) });
});
