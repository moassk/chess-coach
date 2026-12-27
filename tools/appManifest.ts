import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

const TOKENS = new URL('../src/ui/styles/tokens.css', import.meta.url);

/** لون من tokens.css، عشان ما ينكتب مرة ثانية في manifest أو index.html. */
export function tokenColor(name: string): string {
  const value = readFileSync(TOKENS, 'utf8').match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'));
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
      id: '/',
      start_url: startUrl,
      scope: '/',
      display: 'standalone',
      orientation: 'portrait',
      background_color: background,
      theme_color: background,
      icons: [192, 512].map((size) => ({
        src: `/icons/icon-${size}.png`,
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
 * يولّد manifest ولون شريط المتصفح من tokens.css.
 * في وضع التطوير الأيقونة تفتح /dev، عشان توصل لكل الشاشات من الجوال.
 */
export function appManifest(): Plugin {
  return {
    name: 'app-manifest',
    configureServer(server) {
      server.middlewares.use('/manifest.webmanifest', (_request, response) => {
        response.setHeader('Content-Type', 'application/manifest+json');
        response.end(manifest('/dev'));
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.webmanifest',
        source: manifest('/'),
      });
    },
    transformIndexHtml: (html) => html.replaceAll('%BACKGROUND%', tokenColor('bg')),
  };
}
