"""أرقام مرجعية لدقة المباراة، مكتوبة من كود Lichess بلغة Scala مباشرة، بدون النظر لكودنا.

المصدر: lila AccuracyPercent.scala (commit bdedaa8)، وscalalib Maths.scala (931c7e3)، وscalachess eval.scala (952c527).
للمقارنة فقط، ولا يدخل الموقع. يقرأ تحليلات الاختبارات ويطبع أرقام tests/unit/accuracy.test.ts:
  python3 tools/lichess_accuracy.py tests/fixtures/analyses.json

فرقان مقصودان عن Lichess، كلاهما طلب صريح:
  دقة النقلة الواحدة بدون «uncertainty bonus» (نقطة واحدة)، وأفضل نقلة خسارتها صفر.
  المراحل: نقلات فرصتها قبلها خارج 10 إلى 97 لا تُحسب، وأقل من 3 نقلات بلا نسبة. وحدود المراحل بالأرقام 9 و25.
"""

import json
import math
import sys

import re


def win_percent(cp):
    ceiled = max(-1000, min(1000, cp))
    chances = 2 / (1 + math.exp(-0.00368208 * ceiled)) - 1
    return 50 + 50 * max(-1, min(1, chances))


def accuracy_from(before, after):
    if after >= before:
        return 100.0
    raw = 103.1668100711649 * math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411
    return max(0.0, min(100.0, raw))


def standard_deviation(xs):
    mean = sum(xs) / len(xs)
    return math.sqrt(sum((x - mean) ** 2 for x in xs) / len(xs))


def harmonic_mean(xs):
    return len(xs) / sum(1 / max(1, x) for x in xs)


def weighted_mean(pairs):
    return sum(v * w for v, w in pairs) / sum(w for _, w in pairs)


def squeeze(x, low, high):
    return max(low, min(high, x))


def weights_of(white):
    """white: فرصة الأبيض في كل موقف. وزن لكل نقلة."""
    size = squeeze((len(white) - 1) // 10, 2, 8)
    first = [white[:size]] * (min(size, len(white)) - 2)
    sliding = [white[i : i + size] for i in range(max(1, len(white) - size + 1))]
    return [squeeze(standard_deviation(w), 0.5, 12) for w in first + sliding]


def game_accuracy(white, white_starts, best, keep=lambda chance: True, least=1):
    """best[i]: النقلة i هي اختيار المحرك. يرجع (الأبيض، الأسود)."""
    result = {}
    weights = weights_of(white)
    for color in (True, False):
        own = []
        for i, weight in zip(range(len(white) - 1), weights):
            if ((i % 2 == 0) == white_starts) != color:
                continue
            p, n = (white[i], white[i + 1]) if color else (100 - white[i], 100 - white[i + 1])
            if keep(p):
                own.append((100.0 if best[i] else accuracy_from(p, n), weight))
        result[color] = (
            (weighted_mean(own) + harmonic_mean([a for a, _ in own])) / 2 if len(own) >= least else None
        )
    return result[True], result[False]


def white_chances(lines, final):
    chances = []
    for i, position in enumerate(lines):
        if position:
            score = position[0]["score"]
            cp = score["cp"] if "cp" in score else (1000 if score["mate"] > 0 else -1000)
            mover = win_percent(cp)
        else:
            mover = final
        chances.append(mover if i % 2 == 0 else 100 - mover)
    return chances


PHASES = {"opening": (1, 9), "middle": (10, 25), "end": (26, 10**9)}


def report(name, lines, moves, final):
    white = white_chances(lines, final)
    best = [position[0]["pv"][0] == uci for position, uci in zip(lines, moves)]
    rows = {"accuracy": game_accuracy(white, True, best)}
    for phase, (first, last) in PHASES.items():
        start, end = (first - 1) * 2, min(last * 2, len(moves))
        if start >= end:
            rows[phase] = (None, None)
            continue
        rows[phase] = game_accuracy(
            white[start : end + 1], True, best[start:end], lambda c: 10 <= c <= 97, 3
        )
    for key, values in rows.items():
        print(name, key, *("-" if v is None else f"{v:.4f}" for v in values))


def from_cps(name, cps, white_starts=True):
    """مثل اختبارات Lichess: التقييم قبل أول نقلة 15، ولا أحد يلعب «أفضل نقلة»."""
    white = [win_percent(cp) for cp in [15, *cps]]
    values = game_accuracy(white, white_starts, [False] * len(cps))
    print(name, *("-" if v is None else f"{v:.4f}" for v in values))


if __name__ == "__main__":
    fixtures = json.load(open(sys.argv[1]))
    source = open("tests/games.ts").read()
    sample = [move["uci"] for move in json.load(open("design/sample-game.json"))["moves"]]
    stalemate = re.search(r"const STALEMATE =\s*'([^']+)'", source).group(1).split()
    # المات خسارة لصاحب الدور، والجمود تعادل
    report("sample", fixtures["sample"], sample, 0)
    report("stalemate", fixtures["stalemate"], stalemate, 50)
    from_cps("white blunders", [-900, -900])
    from_cps("both blunder", [-900, 0])
    from_cps("20 perfect then white blunder", [15] * 20 + [-900])
    from_cps("5 average", [-50, 15] * 5)
    from_cps("50 average", [-50, 15] * 50)
    from_cps("50 mediocre", [-135, 15] * 50)
    from_cps("50 terrible", [-435, 15] * 50)
    from_cps("black starts and blunders", [900, 900], white_starts=False)
