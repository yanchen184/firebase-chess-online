/**
 * Game service for handling Firebase operations related to games
 */
import { db } from '../firebase';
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
  checkGameOutcome
} from '../utils/chess';
import { toAlgebraic } from '../utils/chess/notation';
import { generateNumberFor1A2B } from '../utils/1a2b';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const normalizeEmail = (email) => (email || '').trim().toLowerCase();

/**
 * Create a new game. Player 1 plays white; player 2 is invited by email and joins later.
 * @param {{uid: string, displayName: string, email?: string}} player1 - The creator
 * @param {{email: string, displayName?: string}} player2 - The invited opponent
 * @param {'chess'|'1a2b'} gameType
 * @returns {Promise<string>} The new game ID
 */
export const createGame = async (player1, player2, gameType = 'chess') => {
  const invitedEmail = normalizeEmail(player2.email);
  if (!EMAIL_PATTERN.test(invitedEmail)) {
    throw new Error('Invalid opponent email');
  }
  if (invitedEmail === normalizeEmail(player1.email)) {
    throw new Error('You cannot invite yourself');
  }
  const opponentName = player2.displayName || invitedEmail;

  let gameData = {
    gameType,
    invitedEmail,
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
      boardPositions: [
        { board: initialBoardSetup(), enPassantTarget: null }
      ],
      lastMove: null
    };
  } else if (gameType === '1a2b') {
    gameData = {
      ...gameData,
      secretNumber: generateNumberFor1A2B(),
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
  const snapshots = await Promise.all([
    getDocs(query(games, where('player1.uid', '==', user.uid))),
    getDocs(query(games, where('player2.uid', '==', user.uid))),
    getDocs(query(games, where('invitedEmail', '==', normalizeEmail(user.email))))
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
    if (normalizeEmail(player.email) !== game.invitedEmail) {
      throw new Error('You were not invited to this game');
    }

    const joined = {
      uid: player.uid,
      displayName: player.displayName,
      email: game.invitedEmail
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
    .filter((target) => !wouldMoveResultInCheck(board, from, target, piece.color))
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
    const boardPositions = [
      ...(game.boardPositions || []),
      { board, enPassantTarget: piece.type === 'pawn' && Math.abs(from[1] - to[1]) === 2 ? to : null }
    ];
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
 * Make a guess in a 1A2B game
 * @param {string} gameId - Game ID
 * @param {string} guess - The 4-digit guess
 * @param {string} playerId - ID of the player making the guess
 * @returns {Promise<Object>} Result of the guess with A and B counts
 */
export const make1A2BGuess = async (gameId, guess, playerId) => {
  try {
    // Get the current game state
    const gameDoc = await getDoc(doc(db, 'games', gameId));
    
    if (!gameDoc.exists()) {
      throw new Error('Game not found');
    }
    
    const game = gameDoc.data();
    
    if (game.gameType !== '1a2b') {
      throw new Error('Not a 1A2B game');
    }
    
    if (game.status !== 'active') {
      throw new Error('Game not active');
    }
    
    // Check if it's the player's turn
    const isPlayer1 = game.player1.uid === playerId;
    const isPlayer2 = game.player2.uid === playerId;
    const isPlayersTurn = 
      (isPlayer1 && game.currentTurn === 'player1') || 
      (isPlayer2 && game.currentTurn === 'player2');
    
    if (!isPlayersTurn) {
      throw new Error('Not your turn');
    }
    
    // Validate guess format (4 unique digits)
    if (!/^\d{4}$/.test(guess) || new Set(guess).size !== 4) {
      throw new Error('Invalid guess. Must be 4 unique digits.');
    }
    
    // Calculate A and B
    const secretNumber = game.secretNumber;
    let a = 0; // Correct digit and position
    let b = 0; // Correct digit but wrong position
    
    for (let i = 0; i < 4; i++) {
      if (guess[i] === secretNumber[i]) {
        a++;
      } else if (secretNumber.includes(guess[i])) {
        b++;
      }
    }
    
    // Create guess result
    const guessResult = {
      guess,
      a,
      b,
      player: isPlayer1 ? 'player1' : 'player2',
      playerName: isPlayer1 ? game.player1.displayName : game.player2.displayName,
      timestamp: new Date().toISOString()
    };
    
    // Check for win (4A0B)
    const isWin = a === 4;
    const remainingGuesses = game.remainingGuesses - 1;
    const isGameOver = isWin || remainingGuesses === 0;
    
    // Update game state
    const updates = {
      guesses: [...(game.guesses || []), guessResult],
      remainingGuesses,
      currentTurn: game.currentTurn === 'player1' ? 'player2' : 'player1',
      updatedAt: serverTimestamp()
    };
    
    if (isGameOver) {
      updates.status = 'completed';
      
      if (isWin) {
        updates.winner = isPlayer1 ? 'player1' : 'player2';
        updates.winReason = 'Guessed the number';
      } else {
        updates.winner = 'draw';
        updates.winReason = 'Ran out of guesses';
      }
    }
    
    await updateDoc(doc(db, 'games', gameId), updates);
    
    return { a, b, isWin, isGameOver };
  } catch (error) {
    console.error('Error making 1A2B guess:', error);
    throw error;
  }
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
