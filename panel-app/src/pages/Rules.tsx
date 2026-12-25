import { useRef } from 'react';
import { api } from '../api';
import { Bead, Empty, Head, Icon, useAttempt } from '../components/ui';
import { amountText } from '../lib/amount';
import { fa } from '../lib/format';
import { draftOf, TEMPLATES } from '../lib/rules';
import { go } from '../lib/router';
import type { Rule, State } from '../types';

const summary = (r: Rule) =>
  [
    r.any.length && r.any.join('، '),
    r.all.length && `همراه ${r.all.join('، ')}`,
    r.none.length && `بدون ${r.none.join('، ')}`,
    r.price_min !== null && `از ${amountText(r.price_min)}`,
    r.price_max !== null && `تا ${amountText(r.price_max)}`,
    r.chats.length && `${fa(r.chats.length)} گروه`,
    r.deliver === 'digest' && 'خلاصه‌ی روزانه',
  ]
    .filter(Boolean)
    .join(' | ');

export function Rules({ state, refresh }: { state: State; refresh: () => void }) {
  const attempt = useAttempt();
  const file = useRef<HTMLInputElement>(null);
  const toggle = (rule: Rule) =>
    attempt(async () => {
      await api('PUT', `/api/rules/${rule.id}`, { ...draftOf(rule), enabled: !rule.enabled });
      refresh();
    }, rule.enabled ? 'قانون خاموش شد.' : 'قانون روشن شد.');

  const exportRules = () =>
    attempt(async () => {
      const data = await api('GET', '/api/rules/export');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
      link.download = 'sohrab-rules.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
  const importRules = (chosen: File) =>
    attempt(async () => {
      let data: unknown;
      try {
        data = JSON.parse(await chosen.text());
      } catch {
        data = null; // the server says what is wrong
      }
      await api('POST', '/api/rules/import', data);
      refresh();
    }, 'قانون‌ها اضافه شدند.');

  return (
    <section className="narrow">
      <Head title="قانون‌ها">
        <button type="button" className="button primary" onClick={() => go('rules/new')}><Icon name="plus" />قانون تازه</button>
      </Head>
      {state.rules.length === 0 && (
        <Empty title="هنوز قانونی ندارید"><p>یکی از نمونه‌های پایین را بردارید یا خودتان بنویسید.</p></Empty>
      )}
      <ul className="strand">
        {state.rules.map((r) => (
          <li key={r.id} className={r.enabled ? '' : 'off'}>
            <Bead index={r.bead} size="lg" />
            <button type="button" className="rule" onClick={() => go(`inbox/${r.id}`)}>
              <b>{r.name}</b>
              <span>{summary(r)}</span>
              <small>{fa(state.counts[r.id] || 0)} پیام</small>
            </button>
            <button type="button" className="button" onClick={() => go(`rules/${r.id}`)}>ویرایش</button>
            <label className="switch">
              <input type="checkbox" role="switch" checked={r.enabled} onChange={() => void toggle(r)} aria-label={`قانون ${r.name}`} />
              <span />
            </label>
          </li>
        ))}
      </ul>
      <h3>از نمونه شروع کنید</h3>
      <div className="buttons">
        {TEMPLATES.map((t, i) => (
          <button key={t.title} type="button" className="button" onClick={() => go(`rules/new/${i}`)}>{t.title}</button>
        ))}
      </div>
      <h3>جابه‌جا کردن قانون‌ها</h3>
      <div className="buttons">
        <button type="button" className="button" onClick={() => void exportRules()}>گرفتن فایل قانون‌ها</button>
        <button type="button" className="button" onClick={() => file.current?.click()}>افزودن از فایل</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => {
          const chosen = e.target.files?.[0];
          e.target.value = '';
          if (chosen) void importRules(chosen);
        }} />
      </div>
    </section>
  );
}
