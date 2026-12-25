import { useEffect, useState } from 'react';
import { api } from '../api';
import { Bars, Columns } from '../components/charts';
import { Bead, Empty, Head, useAttempt } from '../components/ui';
import { amountText } from '../lib/amount';
import { fa } from '../lib/format';
import type { Stats, State } from '../types';

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

export function Dashboard({ state }: { state: State }) {
  const [days, setDays] = useState(14);
  const [stats, setStats] = useState<Stats | null>(null);
  const attempt = useAttempt();
  useEffect(() => {
    let stale = false;
    void attempt(async () => {
      const next = await api<Stats>('GET', `/api/stats?days=${days}`);
      if (!stale) setStats(next);
    });
    return () => {
      stale = true;
    };
  }, [days, state.version, attempt]);

  const inRange = stats?.days.reduce((sum, d) => sum + d.count, 0) ?? 0;
  const priced = stats?.rules
    .map((r) => ({ ...r, values: stats.prices.filter((p) => p.rule_id === r.id).map((p) => p.price) }))
    .filter((r) => r.values.length > 0);

  return (
    <section>
      <Head title="آمار">
        <div className="segments" role="group" aria-label="بازه">
          {[7, 14, 30, 90].map((n) => (
            <button key={n} type="button" aria-pressed={days === n} onClick={() => setDays(n)}>{fa(n)} روز</button>
          ))}
        </div>
      </Head>
      {stats && (
        <dl className="totals">
          <div><dt>در این بازه</dt><dd>{fa(inRange)}</dd></div>
          <div><dt>خوانده‌نشده</dt><dd>{fa(stats.unread)}</dd></div>
          <div><dt>نشان‌شده</dt><dd>{fa(stats.saved)}</dd></div>
          <div><dt>همه‌ی پیدا شده‌ها</dt><dd>{fa(stats.total)}</dd></div>
        </dl>
      )}
      {stats && inRange === 0 && <Empty title="در این بازه چیزی پیدا نشده"><p>وقتی پیامی با قانون‌ها جور شود، نمودارها پر می‌شوند.</p></Empty>}
      {stats && inRange > 0 && (
        <div className="panels">
          <section className="panel wide"><h3>پیدا شده در هر روز</h3><Columns days={stats.days} /></section>
          <section className="panel">
            <h3>کدام قانون</h3>
            <Bars rows={stats.rules.map((r) => ({ key: r.id, count: r.count, label: <><Bead index={r.bead} />{r.name}</> }))} />
          </section>
          <section className="panel">
            <h3>کدام گروه</h3>
            <Bars rows={stats.chats.map((c) => ({ key: c.chat_id, count: c.count, label: <span dir="auto">{c.chat}</span> }))} />
          </section>
          {priced && priced.length > 0 && (
            <section className="panel wide">
              <h3>قیمت‌های دیده شده، به تومان</h3>
              <table>
                <thead><tr><th>قانون</th><th>کمترین</th><th>میانه</th><th>بیشترین</th></tr></thead>
                <tbody>
                  {priced.map((r) => (
                    <tr key={r.id}>
                      <th><Bead index={r.bead} />{r.name}</th>
                      <td>{amountText(Math.min(...r.values))}</td>
                      <td>{amountText(median(r.values))}</td>
                      <td>{amountText(Math.max(...r.values))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>
      )}
    </section>
  );
}
