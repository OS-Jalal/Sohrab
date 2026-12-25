import type { Hit } from '../types';

export const PAGE = 50;

/** A fresh first page on top of what is already listed, so new messages show without losing the older ones. */
export function merge(shown: Hit[], first: Hit[]): Hit[] {
  if (first.length < PAGE) return first;
  const oldest = first[first.length - 1].hit;
  return [...first, ...shown.filter((h) => h.hit < oldest)];
}
