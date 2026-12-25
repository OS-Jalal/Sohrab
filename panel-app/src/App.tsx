import { useCallback, useEffect, useState } from 'react';
import { api, ERRORS } from './api';
import { Bead, Icon, type IconName, ToastProvider } from './components/ui';
import { fa } from './lib/format';
import { go, useRoute } from './lib/router';
import { Dashboard } from './pages/Dashboard';
import { Login, TelegramSignIn } from './pages/Gate';
import { Inbox, RuleChips } from './pages/Inbox';
import { Live } from './pages/Live';
import { RuleEditor } from './pages/RuleEditor';
import { Rules } from './pages/Rules';
import { Settings } from './pages/Settings';
import { useLive } from './useLive';

const TABS: [string, string, IconName][] = [
  ['inbox', 'پیام‌ها', 'inbox'],
  ['rules', 'قانون‌ها', 'rules'],
  ['live', 'زنده', 'live'],
  ['stats', 'آمار', 'stats'],
  ['settings', 'تنظیمات', 'settings'],
];

interface Mode {
  mode: 'server' | 'local';
  signed_in: boolean;
}

function Panel({ mode, signedOut }: { mode: Mode['mode']; signedOut: () => void }) {
  const { state, offline, refresh } = useLive(signedOut);
  const [page, first, second] = useRoute();
  useEffect(() => {
    scrollTo(0, 0); // braces matter: newer browsers return a promise here, which React would call as a cleanup
  }, [page, first]);
  if (!state) return <p className="loading">{offline ? ERRORS.offline : 'در حال باز کردن پنل…'}</p>;
  if (state.telegram && state.telegram !== 'ready') return <TelegramSignIn step={state.telegram} refresh={refresh} />;

  const rule = page === 'inbox' && first ? Number(first) : null;
  const signOut = mode === 'server' ? () => void api('POST', '/api/logout').then(signedOut) : undefined;
  return (
    <div className="shell">
      <aside className="rail">
        <h1>سهراب</h1>
        <nav aria-label="بخش‌ها">
          {TABS.map(([path, label, icon]) => (
            <button key={path} type="button" aria-current={page === path ? 'page' : undefined} onClick={() => go(path)}>
              <Icon name={icon} />
              <span>{label}</span>
              {path === 'inbox' && state.unread > 0 && <small>{fa(state.unread)}</small>}
            </button>
          ))}
        </nav>
        <ul className="armlet" aria-label="قانون‌ها">
          {state.rules.map((r) => (
            <li key={r.id}>
              <button type="button" className={r.enabled ? '' : 'off'} aria-current={rule === r.id ? 'true' : undefined} onClick={() => go(`inbox/${r.id}`)}>
                <Bead index={r.bead} size="lg" />
                <span>{r.name}</span>
                <small>{r.enabled ? fa(state.counts[r.id] || 0) : 'خاموش'}</small>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="button new-rule" onClick={() => go('rules/new')}><Icon name="plus" />قانون تازه</button>
      </aside>
      <main>
        {window.sohrabDemo && <p className="banner">نسخه‌ی نمایشی: گروه‌ها، پیام‌ها و قیمت‌ها ساختگی‌اند و چیزی ذخیره نمی‌شود.</p>}
        {offline && <p className="banner bad" role="alert">{ERRORS.offline} دوباره تلاش می‌شود…</p>}
        {page === 'rules' && first ? (
          <RuleEditor key={`${first}/${second}`} state={state} refresh={refresh} id={first === 'new' ? null : Number(first)} template={second === undefined ? undefined : Number(second)} />
        ) : page === 'rules' ? (
          <Rules state={state} refresh={refresh} />
        ) : page === 'live' ? (
          <Live state={state} />
        ) : page === 'stats' ? (
          <Dashboard state={state} />
        ) : page === 'settings' ? (
          <Settings state={state} refresh={refresh} signOut={signOut} />
        ) : (
          <>
            {state.rules.length > 0 && <RuleChips state={state} rule={rule} />}
            <Inbox key={rule ?? 'all'} state={state} rule={rule} refresh={refresh} />
          </>
        )}
      </main>
    </div>
  );
}

export function App() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [failed, setFailed] = useState(false);
  const check = useCallback(async () => {
    if (window.sohrabDemo) return setMode({ mode: 'local', signed_in: true });
    try {
      setMode(await api<Mode>('GET', '/api/mode'));
      setFailed(false);
    } catch {
      setFailed(true);
      setTimeout(() => void check(), 3000);
    }
  }, []);
  useEffect(() => void check(), [check]);
  const signedOut = useCallback(() => setMode((m) => m && { ...m, signed_in: false }), []);

  return (
    <ToastProvider>
      {!mode ? (
        <p className="loading">{failed ? ERRORS.offline : 'در حال باز کردن پنل…'}</p>
      ) : mode.signed_in ? (
        <Panel mode={mode.mode} signedOut={signedOut} />
      ) : (
        <Login mode={mode.mode} done={() => void check()} />
      )}
    </ToastProvider>
  );
}
