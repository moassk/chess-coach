import type { ReactNode } from 'react';
import { SKILL_NAMES } from '../../coach/placement/explain';
import { SKILLS, type Skill } from '../../coach/placement/item';
import { useSkills } from '../useSkills';
import type { SkillLevel } from '../../coach/skills';
import './skills.css';

const LEVEL_TEXT: Record<Exclude<SkillLevel, 'unknown'>, string> = {
  weak: 'ضعيف',
  fair: 'متوسط',
  good: 'زين',
};

/** المهارات الثلاث كما في الصورة 08. note: نص مكان المستوى إذا لا نعرفه بعد. */
export function Skills({ note }: { note?: (skill: Skill) => ReactNode }) {
  const levels = useSkills();
  return (
    <div className="skills">
      {SKILLS.map((skill) => {
        const level = levels[skill];
        return (
          <div key={skill} className={`skill ${level === 'unknown' ? 'skill--unknown' : ''}`}>
            <span>{SKILL_NAMES[skill]}</span>
            {level === 'unknown' ? (
              <span className="skill-level">{note?.(skill) ?? 'نشوفها في مبارياتك'}</span>
            ) : (
              <>
                <div className={`skill-bar skill-bar--${level}`}>
                  <div />
                </div>
                <span className="skill-level">{LEVEL_TEXT[level]}</span>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
