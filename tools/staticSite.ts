import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { ROUTES } from '../src/ui/routes.ts';

/** اسم المستودع على GitHub Pages: moassk.github.io/chess-coach/ */
export const BASE_PATH = '/chess-coach/';

const root = (path: string) => new URL(`../${path}`, import.meta.url);

/** لون من tokens.css، عشان ما ينكتب مرة ثانية في manifest أو index.html. */
export function tokenColor(name: string): string {
  const tokens = readFileSync(root('src/ui/styles/tokens.css'), 'utf8');
  const value = tokens.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'));
  if (!value?.[1]) throw new Error(`اللون --${name} غير موجود في tokens.css`);
  return value[1];
}

function manifest(startUrl: string): string {
  const background = tokenColor('bg');
  return JSON.stringify(
    {
      name: 'مدرب الشطرنج',
      short_name: 'مدرب الشطرنج',
      lang: 'ar',
      dir: 'rtl',
      start_url: startUrl,
      scope: BASE_PATH,
      display: 'standalone',
      orientation: 'portrait',
      background_color: background,
      theme_color: background,
      icons: [192, 512].map((size) => ({
        src: `${BASE_PATH}icons/icon-${size}.png`,
        sizes: `${size}x${size}`,
        type: 'image/png',
        purpose: 'any',
      })),
    },
    null,
    2,
  );
}

/**
 * تنزل مع الموقع، لأن الرخص تطلب وجودها مع كل نسخة.
 * LIBRARIES.md يولّده Vite للخط ومكتبات الواجهة، وما يشوف مكتبات الـ Worker، فنضيفها هنا.
 */
const LEGAL_FILES = {
  'legal/LICENSE.txt': 'LICENSE',
  'legal/NOTICE.md': 'NOTICE.md',
  'legal/chess.js-LICENSE.txt': 'node_modules/chess.js/LICENSE',
  'legal/stockfish-GPL-3.0.txt': 'node_modules/stockfish/Copying.txt',
  'legal/onnxruntime-LICENSE.txt': 'licenses/onnxruntime-LICENSE.txt',
  'legal/onnxruntime-ThirdPartyNotices.txt': 'licenses/onnxruntime-ThirdPartyNotices.txt',
};

/**
 * كل ما يحتاجه الموقع الثابت فوق بناء Vite: manifest، ولون شريط المتصفح، والرخص،
 * وملف HTML لكل مسار مع 404.html للروابط غير المعروفة.
 */
export function staticSite(): Plugin {
  return {
    name: 'static-site',
    configureServer(server) {
      // في التطوير الأيقونة تفتح /dev، عشان توصل لكل الشاشات من الجوال
      server.middlewares.use(`${BASE_PATH}manifest.webmanifest`, (_request, response) => {
        response.setHeader('Content-Type', 'application/manifest+json');
        response.end(manifest(`${BASE_PATH}dev`));
      });
      // Vite يعدّل ملفات js في التطوير، وهذا لازم يصل ببصمته كما هو في البناء
      const script = 'node_modules/stockfish/bin/stockfish-19-lite-single.js';
      server.middlewares.use(`${BASE_PATH}${script}`, (request, response, next) => {
        // طلب «?url» هو الاستيراد نفسه، ويرد عليه Vite بالرابط
        if (/[?&]url\b/.test(request.url ?? '')) return next();
        response.setHeader('Content-Type', 'text/javascript');
        response.end(readFileSync(root(script)));
      });
    },
    transformIndexHtml: {
      // بعد Vite، لأنه في التطوير يضيف المسار الأساسي لكل رابط مرة ثانية
      order: 'post',
      handler: (html) => ({
        html: html.replaceAll('%BACKGROUND%', tokenColor('bg')),
        tags: [
          {
            tag: 'link',
            attrs: { rel: 'manifest', href: `${BASE_PATH}manifest.webmanifest` },
            injectTo: 'head',
          },
        ],
      }),
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const index = bundle['index.html'];
        if (index?.type !== 'asset') throw new Error('index.html غير موجود في البناء');
        const emit = (fileName: string, source: string | Uint8Array) =>
          this.emitFile({ type: 'asset', fileName, source });

        for (const route of ROUTES) {
          if (route === '/') continue;
          emit(`${route.slice(1)}.html`, index.source);
          // «/puzzles» ملف ومجلد معًا («/puzzles/play»): بالشرطة الأخيرة يفتح المجلد
          if (ROUTES.some((other) => other.startsWith(`${route}/`))) emit(`${route.slice(1)}/index.html`, index.source);
        }
        emit('404.html', index.source);
        emit('manifest.webmanifest', manifest(BASE_PATH));
        for (const [fileName, path] of Object.entries(LEGAL_FILES)) {
          emit(fileName, readFileSync(root(path)));
        }
      },
    },
  };
}
