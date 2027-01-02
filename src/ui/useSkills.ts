import { useEffect, useState } from 'react';
import { answerOf, SKILLS, type Skill } from '../coach/placement/item';
import { skillLevel, type GameSkills, type SkillEvidence, type SkillLevel } from '../coach/skills';
import { loadPlacementBank } from '../data/placementBank';
import { isCounted, isVoided, type GameRecord } from '../data/records';
import { LEVELS } from '../engine/maia/levels';
import { useAnalyses } from './analyses';
import { useSavedData } from './data';

/** آخر كم مباراة، وآخر كم سؤال تهديد في التدريب. القديم لا يحكم على اليوم. */
const RECENT_GAMES = 20;
const RECENT_QUESTIONS = 20;

/** المدرب يرجّع نقلاتك في التدريب، فأخطاؤه ليست أخطاءك. */
const counts = (game: GameRecord) => game.mode !== 'training' && isCounted(game);

/** مهاراتك الثلاث من آخر اختبار ومبارياتك المحللة وأجوبتك في التدريب. */
export function useSkills(): Readonly<Record<Skill, SkillLevel>> {
  const analyses = useAnalyses();
  const { games, placements, rating } = useSavedData();
  const recent = games.filter(counts).slice(-RECENT_GAMES);
  const lastTest = placements.findLast(({ result }) => result !== null);
  const [found, setFound] = useState<readonly GameSkills[]>([]);
  const [positions, setPositions] = useState<SkillEvidence['positions']>([]);

  const ids = recent.map(({ id }) => id).join();
  useEffect(() => {
    let isCurrent = true;
    void (async () => {
      const all: GameSkills[] = [];
      for (const game of recent) {
        const skills = await analyses.skills(game);
        if (!isCurrent) return;
        if (skills) all.push(skills);
      }
      setFound(all);
    })();
    return () => {
      isCurrent = false;
    };
  }, [analyses, ids]);

  useEffect(() => {
    if (!lastTest) return;
    let isCurrent = true;
    const distance = (i: number) => Math.abs((LEVELS[i] ?? 0) - rating.points);
    const nearest = LEVELS.reduce((best, _, i) => (distance(i) < distance(best) ? i : best), 0);
    void loadPlacementBank().then((bank) => {
      if (!isCurrent) return;
      setPositions(
        lastTest.items.flatMap((id, i) => {
          const item = bank.find((one) => one.id === id);
          if (!item) return [];
          const right = lastTest.answers[i] === answerOf(item);
          return [{ skill: item.skill, right, solves: item.solves[nearest] ?? 0.5 }];
        }),
      );
    });
    return () => {
      isCurrent = false;
    };
  }, [lastTest, rating.points]);

  const questions = games
    .filter((game) => !game.abandoned && !isVoided(game))
    .flatMap(({ training }) => training?.questions ?? [])
    .slice(-RECENT_QUESTIONS)
    .map(({ right, wrongTaps }) => right && wrongTaps === 0);
  const evidence = { strength: rating.points, games: found, questions, positions };
  return Object.fromEntries(
    SKILLS.map((skill) => [skill, skillLevel(skill, evidence)]),
  ) as Record<Skill, SkillLevel>;
}
