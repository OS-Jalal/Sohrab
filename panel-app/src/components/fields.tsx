import { type ReactNode, useId, useState } from 'react';
import { Icon } from './ui';

export function Field({ label, help, children }: { label: string; help?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {help && <small>{help}</small>}
    </div>
  );
}

export function Group({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <fieldset className="field">
      <legend>{label}</legend>
      {help && <small>{help}</small>}
      {children}
    </fieldset>
  );
}

/** Words added one by one, with Enter or a comma. */
export function TagField({ label, help, values, onChange, ltr }: { label: string; help?: string; values: string[]; onChange: (values: string[]) => void; ltr?: boolean }) {
  const [text, setText] = useState('');
  const add = (value: string) => {
    const fresh = value.split(/[,،\n]/).map((v) => v.trim().replace(/\s+/g, ' ')).filter((v) => v && !values.includes(v));
    setText('');
    if (fresh.length) onChange([...values, ...new Set(fresh)]);
  };
  return (
    <Field label={label} help={help}>
      {(id) => (
        <div className="tags">
          {values.map((v) => (
            <span key={v}>
              {v}
              <button type="button" aria-label={`حذف ${v}`} onClick={() => onChange(values.filter((x) => x !== v))}><Icon name="close" /></button>
            </span>
          ))}
          <input
            id={id}
            value={text}
            dir={ltr ? 'ltr' : 'auto'}
            autoComplete="off"
            enterKeyHint="enter"
            onChange={(e) => (/[,،]/.test(e.target.value) ? add(e.target.value) : setText(e.target.value))}
            onBlur={() => add(text)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault(); // Enter adds the word; it must not save a half-written rule
                add(text);
              }
              if (e.key === 'Backspace' && !text && values.length) onChange(values.slice(0, -1));
            }}
          />
        </div>
      )}
    </Field>
  );
}

export function Choices<T extends string>({ name, options, type, isOn, toggle }: {
  name: string;
  options: Record<T, ReactNode>;
  type: 'checkbox' | 'radio';
  isOn: (value: T) => boolean;
  toggle: (value: T, on: boolean) => void;
}) {
  return (
    <div className="choices">
      {(Object.entries(options) as [T, ReactNode][]).map(([value, label]) => (
        <label key={value}>
          <input type={type} name={name} checked={isOn(value)} onChange={(e) => toggle(value, e.target.checked)} />
          {label}
        </label>
      ))}
    </div>
  );
}
