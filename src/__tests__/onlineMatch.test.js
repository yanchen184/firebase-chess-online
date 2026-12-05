import '@testing-library/jest-dom';
import { fireEvent, waitFor } from '@testing-library/react';
import Game from '../pages/Game';
import { createGame, joinGame, makeChessMove } from '../services/GameService';
import { boardOf, pieceAt, playFromStart } from '../testSupport/chessPositions';
import { ALICE, BOB, CAROL, clickMove, openGamePage, prepareBrowser, settle, squareOf } from '../testSupport/clients';
import { failWritesWhen, readCollection, readDocument, resetFirestore, seedDocument } from '../testSupport/fakeFirestore';

jest.mock('firebase/firestore', () => require('../testSupport/fakeFirestore'));
jest.mock('firebase/auth', () => require('../testSupport/fakeAuth'));
jest.mock('firebase/functions', () => require('../testSupport/fakeFunctions'));
jest.mock('../services/firebase', () => ({ auth: {}, db: {}, functions: {} }));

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
    guest.unmount();
    expect(readDocument(`games/${id}/spectators/${CAROL.uid}`)).toBeUndefined();
  });
});

describe('對局回歸', () => {
  test('MATCH-09 有人走棋後，觀戰者看到新局面，離開後觀眾紀錄移除', async () => {
    const id = await startGame();
    const white = await openGamePage(ALICE, id, Game);
    const guest = await openGamePage(CAROL, id, Game);
    await guest.ui.findByText('觀眾 (1)');
    await play(id, white, 'e2', 'e4');
    await waitFor(() => expect(squareOf(guest.container, 'e4')).toHaveTextContent('♙'));
    expect(guest.ui.queryByTestId('crash')).toBeNull();
    guest.unmount();
    expect(readDocument(`games/${id}/spectators/${CAROL.uid}`)).toBeUndefined();
  });

  test('MATCH-10 着法記錄存進對局並顯示，將死記成 #', async () => {
    const id = await startGame();
    const { white, black } = await openBoth(id);
    await play(id, white, 'f2', 'f3');
    await play(id, black, 'e7', 'e5');
    await play(id, white, 'g2', 'g4');
    await play(id, black, 'd8', 'h4');
    expect(gameOf(id).notation).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    await waitFor(() => expect(white.container.querySelectorAll('.notation-item').length).toBeGreaterThan(0));
    expect(white.container.textContent).toContain('Qh4#');
    expect(systemMessages(id).filter(({ type }) => type === 'move').map(({ move }) => move)).toContain('Qh4#');
  });

  test('MATCH-11 棋步寫入失敗時，顯示錯誤、棋盤仍在、聊天室沒有走棋訊息', async () => {
    const id = await startGame();
    const white = await openGamePage(ALICE, id, Game);
    failWritesWhen((operation, path) => operation === 'update' && path === `games/${id}`);
    clickMove(white, 'e2', 'e4');
    expect(await white.ui.findByRole('alert')).toHaveTextContent('無法更新遊戲');
    expect(white.container.querySelector('.chess-square')).not.toBeNull();
    expect(gameOf(id).moves).toHaveLength(0);
    expect(systemMessages(id).filter(({ type }) => type === 'move')).toHaveLength(0);
  });

  test('MATCH-12 提和後有人走棋，提議清除，提議者仍可投降', async () => {
    const id = await startGame();
    const { white, black } = await openBoth(id);
    fireEvent.click(white.ui.getByText('提出和棋'));
    await white.ui.findByText('已提出和棋');
    expect(white.ui.getByText('投降')).toBeEnabled();
    await play(id, white, 'e2', 'e4');
    expect(gameOf(id).drawOfferBy).toBeNull();
    await play(id, black, 'e7', 'e5');
    expect(white.ui.getByText('投降')).toBeEnabled();
  });

  test('MATCH-13 服務層拒絕沒輪到的一方、不合法的棋步與非玩家', async () => {
    const id = await startGame();
    await expect(makeChessMove(id, { from: 'e7', to: 'e5' }, BOB.uid)).rejects.toThrow('Not your turn');
    await expect(makeChessMove(id, { from: 'd1', to: 'd8' }, ALICE.uid)).rejects.toThrow('Illegal move');
    await expect(makeChessMove(id, { from: 'e7', to: 'e5' }, ALICE.uid)).rejects.toThrow('Illegal move');
    await expect(makeChessMove(id, { from: 'e2', to: 'e4' }, CAROL.uid)).rejects.toThrow('You are not a player in this game');
    expect(gameOf(id).moves).toHaveLength(0);
    const { notation } = await makeChessMove(id, { from: 'e2', to: 'e4' }, ALICE.uid);
    expect(notation).toBe('e4');
    expect(pieceAt(gameOf(id).board, 'e4')).toMatchObject({ type: 'pawn', color: 'white' });
  });

  test('MATCH-14 未受邀的人與建局者都不能加入，email 大小寫不同仍可加入', async () => {
    const invited = await createGame(ALICE, BOB);
    await expect(joinGame(invited, CAROL)).rejects.toThrow('You were not invited to this game');
    await expect(joinGame(invited, ALICE)).rejects.toThrow('You cannot join your own game');
    expect(gameOf(invited)).toMatchObject({ status: 'waiting', blackPlayer: { uid: null } });
    await joinGame(invited, { ...BOB, email: 'Bob@Example.TEST' });
    expect(gameOf(invited)).toMatchObject({ status: 'active', blackPlayer: { uid: BOB.uid } });
  });

  test('MATCH-15 不能邀請自己，也不能用格式錯誤的 email 建局', async () => {
    await expect(createGame(ALICE, { email: ALICE.email })).rejects.toThrow('You cannot invite yourself');
    await expect(createGame(ALICE, { email: 'not-an-email' })).rejects.toThrow('Invalid opponent email');
    expect(readCollection('games')).toHaveLength(0);
  });

  test('MATCH-16 第 100 個沒有吃子或動兵的半步走完即判和', async () => {
    const quiet = { from: 'a1', to: 'a2', piece: { type: 'rook', color: 'white' } };
    const id = await startGame({
      board: boardOf({ e1: 'K', e8: 'k', a1: 'R', h8: 'r' }),
      moves: Array(99).fill(quiet),
      boardPositions: [],
      currentTurn: 'black',
    });
    const { black } = await openBoth(id);
    await play(id, black, 'h8', 'h7');
    await waitFor(() => expect(gameOf(id)).toMatchObject({ status: 'completed', winner: 'draw' }));
  });

  test('MATCH-17 投降的聊天室系統訊息寫出投降方', async () => {
    const id = await startGame();
    const { white, black } = await openBoth(id);
    fireEvent.click(white.ui.getByText('投降'));
    await waitFor(() => expect(gameOf(id).status).toBe('completed'));
    const messages = black.container.querySelectorAll('.system-message');
    expect([...messages].map(({ textContent }) => textContent)).toEqual(['小白 投降了']);
  });
});

describe('局面紀錄與受邀者', () => {
  test('MATCH-18 每步只追加一筆不到 100 位元組的局面鍵，整份文件增加不到 500 位元組', async () => {
    const id = await startGame();
    const white = await openGamePage(ALICE, id, Game);
    const before = gameOf(id);
    await play(id, white, 'e2', 'e4');
    const after = gameOf(id);
    expect(after.boardPositions).toHaveLength(before.boardPositions.length + 1);
    after.boardPositions.forEach((key) => expect(storedSize(key)).toBeLessThan(100));
    expect(storedSize(after) - storedSize(before)).toBeLessThan(500);
  });

  test('MATCH-19 線上對局雙方馬走出走回兩輪，起始局面第三次出現時判和', async () => {
    const id = await startGame();
    const cycle = [['g1', 'f3', ALICE], ['g8', 'f6', BOB], ['f3', 'g1', ALICE], ['f6', 'g8', BOB]];
    const moves = [...cycle, ...cycle];
    for (const [index, [from, to, player]] of moves.entries()) {
      expect(gameOf(id).status).toBe('active');
      await makeChessMove(id, { from, to }, player.uid);
      if (index === moves.length - 2) expect(gameOf(id).status).toBe('active');
    }
    expect(gameOf(id)).toMatchObject({ status: 'completed', winner: 'draw', winReason: 'Threefold repetition' });
  });

  test('MATCH-22 舊版 boardPositions 存檔可繼續走棋，紀錄轉成局面鍵並延續三次重複判定', async () => {
    const cycle = [['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8']];
    const legacy = playFromStart([...cycle, ['g1', 'f3'], ['g8', 'f6']]);
    const id = await startGame({
      board: legacy.board,
      moves: legacy.moves,
      lastMove: legacy.lastMove,
      boardPositions: legacy.records,
      currentTurn: 'white',
    });
    const white = await openGamePage(ALICE, id, Game);
    await play(id, white, 'f3', 'g1');
    expect(gameOf(id).status).toBe('active');
    expect(gameOf(id).boardPositions).toEqual(playFromStart([...cycle, ...cycle.slice(0, 3)]).keys);
    await makeChessMove(id, { from: 'f6', to: 'g8' }, BOB.uid);
    expect(gameOf(id)).toMatchObject({ status: 'completed', winner: 'draw', winReason: 'Threefold repetition' });
    expect(gameOf(id).boardPositions.every((key) => typeof key === 'string')).toBe(true);
  });

  test('MATCH-20 受邀者加入前開啟對局頁，不列為觀眾並看到受邀身分', async () => {
    const id = await createGame(ALICE, BOB);
    const invitee = await openGamePage(BOB, id, Game);
    await settle();
    expect(readCollection(`games/${id}/spectators`)).toHaveLength(0);
    expect(invitee.container.querySelector('.black-player')).toHaveTextContent('(你，受邀尚未加入)');
    const stranger = await openGamePage(CAROL, id, Game);
    await waitFor(() => expect(readCollection(`games/${id}/spectators`)).toHaveLength(1));
    expect(stranger.container.querySelector('.black-player')).not.toHaveTextContent('受邀尚未加入');
  });
});

describe('升變', () => {
  const promotionGame = (pieces, changes = {}) => startGame({ board: boardOf(pieces), ...changes });

  test('MATCH-23 服務層升變：沒指定升為后，可指定升為馬，吃子同時升變，着法記成 =Q／=N', async () => {
    const id = await promotionGame({ e1: 'K', h6: 'k', a7: 'P', b7: 'P', c8: 'r' });
    const queen = await makeChessMove(id, { from: 'a7', to: 'a8' }, ALICE.uid);
    expect(queen.notation).toBe('a8=Q');
    expect(pieceAt(gameOf(id).board, 'a8')).toMatchObject({ type: 'queen', color: 'white' });
    await makeChessMove(id, { from: 'h6', to: 'h5' }, BOB.uid);
    const knight = await makeChessMove(id, { from: 'b7', to: 'c8', promotionPiece: 'knight' }, ALICE.uid);
    expect(knight.notation).toBe('bxc8=N');
    expect(pieceAt(gameOf(id).board, 'c8')).toMatchObject({ type: 'knight', color: 'white' });
    expect(pieceAt(gameOf(id).board, 'b7')).toBeNull();
    expect(gameOf(id).lastMove).toMatchObject({ isPromotion: true, promotionPiece: 'knight', capturedPiece: { type: 'rook' } });
  });

  test('MATCH-24 服務層拒絕升為王、兵或不存在的棋子，棋局不變', async () => {
    const id = await promotionGame({ e1: 'K', h6: 'k', a7: 'P' });
    for (const promotionPiece of ['king', 'pawn', 'dragon']) {
      await expect(makeChessMove(id, { from: 'a7', to: 'a8', promotionPiece }, ALICE.uid)).rejects.toThrow('Invalid promotion piece');
    }
    expect(gameOf(id).moves).toHaveLength(0);
    expect(pieceAt(gameOf(id).board, 'a7')).toMatchObject({ type: 'pawn', color: 'white' });
    await makeChessMove(id, { from: 'a7', to: 'a8', promotionPiece: 'rook' }, ALICE.uid);
    expect(pieceAt(gameOf(id).board, 'a8')).toMatchObject({ type: 'rook', color: 'white' });
  });

  test('MATCH-25 黑方從畫面升變為后並將軍，白方看到新棋子與輪到自己', async () => {
    const id = await promotionGame({ a1: 'K', h8: 'k', b2: 'p', h2: 'P' }, { currentTurn: 'black' });
    const { white, black } = await openBoth(id);
    clickMove(black, 'b2', 'b1');
    expect(black.ui.getByText('選擇升變棋子')).toBeInTheDocument();
    expect(black.container.querySelectorAll('.promotion-option')).toHaveLength(4);
    fireEvent.click(black.container.querySelectorAll('.promotion-option')[0]);
    await waitFor(() => expect(gameOf(id).moves).toHaveLength(1));
    await settle();
    expect(pieceAt(gameOf(id).board, 'b1')).toMatchObject({ type: 'queen', color: 'black' });
    expect(gameOf(id).notation).toEqual(['b1=Q+']);
    expect(squareOf(white.container, 'b1')).toHaveTextContent('♛');
    expect(white.container.querySelector('.your-turn')).not.toBeNull();
    expect(black.ui.queryByText('選擇升變棋子')).toBeNull();
  });
});