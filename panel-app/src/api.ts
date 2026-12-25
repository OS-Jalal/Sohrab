// Talking to the server: one function for requests, one for the live events, and the errors in Persian.

export const ERRORS: Record<string, string> = {
  name: 'برای قانون یک نام بنویسید (تا ۶۰ حرف).',
  matches_everything: 'این قانون همه‌ی پیام‌ها را پیدا می‌کند. یک کلمه، گروه، زبان، نوع پیام یا قیمت اضافه کنید.',
  senders_need_chat: 'برای شرط فرستنده، اول گروهش را انتخاب کنید.',
  price: 'قیمت را درست بنویسید؛ مثلاً «۲۰ میلیون». کمترین نباید از بیشترین بزرگ‌تر باشد.',
  too_many_words: 'حداکثر ۵۰ کلمه و هر کدام تا ۱۰۰ حرف.',
  gone: 'این قانون قبلاً حذف شده است.',
  time: 'ساعت را کامل بنویسید؛ مثلاً ۲۳:۰۰.',
  bad_rule: 'این اطلاعات درست نیست. دوباره بررسی کنید.',
  password: 'رمز درست نیست.',
  slow_down: 'چند بار اشتباه وارد شد. ۱۵ دقیقه‌ی دیگر دوباره امتحان کنید.',
  phone: 'شماره را با کد کشور بنویسید؛ مثلاً ‎+98912…',
  code: 'کد درست نیست یا منقضی شده. کد تازه بگیرید.',
  flood: 'تلگرام می‌گوید کمی صبر کنید و بعد دوباره امتحان کنید.',
  step: 'این مرحله گذشته است. صفحه را تازه کنید.',
  offline: 'پنل به سهراب وصل نیست. مطمئن شوید برنامه در حال اجراست.',
};

export class ApiError extends Error {
  constructor(public code: string, public status = 0) {
    super(code);
  }
}
export const errorText = (error: unknown) =>
  (error instanceof ApiError && ERRORS[error.code]) || 'انجام نشد. دوباره امتحان کنید.';

const KEY = 'sohrab-key';
/** The local panel is opened as http://127.0.0.1:8717/#<key>. */
export function takeKey(): void {
  const hash = location.hash.slice(1);
  if (hash.length > 10 && !hash.startsWith('/')) {
    sessionStorage.setItem(KEY, hash);
    history.replaceState(null, '', location.pathname);
  }
}
export const setKey = (value: string) => sessionStorage.setItem(KEY, value.includes('#') ? value.split('#')[1] : value.trim());
const headers = () => ({ 'X-Sohrab-Key': sessionStorage.getItem(KEY) || '', 'X-Sohrab': '1' });

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (window.sohrabDemo) {
    try {
      return (await window.sohrabDemo(method, path, body)) as T;
    } catch (error) {
      throw new ApiError((error as Error).message, 400);
    }
  }
  let response: Response;
  try {
    response = await fetch(path, { method, headers: headers(), body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError('offline');
  }
  if (path.startsWith('/api/export') && response.ok) return (await response.blob()) as T;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error || 'offline', response.status);
  return data as T;
}

/**
 * Calls `changed` whenever the server says something is new, until the signal aborts.
 * Read with fetch, not EventSource, because the local panel has to send its key in a header.
 */
export async function listen(changed: () => void, offline: (lost: boolean) => void, signal: AbortSignal): Promise<void> {
  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
  while (!signal.aborted) {
    if (window.sohrabDemo) {
      await wait(2000);
      if (!signal.aborted && !document.hidden) changed();
      continue;
    }
    try {
      const response = await fetch('/api/events', { headers: headers(), signal });
      if (response.status === 401) {
        changed(); // the next request reports that the sign-in is over
        return;
      }
      if (!response.ok || !response.body) throw new Error();
      offline(false);
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      // the server speaks at least every 20 seconds; silence means a dead connection, common on phones
      for (;;) {
        const quiet = setTimeout(() => void reader.cancel(), 45_000);
        const { done, value } = await reader.read();
        clearTimeout(quiet);
        if (done) break;
        if (value.includes('data:')) changed();
      }
    } catch {
      if (signal.aborted) return;
    }
    offline(true);
    await wait(3000);
  }
}
