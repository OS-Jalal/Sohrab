import { useState } from 'react';
import { api } from '../api';
import { Field } from '../components/fields';
import { Head, useAttempt } from '../components/ui';
import { fa, when } from '../lib/format';
import { applyTheme, type Theme, theme } from '../lib/theme';
import type { Settings as Values, State } from '../types';

export function Settings({ state, refresh, signOut }: { state: State; refresh: () => void; signOut?: () => void }) {
  const { settings } = state;
  const attempt = useAttempt();
  const [quiet, setQuiet] = useState({ from: settings.quiet_from ?? '', to: settings.quiet_to ?? '' });
  const [digest, setDigest] = useState(settings.digest_at);
  const [look, setLook] = useState<Theme>(theme);
  const save = (values: Partial<Values>, done: string) =>
    attempt(async () => {
      await api('PUT', '/api/settings', values);
      refresh();
    }, done);
  const paused = settings.paused_until * 1000 > Date.now();
  const download = (format: 'csv' | 'json') =>
    attempt(async () => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await api<Blob>('GET', `/api/export.${format}`));
      link.download = `sohrab.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });

  return (
    <section className="narrow settings">
      <Head title="تنظیمات" />
      <section>
        <h3>هشدارها</h3>
        <p className="hint">
          {state.alerts === 'bot' ? 'هشدارها را بات خودتان می‌فرستد، پس گوشی زنگ می‌خورد.'
            : 'هشدارها به Saved Messages می‌روند و تلگرام برای آن‌ها زنگ نمی‌زند. برای شنیدن صدا، یک بات بسازید و SOHRAB_BOT_TOKEN را تنظیم کنید.'}
        </p>
        {state.waiting > 0 && <p>{fa(state.waiting)} هشدار در صف است.</p>}
        {paused && <p>هشدارها تا {when(settings.paused_until)} قطع است.</p>}
        <div className="buttons">
          {paused ? (
            <button type="button" className="button primary" onClick={() => void save({ paused_until: 0 }, 'هشدارها وصل شد.')}>وصل کردن هشدارها</button>
          ) : (
            [1, 8, 24].map((n) => (
              <button key={n} type="button" className="button" onClick={() => void save({ paused_until: Math.floor(Date.now() / 1000) + n * 3600 }, `هشدارها تا ${fa(n)} ساعت قطع شد.`)}>
                قطع تا {fa(n)} ساعت
              </button>
            ))
          )}
        </div>
      </section>
      <section>
        <h3>ساعت‌های سکوت</h3>
        <p className="hint">هشدارهای این بازه جمع می‌شوند و آخرش با هم می‌رسند.</p>
        <div className="pair">
          <Field label="از">{(i) => <input id={i} type="time" value={quiet.from} onChange={(e) => setQuiet({ ...quiet, from: e.target.value })} />}</Field>
          <Field label="تا">{(i) => <input id={i} type="time" value={quiet.to} onChange={(e) => setQuiet({ ...quiet, to: e.target.value })} />}</Field>
        </div>
        <div className="buttons">
          <button type="button" className="button primary" onClick={() => void save({ quiet_from: quiet.from, quiet_to: quiet.to || '' }, 'ساعت‌های سکوت ذخیره شد.')}>ذخیره</button>
          {settings.quiet_from && (
            <button type="button" className="button" onClick={() => { setQuiet({ from: '', to: '' }); void save({ quiet_from: null, quiet_to: null }, 'ساعت سکوت برداشته شد.'); }}>بدون سکوت</button>
          )}
        </div>
      </section>
      <section>
        <h3>خلاصه‌ی روزانه</h3>
        <p className="hint">قانون‌هایی که هشدارشان روزی یک بار است، در این ساعت می‌رسند.</p>
        <div className="buttons">
          <input type="time" aria-label="ساعت خلاصه" value={digest} onChange={(e) => setDigest(e.target.value)} />
          <button type="button" className="button primary" onClick={() => void save({ digest_at: digest }, 'ساعت خلاصه ذخیره شد.')}>ذخیره</button>
        </div>
      </section>
      <section>
        <h3>ظاهر</h3>
        <div className="segments" role="group" aria-label="ظاهر">
          {([['auto', 'مثل دستگاه'], ['light', 'روشن'], ['dark', 'تیره']] as const).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={look === value} onClick={() => { applyTheme(value); setLook(value); }}>{label}</button>
          ))}
        </div>
      </section>
      <section>
        <h3>پیام‌های ذخیره شده</h3>
        <p className="hint">فقط روی دستگاهی که سهراب اجرا می‌شود نگه داشته می‌شوند. پیام‌های نشان‌شده پاک نمی‌شوند.</p>
        <Field label="نگه‌داری تا">
          {(i) => (
            <select id={i} value={settings.keep_days} onChange={(e) => void save({ keep_days: Number(e.target.value) }, 'ذخیره شد.')}>
              {[[7, '۷ روز'], [30, '۳۰ روز'], [90, '۹۰ روز'], [365, 'یک سال'], [0, 'همیشه']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          )}
        </Field>
        <div className="buttons">
          <button type="button" className="button" onClick={() => void download('csv')}>دانلود CSV</button>
          <button type="button" className="button" onClick={() => void download('json')}>دانلود JSON</button>
          <button type="button" className="button danger" onClick={() => {
            if (!confirm('همه‌ی پیام‌های پیدا شده، حتی نشان‌شده‌ها، برای همیشه پاک شوند؟ قانون‌ها می‌مانند.')) return;
            void attempt(async () => { await api('DELETE', '/api/hits'); refresh(); }, 'پیام‌ها پاک شد.');
          }}>پاک کردن پیام‌ها</button>
        </div>
      </section>
      {signOut && (
        <section>
          <h3>خروج از پنل</h3>
          <div className="buttons"><button type="button" className="button" onClick={signOut}>خروج</button></div>
        </section>
      )}
    </section>
  );
}
