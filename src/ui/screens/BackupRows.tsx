import { useRef, useState, type ChangeEvent } from 'react';
import { gameCountText } from '../../coach/countText';
import { BackupError, backupName, readBackup, writeBackup } from '../../data/backup';
import { SmallButton } from '../components/Button';
import { useLocalData } from '../data';
import { saveFile } from '../shareFile';
import { Row } from './SettingRow';

const PROBLEMS = {
  damaged: 'الملف تالف أو مو من هذا التطبيق. ما تغيّر شي عندك.',
  newer: 'الملف من نسخة أحدث. حدّث التطبيق ثم جرّب.',
} as const;

/** «تنزيل» و«اختيار»: ملف واحد فيه المباريات والاختيارات. */
export function BackupRows() {
  const data = useLocalData();
  const picker = useRef<HTMLInputElement>(null);
  const [saved, setSaved] = useState('ملف تحفظه عندك وترجّعه متى تبي');
  const [restored, setRestored] = useState({ text: 'اختر ملف محفوظ', failed: false });

  const download = async () => {
    const { games, placements, drills, practice, choices } = data.snapshot;
    const now = new Date();
    const text = writeBackup(
      {
        games: [...games],
        placements: [...placements],
        drills: [...drills.values()],
        practice: [...practice.values()],
        choices,
      },
      now,
    );
    if ((await saveFile(backupName(now), text)) === 'saved') {
      setSaved(`طلعت نسخة فيها ${gameCountText(games.length)}`);
    }
  };

  const restore = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const { added, kept } = data.restore(readBackup(await file.text()));
      const already = kept > 0 ? `، و${gameCountText(kept)} موجودة من قبل` : '';
      setRestored({ text: `رجعت ${gameCountText(added)}${already}`, failed: false });
    } catch (error) {
      const problem = error instanceof BackupError ? error.problem : 'damaged';
      setRestored({ text: PROBLEMS[problem], failed: true });
    }
    // عشان اختيار نفس الملف مرة ثانية يشتغل
    input.value = '';
  };

  return (
    <>
      <Row title="نسخة من تقدمك" note={saved} live>
        <SmallButton className="setting-button" onClick={download}>
          تنزيل
        </SmallButton>
      </Row>
      <Row title="ارجع لنسخة" note={restored.text} failed={restored.failed} live>
        <input
          ref={picker}
          type="file"
          accept=".json,application/json"
          aria-label="ملف النسخة"
          hidden
          onChange={restore}
        />
        <SmallButton className="setting-button" onClick={() => picker.current?.click()}>
          اختيار
        </SmallButton>
      </Row>
    </>
  );
}
