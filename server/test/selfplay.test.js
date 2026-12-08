import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { createGame, joinGame, makeMove } from '../src/rules.js';
import { isPromotionMove, isInCheck } from '../../src/utils/chess/index.js';
import { legalTargets } from '../../src/testSupport/chessPositions.js';

const alice = { uid: 'alice', displayName: '愛麗絲' };
const bob = { uid: 'bob', displayName: '鮑伯' };
const PROMOTIONS = ['queen', 'rook', 'bishop', 'knight'];
const TO_SAN_PIECE = { queen: 'q', rook: 'r', bishop: 'b', knight: 'n' };
const VALUE = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };
const REASON_RULES = ['Checkmate', 'Stalemate', 'Insufficient material', 'Fifty-move rule', 'Threefold repetition'];
const MAX_PLIES = 1000;

/** mulberry32：同一顆種子永遠產生同一串亂數。 */
const prng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (rand, list) => list[Math.floor(rand() * list.length)];

const ourMoves = (game) =>
  game.board
    .filter(({ piece }) => piece?.color === game.currentTurn)
    .flatMap(({ position, piece }) =>
      legalTargets(game.board, position, game.lastMove).flatMap((to) =>
        (isPromotionMove(position, to, piece) ? PROMOTIONS : [null]).map((promotionPiece) => ({
          from: position, to, promotionPiece,
        }))
      )
    );

const moveKey = ({ from, to, promotionPiece }) => `${from}${to}${promotionPiece ? TO_SAN_PIECE[promotionPiece] : ''}`;
const refKey = ({ from, to, promotion }) => `${from}${to}${promotion ?? ''}`;

const randomBot = (rand) => (moves) => pick(rand, moves);

/** 能一步將死就將死，否則吃價值最高的子，否則隨機。用自家 makeMove 試走，不依賴 chess.js。 */
const greedyBot = (rand) => (moves, game, uid) => {
  const scored = moves.map((move) => {
    const next = makeMove(game, uid, move, 0).game;
    const captured = game.board.find(({ position }) => position === move.to).piece
      ?? (next.lastMove.isEnPassant ? { type: 'pawn' } : null);
    const score = next.winReason === 'Checkmate' ? 1000 : (captured ? VALUE[captured.type] : 0);
    return { move, score };
  });
  const best = Math.max(...scored.map(({ score }) => score));
  return pick(rand, scored.filter(({ score }) => score === best)).move;
};

const referenceReason = (chess) => {
  if (chess.isCheckmate()) return 'Checkmate';
  if (chess.isStalemate()) return 'Stalemate';
  if (chess.isInsufficientMaterial()) return 'Insufficient material';
  if (chess.isDrawByFiftyMoves()) return 'Fifty-move rule';
  if (chess.isThreefoldRepetition()) return 'Threefold repetition';
  return null;
};

const kingCount = (board, color) => board.filter(({ piece }) => piece?.type === 'king' && piece.color === color).length;
const pawnOnBackRank = (board) => board.some(({ position, piece }) => piece?.type === 'pawn' && /[18]$/.test(position));

const invariantErrors = (game, mover) => [
  kingCount(game.board, 'white') !== 1 || kingCount(game.board, 'black') !== 1 ? 'king-count' : null,
  isInCheck(game.board, mover) ? 'own-king-in-check' : null,
  pawnOnBackRank(game.board) ? 'pawn-on-back-rank' : null,
  game.notation.length !== game.moves.length ? 'notation-length' : null,
].filter(Boolean);

/**
 * 一局：伺服器 makeMove 走棋。reference 為真時 chess.js 同步鏡像，
 * 每一手比對合法步集合（含升變選項）、SAN 記譜與終局判定。
 */
function playGame(seed, whiteBot, blackBot, { reference = false } = {}) {
  const rand = prng(seed);
  const bots = { white: whiteBot(rand), black: blackBot(rand) };
  let game = joinGame(createGame({ id: `self-${seed}`, gameType: 'chess', invitedUid: 'bob', player: alice, now: 1 }), bob, 2).game;
  const uidOf = { white: game.whitePlayer.uid, black: game.blackPlayer.uid };
  const chess = reference ? new Chess() : null;
  const mismatches = [];
  let plies = 0;

  while (game.status === 'active' && plies < MAX_PLIES && mismatches.length === 0) {
    const moves = ourMoves(game);
    if (chess) {
      const ours = new Set(moves.map(moveKey));
      const expected = new Set(chess.moves({ verbose: true }).map(refKey));
      if (ours.size !== expected.size || [...ours].some((key) => !expected.has(key))) {
        mismatches.push({ ply: plies, fen: chess.fen(), extra: [...ours].filter((k) => !expected.has(k)), missing: [...expected].filter((k) => !ours.has(k)) });
        break;
      }
    }
    const color = game.currentTurn;
    const move = bots[color](moves, game, uidOf[color]);
    game = makeMove(game, uidOf[color], move, 10 + plies).game;
    plies += 1;
    mismatches.push(...invariantErrors(game, color).map((invariant) => ({ ply: plies, invariant })));

    if (chess) {
      const { san } = chess.move({ from: move.from, to: move.to, promotion: move.promotionPiece ? TO_SAN_PIECE[move.promotionPiece] : undefined });
      if (game.notation.at(-1) !== san) mismatches.push({ ply: plies, invariant: 'san', ours: game.notation.at(-1), ref: san });
      const expected = referenceReason(chess);
      if ((game.winReason ?? null) !== expected) mismatches.push({ ply: plies, invariant: 'outcome', ours: game.winReason ?? null, ref: expected, fen: chess.fen() });
    }
  }

  return {
    seed, plies, status: game.status, winner: game.winner ?? null, reason: game.winReason ?? null,
    firstMove: game.notation[0], notation: game.notation, mismatches,
  };
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

const summarize = (label, games) => {
  const decisive = games.filter(({ winner }) => winner === 'white' || winner === 'black');
  const whiteWins = decisive.filter(({ winner }) => winner === 'white').length;
  const reasons = games.reduce((acc, { reason }) => ({ ...acc, [reason]: (acc[reason] ?? 0) + 1 }), {});
  const summary = {
    label,
    games: games.length,
    medianPlies: median(games.map(({ plies }) => plies)),
    decisive: decisive.length,
    whiteWinRate: decisive.length ? Number((whiteWins / decisive.length).toFixed(3)) : null,
    reasons,
    distinctFirstMoves: new Set(games.map(({ firstMove }) => firstMove)).size,
  };
  console.log(`[selfplay] ${JSON.stringify(summary)}`);
  return summary;
};

const seeds = (from, count) => Array.from({ length: count }, (_, index) => from + index);

/** 每局之間讓出事件迴圈，長時間同步計算才不會卡住 vitest worker 的回報。 */
const playAll = async (seedList, play) => {
  const games = [];
  for (const seed of seedList) {
    games.push(play(seed));
    await new Promise((resolve) => setImmediate(resolve));
  }
  return games;
};
const firstFailure = (games) =>
  games.filter(({ mismatches }) => mismatches.length).map(({ seed, mismatches }) => ({ seed, ...mismatches[0] }));
const SLOW = 240_000;

describe('自我對弈：與 chess.js 1.4.0 逐手差分', () => {
  it('ACC-R2/R9 隨機對隨機 30 局：每一手合法步集合、SAN、終局判定都與 chess.js 一致，不變式成立', async () => {
    const games = await playAll(seeds(1000, 30), (seed) => playGame(seed, randomBot, randomBot, { reference: true }));
    summarize('reference-random', games);
    expect(firstFailure(games)).toEqual([]);
    expect(games.every(({ status }) => status === 'completed')).toBe(true);
  }, SLOW);

  it('ACC-R2/R9 貪吃對隨機 10 局：同上逐手比對（含吃過路兵與升變的實戰局面）', async () => {
    const games = await playAll(seeds(1100, 10), (seed) => playGame(seed, greedyBot, randomBot, { reference: true }));
    summarize('reference-greedy', games);
    expect(firstFailure(games)).toEqual([]);
    expect(games.every(({ status }) => status === 'completed')).toBe(true);
  }, SLOW);
});

describe('自我對弈：玩法指標', () => {
  it('ACC-P1/P2/P5 隨機對隨機 200 局：全部依規則結束、中位長度 60–400 手、開局至少 15 種', async () => {
    const games = await playAll(seeds(2000, 200), (seed) => playGame(seed, randomBot, randomBot));
    const summary = summarize('random-vs-random', games);
    expect(firstFailure(games)).toEqual([]);
    expect(games.every(({ status, reason }) => status === 'completed' && REASON_RULES.includes(reason))).toBe(true);
    expect(summary.medianPlies).toBeGreaterThanOrEqual(60);
    expect(summary.medianPlies).toBeLessThanOrEqual(400);
    expect(summary.distinctFirstMoves).toBeGreaterThanOrEqual(15);
  }, SLOW);

  it('ACC-P3 貪吃對貪吃 180 局：分出勝負的局中白方勝率 35–65%', async () => {
    const games = await playAll(seeds(3000, 180), (seed) => playGame(seed, greedyBot, greedyBot));
    const summary = summarize('greedy-vs-greedy', games);
    expect(firstFailure(games)).toEqual([]);
    expect(summary.decisive).toBeGreaterThanOrEqual(30);
    expect(summary.whiteWinRate).toBeGreaterThanOrEqual(0.35);
    expect(summary.whiteWinRate).toBeLessThanOrEqual(0.65);
  }, SLOW);

  it('ACC-P4 貪吃對隨機 60 局（各執白 30 局）：貪吃勝率至少 70%', async () => {
    const asWhite = await playAll(seeds(4000, 30), (seed) => playGame(seed, greedyBot, randomBot));
    const asBlack = await playAll(seeds(4100, 30), (seed) => playGame(seed, randomBot, greedyBot));
    const games = [...asWhite, ...asBlack];
    expect(firstFailure(games)).toEqual([]);
    const greedyWins = asWhite.filter(({ winner }) => winner === 'white').length + asBlack.filter(({ winner }) => winner === 'black').length;
    summarize('greedy-vs-random', games);
    console.log(`[selfplay] greedyWinRate=${(greedyWins / games.length).toFixed(3)}`);
    expect(greedyWins / games.length).toBeGreaterThanOrEqual(0.7);
  }, SLOW);

  it('ACC-R9 同一顆種子重跑，棋譜與結果完全相同', () => {
    const first = playGame(5000, randomBot, randomBot);
    const again = playGame(5000, randomBot, randomBot);
    expect(again.notation).toEqual(first.notation);
    expect(again.reason).toBe(first.reason);
  }, SLOW);
});
