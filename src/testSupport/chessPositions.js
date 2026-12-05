/** 測試用棋盤：用 { e1: 'K', e8: 'k' } 擺子，大寫為白方，未寫明時視為已走過。 */
import { applyMove, calculatePieceMoves, isPromotionMove, wouldMoveResultInCheck } from '../utils/chess';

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
