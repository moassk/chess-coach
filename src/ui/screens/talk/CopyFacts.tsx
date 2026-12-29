import { useEffect, useRef, useState } from 'react';
import { CARD_LIMIT, factCard } from '../../../coach/talk/factCard';
import type { TalkGame } from '../../../coach/talk/game';
import { trialMoves, type Trial } from '../../../coach/talk/trial';
import { Game } from '../../../engine/game';
import type { PositionLines, SearchLimit } from '../../../engine/stockfish/lines';
import { SmallButton } from '../../components/Button';
import { copyLater } from '../../copyText';
import type { TrialState } from './useTrial';

type Probe = (fen: string, limit?: SearchLimit) => Promise<PositionLines | null>;

interface CopyFactsProps {
  game: TalkGame;
  /** رقم النقلة المعروضة من صفر */
  ply: number;
  tested: TrialState | null;
  probe: Probe;
  /** قبل جواب «وش كان في بالك؟»: البطاقة تكشف الجواب */
  isLocked: boolean;
}

/** يجمع ما ينقص من تحليل، ثم يكتب البطاقة. لا يُحفظ شيء، ولا يُرسل. */
async function makeCard({ game, ply, tested, probe }: Omit<CopyFactsProps, 'isLocked'>): Promise<string> {
  const trial: Trial | null = tested?.trial ?? null;
  const moves = trial ? trialMoves(trial) : game.review.moves.slice(0, ply + 1).map(({ uci }) => uci);
  const found = new Map<number, PositionLines>();
  const linesAt = (at: number) => found.get(at) ?? (tested ? tested.linesAt(at) : game.lines[at]);
  const positionAt = (at: number) => new Game(moves.slice(0, at)).position;
  // كل نقلة جرّبتها تحتاج ما قبلها وما بعدها
  for (let at = trial ? trial.base.length : moves.length; at <= moves.length; at += 1) {
    const { fen, outcome } = positionAt(at);
    if (outcome || linesAt(at)?.length) continue;
    const lines = await probe(fen);
    if (lines?.length) found.set(at, lines);
  }
  const tried = trial ? trial.tried.length : null;
  const { fen, outcome } = positionAt(tried === 0 ? moves.length : moves.length - 1);
  const wide = outcome ? null : await probe(fen, CARD_LIMIT);
  return factCard({ game, moves, tried, linesAt, wide });
}

const TEXT = { idle: 'نسخ بطاقة الحقائق', busy: 'أجهّزها…', copied: 'انتسخت', failed: 'ما انتسخت' };

/** «نسخ بطاقة الحقائق»، أعلى المراجعة على الكمبيوتر الواسع. */
export function CopyFacts({ isLocked, ...facts }: CopyFactsProps) {
  const [status, setStatus] = useState<keyof typeof TEXT>('idle');
  const latest = useRef(0);
  const { trial } = facts.tested ?? {};
  // موقف غيره: «انتسخت» كانت عن الذي قبله
  useEffect(() => {
    setStatus('idle');
    return () => void (latest.current += 1);
  }, [trial, facts.ply]);

  const copy = async () => {
    const id = (latest.current += 1);
    setStatus('busy');
    const copied = await copyLater(makeCard(facts));
    if (latest.current !== id) return;
    setStatus(copied ? 'copied' : 'failed');
    window.setTimeout(() => latest.current === id && setStatus('idle'), 2000);
  };
  return (
    <SmallButton className="copy-facts" disabled={isLocked || status === 'busy'} onClick={() => void copy()}>
      {TEXT[status]}
    </SmallButton>
  );
}
