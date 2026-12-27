export interface MovePair {
  n: number;
  white: string;
  black: string | null;
}

/** ['e4', 'e5', 'Nf3'] تصير أزواجًا مرقّمة. */
export function pairMoves(sans: readonly string[]): MovePair[] {
  const pairs: MovePair[] = [];
  for (let i = 0; i < sans.length; i += 2) {
    pairs.push({ n: i / 2 + 1, white: sans[i] as string, black: sans[i + 1] ?? null });
  }
  return pairs;
}
