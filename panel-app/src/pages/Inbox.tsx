import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { Beads, MessageBody, Meta, safeLink, wordsOf } from '../components/Message';
import { Bead, Empty, Head, Icon, Sheet, useAttempt, useWide } from '../components/ui';
import { fa } from '../lib/format';
import { merge, PAGE } from '../lib/merge';
import { go } from '../lib/router';
import type { Hit, State } from '../types';

const VIEWS = { inbox: 'همه', unread: 'خوانده‌نشده', saved: 'نشان‌شده', archived: 'بایگانی' };
type View = keyof typeof VIEWS;
type Marks = Partial<Pick<Hit, 'read' | 'saved' | 'archived'>>;

const shows = (view: View, hit: Hit) =>
  ({ inbox: !hit.archived, unread: !hit.archived && !hit.read, saved: hit.saved, archived: hit.archived })[view];

export function Inbox({ state, rule, refresh }: { state: State; rule: number | null; refresh: () => void }) {
  const [view, setView] = useState<View>('inbox');
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const attempt = useAttempt();
  const wide = useWide('(min-width: 72rem)');
  const current = state.rules.find((r) => r.id === rule);
  const wanted = `${view} ${rule} ${query}`;
  const listed = useRef('');
  const opening = useRef<number | null>(null);
  opening.current = open;

  const path = useCallback(
    (before?: number) =>
      `/api/hits?${new URLSearchParams({ q: query, view, ...(rule !== null && { rule: String(rule) }), ...(before && { before: String(before) }) })}`,
    [query, view, rule],
  );

  useEffect(() => {
    let stale = false;
    const fresh = listed.current !== wanted;
    const timer = setTimeout(
      () =>
        void attempt(async () => {
          const first = await api<Hit[]>('GET', path());
          if (stale) return;
          listed.current = wanted;
          setHits((shown) => {
            if (fresh || !shown) return first;
            const next = merge(shown, first);
            // the message being read stays, even when it no longer belongs to this view
            const reading = shown.find((h) => h.hit === opening.current);
            return reading && !next.some((h) => h.hit === reading.hit) ? [...next, reading].sort((a, b) => b.hit - a.hit) : next;
          });
          if (fresh || first.length < PAGE) setMore(first.length === PAGE);
        }),
      fresh && query ? 250 : 0,
    );
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [wanted, state.version, path, attempt, query]);

  const mark = (ids: number[], marks: Marks, done?: string) =>
    attempt(async () => {
      await api('PATCH', '/api/hits', { ids, ...marks });
      // the message being read stays listed even when it no longer belongs to this view
      setHits((shown) => shown?.map((h) => (ids.includes(h.hit) ? { ...h, ...marks } : h)).filter((h) => h.hit === opening.current || shows(view, h)) ?? null);
      refresh();
    }, done);

  const choose = (hit: Hit) => {
    opening.current = hit.hit; // marking runs before the next render
    setOpen(hit.hit);
    if (!hit.read) void mark([hit.hit], { read: true });
  };
  const opened = hits?.find((h) => h.hit === open);
  const unread = hits?.filter((h) => !h.read).map((h) => h.hit) ?? [];

  const detail = opened && (
    <article className="detail">
      <div className="detail-head">
        <Beads tags={opened.rules} />
        <Meta message={opened} copies={opened.copies} />
        <button type="button" className="icon-button" aria-label="بستن" onClick={() => setOpen(null)}><Icon name="close" /></button>
      </div>
      <MessageBody message={opened} words={wordsOf(opened.rules, state.rules)} />
      <p className="found-by">پیدا شده با: {opened.rules.map((r) => r.name).join('، ')}</p>
      <div className="buttons">
        {safeLink(opened.link) && (
          <a className="button primary" href={opened.link!} target="_blank" rel="noopener"><Icon name="out" />دیدن در تلگرام</a>
        )}
        <button type="button" className="button" aria-pressed={opened.saved} onClick={() => void mark([opened.hit], { saved: !opened.saved })}>
          <Icon name="star" filled={opened.saved} />{opened.saved ? 'برداشتن نشان' : 'نشان کردن'}
        </button>
        <button
          type="button"
          className="button"
          onClick={() => {
            setOpen(null);
            void mark([opened.hit], { archived: !opened.archived }, opened.archived ? 'از بایگانی برگشت.' : 'بایگانی شد.').then(() =>
              setHits((shown) => shown?.filter((h) => shows(view, h)) ?? null),
            );
          }}
        >
          <Icon name="archive" />{opened.archived ? 'بیرون آوردن' : 'بایگانی'}
        </button>
      </div>
    </article>
  );

  return (
    <div className={`inbox${wide && opened ? ' split' : ''}`}>
      <section>
        <Head title={current ? current.name : 'پیام‌ها'}>
          {current && <button type="button" className="button" onClick={() => go(`rules/${current.id}`)}>ویرایش قانون</button>}
          {current && <button type="button" className="button" onClick={() => go('inbox')}>همه‌ی قانون‌ها</button>}
        </Head>
        <label className="search">
          <Icon name="search" />
          <input type="search" placeholder="جستجو در متن و نام گروه" aria-label="جستجو" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="toolbar">
          <div className="segments" role="group" aria-label="نمایش">
            {(Object.keys(VIEWS) as View[]).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => { setView(v); setOpen(null); }}>
                {VIEWS[v]}
                {v === 'unread' && state.unread > 0 && <small>{fa(state.unread)}</small>}
              </button>
            ))}
          </div>
          {unread.length > 0 && (
            <button type="button" className="link" onClick={() => void mark(unread, { read: true }, 'همه خوانده شد.')}>
              <Icon name="check" />خواندم
            </button>
          )}
        </div>
        {hits && hits.length === 0 && (
          state.rules.length === 0 ? (
            <Empty title="اولین قانون را بسازید">
              <p>بگویید دنبال چه هستید؛ مثلاً «لپ‌تاپ زیر ۳۰ میلیون». سهراب بین پیام‌های گروه‌ها می‌گردد و فقط همان‌ها را خبر می‌دهد.</p>
              <button type="button" className="button primary" onClick={() => go('rules/new')}>ساختن قانون</button>
            </Empty>
          ) : (
            <Empty title={query ? 'پیامی با این متن نیست' : 'اینجا هنوز چیزی نیست'}>
              <p>{query ? 'کلمه‌ی دیگری را امتحان کنید.' : 'وقتی پیامی پیدا شود، همین‌جا می‌بینید.'}</p>
            </Empty>
          )
        )}
        <ol className="messages">
          {hits?.map((h) => (
            <li key={h.hit}>
              <button type="button" className={`message${h.read ? '' : ' unread'}`} aria-current={open === h.hit} onClick={() => choose(h)}>
                <Beads tags={h.rules} />
                <div>
                  <Meta message={h} copies={h.copies} />
                  <MessageBody message={h} words={wordsOf(h.rules, state.rules)} />
                </div>
                {h.saved && <span className="saved-flag"><Icon name="star" filled /></span>}
              </button>
            </li>
          ))}
        </ol>
        {more && hits && hits.length > 0 && (
          <button
            type="button"
            className="button"
            onClick={() => void attempt(async () => {
              const older = await api<Hit[]>('GET', path(hits[hits.length - 1].hit));
              setHits((shown) => [...(shown ?? []), ...older]);
              setMore(older.length === PAGE);
            })}
          >
            پیام‌های قدیمی‌تر
          </button>
        )}
        {!hits && <p className="hint">در حال خواندن…</p>}
      </section>
      {wide && detail}
      {!wide && detail && <Sheet label="پیام" onClose={() => setOpen(null)}>{detail}</Sheet>}
    </div>
  );
}

export const RuleChips = ({ state, rule }: { state: State; rule: number | null }) => (
  <nav className="chips" aria-label="قانون‌ها">
    {state.rules.map((r) => (
      <button key={r.id} type="button" aria-pressed={r.id === rule} className={r.enabled ? '' : 'off'} onClick={() => go(r.id === rule ? 'inbox' : `inbox/${r.id}`)}>
        <Bead index={r.bead} />
        <span>{r.name}</span>
        <small>{r.enabled ? fa(state.counts[r.id] || 0) : 'خاموش'}</small>
      </button>
    ))}
  </nav>
);
