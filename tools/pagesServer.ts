/**
 * يعرض dist كما يعرضها GitHub Pages، بدون تساهل خادم Vite:
 * «/result» تجيب result.html، والمسار غير المعروف يرجّع 404.html بحالة 404.
 * التشغيل: npm run preview
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE_PATH } from './staticSite.ts';

const DIST = fileURLToPath(new URL('../dist', import.meta.url));
const PORT = Number(process.env.PORT ?? 4173);
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
};

const isFile = (path: string) => existsSync(path) && statSync(path).isFile();

/** الملف المطابق للمسار بترتيب GitHub Pages. */
function findFile(path: string): string | undefined {
  const target = join(DIST, normalize(path));
  if (!target.startsWith(DIST)) return undefined;
  const choices = path.endsWith('/') ? [join(target, 'index.html')] : [target, `${target}.html`];
  return choices.find(isFile);
}

createServer((request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  if (`${pathname}/` === BASE_PATH) {
    response.writeHead(301, { Location: BASE_PATH }).end();
    return;
  }
  const inside = pathname.startsWith(BASE_PATH);
  const found = inside
    ? findFile(`/${decodeURIComponent(pathname.slice(BASE_PATH.length))}`)
    : undefined;
  if (!found && !inside) {
    response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
    return;
  }
  const file = found ?? join(DIST, '404.html');
  response.writeHead(found ? 200 : 404, {
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
  });
  createReadStream(file).pipe(response);
}).listen(PORT, () => console.log(`http://localhost:${PORT}${BASE_PATH}`));
