/** 用法：node rules.js <react-chess-game clone 路徑>。直接執行 9a4d618 的原始規則碼，不修改 clone。 */
const { execFileSync } = require('child_process');
const path = require('path');
const ts = require('typescript');

const SHA = '9a4d618';
const clone = process.argv[2];
if (!clone) throw new Error('請提供 react-chess-game 的 clone 路徑');

const source = (file) => execFileSync('git', ['-C', clone, 'show', `${SHA}:${file}`], { encoding: 'utf8' });
const cache = {};
const load = (file) => {
  if (!cache[file]) {
    const { outputText } = ts.transpileModule(source(`${file}.ts`), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    });
    const module = { exports: {} };
    cache[file] = module.exports;
    const requireSource = (name) => load(path.posix.join(path.posix.dirname(file), name));
    new Function('require', 'module', 'exports', outputText)(requireSource, module, module.exports);
  }
  return cache[file];
};

const game = load('src/utils/gameUtils');
const { parseFEN, algebraicToCoords, coordsToAlgebraic, deepClone } = load('src/utils/boardUtils');
const other = (color) => (color === 'white' ? 'black' : 'white');

const legalMoves = ({ board, activeColor, enPassantTarget, castlingRights }) =>
  board.flatMap((cells, row) =>
    cells.flatMap((piece, col) =>
      piece?.color === activeColor
        ? game.filterLegalMoves(board, game.getPossibleMoves(board, { row, col }, enPassantTarget, castlingRights), activeColor)
        : []
    )
  );

const play = (state, move) => {
  const board = deepClone(state.board);
  game.applyMove(board, move);
  return { ...state, board, activeColor: other(state.activeColor), enPassantTarget: game.getEnPassantTarget(move) };
};

const isLegalCastle = ({ board }, { type, from, to, piece }) => {
  if (!type.startsWith('castle')) return true;
  const passing = deepClone(board);
  passing[from.row][from.col] = null;
  passing[from.row][(from.col + to.col) / 2] = piece;
  return !game.isKingInCheck(board, piece.color) && !game.isKingInCheck(passing, piece.color);
};

const perft = (state, depth, accept = () => true) =>
  depth === 0
    ? 1
    : legalMoves(state)
      .filter((move) => accept(state, move))
      .reduce((total, move) => total + perft(play(state, move), depth - 1, accept), 0);

const perfts = (fen, depths, accept) => depths.map((depth) => perft(parseFEN(fen), depth, accept)).join('／');
const targets = (fen, from) => {
  const { row, col } = algebraicToCoords(from);
  return [...new Set(legalMoves(parseFEN(fen))
    .filter((move) => move.from.row === row && move.from.col === col)
    .map((move) => coordsToAlgebraic(move.to)))];
};
const parses = (file) => { try { JSON.parse(source(file)); return true; } catch { return false; } };
const syntaxErrors = (file) =>
  ts.transpileModule(source(file), { reportDiagnostics: true, compilerOptions: { jsx: ts.JsxEmit.ReactJSX } }).diagnostics.length;

const EP_MATE = 'k1b3r1/8/8/6pP/7K/r7/8/8 w - g6 0 1';
const EP_STALEMATE = '1r5k/8/4p3/3pP3/8/8/7r/K7 w - d6 0 1';

/** [編號, 說明, 目前行為（規格記載）, 正確行為, 實測值] */
const CASES = [
  ['RC-B1', 'tsconfig.json 是合法 JSON', false, true, parses('tsconfig.json')],
  ['RC-B2', 'aiUtils.ts 沒有語法錯誤', false, true, syntaxErrors('src/utils/aiUtils.ts') === 0],
  ['RC-B3', 'gameUtils 匯出 moveToAlgebraic', false, true, 'moveToAlgebraic' in game],
  ['RC-B4', 'index.html 有 id 為 root 的節點', false, true, /id="root"/.test(source('public/index.html'))],
  ['RC-R1', '起始局面走法總數，深度 1–3', '20／400／8902', '20／400／8902',
    perfts('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [1, 2, 3])],
  ['RC-R2', '升變與牽制局面走法總數，深度 1–2', '44／1486', '44／1486',
    perfts('rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [1, 2])],
  ['RC-R3', '過路兵露王會被擋下（d6 不在可走格）', true, true,
    !targets('8/8/8/K2pP2r/8/8/8/7k w - d6 0 1', 'e5').includes('d6')],
  ['RC-R4', '扣掉不合法的易位後，易位與過路兵局面走法總數，深度 1–2', '48／2039', '48／2039',
    perfts('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [1, 2], isLegalCastle)],
  ['RC-G1', '王被將軍時可以易位', true, false, targets('k3r3/8/8/8/8/8/8/4K2R w K - 0 1', 'e1').includes('g1')],
  ['RC-G2', '王可以穿過受攻擊的格子易位', true, false, targets('k4r2/8/8/8/8/8/8/4K2R w K - 0 1', 'e1').includes('g1')],
  ['RC-G3', '易位與過路兵局面走法總數，深度 1–2', '48／2043', '48／2039',
    perfts('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [1, 2])],
  ['RC-G4', '能用過路兵解將時仍判成將死', true, false,
    targets(EP_MATE, 'h5').includes('g6') && game.isCheckmate(parseFEN(EP_MATE).board, 'white')],
  ['RC-G5', '還能走過路兵時仍判成無子可動', true, false,
    targets(EP_STALEMATE, 'e5').includes('d6') && game.isStalemate(parseFEN(EP_STALEMATE).board, 'white')],
];

const results = CASES.map(([id, name, current, correct, actual]) => ({ id, name, current, correct, actual }));
results.forEach(({ id, name, current, correct, actual }) => {
  const recorded = actual === current ? '與規格一致' : '與規格不符';
  const rule = actual === correct ? '行為正確' : '缺口';
  console.log(`${id}｜${name}｜實測 ${actual}｜正確 ${correct}｜${rule}｜${recorded}`);
});
process.exitCode = results.every(({ current, actual }) => current === actual) ? 0 : 1;
