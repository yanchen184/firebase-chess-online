/**
 * 規則矩陣：每列對應 FIDE Laws of Chess（2023）的一條規則與一個分支。
 * ID 對到 openspec/acceptance.md 的 ACC-R*。
 */
import {
  applyMove, canCastle, checkGameOutcome, hasInsufficientMaterial, isInCheck, positionKey,
} from '../utils/chess';
import { toAlgebraic } from '../utils/chess/notation';
import { boardOf, countPositions, fromFen, legalTargets, pieceAt } from '../testSupport/chessPositions';

const pawnMove = (from, to, color) => ({ from, to, piece: { type: 'pawn', color } });
const UNMOVED_HOME = ['a1', 'e1', 'h1', 'a8', 'e8', 'h8'];

describe('ACC-R1 perft', () => {
  test.each([[1, 6], [2, 264], [3, 9467]])('Position 4 深度 %i 為 %i', (depth, expected) => {
    const board = fromFen('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1', ['a8', 'e8', 'h8']);
    expect(countPositions(board, 'white', depth)).toBe(expected);
  });

  test.each([[1, 6], [2, 264]])('Position 4 鏡像（黑先）深度 %i 為 %i', (depth, expected) => {
    const board = fromFen('r2q1rk1/pP1p2pp/Q4n2/bbp1p3/Np6/1B3NBn/pPPP1PPP/R3K2R', ['a1', 'e1', 'h1']);
    expect(countPositions(board, 'black', depth)).toBe(expected);
  });
});

describe('ACC-R3 王車易位（FIDE 3.8.2）', () => {
  const base = { e1: 'K', a1: 'R', h1: 'R', e8: 'k' };
  const castles = (pieces, unmoved = ['e1', 'a1', 'h1']) => {
    const board = boardOf(pieces, unmoved);
    return { kingside: canCastle(board, 'e1', 'kingside'), queenside: canCastle(board, 'e1', 'queenside'), board };
  };

  test.each([
    ['條件都滿足', base, undefined, true, true],
    ['王動過', base, ['a1', 'h1'], false, false],
    ['h 車動過', base, ['e1', 'a1'], false, true],
    ['a 車動過', base, ['e1', 'h1'], true, false],
    ['f1 有子', { ...base, f1: 'B' }, undefined, false, true],
    ['b1 有子（長易位車經過的格）', { ...base, b1: 'N' }, undefined, true, false],
    ['王被將軍', { ...base, e5: 'r' }, undefined, false, false],
    ['王經過的 f1 被攻擊', { ...base, f5: 'r' }, undefined, false, true],
    ['王落點 g1 被攻擊', { ...base, g5: 'r' }, undefined, false, true],
    ['王經過的 d1 被攻擊', { ...base, d5: 'r' }, undefined, true, false],
    ['只有 b1 被攻擊仍可長易位', { ...base, b5: 'r' }, undefined, true, true],
    ['車被攻擊仍可易位', { ...base, h5: 'r', a5: 'r' }, undefined, true, true],
  ])('%s', (name, pieces, unmoved, kingside, queenside) => {
    const result = castles(pieces, unmoved);
    expect(result.kingside).toBe(kingside);
    expect(result.queenside).toBe(queenside);
    expect(legalTargets(result.board, 'e1').includes('g1')).toBe(kingside);
    expect(legalTargets(result.board, 'e1').includes('c1')).toBe(queenside);
  });

  test('升變來的車不能易位', () => {
    const { board } = applyMove(boardOf({ e1: 'K', g7: 'P', e8: 'k' }, ['e1']), 'g7', 'h8', null, 'rook');
    const moved = applyMove(board, 'h8', 'h1').board;
    expect(canCastle(moved, 'e1', 'kingside')).toBe(false);
  });

  test('長易位後王在 c1、車在 d1', () => {
    const { board, moveInfo } = applyMove(boardOf(base, ['e1', 'a1', 'h1']), 'e1', 'c1');
    expect(moveInfo.isCastling).toBe(true);
    expect(pieceAt(board, 'c1').type).toBe('king');
    expect(pieceAt(board, 'd1').type).toBe('rook');
    expect(pieceAt(board, 'a1')).toBeNull();
  });
});

describe('ACC-R4 吃過路兵（FIDE 3.7.3）', () => {
  test('只限對方兵剛走兩格的下一步', () => {
    const board = boardOf({ e1: 'K', e8: 'k', e5: 'P', d5: 'p' });
    expect(legalTargets(board, 'e5', pawnMove('d7', 'd5', 'black'))).toContain('d6');
    expect(legalTargets(board, 'e5', pawnMove('d6', 'd5', 'black'))).not.toContain('d6');
    expect(legalTargets(board, 'e5', { from: 'e8', to: 'e7', piece: { type: 'king', color: 'black' } })).not.toContain('d6');
  });

  test('黑方也能吃過路兵', () => {
    const board = boardOf({ e1: 'K', e8: 'k', d4: 'p', e4: 'P' });
    const { board: after, moveInfo } = applyMove(board, 'd4', 'e3', pawnMove('e2', 'e4', 'white'));
    expect(moveInfo.isEnPassant).toBe(true);
    expect(pieceAt(after, 'e4')).toBeNull();
    expect(pieceAt(after, 'e3')).toMatchObject({ type: 'pawn', color: 'black' });
  });

  test('吃完會讓己王被橫向將軍時不合法', () => {
    const board = boardOf({ a5: 'K', b5: 'P', c5: 'p', h5: 'r', h8: 'k' });
    expect(legalTargets(board, 'b5', pawnMove('c7', 'c5', 'black'))).not.toContain('c6');
  });
});

describe('ACC-R5 升變（FIDE 3.7.5）', () => {
  test.each(['queen', 'rook', 'bishop', 'knight'])('吃子同時升變為 %s', (type) => {
    const { board, moveInfo } = applyMove(boardOf({ e1: 'K', h1: 'k', a7: 'P', b8: 'r' }), 'a7', 'b8', null, type);
    expect(pieceAt(board, 'b8')).toMatchObject({ type, color: 'white' });
    expect(moveInfo.isPromotion).toBe(true);
    expect(pieceAt(board, 'a7')).toBeNull();
  });

  test('黑兵到第一列升變', () => {
    const { board } = applyMove(boardOf({ e8: 'K', h8: 'k', c2: 'p' }), 'c2', 'c1', null, 'knight');
    expect(pieceAt(board, 'c1')).toMatchObject({ type: 'knight', color: 'black' });
  });

  test('升變的格子被擋住時不能直走', () => {
    expect(legalTargets(boardOf({ e1: 'K', h1: 'k', a7: 'P', a8: 'n' }), 'a7')).toEqual([]);
  });
});

describe('ACC-R6 將死優先（FIDE 5.1.1、9.6）', () => {
  const mate = boardOf({ h8: 'k', g7: 'Q', g6: 'K' });

  test('第 100 個無進展半步剛好將死，判將死不判 50 步', () => {
    const quiet = Array(100).fill({ piece: { type: 'queen' }, capturedPiece: null });
    expect(checkGameOutcome(mate, 'black', null, quiet)).toEqual({ winner: 'white', reason: 'Checkmate' });
  });

  test('將死時同時構成三次重複，判將死', () => {
    const key = positionKey(mate, 'black');
    const history = Array(9).fill(key);
    expect(checkGameOutcome(mate, 'black', null, [], history)).toEqual({ winner: 'white', reason: 'Checkmate' });
  });

  test('逼和優先於子力不足以外的和棋條件，結果都是和棋', () => {
    const stalemate = boardOf({ h8: 'k', f7: 'Q', g5: 'K' });
    expect(checkGameOutcome(stalemate, 'black')).toEqual({ winner: 'draw', reason: 'Stalemate' });
  });

  test('沒有終局條件時回傳 null', () => {
    expect(checkGameOutcome(boardOf({ e1: 'K', e8: 'k', a2: 'P' }), 'white')).toBeNull();
  });
});

describe('ACC-R7 死局面（FIDE 5.2.2）', () => {
  test.each([
    ['王對王', {}, true],
    ['王馬對王', { b1: 'N' }, true],
    ['王象對王', { c1: 'B' }, true],
    ['同色格多隻象（同一方）', { c1: 'B', e3: 'B' }, true],
    ['同色格多隻象（雙方）', { c1: 'B', f8: 'b', a3: 'b' }, true],
    ['王馬對王馬', { b1: 'N', b8: 'n' }, false],
    ['王象對王馬', { c1: 'B', b8: 'n' }, false],
    ['王雙馬對王', { b1: 'N', g1: 'N' }, false],
    ['異色格雙象', { c1: 'B', f1: 'B' }, false],
    ['王車對王', { a1: 'R' }, false],
    ['王兵對王', { a2: 'P' }, false],
  ])('%s → %s', (name, extra, expected) => {
    expect(hasInsufficientMaterial(boardOf({ e1: 'K', e8: 'k', ...extra }))).toBe(expected);
  });

  test('終局檢查回報子力不足', () => {
    expect(checkGameOutcome(boardOf({ e1: 'K', e8: 'k', b1: 'N' }), 'black'))
      .toEqual({ winner: 'draw', reason: 'Insufficient material' });
  });
});

describe('ACC-R8 記譜消歧義（FIDE 附錄 C.10）', () => {
  const san = (pieces, from, to, extra = {}) => {
    const board = boardOf(pieces, extra.unmoved);
    const piece = pieceAt(board, from);
    const { moveInfo } = applyMove(board, from, to, extra.lastMove ?? null, extra.promotion);
    const move = { ...moveInfo, from, to, piece: { type: piece.type, color: piece.color } };
    return toAlgebraic(move, { isCheck: Boolean(extra.check), isCheckmate: Boolean(extra.mate) }, board, extra.lastMove ?? null);
  };

  test.each([
    ['沒有同種棋子可到', { e1: 'K', h8: 'k', g1: 'N' }, 'g1', 'f3', 'Nf3'],
    ['檔不同時加檔', { e1: 'K', h8: 'k', b1: 'N', f1: 'N' }, 'b1', 'd2', 'Nbd2'],
    ['檔相同時加列', { e1: 'K', h8: 'k', a1: 'R', a5: 'R' }, 'a1', 'a3', 'R1a3'],
    ['檔列都撞時加整格', { a1: 'K', h8: 'k', e4: 'Q', h4: 'Q', h1: 'Q' }, 'h4', 'e1', 'Qh4e1'],
    ['只撞檔時用列', { a1: 'K', h8: 'k', d4: 'Q', h4: 'Q', h1: 'Q' }, 'h4', 'e1', 'Q4e1'],
    ['吃子時消歧義放在 x 前', { e1: 'K', h8: 'k', c3: 'N', g3: 'N', e4: 'p' }, 'c3', 'e4', 'Ncxe4'],
    ['被牽制的同種棋子不算對手', { e1: 'K', h8: 'k', c3: 'N', d2: 'N', b4: 'b', g1: 'q' }, 'c3', 'e4', 'Ne4'],
  ])('%s → %s', (name, pieces, from, to, expected) => {
    expect(san(pieces, from, to)).toBe(expected);
  });

  test('兵吃子用起點檔，升變加 =，將軍加 +，將死加 #', () => {
    expect(san({ e1: 'K', h8: 'k', e4: 'P', d5: 'p' }, 'e4', 'd5')).toBe('exd5');
    expect(san({ e1: 'K', h1: 'k', a7: 'P' }, 'a7', 'a8', { promotion: 'knight' })).toBe('a8=N');
    expect(san({ e1: 'K', h8: 'k', a1: 'R' }, 'a1', 'a8', { check: true })).toBe('Ra8+');
    expect(san({ e1: 'K', h8: 'k', a1: 'R' }, 'a1', 'a8', { mate: true })).toBe('Ra8#');
  });

  test('易位寫 O-O 與 O-O-O', () => {
    const pieces = { e1: 'K', a1: 'R', h1: 'R', e8: 'k' };
    expect(san(pieces, 'e1', 'g1', { unmoved: ['e1', 'a1', 'h1'] })).toBe('O-O');
    expect(san(pieces, 'e1', 'c1', { unmoved: ['e1', 'a1', 'h1'] })).toBe('O-O-O');
  });

  test('過路兵吃子寫成 exd6', () => {
    expect(san({ e1: 'K', e8: 'k', e5: 'P', d5: 'p' }, 'e5', 'd6', { lastMove: pawnMove('d7', 'd5', 'black') })).toBe('exd6');
  });
});

describe('雜項', () => {
  test('初始局面雙方都沒被將', () => {
    const board = fromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR', UNMOVED_HOME);
    expect(isInCheck(board, 'white')).toBe(false);
    expect(isInCheck(board, 'black')).toBe(false);
  });
});
