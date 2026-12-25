// One hue throughout: rules are told apart by their name and bead, never by colour alone.
import { type ReactNode, useState } from 'react';
import { day, fa } from '../lib/format';

export function Columns({ days }: { days: { date: string; count: number }[] }) {
  const [at, setAt] = useState<number | null>(null);
  const top = Math.max(1, ...days.map((d) => d.count));
  const shown = days[at ?? days.length - 1];
  return (
    <figure className="columns">
      <p className="reading">{day(shown.date)}: <b>{fa(shown.count)}</b> پیام</p>
      <div className="bars" onPointerLeave={() => setAt(null)}>
        <span className="max">{fa(top)}</span>
        {days.map((d, i) => (
          <button key={d.date} type="button" aria-label={`${day(d.date)}: ${fa(d.count)}`} aria-current={i === at}
            onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onClick={() => setAt(i)}>
            <span style={{ height: `${(d.count / top) * 100}%` }} />
          </button>
        ))}
      </div>
      <div className="axis"><span>{day(days[0].date)}</span><span>{day(days[days.length - 1].date)}</span></div>
    </figure>
  );
}

export function Bars({ rows }: { rows: { key: number; label: ReactNode; count: number }[] }) {
  const top = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="hbars">
      {rows.map((r) => (
        <li key={r.key}>
          <span className="name">{r.label}</span>
          <span className="track"><span style={{ width: `${(r.count / top) * 100}%` }} /></span>
          <b>{fa(r.count)}</b>
        </li>
      ))}
    </ul>
  );
}
