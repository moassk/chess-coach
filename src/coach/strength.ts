export const STRENGTH = { min: 600, max: 1600, step: 100 } as const;

/** «تلقائي»: أقرب 100 لنقاط اللاعب، بين 600 و1600. */
export function autoStrength(points: number): number {
  const nearest = Math.round(points / STRENGTH.step) * STRENGTH.step;
  return Math.min(STRENGTH.max, Math.max(STRENGTH.min, nearest));
}

export function strengthText(value: number, auto: boolean): string {
  return `${value} ${auto ? 'تلقائي' : 'يدوي'}`;
}
