"""يولّد src/engine/maia/reference.json من كود Maia-3 الأصلي وأوزانه الأصلية (PyTorch).

للمقارنة فقط، ولا يدخل في الموقع ولا في مكتبات المشروع. التشغيل:
  git clone https://github.com/CSSLab/maia3
  python -m venv pt && pt/bin/pip install torch numpy chess
  PYTHONPATH=maia3 pt/bin/python tools/maia_reference.py maia3-5m.pt > src/engine/maia/reference.json
حيث maia3-5m.pt من https://huggingface.co/UofTCSSLab/Maia3-5M
"""

import argparse
import hashlib
import json
import random
import sys

import chess
import torch
from maia3.dataset import get_historical_tokens, get_legal_moves_mask, tokenize_board
from maia3.model_registry import apply_model_config, resolve_model_spec
from maia3.uci import load_model
from maia3.utils import get_all_possible_moves, mirror_move

# الاسم، والموقف، وتقييم صاحب الدور، وتقييم خصمه. التقييمان مختلفان عشان ينكشف لو انقلبا.
POSITIONS = [
    ("بداية المباراة", chess.STARTING_FEN, 700, 1500),
    ("رد الأسود على e4", "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1", 1000, 700),
    ("وسط المباراة، الأبيض", "r2q1rk1/ppp2ppp/1bnpbn2/4p3/2B1P3/2PP1N2/PP1NQPPP/R1B2RK1 w - - 6 9", 800, 700),
    ("تبييت الأبيض بنوعيه", "r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 0 8", 1200, 900),
    ("تبييت الأسود بنوعيه", "r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R b KQkq - 0 8", 1200, 900),
    ("ترقية الأبيض، بأكل وبدونه", "1n2k3/P7/8/8/8/8/7p/4K1N1 w - - 0 40", 600, 1600),
    ("ترقية الأسود، بأكل وبدونه", "1n2k3/P7/8/8/8/8/7p/4K1N1 b - - 0 40", 1600, 600),
    ("أخذ بالمرور للأبيض", "rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3", 1500, 1100),
    ("أخذ بالمرور للأسود", "rnbqkbnr/pppp1ppp/8/8/3Pp3/P6P/1PP1PPP1/RNBQKBNR b KQkq d3 0 3", 900, 1300),
    ("ملك الأسود في كش", "r4rk1/1pp1Npp1/2q4p/p7/P1n1N2P/2PP1PP1/1P4K1/R1B2R2 b - - 1 23", 700, 800),
]


def has_promotion(board):
    return any(move.promotion for move in board.legal_moves)


def random_positions(groups, seed):
    """مواقف من مباريات عشوائية بتقييمات عشوائية. كل مجموعة: اسم وعدد وشرط."""
    rng = random.Random(seed)
    found = []
    for name, count, wanted in groups:
        number = 0
        while number < count:
            board = chess.Board()
            for _ in range(rng.choice([rng.randint(4, 40), rng.randint(40, 160)])):
                if board.is_game_over():
                    break
                board.push(rng.choice(list(board.legal_moves)))
            if board.is_game_over() or not wanted(board):
                continue
            number += 1
            elos = [rng.randrange(600, 1700, 100) for _ in range(2)]
            found.append((f"{name} {number}", board.fen(), *elos))
    return found


RANDOM_GROUPS = [
    ("عشوائي", 70, lambda board: True),
    ("عشوائي بترقية", 20, has_promotion),
    ("عشوائي بأخذ بالمرور", 10, lambda board: board.has_legal_en_passant()),
]


def main():
    checkpoint = sys.argv[1]
    cfg = argparse.Namespace(device="cpu", checkpoint_path=checkpoint)
    apply_model_config(cfg, resolve_model_spec("maia3-5m"))
    model = load_model(cfg)
    moves = get_all_possible_moves()
    index = {move: i for i, move in enumerate(moves)}

    out = []
    with torch.no_grad():
        for name, fen, elo_self, elo_oppo in POSITIONS + random_positions(RANDOM_GROUPS, seed=20261227):
            board = chess.Board(fen)
            assert board.is_valid(), fen
            tokens = tokenize_board(board)
            history = get_historical_tokens([tokens], cfg, 0.0, 0.0, 0.0, 0.0)
            logits, value, _ = model(
                history.unsqueeze(0), torch.tensor([elo_self]), torch.tensor([elo_oppo])
            )
            mask = get_legal_moves_mask(board, index)
            probs = torch.softmax(logits[0].masked_fill(~mask, float("-inf")), dim=-1)
            legal = {}
            for i in mask.nonzero().flatten().tolist():
                uci = moves[i] if board.turn == chess.WHITE else mirror_move(moves[i])
                legal[uci] = [i, round(probs[i].item(), 7)]
            assert len(legal) == board.legal_moves.count(), fen
            out.append(
                {
                    "name": name,
                    "fen": fen,
                    "eloSelf": elo_self,
                    "eloOppo": elo_oppo,
                    # مواقع الواحدات في tokens: مربع × 12 + قناة
                    "tokens": tokens.flatten().nonzero().flatten().tolist(),
                    # النقلة: [رقمها في مخرجات النموذج، احتمالها]
                    "moves": dict(sorted(legal.items(), key=lambda item: -item[1][1])),
                    # [خسارة، تعادل، فوز] لصاحب الدور
                    "value": [round(v, 7) for v in torch.softmax(value[0], dim=-1).tolist()],
                }
            )

    digest = hashlib.sha256(open(checkpoint, "rb").read()).hexdigest()
    head = json.dumps(
        {"source": "CSSLab/maia3 @ 1e13597, UofTCSSLab/Maia3-5M", "checkpointSha256": digest},
        ensure_ascii=False,
    )
    rows = ",\n".join("  " + json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in out)
    print(f'{head[:-1]}, "positions": [\n{rows}\n]}}')


if __name__ == "__main__":
    main()
