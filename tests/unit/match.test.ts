import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { outcomeText, moveCountText } from '../../src/coach/outcome';
import { withActiveLimit } from '../../src/engine/activeTimer';
import type { Color } from '../../src/engine/game';
import { MaiaOpponent } from '../../src/engine/maia/opponent';
import type { MaiaReply, MaiaRequest } from '../../src/engine/maia/protocol';
import { COACH_WAIT_MS, Match, MINIMUM_REPLY_MS, type MoveRequest } from '../../src/engine/match';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** خصم يرد من قائمة. Error يعني أنه يفشل في هذه المرة. */
function scripted(replies: (string | Error)[]) {
  const requests: MoveRequest[] = [];
  return {
    requests,
    prepare: async () => undefined,
    choose: async (request: MoveRequest) => {
      requests.push(request);
      const reply = replies.shift();
      if (reply instanceof Error || reply === undefined) throw reply ?? new Error('انتهت الردود');
      return reply;
    },
  };
}

function startMatch(replies: (string | Error)[], playerColor: Color = 'w') {
  const opponent = scripted(replies);
  const match = new Match({ playerColor, strength: 900, playerPoints: 700, opponent });
  match.start();
  return { match, opponent };
}
const reply = () => vi.advanceTimersByTimeAsync(MINIMUM_REPLY_MS);

describe('المباراة', () => {
  it('رد الخصم لا يظهر قبل 500 مللي ثانية', async () => {
    const { match, opponent } = startMatch(['e7e5']);
    match.play('e2e4');
    expect(match.view.thinking).toBe(true);
    await vi.advanceTimersByTimeAsync(MINIMUM_REPLY_MS - 1);
    expect(match.view.position.sans).toEqual(['e4']);
    await vi.advanceTimersByTimeAsync(1);
    expect(match.view.position.sans).toEqual(['e4', 'e5']);
    expect(match.view.thinking).toBe(false);
    expect(opponent.requests[0]).toMatchObject({ strength: 900, playerPoints: 700 });
  });

  it('إذا كان اللاعب أسود يبدأ الخصم', async () => {
    const { match } = startMatch(['e2e4'], 'b');
    expect(match.view.thinking).toBe(true);
    expect(() => match.play('e7e5')).toThrow('ليس دور اللاعب');
    await reply();
    expect(match.view.position.turn).toBe('b');
  });

  it('المات من الخصم ينهي المباراة، ولا تُقبل بعده نقلة', async () => {
    const { match } = startMatch(['e7e5', 'd8h4']);
    match.play('f2f3');
    await reply();
    match.play('g2g4');
    await reply();
    expect(match.view.outcome).toEqual({ winner: 'b', reason: 'checkmate' });
    expect(match.view.thinking).toBe(false);
    expect(() => match.play('a2a3')).toThrow();
  });

  it('الاستسلام أثناء تفكير الخصم: رده المتأخر يُهمل', async () => {
    const { match } = startMatch(['e7e5']);
    match.play('e2e4');
    match.resign();
    expect(match.view.outcome).toEqual({ winner: 'b', reason: 'resignation' });
    await reply();
    expect(match.view.position.sans).toEqual(['e4']);
    match.resign();
    expect(match.view.outcome?.winner).toBe('b');
  });

  it.each([
    ['فشل المحرك', new Error('توقف')],
    ['نقلة غير قانونية', 'e7e1'],
  ])('%s: المباراة في مكانها، وإعادة المحاولة تكملها', async (_, bad) => {
    const { match } = startMatch([bad, 'e7e5']);
    match.play('e2e4');
    await reply();
    expect(match.view).toMatchObject({ failed: true, thinking: false, outcome: null });
    expect(match.view.position.sans).toEqual(['e4']);
    match.retry();
    expect(match.view).toMatchObject({ failed: false, thinking: true });
    await reply();
    expect(match.view.position.sans).toEqual(['e4', 'e5']);
  });
});

describe('المدرب بين نقلتك ورد الخصم', () => {
  function coached(verdict: (moves: readonly string[]) => Promise<boolean>, playerColor: Color = 'w') {
    const opponent = scripted(playerColor === 'w' ? ['e7e5', 'b8c6'] : ['e2e4', 'g1f3', 'f1c4']);
    const asked: number[] = [];
    const referee = (moves: readonly string[]) => {
      asked.push(moves.length);
      return verdict(moves);
    };
    const options = { playerColor, strength: 900, playerPoints: 700, opponent, referee };
    const match = new Match(options);
    match.start();
    return { match, asked };
  }
  const after = (ms: number, stop: boolean) => () =>
    new Promise<boolean>((done) => setTimeout(() => done(stop), ms));

  it('قرار سريع بلا توقف لا يؤخر الرد لحظة', async () => {
    const { match, asked } = coached(after(300, false));
    match.play('e2e4');
    await reply();
    expect(match.view.position.sans).toEqual(['e4', 'e5']);
    expect(asked).toEqual([1]);
  });

  it('توقف: الرد مخفي والنقلة مرفوضة، ثم resume يظهره أو undo يرجع نقلتك وحدها', async () => {
    const { match } = coached(after(100, true));
    match.play('e2e4');
    await reply();
    expect(match.view).toMatchObject({ stopped: true, thinking: false, moves: ['e2e4'] });
    expect(() => match.play('d2d4')).toThrow('ليس دور اللاعب');
    match.resume();
    expect(match.view).toMatchObject({ stopped: false, moves: ['e2e4', 'e7e5'] });

    match.play('g1f3');
    await reply();
    expect(match.view.stopped).toBe(true);
    match.undo();
    expect(match.view).toMatchObject({ stopped: false, thinking: false, moves: ['e2e4', 'e7e5'] });
    // الرد المخفي ذهب مع النقلة
    match.resume();
    expect(match.view.moves).toHaveLength(2);
  });

  it('متأخر: ننتظره المهلة فقط، ثم يظهر الرد ويسقط التوقف', async () => {
    const { match } = coached(after(MINIMUM_REPLY_MS + COACH_WAIT_MS + 50, true));
    match.play('e2e4');
    await vi.advanceTimersByTimeAsync(MINIMUM_REPLY_MS + COACH_WAIT_MS - 1);
    expect(match.view.moves).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(match.view.moves).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect(match.view.stopped).toBe(false);
  });

  it('خطأ في المدرب لا يوقف اللعب، ولا يُسأل قبل أول نقلة لك', async () => {
    const { match, asked } = coached(async () => {
      throw new Error('المدرب');
    }, 'b');
    await reply();
    expect(asked).toEqual([]);
    match.play('e7e5');
    await reply();
    expect(match.view.position.sans).toEqual(['e4', 'e5', 'Nf3']);
  });

  it('الاستسلام أثناء التوقف ينهي المباراة', async () => {
    const { match } = coached(after(100, true));
    match.play('e2e4');
    await reply();
    match.resign();
    expect(match.view).toMatchObject({ stopped: false, outcome: { winner: 'b' } });
    match.resume();
    expect(match.view.moves).toHaveLength(1);
  });
});

describe('تراجع', () => {
  it('يرجع نقلتك ورده، وأثناء تفكيره يلغي رده', async () => {
    const { match } = startMatch(['e7e5', 'b8c6', 'g8f6']);
    expect(match.canUndo).toBe(false);
    match.undo();
    match.play('e2e4');
    await reply();
    match.play('g1f3');
    await reply();
    match.undo();
    expect(match.view.moves).toEqual(['e2e4', 'e7e5']);
    expect(match.view.position).toMatchObject({ turn: 'w', sans: ['e4', 'e5'] });

    match.play('f1c4');
    match.undo();
    await reply();
    expect(match.view).toMatchObject({ thinking: false, moves: ['e2e4', 'e7e5'] });
    match.undo();
    expect(match.view.moves).toEqual([]);
    expect(match.canUndo).toBe(false);
  });

  it('بالأسود: نقلة الخصم الأولى تبقى، وبعد النهاية لا تراجع', async () => {
    const { match } = startMatch(['e2e4', 'g1f3'], 'b');
    await reply();
    expect(match.canUndo).toBe(false);
    match.play('e7e5');
    await reply();
    match.undo();
    expect(match.view.moves).toEqual(['e2e4']);
    match.play('c7c5');
    match.resign();
    expect(match.canUndo).toBe(false);
    match.undo();
    expect(match.view.moves).toHaveLength(2);
  });
});

describe('مهلة وقت التشغيل', () => {
  it('تنتهي إذا كان التطبيق يعمل ولم يأتِ رد', async () => {
    const work = withActiveLimit(new Promise(() => undefined), 4000, 'انتهت');
    const check = expect(work).rejects.toThrow('انتهت');
    await vi.advanceTimersByTimeAsync(4300);
    await check;
  });

  it('خروجك للتطبيقات ساعة لا يُحسب، والرد بعدها مقبول', async () => {
    let answer: (value: string) => void = () => undefined;
    const work = withActiveLimit(new Promise<string>((done) => (answer = done)), 4000, 'انتهت');
    await vi.advanceTimersByTimeAsync(1000);
    // تجميد: الساعة تمشي والمؤقتات واقفة
    const frozen = performance.now() + 3_600_000;
    vi.spyOn(performance, 'now').mockImplementation(() => frozen);
    await vi.advanceTimersByTimeAsync(250);
    answer('وصل');
    await expect(work).resolves.toBe('وصل');
  });
});

/** Worker وهمي: كل نسخة لها سلوك من القائمة. */
function stubWorkers(behaviours: ('works' | 'silent' | 'load-fails')[]) {
  let created = 0;
  let closed = 0;
  class FakeWorker {
    onmessage: ((event: { data: MaiaReply }) => void) | null = null;
    readonly #behaviour = behaviours[created++] ?? 'works';
    postMessage(message: MaiaRequest) {
      const send = (data: MaiaReply) => queueMicrotask(() => this.onmessage?.({ data }));
      if (message.type === 'load') {
        if (this.#behaviour === 'load-fails') send({ type: 'load-failed', message: 'بدون نت' });
        else
          send({
            type: 'ready',
            report: { fromCache: true, saved: true, downloadMs: 0, setupMs: 0 },
          });
      } else if (this.#behaviour === 'works') {
        const result = {
          moves: [{ uci: 'e7e5', probability: 1 }],
          value: { loss: 0, draw: 1, win: 0 },
          milliseconds: 1,
        };
        send({ type: 'result', id: message.id, result });
      }
    }
    terminate() {
      closed += 1;
    }
  }
  vi.stubGlobal('Worker', FakeWorker);
  return { created: () => created, closed: () => closed };
}
const REQUEST = { fen: '', strength: 700, playerPoints: 700 };

describe('خصم Maia', () => {
  it('المحرك يُشغَّل مرة وحدة لكل النقلات', async () => {
    const workers = stubWorkers(['works']);
    const opponent = new MaiaOpponent();
    await opponent.prepare(() => undefined);
    expect(await opponent.choose(REQUEST)).toBe('e7e5');
    expect(await opponent.choose(REQUEST)).toBe('e7e5');
    expect(workers.created()).toBe(1);
  });

  it('شاشتان تنتظران التحميل نفسه: التقدم يصل للاثنتين، فلا تعلق نسبة قديمة', async () => {
    let send: (data: MaiaReply) => void = () => undefined;
    class SlowWorker {
      onmessage: ((event: { data: MaiaReply }) => void) | null = null;
      postMessage() {
        send = (data) => this.onmessage?.({ data });
      }
      terminate() {}
    }
    vi.stubGlobal('Worker', SlowWorker);
    const opponent = new MaiaOpponent();
    const match: number[] = [];
    const win: number[] = [];
    const first = opponent.prepare((ratio) => match.push(ratio));
    send({ type: 'progress', ratio: 0.3 });
    const second = opponent.prepare((ratio) => win.push(ratio));
    send({ type: 'progress', ratio: 1 });
    send({ type: 'ready', report: { fromCache: false, saved: true, downloadMs: 1, setupMs: 0 } });
    await Promise.all([first, second]);
    expect(match).toEqual([0.3, 1]);
    expect(win).toEqual([1]);
  });

  it.each(['silent', 'load-fails'] as const)('محرك %s: يُعاد تشغيله وتكمل', async (behaviour) => {
    const workers = stubWorkers([behaviour, 'works']);
    const choice = new MaiaOpponent().choose(REQUEST);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await choice).toBe('e7e5');
    expect(workers.created()).toBe(2);
    expect(workers.closed()).toBe(1);
  });

  it('فشلان متتاليان يوصلان للاعب، والمحاولة بعدها تنجح', async () => {
    stubWorkers(['load-fails', 'silent', 'works']);
    const opponent = new MaiaOpponent();
    const first = expect(opponent.choose(REQUEST)).rejects.toThrow('المحرك لم يرد');
    await vi.advanceTimersByTimeAsync(5000);
    await first;
    const second = opponent.choose(REQUEST);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await second).toBe('e7e5');
  });
});

describe('نص النتيجة', () => {
  it.each([
    [{ winner: 'w', reason: 'checkmate' }, 'فزت بكش مات', 'خسرت بكش مات'],
    [{ winner: 'b', reason: 'resignation' }, 'خسرت بالاستسلام', 'فزت، وخصمك استسلم'],
    [{ winner: null, reason: 'stalemate' }, 'تعادل بالجمود', 'تعادل بالجمود'],
    [{ winner: null, reason: 'repetition' }, 'تعادل بتكرار الموقف', 'تعادل بتكرار الموقف'],
    [{ winner: null, reason: 'fifty-moves' }, 'تعادل بقاعدة 50 نقلة', 'تعادل بقاعدة 50 نقلة'],
    [{ winner: null, reason: 'insufficient-material' }, 'تعادل بنقص القطع', 'تعادل بنقص القطع'],
  ] as const)('%o', (outcome, white, black) => {
    expect(outcomeText(outcome, 'w')).toBe(white);
    expect(outcomeText(outcome, 'b')).toBe(black);
  });

  it('عدد النقلات بالعربي', () => {
    expect([0, 1, 2, 3, 20, 21, 77].map(moveCountText)).toEqual([
      'بدون نقلات',
      'نقلة وحدة',
      'نقلة وحدة',
      'نقلتين',
      '10 نقلات',
      '11 نقلة',
      '39 نقلة',
    ]);
  });
});
