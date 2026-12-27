# الرخص والمصادر

كود «مدرب الشطرنج» منشور برخصة **AGPL-3.0**، ونصها في [LICENSE](LICENSE). الاستثناءات والأجزاء التي كتبها غيرنا مذكورة هنا.

الكود الكامل للنسخة المنشورة: <https://github.com/moassk/chess-coach>

## محركات الشطرنج

| المحرك | الاستخدام | الرخصة | المصدر | الحالة |
| --- | --- | --- | --- | --- |
| Maia-3 5M | الخصم | AGPL-3.0 | [CSSLab/maia3](https://github.com/CSSLab/maia3)، ونسخة ONNX من [bqrio/maia3-onnx](https://huggingface.co/bqrio/maia3-onnx) | لم يُضف بعد (الخطوة 2، الجزء 2) |
| Stockfish | الحكم | GPL-3.0 | [official-stockfish/Stockfish](https://github.com/official-stockfish/Stockfish) | لم يُضف بعد (الخطوة 4) |

عند إضافة أي ملف منهما يُكتب هنا اسمه ومصدره وبصمته SHA-256.

## الخط والمكتبات

| الاسم | الرخصة |
| --- | --- |
| IBM Plex Sans Arabic (من `@fontsource`)، حقوق IBM Corp. 2017، والاسم المحجوز «Plex» | OFL-1.1 |
| React وReact DOM | MIT |

النصوص الكاملة تُولَّد مع كل بناء، وتنزل مع الموقع في `legal/LIBRARIES.md`.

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
