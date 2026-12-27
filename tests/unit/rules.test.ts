import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const files = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .filter((name) => /\.(tsx?|css)$/.test(name))
  .map((name) => {
    const path = join('src', name).replaceAll('\\', '/');
    return { path, text: readFileSync(path, 'utf8') };
  });

const pathsWhere = (check: (file: (typeof files)[number]) => boolean) =>
  files.filter(check).map(({ path }) => path);

/** قواعد CLAUDE.md اللي تنفحص آليًا. */
describe('قواعد المشروع', () => {
  it('الألوان في tokens.css فقط', () => {
    const color = /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|oklch|lab)a?\(/i;
    expect(
      pathsWhere(({ path, text }) => !path.endsWith('styles/tokens.css') && color.test(text)),
    ).toEqual([]);
  });

  it('env(safe-area) في tokens.css فقط', () => {
    expect(pathsWhere(({ text }) => text.includes('env(safe-area'))).toEqual([
      'src/ui/styles/tokens.css',
    ]);
  });

  it('engine وcoach وdata ما تستورد من الواجهة', () => {
    expect(
      pathsWhere(
        ({ path, text }) =>
          /^src\/(engine|coach|data)\//.test(path) && /from ['"][^'"]*\bui\//.test(text),
      ),
    ).toEqual([]);
  });

  it('chess.js وonnxruntime داخل src/engine فقط', () => {
    expect(
      pathsWhere(
        ({ path, text }) =>
          !path.startsWith('src/engine/') && /from ['"](chess\.js|onnxruntime)/.test(text),
      ),
    ).toEqual([]);
  });

  it('ملفات الواجهة 300 سطر أو أقل', () => {
    expect(
      pathsWhere(({ path, text }) => path.startsWith('src/ui/') && text.split('\n').length > 300),
    ).toEqual([]);
  });
});
