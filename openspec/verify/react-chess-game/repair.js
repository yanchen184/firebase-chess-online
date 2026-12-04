/** 用法：node repair.js <clone 路徑> <輸出目錄>。把 9a4d618 複製到輸出目錄，只套讓它能建置的最小修復，不修改 clone。 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const SHA = '9a4d618';
const [clone, output] = process.argv.slice(2);
if (!clone || !output) throw new Error('請提供 clone 路徑與輸出目錄');
if (fs.existsSync(output)) throw new Error(`輸出目錄已存在：${output}`);

const git = (...args) => execFileSync('git', ['-C', clone, ...args]);
const unescapeText = (text) => text.replaceAll(String.raw`\n`, '\n').replaceAll(String.raw`\"`, '"');
const replaceOnce = (from, to) => (text) => {
  if (text.split(from).length !== 2) throw new Error(`找不到唯一的修復位置：${from}`);
  return text.replace(from, to);
};
const REPAIRS = {
  'tsconfig.json': unescapeText,
  'public/index.html': unescapeText,
  'public/manifest.json': unescapeText,
  'src/utils/aiUtils.ts': replaceOnce('row: row + pawnDirection, col + 1 }', 'row: row + pawnDirection, col: col + 1 }'),
  'src/utils/gameUtils.ts': (text) => `${text}

export function moveToAlgebraic(_board: (Piece | null)[][], move: Move): string {
  const square = ({ row, col }: Position) => 'abcdefgh'[col] + (8 - row);
  return square(move.from) + square(move.to);
}
`,
};

git('ls-tree', '-r', '--name-only', SHA).toString().trim().split('\n').forEach((file) => {
  const target = path.join(output, file);
  const content = git('show', `${SHA}:${file}`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, REPAIRS[file] ? REPAIRS[file](content.toString('utf8')) : content);
});
console.log(`已輸出 ${output}，修復 ${Object.keys(REPAIRS).length} 個檔案`);
