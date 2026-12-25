import type { Draft, Message } from '../types';

export const BLANK: Draft = {
  name: '', enabled: true, bead: 0, chats: [], senders: [], any: [], all: [], none: [],
  languages: [], kinds: [], price_min: null, price_max: null, deliver: 'now',
};

export const TEMPLATES: { title: string; rule: Partial<Draft> }[] = [
  { title: 'لپ‌تاپ دست دوم', rule: { name: 'لپ‌تاپ زیر ۳۰ میلیون', any: ['لپ تاپ', 'لپتاپ'], none: ['خریدارم', 'فروخته شد'], price_max: 30_000_000 } },
  { title: 'آگهی دورکاری', rule: { name: 'دورکاری برنامه‌نویسی', any: ['دورکاری', 'دورکار', 'remote'] } },
  { title: 'امتحان و کلاس', rule: { name: 'امتحان و کلاس', any: ['امتحان*', 'کلاس*', 'مهلت'] } },
];

/** A rule without its id, ready to send. */
export function draftOf(rule: Partial<Draft> & { id?: number }): Draft {
  const { id: _, ...rest } = rule;
  return structuredClone({ ...BLANK, ...rest });
}

/** The recent messages the rule would have caught, newest first; null while it sets no condition. */
export function preview(draft: Draft, recent: Message[]): Message[] | null {
  const probe = { ...draft, enabled: true };
  const conditions = Object.keys(Match.check(probe, { text: '', kind: 'text' })).filter((k) => k !== 'none');
  return conditions.length ? recent.filter((m) => Match.matches(probe, m)).reverse() : null;
}
