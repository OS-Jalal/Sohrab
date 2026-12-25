import type { ReactNode } from 'react';
import { KINDS, fa, when } from '../lib/format';
import type { Message as Data, Rule, Tag } from '../types';
import { Bead } from './ui';

export function Marked({ text, words }: { text: string; words: string[] }) {
  const parts: ReactNode[] = [];
  let end = 0;
  for (const [a, b] of Match.spans(text, words)) {
    parts.push(text.slice(end, a), <mark key={a}>{text.slice(a, b)}</mark>);
    end = b;
  }
  parts.push(text.slice(end));
  return <>{parts}</>;
}

/** The words to highlight: those of the rules that found the message, as the rules are now. */
export const wordsOf = (tags: Tag[], rules: Rule[]) =>
  tags.flatMap((t) => {
    const rule = rules.find((r) => r.id === t.id) ?? (t as Partial<Rule>);
    return [...(rule.any ?? []), ...(rule.all ?? [])];
  });

export const safeLink = (link: string | null) => (link && /^https:\/\/t\.me\//.test(link) ? link : null);

export function MessageBody({ message, words }: { message: Data; words: string[] }) {
  return (
    <>
      {message.reply && <p className="reply" dir="auto">{message.reply}</p>}
      {message.text ? (
        <p className="text" dir="auto"><Marked text={message.text} words={words} /></p>
      ) : (
        <p className="hint">{message.protected ? 'این گروه اجازه‌ی کپی نمی‌دهد؛ متن را در تلگرام ببینید.' : 'بدون متن'}</p>
      )}
    </>
  );
}

export function Meta({ message, copies = 0 }: { message: Data; copies?: number }) {
  return (
    <p className="meta">
      <b>{message.chat}</b>
      {message.sender && <span>{message.sender}</span>}
      <time>{when(message.date)}</time>
      {message.kind !== 'text' && <span>{KINDS[message.kind]}</span>}
      {copies > 0 && <span className="copies">{fa(copies)} بار دیگر هم فرستاده شده</span>}
    </p>
  );
}

export function Beads({ tags }: { tags: Tag[] }) {
  return (
    <div className="beads">
      {tags.length ? tags.map((t) => <Bead key={t.id} index={t.bead} title={t.name} />) : <span className="hole" />}
    </div>
  );
}
