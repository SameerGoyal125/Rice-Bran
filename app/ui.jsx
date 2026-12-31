import { useEffect, useId, useRef, useState } from 'react';
import { findParties } from '../lib/calc';

const rupees = { minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: 'stripIfInteger' };
export const inr = (n) => (n || 0).toLocaleString('en-IN', { style: 'currency', currency: 'INR', ...rupees });
export const money = (n) => (n == null ? '' : n.toLocaleString('en-IN', rupees));
export const fmt = (n) => (n == null ? '' : n.toLocaleString('en-IN', { maximumFractionDigits: 3 }));
export const showDate = (d) => (d ? d.split('-').reverse().join('.') : '');
export const today = (addDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + addDays);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); // the date here, not in London
  return d.toISOString().slice(0, 10);
};

export async function api(path, method = 'GET', body) {
  let res;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers: body && { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error('No connection. Check your internet and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: res.status });
  return data;
}

const ICONS = {
  sale: 'M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  payment: 'M7 4h10M7 8.5h10M7 4h2.5a4.5 4.5 0 0 1 0 9H7l7.5 7',
  parties: 'M4 11v9h16v-9M3 9l2-5h14l2 5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM10 20v-5h4v5',
  all: 'M5 4h14v16H5zM9 4v16M12 9h4M12 13h4',
  excel: 'M12 4v11M7 10.5l5 5 5-5M5 20h14',
  keys: 'M3 7h18v11H3zM7 11h.01M11 11h.01M15 11h.01M8 14.5h8',
  leave: 'M14 4h5v16h-5M4 12h11M11 8l4 4-4 4',
  add: 'M12 5v14M5 12h14',
  install: 'M7 3h10v18H7zM12 7v7M9 11.5l3 3 3-3',
  find: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5L20 20',
  back: 'M19 12H5M11 6l-6 6 6 6',
  edit: 'M4 20h4L19 9l-4-4L4 16z',
  copy: 'M9 9h11v11H9zM15 5V4H4v11h1',
  delete: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
};
export const Icon = ({ name }) => <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>;

// The key drawn on a button. The key itself works through aria-keyshortcuts (see page.jsx).
export const Key = ({ children }) => <kbd aria-hidden="true">{children}</kbd>;

export function RowAction({ icon, label, keys, ...rest }) {
  const Tag = rest.href ? 'a' : 'button';
  return (
    <Tag type={rest.href ? undefined : 'button'} className="icon" aria-label={label} title={`${label} (${keys})`} aria-keyshortcuts={keys} {...rest}>
      <Icon name={icon} />
    </Tag>
  );
}

export function Dialog({ title, onClose, children, className }) {
  const ref = useRef(null);
  const id = useId();
  useEffect(() => { ref.current.showModal(); }, []);
  return (
    <dialog ref={ref} className={className} onClose={onClose} aria-labelledby={id} onClick={(e) => e.target === ref.current && ref.current.close()}>
      <div>
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

// Type to search, arrows to move, Enter or Tab to choose. Offers to add a name it can't find.
export function PartyPicker({ parties, value, onPick, onAdd, label, required, ...rest }) {
  const id = useId();
  const input = useRef(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(null); // null: nothing typed, show the chosen party
  const [at, setAt] = useState(0);

  const chosen = parties.find((p) => p.id === value);
  const name = (text ?? '').trim().replace(/\s+/g, ' ');
  const same = name && parties.find((p) => p.name.toLowerCase() === name.toLowerCase());
  const options = open ? [...findParties(parties, name), ...(name && !same ? [{ id: 'new', name }] : [])] : [];

  useEffect(() => {
    input.current.setCustomValidity(required && !chosen ? 'Choose a party. Type a name to search.' : '');
  }, [required, chosen]);
  useEffect(() => {
    document.getElementById(`${id}-${at}`)?.scrollIntoView({ block: 'nearest' });
  }, [id, at, open]);

  const hide = () => { setOpen(false); setText(null); };
  const show = () => { setOpen(true); setAt(Math.max(0, parties.indexOf(chosen))); };
  const pick = (option) => {
    hide();
    if (option.id === 'new') onAdd(option.name);
    else onPick(option.id);
  };

  function onKeyDown(e) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) {
      e.preventDefault();
      if (!open) show();
      else if (options.length) setAt((at + step + options.length) % options.length);
    } else if (open && options[at] && (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey && name))) {
      e.preventDefault();
      pick(options[at]);
    } else if (open && e.key === 'Escape') {
      e.preventDefault();
      hide();
    }
  }

  return (
    <div className="picker">
      <label htmlFor={id}>{label}</label>
      <Icon name="find" />
      <input
        ref={input} id={id} role="combobox" autoComplete="off" spellCheck="false" maxLength={200}
        aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={options[at] ? `${id}-${at}` : undefined}
        value={text ?? chosen?.name ?? ''}
        onChange={(e) => { setText(e.target.value); setOpen(true); setAt(0); }}
        onFocus={(e) => e.target.select()}
        onClick={() => !open && show()}
        onBlur={() => { hide(); if (same && same.id !== value) onPick(same.id, true); }}
        onKeyDown={onKeyDown}
        {...rest}
      />
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label="Parties" onMouseDown={(e) => e.preventDefault()}>
          {options.map((p, i) => (
            <li key={p.id} id={`${id}-${i}`} role="option" className={p.id === 'new' && i > 0 ? 'apart' : undefined} aria-selected={i === at} onMouseMove={() => setAt(i)} onClick={() => pick(p)}>
              {p.id === 'new' ? <span>Add “{p.name}” as a new party</span> : <><span>{p.name}</span><small>{inr(p.balance)}</small></>}
            </li>
          ))}
          {!options.length && <li className="none">No parties yet. Type a name to add the first one.</li>}
        </ul>
      )}
    </div>
  );
}

const blank = (v) => v == null || v === '';
const by = ({ k, dir }) => (a, b) =>
  blank(a[k]) - blank(b[k]) ||
  dir * (typeof a[k] === 'number' ? a[k] - b[k] : String(a[k]).localeCompare(String(b[k]), 'en', { numeric: true }));

// cols: { k: field, label, n: number?, date: date?, sum: total it?, foot: (rows) => other figure for the last line?, show: (value, row) => what to display }
export function Table({ label, className, cols, rows, actions }) {
  const [sort, setSort] = useState(null);
  const shown = sort ? [...rows].sort(by(sort)) : rows;
  const show = (c, value, row) => (c.show ? c.show(value, row) : c.n ? fmt(value) : value);
  const lead = cols.findIndex((c) => c.sum || c.foot);
  const css = (c) => [c.n && 'n', c.strong && 'strong'].filter(Boolean).join(' ') || undefined;

  // First click: biggest or newest first, A to Z for text. Second: reverse. Third: back to normal.
  function turn({ k, n, date }) {
    const first = n || date ? -1 : 1;
    setSort(sort?.k !== k ? { k, dir: first } : sort.dir === first ? { k, dir: -first } : null);
  }

  return (
    <div className="grid">
      <table aria-label={label} className={className}>
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c.k} className={css(c)} aria-sort={sort?.k === c.k ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined}>
                <button type="button" title={`Sort by ${c.label.toLowerCase()}`} onClick={() => turn(c)}>{c.label}</button>
              </th>
            ))}
            <th><span className="sr">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => (
            <tr key={row.key} data-row={row.key} tabIndex={-1}
              onDoubleClick={(e) => e.currentTarget.querySelector('[aria-keyshortcuts~="Enter"]')?.click()}>
              {cols.map((c) => <td key={c.k} data-label={c.label} className={css(c)}>{show(c, row[c.k], row)}</td>)}
              <td className="acts">{actions(row)}</td>
            </tr>
          ))}
        </tbody>
        {lead > 0 && (
          <tfoot>
            <tr>
              <td colSpan={lead}>Grand total</td>
              {cols.slice(lead).map((c) => (
                <td key={c.k} data-label={c.label} className={css(c)}>
                  {c.sum ? show(c, rows.reduce((t, r) => t + (r[c.k] || 0), 0)) : c.foot && c.foot(rows) != null ? <><small>Avg</small>{show(c, c.foot(rows))}</> : ''}
                </td>
              ))}
              <td />
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
