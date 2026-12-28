import type { Chattiness } from '../../coach/comment';
import { REPOSITORY_URL } from '../../data/project';
import { Button } from '../components/Button';
import { Select, type Option } from '../components/Select';
import { CloseButton, TopBar } from '../components/TopBar';
import { useLocalData, useSavedData } from '../data';
import { useMatchStore } from '../play/MatchProvider';
import { SURE_TEXT, useTwoStep } from '../play/useTwoStep';
import { goBack, navigate } from '../router';
import { useAppState } from '../state';
import { BackupRows } from './BackupRows';
import { Row } from './SettingRow';
import './settings.css';

const COACH_STOPS: Option<number>[] = [
  { value: 4, text: '4 مرات' },
  { value: 3, text: '3 مرات' },
  { value: 2, text: 'مرتين' },
  { value: 1, text: 'مرة' },
];

const COACH_STYLES: Option<Chattiness>[] = [
  { value: 'chatty', text: 'يسولف' },
  { value: 'calm', text: 'هادي' },
];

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
          failed={saveFailed}
          note={saveFailed ? 'ما يعمل الآن. لا تغلق التطبيق أثناء المباراة.' : 'على هذا الجهاز فقط'}
        />
        <Row title="توقفات المدرب" note="أكثر عدد في مباراة التدريب">
          <Select
            label="توقفات المدرب"
            value={settings.coachStops}
            options={COACH_STOPS}
            onChange={(coachStops) => changeSettings({ coachStops })}
          />
        </Row>
        <Row title="كلام المدرب" note="«هادي» يعلّق على المهم فقط">
          <Select
            label="كلام المدرب"
            value={settings.coachStyle}
            options={COACH_STYLES}
            onChange={(coachStyle) => changeSettings({ coachStyle })}
          />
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
        <BackupRows />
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
