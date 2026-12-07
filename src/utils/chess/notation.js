const PIECE_LETTERS = {
  king: 'K',
  queen: 'Q',
  rook: 'R',
  bishop: 'B',
  knight: 'N',
  pawn: '',
};

/**
 * 產生代數記譜（不含同種棋子的起點消歧義）。
 * @param {{from: string, to: string, piece: {type: string}, capturedPiece?: object|null,
 *   isEnPassant?: boolean, isCastling?: boolean, castlingDirection?: string,
 *   isPromotion?: boolean, promotionPiece?: string}} move
 * @param {{isCheck: boolean, isCheckmate: boolean}} result
 * @returns {string}
 */
export const toAlgebraic = (move, { isCheck, isCheckmate }) => {
  const suffix = isCheckmate ? '#' : isCheck ? '+' : '';
  if (move.isCastling) {
    return (move.castlingDirection === 'kingside' ? 'O-O' : 'O-O-O') + suffix;
  }
  const isCapture = Boolean(move.capturedPiece) || Boolean(move.isEnPassant);
  const prefix = move.piece.type === 'pawn' && isCapture ? move.from.charAt(0) : PIECE_LETTERS[move.piece.type];
  const promotion = move.isPromotion ? `=${PIECE_LETTERS[move.promotionPiece]}` : '';
  return `${prefix}${isCapture ? 'x' : ''}${move.to}${promotion}${suffix}`;
};
