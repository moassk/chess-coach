import { useEffect, useState } from 'react';
import { COACHES } from '../../coach/coaches';
import { outcomeText } from '../../coach/outcome';
import type { GameRecord } from '../../data/records';
import { useAnalyses } from '../analyses';
import { CloseButton, TopBar } from '../components/TopBar';
import { useSavedData } from '../data';
import { gamePath } from '../finished';
import { dateText, percent } from '../format';
import { navigate } from '../router';
import './games.css';

/** دقتك في كل مباراة محللة، واحدة بعد واحدة. الغائب لم يُحلَّل بعد. */
function useAccuracies(games: readonly GameRecord[]): ReadonlyMap<string, number | null> {
  const analyses = useAnalyses();
  const [found, setFound] = useState<ReadonlyMap<string, number | null>>(new Map());
  const ids = games.map(({ id }) => id).join();
  useEffect(() => {
    let isCurrent = true;
    void (async () => {
      for (const game of games) {
        const accuracy = await analyses.accuracy(game);
        if (!isCurrent) return;
        if (accuracy !== undefined) setFound((known) => new Map(known).set(game.id, accuracy));
      }
    })();
    return () => {
      isCurrent = false;
    };
  }, [analyses, ids]);
  return found;
}

/** «مبارياتي»: كل المباريات المنتهية، الأحدث أولًا. الضغط يفتح نتيجتها، ومنها مناقشتها. */
export function GamesScreen() {
  const { games } = useSavedData();
  const finished = games.filter(({ outcome }) => outcome !== null).reverse();
  const accuracies = useAccuracies(finished);
  return (
    <main className="page games">
      <TopBar
        title="مبارياتي"
        start={<CloseButton label="خروج" onClick={() => navigate('/')} />}
      />
      {finished.length === 0 && <p className="games-empty">ما عندك مباراة منتهية للحين.</p>}
      <ul className="games-list">
        {finished.map(({ id, coachId, strength, startedAt, outcome, playerColor }) => {
          const accuracy = accuracies.get(id);
          return (
            <li key={id}>
              <button
                type="button"
                className="games-row"
                onClick={() => navigate(gamePath('/result', id))}
              >
                <span className="games-title">{outcome && outcomeText(outcome, playerColor)}</span>
                <span className="games-note">
                  {COACHES[coachId].name} {strength}، {dateText(startedAt)}
                </span>
                {accuracy !== undefined && (
                  <span className="games-accuracy">
                    <span dir="ltr">{percent(accuracy)}</span>
                    <span className="games-note">الدقة</span>
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
