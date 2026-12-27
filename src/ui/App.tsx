import { Board } from './board/Board';

export function App() {
  return (
    <Board
      fen="r4rk1/1pp2ppp/1q6/p3n3/P1B1N2P/2PPN1P1/1P3PK1/R1B2R2"
      focus={['b6']}
      arrows={[
        { from: 'h2', to: 'h4', kind: 'played' },
        { from: 'e3', to: 'd5', kind: 'best' },
      ]}
    />
  );
}
