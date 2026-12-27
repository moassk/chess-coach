# الرخص والمصادر

كود «مدرب الشطرنج» منشور برخصة **AGPL-3.0**، ونصها في [LICENSE](LICENSE). الاستثناءات والأجزاء التي كتبها غيرنا مذكورة هنا.

الكود الكامل للنسخة المنشورة: <https://github.com/moassk/chess-coach>

## محركات الشطرنج

| المحرك | الاستخدام | الرخصة | المصدر | الحالة |
| --- | --- | --- | --- | --- |
| Maia-3 5M | الخصم | AGPL-3.0 | [CSSLab/maia3](https://github.com/CSSLab/maia3)، ونسخة ONNX من [bqrio/maia3-onnx](https://huggingface.co/bqrio/maia3-onnx) | مضاف |
| Stockfish | الحكم | GPL-3.0 | [official-stockfish/Stockfish](https://github.com/official-stockfish/Stockfish) | لم يُضف بعد (الخطوة 4) |

### ملف نموذج Maia-3

| | |
| --- | --- |
| الملف في المستودع | `src/engine/maia/maia3-5m.fp16.onnx`، حجمه 10,755,531 بايت، وبدون أي تعديل منا |
| المصدر | <https://huggingface.co/bqrio/maia3-onnx/blob/923df9a2e9396b54a09b168bb858ebbd5e5b76bc/maia3-5m.fp16.onnx> |
| SHA-256 | `ca22fc3031975932e693f9758149302efc177749165443ed52de828add8864fa` |
| الأوزان الأصلية | <https://huggingface.co/UofTCSSLab/Maia3-5M>، ملف `maia3-5m.pt` |
| SHA-256 للأصلية | `ba14208b2992d85502f5fb501934abf6aaaeb355e9f3fdf90e326911f562524f` |

`src/engine/maia/encoding.ts` منقول من كود Maia-3 الأصلي (`dataset.py` و`utils.py`). البحث: Monroe وآخرون، *Chessformer: A Unified Architecture for Chess Modeling*، ICLR 2026.

عند إضافة Stockfish يُكتب هنا ملفه ومصدره وبصمته بنفس الطريقة.

## الخط والمكتبات

| الاسم | الرخصة |
| --- | --- |
| IBM Plex Sans Arabic (من `@fontsource`)، حقوق IBM Corp. 2017، والاسم المحجوز «Plex» | OFL-1.1 |
| React وReact DOM | MIT |
| ONNX Runtime Web | MIT |
| chess.js | BSD-2-Clause |

النصوص الكاملة تنزل مع الموقع في مجلد `legal/`: الخط وReact في `LIBRARIES.md`، ولكل من chess.js وONNX Runtime ملفه. نصوص ONNX Runtime محفوظة في `licenses/`، لأن حزمة npm لا تحتويها.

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
