import type { ScenePiece } from '../../engine/scene';
import type { CoachId } from '../coaches';
import { movesText } from '../countText';
import type { MistakeReason, StrongestReply } from '../findings';
import { describeMove } from '../moves';
import { alsoWorse, by, mine, mineName, pawnsText, yourName, yours } from '../pieceText';
import type { MoveBenefit } from './benefit';

/**
 * كلام المدرب في مراجعة المباراة. هو خصمك فيها: «بيدقي» و«حصانك».
 * كل قائمة هنا صيغ لمعلومة واحدة، وrotate تختار غير الأخيرة. القطع والأرقام من المعلومة، لا من هنا.
 */
export const rotate = <T>(options: readonly T[], variant: number): T =>
  options[variant % options.length] as T;

const it = (piece: { kind: ScenePiece['kind'] }) => by(piece, 'ه', 'ها');
const was = (piece: { kind: ScenePiece['kind'] }) => by(piece, 'كان', 'كانت');

/**
 * «الأفضل كان الحصان إلى d5: يهدد وزيري على b6». الفاعل هو القطعة التي تتحرك.
 * isHis: نقلة للمدرب نفسه، فالمأكول قطعتك والمحمي قطعته.
 */
export function benefitPhrase(benefit: MoveBenefit, mover: ScenePiece, isHis = false): string {
  const verb = (masculine: string, feminine: string) => by(mover, masculine, feminine);
  const [other, own] = isHis ? [yours, mine] : [mine, yours];
  switch (benefit.kind) {
    case 'mate':
      return benefit.moves === 1 ? 'كش مات' : `كش مات في ${movesText(benefit.moves)}`;
    case 'promotes':
      return 'يترقى البيدق';
    case 'takes': {
      const target = other(benefit.target);
      if (benefit.how === 'free') return `${verb('ياخذ', 'تاخذ')} ${target} بلا مقابل`;
      if (benefit.how === 'back') return `${verb('يرد وياخذ', 'ترد وتاخذ')} ${target}`;
      if (benefit.how === 'wins') return `${verb('ياخذ', 'تاخذ')} ${target}، ${isHis ? 'وأكسب' : 'وتكسب'} في التبادل`;
      return `${verb('ياخذ', 'تاخذ')} ${target}`;
    }
    case 'saves':
      return benefit.moved
        ? verb('يطلع من التهديد', 'تطلع من التهديد')
        : `${verb('ينقذ', 'تنقذ')} ${own(benefit.piece)} من التهديد`;
    case 'stops-mate':
      return verb('يوقف كش المات', 'توقف كش المات');
    case 'threatens-mate':
      return verb('يهدد بكش مات', 'تهدد بكش مات');
    case 'threatens':
      return `${verb('يهدد', 'تهدد')} ${other(benefit.target)}`;
    case 'checks':
      return isHis ? 'كش على ملكك' : 'كش على ملكي';
    case 'castles':
      return isHis ? 'ملكي يصير آمن ورا البيادق' : 'ملكك يصير آمن ورا البيادق';
    case 'open-file':
      return 'تمسك عمود مفتوح';
    case 'develops':
      return 'يدخل اللعب';
    case 'protects':
      return `${verb('يحمي', 'تحمي')} ${own(benefit.piece)}`;
    case 'more-moves':
      return `${verb('يصير له', 'يصير لها')} ${movesText(benefit.after)} بدل ${benefit.before}`;
  }
}

/** نقلتك الجيدة وفائدتها. mover القطعة في مكانها الجديد. */
export function praise(benefit: MoveBenefit, mover: ScenePiece, variant: number): string {
  const say = (...options: string[]) => rotate(options, variant);
  switch (benefit.kind) {
    case 'mate':
      return benefit.moves === 1
        ? say('كش مات. زين عليك.', 'كش مات، وانتهت المباراة.')
        : say(
            `هذي بداية كش مات في ${movesText(benefit.moves)}.`,
            `من هنا كش مات في ${movesText(benefit.moves)}.`,
          );
    case 'promotes':
      return say('رقّيت البيدق.', 'وصل البيدق وترقّى.');
    case 'takes': {
      const { target, how } = benefit;
      const name = mine(target);
      if (how === 'free') {
        return say(
          `أخذت ${name} بلا مقابل.`,
          `زين عليك. ${name} ${was(target)} بلا رد، وأخذت${it(target)}.`,
        );
      }
      if (how === 'back') return say(`رديت وأخذت ${name}.`, `أكلت لك، فأخذت بدالها ${name}.`);
      if (how === 'wins') {
        return say(`أخذت ${name}، وتكسب في التبادل.`, `زين. أخذت ${name}، والحساب لك.`);
      }
      return say(`أخذت ${name}.`, `دخلت تبادل، وأخذت ${name}.`);
    }
    case 'saves': {
      const { piece } = benefit;
      return say(
        `${yours(piece)} ${was(piece)} ${by(piece, 'مهدد', 'مهددة')}، والحين ${by(piece, 'آمن', 'آمنة')}.`,
        `زين انتبهت ل${yourName(piece)}. الحين ${by(piece, 'آمن', 'آمنة')} على ${piece.square}.`,
      ).replace(
        // القطعة تحركت: كانت مهددة في مكان ثاني
        /^(\S+) على \S+ (كانت?)/,
        benefit.moved ? '$1 $2' : '$&',
      );
    }
    case 'stops-mate':
      return say('وقفت كش المات اللي كنت أهدد فيه.', 'زين، شفت تهديد الكش مات ووقفته.');
    case 'threatens-mate':
      return say('نقلتك تهدد بكش مات في نقلة.', 'زين. صرت تهدد بكش مات.');
    case 'threatens':
      return say(
        `${yours(mover)} ${by(mover, 'صار يهدد', 'صارت تهدد')} ${mine(benefit.target)}.`,
        `زين. هددت ${mine(benefit.target)} ب${yourName(mover)}.`,
      );
    case 'checks':
      return say('كش على ملكي، ولازم أرد.', 'كش. ما عندي إلا أحمي ملكي.');
    case 'castles':
      return say('ملكك صار آمن ورا البيادق.', 'بيّتّ، وثلاثة بيادق قدام ملكك.');
    case 'open-file':
      return say(
        `${yours(mover)} مسكت عمود مفتوح.`,
        `زين، قلعتك على عمود ما فيه ولا بيدق.`,
      );
    case 'develops':
      return say(
        `طلّعت ${yourName(mover)} إلى ${mover.square}.`,
        `${yourName(mover)} دخل اللعب من ${mover.square}.`,
      );
    case 'protects':
      return say(
        `${yours(mover)} ${by(mover, 'صار يحمي', 'صارت تحمي')} ${yours(benefit.piece)}.`,
        `زين. حميت ${yours(benefit.piece)} ب${yourName(mover)}.`,
      );
    case 'more-moves':
      return say(
        `${yourName(mover)} من ${mover.square} ${by(mover, 'صار له', 'صار لها')} ${movesText(benefit.after)} بدل ${benefit.before}.`,
        `مكان أوسع: ${movesText(benefit.after)} ل${yourName(mover)} بدل ${benefit.before}.`,
      );
  }
}

/** لا فائدة مثبتة: جملة لا تدّعي سببًا. التصنيف نفسه من المحرك. */
export const NO_REASON = {
  best: ['هذي أقوى نقلة هنا.', 'لعبت الأفضل.', 'ما لقيت أقوى منها.'],
  good: ['نقلة سليمة.', 'قريبة من الأفضل.', 'ما ضرّتك.'],
  hisBest: ['هذي أفضل نقلة عندي هنا.', 'لعبت الأفضل عندي.', 'ما كان عندي أقوى منها.'],
  hisGood: ['نقلة سليمة مني.', 'نقلة عادية مني.', 'قريبة من الأفضل عندي.'],
};

/** المحرك أكد أن نقلته لا تهدد شيئًا. */
export const QUIET = [
  'نقلة هادية، ما هددت فيها أي قطعة عندك.',
  'نقلة هادية بلا تهديد.',
  'هنا ما كنت أهدد شي.',
];

/** ما يهدده أقوى رد عنده: قطعة لك، أو كش مات. mover القطعة التي تلعبه. */
export interface ReplyThreat {
  mover: ScenePiece;
  target: ScenePiece | 'mate';
}

/** «البيدق إلى f6، ياخذ حصانك»: أقوى رد عنده وماذا يفعل. */
export function strongestText({ san, check, capture }: StrongestReply, threat: ReplyThreat | null): string {
  const notes = [
    check && { mate: 'كش مات', check: 'كش' }[check],
    capture && `${by(capture.taker, 'ياخذ', 'تاخذ')} ${yourName(capture.lost)}`,
    !capture &&
      threat &&
      `${by(threat.mover, 'ويهدد', 'وتهدد')} ${threat.target === 'mate' ? 'بكش مات' : yours(threat.target)}`,
  ].filter(Boolean);
  return [describeMove(san), ...notes].join('، ');
}

/** لا سبب مثبت للخطأ: أقوى رد معلومة، وليس سببًا. */
export function noReason(finding: StrongestReply, threat: ReplyThreat | null, variant: number): string {
  const reply = strongestText(finding, threat);
  return rotate(
    [
      `ما لقيت سبب واحد أكيد. أقوى رد عندي: ${reply}.`,
      `نقلة أضعف من غيرها. أقوى رد عندي كان ${reply}.`,
    ],
    variant,
  );
}

/** ما فاتك كان فرصة: تلميح بلا مربع، لأنك ستجرّب الآن. null: السبب خسارة، ويُقال كما هو. */
export function missedHint({ kind }: MistakeReason): string | null {
  switch (kind) {
    case 'missed-mate':
      return 'اللي فاتك كش مات. جرّب كل كش بعينك.';
    case 'missed-capture':
      return 'اللي فاتك قطعة لي بلا حماية.';
    case 'missed-fork':
      return 'اللي فاتك نقلة تهاجم قطعتين لي مع بعض.';
    case 'missed-attack':
      return 'اللي فاتك هجوم على قطعة لي أغلى من اللي تهاجمها.';
    case 'missed-gain':
      return 'اللي فاتك مكسب. احسب الكش والأكل نقلتين قدام.';
    case 'missed-pawn':
      return 'اللي فاتك بيدق لي. دوّر عليه.';
    default:
      return null;
  }
}

/** خطأ المدرب نفسه: القطع التي تركها له، والتي تاخذها لك. null: لا سبب مثبت. */
export function ownMistake(finding: MistakeReason): string | null {
  switch (finding.kind) {
    case 'hung-piece': {
      const { lost, taker } = finding;
      return `غلطت: ${mine(lost)} بلا حماية، ${by(taker, 'ويقدر ياخذ', 'وتقدر تاخذ')}${it(lost)} ${yours(taker)}.`;
    }
    case 'losing-trade': {
      const { lost, taker } = finding;
      return `غلطت: ${yours(taker)} ${by(taker, 'ياخذ', 'تاخذ')} ${mine(lost)}، والتبادل لك.`;
    }
    case 'ignored-threat': {
      const { lost, attacker } = finding;
      return `ما انتبهت: ${mine(lost)} ${was(lost)} ${by(lost, 'مهدد', 'مهددة')} من ${yours(attacker)}.`;
    }
    case 'ignored-mate':
      return 'ما انتبهت: كنت تهدد بكش مات في نقلة، وما وقفته.';
    case 'allowed-mate':
      return `غلطت: سمحت لك بكش مات في ${movesText(finding.mate)}.`;
    case 'allowed-fork': {
      const [first, second] = finding.targets;
      return `غلطت: سمحت لك بشوكة: ${describeMove(finding.san)}، على ${mine(first)} و${mine(second)}.`;
    }
    case 'discovered':
      return `غلطت: ${describeMove(finding.san)}، وينفتح خط ${yours(finding.attacker)} على ${mine(finding.target)}.`;
    case 'pinned':
      return `غلطت: ${mine(finding.piece)} ${by(finding.piece, 'مربوط', 'مربوطة')} ب${mineName(finding.back)}، وتكسب${it(finding.piece)}: ${describeMove(finding.san)}.`;
    case 'overloaded':
      return `غلطت: ${mine(finding.guard)} ما ${by(finding.guard, 'يقدر يحمي', 'تقدر تحمي')} ${mine(finding.first)} و${mine(finding.second)} مع بعض.`;
    case 'check-wins':
      return `غلطت: ${describeMove(finding.san)} كش، وبعدها تاخذ ${mine(finding.lost)}.`;
    case 'trapped':
      return `غلطت: ${describeMove(finding.san)}، و${mine(finding.lost)} ما ${by(finding.lost, 'له', 'لها')} مهرب.`;
    case 'missed-mate':
      return `فاتني كش مات في ${movesText(finding.mate)}.`;
    case 'missed-capture':
      return `فاتني ${yours(finding.target)}، ${was(finding.target)} بلا حماية.`;
    case 'lost-pawn':
      return alsoWorse(
        `غلطت: خسرت ${finding.trade ? 'بيدق في التبادل' : pawnsText(finding.pawns, mine)}`,
        finding.partial,
        'موقفي',
      );
    case 'missed-pawn':
      return alsoWorse(
        `فاتني ${finding.trade ? 'بيدق في التبادل' : yours(finding.pawn)}`,
        finding.partial,
        'موقفي',
      );
    case 'stalemated':
      return 'ما بقى لك ولا نقلة بلا كش، فضاع علي الفوز.';
    default:
      return null;
  }
}

/** فروق أسلوب المدربين. المعلومة واحدة، وكلام نورة الكامل في الخطوة 8. */
export interface Voice {
  ask: string[];
  unsure: string[];
  solved: string[];
  close: string[];
  /** قبل «والأقوى…»: صح، وفيه أحسن منها */
  fine: string;
  tryIt: string[];
}

export const VOICES: Record<CoachId, Voice> = {
  'abu-saleh': {
    ask: ['وش كان في بالك؟', 'نوقف هنا شوي. وش كان في بالك؟', 'قبل ما أقول لك، وش كان في بالك؟'],
    unsure: ['عادي، نشوفها سوا.', 'ما عليه. خذها معي خطوة خطوة.'],
    solved: ['صح عليك، هذي هي.', 'هذي الأفضل. زين عليك.'],
    close: ['نقلة قوية، وقريبة من الأفضل.', 'هذي زينة بعد.'],
    fine: 'هذي زينة.',
    tryIt: ['ورّني وش تلعب بدالها.', 'رجعنا للموقف. ورّني وش تلعب بدالها.'],
  },
  noura: {
    ask: ['وش كان في بالك؟', 'هنا فيه قصة! وش كان في بالك؟', 'بسرعة، وش كان في بالك؟'],
    unsure: ['ولا يهمك، نكتشفها سوا!', 'الصراحة زينة. يلا نشوفها.'],
    solved: ['قوية! هذي هي.', 'يا سلام، هذي الأفضل.'],
    close: ['حلوة! قريبة من الأفضل.', 'قوية، وفيه أقوى منها بشعرة.'],
    fine: 'حلوة!',
    tryIt: ['يلا، ورّني وش تلعب بدالها!', 'الرقعة لك. ورّني وش تلعب بدالها.'],
  },
};
