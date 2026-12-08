import { calculatePieceMoves } from './moves';
import { wouldMoveResultInCheck } from './rules/check';

const PIECE_LETTERS = {
  king: 'K',
  queen: 'Q',
  rook: 'R',
  bishop: 'B',
  knight: 'N',
  pawn: '',
};

/**
 * 同種同色、也能合法走到同一格的其他棋子時，依 FIDE 附錄 C.10 加起點：先用檔，檔相同用列，兩者都撞才用整格。
 * @param {Array<{position: string, piece: object|null}>} board 走棋前的棋盤
 * @returns {string}
 */
const disambiguation = (board, move, lastMove) => {
  if (!board || move.piece.type === 'pawn' || move.piece.type === 'king') return '';
  const rivals = board
    .filter(({ position, piece }) =>
      position !== move.from && piece?.type === move.piece.type && piece.color === move.piece.color)
    .filter(({ position, piece }) =>
      calculatePieceMoves(board, position, piece, lastMove).includes(move.to)
      && !wouldMoveResultInCheck(board, position, move.to, piece.color, lastMove))
    .map(({ position }) => position);
  if (rivals.length === 0) return '';
  const [file, rank] = move.from;
  if (!rivals.some((position) => position[0] === file)) return file;
  if (!rivals.some((position) => position[1] === rank)) return rank;
  return move.from;
};

/**
 * 產生代數記譜（SAN）。
 * @param {{from: string, to: string, piece: {type: string, color: string}, capturedPiece?: object|null,
 *   isEnPassant?: boolean, isCastling?: boolean, castlingDirection?: string,
 *   isPromotion?: boolean, promotionPiece?: string}} move
 * @param {{isCheck: boolean, isCheckmate: boolean}} result
 * @param {Array<object>} [board] 走棋前的棋盤，給了才會加消歧義的起點
 * @param {object|null} [lastMove] 走棋前的上一步，判斷過路兵用
 * @returns {string}
 */
export const toAlgebraic = (move, { isCheck, isCheckmate }, board = null, lastMove = null) => {
  const suffix = isCheckmate ? '#' : isCheck ? '+' : '';
  if (move.isCastling) {
    return (move.castlingDirection === 'kingside' ? 'O-O' : 'O-O-O') + suffix;
  }
  const isCapture = Boolean(move.capturedPiece) || Boolean(move.isEnPassant);
  const prefix = move.piece.type === 'pawn' && isCapture ? move.from.charAt(0) : PIECE_LETTERS[move.piece.type];
  const origin = disambiguation(board, move, lastMove);
  const promotion = move.isPromotion ? `=${PIECE_LETTERS[move.promotionPiece]}` : '';
  return `${prefix}${origin}${isCapture ? 'x' : ''}${move.to}${promotion}${suffix}`;
};
