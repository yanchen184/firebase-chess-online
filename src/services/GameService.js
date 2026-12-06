/**
 * Game service for handling Firebase operations related to games
 */
import { db, functions } from '../firebase';
import { httpsCallable } from 'firebase/functions';
import {
  collection,
  doc,
  addDoc,
  updateDoc,
  getDoc,
  getDocs,
  query,
  where,
  runTransaction,
  serverTimestamp
} from 'firebase/firestore';
import {
  initialBoardSetup,
  getPieceAtPosition,
  calculatePieceMoves,
  wouldMoveResultInCheck,
  applyMove,
  isInCheck,
  checkGameOutcome,
  normalizePositionHistory,
  positionKey,
  PROMOTION_PIECES
} from '../utils/chess';
import { toAlgebraic } from '../utils/chess/notation';
import { isLobbyUser } from '../lobby';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export const normalizeEmail = (email) => (email || '').trim().toLowerCase();

/**
 * 能拿來比對邀請的 email：大廳帳號的 email 沒經過驗證，除非 Firebase 標記為已驗證，否則不算。
 * 與 firestore.rules 的 trustedEmail() 對應。
 * @param {{uid: string, email?: string|null, emailVerified?: boolean}} user
 * @returns {string} 正規化後的 email，不可信時回空字串
 */
export const trustedEmailOf = (user) => {
  const email = normalizeEmail(user?.email);
  if (!email) return '';
  return isLobbyUser(user) && user.emailVerified !== true ? '' : email;
};

/**
 * 把邀請欄位的輸入拆成 email 或玩家代碼（Firebase uid）。
 * @param {string} input
 * @returns {{invitedEmail: string|null, invitedUid: string|null}}
 */
export const parseInvite = (input) => {
  const value = (input || '').trim();
  if (value.includes('@')) {
    const email = normalizeEmail(value);
    if (!EMAIL_PATTERN.test(email)) throw new Error('Invalid opponent email');
    return { invitedEmail: email, invitedUid: null };
  }
  if (!UID_PATTERN.test(value)) throw new Error('Invalid opponent');
  return { invitedEmail: null, invitedUid: value };
};

/** 等待畫面上受邀者的稱呼。 */
export const inviteeLabel = (game) =>
  game.invitedEmail || (game.invitedUid ? `玩家代碼 ${game.invitedUid}` : '受邀玩家');

/** 使用者是否為這局等待中的受邀者：玩家代碼相符，或可信的 email 相符。 */
export const isInvitedPlayer = (game, user) => {
  if (!game || !user) return false;
  if (game.invitedUid) return game.invitedUid === user.uid;
  const email = trustedEmailOf(user);
  return Boolean(email && game.invitedEmail && email === game.invitedEmail);
};

/**
 * Create a new game. Player 1 plays white; player 2 is invited by email or player code and joins later.
 * @param {{uid: string, displayName: string, email?: string}} player1 - The creator
 * @param {{email?: string, uid?: string, displayName?: string}} player2 - The invited opponent; email wins when both are given
 * @param {'chess'|'1a2b'} gameType
 * @returns {Promise<string>} The new game ID
 */
export const createGame = async (player1, player2, gameType = 'chess') => {
  const invitedUid = !player2.email && player2.uid ? String(player2.uid).trim() : null;
  const invitedEmail = invitedUid ? null : normalizeEmail(player2.email);
  if (invitedUid && !UID_PATTERN.test(invitedUid)) {
    throw new Error('Invalid opponent');
  }
  if (!invitedUid && !EMAIL_PATTERN.test(invitedEmail)) {
    throw new Error('Invalid opponent email');
  }
  if (invitedUid === player1.uid || (invitedEmail && invitedEmail === normalizeEmail(player1.email))) {
    throw new Error('You cannot invite yourself');
  }
  const opponentName = player2.displayName || invitedEmail || `玩家 ${invitedUid}`;

  let gameData = {
    gameType,
    invitedEmail,
    invitedUid,
    player1: {
      uid: player1.uid,
      displayName: player1.displayName,
      email: normalizeEmail(player1.email)
    },
    player2: {
      email: invitedEmail,
      displayName: opponentName,
      uid: null
    },
    status: 'waiting',
    winner: null,
    winReason: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  if (gameType === 'chess') {
    gameData = {
      ...gameData,
      white: player1.displayName,
      black: opponentName,
      whitePlayer: {
        uid: player1.uid,
        displayName: player1.displayName
      },
      blackPlayer: {
        uid: null,
        email: invitedEmail,
        displayName: opponentName
      },
      board: initialBoardSetup(),
      currentTurn: 'white',
      drawOfferBy: null,
      moves: [],
      notation: [],
      boardPositions: [positionKey(initialBoardSetup(), 'white')],
      lastMove: null
    };
  } else if (gameType === '1a2b') {
    gameData = {
      ...gameData,
      currentTurn: 'player2',
      guesses: [],
      maxGuesses: 10,
      remainingGuesses: 10
    };
  }

  const gameRef = await addDoc(collection(db, 'games'), gameData);
  return gameRef.id;
};

/**
 * Get a game by ID
 * @param {string} gameId - The game ID
 * @returns {Promise<Object>} The game data
 */
export const getGame = async (gameId) => {
  const gameDoc = await getDoc(doc(db, 'games', gameId));
  if (!gameDoc.exists()) {
    throw new Error('Game not found');
  }
  return { id: gameDoc.id, ...gameDoc.data() };
};

const toMillis = (timestamp) => timestamp?.toMillis?.() ?? 0;

/**
 * Games the user created, joined, or was invited to, newest first.
 * Uses single-field equality queries only, so no composite index is needed.
 * @param {{uid: string, email: string}} user
 * @returns {Promise<Array<Object>>}
 */
export const getGamesForUser = async (user) => {
  const games = collection(db, 'games');
  const email = trustedEmailOf(user);
  const snapshots = await Promise.all([
    getDocs(query(games, where('player1.uid', '==', user.uid))),
    getDocs(query(games, where('player2.uid', '==', user.uid))),
    getDocs(query(games, where('invitedUid', '==', user.uid))),
    ...(email ? [getDocs(query(games, where('invitedEmail', '==', email)))] : [])
  ]);
  const byId = new Map();
  snapshots.forEach((snapshot) =>
    snapshot.docs.forEach((item) => byId.set(item.id, { id: item.id, ...item.data() }))
  );
  return [...byId.values()].sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
};

/**
 * Join a waiting game as the invited second player.
 * @param {string} gameId - Game ID
 * @param {{uid: string, displayName: string, email: string}} player
 * @returns {Promise<void>}
 */
export const joinGame = async (gameId, player) => {
  const gameRef = doc(db, 'games', gameId);
  await runTransaction(db, async (transaction) => {
    const gameDoc = await transaction.get(gameRef);
    if (!gameDoc.exists()) {
      throw new Error('Game not found');
    }
    const game = gameDoc.data();
    if (game.status !== 'waiting') {
      throw new Error('Game already started or completed');
    }
    if (game.player1.uid === player.uid) {
      throw new Error('You cannot join your own game');
    }
    if (!isInvitedPlayer(game, player)) {
      throw new Error('You were not invited to this game');
    }

    const joined = {
      uid: player.uid,
      displayName: player.displayName,
      email: game.invitedEmail || null
    };
    const updates = {
      status: 'active',
      player2: joined,
      updatedAt: serverTimestamp()
    };
    if (game.gameType === 'chess') {
      updates.blackPlayer = joined;
      updates.black = player.displayName;
    }
    transaction.update(gameRef, updates);
  });
};

const colorOf = (game, playerId) => {
  if (game.whitePlayer.uid === playerId) return 'white';
  if (game.blackPlayer.uid === playerId) return 'black';
  return null;
};

const isLegalMove = (board, from, to, piece, lastMove) =>
  calculatePieceMoves(board, from, piece, lastMove)
    .filter((target) => !wouldMoveResultInCheck(board, from, target, piece.color, lastMove))
    .includes(to);

/**
 * Validate and apply a chess move. The board, notation and game outcome are computed
 * here from the stored position, not taken from the client.
 * @param {string} gameId - Game ID
 * @param {{from: string, to: string, promotionPiece?: string}} request
 * @param {string} playerId - UID of the player making the move
 * @returns {Promise<{move: Object, notation: string, outcome: ({winner: string, reason: string}|null)}>}
 */
export const makeChessMove = async (gameId, { from, to, promotionPiece }, playerId) => {
  const gameRef = doc(db, 'games', gameId);
  return runTransaction(db, async (transaction) => {
    const gameDoc = await transaction.get(gameRef);
    if (!gameDoc.exists()) {
      throw new Error('Game not found');
    }
    const game = gameDoc.data();
    if (game.gameType !== 'chess') {
      throw new Error('Not a chess game');
    }
    if (game.status !== 'active') {
      throw new Error('Game not active');
    }
    const color = colorOf(game, playerId);
    if (!color) {
      throw new Error('You are not a player in this game');
    }
    if (color !== game.currentTurn) {
      throw new Error('Not your turn');
    }
    const piece = getPieceAtPosition(game.board, from);
    if (!piece || piece.color !== color || !isLegalMove(game.board, from, to, piece, game.lastMove)) {
      throw new Error('Illegal move');
    }
    if (promotionPiece && !PROMOTION_PIECES.includes(promotionPiece)) {
      throw new Error('Invalid promotion piece');
    }

    const { board, moveInfo } = applyMove(game.board, from, to, game.lastMove, promotionPiece || 'queen');
    const nextTurn = color === 'white' ? 'black' : 'white';
    const move = {
      ...moveInfo,
      piece: { type: piece.type, color: piece.color },
      isCheck: isInCheck(board, nextTurn),
      playerId,
      timestamp: new Date().toISOString()
    };
    const moves = [...(game.moves || []), move];
    const boardPositions = [...normalizePositionHistory(game.boardPositions), positionKey(board, nextTurn, move)];
    const outcome = checkGameOutcome(board, nextTurn, move, moves, boardPositions);
    const isCheckmate = outcome?.reason === 'Checkmate';
    const notation = toAlgebraic(move, { isCheck: move.isCheck, isCheckmate });

    const updates = {
      board,
      currentTurn: nextTurn,
      lastMove: { ...move, isCheckmate },
      moves,
      notation: [...(game.notation || []), notation],
      boardPositions,
      drawOfferBy: null,
      updatedAt: serverTimestamp()
    };
    if (outcome) {
      updates.status = 'completed';
      updates.winner = outcome.winner;
      updates.winReason = outcome.reason;
    }
    transaction.update(gameRef, updates);
    return { move, notation, outcome };
  });
};

/**
 * Make a guess in a 1A2B game. Scoring runs in the guess1A2B Cloud Function,
 * which keeps the secret number out of the game document until the game ends.
 * @param {string} gameId - Game ID
 * @param {string} guess - The 4-digit guess
 * @returns {Promise<{a: number, b: number, isWin: boolean, isGameOver: boolean, remainingGuesses: number}>}
 */
export const make1A2BGuess = async (gameId, guess) => {
  const { data } = await httpsCallable(functions, 'guess1A2B')({ gameId, guess });
  return data;
};

/**
 * Resign a chess game
 * @param {string} gameId - Game ID
 * @param {string} resigningColor - Color of the player resigning ('white' or 'black')
 * @returns {Promise<void>}
 */
export const resignChessGame = async (gameId, resigningColor) => {
  try {
    const winner = resigningColor === 'white' ? 'black' : 'white';
    
    await updateDoc(doc(db, 'games', gameId), {
      status: 'completed',
      winner,
      winReason: 'Resignation',
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    console.error('Error resigning chess game:', error);
    throw error;
  }
};

/**
 * Offer a draw in a chess game
 * @param {string} gameId - Game ID
 * @param {string} offeringColor - Color of the player offering the draw ('white' or 'black')
 * @returns {Promise<void>}
 */
export const offerDraw = async (gameId, offeringColor) => {
  try {
    await updateDoc(doc(db, 'games', gameId), {
      drawOfferBy: offeringColor,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    console.error('Error offering draw:', error);
    throw error;
  }
};

/**
 * Accept a draw offer in a chess game
 * @param {string} gameId - Game ID
 * @returns {Promise<void>}
 */
export const acceptDraw = async (gameId) => {
  try {
    await updateDoc(doc(db, 'games', gameId), {
      status: 'completed',
      winner: 'draw',
      winReason: 'Agreement',
      drawOfferBy: null,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    console.error('Error accepting draw:', error);
    throw error;
  }
};

/**
 * Decline a draw offer in a chess game
 * @param {string} gameId - Game ID
 * @returns {Promise<void>}
 */
export const declineDraw = async (gameId) => {
  try {
    await updateDoc(doc(db, 'games', gameId), {
      drawOfferBy: null,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    console.error('Error declining draw:', error);
    throw error;
  }
};
