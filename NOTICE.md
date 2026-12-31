# الرخص والمصادر

كود «مدرب الشطرنج» منشور برخصة **AGPL-3.0**، ونصها في [LICENSE](LICENSE). الاستثناءات والأجزاء التي كتبها غيرنا مذكورة هنا.

الكود الكامل للنسخة المنشورة: <https://github.com/moassk/chess-coach>

## محركات الشطرنج

| المحرك | الاستخدام | الرخصة | المصدر | الحالة |
| --- | --- | --- | --- | --- |
| Maia-3 5M | الخصم | AGPL-3.0 | [CSSLab/maia3](https://github.com/CSSLab/maia3)، ونسخة ONNX من [bqrio/maia3-onnx](https://huggingface.co/bqrio/maia3-onnx) | مضاف |
| Stockfish 19 lite | الحكم في تحليل المباراة | GPL-3.0 | [nmrugg/stockfish.js](https://github.com/nmrugg/stockfish.js)، مبني من [official-stockfish/Stockfish](https://github.com/official-stockfish/Stockfish) | مضاف |

### ملف نموذج Maia-3

| | |
| --- | --- |
| الملف في المستودع | `src/engine/maia/maia3-5m.fp16.onnx`، حجمه 10,755,531 بايت، وبدون أي تعديل منا |
| المصدر | <https://huggingface.co/bqrio/maia3-onnx/blob/923df9a2e9396b54a09b168bb858ebbd5e5b76bc/maia3-5m.fp16.onnx> |
| SHA-256 | `ca22fc3031975932e693f9758149302efc177749165443ed52de828add8864fa` |
| الأوزان الأصلية | <https://huggingface.co/UofTCSSLab/Maia3-5M>، ملف `maia3-5m.pt` |
| SHA-256 للأصلية | `ba14208b2992d85502f5fb501934abf6aaaeb355e9f3fdf90e326911f562524f` |

`src/engine/maia/encoding.ts` منقول من كود Maia-3 الأصلي (`dataset.py` و`utils.py`). البحث: Monroe وآخرون، *Chessformer: A Unified Architecture for Chess Modeling*، ICLR 2026.

### ملفا Stockfish

| | |
| --- | --- |
| المصدر | حزمة npm باسم `stockfish`، نسخة 19.0.2، وتُنشر مع الموقع بدون أي تعديل منا |
| كود النسخة | <https://github.com/nmrugg/stockfish.js/tree/v19.0.2>، حقوق Chess.com, LLC ومطوري Stockfish |
| الشبكة | `nn-61e7af4bb97d` من Chris Bao (sscg13)، داخل ملف wasm |
| `stockfish-19-lite-single.wasm` | 1,845,971 بايت، SHA-256: `ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de` |
| `stockfish-19-lite-single.js` | 28,360 بايت، SHA-256: `2ecba87750dc4dbd47085c1975610980f0cedba87ebab2e47a91f43ba5c3404c` |

رخصة GPL-3.0 تسمح بجمعه مع كود برخصة AGPL-3.0 (المادة 13 في الرخصتين)، ويبقى Stockfish نفسه برخصة GPL-3.0. نصها ينزل مع الموقع في `legal/stockfish-GPL-3.0.txt`.

## الألغاز

| | |
| --- | --- |
| المصدر | قاعدة ألغاز Lichess المفتوحة: <https://database.lichess.org/#puzzles>، ملف `lichess_db_puzzle.csv.zst` بتاريخ 1 ديسمبر 2026 |
| الرخصة | CC0 1.0، ملك عام |
| عندنا | `src/coach/puzzles/bank.json`: ‏1500 لغز اختارها `tools/puzzles/fetchPuzzles.mjs`. من كل لغز رقمه، والموقف بعد نقلة الخصم، والحل، والتقييم، ونوع واحد من وسومه |

## الخط والمكتبات

| الاسم | الرخصة |
| --- | --- |
| IBM Plex Sans Arabic (من `@fontsource`)، حقوق IBM Corp. 2017، والاسم المحجوز «Plex» | OFL-1.1 |
| React وReact DOM | MIT |
| ONNX Runtime Web | MIT |
| chess.js | BSD-2-Clause |

النصوص الكاملة تنزل مع الموقع في مجلد `legal/`: الخط وReact في `LIBRARIES.md`، ولكل من chess.js وONNX Runtime وStockfish ملفه. نصوص ONNX Runtime محفوظة في `licenses/`، لأن حزمة npm لا تحتويها.

## مستثنى من AGPL-3.0

مهارتان من غيرنا، تساعدان في التطوير ولا تدخلان في الموقع. كل واحدة تبقى برخصتها الأصلية:

| المجلد | المصدر | الرخصة |
| --- | --- | --- |
| `.claude/skills/webapp-testing` | [anthropics/skills](https://github.com/anthropics/skills) | Apache-2.0، ونصها في `LICENSE.txt` داخل المجلد |
| `.claude/skills/systematic-debugging` | [obra/superpowers](https://github.com/obra/superpowers) | MIT، ونصها أدناه |

### رخصة systematic-debugging

```text
MIT License

Copyright (c) 2025 Jesse Vincent

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
