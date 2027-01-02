import type { ScenePiece } from '../engine/scene';
import type { Mate } from './threats';

/**
 * المعلومة التي أثبتها القالب، بلا صياغة: النوع والقطع والمربعات.
 * كل متكلم يصوغها بكلامه: التحليل في reportWords.ts، وأبو صالح في abuSaleh.ts.
 * كل قطعة هنا بمكانها على الرقعة التي يشوفها اللاعب، وfocus هي المربعات التي تتلوّن.
 */
export type Finding = MistakeReason | StrongestReply;

/** أسباب الخطأ التي نقدر نثبتها. */
export type MistakeReason = { focus: string[] } & (
  /** صاحب الدور بلا نقلة وليس في كش، وأنت كنت متقدمًا */
  | { kind: 'stalemated' }
  | { kind: 'allowed-mate'; mate: number; san: string }
  | { kind: 'missed-mate'; mate: number; san: string }
  | { kind: 'hung-piece'; lost: ScenePiece; taker: ScenePiece }
  | { kind: 'losing-trade'; lost: ScenePiece; taker: ScenePiece }
  /** كان يهدد بكش مات في نقلة قبل نقلتك، والنقلة نفسها ما زالت عنده */
  | { kind: 'ignored-mate'; threat: Mate }
  /** lost كانت مهددة قبل نقلتك، وبقيت مكانها مهددة */
  | { kind: 'ignored-threat'; lost: ScenePiece; attacker: ScenePiece }
  /** ضربة يسمح بها ردك: san رد الخصم، والقطع في مكانها بعد نقلتك. piece في مكانها بعد رده */
  | { kind: 'allowed-fork'; san: string; piece: ScenePiece; targets: [ScenePiece, ScenePiece] }
  /** القطعة التي لعبها فتحت خط attacker على target. lost ما يأخذه، وهو target إذا لم يكن الملك */
  | { kind: 'discovered'; san: string; attacker: ScenePiece; target: ScenePiece; lost: ScenePiece }
  /** piece ما تقدر تترك مكانها: خلفها back على خط pinner. attacker من يأخذها */
  | { kind: 'pinned'; san: string; piece: ScenePiece; back: ScenePiece; pinner: ScenePiece; attacker: ScenePiece }
  /** guard تحمي first وsecond، وما تقدر على الاثنين */
  | { kind: 'overloaded'; guard: ScenePiece; first: ScenePiece; second: ScenePiece }
  /** لازم ترد على الكش، وبعدها يأخذ lost */
  | { kind: 'check-wins'; san: string; lost: ScenePiece }
  /** attacker في مكانها بعد رده san، وlost تروح مهما رددت */
  | { kind: 'trapped'; san: string; attacker: ScenePiece; lost: ScenePiece }
  | { kind: 'missed-capture'; target: ScenePiece; taker: ScenePiece }
  /** piece في مكانها بعد النقلة التي فاتت */
  | { kind: 'missed-fork'; piece: ScenePiece; targets: [ScenePiece, ScenePiece] }
  /** wins: تنوكل. وإلا تضطر تهرب */
  | { kind: 'missed-attack'; piece: ScenePiece; target: ScenePiece; wins: boolean }
  | ({ kind: 'missed-gain' } & MissedGain)
  /**
   * بيادق خسرتها في خط المحرك بعد أن يهدأ، ولا شيء غيرها. الأول راح أولًا.
   * trade: البيدق أكل ثم أُكل على مربع ثانٍ، فلا نسمي مربعه.
   * partial: التقييم نزل أكثر من بيدقين ونصف، فالبيدق جزء من السبب لا كله
   */
  | { kind: 'lost-pawn'; pawns: ScenePiece[]; trade: boolean; partial: boolean }
  /** free: أفضل نقلة تاخذه، وما فيه رد */
  | { kind: 'missed-pawn'; pawn: ScenePiece; free: boolean; trade: boolean; partial: boolean }
);

/** free: بلا خسارة مقابلها. وإلا المكسب أكبر من الخسارة. */
export type MissedGain =
  | { how: 'promotion'; pawn: ScenePiece }
  /** بعد النقلة تؤكل القطعة مهما رد */
  | { how: 'always'; san: string; target: ScenePiece; free: boolean }
  /** النقلة نفسها أكل */
  | { how: 'capture'; target: ScenePiece; taker: ScenePiece; free: boolean }
  /** المكسب ثابت، والقطعة تختلف حسب رده. هذه مع أفضل رد */
  | { how: 'best-reply'; san: string; target: ScenePiece };

/** معلومة وليست سببًا: أقوى رد للخصم، لما لا يثبت سبب. */
export interface StrongestReply {
  kind: 'reply';
  san: string;
  check: 'mate' | 'check' | null;
  /** ما يأكله الرد، وهل تقدر ترد بدون أن تخسر أكثر */
  capture: { taker: ScenePiece; lost: ScenePiece; canRetake: boolean } | null;
  /** ما تغيّر بنقلتك والقطع نفسها. ليست سببًا */
  note: Note | null;
  focus: string[];
}

/** شيء غيّرته نقلتك على الرقعة، والأفضل لا يغيّره. ملاحظة، ولا نقول إنها السبب. */
export type Note =
  | { kind: 'no-castling' }
  /** walked: الملك هو الذي مشى إلى العمود */
  | { kind: 'open-file'; king: string; walked: boolean }
  /** من أين تحرّك البيدق */
  | { kind: 'shield'; from: string }
  /** waiting: كم حصان وفيل لك في مكانه الأول */
  | { kind: 'same-piece'; piece: ScenePiece; waiting: number }
  /** نقلة عنده تهاجم وزيرك بقطعة أرخص */
  | { kind: 'early-queen'; queen: ScenePiece; san: string }
  | { kind: 'lonely-pawn'; pawn: ScenePiece };

export type ReasonKind = MistakeReason['kind'];

/** يهدد قطعة لك تهديدًا جديدًا. moved: القطعة التي لعبها، وقد يكون المهاجم غيرها. */
export interface Threat {
  kind: 'threat';
  moved: ScenePiece;
  attacker: ScenePiece;
  target: ScenePiece;
  /** كل ما يهدده الآن، ومنه target. أي واحدة منها جواب صحيح */
  targets: ScenePiece[];
  cost: ThreatCost;
  focus: string[];
}

/** يهدد بكش مات في نقلة لو مرّرت دورك. كل نقلة منها جواب صحيح. */
export interface MateThreat {
  kind: 'mate-threat';
  /** في نقلتين: threats هي النقلات التي تبدأه. mates.ts وحده يرجعها */
  deep?: true;
  threats: Mate[];
  focus: string[];
}

/** نقلة الخصم الأخيرة، والدور لك. taker وattacker وpiece في مكانها الآن. */
export type HisMove = { focus: string[] } & (
  | MateThreat
  | Threat
  /** back: رد على أكلك في المربع نفسه. threat: يهدد قطعة ثانية بعد الأكل، وما تقدر ترد عليه */
  | {
      kind: 'took';
      lost: ScenePiece;
      taker: ScenePiece;
      canRetake: boolean;
      back: boolean;
      check: boolean;
      threat: Threat | null;
    }
  | { kind: 'checked'; by: ScenePiece }
  | { kind: 'escaped'; piece: ScenePiece; from: string }
  | { kind: 'he-castled' }
  | { kind: 'he-developed'; piece: ScenePiece }
  /** المحرك يؤكد أنها لا تهدد شيئًا */
  | { kind: 'quiet' }
  /** لا سبب مثبت */
  | { kind: 'unclear' }
);

/** ما يحصل على مربع القطعة المهددة إذا تركتها. المحرك يؤكد أنها خسارة. */
export type ThreatCost =
  | { lose: ScenePiece; take: ScenePiece | null }
  /** تقدر ترد، والحساب عليك */
  | 'more';

/** نقلتك الجيدة، أو خطأ بلا سبب مثبت. */
export type YourMove = { focus: string[] } & (
  /** كانت تُؤكل بخسارة على from. defended: بقيت مكانها وصارت محمية */
  | { kind: 'saved'; piece: ScenePiece; from: string; defended: boolean }
  /** undefended: لم يحمها أحد. وإلا حاميها ما يقدر يرد */
  | { kind: 'took-free'; taken: ScenePiece; undefended: boolean }
  | { kind: 'castled' }
  | { kind: 'developed'; piece: ScenePiece }
  | { kind: 'better-exists' }
  /** فاتتك فرصة وما زالت موجودة */
  | { kind: 'still-there' }
  /** بيدق خسرته في خط المحرك، وما أخذه الخصم بعد */
  | { kind: 'loose-pawn'; pawn: ScenePiece }
);

/** عندك كش مات في نقلة. */
export interface MateAlert {
  kind: 'mate-in-one';
  focus: string[];
}

/** كل ما قد يعلّق به المدرب أثناء اللعب. */
export type CoachFinding = MistakeReason | HisMove | YourMove | MateAlert;
