import { describe, expect, it } from 'vitest';
import {
  GameError,
  OPPONENT_NAME,
  chatMessage,
  createGame,
  draw,
  gameView,
  generateSecret,
  guessNumber,
  joinGame,
  makeMove,
  resign,
  scoreGuess,
} from '../src/rules.js';
import { boardOf, pieceAt, playFromStart } from '../../src/testSupport/chessPositions.js';

const alice = { uid: 'alice', displayName: '愛麗絲' };
const bob = { uid: 'bob', displayName: '鮑伯' };
const eve = { uid: 'eve', displayName: '伊芙' };

const started = (gameType = 'chess') =>
  joinGame(createGame({ id: 'g1', gameType, invitedUid: 'bob', player: alice, now: 1 }), bob, 2).game;

const expectError = (fn, status) => {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(GameError);
    expect(error.status).toBe(status);
    return;
  }
  throw new Error('沒有丟出 GameError');
};

const play = (game, moves) =>
  moves.reduce(
    (state, [uid, from, to]) => {
      const result = makeMove(state.game, uid, { from, to }, 10);
      return { game: result.game, events: [...state.events, ...result.events] };
    },
    { game, events: [] },
  );

describe('建局與加入', () => {
  it('建立西洋棋對局：建立者執白、等待受邀者', () => {
    const game = createGame({ id: 'g1', gameType: 'chess', invitedUid: ' bob ', player: alice, now: 1 });
    expect(game).toMatchObject({ status: 'waiting', invitedUid: 'bob', currentTurn: 'white', whitePlayer: alice });
    expect(game.board).toHaveLength(64);
    expect(game.boardPositions).toHaveLength(1);
  });

  it('受邀者名稱用大廳顯示名稱，讀不到時顯示對手，不出現玩家代碼', () => {
    const named = createGame({ id: 'g1', gameType: 'chess', invitedUid: 'bob-0123456789', invitedName: '鮑伯', player: alice, now: 1 });
    expect(named).toMatchObject({ black: '鮑伯', blackPlayer: { uid: null, displayName: '鮑伯' }, player2: { uid: null, displayName: '鮑伯' } });
    const unknown = createGame({ id: 'g2', gameType: '1a2b', invitedUid: 'bob-0123456789', player: alice, now: 1 });
    expect(unknown.player2).toEqual({ uid: null, displayName: OPPONENT_NAME });
    const chess = createGame({ id: 'g3', gameType: 'chess', invitedUid: 'bob-0123456789', player: alice, now: 1 });
    expect(JSON.stringify({ ...chess, invitedUid: '' })).not.toContain('bob-0123');
  });

  it('舊資料裡用玩家代碼前綴當名稱的等待中對局，輸出時改成對手', () => {
    const legacyName = '玩家 bob-0123';
    const legacy = {
      ...createGame({ id: 'g1', gameType: 'chess', invitedUid: 'bob-0123456789', player: alice, now: 1 }),
      black: legacyName,
      blackPlayer: { uid: null, displayName: legacyName },
      player2: { uid: null, displayName: legacyName },
    };
    expect(gameView(legacy)).toMatchObject({ black: OPPONENT_NAME, blackPlayer: { displayName: OPPONENT_NAME }, player2: { displayName: OPPONENT_NAME } });
  });

  it('拒絕不支援的類型、無效代碼與邀請自己', () => {
    expectError(() => createGame({ id: 'g', gameType: 'go', invitedUid: 'bob', player: alice, now: 1 }), 400);
    expectError(() => createGame({ id: 'g', gameType: 'chess', invitedUid: 'a b', player: alice, now: 1 }), 400);
    expectError(() => createGame({ id: 'g', gameType: 'chess', invitedUid: 'alice', player: alice, now: 1 }), 400);
  });

  it('只有受邀者能加入等待中的對局', () => {
    const game = createGame({ id: 'g1', gameType: 'chess', invitedUid: 'bob', player: alice, now: 1 });
    expectError(() => joinGame(game, eve, 2), 403);
    expectError(() => joinGame(game, alice, 2), 409);
    const joined = joinGame(game, bob, 2).game;
    expect(joined).toMatchObject({ status: 'active', player2: bob, blackPlayer: bob, black: '鮑伯' });
    expectError(() => joinGame(joined, bob, 3), 409);
  });
});

describe('西洋棋走棋', () => {
  it('愚人殺：伺服器判定將死並產生系統訊息', () => {
    const { game, events } = play(started(), [
      ['alice', 'f2', 'f3'],
      ['bob', 'e7', 'e5'],
      ['alice', 'g2', 'g4'],
      ['bob', 'd8', 'h4'],
    ]);
    expect(game).toMatchObject({ status: 'completed', winner: 'black', winReason: 'Checkmate' });
    expect(game.notation).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    expect(game.lastMove.isCheckmate).toBe(true);
    expect(events.at(-1)).toEqual({ type: 'game-result', result: '鮑伯 獲勝', reason: 'Checkmate' });
    expectError(() => makeMove(game, 'alice', { from: 'e2', to: 'e4' }, 11), 409);
  });

  it('拒絕非玩家、非輪到的一方、不合法與格式錯誤的棋步', () => {
    const game = started();
    expectError(() => makeMove(game, 'eve', { from: 'e2', to: 'e4' }, 3), 403);
    expectError(() => makeMove(game, 'bob', { from: 'e7', to: 'e5' }, 3), 409);
    expectError(() => makeMove(game, 'alice', { from: 'e2', to: 'e5' }, 3), 400);
    expectError(() => makeMove(game, 'alice', { from: 'e7', to: 'e5' }, 3), 400);
    expectError(() => makeMove(game, 'alice', { from: 'z9', to: 'e4' }, 3), 400);
    expectError(() => makeMove(game, 'alice', { from: 'e2', to: 'e4', promotionPiece: 'king' }, 3), 400);
  });

  it('不能走出讓自己被將軍的棋步', () => {
    const { game } = play(started(), [
      ['alice', 'e2', 'e4'],
      ['bob', 'f7', 'f6'],
      ['alice', 'd1', 'h5'],
    ]);
    expectError(() => makeMove(game, 'bob', { from: 'a7', to: 'a6' }, 11), 400);
    expect(makeMove(game, 'bob', { from: 'g7', to: 'g6' }, 11).game.currentTurn).toBe('white');
  });
});

describe('升變與和棋判定', () => {
  const withBoard = (pieces, changes = {}) => ({ ...started(), board: boardOf(pieces), boardPositions: [], ...changes });

  it('沒指定升為后，可指定升為馬，吃子同時升變，着法記成 =Q／=N', () => {
    const queen = makeMove(withBoard({ e1: 'K', h6: 'k', a7: 'P', b7: 'P', c8: 'r' }), 'alice', { from: 'a7', to: 'a8' }, 3).game;
    expect(queen.notation).toEqual(['a8=Q']);
    expect(pieceAt(queen.board, 'a8')).toMatchObject({ type: 'queen', color: 'white' });
    const moved = makeMove(queen, 'bob', { from: 'h6', to: 'h5' }, 4).game;
    const knight = makeMove(moved, 'alice', { from: 'b7', to: 'c8', promotionPiece: 'knight' }, 5).game;
    expect(knight.notation.at(-1)).toBe('bxc8=N');
    expect(pieceAt(knight.board, 'c8')).toMatchObject({ type: 'knight', color: 'white' });
    expect(pieceAt(knight.board, 'b7')).toBeNull();
    expect(knight.lastMove).toMatchObject({ isPromotion: true, promotionPiece: 'knight', capturedPiece: { type: 'rook' } });
  });

  it('拒絕升為王、兵或不存在的棋子', () => {
    const game = withBoard({ e1: 'K', h6: 'k', a7: 'P' });
    ['king', 'pawn', 'dragon'].forEach((promotionPiece) =>
      expectError(() => makeMove(game, 'alice', { from: 'a7', to: 'a8', promotionPiece }, 3), 400));
    expect(pieceAt(makeMove(game, 'alice', { from: 'a7', to: 'a8', promotionPiece: 'rook' }, 3).game.board, 'a8'))
      .toMatchObject({ type: 'rook', color: 'white' });
  });

  it('第 100 個沒有吃子或動兵的半步走完即判和', () => {
    const quiet = { from: 'a1', to: 'a2', piece: { type: 'rook', color: 'white' } };
    const game = withBoard({ e1: 'K', e8: 'k', a1: 'R', h8: 'r' }, { moves: Array(99).fill(quiet), currentTurn: 'black' });
    expect(makeMove(game, 'bob', { from: 'h8', to: 'h7' }, 3).game).toMatchObject({ status: 'completed', winner: 'draw' });
  });

  it('雙方馬走出走回兩輪，起始局面第三次出現時判和', () => {
    const cycle = [['alice', 'g1', 'f3'], ['bob', 'g8', 'f6'], ['alice', 'f3', 'g1'], ['bob', 'f6', 'g8']];
    const almost = play(started(), [...cycle, ...cycle.slice(0, 3)]).game;
    expect(almost.status).toBe('active');
    expect(play(almost, [cycle[3]]).game).toMatchObject({ status: 'completed', winner: 'draw', winReason: 'Threefold repetition' });
  });

  it('舊版 boardPositions 存檔可繼續走棋，紀錄轉成局面鍵並延續三次重複判定', () => {
    const cycle = [['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8']];
    const legacy = playFromStart([...cycle, ['g1', 'f3'], ['g8', 'f6']]);
    const game = { ...started(), board: legacy.board, moves: legacy.moves, lastMove: legacy.lastMove, boardPositions: legacy.records };
    const next = makeMove(game, 'alice', { from: 'f3', to: 'g1' }, 3).game;
    expect(next.status).toBe('active');
    expect(next.boardPositions).toEqual(playFromStart([...cycle, ...cycle.slice(0, 3)]).keys);
    expect(makeMove(next, 'bob', { from: 'f6', to: 'g8' }, 4).game)
      .toMatchObject({ status: 'completed', winner: 'draw', winReason: 'Threefold repetition' });
  });
});

describe('投降與和棋', () => {
  it('投降：只有玩家能投降，對手獲勝', () => {
    const game = started();
    expectError(() => resign(game, 'eve', 3), 403);
    const { game: done, events } = resign(game, 'bob', 3);
    expect(done).toMatchObject({ status: 'completed', winner: 'white', winReason: 'Resignation' });
    expect(events[0]).toEqual({ type: 'resignation', player: '鮑伯' });
    expectError(() => resign(done, 'alice', 4), 409);
  });

  it('提和後只有對手能接受或拒絕', () => {
    const game = started();
    expectError(() => draw(game, 'bob', 'accept', 3), 409);
    const offered = draw(game, 'alice', 'offer', 3).game;
    expect(offered.drawOfferBy).toBe('white');
    expectError(() => draw(offered, 'alice', 'offer', 4), 409);
    expectError(() => draw(offered, 'alice', 'accept', 4), 409);
    expectError(() => draw(offered, 'eve', 'accept', 4), 403);
    expect(draw(offered, 'bob', 'decline', 4).game.drawOfferBy).toBeNull();
    expect(draw(offered, 'bob', 'accept', 4).game).toMatchObject({ status: 'completed', winner: 'draw', winReason: 'Agreement' });
    expectError(() => draw(offered, 'bob', 'bogus', 4), 400);
  });

  it('走棋會取消待回應的提和', () => {
    const offered = draw(started(), 'alice', 'offer', 3).game;
    expect(makeMove({ ...offered }, 'alice', { from: 'e2', to: 'e4' }, 4).game.drawOfferBy).toBeNull();
  });
});

describe('1A2B', () => {
  it('答案是 4 個不同數字且首位不為 0', () => {
    let calls = 0;
    const sequence = [0, 1, 0, 2, 3];
    expect(generateSecret((min) => Math.max(min, sequence[calls++]))).toBe('1023');
  });

  it('計分', () => {
    expect(scoreGuess('1234', '1243')).toEqual({ a: 2, b: 2 });
    expect(scoreGuess('1234', '5678')).toEqual({ a: 0, b: 0 });
  });

  it('受邀者先猜，答案在終局前不公開，猜中即獲勝', () => {
    const game = { ...started('1a2b'), secretNumber: '1234' };
    expect(gameView(game).secretNumber).toBeNull();
    expectError(() => guessNumber(game, 'alice', '5678', { now: 3 }), 409);
    expectError(() => guessNumber(game, 'bob', '1123', { now: 3 }), 400);
    const first = guessNumber(game, 'bob', '5678', { now: 3 });
    expect(first.result).toMatchObject({ a: 0, b: 0, isGameOver: false, remainingGuesses: 9 });
    expect(first.game.currentTurn).toBe('player1');
    const win = guessNumber(first.game, 'alice', '1234', { now: 4 });
    expect(win.game).toMatchObject({ status: 'completed', winner: 'player1' });
    expect(gameView(win.game).secretNumber).toBe('1234');
  });

  it('沒有答案時第一次猜測才產生答案', () => {
    const { game } = guessNumber(started('1a2b'), 'bob', '5678', { now: 3, randomInt: (() => { let n = 0; return (min) => min + (n++ % 9); })() });
    expect(game.secretNumber).toMatch(/^[1-9]\d{3}$/);
  });

  it('次數用完是和局', () => {
    const game = { ...started('1a2b'), secretNumber: '1234', remainingGuesses: 1 };
    const { game: done, events } = guessNumber(game, 'bob', '5678', { now: 3 });
    expect(done).toMatchObject({ status: 'completed', winner: 'draw' });
    expect(events.at(-1).result).toBe('和局');
  });
});

describe('聊天', () => {
  it('身分與座位由伺服器決定', () => {
    const game = started();
    expect(chatMessage(game, alice, ' 嗨 ')).toEqual({ text: '嗨', uid: 'alice', displayName: '愛麗絲', playerStatus: 'white' });
    expect(chatMessage(game, eve, 'hi').playerStatus).toBe('spectator');
    expect(chatMessage(started('1a2b'), bob, 'hi').playerStatus).toBe('player2');
    expectError(() => chatMessage(game, alice, '   '), 400);
    expectError(() => chatMessage(game, alice, 'x'.repeat(301)), 400);
  });
});
