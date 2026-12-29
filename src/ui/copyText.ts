/**
 * ينسخ النص للحافظة ويرجّع هل نجح.
 * navigator.clipboard ما يشتغل على http من الشبكة المحلية، فنرجع للطريقة القديمة.
 */
export async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // نجرّب الطريقة القديمة
    }
  }
  return copyOldWay(text);
}

/**
 * ينسخ نصًا يحتاج لحظة ليجهز. Safari يقبل النسخ داخل الضغطة فقط، فيأخذ الوعد نفسه لا نتيجته.
 */
export async function copyLater(text: Promise<string>): Promise<boolean> {
  if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
    try {
      const blob = text.then((ready) => new Blob([ready], { type: 'text/plain' }));
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      return true;
    } catch {
      // نجرّب الطريقة العادية
    }
  }
  return text.then(copyText, () => false);
}

function copyOldWay(text: string): boolean {
  const area = document.createElement('textarea');
  area.value = text;
  area.readOnly = true;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  area.setSelectionRange(0, text.length);
  const copied = document.execCommand('copy');
  area.remove();
  return copied;
}
