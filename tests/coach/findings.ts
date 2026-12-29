import type { CoachFinding, ThreatCost } from '../../src/coach/findings';
import type { Mate } from '../../src/coach/threats';
import type { PieceCode } from '../../src/engine/fen';
import type { ScenePiece } from '../../src/engine/scene';

const KINDS: PieceCode[] = ['q', 'r', 'b', 'n', 'p'];
const piece = (kind: PieceCode, square: string, color: 'w' | 'b'): ScenePiece => ({
  kind,
  square,
  color,
});

/** أطول صيغة: «القلعة إلى d4». */
export const MATE: Mate = { attacker: piece('r', 'd8', 'b'), to: 'd4', uci: 'd8d4', san: 'Rd4#' };

/** كل أنواع التعليق بكل القطع: لفحص الصياغة وطولها. ليست مواقف حقيقية. */
export function allFindings(): CoachFinding[] {
  const focus = ['e4'];
  const pairs = KINDS.flatMap((own) =>
    KINDS.map((other) => [piece(own, 'd4', 'w'), piece(other, 'e5', 'b')] as const),
  );
  const single = KINDS.map((kind) => [piece(kind, 'd4', 'w'), piece(kind, 'e5', 'b')] as const);
  return [
    { kind: 'stalemated', focus },
    { kind: 'ignored-mate', threat: MATE, focus },
    { kind: 'mate-threat', threats: [MATE], focus },
    ...[1, 2, 5].flatMap((mate): CoachFinding[] => [
      { kind: 'allowed-mate', mate, san: 'Nd4#', focus },
      { kind: 'missed-mate', mate, san: 'Rd8#', focus },
    ]),
    ...pairs.flatMap(([yours, his]): CoachFinding[] => [
      { kind: 'hung-piece', lost: yours, taker: his, focus },
      { kind: 'losing-trade', lost: yours, taker: his, focus },
      { kind: 'ignored-threat', lost: yours, attacker: his, focus },
      { kind: 'allowed-fork', san: 'Rd4+', piece: his, targets: [yours, piece('r', 'h8', 'w')], focus },
      // المهاجم المكشوف وزير أو قلعة أو فيل دائمًا
      ...('qrb'.includes(his.kind) ? [yours, piece('r', 'h8', 'w')] : []).map(
        (lost): CoachFinding => ({
          kind: 'discovered',
          san: 'Rd4+',
          attacker: his,
          target: yours,
          lost,
          focus,
        }),
      ),
      ...(['k', 'q'] as const).map(
        (back): CoachFinding => ({
          kind: 'pinned',
          san: 'Rd4',
          piece: yours,
          back: piece(back, 'g1', 'w'),
          pinner: his,
          attacker: his,
          focus,
        }),
      ),
      { kind: 'overloaded', guard: yours, first: piece('r', 'a8', 'w'), second: piece('r', 'h8', 'w'), focus },
      { kind: 'check-wins', san: 'Rd4+', lost: yours, focus },
      { kind: 'missed-capture', target: his, taker: yours, focus },
      { kind: 'missed-fork', piece: yours, targets: [his, piece('q', 'h8', 'b')], focus },
      { kind: 'missed-attack', piece: yours, target: his, wins: false, focus },
      { kind: 'missed-attack', piece: yours, target: his, wins: true, focus },
      ...[true, false].flatMap((partial): CoachFinding[] => [
        ...[1, 2, 3].map(
          (count): CoachFinding => ({
            kind: 'lost-pawn',
            pawns: Array.from({ length: count }, () => piece('p', 'd4', 'w')),
            trade: false,
            partial,
            focus,
          }),
        ),
        { kind: 'lost-pawn', pawns: [piece('p', 'd4', 'w')], trade: true, partial, focus },
        ...[true, false].map(
          (free): CoachFinding => ({
            kind: 'missed-pawn',
            pawn: piece('p', 'e5', 'b'),
            free,
            trade: false,
            partial,
            focus,
          }),
        ),
        { kind: 'missed-pawn', pawn: piece('p', 'e5', 'b'), free: false, trade: true, partial, focus },
      ]),
      { kind: 'loose-pawn', pawn: piece('p', 'd4', 'w'), focus },
      { kind: 'missed-gain', how: 'capture', target: his, taker: yours, free: false, focus },
      ...[true, false].flatMap((canRetake) =>
        [true, false].map(
          (back): CoachFinding => ({
            kind: 'took',
            lost: yours,
            taker: his,
            canRetake,
            back,
            check: true,
            threat: null,
            focus,
          }),
        ),
      ),
      ...([{ lose: yours, take: his }, { lose: yours, take: null }, 'more'] as ThreatCost[]).map(
        (cost): CoachFinding => ({
          kind: 'threat',
          moved: his,
          attacker: his,
          target: yours,
          targets: [yours],
          cost,
          focus,
        }),
      ),
    ]),
    ...single.flatMap(([yours, his]): CoachFinding[] => [
      { kind: 'missed-gain', how: 'always', san: 'Nf7+', target: his, free: true, focus },
      { kind: 'missed-gain', how: 'best-reply', san: 'Rd8+', target: his, focus },
      { kind: 'checked', by: his, focus },
      { kind: 'escaped', piece: his, from: 'c6', focus },
      { kind: 'he-developed', piece: his, focus },
      { kind: 'saved', piece: yours, from: 'g5', defended: false, focus },
      { kind: 'saved', piece: yours, from: yours.square, defended: true, focus },
      { kind: 'saved', piece: yours, from: yours.square, defended: false, focus },
      { kind: 'took-free', taken: his, undefended: true, focus },
      { kind: 'took-free', taken: his, undefended: false, focus },
      { kind: 'developed', piece: yours, focus },
    ]),
    ...['e4', 'c5'].map((square): CoachFinding => {
      const [attacker, target] = [piece('n', square, 'b'), piece('r', 'c3', 'w')];
      const taker = piece('n', 'e4', 'b');
      const threat = { attacker, target, targets: [target], moved: taker, cost: 'more', focus } as const;
      return {
        kind: 'took',
        lost: piece('n', 'e4', 'w'),
        taker,
        canRetake: false,
        back: true,
        check: false,
        threat: { kind: 'threat', ...threat, targets: [target] },
        focus,
      };
    }),
    { kind: 'missed-gain', how: 'promotion', pawn: piece('p', 'a7', 'w'), focus: [] },
    { kind: 'he-castled', focus },
    { kind: 'quiet', focus: [] },
    { kind: 'unclear', focus: [] },
    { kind: 'castled', focus },
    { kind: 'better-exists', focus: [] },
    { kind: 'still-there', focus: [] },
    { kind: 'mate-in-one', focus: [] },
  ];
}
