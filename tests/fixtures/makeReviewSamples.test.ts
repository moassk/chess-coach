import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { isMistake } from '../../src/coach/gameReview';
import { MOVE_LABELS } from '../../src/coach/moves';
import { closingTalk, openingTalk } from '../../src/coach/talk/gameTalk';
import type { Say, TalkGame } from '../../src/coach/talk/game';
import { bestTalk, playedTalk, talkAbout } from '../../src/coach/talk/moveTalk';
import { askAbout, INTENT_TEXT, INTENTS, reply } from '../../src/coach/talk/question';
import { showSteps, type TalkSide } from '../../src/coach/talk/showMe';
import type { GameRecord } from '../../src/data/records';
import { talkGameOf } from '../coach/talkGame';
import { loadStockfish } from '../engine/stockfish';
import { linesOf, USER_A, USER_B, USER_C } from '../games';

const join = (sayings: readonly Say[]) => sayings.map(({ text }) => text).join(' ← ');

function moments(game: TalkGame): string[] {
  const { review, player } = game;
  return review.moments.flatMap((moment, i) => {
    const ply = review.moves.findIndex(({ n, side }) => n === moment.n && side === player);
    const head = `### نقلة ${moment.n}: \`${moment.san}\`، ${MOVE_LABELS[moment.label]}`;
    const show = (side: TalkSide) => {
      const steps = showSteps(game, ply, side);
      return steps.length === 0 ? [] : [`  - «ورّني وش يصير»: ${join(steps.map(({ text }) => ({ text, focus: [] })))}`];
    };
    const best = bestTalk(game, ply, i + 1);
    const talk = [
      `- **«لعبت»:** ${join(playedTalk(game, ply, i + 1))}`,
      ...show('played'),
      ...(best.length === 0 ? [] : [`- **«الأفضل»:** ${join(best)}`, ...show('best')]),
    ];
    if (!isMistake(moment)) return [head, '', ...talk, ''];
    const answers = INTENTS.filter((intent) => intent !== 'skip').map(
      (intent) => `- **«${INTENT_TEXT[intent]}»:** ${join(reply(game, ply, intent, i + 1))}`,
    );
    return [head, '', `- **يسأل:** ${askAbout(game, i + 1).text}`, ...answers, ...talk, ''];
  });
}

function sample(title: string, record: GameRecord, game: TalkGame): string {
  if (!record.outcome) throw new Error('المباراة لم تنتهِ');
  const missed = game.review.moments
    .filter(isMistake)
    .slice(0, 2)
    .map(({ n }) => ({ n, intent: 'missed-threat' as const }));
  const moves = game.review.moves.map((move, ply) => {
    const number = move.side === 'w' ? `${move.n}.` : `${move.n}...`;
    const who = move.side === record.playerColor ? 'أنت' : 'هو';
    return `| \`${number}${move.san}\` | ${who} | ${MOVE_LABELS[move.label]} | ${join(talkAbout(game, ply))} |`;
  });
  return [
    `## ${title}`,
    '',
    `**الافتتاحية:** ${join(openingTalk(game, record.outcome))}`,
    '',
    `**الختام:** ${join(closingTalk(game, []))}`,
    '',
    `**الختام إذا جاوبت «ما شفت تهديده» مرتين:** ${join(closingTalk(game, missed))}`,
    '',
    '### «أهم اللحظات»: السؤال، والرد على كل جواب',
    '',
    ...moments(game).map((line) => line.replace(/^### /, '#### ')),
    '### «كل النقلات»',
    '',
    '| النقلة | من | التصنيف | ما يقوله أبو صالح |',
    '| --- | --- | --- | --- |',
    ...moves,
    '',
  ].join('\n');
}

/** يكتب docs/review-samples.md: npx vitest run -c vitest.fixtures.config.ts */
it('يكتب نص المناقشة لمباريات المستخدم الثلاث', { timeout: 120_000 }, async () => {
  const engine = await loadStockfish();
  const parts: string[] = [];
  for (const [title, record] of [
    ['أ) أسود، خسارة بالاستسلام', USER_A],
    ['ب) أبيض، خسارة بالاستسلام', USER_B],
    ['ج) أبيض، تعادل بالجمود', USER_C],
  ] as const) {
    parts.push(sample(title, record, await talkGameOf(engine, record, linesOf(record))));
  }
  const head = [
    '# نص المناقشة لمبارياتك الثلاث',
    '',
    'مكتوب آليًا من الكود نفسه بالمحرك الحقيقي: `npx vitest run -c vitest.fixtures.config.ts`. لا يُعدَّل باليد.',
    '«←» بين كل جملة والتي بعدها. المدرب أبو صالح هو خصمك، فيقول «بيدقي» و«حصانك». وقوته في الثلاث مفترضة 700.',
    '',
  ];
  writeFileSync('docs/review-samples.md', `${[...head, ...parts].join('\n').trimEnd()}\n`);
});
