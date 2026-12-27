import { counter } from '../format';

interface ThinkingStepsProps {
  steps: readonly { question: string; answer: string }[];
  /** رقم الخطوة الحالية، من 1 */
  current: number;
}

/** خطوات «وش أسوي؟». في المقاس القصير تظهر الحالية فقط، ومعها «3 من 4». */
export function ThinkingSteps({ steps, current }: ThinkingStepsProps) {
  return (
    <ol className="steps" aria-label="خطوات التفكير">
      {steps.map(({ question, answer }, i) => {
        const number = i + 1;
        const status = number < current ? 'done' : number === current ? 'current' : 'next';
        return (
          <li key={question} className={`step step--${status}`}>
            <span className="step-number">{number}</span>
            {status === 'current' && (
              <span className="step-count">{counter(number, steps.length)}</span>
            )}
            <span className="step-question">{question}</span>
            <span className="step-answer">{answer}</span>
          </li>
        );
      })}
    </ol>
  );
}
