export const fa = (n: number) => n.toLocaleString('fa-IR');
export const faDigits = (text: string) => text.replace(/\d/g, (d) => fa(Number(d)));

export function when(seconds: number, now = Date.now() / 1000): string {
  const gap = now - seconds;
  if (gap >= 0 && gap < 60) return 'همین حالا';
  if (gap >= 0 && gap < 3600) return `${fa(Math.floor(gap / 60))} دقیقه پیش`;
  return new Date(seconds * 1000).toLocaleString('fa-IR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}
export const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('fa-IR', { day: 'numeric', month: 'long' });

export const LANGUAGES: Record<string, string> = {
  fa: 'فارسی', en: 'انگلیسی', ar: 'عربی', fr: 'فرانسوی', de: 'آلمانی', es: 'اسپانیایی',
  it: 'ایتالیایی', ru: 'روسی', zh: 'چینی', ja: 'ژاپنی', ko: 'کره‌ای',
};
export const KINDS: Record<string, string> = {
  text: 'متن', photo: 'عکس', video: 'ویدیو', voice: 'ویس', audio: 'موسیقی',
  document: 'فایل', gif: 'گیف', sticker: 'استیکر', poll: 'نظرسنجی', link: 'لینک‌دار',
};
