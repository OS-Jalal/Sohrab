import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../src/components/ui';
import { Dashboard } from '../src/pages/Dashboard';
import { TelegramSignIn } from '../src/pages/Gate';
import { Inbox } from '../src/pages/Inbox';
import { RuleEditor } from '../src/pages/RuleEditor';
import { BLANK, preview } from '../src/lib/rules';
import type { Hit, Message, State } from '../src/types';

const message: Message = {
  id: 1, chat_id: -1, chat: 'بازار', date: 1_800_000_000, sender: null, sender_id: null, sender_username: null,
  text: 'لپ‌تاپ تمیز', kind: 'text', link: null,
};
const rule = { ...BLANK, id: 1, name: 'لپ‌تاپ', any: ['لپ تاپ'] };
const hit: Hit = { ...message, hit: 1, rules: [{ id: 1, name: 'لپ‌تاپ', bead: 0 }], read: false, saved: false, archived: false, copies: 0 };
const state: State = {
  version: '1', rules: [rule], counts: { 1: 1 }, recent: [message], seen: 1, waiting: 0, unread: 1, chats: [], alerts: 'bot',
  settings: { quiet_from: null, quiet_to: null, digest_at: '21:00', keep_days: 90, paused_until: 0 },
};
const show = (node: React.ReactNode) => render(<ToastProvider>{node}</ToastProvider>);

describe('inbox', () => {
  it('highlights the words and marks a message read when it is opened', async () => {
    const calls: [string, string, unknown][] = [];
    window.sohrabDemo = vi.fn(async (method, path, body) => {
      calls.push([method, path, body]);
      return method === 'GET' ? [hit] : { changed: 1 };
    });
    const refresh = vi.fn();
    const { container } = show(<Inbox state={state} rule={null} refresh={refresh} />);
    await waitFor(() => expect(container.querySelector('mark')?.textContent).toBe('لپ‌تاپ'));
    fireEvent.click(container.querySelector('button.message')!);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(calls).toContainEqual(['PATCH', '/api/hits', { ids: [1], read: true }]);
    expect(container.querySelector('button.message.unread')).toBeNull();
  });
});

describe('inbox, unread view', () => {
  it('keeps the message open after it stops being unread', async () => {
    let read = false;
    window.sohrabDemo = async (method, path) => {
      if (method === 'PATCH') { read = true; return { changed: 1 }; }
      return path.includes('view=unread') && read ? [] : [hit];
    };
    const node = (version: string) => <ToastProvider><Inbox state={{ ...state, version }} rule={null} refresh={() => {}} /></ToastProvider>;
    const { container, rerender } = render(node('1'));
    fireEvent.click(screen.getByRole('button', { name: /خوانده‌نشده/ }));
    await waitFor(() => expect(container.querySelector('button.message')).toBeTruthy());
    fireEvent.click(container.querySelector('button.message')!);
    await waitFor(() => expect(read).toBe(true));
    rerender(node('2'));
    await new Promise((done) => setTimeout(done, 50));
    expect(container.querySelector('.detail')).toBeTruthy();
  });
});

describe('telegram sign-in', () => {
  it('lets a wrong number be changed', () => {
    render(<ToastProvider><TelegramSignIn step="code" refresh={() => {}} /></ToastProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'تغییر شماره' }));
    expect(screen.getByLabelText('شماره با کد کشور')).toBeTruthy();
  });
});

describe('rules', () => {
  it('previews what a draft would catch, and nothing while it says nothing', () => {
    expect(preview({ ...BLANK }, [message])).toBeNull();
    expect(preview({ ...BLANK, any: ['لپ تاپ'] }, [message, { ...message, id: 2, text: 'میز' }])).toEqual([message]);
  });
  it('does not lose what is being typed when the state changes', async () => {
    const view = show(<RuleEditor state={state} id={1} refresh={() => {}} />);
    const name = screen.getByLabelText('نام') as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'تازه' } });
    view.rerender(<ToastProvider><RuleEditor state={{ ...state, version: '2', rules: [{ ...rule, name: 'دیگر' }] }} id={1} refresh={() => {}} /></ToastProvider>);
    expect((screen.getByLabelText('نام') as HTMLInputElement).value).toBe('تازه');
  });
});

describe('dashboard', () => {
  it('says so when there is nothing to chart', async () => {
    window.sohrabDemo = async () => ({ days: [{ date: '2026-01-01', count: 0 }], rules: [], chats: [], prices: [], total: 0, unread: 0, saved: 0 });
    show(<Dashboard state={state} />);
    await waitFor(() => expect(screen.getByText('در این بازه چیزی پیدا نشده')).toBeTruthy());
  });
});
