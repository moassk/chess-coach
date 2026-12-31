import type { ReactNode } from 'react';
import { SLOTS } from '../../../data/modes';
import { SaveWarning } from '../../components/SaveWarning';
import { CloseButton, TopBar } from '../../components/TopBar';
import { navigate, setQuery, useQuery } from '../../router';
import { GradedTab } from './GradedTab';
import { MistakesTab } from './MistakesTab';
import { WinsTab } from './WinsTab';
import './puzzles.css';

const TABS = [
  { id: 'graded', name: 'متدرجة', panel: <GradedTab /> },
  { id: 'mistakes', name: 'غلطاتي', panel: <MistakesTab /> },
  { id: 'wins', name: 'كمّل الفوز', panel: <WinsTab /> },
] as const satisfies readonly { id: string; name: string; panel: ReactNode }[];

/** خانة «ألغاز». التبويب في الرابط (?tab=)، فيبقى بعد التحديث والرجوع. */
export function PuzzlesScreen() {
  const asked = useQuery().get('tab');
  const tab = TABS.find(({ id }) => id === asked) ?? TABS[0];
  return (
    <main className="page puzzles">
      <TopBar title={SLOTS.puzzles.name} start={<CloseButton label="خروج" onClick={() => navigate('/')} />} />
      <div className="puzzles-tabs" role="tablist" aria-label={SLOTS.puzzles.name}>
        {TABS.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={id === tab.id}
            aria-controls="puzzles-panel"
            onClick={() => setQuery({ tab: id })}
          >
            {name}
          </button>
        ))}
      </div>
      <section id="puzzles-panel" className="puzzles-panel" role="tabpanel" aria-labelledby={`tab-${tab.id}`}>
        {tab.panel}
      </section>
      <SaveWarning />
    </main>
  );
}
