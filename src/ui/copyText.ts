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
