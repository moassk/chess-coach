/** ملفات المحركات الكبيرة: تنزل مرة وحدة، وتبقى في Cache Storage مربوطة ببصمتها. */
export interface EngineFile {
  url: string;
  /** الحجم بعد فك الضغط */
  bytes: number;
  sha256: string;
  /** نصيبه من شريط التقدم. مجموع الملفات 1 */
  downloadShare: number;
}

export interface EngineDownload<Name extends string> {
  files: Record<Name, ArrayBuffer>;
  /** true إذا ما نزل شي من الشبكة */
  fromCache: boolean;
  /** false إذا ما انحفظت الملفات، فبتنزل مرة ثانية في المرة الجاية */
  saved: boolean;
}

/** المفتاح هو البصمة: نسخة جديدة من الملف لها مفتاح جديد، والقديمة تنحذف. */
const cacheKey = (file: EngineFile) => new URL(`/engine-cache/${file.sha256}`, location.origin).href;

/**
 * Cache Storage وcrypto.subtle يحتاجان https أو localhost.
 * على http من الواي فاي (التطوير) نحمّل كل مرة بدون تخزين ولا فحص بصمة.
 */
async function openCache(name: string): Promise<Cache | null> {
  try {
    return await caches.open(name);
  } catch {
    return null;
  }
}

async function matches(data: ArrayBuffer, file: EngineFile): Promise<boolean> {
  if (data.byteLength !== file.bytes) return false;
  if (!globalThis.crypto?.subtle) return true;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('') === file.sha256;
}

async function fetchFile(
  file: EngineFile,
  onProgress: (ratio: number) => void,
): Promise<ArrayBuffer> {
  const response = await fetch(file.url);
  if (!response.ok || !response.body) throw new Error(`فشل تحميل ${file.url}: ${response.status}`);
  const data = new Uint8Array(file.bytes);
  const reader = response.body.getReader();
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (received + value.length > file.bytes) throw new Error(`حجم ${file.url} أكبر من المتوقع`);
    data.set(value, received);
    received += value.length;
    onProgress(received / file.bytes);
  }
  if (received !== file.bytes || !(await matches(data.buffer, file))) {
    throw new Error(`ملف ${file.url} ناقص أو مختلف عن بصمته`);
  }
  return data.buffer;
}

/**
 * يجهّز كل ملفات المحرك. onProgress من 0 إلى 1، ويُستدعى فقط إذا فيه تحميل.
 * لكل محرك cacheName خاص به، لأن الملفات القديمة في المخزن نفسه تنحذف.
 */
export async function loadEngineFiles<Name extends string>(
  cacheName: string,
  files: Record<Name, EngineFile>,
  onProgress: (ratio: number) => void = () => undefined,
): Promise<EngineDownload<Name>> {
  const cache = await openCache(cacheName);
  const names = Object.keys(files) as Name[];
  const progress = new Map<Name, number>();
  let fromCache = true;
  let saved = cache !== null;

  const load = async (name: Name): Promise<[Name, ArrayBuffer]> => {
    const file = files[name];
    const stored = await cache?.match(cacheKey(file));
    if (stored) {
      const data = await stored.arrayBuffer();
      if (await matches(data, file)) {
        progress.set(name, 1);
        return [name, data];
      }
      await cache?.delete(cacheKey(file));
    }

    fromCache = false;
    const data = await fetchFile(file, (ratio) => {
      progress.set(name, ratio);
      onProgress(names.reduce((sum, n) => sum + files[n].downloadShare * (progress.get(n) ?? 0), 0));
    });
    try {
      await cache?.put(cacheKey(file), new Response(data));
    } catch {
      // ما فيه مساحة مثلًا: المحرك يشتغل عادي، ونبلّغ أن الملفات ما انحفظت
      saved = false;
    }
    return [name, data];
  };

  const loaded = Object.fromEntries(await Promise.all(names.map(load))) as Record<
    Name,
    ArrayBuffer
  >;
  await removeOldFiles(cache, Object.values<EngineFile>(files));
  return { files: loaded, fromCache, saved };
}

/** يحذف نسخ الملفات القديمة، عشان ما تتراكم على الجهاز بعد كل تحديث للمحرك. */
async function removeOldFiles(cache: Cache | null, files: EngineFile[]): Promise<void> {
  if (!cache) return;
  const wanted = new Set(files.map(cacheKey));
  for (const request of await cache.keys()) {
    if (!wanted.has(request.url)) await cache.delete(request);
  }
}
