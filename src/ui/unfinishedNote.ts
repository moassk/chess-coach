import { COACHES } from '../coach/coaches';
import { moveCountText } from '../coach/outcome';
import type { GameRecord } from '../data/records';

/** «ضد أبو صالح، 12 نقلة». المدرب من المباراة نفسها، لا المدرب المختار الآن. */
export const unfinishedNote = ({ coachId, moves }: GameRecord): string =>
  `ضد ${COACHES[coachId].name}، ${moveCountText(moves.length)}`;
