import type { ReactNode } from 'react';
import { REPOSITORY_URL } from '../../data/project';
import { Button, SmallButton } from '../components/Button';
import { ChevronDownIcon } from '../components/icons';
import { CloseButton, TopBar } from '../components/TopBar';
import { useLocalData, useSavedData } from '../data';
import { useMatchStore } from '../play/MatchProvider';
import { SURE_TEXT, useTwoStep } from '../play/useTwoStep';
import { goBack, navigate } from '../router';
import { useAppState } from '../state';
import './settings.css';

const COACH_STOPS = [
  { value: 4, text: '4 مرات' },
  { value: 3, text: '3 مرات' },
  { value: 2, text: 'مرتين' },
  { value: 1, text: 'مرة' },
];

function Row({ title, note, children }: { title: string; note: string; children?: ReactNode }) {
  return (
    <div className="setting">
      <div>
        <div className="setting-title">{title}</div>
        <div className="setting-note">{note}</div>
      </div>
      {children}
    </div>
  );
}

interface SwitchRowProps {
  title: string;
  note: string;
  on: boolean;
  onChange: (on: boolean) => void;
}

function SwitchRow({ title, note, on, onChange }: SwitchRowProps) {
  return (
    <Row title={title} note={note}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={title}
        className="switch"
        onClick={() => onChange(!on)}
      >
        <span className="switch-track">
          <span className="switch-knob" />
        </span>
      </button>
    </Row>
  );
}

export function SettingsScreen() {
  const { settings, changeSettings } = useAppState();
  const data = useLocalData();
  const { saveFailed } = useSavedData();
  const { store } = useMatchStore();
  const erase = useTwoStep(() => {
    store.leave();
    data.clear();
    navigate('/welcome');
  });
  return (
    <main className="page">
      <TopBar title="الإعدادات" start={<CloseButton label="رجوع" onClick={goBack} />} />
      <div className="settings">
        <Row
          title="الحفظ"
          note={saveFailed ? 'ما يعمل الآن. لا تغلق التطبيق أثناء المباراة.' : 'على هذا الجهاز فقط'}
        />
        <Row title="توقفات المدرب" note="أكثر عدد في مباراة التدريب">
          <span className="select">
            <select
              aria-label="توقفات المدرب"
              value={settings.coachStops}
              onChange={(event) => changeSettings({ coachStops: Number(event.target.value) })}
            >
              {COACH_STOPS.map(({ value, text }) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
            <ChevronDownIcon />
          </span>
        </Row>
        <SwitchRow
          title="أكّد النقلة قبل اللعب"
          note="يحميك من الضغطة الغلط"
          on={settings.confirmMove}
          onChange={(confirmMove) => changeSettings({ confirmMove })}
        />
        <SwitchRow
          title="الأرقام والحروف"
          note="حول الرقعة"
          on={settings.coordinates}
          onChange={(coordinates) => changeSettings({ coordinates })}
        />
        <Row title="نسخة من تقدمك" note="ملف تحفظه عندك وترجّعه متى تبي">
          <SmallButton className="setting-button" disabled>
            تنزيل
          </SmallButton>
        </Row>
        <Row title="ارجع لنسخة" note="اختر ملف محفوظ">
          <SmallButton className="setting-button" disabled>
            اختيار
          </SmallButton>
        </Row>
      </div>
      <div className="page-end settings-end">
        <a className="source-link" href={REPOSITORY_URL} target="_blank" rel="noreferrer">
          الكود والرخص
        </a>
        <Button look="danger" onClick={erase.press}>
          {erase.armed ? SURE_TEXT : 'امسح التقدم وابدأ من جديد'}
        </Button>
      </div>
    </main>
  );
}
