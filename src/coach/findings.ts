import type { ScenePiece } from '../engine/scene';

/**
 * المعلومة التي أثبتها القالب، بلا صياغة: النوع والقطع والمربعات.
 * كل متكلم يصوغها بكلامه: التحليل في reportWords.ts، وأبو صالح في abuSaleh.ts.
 * كل قطعة هنا بمكانها على الرقعة التي يشوفها اللاعب، وfocus هي المربعات التي تتلوّن.
 */
export type Finding = MistakeReason | StrongestReply;

/** أسباب الخطأ التي نقدر نثبتها. */
export type MistakeReason = { focus: string[] } & (
  | { kind: 'allowed-mate'; mate: number; san: string }
  | { kind: 'missed-mate'; mate: number; san: string }
  | { kind: 'hung-piece'; lost: ScenePiece; taker: ScenePiece }
  | { kind: 'losing-trade'; lost: ScenePiece; taker: ScenePiece }
  | { kind: 'missed-capture'; target: ScenePiece; taker: ScenePiece }
  /** piece في مكانها بعد النقلة التي فاتت */
  | { kind: 'missed-fork'; piece: ScenePiece; targets: [ScenePiece, ScenePiece] }
  /** wins: تنوكل. وإلا تضطر تهرب */
  | { kind: 'missed-attack'; piece: ScenePiece; target: ScenePiece; wins: boolean }
  | ({ kind: 'missed-gain' } & MissedGain)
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
  focus: string[];
}

export type ReasonKind = MistakeReason['kind'];
