import type { PieceCode } from '../../engine/fen';
import { Game, type Color } from '../../engine/game';
import { Scene, type ScenePiece } from '../../engine/scene';
import type { EngineLine, PositionLines, Score, SearchLimit } from '../../engine/stockfish/lines';
import { ANALYSIS_LIMIT } from '../../engine/stockfish/lines';
import { judgeMove } from '../classify';
import { movesText } from '../countText';
import { explainMistake } from '../explain';
import { MOVE_LABELS, uciSquares } from '../moves';
import { anyPiece, by, mineName, pieceName } from '../pieceText';
import { winChance } from '../winChance';
import type { TalkGame } from './game';
import { moveAt } from './moveTalk';
import type { LinesAt } from './trial';

/**
 * «بطاقة الحقائق»: نص ينسخه اللاعب ليشرحه له من يشاء. كله من الرقعة ومن تحليل المحرك، والتطبيق لا يرسله لأحد.
 * اللاعب هو المتكلم: «حصاني» و«حصان خصمي». لا اسم ولا نقاط.
 */
const PROMPT = [
  'اشرح لي هذا الموقف بالعامية السعودية في 4 سطور قصيرة: وش المشكلة، ووش الأفضل، وليش. سمِّ القطعة مع مربعها، مثل «حصانك على f6».',
  'اعتمد على البطاقة تحت فقط. لا تحسب نقلات من عندك، وإذا المعلومة مو فيها قل: «ما هي في البطاقة».',
];
export const TRIAL_FACT = 'هذه تجربة وليست نقلة لعبتها';

/** أفضل ثلاث نقلات. العمق نفسه، فالتقييم من مقياس واحد. */
export const CARD_LIMIT: SearchLimit = { ...ANALYSIS_LIMIT, lines: 3 };

/** كم نقلة تتمة بعد كل نقلة. أقل إذا انتهت المباراة أو قصر خط المحرك. */
const MOST_AFTER = 4;

export interface CardInput {
  game: TalkGame;
  /** من أول المباراة إلى النقلة المقصودة، وهي آخرها */
  moves: readonly string[];
  /** كم نقلة من آخرها تجربة. null: نقلة من المباراة */
  tried: number | null;
  linesAt: LinesAt;
  /** تحليل الموقف قبل النقلة بثلاث نقلات. null: المحرك لم يجب */
  wide: PositionLines | null;
}

const ORDER: readonly PieceCode[] = ['k', 'q', 'r', 'b', 'n', 'p'];
const COLORS: Record<Color, string> = { w: 'الأبيض', b: 'الأسود' };
const RANK = ['الأولى', 'الثانية', 'الثالثة'];
const other = (color: Color): Color => (color === 'w' ? 'b' : 'w');

class Card {
  readonly #me: Color;
  constructor(me: Color) {
    this.#me = me;
  }

  who = (color: Color): string => (color === this.#me ? 'أنا' : 'خصمي');
  /** «حصاني على f6»، و«حصان خصمي على f6». */
  owned = ({ kind, color, square }: ScenePiece): string =>
    `${color === this.#me ? mineName({ kind }) : `${anyPiece({ kind })} خصمي`} على ${square}`;
  /** «الحصان على f6». صاحبها مذكور قبلها. */
  plain = (piece: ScenePiece): string => `${pieceName(piece)} على ${piece.square}`;

  pieces(scene: Scene, color: Color): string {
    return scene
      .pieces(color)
      .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.square.localeCompare(b.square))
      .map(this.plain)
      .join('، ');
  }

  /** «الحصان من c3 إلى e4 وياخذ البيدق على e4، كش». */
  move(scene: Scene, uci: string): string {
    const [from, to] = uciSquares(uci);
    const piece = scene.at(from) as ScenePiece;
    const after = scene.after(uci) as Scene;
    const taken = scene.captured(uci);
    const isCastling = piece.kind === 'k' && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) > 1;
    const promoted = uci.slice(4) as PieceCode | '';
    const parts = [
      isCastling ? `تبييت ${to.startsWith('g') ? 'قصير' : 'طويل'}، ` : '',
      `${pieceName(piece)} من ${from} إلى ${to}`,
      taken ? ` ${by(piece, 'وياخذ', 'وتاخذ')} ${this.plain(taken)}` : '',
      promoted ? ` ويترقى إلى ${anyPiece({ kind: promoted })}` : '',
      after.isCheckmate ? '، كش مات' : after.isCheck ? '، كش' : '',
    ];
    return parts.join('');
  }

  /** التقييم من جهتي. turn صاحب الدور في الموقف الذي حُسب. */
  score(score: Score, turn: Color): string {
    const sign = turn === this.#me ? 1 : -1;
    if ('mate' in score) {
      const side = score.mate * sign > 0 ? 'لي' : 'علي';
      return `كش مات ${side} في ${movesText(Math.abs(score.mate))}`;
    }
    const pawns = (score.cp * sign) / 100;
    return `${pawns > 0 ? '+' : ''}${pawns.toFixed(2)}`;
  }

  /** نقلات خط المحرك بعد أول نقلة، كل واحدة مع صاحبها. */
  rest(scene: Scene, pv: readonly string[]): string {
    const said: string[] = [];
    let now: Scene | null = scene;
    for (const [i, uci] of pv.slice(0, MOST_AFTER + 1).entries()) {
      const next: Scene | null = now?.after(uci) ?? null;
      if (!now || !next) break;
      if (i > 0) said.push(`${this.who(now.turn)}: ${this.move(now, uci)}`);
      now = next;
    }
    return said.length > 0 ? said.join(' ← ') : 'لا شيء بعدها';
  }

  line(scene: Scene, { score, pv }: EngineLine): string {
    const [first = ''] = pv;
    return `${this.move(scene, first)}. التقييم: ${this.score(score, scene.turn)}. التتمة: ${this.rest(scene, pv)}.`;
  }

  /** كل قطعة يهاجمها الطرف الثاني: من يهاجمها ومن يحميها ونتيجة الأكل على مربعها. */
  threats(scene: Scene): string[] {
    const names = (pieces: ScenePiece[]) => (pieces.length > 0 ? pieces.map(this.plain).join(' و') : 'لا أحد');
    const idle = scene.pass();
    const facts = ([this.#me, other(this.#me)] as const).flatMap((color) =>
      scene
        .pieces(color)
        .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.square.localeCompare(b.square))
        .flatMap((piece) => {
          const attackers = scene.attackers(piece.square, other(color));
          if (attackers.length === 0) return [];
          if (piece.kind === 'k') return [`- ${this.owned(piece)}: في كش من ${names(attackers)}.`];
          // كأن الدور للمهاجم. إذا كان الملك في كش فالدور لا ينتقل
          const turn = scene.turn === color ? idle : scene;
          const gain = turn?.exchange(piece.square);
          const taker = this.who(other(color));
          const verb = taker === 'أنا' ? 'أكسب' : 'يكسب خصمي';
          const lost = taker === 'أنا' ? 'ما أكسب شي' : 'خصمي ما يكسب شي';
          const result = gain === undefined ? 'ما تنحسب والملك في كش' : gain > 0 ? `${verb} ${gain}` : lost;
          return [
            `- ${this.owned(piece)}: المهاجم: ${names(attackers)}. الحامي: ${names(scene.attackers(piece.square, color))}. نتيجة الأكل: ${result}.`,
          ];
        }),
    );
    return facts.length > 0 ? facts : ['- ما فيه قطعة مهددة.'];
  }
}

/** للترتيب وحده: كش المات أكبر من أي تقييم، والأقرب أكبر. */
const rankOf = (score: Score): number =>
  'mate' in score ? Math.sign(score.mate) * (1_000_000 - Math.abs(score.mate)) : score.cp;

const isHigher = (a: EngineLine, b: EngineLine) => rankOf(a.score) > rankOf(b.score);

/** يُكتب إذا ظهر رقم أعلى من رقم الأولى، حتى لا يُفهم أن غيرها أفضل. */
const CHOSEN = '- الأولى هي اختيار التطبيق. الرقم الأعلى منها من حساب ثانٍ مستقل.';

/**
 * الأولى هي أفضل نقلة التي تعرضها الشاشة. إذا وافقها التحليل الأوسع فالقائمة كلها منه، فتقييماتها من حساب واحد.
 * وإلا فالأولى بتقييمها المحفوظ والباقي منه، وما تقييمه أعلى منها يأتي آخرًا: فرق صغير بين حسابين.
 */
export function bestThree([best, ...rest]: PositionLines, wide: PositionLines | null): EngineLine[] {
  if (!best) return [];
  if (wide && wide[0]?.pv[0] === best.pv[0]) return wide.slice(0, 3);
  const seen = new Set([best.pv[0]]);
  const others = [...(wide ?? []), ...rest].filter(({ pv }) => {
    const isNew = pv[0] !== undefined && !seen.has(pv[0]);
    seen.add(pv[0]);
    return isNew;
  });
  const isOver = (line: EngineLine) => isHigher(line, best);
  others.sort((a, b) => Number(isOver(a)) - Number(isOver(b)) || rankOf(b.score) - rankOf(a.score));
  return [best, ...others].slice(0, 3);
}

/** كم نقصت فرصة صاحب النقلة عن أفضل نقلة، بالنقاط المئوية. null: ينقصه تحليل. */
function behindBest(moves: readonly string[], ply: number, linesAt: LinesAt): number | null {
  const [best] = linesAt(ply) ?? [];
  if (!best) return null;
  if (best.pv[0] === moves[ply]) return 0;
  const { outcome } = new Game(moves.slice(0, ply + 1)).position;
  const [reply] = linesAt(ply + 1) ?? [];
  if (!outcome && !reply) return null;
  const after = outcome ? (outcome.winner === null ? 50 : 100) : 100 - winChance((reply as EngineLine).score);
  return Math.max(0, winChance(best.score) - after);
}

const percent = (chance: number) => `${Math.round(chance)}%`;

/** نص البطاقة كامل. كل سطر حقيقة وحدها، وكل مربع من الرقعة. */
export function factCard({ game, moves, tried, linesAt, wide }: CardInput): string {
  const me = game.player;
  const card = new Card(me);
  const isTrial = tried !== null;
  // «كمّل التجربة» قبل أي نقلة: لا نقلة نتكلم عنها، بل الموقف
  const isIdle = tried === 0;
  const last = moves.length - 1;
  const uci = isIdle ? null : (moves[last] as string);
  const { fen: fenNow, outcome } = new Game(moves).position;
  const now = new Scene(fenNow);
  const before = isIdle ? now : new Scene(new Game(moves.slice(0, last)).position.fen);
  const at = isIdle ? moves.length : last;
  const mover = before.turn;
  const n = before.fen.split(' ')[5];
  const saved = linesAt(at) ?? [];
  const three = bestThree(saved, wide);
  const [reply] = outcome || isIdle ? [] : (linesAt(moves.length) ?? []);

  const whose = isIdle ? 'الموقف' : isTrial ? 'آخر نقلة جرّبتها' : mover === me ? 'نقلتي' : 'نقلة خصمي';
  const position = [
    '1) الموقف',
    `- لوني: ${COLORS[me]}`,
    `- رقم النقلة: ${n}، والدور فيها: ${COLORS[mover]} (${card.who(mover)})`,
    ...(isIdle
      ? [`- FEN الآن: ${now.fen}`]
      : [
          `- FEN قبل النقلة: ${before.fen}`,
          `- FEN بعد النقلة: ${now.fen}`,
          `- الدور بعد النقلة: ${COLORS[now.turn]} (${card.who(now.turn)})`,
        ]),
  ];
  const places = (when: string, scene: Scene) => [
    `- ${when}، قطعي: ${card.pieces(scene, me)}`,
    `- ${when}، قطع خصمي: ${card.pieces(scene, other(me))}`,
  ];
  const pieces = [
    '2) مكان كل قطعة',
    ...(isIdle ? [] : places('قبل النقلة', before)),
    ...places(isIdle ? 'الآن' : 'بعد النقلة', now),
  ];

  const real = isTrial ? null : moveAt(game, last);
  const mine = (chance: number) => percent(mover === me ? chance : 100 - chance);
  const move = uci
    ? [
        `3) ${whose}`,
        `- ${whose}: ${card.move(before, uci)}`,
        ...(real
          ? [
              `- تصنيفها: ${MOVE_LABELS[real.label]}`,
              `- فرصتي قبلها: ${mine(real.chanceBefore)}، وبعدها: ${mine(real.chanceAfter)}`,
            ]
          : []),
      ]
    : [];
  const bests = [
    `4) أفضل النقلات ${isIdle ? 'الآن' : 'قبل النقلة'}. التقييم بالبيادق من جهتي: الموجب لصالحي، والسالب لصالح خصمي`,
    ...(three.length > 0
      ? three.map((line, i) => `- ${RANK[i]} (${card.who(mover)}): ${card.line(before, line)}`)
      : ['- ما انحسبت.']),
    ...(three.some((line) => isHigher(line, three[0] as EngineLine)) ? [CHOSEN] : []),
    ...(isIdle
      ? []
      : [
          reply
            ? `- أقوى رد على النقلة (${card.who(now.turn)}): ${card.line(now, reply)}`
            : `- أقوى رد على النقلة: ${outcome ? 'لا يوجد، انتهت المباراة' : 'ما انحسب'}.`,
        ]),
  ];
  const threats = [
    `5) القطع المهددة ${isIdle ? 'الآن' : 'بعد النقلة'}. نتيجة الأكل بالبيادق على مربعها وحده بعد أن يهدأ، كأن الدور للمهاجم`,
    ...card.threats(now),
  ];

  const parts = [position, pieces, move, bests, threats, uci ? ['6) السبب', reasonOf()] : []];
  if (isTrial) parts.push(['7) التجربة', ...trialFacts(tried)]);
  return [...PROMPT, '', 'البطاقة', ...(isTrial ? [TRIAL_FACT] : []), ...parts.flat()].join('\n');

  function reasonOf(): string {
    const none = '- ما ثبت سبب واحد أكيد';
    const input = { fenBefore: before.fen, uci: uci as string, before: saved, after: linesAt(moves.length) ?? [] };
    const isKnown = saved.length > 0 && (outcome !== null || input.after.length > 0);
    // حكم المراجعة نفسه، على نقلة لُعبت أو جُرّبت
    if (isKnown && judgeMove(input).good) return '- النقلة ليست خطأ، فلا سبب لها';
    const found = explainMistake(input);
    if (!found || found.kind === 'reply') return none;
    const to = mover === me ? 'لي' : 'لخصمي';
    return `- السبب المثبت من التطبيق (الكلام موجّه ${to}): «${found.text}»`;
  }

  function trialFacts(count: number): string[] {
    if (count === 0) return ['- ما جرّبت أي نقلة بعد.'];
    const start = moves.length - count;
    return [
      ...moves.slice(start).map((one, i) => {
        const ply = start + i;
        const scene = new Scene(new Game(moves.slice(0, ply)).position.fen);
        const done = new Game(moves.slice(0, ply + 1)).position;
        const [line] = done.outcome ? [] : (linesAt(ply + 1) ?? []);
        const value = done.outcome ? 'انتهت المباراة' : line ? card.score(line.score, done.turn) : 'ما انحسب';
        const loss = behindBest(moves, ply, linesAt);
        const gap = loss === null ? 'ما انحسب' : one === linesAt(ply)?.[0]?.pv[0] ? 'هي الأفضل' : percent(loss);
        return `- ${i + 1} (${card.who(scene.turn)}): ${card.move(scene, one)}. التقييم بعدها: ${value}. نقص فرصة صاحبها عن الأفضل: ${gap}.`;
      }),
    ];
  }
}
