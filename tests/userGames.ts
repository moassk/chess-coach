import { Chess } from 'chess.js';

/** النقلات كما كتبها المستخدم، بصيغة «e2e4». يرمي خطأ إذا فيها نقلة غير قانونية. */
function movesOf(pgn: string): string[] {
  const chess = new Chess();
  chess.loadPgn(pgn);
  return chess.history({ verbose: true }).map(({ from, to, promotion }) => `${from}${to}${promotion ?? ''}`);
}

/**
 * ثلاث مباريات حقيقية للمستخدم ضد التطبيق، 28 ديسمبر 2026. منها جاءت قواعد «تركت التهديد»
 * والجمود والمات الفائت، وعليها تُختبر توقفات التدريب.
 */
export const USER_MOVES = {
  /** بالأسود، خسرها */
  userA: movesOf(
    '1. e4 e5 2. Qh5 Nf6 3. Qxe5+ Be7 4. d4 Nc6 5. Qf4 Nxd4 6. Nf3 Nxc2+ 7. Kd1 Nxa1 8. e5 g5 ' +
      '9. Qxg5 d6 10. exf6 Bxf6 11. Qe3+ Be6 12. Nd4 O-O 13. Nxe6 fxe6 14. Qg3+ Kh8 15. Bh6 Rg8 ' +
      '16. Qf3 Qd7 17. Qxf6+',
  ),
  /** بالأبيض، خسرها */
  userB: movesOf(
    '1. d4 Nc6 2. Nf3 d5 3. Nc3 e6 4. Bg5 Nf6 5. e4 Bb4 6. exd5 h6 7. Bh4 exd5 8. Qe2+ Ne7 ' +
      '9. Qb5+ c6 10. Qxb4 O-O 11. Ne4 dxe4 12. Ne5 c5 13. Qxc5 Ned5 14. c4 b6 15. Qa3 Ne7 16. d5 g5 ' +
      '17. Bg3 h5 18. d6 Nf5 19. f4 Re8 20. fxg5 Nxg3 21. hxg3 Rxe5 22. gxf6 e3 23. O-O-O Bg4 ' +
      '24. Qb3 Bxd1',
  ),
  /** بالأبيض، تعادل بالجمود وهو متقدم */
  userC: movesOf(
    '1. e4 e5 2. Nf3 Bb4 3. Nxe5 Qg5 4. Nf3 Qh5 5. Qe2 Nf6 6. Qc4 Qc5 7. b3 Qxc4 8. bxc4 Nxe4 ' +
      '9. Bd3 Nc6 10. Bxe4 Na5 11. c3 Bxc3 12. dxc3 O-O 13. Ne5 Nxc4 14. Nxc4 d6 15. Nba3 d5 ' +
      '16. Bxd5 Bg4 17. Ne5 Rae8 18. f4 c6 19. O-O cxd5 20. Nxg4 d4 21. cxd4 Re4 22. Rd1 Rfe8 ' +
      '23. Kf2 Re2+ 24. Kg1 R2e4 25. Nc4 Re1+ 26. Rxe1 Rxe1+ 27. Kf2 Rxc1 28. Rxc1 b5 29. Nd6 b4 ' +
      '30. Rc7 Kf8 31. Rxa7 f5 32. Ne5 g5 33. fxg5 b3 34. axb3 h6 35. gxh6 Kg8 36. Ndf7 Kf8 37. b4 Ke8 ' +
      '38. b5 f4 39. b6 f3 40. gxf3 Kf8 41. b7 Ke7 42. b8=Q+ Kf6 43. Qb6+ Kf5 44. Kg3',
  ),
};
