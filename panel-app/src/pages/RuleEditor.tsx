import { type FormEvent, useState } from 'react';
import { api, ApiError } from '../api';
import { Beads, MessageBody, Meta } from '../components/Message';
import { Choices, Field, Group, TagField } from '../components/fields';
import { Bead, Head, useAttempt } from '../components/ui';
import { amount, amountText } from '../lib/amount';
import { fa, faDigits, KINDS, LANGUAGES } from '../lib/format';
import { draftOf, preview, TEMPLATES } from '../lib/rules';
import { go } from '../lib/router';
import type { Draft, State } from '../types';

const CHECKS: Record<string, string> = {
  any: 'یکی از کلمه‌ها', all: 'همه‌ی کلمه‌های لازم', none: 'نبودن کلمه‌های ناخواسته', languages: 'زبان', price: 'قیمت',
};
const toggled = <T,>(list: T[], value: T, on: boolean) => (on ? [...list, value] : list.filter((x) => x !== value));
const freeBead = (state: State) => [0, 1, 2, 3, 4, 5].find((b) => !state.rules.some((r) => r.bead === b)) ?? state.rules.length % 6;

export function RuleEditor({ state, id, template, refresh }: { state: State; id: number | null; template?: number; refresh: () => void }) {
  const rule = state.rules.find((r) => r.id === id);
  // the draft is taken once: live updates must not overwrite what is being typed
  const [draft, setDraft] = useState<Draft>(() =>
    draftOf(rule ?? { bead: freeBead(state), ...(template !== undefined && TEMPLATES[template]?.rule) }),
  );
  const [prices, setPrices] = useState(() => ({ price_min: amountText(draft.price_min), price_max: amountText(draft.price_max) }));
  const [chatQuery, setChatQuery] = useState('');
  const [sample, setSample] = useState('');
  const attempt = useAttempt();
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const found = preview(draft, state.recent);
  const tried = sample.trim()
    ? Object.entries(Match.check({ ...draft, enabled: true, chats: [], senders: [], kinds: [] }, { text: sample }))
    : [];
  const wanted = Match.normalize(chatQuery);
  const chats = state.chats
    .filter((c) => Match.normalize(c.title).includes(wanted))
    .sort((a, b) => Number(draft.chats.includes(b.id)) - Number(draft.chats.includes(a.id)))
    .slice(0, 100);

  const save = (event: FormEvent) => {
    event.preventDefault();
    void attempt(async () => {
      if (Number.isNaN(draft.price_min) || Number.isNaN(draft.price_max)) throw new ApiError('price');
      await (rule ? api('PUT', `/api/rules/${rule.id}`, draft) : api('POST', '/api/rules', draft));
      refresh();
      go('rules');
    }, rule ? 'تغییرات ذخیره شد.' : 'قانون ساخته شد. از پیام بعدی کار می‌کند.');
  };
  const remove = () => {
    if (!rule || !confirm(`قانون «${rule.name}» حذف شود؟ پیام‌هایی که پیدا کرده می‌مانند.`)) return;
    void attempt(async () => {
      await api('DELETE', `/api/rules/${rule.id}`);
      refresh();
      go('rules');
    }, 'قانون حذف شد.');
  };
  const money = (key: 'price_min' | 'price_max', label: string) => (
    <Field label={label}>
      {(inputId) => (
        <input id={inputId} placeholder="۲۰ میلیون" value={prices[key]} onChange={(e) => {
          setPrices((p) => ({ ...p, [key]: e.target.value }));
          set(key, amount(e.target.value));
        }} />
      )}
    </Field>
  );

  if (id !== null && !rule) return <p className="hint">این قانون دیگر وجود ندارد.</p>;
  return (
    <section>
      <Head title={rule ? `ویرایش «${rule.name}»` : 'قانون تازه'} />
      <div className="editor">
        <form onSubmit={save} noValidate>
          <Field label="نام">{(i) => <input id={i} maxLength={60} value={draft.name} placeholder="لپ‌تاپ دست دوم" onChange={(e) => set('name', e.target.value)} />}</Field>
          <Group label="مُهره">
            <div className="choices pick">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <label key={i}>
                  <input type="radio" name="bead" checked={draft.bead === i} aria-label={`مُهره‌ی ${fa(i + 1)}`} onChange={() => set('bead', i)} />
                  <Bead index={i} size="lg" />
                </label>
              ))}
            </div>
          </Group>
          <TagField label="یکی از این کلمه‌ها باشد" help="بعد از هر کلمه Enter یا ویرگول بزنید. شکل حروف، نیم‌فاصله و رقم فرقی ندارد. ستاره یعنی ادامه‌اش هر چه بود: تخفیف*" values={draft.any} onChange={(v) => set('any', v)} />
          <TagField label="همه‌ی این کلمه‌ها هم باشند" help="اختیاری" values={draft.all} onChange={(v) => set('all', v)} />
          <TagField label="هیچ‌کدام از این‌ها نباشد" help="مثلاً «خریدارم» یا «فروخته شد»" values={draft.none} onChange={(v) => set('none', v)} />
          <Group label="قیمت داخل متن، به تومان" help="قیمت‌هایی مثل «۲ میلیون و ۵۰۰ هزار» از متن خوانده می‌شوند. ریال به تومان تبدیل می‌شود.">
            <div className="pair">{money('price_min', 'از')}{money('price_max', 'تا')}</div>
          </Group>
          <Group label="گروه‌ها و کانال‌ها" help="اگر چیزی انتخاب نکنید، همه بررسی می‌شوند.">
            {state.chats.length > 8 && <input type="search" placeholder="جستجوی گروه" aria-label="جستجوی گروه" value={chatQuery} onChange={(e) => setChatQuery(e.target.value)} />}
            <div className="chat-list">
              {chats.map((c) => (
                <label key={c.id}>
                  <input type="checkbox" checked={draft.chats.includes(c.id)} onChange={(e) => set('chats', toggled(draft.chats, c.id, e.target.checked))} />
                  <span dir="auto">{c.title}</span>
                </label>
              ))}
              {chats.length === 0 && <p className="hint">گروهی نیست.</p>}
            </div>
          </Group>
          {(draft.chats.length > 0 || draft.senders.length > 0) && (
            <TagField ltr label="فرستنده" help="نام کاربری یا شناسه‌ی عددی؛ مثلاً مدیر گروه. فقط داخل گروه‌های انتخاب شده بررسی می‌شود." values={draft.senders} onChange={(v) => set('senders', v)} />
          )}
          <Group label="نوع پیام">
            <Choices name="kinds" type="checkbox" options={KINDS} isOn={(v) => draft.kinds.includes(v)} toggle={(v, on) => set('kinds', toggled(draft.kinds, v, on))} />
          </Group>
          <Group label="زبان" help="اگر متن آن‌قدر کوتاه باشد که زبانش معلوم نشود، پیام رد نمی‌شود.">
            <Choices name="languages" type="checkbox" options={LANGUAGES} isOn={(v) => draft.languages.includes(v)} toggle={(v, on) => set('languages', toggled(draft.languages, v, on))} />
          </Group>
          <Group label="هشدار">
            <Choices name="deliver" type="radio" options={{ now: 'همان لحظه', digest: `روزی یک بار، ساعت ${faDigits(state.settings.digest_at)}` }} isOn={(v) => draft.deliver === v} toggle={(v) => set('deliver', v)} />
          </Group>
          <div className="buttons sticky-actions">
            <button type="submit" className="button primary">{rule ? 'ذخیره‌ی تغییرات' : 'ساختن قانون'}</button>
            <button type="button" className="button" onClick={() => go('rules')}>انصراف</button>
            {rule && <button type="button" className="button danger" onClick={remove}>حذف قانون</button>}
          </div>
        </form>
        <aside className="trial" aria-label="امتحان قانون">
          <h3>امتحان روی پیام‌های اخیر</h3>
          <p className="score" role="status">
            {!state.recent.length ? 'هنوز پیامی برای امتحان نرسیده.' : found ? `${fa(found.length)} تا از ${fa(state.recent.length)} پیام اخیر` : 'یک شرط بنویسید تا نتیجه‌اش را ببینید.'}
          </p>
          <ol className="messages">
            {found?.slice(0, 5).map((m) => (
              <li key={`${m.chat_id}/${m.id}`} className="message">
                <Beads tags={[{ id: 0, name: draft.name || 'قانون تازه', bead: draft.bead }]} />
                <div><Meta message={m} /><MessageBody message={m} words={[...draft.any, ...draft.all]} /></div>
              </li>
            ))}
          </ol>
          <Field label="یا متن خودتان">{(i) => <textarea id={i} dir="auto" value={sample} onChange={(e) => setSample(e.target.value)} />}</Field>
          {tried.map(([key, ok]) => <p key={key} className={ok ? 'yes' : 'no'}>{ok ? '✓' : '✗'} {CHECKS[key]}</p>)}
        </aside>
      </div>
    </section>
  );
}
