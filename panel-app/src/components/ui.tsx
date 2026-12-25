import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { errorText } from '../api';

// Beads 0 to 5 keep the shapes people know from the first version.
const CUTS = [
  <><path className="cut" d="M7 7h10v10H7z" /><path className="cut" d="M12 4.9 19.1 12 12 19.1 4.9 12z" /><circle cx="12" cy="12" r="2.4" /></>,
  <><circle className="cut" cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="4.4" /><circle className="cut" cx="12" cy="12" r="1.8" /></>,
  <path className="cut" d="M3.5 8.2h17l1 2.2h-19zM2.5 13.6h19l-1 2.2h-17z" />,
  <path className="cut" d="M12 11C8 8 9 5 12 3.6 15 5 16 8 12 11zM12 13c4 3 3 6 0 7.4-3-1.4-4-4.4 0-7.4zM11 12c-3 4-6 3-7.4 0C5 9 8 8 11 12zM13 12c3-4 6-3 7.4 0-1.4 3-4.4 4-7.4 0z" />,
  <><path className="cut" d="M12 5 18.5 16.5H5.5z" /><circle cx="12" cy="12.8" r="2.2" /></>,
  <path className="cut" d="m2 13 4-5 4 5 4-5 4 5 3.5-4.3.6 3.3L18 17l-4-5-4 5-4-5-3 4z" />,
];
export function Bead({ index, title, size }: { index: number; title?: string; size?: 'lg' }) {
  return (
    <svg className={`bead b${index}${size ? ' lg' : ''}`} viewBox="0 0 24 24" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <circle cx="12" cy="12" r="11" />
      {CUTS[index]}
    </svg>
  );
}

const PATHS = {
  inbox: 'M4 13h4l2 3h4l2-3h4M4 13l3-8h10l3 8v6H4z',
  rules: 'M12 3v2M12 19v2M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0M5 12H3M21 12h-2',
  live: 'M4 12h3l3-7 4 14 3-7h3',
  stats: 'M5 20V11M12 20V4M19 20v-6',
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 1 0 0-14M20 20l-4-4',
  star: 'm12 4 2.4 5 5.6.7-4 3.9 1 5.4-5-2.7L7 19l1-5.4-4-3.9 5.6-.7z',
  archive: 'M4 7h16v3H4zM5 10v10h14V10M10 14h4',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'm5 12 5 5 9-10',
  back: 'm9 5 7 7-7 7',
  out: 'M14 4h6v6M20 4l-9 9M10 6H5v13h13v-5',
} as const;
export type IconName = keyof typeof PATHS;
export const Icon = ({ name, filled }: { name: IconName; filled?: boolean }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" fill={filled ? 'currentColor' : 'none'}>
    <path d={PATHS[name]} />
  </svg>
);

const Toast = createContext<(text: string) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState('');
  const timer = useRef<number>(undefined);
  const note = useCallback((value: string) => {
    setText(value);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setText(''), 5000);
  }, []);
  return (
    <Toast value={note}>
      {children}
      <div id="note" role="status" aria-live="polite">{text}</div>
    </Toast>
  );
}
export const useNote = () => useContext(Toast);
/** Runs an action and says in words what went wrong. */
export function useAttempt() {
  const note = useNote();
  return useCallback(
    async (work: () => Promise<unknown>, done?: string) => {
      try {
        await work();
        if (done) note(done);
        return true;
      } catch (error) {
        note(errorText(error));
        return false;
      }
    },
    [note],
  );
}

export const Head = ({ title, children }: { title: ReactNode; children?: ReactNode }) => (
  <header className="head">
    <h2>{title}</h2>
    {children}
  </header>
);
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="empty">
    <span className="hole" />
    <h3>{title}</h3>
    {children}
  </div>
);

/** A full-screen layer on phones, used for one message. */
export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal?.();
  }, []);
  return (
    <dialog className="sheet" ref={ref} aria-label={label} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      {children}
    </dialog>
  );
}

export function useWide(query: string): boolean {
  const [wide, setWide] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const media = window.matchMedia?.(query);
    const changed = () => setWide(media.matches);
    media?.addEventListener('change', changed);
    return () => media?.removeEventListener('change', changed);
  }, [query]);
  return wide;
}
