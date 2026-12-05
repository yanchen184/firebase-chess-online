/** 測試用棋盤：用 { e1: 'K', e8: 'k' } 擺子，大寫為白方，未寫明時視為已走過。 */
import {
  applyMove, calculatePieceMoves, initialBoardSetup, isPromotionMove, positionKey, wouldMoveResultInCheck,
} from '../utils/chess';

const TYPES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
const SQUARES = [8, 7, 6, 5, 4, 3, 2, 1].flatMap((rank) => [...'abcdefgh'].map((file) => `${file}${rank}`));

export const boardOf = (pieces, unmoved = []) =>
  SQUARES.map((position) => {
    const symbol = pieces[position];
    if (!symbol) return { position, piece: null };
    const color = symbol === symbol.toUpperCase() ? 'white' : 'black';
    return { position, piece: { type: TYPES[symbol.toLowerCase()], color, hasMoved: !unmoved.includes(position) } };
  });

export const fromFen = (placement, unmoved) => {
  const symbols = [...placement.replace(/\//g, '')].flatMap((symbol) =>
    /\d/.test(symbol) ? Array(Number(symbol)).fill(null) : [symbol]
  );
  return boardOf(Object.fromEntries(SQUARES.map((position, index) => [position, symbols[index]])), unmoved);
};

export const pieceAt = (board, position) => board.find((square) => square.position === position).piece;

/** 與 ChessBoard 相同的算法：先算走法，再濾掉會讓己王被將的。 */
export const legalTargets = (board, from, lastMove = null) => {
  const piece = pieceAt(board, from);
  return calculatePieceMoves(board, from, piece, lastMove)
    .filter((to) => !wouldMoveResultInCheck(board, from, to, piece.color, lastMove))
    .sort();
};

export const countPositions = (board, color, depth, lastMove = null) => {
  if (depth === 0) return 1;
  return board
    .filter(({ piece }) => piece?.color === color)
    .flatMap(({ position, piece }) =>
      legalTargets(board, position, lastMove).flatMap((to) =>
        (isPromotionMove(position, to, piece) ? ['queen', 'rook', 'bishop', 'knight'] : [null]).map((promotion) => ({
          from: position, to, piece, promotion,
        }))
      )
    )
    .reduce((total, { from, to, piece, promotion }) => {
      const next = applyMove(board, from, to, lastMove, promotion);
      const opponent = color === 'white' ? 'black' : 'white';
      return total + countPositions(next.board, opponent, depth - 1, { from, to, piece });
    }, 0);
};

/**
 * 從起始局面依序走棋，同時產生舊版 boardPositions（{ board, enPassantTarget }，enPassantTarget 為兵走兩格的落點）、
 * positionKey 局面鍵，以及對局文件需要的 board、moves、lastMove。
 */
export const playFromStart = (moves) => moves.reduce(
  (state, [from, to]) => {
    const piece = pieceAt(state.board, from);
    const { board, moveInfo } = applyMove(state.board, from, to, state.lastMove, 'queen');
    const turn = piece.color === 'white' ? 'black' : 'white';
    const move = { ...moveInfo, from, to, piece: { type: piece.type, color: piece.color } };
    const doublePush = piece.type === 'pawn' && Math.abs(Number(from[1]) - Number(to[1])) === 2;
    return {
      board,
      turn,
      lastMove: move,
      moves: [...state.moves, move],
      records: [...state.records, { board, enPassantTarget: doublePush ? to : null }],
      keys: [...state.keys, positionKey(board, turn, move)],
    };
  },
  {
    board: initialBoardSetup(),
    turn: 'white',
    lastMove: null,
    moves: [],
    records: [{ board: initialBoardSetup(), enPassantTarget: null }],
    keys: [positionKey(initialBoardSetup(), 'white')],
  }
);
