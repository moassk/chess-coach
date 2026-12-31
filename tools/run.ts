/**
 * يشغّل أداة قياس من tools/ في Node: npm run tool -- puzzles/اسم
 * لا تحتاج أداة جديدة تعديل package.json ولا أي ملف مشترك.
 */
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const [name = '', ...rest] = process.argv.slice(2);
const input = `tools/${name}.ts`;
if (!/^[\w-]+\/[\w-]+$/.test(name) || !existsSync(input)) {
  console.error(`لا توجد أداة ${input}. مثال: npm run tool -- drills/measure`);
  process.exit(1);
}
// مجلد لكل أداة، فتعمل اثنتان معًا
const outDir = `node_modules/.tools/${name}`;
await build({
  configFile: false,
  publicDir: false,
  logLevel: 'error',
  build: { ssr: true, target: 'node22', emptyOutDir: true, outDir, rollupOptions: { input: { main: input } } },
});
process.argv.splice(1, process.argv.length - 1, `${outDir}/main.js`, ...rest);
await import(pathToFileURL(`${outDir}/main.js`).href);
