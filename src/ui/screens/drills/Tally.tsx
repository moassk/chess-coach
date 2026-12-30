import { useMemo } from 'react';
import { KIND_NAMES, tallyMistakes, timesInGames, TOO_FEW, trendText, unprovenText } from '../../../coach/drills/tally';
import { gameCountText } from '../../../coach/countText';
import { SmallButton } from '../../components/Button';
import { useBacklog, useCloseSession, useDrillShelf } from '../../drills';
import { navigate } from '../../router';
import { BacklogRow } from './BacklogRow';
import './tally.css';

/** «أكثر أخطائك»: أعلى ثلاثة أسباب مثبتة من آخر 20 مباراة محللة، أعلى «مبارياتي». */
export function Tally() {
  const { games, drills, waiting, isReady } = useDrillShelf();
  const { progress } = useBacklog();
  const close = useCloseSession();
  const tally = useMemo(() => tallyMistakes(games), [games]);
  if (!isReady) {
    return (
      <section className="tally" aria-label="أكثر أخطائك">
        <h2>أكثر أخطائك</h2>
        <p className="tally-note">أحسبها من مبارياتك…</p>
      </section>
    );
  }
  const { rows } = tally;
  const unproven = unprovenText(tally.unproven);
  return (
    <section className="tally" aria-label="أكثر أخطائك">
      <h2>
        أكثر أخطائك
        {rows && <small> من آخر {gameCountText(tally.games)} محللة</small>}
      </h2>
      {!rows && <p className="tally-note">{TOO_FEW}</p>}
      {rows?.map((row) => {
        const has = drills.some(({ kind }) => kind === row.kind);
        return (
          <div key={row.kind} className="tally-row">
            <p>
              <strong>{KIND_NAMES[row.kind]}</strong>: {timesInGames(row)}
              {row.trend && <small>{trendText(row.trend)}</small>}
              {!has && <small>مواقفها ما تصلح تمرين: كانت ضايعة قبلها</small>}
            </p>
            <SmallButton
              disabled={!has}
              onClick={() => {
                // جلسة سابقة تُركت مفتوحة ليست من هذا السبب
                close();
                navigate(`/drills?kind=${row.kind}`);
              }}
            >
              تدرّب عليها
            </SmallButton>
          </div>
        );
      })}
      {rows && unproven && <p className="tally-note">{unproven}</p>}
      {rows?.length === 0 && !unproven && <p className="tally-note">ما لقيت لك ولا خطأ. لعب نظيف.</p>}
      {(waiting.length > 0 || progress) && (
        <div className="tally-row tally-waiting">
          <BacklogRow />
        </div>
      )}
    </section>
  );
}
