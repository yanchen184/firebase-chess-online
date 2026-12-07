import {
  applyMove, canCastle, checkGameOutcome, hasInsufficientMaterial, initialBoardSetup, isFiftyMoveRule, isInCheck,
  isThreefoldRepetition, normalizePositionHistory, positionKey,
} from '../utils/chess';
import { boardOf, countPositions, fromFen, legalTargets, pieceAt, playFromStart } from '../testSupport/chessPositions';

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

  test('RULE-08 同一局面鍵出現三次即判三次重複', () => {
    const key = positionKey(initialBoardSetup(), 'white');
    expect(isThreefoldRepetition([key, key])).toBe(false);
    expect(isThreefoldRepetition([key, key, key])).toBe(true);
  });
});

describe('舊版局面紀錄', () => {
  const cycle = [['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8']];

  test('RULE-13 舊版 { board, enPassantTarget } 紀錄換算的局面鍵與 positionKey 相同', () => {
    const played = playFromStart([['e2', 'e4'], ['g8', 'f6'], ['e4', 'e5'], ['d7', 'd5'], ['b1', 'c3'], ['c7', 'c5']]);
    expect(normalizePositionHistory(played.records)).toEqual(played.keys);
    expect(played.keys[4]).toMatch(/ white KQkq d6$/);
    expect(played.keys[6]).toMatch(/ white KQkq -$/);
  });

  test('RULE-13 舊版紀錄以索引奇偶決定輪到方，起始局面第三次出現時判三次重複', () => {
    const { records } = playFromStart([...cycle, ...cycle]);
    expect(isThreefoldRepetition(records.slice(0, 8))).toBe(false);
    expect(isThreefoldRepetition(records)).toBe(true);
    expect(isThreefoldRepetition([records[0], records[2], records[4]])).toBe(false);
  });

  test('RULE-13 舊版紀錄與局面鍵混用時一起計數', () => {
    const { records, keys } = playFromStart([...cycle, ...cycle]);
    expect(isThreefoldRepetition([...records.slice(0, 5), ...keys.slice(5)])).toBe(true);
  });
});

describe('過路兵與王的安全', () => {
  test('RULE-09 過路兵吃子後會露出己王時不是合法步', () => {
    const board = boardOf({ a5: 'K', h5: 'r', b5: 'P', c5: 'p', h8: 'k' });
    expect(legalTargets(board, 'b5', pawnMove('c7', 'c5', 'black'))).toEqual(['b6']);
  });

  test.each([[1, 14], [2, 191], [3, 2812]])('RULE-09 含過路兵牽制的局面深度 %i 為 %i', (depth, expected) => {
    expect(countPositions(fromFen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8'), 'white', depth)).toBe(expected);
  });

  test('RULE-10 能用過路兵吃掉將軍的兵時不是將死', () => {
    const board = boardOf({ h4: 'K', h5: 'P', a8: 'k', g5: 'p', c8: 'b', a3: 'r', g8: 'r' });
    const lastMove = pawnMove('g7', 'g5', 'black');
    expect(legalTargets(board, 'h5', lastMove)).toContain('g6');
    expect(checkGameOutcome(board, 'white', lastMove)).toBeNull();
    const { board: after } = applyMove(board, 'h5', 'g6', lastMove);
    expect(pieceAt(after, 'g5')).toBeNull();
    expect(isInCheck(after, 'white')).toBe(false);
  });
});

describe('和棋判定', () => {
  test.each([
    ['同色格單象', { c1: 'B', f8: 'b' }, true],
    ['異色格單象', { c1: 'B', c8: 'b' }, false],
  ])('RULE-11 雙方各剩一隻象：%s', (name, extra, expected) => {
    expect(hasInsufficientMaterial(boardOf({ e1: 'K', e8: 'k', ...extra }))).toBe(expected);
  });

  const playKeys = (moves) => moves.reduce(
    ({ board, turn, keys }, [from, to]) => {
      const piece = pieceAt(board, from);
      const next = applyMove(board, from, to).board;
      const nextTurn = turn === 'white' ? 'black' : 'white';
      return { board: next, turn: nextTurn, keys: [...keys, positionKey(next, nextTurn, { from, to, piece })] };
    },
    { board: initialBoardSetup(), turn: 'white', keys: [positionKey(initialBoardSetup(), 'white')] }
  ).keys;

  test('RULE-12 馬走出再走回，起始局面第三次出現時判三次重複', () => {
    const cycle = [['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8']];
    const keys = playKeys([...cycle, ...cycle]);
    expect(keys).toHaveLength(9);
    expect(isThreefoldRepetition(keys.slice(0, 8))).toBe(false);
    expect(isThreefoldRepetition(keys)).toBe(true);
  });

  test('RULE-12 輪到的一方不同或易位權不同時不算同一局面', () => {
    const board = boardOf({ e1: 'K', h1: 'R', e8: 'k' }, ['e1', 'h1']);
    expect(positionKey(board, 'white')).not.toBe(positionKey(board, 'black'));
    const walked = applyMove(applyMove(board, 'e1', 'f1').board, 'f1', 'e1').board;
    expect(positionKey(walked, 'white')).not.toBe(positionKey(board, 'white'));
    expect(isThreefoldRepetition([board, walked, walked].map((b) => positionKey(b, 'white')))).toBe(false);
  });

  test('RULE-12 只有能合法吃過路兵時才把過路兵格算進局面', () => {
    const lastMove = pawnMove('b2', 'b4', 'white');
    const capturable = boardOf({ e1: 'K', a4: 'k', b4: 'P', c4: 'p' });
    const pinned = boardOf({ e1: 'K', a4: 'k', b4: 'P', c4: 'p', h4: 'R' });
    const noPawn = boardOf({ e1: 'K', a4: 'k', b4: 'P' });
    expect(positionKey(capturable, 'black', lastMove).endsWith(' b3')).toBe(true);
    expect(positionKey(pinned, 'black', lastMove).endsWith(' -')).toBe(true);
    expect(positionKey(noPawn, 'black', lastMove)).toBe(positionKey(noPawn, 'black'));
  });
});
