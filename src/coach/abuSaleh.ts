import { movesText } from './countText';
import type { CoachFinding, HisMove, MissedGain, ThreatCost } from './findings';
import type { Benefit, Improvement, Think } from './improve';
import type { ShortMate } from './mates';
import { describeMove } from './moves';
import type { AskedThreat } from './stops';
import type { Mate } from './threats';
import {
  alsoWorse,
  anyPiece,
  by,
  mine,
  mineName,
  pawnsText,
  pieceName,
  withPiece,
  yourName,
  yours,
} from './pieceText';

/**
 * كلام أبو صالح: هادي ويسألك كثير. هو الخصم، فيقول «بيدقي» و«فيلك».
 * لكل تعليق صيغتان أو أكثر، والمعلومة نفسها. كل قطعة ومربع من المعلومة، لا من هنا.
 */
type Finding<Kind> = Extract<CoachFinding, { kind: Kind }>;
type Wordings = { [Kind in CoachFinding['kind']]: ((finding: Finding<Kind>) => string)[] };

const it = (piece: Parameters<typeof by>[0]) => by(piece, 'ه', 'ها');
/** «بالحصان». */
const withName = (piece: Parameters<typeof pieceName>[0]) => `ب${pieceName(piece)}`;
const mateIn = ({ mate, san }: { mate: number; san: string }) =>
  `${movesText(mate)}${mate === 1 ? ':' : '، وأولها'} ${describeMove(san)}`;

const COMMENTS: Wordings = {
  // خطؤك، وسببه مثبت
  stalemated: [
    () => 'ما بقى لي ولا نقلة وأنا مو في كش. هذي جمود وتعادل.',
    () => 'انتبه، هذي تحبس ملكي بلا كش: جمود وتعادل.',
  ],
  'allowed-mate': [
    (m) => `هذي تسمح لي بكش مات في ${mateIn(m)}.`,
    (m) => `انتبه لملكك. عندي كش مات في ${mateIn(m)}.`,
  ],
  'ignored-mate': [
    ({ threat }) => `كنت أهدد بكش مات في نقلة، وما وقفته: ${describeMove(threat.san)}.`,
    ({ threat }) => `تهديد الكش مات كان قبل نقلتك، وما زال: ${describeMove(threat.san)}.`,
  ],
  'hung-piece': [
    ({ lost, taker }) =>
      `${yours(lost)} ${by(lost, 'مكشوف', 'مكشوفة')}. ${mine(taker)} ${by(taker, 'ياخذ', 'تاخذ')}${it(lost)}، وما عندك قطعة ترد.`,
    ({ lost, taker }) =>
      `${mine(taker)} ${by(taker, 'يقدر ياخذ', 'تقدر تاخذ')} ${yours(lost)}، وما فيه قطعة ${by(lost, 'تحميه', 'تحميها')}.`,
  ],
  'losing-trade': [
    ({ lost, taker }) =>
      `${yours(lost)} ${by(taker, 'ياخذ', 'تاخذ')}${it(lost)} ${mine(taker)}. تقدر ترد، لكنك تخسر أكثر مما تاخذ.`,
    ({ lost, taker }) =>
      `${mine(taker)} ${by(taker, 'ياخذ', 'تاخذ')} ${yours(lost)}. حتى لو رديت، الحساب عليك.`,
  ],
  'ignored-threat': [
    ({ lost, attacker }) =>
      `${yours(lost)} ${by(lost, 'كان مهدد', 'كانت مهددة')} من ${mine(attacker)}، وما ${by(lost, 'عالجته', 'عالجتها')}.`,
    ({ lost, attacker }) =>
      `${mine(attacker)} ${by(attacker, 'كان يهدد', 'كانت تهدد')} ${yours(lost)} من قبل، ${by(attacker, 'وما زال', 'وما زالت')}.`,
  ],
  // ضربة سمحت بها: رده، وكيف يكسب
  'allowed-fork': [
    ({ san, targets: [first, second] }) =>
      `هذي تسمح لي بشوكة: ${describeMove(san)}، على ${yours(first)} و${yours(second)}.`,
    ({ san, piece, targets: [first, second] }) =>
      `بعدها ${describeMove(san)}: ${by(piece, 'يهاجم', 'تهاجم')} ${yours(first)} و${yours(second)} مع بعض.`,
  ],
  // lost غير target: مشغول بالخط المكشوف، والقطعة التي لعبتها تاخذ غيره
  discovered: [
    ({ san, attacker, target, lost }) =>
      lost.square === target.square
        ? `هجوم مكشوف: ${describeMove(san)}، ${by(target, 'وينكشف', 'وتنكشف')} ${yours(target)} ل${mineName(attacker)}.`
        : `هجوم مكشوف من ${mineName(attacker)} على ${yours(target)}، وأكسب ${yours(lost)}.`,
    ({ san, attacker, target, lost }) =>
      lost.square === target.square
        ? `بعدها ${describeMove(san)}، وينفتح خط ${mineName(attacker)} على ${yours(target)}.`
        : `بعدها ${describeMove(san)}: ينكشف ${yourName(target)}، وآخذ ${yours(lost)}.`,
  ],
  pinned: [
    (pin) =>
      `${yours(pin.piece)} ${by(pin.piece, 'مربوط', 'مربوطة')} ب${yourName(pin.back)}. ${describeMove(pin.san)}، و${noEscape(pin)}.`,
    (pin) =>
      `بعدها ${describeMove(pin.san)}، و${yours(pin.piece)} ${by(pin.piece, 'وراه', 'وراها')} ${yourName(pin.back)}: ${noEscape(pin)}.`,
  ],
  overloaded: [
    ({ guard, first, second }) =>
      `${yours(guard)} ${by(guard, 'يحمي', 'تحمي')} ${yours(first)} و${yours(second)}، وما ${by(guard, 'يقدر', 'تقدر')} على الاثنين.`,
    ({ guard, first, second }) =>
      `آخذ ${yours(first)}، وإذا رد ${yourName(guard)} راح${by(second, '', 'ت')} ${yours(second)}.`,
  ],
  'check-wins': [
    ({ san, lost }) => `هذي تسمح لي بكش يكسب: ${describeMove(san)}، وبعدها آخذ ${yours(lost)}.`,
    ({ san, lost }) => `${describeMove(san)} كش، وأنت تحمي ملكك آخذ ${yours(lost)}.`,
  ],
  trapped: [
    ({ san, attacker, lost }) =>
      `بعدها ${describeMove(san)} ${by(attacker, 'يهاجم', 'تهاجم')} ${yours(lost)}، وما ${by(lost, 'له', 'لها')} مهرب.`,
    ({ san, lost }) => `${yours(lost)} ${by(lost, 'محبوس', 'محبوسة')}: ${describeMove(san)}، وآخذ${it(lost)} مهما رديت.`,
  ],
  // فرصة راحت: الكلام عن الماضي
  'missed-mate': [
    (m) => `كان عندك كش مات في ${mateIn(m)}.`,
    (m) => `فاتك كش مات في ${mateIn(m)}.`,
  ],
  'missed-capture': [
    ({ target, taker }) =>
      `${mine(target)} ${by(target, 'كان', 'كانت')} بلا حماية، وكنت تقدر ${by(target, 'تاخذه', 'تاخذها')} ${withPiece(taker)}.`,
    ({ target, taker }) =>
      `فاتك ${mineName(target)}: ${by(target, 'كان', 'كانت')} على ${target.square} بلا حماية، ${by(taker, 'ويصله', 'وتصله')} ${yours(taker)}.`,
  ],
  'missed-fork': [
    ({ piece, targets: [first, second] }) =>
      `فاتتك شوكة: ${pieceName(piece)} إلى ${piece.square} ${by(piece, 'كان يهاجم', 'كانت تهاجم')} ${mine(first)} و${mine(second)}.`,
    ({ piece, targets: [first, second] }) =>
      `من ${piece.square} ${by(piece, 'كان', 'كانت')} ${yourName(piece)} ${by(piece, 'يضرب', 'تضرب')} ${mine(first)} و${mine(second)}.`,
  ],
  'missed-attack': [
    ({ piece, target, wins }) =>
      `لو نقلت ${pieceName(piece)} إلى ${piece.square}، هجمت على ${mine(target)} ${wins ? `وكسبت${it(target)}` : by(target, 'واضطر يهرب', 'واضطرت تهرب')}.`,
    ({ piece, target }) =>
      `كنت تقدر تهاجم ${mine(target)} ${withName(piece)} من ${piece.square}.`,
  ],
  // بيدق، بعد كل الأسباب الأكبر
  'lost-pawn': [
    ({ pawns, trade, partial }) =>
      alsoWorse(trade ? 'خسرت بيدق في التبادل' : `خسرت ${pawnsText(pawns)}`, partial),
    ({ pawns, trade, partial }) =>
      alsoWorse(trade ? 'التبادل كلّفك بيدق' : `راح عليك ${pawnsText(pawns)}`, partial),
  ],
  'missed-pawn': [
    ({ pawn, free, trade, partial }) =>
      alsoWorse(
        trade ? 'فاتك بيدق في التبادل' : `فاتك بيدق${free ? ' مجاني' : ''} على ${pawn.square}`,
        partial,
      ),
    ({ pawn, free, trade, partial }) =>
      alsoWorse(
        trade
          ? 'كنت تقدر تكسب بيدق في التبادل'
          : `كنت تقدر تكسب ${mine(pawn)}${free ? ' مجانًا' : ''}`,
        partial,
      ),
  ],
  'loose-pawn': [
    ({ pawn }) => `انتبه ل${yourName(pawn)} على ${pawn.square}. أقدر آخذه.`,
    ({ pawn }) => `${yours(pawn)} يبي له حماية.`,
  ],
  'missed-gain': [(gain) => `فاتك مكسب: ${gainText(gain)}.`, (gain) => `كان فيه مكسب: ${gainText(gain)}.`],
  // نقلته. تنبيه بلا جواب: النقلة نفسها بعد «ليش؟»
  'mate-threat': [
    () => 'انتبه لملكك. أهدد بكش مات في نقلة.',
    () => 'قبل ما تلعب، شوف ملكك. أهدد بكش مات.',
    () => 'ملكك في خطر. لو تركتني، عندي كش مات في نقلة.',
  ],
  threat: [
    () => 'انتبه، نقلتي هذي فيها تهديد.',
    ({ moved }) => `شوف ${mine(moved)}. ما لعبت${it(moved)} عبث.`,
    () => 'قبل ما تلعب، شوف وش أهدد.',
  ],
  took: [
    (took) => `${check(took)}أخذت ${yours(took.lost)}${answer(took)}.`,
    (took) =>
      took.back
        ? `${check(took)}رديت عليك وأخذت ${yours(took.lost)}${answer(took)}.`
        : `${check(took)}${yourName(took.lost)} على ${took.lost.square} ${by(took.lost, 'صار', 'صارت')} عندي${answer(took)}.`,
  ],
  checked: [({ by: piece }) => `كش من ${mine(piece)}.`, ({ by: piece }) => `كش. ${mine(piece)} على ملكك.`],
  escaped: [
    ({ piece, from }) => `كنت تهدد ${mineName(piece)} على ${from}، ونقلت${it(piece)} إلى ${piece.square}.`,
    ({ piece, from }) => `هربت ب${mineName(piece)} من ${from} إلى ${piece.square}.`,
  ],
  'he-castled': [() => 'بيّتّ، وملكي راح للطرف.', () => 'بيّتّ، وقلعتي قربت من الوسط.'],
  'he-developed': [
    ({ piece }) => `طلّعت ${mineName(piece)} إلى ${piece.square}.`,
    ({ piece }) => `${mineName(piece)} دخل اللعب من ${piece.square}.`,
  ],
  quiet: [() => 'نقلة هادية، ما أهدد فيها أي قطعة عندك.', () => 'ما أهدد شي الحين. خذ راحتك.'],
  unclear: [() => 'ما لقيت لها سبب أكيد.'],
  // نقلتك الجيدة. المدح هنا فقط، وyourMove.ts لا يرجعها إلا لنقلة جيدة أو أفضل
  saved: [
    ({ piece, from, defended }) =>
      `زين. ${yourName(piece)} كان${by(piece, '', 'ت')} ${by(piece, 'مهدد', 'مهددة')} على ${from}، والحين ${savedText(piece, from, defended)}.`,
    ({ piece, from, defended }) =>
      `زين انتبهت ل${yourName(piece)} على ${from}. الحين ${savedText(piece, from, defended)}.`,
  ],
  'took-free': [
    ({ taken, undefended }) =>
      undefended
        ? `زين عليك. ${mine(taken)} ${by(taken, 'كان', 'كانت')} بلا حماية، وأخذت${it(taken)}.`
        : `زين عليك. أخذت ${mine(taken)}، وما أقدر أرد.`,
    ({ taken }) => `زين. أخذت ${mine(taken)} مجانًا.`,
  ],
  castled: [() => 'حلو، ملكك صار آمن.', () => 'حلو، بيّتّ والبيادق قدام ملكك.'],
  developed: [
    ({ piece }) => `زين، طلّعت ${yourName(piece)} من مكانه.`,
    ({ piece }) => `حلو. ${yourName(piece)} دخل اللعب من ${piece.square}.`,
  ],
  'better-exists': [
    () => 'كان فيه أحسن منها. نشوفها بعد المباراة.',
    () => 'فيه نقلة أحسن من هذي، ونرجع لها في التحليل.',
  ],
  'still-there': [
    () => 'فيه شي على الرقعة ما شفته. دوّر.',
    () => 'فرصتك ما زالت موجودة. طالع الرقعة زين.',
  ],
  'mate-in-one': [() => 'فيه شي كبير هنا، دوّر.', () => 'وقف هنا. فيه شي كبير على الرقعة.'],
};

/** بالملك ما لها نقلة، وبغيره تهرب ويروح ما وراها. */
const noEscape = ({ piece, back }: Finding<'pinned'>) =>
  back.kind === 'k'
    ? `ما ${by(piece, 'يقدر يهرب', 'تقدر تهرب')}`
    : `إذا ${by(piece, 'هرب', 'هربت')} ${by(back, 'راح', 'راحت')} ${yourName(back)}`;

const check = ({ check: gives }: Finding<'took'>) => (gives ? 'كش. ' : '');
const answer = ({ canRetake, threat }: Finding<'took'>) => {
  if (canRetake) return '، وتقدر ترد';
  return threat ? '، وفيها تهديد ثاني' : '';
};

/** «آمن على f3»، أو «محمي» إذا بقي مكانه. */
function savedText(piece: Finding<'saved'>['piece'], from: string, defended: boolean): string {
  if (defended) return by(piece, 'محمي', 'محمية');
  return by(piece, 'آمن', 'آمنة') + (piece.square === from ? '' : ` على ${piece.square}`);
}

function gainText(gain: MissedGain): string {
  switch (gain.how) {
    case 'promotion':
      return `يترقى ${yours(gain.pawn)}`;
    case 'always':
      return `${describeMove(gain.san)}، وبعدها كنت تاخذ ${mine(gain.target)}`;
    case 'capture':
      return `تاخذ ${mine(gain.target)} ${withPiece(gain.taker)}`;
    case 'best-reply':
      return `${describeMove(gain.san)}، وأفضل رد لي كان يخسّرني ${mine(gain.target)}`;
  }
}

/** تعليق قصير. variant يزيد كل مرة يتكرر فيها النوع نفسه، فلا تتكرر الجملة نفسها ورا بعض. */
export function abuSalehSays(finding: CoachFinding, variant = 0): string {
  const wordings = COMMENTS[finding.kind] as ((finding: CoachFinding) => string)[];
  const wording = wordings[variant % wordings.length] as (finding: CoachFinding) => string;
  return wording(finding);
}

/** جملة، وسطر أصغر تحتها أو جنب «أنت». */
export interface Speech {
  text: string;
  more?: string;
}

const where = (piece: Parameters<typeof by>[0]) =>
  by(piece, 'وين تحطه عشان يكون آمن؟', 'وين تحطها عشان تكون آمنة؟');

function costText(cost: ThreatCost, target: Finding<'threat'>['target']): string {
  if (cost === 'more') return `إذا تركت${it(target)}، تخسر أكثر مما تاخذ.`;
  const gain = cost.take ? `وتاخذ ${anyPiece(cost.take)}` : 'وما تاخذ شي';
  return `إذا تركت${it(target)}، تخسر ${anyPiece(cost.lose)} ${gain}.`;
}

/** سؤال التهديد ودرجات تلميحه. لا يذكر النقلة الصحيحة في أي درجة. */
export const THREAT_WORDS = {
  ask: ({ moved }: Finding<'threat'>): Speech => ({
    text: `لعبت ${pieceName(moved)} لسبب. وش أهدد الحين؟`,
    more: 'اضغط القطعة المهددة',
  }),
  wrong: ({ attacker }: Pick<Finding<'threat'>, 'attacker'>): Speech => ({
    text: `مو هذي. شوف ${mine(attacker)}، وش ${by(attacker, 'يضرب', 'تضرب')}؟`,
    more: 'اضغط القطعة المهددة',
  }),
  right: ({ attacker, target }: Finding<'threat'>): Speech => ({
    text: `صح عليك. ${mine(attacker)} ${by(attacker, 'يهدد', 'تهدد')} ${yours(target)}.`,
    more: where(target),
  }),
  explain: ({ attacker, target, cost }: Finding<'threat'>): Speech => ({
    text: `${mine(attacker)} ${by(attacker, 'يهدد', 'تهدد')} ${yours(target)}. ${costText(cost, target)}`,
    more: where(target),
  }),
};

const STOP_IT = 'كيف توقفه؟';
/** سؤال تهديد الكش مات. النقلة لا تُذكر إلا في explain: بعد «ليش؟» أو غلطتين. */
export const MATE_WORDS = {
  ask: (): Speech => ({
    text: 'انتبه لملكك. من وين أهدد بكش مات؟',
    more: 'اضغط القطعة أو المربع',
  }),
  wrong: (): Speech => ({
    text: 'مو من هنا. دوّر كش لي ما لملكك منه مهرب.',
    more: 'اضغط القطعة أو المربع',
  }),
  right: (): Speech => ({ text: 'صح عليك. من هنا أهدد بكش مات.', more: STOP_IT }),
  explain: ({ threats: [first], deep }: Pick<Finding<'mate-threat'>, 'threats' | 'deep'>): Speech => ({
    text: `لو تركتني: ${describeMove((first as Mate).san)}، ${deep ? THEN_MATE : 'كش مات'}.`,
    more: STOP_IT,
  }),
};
const THEN_MATE = 'وبعدها كش مات مهما رديت';
/** في نقلتين: الجواب من وين يبدأ. */
const DEEP_MATE_WORDS = {
  ask: (): Speech => ({
    text: 'انتبه لملكك. أهدد بكش مات في نقلتين. من وين أبدأ؟',
    more: 'اضغط القطعة أو المربع',
  }),
  wrong: (): Speech => ({
    text: 'مو من هنا. دوّر نقلة لي تحاصر ملكك.',
    more: 'اضغط القطعة أو المربع',
  }),
  right: (): Speech => ({ text: 'صح عليك. من هنا أبدأ كش مات في نقلتين.', more: STOP_IT }),
};

const STALEMATE_WARNING = 'انتبه، ملكي ما بقى له نقلة، وهذا تعادل.';
/** كش مات عندك وما لعبته: يرجّع نقلتك مرة، وبعدها يخيّرك. جمود وأنت متقدم: يرجّعها. */
export const ALARM_WORDS = {
  // نقلتان تبدآن بنقلة هادية: «شوف كل كش» تضلّلك
  mate: ({ checks }: ShortMate): Speech => ({
    text: `لحظة، عندك أقوى بكثير. ${checks ? 'شوف كل كش عندك' : 'شوف كل نقلة تحبس ملكي'}.`,
  }),
  choose: ({ mate }: ShortMate): Speech => ({
    text: `ما زال عندك كش مات في ${movesText(mate)}. أورّيك، أو تكمّل بنقلتك؟`,
  }),
  hint: ({ mate, checks }: ShortMate): Speech =>
    mate === 1
      ? MATE_HINT
      : { text: `عندك كش مات في نقلتين. جرّب كل ${checks ? 'كش' : 'نقلة تحبس ملكي'} بعينك.` },
  shown: ({ mate }: ShortMate, san: string): Speech => ({
    text: `${describeMove(san)}، ${mate === 1 ? 'كش مات' : THEN_MATE}. العبها أنت.`,
  }),
  stalemate: (): Speech => ({ text: STALEMATE_WARNING, more: TRY_ANOTHER }),
  /** محاولة ثانية وعندك كش مات، وهي جمود: معها «ورّني» و«كمّل بنقلتي» */
  chooseStalemate: (): Speech => ({ text: STALEMATE_WARNING, more: 'وعندك كش مات.' }),
};

/** كلام السؤال المفتوح، على قطعة أو على ملكك. */
export function askedWords(
  threat: AskedThreat,
): Record<'ask' | 'wrong' | 'right' | 'explain', () => Speech> {
  if (threat.kind === 'mate-threat') {
    const words = threat.deep ? DEEP_MATE_WORDS : MATE_WORDS;
    return { ...words, explain: () => MATE_WORDS.explain(threat) };
  }
  return {
    ask: () => THREAT_WORDS.ask(threat),
    wrong: () => THREAT_WORDS.wrong(threat),
    right: () => THREAT_WORDS.right(threat),
    explain: () => THREAT_WORDS.explain(threat),
  };
}

export const TRY_ANOTHER = 'جرّب غيرها.';
/** كلام لا يتعلق بنقلة: البداية، والدور بلا تعليق، والتراجع، والنهاية. */
export const TRAINING_WORDS = {
  greet: (youStart: boolean): Speech => ({
    text: youStart ? 'ابدأ أنت. خذ وقتك في كل نقلة.' : 'أنا أبدأ. طالع نقلتي قبل ما ترد.',
  }),
  fromOpening: { text: 'نكمل من آخر الخط. كل نقلة، شوف وش أهدد.' },
  resume: { text: 'رجعنا نكمل. طالع الرقعة قبل ما تلعب.' },
  yourTurn: { text: 'دورك.' },
  kept: { text: 'طيب، نكمل بنقلتك.' },
  undone: { text: 'رجعنا نقلة. خذ وقتك.' },
  over: { text: 'انتهت المباراة. نراجعها في التحليل.' },
  /** المحرك لا يعمل، فلا نعرف شيئًا مثبتًا */
  blind: { text: 'ما أقدر أحلّل الحين. كمّل لعبك.' },
} satisfies Record<string, Speech | ((youStart: boolean) => Speech)>;
export const MATE_HINT: Speech = { text: 'عندك كش مات في نقلة وحدة. جرّب كل كش بعينك.' };
export const BEFORE_FIRST_MOVE: Speech = { text: 'العب أول نقلة، وبعدها أقول لك ليش لعبت.' };

/** «ليش؟» عن نقلته الأخيرة: جملتان كحد أقصى. */
export function abuSalehExplains(move: HisMove): Speech {
  switch (move.kind) {
    case 'mate-threat':
    case 'threat':
      return askedWords(move).explain();
    case 'took': {
      const { lost, taker, canRetake, threat } = move;
      const took = `${check(move)}أخذت ${yours(lost)}`;
      if (threat) {
        const { attacker, target } = threat;
        const who = attacker.square === taker.square ? mineName(attacker) : mine(attacker);
        return { text: `${took}، و${who} ${by(attacker, 'يهدد', 'تهدد')} ${yours(target)}.` };
      }
      const end = canRetake ? 'وتقدر ترد' : 'وما عندك رد يفيدك';
      if (move.back) return { text: `${check(move)}رديت عليك وأخذت ${yours(lost)}، ${end}.` };
      return { text: `${took} ب${mineName(taker)}، ${end}.` };
    }
    case 'checked':
      return { text: `كش من ${mine(move.by)}. لازم تحمي ملكك أول.` };
    default:
      return { text: abuSalehSays(move) };
  }
}

type Attack = Pick<Finding<'threat'>, 'attacker' | 'target'>;

function benefitText(piece: Improvement['piece'], to: string, benefit: Benefit): string {
  const name = yourName(piece);
  switch (benefit.kind) {
    case 'open-file':
      return `${name} على ${to} تمسك عمود مفتوح، ما فيه ولا بيدق`;
    case 'protects':
      return `من ${to} ${name} ${by(piece, 'يحمي', 'تحمي')} ${yours(benefit.piece)}`;
    case 'leaves-home':
      return `${name} ${by(piece, 'يطلع من مكانه الأول ويدخل', 'تطلع من مكانها الأول وتدخل')} اللعب من ${to}`;
    case 'more-moves':
      return `من ${to} ${by(piece, 'يصير له', 'يصير لها')} ${movesText(benefit.after)} بدل ${benefit.before}`;
  }
}

/** كلام «وش أسوي؟». */
export const THINK_WORDS = {
  ask: (think: Think): Speech => {
    if (think.step === 1) {
      if (think.mates.length > 0) return { text: 'انتبه لملكك. من وين أهدد بكش مات؟' };
      return { text: 'قبل الخطة، فيه قطعة لك مهددة. وينها؟' };
    }
    // لا ننفي التهديد إلا إذا فُحصت القطع والمات والمحرك
    if (think.step === 2) {
      const ways = think.back ? 'تقدر ترد على أكلي' : 'فيه أكل مجاني';
      return { text: `${think.safe ? `ما فيه تهديد عليك، و${ways}` : ways}. وينه؟` };
    }
    return think.improvements.length > 0
      ? { text: `${think.safe ? 'ما فيه تهديد عليك. ' : ''}أي قطعة تقدر تحسّن مكانها؟` }
      : { text: 'ما لقيت قطعة أكيد يتحسن مكانها. العب نقلة ما تترك قطعة بلا حماية.' };
  },
  /** يحسب الموقف بعد الضغط على «وش أسوي؟» */
  wait: (): Speech => ({ text: 'لحظة، أشوف الرقعة.' }),
  inCheck: (): Speech => ({ text: 'ملكك في كش، وهذا أول شي. شوف كل نقلة تحميه.' }),
  threat: ({ attacker, target }: Attack, right: boolean): Speech => ({
    text: `${right ? 'صح عليك. ' : ''}${mine(attacker)} ${by(attacker, 'يهدد', 'تهدد')} ${yours(target)}. عالجه قبل أي خطة.`,
  }),
  mate: ({ san }: Mate, deep: boolean): Speech => ({
    text: deep
      ? `لو تركتني: ${describeMove(san)}، ${THEN_MATE}. وقّفه أول.`
      : `${describeMove(san)}، كش مات لو تركتني. وقّفه قبل أي خطة.`,
  }),
  rightMate: (): Speech => ({ text: 'صح عليك. من هنا أهدد بكش مات. وقّفه قبل أي خطة.' }),
  wrongMate: (): Speech => ({ text: MATE_WORDS.wrong().text }),
  wrongTarget: (): Speech => ({ text: 'مو هذي. دوّر قطعة لي تقدر تاخذها وتكسب.' }),
  canTake: (piece: Improvement['piece'], back: boolean, right: boolean): Speech => ({
    text: `${right ? 'صح عليك. ' : ''}${mine(piece)} تقدر ${back ? 'ترد و' : ''}${by(piece, 'تاخذه', 'تاخذها')}${back ? '' : ' وتكسب'}.`,
  }),
  wrongPiece: (): Speech => ({ text: 'ما لقيت لها مكان أحسن الحين. شوف غيرها.' }),
  /** السؤال الرابع. «نايمة» فقط إذا نقلاتها 3 أو أقل */
  whereTo: ({ piece, sleeping, moves }: Improvement): Speech => ({
    text: sleeping
      ? `صح. ${yours(piece)} ${by(piece, 'نايم', 'نايمة')}، ${moves === 0 ? `ما ${by(piece, 'له', 'لها')} ولا نقلة` : `${by(piece, 'ما له', 'ما لها')} إلا ${movesText(moves)}`}. وين أحسن مكان ${by(piece, 'له', 'لها')}؟`
      : `صح. ${yours(piece)} ${by(piece, 'يقدر يتحسن', 'تقدر تتحسن')}. وين أحسن مكان ${by(piece, 'له', 'لها')}؟`,
  }),
  /** بعد غلطتين: يدلك على القطعة ويكمل السؤال */
  lookAt: ({ piece }: Improvement): Speech => ({
    text: `شوف ${yours(piece)}. وين أحسن مكان ${by(piece, 'له', 'لها')}؟`,
  }),
  fairPlace: (): Speech => ({ text: 'نقلة سليمة، لكن ما لقيت لها فائدة أكيدة. جرّب ثاني.' }),
  place: ({ piece, to, benefits: [first] }: Improvement): Speech => ({
    text: `${benefitText(piece, to, first as Benefit)}.`,
  }),
  wrongPlace: (): Speech => ({ text: 'فيه مكان أحسن من هذا. جرّب ثاني.' }),
  /** الفائدة المثبتة نفسها */
  right: ({ piece, to, benefits: [first] }: Improvement): Speech => ({
    text: `زين. ${benefitText(piece, to, first as Benefit)}.`,
  }),
};

