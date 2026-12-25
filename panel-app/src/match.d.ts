// public/match.js, loaded before the app: the browser's copy of the matching rules.
import type { Draft, Message } from './types';

declare global {
  const Match: {
    normalize(text: string): string;
    prices(text: string): number[];
    check(rule: Draft, message: Partial<Message> & { text: string }): Record<string, boolean>;
    matches(rule: Draft, message: Message): boolean;
    spans(text: string, words: string[]): [number, number][];
  };
  interface Window {
    sohrabDemo?: (method: string, path: string, body?: unknown) => Promise<unknown>;
  }
}
