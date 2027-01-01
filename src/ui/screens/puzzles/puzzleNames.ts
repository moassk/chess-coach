import { navigate } from '../../router';

export const PUZZLES_TITLE = 'ألغاز متدرجة';
/** تبويب «متدرجة»: منه تبدأ الجلسة، وإليه ترجع */
export const leavePuzzles = () => navigate('/puzzles?tab=graded');

export const WINS_TITLE = 'كمّل الفوز';
export const leaveWins = () => navigate('/puzzles?tab=wins');
export const winPath = (gameId: string): string => `/puzzles/win?game=${gameId}`;
