import { describe, expect, it, vi } from 'vitest';
import { api, ApiError, errorText, ERRORS, listen } from '../src/api';
import { amount, amountText } from '../src/lib/amount';
import { merge } from '../src/lib/merge';
import type { Hit } from '../src/types';

const hits = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, i) => ({ hit: from - i }) as Hit);

describe('amounts', () => {
  it('reads Persian words and plain digits', () => {
    expect(amount('۲۰ میلیون')).toBe(20000000);
    expect(amount('2,500,000')).toBe(2500000);
    expect(amount('  ')).toBeNull();
    expect(amount('ارزان')).toBeNaN();
    expect(amountText(20000000)).toBe('۲۰ میلیون');
  });
});

describe('merge', () => {
  it('keeps older pages under a fresh first page', () => {
    const merged = merge(hits(100, 1), hits(102, 53));
    expect(merged.length).toBe(102);
    expect(new Set(merged.map((h) => h.hit)).size).toBe(102);
  });
  it('trusts a short page as the whole list', () => {
    expect(merge(hits(9, 1), hits(3, 2)).map((h) => h.hit)).toEqual([3, 2]);
  });
});

describe('api', () => {
  it('names what went wrong in Persian', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"error":"price"}', { status: 400 })));
    await expect(api('POST', '/api/rules', {})).rejects.toThrow(ApiError);
    expect(errorText(new ApiError('price'))).toBe(ERRORS.price);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError()));
    await expect(api('GET', '/api/state')).rejects.toMatchObject({ code: 'offline' });
    vi.unstubAllGlobals();
  });
  it('says when the live connection is lost and reconnects', async () => {
    vi.useFakeTimers();
    const stop = new AbortController();
    const stream = () => new Response(new ReadableStream({ start: (c) => { c.enqueue(new TextEncoder().encode('data: 1\n\n')); c.close(); } }));
    const fetching = vi.fn().mockRejectedValueOnce(new TypeError()).mockImplementation(async () => stream());
    vi.stubGlobal('fetch', fetching);
    const lost: boolean[] = [];
    const changed = vi.fn(() => stop.abort());
    const done = listen(changed, (value) => lost.push(value), stop.signal);
    await vi.advanceTimersByTimeAsync(10_000);
    await done;
    expect(lost.slice(0, 2)).toEqual([true, false]);
    expect(changed).toHaveBeenCalled();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});
