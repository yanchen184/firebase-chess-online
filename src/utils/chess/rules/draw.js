/**
 * Draw condition functions
 */

import { hasLegalMoves, isInCheck, wouldMoveResultInCheck } from './check';
import { getPieceAtPosition } from '../board';
import { calculatePieceMoves } from '../moves';
import { indicesToPosition, isValidSquare, positionToIndices } from '../utils';

/**
 * Checks for insufficient material to mate.
 * @param {Array} board - The board array
 * @returns {boolean} True if insufficient material
 */
export const hasInsufficientMaterial = (board) => {
  const pieces = board.filter(cell => cell.piece);
  
  // Count pieces by color and type
  const pieceCounts = {
    white: { total: 0, bishops: 0, knights: 0 },
    black: { total: 0, bishops: 0, knights: 0 }
  };
  
  // Bishop square colors (light=0, dark=1)
  const bishopSquares = {
    white: [],
    black: []
  };
  
  for (const cell of pieces) {
    const { type, color } = cell.piece;
    pieceCounts[color].total++;
    
    if (type === 'bishop') {
      pieceCounts[color].bishops++;
      
      const [rowIndex, colIndex] = positionToIndices(cell.position);
      bishopSquares[color].push((rowIndex + colIndex) % 2);
    }
    
    if (type === 'knight') {
      pieceCounts[color].knights++;
    }
  }
  
  // King vs King
  if (pieceCounts.white.total === 1 && pieceCounts.black.total === 1) {
    return true;
  }
  
  // King and Bishop vs King
  if ((pieceCounts.white.total === 2 && pieceCounts.white.bishops === 1 && pieceCounts.black.total === 1) ||
      (pieceCounts.black.total === 2 && pieceCounts.black.bishops === 1 && pieceCounts.white.total === 1)) {
    return true;
  }
  
  // King and Knight vs King
  if ((pieceCounts.white.total === 2 && pieceCounts.white.knights === 1 && pieceCounts.black.total === 1) ||
      (pieceCounts.black.total === 2 && pieceCounts.black.knights === 1 && pieceCounts.white.total === 1)) {
    return true;
  }
  
  // King and Bishop vs King and Bishop (same color bishops)
  if (pieceCounts.white.total === 2 && pieceCounts.white.bishops === 1 &&
      pieceCounts.black.total === 2 && pieceCounts.black.bishops === 1) {
    
    // Check if bishops are on same color squares
    const whiteBishopSquare = bishopSquares.white[0];
    const blackBishopSquare = bishopSquares.black[0];
    
    if (whiteBishopSquare === blackBishopSquare) {
      return true;
    }
  }
  
  return false;
};

/**
 * Checks for stalemate.
 * @param {Array} board - The board array
 * @param {string} color - The color to check
 * @param {Object} lastMove - The last move made
 * @returns {boolean} True if stalemate
 */
export const isStalemate = (board, color, lastMove = null) => {
  return !isInCheck(board, color) && !hasLegalMoves(board, color, lastMove);
};

/**
 * Counts moves without pawn moves or captures for the fifty-move rule.
 * @param {Array} moveHistory - Array of moves made
 * @returns {number} Count of moves without progress
 */
export const countMovesWithoutProgress = (moveHistory) => {
  let count = 0;
  
  for (let i = moveHistory.length - 1; i >= 0; i--) {
    const move = moveHistory[i];

    // Break the count if a pawn moved or a piece was captured
    if ((move.piece && move.piece.type === 'pawn') || move.capturedPiece) {
      break;
    }
    
    count++;
  }
  
  return count;
};

/**
 * Checks for fifty-move rule.
 * @param {Array} moveHistory - Array of moves made
 * @returns {boolean} True if fifty-move rule applies
 */
export const isFiftyMoveRule = (moveHistory) => {
  return countMovesWithoutProgress(moveHistory) >= 100; // 50 moves = 100 half-moves
};

/**
 * Builds a compact key for the repetition rule: piece placement, side to move,
 * castling rights and an en passant square only when a legal en passant capture exists.
 * @param {Array} board - The board array
 * @param {string} turn - The side to move ('white' or 'black')
 * @param {Object|null} lastMove - The move that produced this position
 * @returns {string} Position key
 */
export const positionKey = (board, turn, lastMove = null) =>
  [placementOf(board), turn, castlingRightsOf(board), enPassantSquareOf(board, turn, lastMove)].join(' ');

const LETTERS = { king: 'k', queen: 'q', rook: 'r', bishop: 'b', knight: 'n', pawn: 'p' };
const SQUARES = [8, 7, 6, 5, 4, 3, 2, 1].flatMap((rank) => [...'abcdefgh'].map((file) => `${file}${rank}`));
const CASTLING = [
  ['K', 'white', 'e1', 'h1'],
  ['Q', 'white', 'e1', 'a1'],
  ['k', 'black', 'e8', 'h8'],
  ['q', 'black', 'e8', 'a8'],
];

const placementOf = (board) => {
  const pieces = new Map(board.map((cell) => [cell.position, cell.piece]));
  return SQUARES.map((square) => {
    const piece = pieces.get(square);
    if (!piece) return '.';
    const letter = LETTERS[piece.type];
    return piece.color === 'white' ? letter.toUpperCase() : letter;
  }).join('');
};

const isUnmoved = (board, square, type, color) => {
  const piece = getPieceAtPosition(board, square);
  return Boolean(piece && piece.type === type && piece.color === color && !piece.hasMoved);
};

const castlingRightsOf = (board) =>
  CASTLING.filter(([, color, king, rook]) => isUnmoved(board, king, 'king', color) && isUnmoved(board, rook, 'rook', color))
    .map(([symbol]) => symbol)
    .join('') || '-';

const enPassantSquareOf = (board, turn, lastMove) => {
  if (!lastMove) return '-';
  const pushed = getPieceAtPosition(board, lastMove.to);
  const [fromRow, fromCol] = positionToIndices(lastMove.from);
  const [toRow] = positionToIndices(lastMove.to);
  if (!pushed || pushed.type !== 'pawn' || pushed.color === turn || Math.abs(fromRow - toRow) !== 2) return '-';
  const target = indicesToPosition((fromRow + toRow) / 2, fromCol);
  const canCapture = [-1, 1].some((offset) => {
    if (!isValidSquare(toRow, fromCol + offset)) return false;
    const square = indicesToPosition(toRow, fromCol + offset);
    const pawn = getPieceAtPosition(board, square);
    return Boolean(pawn && pawn.type === 'pawn' && pawn.color === turn
      && calculatePieceMoves(board, square, pawn, lastMove).includes(target)
      && !wouldMoveResultInCheck(board, square, target, turn, lastMove));
  });
  return canCapture ? target : '-';
};

// Records saved before position keys: { board, enPassantTarget }, where index 0 is the
// start position and enPassantTarget is the destination square of a two-square pawn push.
const pawnPushTo = (to, turn) => {
  if (!to) return null;
  const [row, col] = positionToIndices(to);
  const fromRow = turn === 'white' ? row - 2 : row + 2;
  return { from: indicesToPosition(fromRow, col), to };
};

const keyOf = (record, index) => {
  if (typeof record === 'string') return record;
  const turn = record.turn || (index % 2 === 0 ? 'white' : 'black');
  return positionKey(record.board, turn, pawnPushTo(record.enPassantTarget, turn));
};

/**
 * Converts a stored position history to position keys. Accepts keys from positionKey
 * and records in the earlier { board, enPassantTarget } format.
 * @param {Array<string|{board: Array, turn?: string, enPassantTarget?: string|null}>} positionHistory
 * @returns {string[]} Position keys
 */
export const normalizePositionHistory = (positionHistory = []) => positionHistory.map(keyOf);

/**
 * Checks for threefold repetition.
 * @param {Array<string|{board: Array, turn?: string, enPassantTarget?: string|null}>} positionHistory -
 *   Keys from positionKey, or records accepted by normalizePositionHistory
 * @returns {boolean} True if the same position occurred three times
 */
export const isThreefoldRepetition = (positionHistory) => {
  const counts = new Map();
  return normalizePositionHistory(positionHistory).some((key) => {
    const count = (counts.get(key) || 0) + 1;
    counts.set(key, count);
    return count >= 3;
  });
};
