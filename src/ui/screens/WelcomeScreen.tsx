import { START_FEN } from '../../engine/fen';
import { ChoiceButton } from '../components/Button';
import { GameBoard } from '../components/GameBoard';
import { useLocalData } from '../data';
import { navigate } from '../router';
import './welcome.css';

export function WelcomeScreen() {
  const data = useLocalData();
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
          onClick={() => {
            navigate('/play/free');
            data.changeChoices({ welcomed: true });
          }}
        />
        <ChoiceButton
          title="اعرف مستواي"
          note="10 دقائق، ويطلع لك نقاطك ومهاراتك"
          onClick={() => {
            navigate('/test');
            data.changeChoices({ welcomed: true });
          }}
        />
      </div>
    </main>
  );
}
