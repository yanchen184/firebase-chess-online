import '@testing-library/jest-dom';
import { fireEvent, waitFor } from '@testing-library/react';
import Game from '../pages/Game';
import { createGame, joinGame, makeChessMove } from '../services/GameService';
import { boardOf, pieceAt } from '../testSupport/chessPositions';
import { ALICE, BOB, CAROL, clickMove, openGamePage, prepareBrowser, settle, squareOf } from '../testSupport/clients';
import { failWritesWhen, readCollection, readDocument, resetFirestore, seedDocument } from '../testSupport/fakeFirestore';

jest.mock('firebase/firestore', () => require('../testSupport/fakeFirestore'));
jest.mock('firebase/auth', () => require('../testSupport/fakeAuth'));
jest.mock('../services/firebase', () => ({ auth: {}, db: {} }));

const gameOf = (id) => readDocument(`games/${id}`);

const startGame = async (changes = {}) => {
  const id = await createGame(ALICE, BOB);
  await joinGame(id, BOB);
  seedDocument(`games/${id}`, { ...gameOf(id), ...changes });
  return id;
};

const openBoth = async (id) => ({
  white: await openGamePage(ALICE, id, Game),
  black: await openGamePage(BOB, id, Game),
});

const play = async (id, client, from, to) => {
  const count = gameOf(id).moves.length;
  clickMove(client, from, to);
  await waitFor(() => expect(gameOf(id).moves).toHaveLength(count + 1));
  await settle();
};

const systemMessages = (id) => readCollection(`games/${id}/messages`).filter(({ isSystem }) => isSystem);

/** 依 Firestore 文件大小公式估算欄位大小：字串為位元組數加 1，數字 8，布林與 null 為 1。 */
const storedSize = (value) => {
  if (typeof value === 'string') return Buffer.byteLength(value) + 1;
  if (typeof value === 'number') return 8;
  if (value === null || typeof value === 'boolean') return 1;
  if (Array.isArray(value)) return value.reduce((total, item) => total + storedSize(item), 0);
  return Object.entries(value).reduce((total, [key, item]) => total + storedSize(key) + storedSize(item), 0);
};

beforeEach(() => {
  resetFirestore();
  prepareBrowser();
});

describe('對局流程', () => {
  test('MATCH-01 建局後等待對手，加入後開始且白方先走', async () => {
    const id = await createGame(ALICE, BOB);
    expect(gameOf(id)).toMatchObject({ status: 'waiting', currentTurn: 'white' });
    await joinGame(id, BOB);
    expect(gameOf(id)).toMatchObject({ status: 'active', blackPlayer: { uid: BOB.uid } });
    await expect(joinGame(id, CAROL)).rejects.toThrow('Game already started or completed');
  });

  test('MATCH-02 走棋會同步給對手，沒輪到的一方在畫面上不能走', async () => {
    const id = await startGame();
    const { white, black } = await openBoth(id);
    clickMove(black, 'e7', 'e5');
    expect(black.container.querySelectorAll('.valid-move')).toHaveLength(0);
    await play(id, white, 'e2', 'e4');
    expect(squareOf(black.container, 'e4')).toHaveTextContent('♙');
    expect(black.container.querySelector('.your-turn')).not.toBeNull();
    expect(white.container.querySelector('.your-turn')).toBeNull();
    await play(id, black, 'e7', 'e5');
    expect(gameOf(id).moves).toHaveLength(2);
  });

  test('MATCH-03 走到將死後，雙方都看到勝方與原因', async () => {
    const id = await startGame();
    const { white, black } = await openBoth(id);
    await play(id, white, 'f2', 'f3');
    await play(id, black, 'e7', 'e5');
    await play(id, white, 'g2', 'g4');
    await play(id, black, 'd8', 'h4');
    await waitFor(() => expect(gameOf(id)).toMatchObject({ status: 'completed', winner: 'black' }));
    [white, black].forEach(({ container }) =>
      expect(container.querySelector('.game-result')).toHaveTextContent(/獲勝 - Checkmate/i)
    );
  });

  test('MATCH-04 兵走到底線時選馬，棋盤上就變成馬', async () => {
    const id = await startGame({ board: boardOf({ e1: 'K', h7: 'k', a7: 'P', b2: 'P' }) });
    const white = await openGamePage(ALICE, id, Game);
    clickMove(white, 'a7', 'a8');
    fireEvent.click(white.container.querySelectorAll('.promotion-option')[3]);
    await waitFor(() => expect(gameOf(id).moves).toHaveLength(1));
    expect(pieceAt(gameOf(id).board, 'a8')).toMatchObject({ type: 'knight', color: 'white' });
  });

  test('MATCH-05 提出和棋後對手可接受，也可拒絕', async () => {
    const id = await startGame();
    const { white, black } = await openBoth(id);
    fireEvent.click(white.ui.getByText('提出和棋'));
    fireEvent.click(await black.ui.findByText('拒絕'));
    fireEvent.click(await white.ui.findByText('提出和棋'));
    fireEvent.click(await black.ui.findByText('接受'));
    await waitFor(() => expect(gameOf(id)).toMatchObject({ status: 'completed', winner: 'draw', winReason: 'Agreement' }));
    expect(white.container.querySelector('.game-result')).toHaveTextContent('和棋 - Agreement');
  });

  test('MATCH-06 投降後由對手獲勝', async () => {
    const id = await startGame();
    const { white } = await openBoth(id);
    fireEvent.click(white.ui.getByText('投降'));
    await waitFor(() => expect(gameOf(id)).toMatchObject({ status: 'completed', winner: 'black', winReason: 'Resignation' }));
  });

  test('MATCH-07 聊天訊息同步給對手並標示發話方', async () => {
    const id = await startGame();
    const { white, black } = await openBoth(id);
    fireEvent.change(white.ui.getByPlaceholderText('輸入訊息...'), { target: { value: '請多指教' } });
    fireEvent.click(white.ui.getByText('發送'));
    expect(await black.ui.findByText('請多指教')).toBeInTheDocument();
    expect(black.container.querySelector('.username')).toHaveTextContent('小白 (白方)');
  });

  test('MATCH-08 非玩家開啟對局時列為觀眾，且不能走棋', async () => {
    const id = await startGame();
    const guest = await openGamePage(CAROL, id, Game);
    expect(await guest.ui.findByText('觀眾 (1)')).toBeInTheDocument();
    clickMove(guest, 'e2', 'e4');
    expect(guest.container.querySelectorAll('.valid-move')).toHaveLength(0);
    expect(guest.ui.queryByText('投降')).toBeNull();
    expect(guest.unmount).toThrow('cleanup is not a function');
  });
});

describe('對局缺口', () => {
  test('MATCH-G1 缺口：有人走棋後，觀戰者的頁面崩潰，觀眾紀錄也留著', async () => {
    const id = await startGame();
    const white = await openGamePage(ALICE, id, Game);
    const guest = await openGamePage(CAROL, id, Game);
    await guest.ui.findByText('觀眾 (1)');
    await play(id, white, 'e2', 'e4');
    expect(await guest.ui.findByTestId('crash')).toHaveTextContent('cleanup is not a function');
    expect(readDocument(`games/${id}/spectators/${CAROL.uid}`)).toMatchObject({ active: true });
  });

  test('MATCH-G2 缺口：走棋後「着法記錄」仍是空的，將死記成 +', async () => {
    const id = await startGame();
    const { white, black } = await openBoth(id);
    await play(id, white, 'f2', 'f3');
    await play(id, black, 'e7', 'e5');
    await play(id, white, 'g2', 'g4');
    await play(id, black, 'd8', 'h4');
    expect(white.container.querySelectorAll('.notation-item')).toHaveLength(0);
    expect(systemMessages(id).filter(({ type }) => type === 'move').map(({ move }) => move)).toContain('Qh4+');
  });

  test('MATCH-G3 缺口：投降的聊天室系統訊息是空白', async () => {
    const id = await startGame();
    const { white, black } = await openBoth(id);
    fireEvent.click(white.ui.getByText('投降'));
    await waitFor(() => expect(gameOf(id).status).toBe('completed'));
    const messages = black.container.querySelectorAll('.system-message');
    expect([...messages].map(({ textContent }) => textContent)).toEqual(['']);
  });

  test('MATCH-G4 缺口：棋步寫入失敗時，聊天室仍顯示已走棋，且整頁換成錯誤', async () => {
    const id = await startGame();
    const white = await openGamePage(ALICE, id, Game);
    failWritesWhen((operation, path) => operation === 'update' && path === `games/${id}`);
    clickMove(white, 'e2', 'e4');
    expect(await white.ui.findByText('無法更新遊戲')).toBeInTheDocument();
    expect(white.container.querySelector('.chess-square')).toBeNull();
    expect(gameOf(id).moves).toHaveLength(0);
    expect(systemMessages(id)).toMatchObject([{ type: 'move', move: 'e4' }]);
  });

  test('MATCH-G5 缺口：提和後雙方繼續走棋，提議仍在，提議者不能投降', async () => {
    const id = await startGame();
    const { white, black } = await openBoth(id);
    fireEvent.click(white.ui.getByText('提出和棋'));
    await white.ui.findByText('已提出和棋');
    await play(id, white, 'e2', 'e4');
    await play(id, black, 'e7', 'e5');
    expect(gameOf(id).drawOfferBy).toBe('white');
    expect(white.ui.getByText('投降')).toBeDisabled();
  });

  test('MATCH-G6 缺口：服務層接受沒輪到的一方與不合法的棋步', async () => {
    const id = await startGame();
    const queen = { type: 'queen', color: 'black' };
    await makeChessMove(id, 'd8', 'd1', queen, boardOf({ e8: 'k', d1: 'q' }), {});
    expect(gameOf(id).moves).toHaveLength(1);
    expect(pieceAt(gameOf(id).board, 'd1')).toMatchObject(queen);
  });

  test('MATCH-G7 缺口：未受邀的人可以加入，建局者也可以加入自己的局', async () => {
    const invited = await createGame(ALICE, BOB);
    await joinGame(invited, CAROL);
    expect(gameOf(invited)).toMatchObject({ status: 'active', blackPlayer: { uid: CAROL.uid } });
    const own = await createGame(ALICE, BOB);
    await joinGame(own, ALICE);
    expect(gameOf(own)).toMatchObject({ whitePlayer: { uid: ALICE.uid }, blackPlayer: { uid: ALICE.uid } });
  });

  test('MATCH-G8 缺口：第 100 個沒有吃子或動兵的半步走完仍不判和，第 101 步才判', async () => {
    const quiet = { from: 'a1', to: 'a2', piece: { type: 'rook', color: 'white' } };
    const id = await startGame({
      board: boardOf({ e1: 'K', e8: 'k', a1: 'R', h8: 'r' }),
      moves: Array(99).fill(quiet),
      boardPositions: [],
      currentTurn: 'black',
    });
    const { white, black } = await openBoth(id);
    await play(id, black, 'h8', 'h7');
    expect(gameOf(id)).toMatchObject({ status: 'active' });
    await play(id, white, 'a1', 'a2');
    await waitFor(() => expect(gameOf(id)).toMatchObject({ status: 'completed', winner: 'draw' }));
  });

  test('MATCH-G9 缺口：每步都把整個棋盤再存進同一份文件，起始棋盤約 2 KB', async () => {
    const id = await startGame();
    const white = await openGamePage(ALICE, id, Game);
    const before = gameOf(id).boardPositions.length;
    await play(id, white, 'e2', 'e4');
    expect(gameOf(id).boardPositions).toHaveLength(before + 1);
    const size = storedSize(gameOf(id).boardPositions[0]);
    expect(size).toBeGreaterThan(1900);
    expect(size).toBeLessThan(2100);
  });
});
