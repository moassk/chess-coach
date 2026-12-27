import { START_FEN } from '../../data/positions';
import { ChoiceButton } from '../components/Button';
import { GameBoard } from '../components/GameBoard';
import { navigate } from '../router';
import './welcome.css';

export function WelcomeScreen() {
  return (
    <main className="page welcome">
      <h1 className="welcome-title">العب شطرنج، والمدرب يعلمك من لعبك</h1>
      <div className="welcome-board">
        <GameBoard fen={START_FEN} />
      </div>
      <div className="page-end choices">
        <ChoiceButton
          primary
          title="العب حر الآن"
          note="بدون اختبار، وبعدها تحليل كامل"
          onClick={() => navigate('/play/free')}
        />
        <ChoiceButton
          title="اعرف مستواي"
          note="10 دقائق، ويطلع لك نقاط وخطة"
          onClick={() => navigate('/test')}
        />
      </div>
    </main>
  );
}
