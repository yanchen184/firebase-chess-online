import {
  applyMove, canCastle, checkGameOutcome, hasInsufficientMaterial, initialBoardSetup, isFiftyMoveRule, isInCheck,
  isThreefoldRepetition,
} from '../utils/chess';
import { boardOf, countPositions, fromFen, legalTargets, pieceAt } from '../testSupport/chessPositions';

const pawnMove = (from, to, color) => ({ from, to, piece: { type: 'pawn', color } });

describe('走法', () => {
  test.each([[1, 20], [2, 400], [3, 8902]])('RULE-01 起始局面深度 %i 的走法總數為 %i', (depth, expected) => {
    expect(countPositions(initialBoardSetup(), 'white', depth)).toBe(expected);
  });

  test.each([[1, 48], [2, 2039]])('RULE-01 含雙方易位與過路兵的局面深度 %i 為 %i', (depth, expected) => {
    const board = fromFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R', ['a1', 'e1', 'h1', 'a8', 'e8', 'h8']);
    expect(countPositions(board, 'white', depth)).toBe(expected);
  });

  test.each([[1, 44], [2, 1486]])('RULE-01 含升變與牽制的局面深度 %i 為 %i', (depth, expected) => {
    const board = fromFen('rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R', ['e1', 'h1']);
    expect(countPositions(board, 'white', depth)).toBe(expected);
  });

  test('RULE-02 王與車沒動過且路徑安全時可以易位，車一起移動', () => {
    const board = boardOf({ e1: 'K', h1: 'R', a1: 'R', e8: 'k' }, ['e1', 'h1', 'a1']);
    expect(legalTargets(board, 'e1')).toEqual(expect.arrayContaining(['c1', 'g1']));
    const { board: after } = applyMove(board, 'e1', 'g1');
    expect(pieceAt(after, 'g1').type).toBe('king');
    expect(pieceAt(after, 'f1').type).toBe('rook');
    expect(pieceAt(after, 'h1')).toBeNull();
  });

  test('RULE-02 王經過的格子被攻擊或王動過時不能易位', () => {
    const attacked = boardOf({ e1: 'K', h1: 'R', e8: 'k', f8: 'r' }, ['e1', 'h1']);
    const moved = boardOf({ e1: 'K', h1: 'R', e8: 'k' }, ['h1']);
    expect(canCastle(attacked, 'e1', 'kingside')).toBe(false);
    expect(legalTargets(attacked, 'e1')).not.toContain('g1');
    expect(legalTargets(moved, 'e1')).not.toContain('g1');
  });

  test('RULE-03 過路兵只在對方剛走兩格後可吃，並移除被吃的兵', () => {
    const board = boardOf({ e1: 'K', e8: 'k', e5: 'P', d5: 'p' });
    const lastMove = pawnMove('d7', 'd5', 'black');
    expect(legalTargets(board, 'e5', lastMove)).toEqual(['d6', 'e6']);
    expect(legalTargets(board, 'e5', { from: 'e7', to: 'e8', piece: { type: 'king', color: 'black' } })).toEqual(['e6']);
    const { board: after, moveInfo } = applyMove(board, 'e5', 'd6', lastMove);
    expect(moveInfo.isEnPassant).toBe(true);
    expect(pieceAt(after, 'd5')).toBeNull();
  });

  test.each(['queen', 'rook', 'bishop', 'knight'])('RULE-04 兵到底線可升變為 %s', (type) => {
    const { board } = applyMove(boardOf({ e1: 'K', h8: 'k', a7: 'P' }), 'a7', 'a8', null, type);
    expect(pieceAt(board, 'a8')).toMatchObject({ type, color: 'white' });
  });
});

describe('終局', () => {
  test('RULE-05 被將且無合法步為將死，未被將且無合法步為逼和', () => {
    const mate = boardOf({ h8: 'k', g7: 'Q', g6: 'K' });
    const stalemate = boardOf({ h8: 'k', f7: 'Q', g5: 'K' });
    expect(checkGameOutcome(mate, 'black')).toEqual({ winner: 'white', reason: 'Checkmate' });
    expect(checkGameOutcome(stalemate, 'black')).toEqual({ winner: 'draw', reason: 'Stalemate' });
  });

  test.each([
    ['雙王', {}, true],
    ['單象', { c1: 'B' }, true],
    ['單馬', { c1: 'N' }, true],
    ['異色格單象', { c1: 'B', c8: 'b' }, false],
    ['單兵', { c2: 'P' }, false],
  ])('RULE-06 子力不足：%s', (name, extra, expected) => {
    expect(hasInsufficientMaterial(boardOf({ e1: 'K', e8: 'k', ...extra }))).toBe(expected);
  });

  test('RULE-07 連續 100 個半步沒有動兵與吃子才算 50 步和棋', () => {
    const quiet = Array(100).fill({ piece: { type: 'knight' }, capturedPiece: null });
    expect(isFiftyMoveRule(quiet)).toBe(true);
    expect(isFiftyMoveRule([...quiet.slice(1)])).toBe(false);
    expect(isFiftyMoveRule([...quiet.slice(1), { piece: { type: 'pawn' } }])).toBe(false);
  });

  test('RULE-08 同一棋盤紀錄出現三次即判三次重複', () => {
    const position = { board: initialBoardSetup(), enPassantTarget: null };
    expect(isThreefoldRepetition([position, position])).toBe(false);
    expect(isThreefoldRepetition([position, position, position])).toBe(true);
  });
});

describe('缺口：目前的錯誤行為', () => {
  test('RULE-G1 缺口：過路兵吃子後會露出己王，仍被當成合法', () => {
    const board = boardOf({ a5: 'K', h5: 'r', b5: 'P', c5: 'p', h8: 'k' });
    expect(legalTargets(board, 'b5', pawnMove('c7', 'c5', 'black'))).toContain('c6');
    const { board: after } = applyMove(board, 'b5', 'c6', pawnMove('c7', 'c5', 'black'));
    expect(['b5', 'c5', 'd5', 'e5', 'f5', 'g5'].map((square) => pieceAt(after, square))).toEqual(Array(6).fill(null));
  });

  test('RULE-G1 缺口：深度 2 的走法總數為 193，正確值是 191', () => {
    expect(countPositions(fromFen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8'), 'white', 2)).toBe(193);
  });

  test('RULE-G2 缺口：能用過路兵吃掉將軍的兵，仍判成將死', () => {
    const board = boardOf({ h4: 'K', h5: 'P', a8: 'k', g5: 'p', c8: 'b', a3: 'r', g8: 'r' });
    const lastMove = pawnMove('g7', 'g5', 'black');
    expect(legalTargets(board, 'h5', lastMove)).not.toContain('g6');
    expect(checkGameOutcome(board, 'white', lastMove)).toEqual({ winner: 'black', reason: 'Checkmate' });
    const { board: after } = applyMove(board, 'h5', 'g6', lastMove);
    expect(pieceAt(after, 'g5')).toBeNull();
    expect(isInCheck(after, 'white')).toBe(false);
  });

  test('RULE-G3 缺口：雙方各剩一隻同色格的象，沒有判和', () => {
    expect(hasInsufficientMaterial(boardOf({ e1: 'K', e8: 'k', c1: 'B', f8: 'b' }))).toBe(false);
  });

  test('RULE-G4 缺口：馬走出再走回，起始局面出現三次仍不判重複', () => {
    const cycle = [['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8']];
    const boards = [...cycle, ...cycle].reduce(
      (history, [from, to]) => [...history, applyMove(history[history.length - 1], from, to).board],
      [initialBoardSetup()]
    );
    expect(boards).toHaveLength(9);
    expect(isThreefoldRepetition(boards.map((board) => ({ board, enPassantTarget: null })))).toBe(false);
  });
});
