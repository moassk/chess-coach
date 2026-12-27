export type SaveFileResult = 'saved' | 'cancelled';

/**
 * يعطي اللاعب ملفًا يحفظه.
 * على الجوال ورقة المشاركة وفيها «حفظ في الملفات»، لأن التنزيل المباشر لا يعمل من أيقونة iOS.
 * على الكمبيوتر تنزيل عادي.
 */
export async function saveFile(name: string, text: string): Promise<SaveFileResult> {
  const file = new File([text], name, { type: 'application/json' });
  const touch = window.matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'saved';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
      // المشاركة ممنوعة هنا: ننزّله عاديًا
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // بعد أن يبدأ المتصفح القراءة
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'saved';
}
