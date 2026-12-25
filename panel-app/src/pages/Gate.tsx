import { type FormEvent, type ReactNode, useState } from 'react';
import { api, setKey } from '../api';
import { Field } from '../components/fields';
import { Bead, useAttempt } from '../components/ui';
import type { TelegramState } from '../types';

function Door({ title, help, children, onSubmit }: { title: string; help: ReactNode; children?: ReactNode; onSubmit?: (e: FormEvent) => void }) {
  return (
    <main className="door">
      <form onSubmit={(e) => { e.preventDefault(); onSubmit?.(e); }}>
        <div className="armband" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map((i) => <Bead key={i} index={i} size="lg" />)}</div>
        <h1>سهراب</h1>
        <h2>{title}</h2>
        <p>{help}</p>
        {children}
      </form>
    </main>
  );
}

function Secret({ label, button, send, ...input }: { label: string; button: string; send: (value: string) => void; type?: string; inputMode?: 'tel' | 'numeric'; autoComplete?: string; placeholder?: string }) {
  const [value, setValue] = useState('');
  return (
    <>
      <Field label={label}>{(i) => <input id={i} dir="ltr" autoFocus required value={value} onChange={(e) => setValue(e.target.value)} {...input} />}</Field>
      <button type="submit" className="button primary" onClick={(e) => { e.preventDefault(); if (value.trim()) send(value); }}>{button}</button>
    </>
  );
}

export function Login({ mode, done }: { mode: 'server' | 'local'; done: () => void }) {
  const attempt = useAttempt();
  if (mode === 'local') {
    return (
      <Door title="کلید پنل" help="آدرس کاملی را که «sohrab run» چاپ کرده باز کنید، یا آن را اینجا بچسبانید.">
        <Secret label="آدرس یا کلید" button="باز کردن" autoComplete="off" send={(v) => { setKey(v); done(); }} />
      </Door>
    );
  }
  return (
    <Door title="ورود به پنل" help="رمزی که برای این سرور گذاشته‌اید.">
      <Secret label="رمز پنل" button="ورود" type="password" autoComplete="current-password"
        send={(password) => void attempt(async () => { await api('POST', '/api/login', { password }); done(); })} />
    </Door>
  );
}

const STEPS = {
  signed_out: { field: 'phone', title: 'اتصال به تلگرام', help: 'شماره‌ی حسابی را بنویسید که عضو گروه‌هاست. تلگرام یک کد برایتان می‌فرستد.', label: 'شماره با کد کشور', button: 'فرستادن کد', props: { inputMode: 'tel', placeholder: '+98912…', autoComplete: 'tel' } },
  code: { field: 'code', title: 'کد تلگرام', help: 'کدی که در خود تلگرام (یا پیامک) رسیده.', label: 'کد', button: 'ادامه', props: { inputMode: 'numeric', autoComplete: 'one-time-code' } },
  password: { field: 'password', title: 'رمز دومرحله‌ای', help: 'رمزی که در تلگرام برای ورود دومرحله‌ای گذاشته‌اید.', label: 'رمز تلگرام', button: 'ورود', props: { type: 'password', autoComplete: 'off' } },
} as const;

export function TelegramSignIn({ step, refresh }: { step: Exclude<TelegramState, 'ready'>; refresh: () => void }) {
  const attempt = useAttempt();
  const [again, setAgain] = useState(false);
  if (step === 'connecting') {
    return <Door title="در حال وصل شدن به تلگرام" help="اگر طول کشید، دسترسی سرور به تلگرام یا تنظیم TG_PROXY را بررسی کنید." />;
  }
  const shown = again ? 'signed_out' : step;
  const { field, title, help, label, button, props } = STEPS[shown];
  return (
    <Door title={title} help={help}>
      <Secret key={shown} label={label} button={button} {...props}
        send={(value) => void attempt(async () => { await api('POST', `/api/telegram/${field}`, { [field]: value }); setAgain(false); refresh(); })} />
      {shown !== 'signed_out' && <button type="button" className="link" onClick={() => setAgain(true)}>تغییر شماره</button>}
    </Door>
  );
}
