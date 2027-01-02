/**
 * يختار 1500 لغز من قاعدة Lichess المفتوحة (CC0) ويكتبها في bank.json.
 *
 *   node fetchPuzzles.mjs                 من الموقع
 *   node fetchPuzzles.mjs ملف.csv.zst      من ملف عندك
 *   node fetchPuzzles.mjs المصدر الناتج    ومكان الناتج
 *
 * ملف واحد بلا مكتبات. يقرأ ويفك الضغط ويصفّي سطرًا سطرًا، فلا يحمّل الملف كله ولا يحفظه.
 * النتيجة نفسها كل مرة على الملف نفسه: الاختيار ببصمة رقم اللغز، لا بالعشوائية ولا بالوقت.
 */
import { createReadStream, existsSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';
import * as zlib from 'node:zlib';

const SOURCE = 'https://database.lichess.org/lichess_db_puzzle.csv.zst';
const TOTAL = 1500;
const RATING = { from: 600, to: 1400, step: 100 };
const LIMITS = { deviation: 90, popularity: 85, plays: 500 };
/** نقلات اللاعب في الحل: من نقلة إلى ثلاث. وفي الملف معها نقلة الخصم قبلها وردوده */
const FILE_MOVES = [2, 4, 6];
/** لا بيانات هذه المدة: النت انقطع */
const STALLED_MS = 60_000;
const COLORS = ['w', 'b'];

/** النوع وحصته، وأسماؤه في Lichess. اللغز يأخذ أول نوع ينطبق: كش المات أولًا، ثم الأندر. */
const THEMES = [
  { name: 'mate', share: 35, groups: [['mateIn1'], ['mateIn2'], ['mateIn3']] },
  { name: 'discovered', share: 5, groups: [['discoveredAttack', 'discoveredCheck', 'doubleCheck']] },
  { name: 'pin', share: 10, groups: [['pin', 'skewer', 'xRayAttack']] },
  { name: 'defence', share: 15, groups: [['defensiveMove']] },
  { name: 'fork', share: 15, groups: [['fork']] },
  { name: 'hanging', share: 20, groups: [['hangingPiece']] },
];

const LEVELS = [];
for (let from = RATING.from; from < RATING.to; from += RATING.step) LEVELS.push(from);
/** 1400 نفسها من آخر مستوى */
const levelOf = (rating) => Math.min(LEVELS.length - 1, Math.floor((rating - RATING.from) / RATING.step));

/** أكثر ما يحتاجه مستوى واحد. كل صندوق يحتفظ بهذا العدد لا أكثر، فالذاكرة ثابتة مهما كبر الملف. */
const KEEP = Math.ceil(TOTAL / LEVELS.length);

function checkNode() {
  if (typeof zlib.createZstdDecompress === 'function') return;
  console.error(`إصدار Node عندك ${process.versions.node} قديم، وما يفك هذا الضغط.`);
  console.error('نزّل آخر نسخة LTS من https://nodejs.org ثم أعد الأمر. المطلوب 22.15 أو أحدث، أو 23.8 أو أحدث.');
  process.exit(1);
}

/** بصمة ثابتة لرقم اللغز (FNV-1a مع خلط)، ومنها ترتيب الاختيار. */
function hashOf(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return (hash ^ (hash >>> 16)) >>> 0;
}

/* الرقعة: ما يكفي لتطبيق نقلة واحدة على FEN */

const indexOf = (square) => (8 - Number(square[1])) * 8 + square.charCodeAt(0) - 97;
const nameOf = (index) => `${String.fromCharCode(97 + (index % 8))}${8 - Math.floor(index / 8)}`;
const colorOf = (piece) => (piece === piece.toUpperCase() ? 'w' : 'b');

function readBoard(text) {
  const board = [];
  for (const char of text) {
    if (char === '/') continue;
    if (char >= '1' && char <= '8') for (let i = 0; i < Number(char); i += 1) board.push(null);
    else board.push(char);
  }
  if (board.length !== 64) throw new Error('رقعة غير صحيحة');
  return board;
}

function writeBoard(board) {
  const rows = [];
  for (let row = 0; row < 8; row += 1) {
    let [text, empty] = ['', 0];
    for (const piece of board.slice(row * 8, row * 8 + 8)) {
      if (piece === null) empty += 1;
      else {
        text += (empty || '') + piece;
        empty = 0;
      }
    }
    rows.push(text + (empty || ''));
  }
  return rows.join('/');
}

/** الموقف بعد نقلة. الأخذ بالمرور يُكتب إذا كان بيدق الخصم جنب المربع. */
export function applyMove(fen, uci) {
  const [text, turn, castling, passing, half, full] = fen.split(' ');
  const board = readBoard(text);
  const [from, to] = [indexOf(uci.slice(0, 2)), indexOf(uci.slice(2, 4))];
  const piece = board[from];
  if (!piece || colorOf(piece) !== turn) throw new Error(`نقلة بلا قطعة: ${uci} في ${fen}`);
  const kind = piece.toLowerCase();
  const isPawn = kind === 'p';
  let isCapture = board[to] !== null;
  if (isPawn && nameOf(to) === passing) {
    board[to + (turn === 'w' ? 8 : -8)] = null;
    isCapture = true;
  }
  board[from] = null;
  const promoted = uci[4];
  board[to] = promoted ? (turn === 'w' ? promoted.toUpperCase() : promoted) : piece;
  if (kind === 'k' && Math.abs(to - from) === 2) {
    const [rook, home] = to > from ? [from + 3, from + 1] : [from - 4, from - 1];
    board[home] = board[rook];
    board[rook] = null;
  }
  const corners = { K: 63, Q: 56, k: 7, q: 0 };
  const kings = { K: 60, Q: 60, k: 4, q: 4 };
  const left = [...castling].filter((right) => {
    const touched = [corners[right], kings[right]];
    return right !== '-' && !touched.includes(from) && !touched.includes(to);
  });
  let next = '-';
  if (isPawn && Math.abs(to - from) === 16) {
    const enemy = turn === 'w' ? 'p' : 'P';
    const sides = [to % 8 > 0 ? board[to - 1] : null, to % 8 < 7 ? board[to + 1] : null];
    if (sides.includes(enemy)) next = nameOf((from + to) / 2);
  }
  return [
    writeBoard(board),
    turn === 'w' ? 'b' : 'w',
    left.join('') || '-',
    next,
    isPawn || isCapture ? 0 : Number(half) + 1,
    Number(full) + (turn === 'b' ? 1 : 0),
  ].join(' ');
}

/* التصفية والاختيار */

/** سطر الملف، أو null إذا لا يصلح: الرقم، والموقف قبل نقلة الخصم، والنقلات، والتقييم، والنوع. */
export function readLine(line) {
  const [id, fen, text, ratingText, deviation, popularity, plays, themeText] = line.split(',');
  const rating = Number(ratingText);
  if (!themeText || !(rating >= RATING.from && rating <= RATING.to)) return null;
  if (!(Number(deviation) <= LIMITS.deviation)) return null;
  if (!(Number(popularity) >= LIMITS.popularity) || !(Number(plays) >= LIMITS.plays)) return null;
  const moves = text.split(' ');
  if (!FILE_MOVES.includes(moves.length)) return null;
  const tags = new Set(themeText.split(' '));
  for (const { name, groups } of THEMES) {
    const group = groups.findIndex((names) => names.some((tag) => tags.has(tag)));
    if (group >= 0) return { id, fen, moves, rating, theme: name, group };
  }
  return null;
}

const byOrder = (a, b) => a.order - b.order || (a.id < b.id ? -1 : 1);

/** الأصغر بصمة من كل مجموعة، بعدد ثابت. */
class Box {
  items = [];
  add(item) {
    const { items } = this;
    if (items.length === KEEP && byOrder(item, items[KEEP - 1]) > 0) return;
    let at = items.length;
    while (at > 0 && byOrder(item, items[at - 1]) < 0) at -= 1;
    items.splice(at, 0, item);
    if (items.length > KEEP) items.pop();
  }
}

const boxName = (level, theme, group, color) => `${level} ${theme} ${group} ${color}`;

export class Picker {
  boxes = new Map();
  lines = 0;
  fitting = 0;

  add(line) {
    this.lines += 1;
    const found = readLine(line);
    if (!found) return;
    this.fitting += 1;
    const { id, fen, moves, rating, theme, group } = found;
    // الموقف في الملف قبل نقلة الخصم، فاللاعب هو الطرف الثاني
    const color = fen.split(' ')[1] === 'w' ? 'b' : 'w';
    const name = boxName(levelOf(rating), theme, group, color);
    const box = this.boxes.get(name) ?? new Box();
    this.boxes.set(name, box);
    // نسخ مستقلة: القطعة من السطر تُبقي كتلة النص كلها في الذاكرة
    const own = (text) => Buffer.from(text).toString();
    box.add({ id: own(id), fen: own(fen), moves: own(moves.join(' ')), rating, theme, order: hashOf(id) });
  }

  /** يوزّع على المستويات والأنواع واللونين. ما نقص من نوع يُكمل من غيره في المستوى نفسه. */
  pick() {
    const seen = new Set();
    const picked = [];
    const used = new Map();
    /** التالي من الصندوق، بموقفه بعد نقلة الخصم وبلا تكرار موقف. null: فرغ */
    const take = (name) => {
      const { items = [] } = this.boxes.get(name) ?? {};
      for (let at = used.get(name) ?? 0; at < items.length; at += 1) {
        used.set(name, at + 1);
        const { id, fen, moves, rating, theme } = items[at];
        const [first, ...solution] = moves.split(' ');
        const shown = applyMove(fen, first);
        const key = shown.split(' ').slice(0, 4).join(' ');
        if (seen.has(key)) continue;
        seen.add(key);
        return { id, fen: shown, moves: solution.join(' '), rating, theme };
      }
      return null;
    };
    /** حصة نوع: بالدور على مجموعاته ولونيه. يرجع كم نقص */
    const fill = (level, { name, groups }, count) => {
      let turns = groups.flatMap((_, group) => COLORS.map((color) => boxName(level, name, group, color)));
      let left = count;
      for (let turn = 0; left > 0 && turns.length > 0; turn += 1) {
        const box = turns[turn % turns.length];
        const item = take(box);
        if (item) {
          picked.push(item);
          left -= 1;
        } else {
          turns = turns.filter((one) => one !== box);
        }
      }
      return left;
    };
    for (const level of LEVELS.keys()) {
      const size = Math.floor((TOTAL * (level + 1)) / LEVELS.length) - Math.floor((TOTAL * level) / LEVELS.length);
      const counts = sharesOf(size);
      let missing = 0;
      for (const [i, theme] of THEMES.entries()) missing += fill(level, theme, counts[i]);
      for (const theme of THEMES) if (missing > 0) missing = fill(level, theme, missing);
    }
    return picked.sort((a, b) => a.rating - b.rating || (a.id < b.id ? -1 : 1));
  }
}

/** حصص الأنواع أعدادًا صحيحة مجموعها size: الكسر الأكبر يأخذ الباقي. */
function sharesOf(size) {
  const exact = THEMES.map(({ share }) => (share * size) / 100);
  const counts = exact.map(Math.floor);
  const order = [...exact.keys()].sort((a, b) => exact[b] - counts[b] - (exact[a] - counts[a]) || a - b);
  const rest = size - counts.reduce((sum, count) => sum + count, 0);
  for (const i of order.slice(0, rest)) counts[i] += 1;
  return counts;
}

/* فك الضغط: الملف إطارات zstd كثيرة وراء بعض، ومفكك Node يقف عند نهاية أول إطار. فلكل إطار مفككه */

const ZSTD_MAGIC = 0xfd2fb528;
/** إطار يُتخطى: لا بيانات فيه */
const isSkippable = (magic) => magic >>> 4 === 0x184d2a5;

/** يعرف أين ينتهي كل إطار من رؤوس كتله، بلا فك. */
class FrameSplitter {
  /** ما يُقرأ الآن: رأس بطول معروف نجمعه، أو جسم نمرره */
  #need = 4;
  #head = [];
  #body = 0;
  #state = 'magic';
  #hasChecksum = false;
  #isLast = false;

  /** بين إطارين: يصح أن ينتهي الملف هنا فقط */
  get isBetween() {
    return this.#state === 'magic' && this.#head.length === 0;
  }

  /** أجزاء الكتلة: بيانات إطار، وهل انتهى بها. */
  *split(chunk) {
    let start = 0;
    let skips = this.#state === 'skip-size' || this.#state === 'skip';
    let at = 0;
    while (at < chunk.length) {
      if (this.#body > 0) {
        const size = Math.min(this.#body, chunk.length - at);
        this.#body -= size;
        at += size;
        if (this.#body > 0) break;
      } else {
        this.#head.push(chunk[at]);
        at += 1;
        if (this.#head.length < this.#need) continue;
      }
      const ends = this.#next();
      if (this.#state === 'skip-size') skips = true;
      if (!ends) continue;
      if (!skips) yield { bytes: chunk.subarray(start, at), ends };
      start = at;
      skips = false;
    }
    if (!skips && start < chunk.length) yield { bytes: chunk.subarray(start), ends: false };
  }

  #read = (state, need) => {
    this.#state = state;
    this.#need = need;
    this.#head = [];
    return false;
  };

  /** اكتمل رأس أو جسم. true: انتهى الإطار */
  #next() {
    const head = this.#head;
    const number = () => head.reduce((sum, byte, i) => sum + byte * 256 ** i, 0);
    const end = () => !this.#read('magic', 4);
    switch (this.#state) {
      case 'magic':
        if (isSkippable(number())) return this.#read('skip-size', 4);
        if (number() !== ZSTD_MAGIC) throw new Error('الملف ليس مضغوطًا بـzstd');
        return this.#read('descriptor', 1);
      case 'skip-size':
        this.#body = number();
        this.#read('skip', 0);
        return this.#body === 0 ? end() : false;
      case 'skip':
        return end();
      case 'descriptor': {
        const [flags] = head;
        const isSingle = (flags & 0x20) !== 0;
        this.#hasChecksum = (flags & 0x04) !== 0;
        const sizeBytes = [isSingle ? 1 : 0, 2, 4, 8][flags >>> 6];
        const rest = (isSingle ? 0 : 1) + [0, 1, 2, 4][flags & 3] + sizeBytes;
        return rest > 0 ? this.#read('header', rest) : this.#read('block', 3);
      }
      case 'header':
        return this.#read('block', 3);
      case 'block': {
        const value = number();
        this.#isLast = (value & 1) === 1;
        // النوع 1: بايت واحد يتكرر
        this.#body = ((value >>> 1) & 3) === 1 ? 1 : value >>> 3;
        this.#read('data', 0);
        return this.#body === 0 ? this.#afterBlock() : false;
      }
      case 'data':
        return this.#afterBlock();
      default:
        return end();
    }
  }

  #afterBlock() {
    if (!this.#isLast) return this.#read('block', 3);
    if (this.#hasChecksum) return this.#read('checksum', 4);
    return !this.#read('magic', 4);
  }
}

/** يفك كل الإطارات بالترتيب. */
function decompressor() {
  const splitter = new FrameSplitter();
  let frame = null;
  const feed = (out, { bytes, ends }) =>
    new Promise((resolve, reject) => {
      if (!frame) {
        frame = zlib.createZstdDecompress();
        frame.on('data', (chunk) => out.push(chunk));
      }
      const current = frame;
      current.removeAllListeners('error');
      current.once('error', reject);
      if (!ends) return current.write(bytes, () => resolve());
      frame = null;
      current.once('end', resolve);
      current.end(bytes);
    });
  return new Transform({
    async transform(chunk, _, done) {
      try {
        for (const part of splitter.split(chunk)) await feed(this, part);
        done();
      } catch (error) {
        done(error);
      }
    },
    flush: (done) => done(splitter.isBetween ? null : new Error('الملف ناقص من آخره')),
  });
}

/* القراءة */

const megabytes = (bytes) => (bytes / 1e6).toFixed(0);

/** المصدر وحجمه المضغوط. */
async function open(source, signal) {
  if (!/^https?:/.test(source)) {
    if (!existsSync(source)) throw new Error(`لا يوجد ملف اسمه ${source}`);
    return { input: createReadStream(source), size: statSync(source).size };
  }
  // الحجم كما في الموقع، بلا ضغط ثانٍ فوقه
  const response = await fetch(source, { signal, headers: { 'accept-encoding': 'identity' } });
  if (!response.ok || !response.body) throw new Error(`الموقع رد بالرقم ${response.status}`);
  return { input: Readable.fromWeb(response.body), size: Number(response.headers.get('content-length')) || 0 };
}

export async function readPuzzles(source, onProgress = () => undefined) {
  const picker = new Picker();
  const abort = new AbortController();
  const stalled = () => abort.abort(new Error(`لا بيانات منذ ${STALLED_MS / 1000} ثانية`));
  let timer = setTimeout(stalled, STALLED_MS);
  let read = 0;
  try {
    const { input, size } = await open(source, abort.signal);
    const counter = new Transform({
      transform(chunk, _, done) {
        clearTimeout(timer);
        timer = setTimeout(stalled, STALLED_MS);
        read += chunk.length;
        onProgress(read, size, picker);
        done(null, chunk);
      },
    });
    const decoder = new StringDecoder('utf8');
    let rest = '';
    let isHeader = true;
    const each = async (chunks) => {
      for await (const chunk of chunks) {
        const lines = (rest + decoder.write(chunk)).split('\n');
        rest = lines.pop() ?? '';
        for (const line of lines) {
          if (isHeader && !line.startsWith('PuzzleId,')) throw new Error('هذا ليس ملف ألغاز Lichess');
          if (!isHeader) picker.add(line);
          isHeader = false;
        }
      }
      if (rest) picker.add(rest);
    };
    await pipeline(input, counter, decompressor(), each, { signal: abort.signal });
    if (size && read !== size) throw new Error(`وصل ${megabytes(read)} من ${megabytes(size)} ميجا`);
    return picker;
  } catch (error) {
    throw abort.signal.aborted ? abort.signal.reason : error;
  } finally {
    clearTimeout(timer);
  }
}

/** لغز في كل سطر: الرقم، والموقف، والحل، والتقييم، والنوع. */
export const bankText = (puzzles) =>
  `[\n${puzzles.map(({ id, fen, moves, rating, theme }) => JSON.stringify([id, fen, moves, rating, theme])).join(',\n')}\n]\n`;

function report(puzzles, picker) {
  console.log(`\nقرأت ${picker.lines} لغزًا، ويصلح منها ${picker.fitting}. اخترت ${puzzles.length}:\n`);
  const count = (test) => puzzles.filter(test).length;
  const names = THEMES.map(({ name }) => name);
  console.log(['level', ...names, 'total'].map((name) => name.padStart(11)).join(''));
  for (const [level, from] of LEVELS.entries()) {
    const row = names.map((name) => count(({ rating, theme }) => levelOf(rating) === level && theme === name));
    const cells = [from, ...row, row.reduce((sum, one) => sum + one, 0)];
    console.log(cells.map((cell) => String(cell).padStart(11)).join(''));
  }
  const totals = names.map((name) => count(({ theme }) => theme === name));
  console.log(['total', ...totals, puzzles.length].map((cell) => String(cell).padStart(11)).join(''));
  const white = count(({ fen }) => fen.split(' ')[1] === 'w');
  const long = [1, 3, 5].map((length) => count(({ moves }) => moves.split(' ').length === length));
  console.log(`\nبالأبيض ${white}، وبالأسود ${puzzles.length - white}. نقلة ${long[0]}، ونقلتان ${long[1]}، وثلاث ${long[2]}.`);
}

async function main() {
  checkNode();
  const [source = SOURCE, given] = process.argv.slice(2);
  const folder = join(dirname(fileURLToPath(import.meta.url)), '../../src/coach/puzzles');
  const target = resolve(given ?? (existsSync(folder) ? join(folder, 'bank.json') : 'bank.json'));
  const partial = `${target}.tmp`;
  console.log(`أقرأ ${source}`);
  let shown = 0;
  try {
    const picker = await readPuzzles(source, (read, size, { fitting }) => {
      if (Date.now() - shown < 500 && read !== size) return;
      shown = Date.now();
      const part = size ? `${Math.floor((read / size) * 100)}%  ${megabytes(read)} من ${megabytes(size)} ميجا` : `${megabytes(read)} ميجا`;
      const text = `${part}، يصلح منها ${fitting}`;
      if (process.stdout.isTTY) process.stdout.write(`\r${text}   `);
      else if (read === size) console.log(text);
    });
    const puzzles = picker.pick();
    if (puzzles.length < TOTAL) throw new Error(`يصلح ${puzzles.length} لغزًا فقط، والمطلوب ${TOTAL}`);
    // يُكتب جنبه ثم يُسمى، فلا يبقى ملف ناقص باسمه
    writeFileSync(partial, bankText(puzzles));
    renameSync(partial, target);
    report(puzzles, picker);
    console.log(`\nأكثر ذاكرة: ${megabytes(process.resourceUsage().maxRSS * 1024)} ميجا. الملف: ${target} (${(statSync(target).size / 1000).toFixed(0)} كيلوبايت)`);
  } catch (error) {
    rmSync(partial, { force: true });
    const reason = error?.cause?.message ?? error?.message ?? String(error);
    console.error(`\nما اكتمل: ${reason}`);
    console.error('ما كتبت أي ملف. تأكد من النت ثم أعد الأمر نفسه.');
    process.exit(1);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
