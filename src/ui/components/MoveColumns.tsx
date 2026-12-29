export interface MoveNames {
  /** من يبدأ: العمود الأيمن */
  white: string;
  black: string;
}

/** رأس جدول النقلات: من اليمين رقم النقلة، ثم من يبدأ، ثم الثاني. */
export function MoveColumns({ white, black }: MoveNames) {
  return (
    <thead>
      <tr>
        <th className="moves-head-number" aria-label="رقم النقلة" />
        {[white, black].map((name) => (
          <th key={name} scope="col" className={name === 'أنت' ? 'is-you' : undefined}>
            {name}
          </th>
        ))}
      </tr>
    </thead>
  );
}
