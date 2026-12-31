'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { account, average, calc } from '../lib/calc';
import { Entry } from './entry';
import { Ledger, Parties } from './ledger';
import { api, Dialog, Icon, inr, Key, PartyPicker, showDate, today } from './ui';

const MENU = [
  ['S', 'sale', 'New sale'],
  ['P', 'payment', 'New payment'],
  ['L', 'parties', 'Parties'],
  ['A', 'all', 'All entries'],
];
const HELP = [
  ['Anywhere', 'While typing in a box, hold Alt with the letter', [
    ['S', 'New sale'], ['P', 'New payment'], ['F', 'Find a party (also / or Ctrl K)'], ['L', 'Parties'], ['A', 'All entries'],
    ['N', 'New party'], ['X', 'Export to Excel'], ['?', 'Show these shortcuts'], ['Esc', 'Leave the box, then go back'],
  ]],
  ["On a party's page", '', [
    ['[ ]', 'Previous or next party'], ['D', 'Choose dates'], ['R', 'Rename the party'], ['Ctrl P', 'Print it as a statement'],
  ]],
  ['Adding or editing', '', [
    ['↵', 'Next box, and save after the last one'], ['Shift ↵', 'Previous box'], ['↑ ↓', 'Move through the party list'], ['Ctrl ↵', 'Save and stay here (also Ctrl S)'],
    ['Ctrl Shift ↵', 'Save and open the party'], ['T', 'Date: today'], ['Y', 'Date: yesterday'], ['Space', 'Date: open the calendar'], ['V', "Open the chosen party's page"], ['Alt C', 'Clear the form'],
  ]],
  ['In a list', '', [
    ['↑ ↓', 'Choose a row'], ['Home End', 'First or last row'], ['↵', 'Open or edit it'], ['C', 'Copy it as a new entry'], ['Delete', 'Delete it'],
    ['S P X', 'On a party: sale, payment, Excel'], ['Ctrl F', 'Search the page, for a lot or lab'],
  ]],
];

const go = (...parts) => { location.hash = parts.join('/'); };

// Shortcuts are read from aria-keyshortcuts on the buttons and links themselves:
// pressing the key clicks the button. The chosen row goes first, then the page, then the menu.
function onShortcut(e) {
  if (!e.key || e.defaultPrevented || e.isComposing || document.querySelector('dialog[open]')) return;
  const el = e.target;
  const ctrl = e.ctrlKey || e.metaKey;
  const typing = el.matches?.('input, select, textarea');
  if (typing && e.key === 'Escape') return el.blur();
  if (typing && !ctrl && !e.altKey) return;

  const row = el.closest?.('[data-row]');
  if (!ctrl && !e.altKey) {
    const rows = [...document.querySelectorAll('[data-row]')];
    const i = rows.indexOf(row);
    const to = { ArrowDown: i + 1, ArrowUp: i < 0 ? rows.length - 1 : i - 1, Home: 0, End: rows.length - 1 }[e.key];
    if (to !== undefined && rows.length) {
      e.preventDefault();
      return rows[Math.min(rows.length - 1, Math.max(0, to))].focus();
    }
    if (e.key === 'Enter' && el !== row) return; // a focused button or link does its own job
  }

  if (e.repeat) return; // held down

  // On a Hindi or Punjabi keyboard layout, go by the position of the key
  const key = /^[a-z]$/i.test(e.key) ? e.key.toUpperCase() : /^Key[A-Z]$/.test(e.code) ? e.code[3] : e.key;
  const find = (name) => {
    const button = `[aria-keyshortcuts~="${CSS.escape(name)}"]`;
    return row?.querySelector(button) ?? document.querySelector(`main ${button}:not([data-row] *)`) ?? document.querySelector(`.side ${button}`);
  };
  const hit = ctrl ? find(`Control+${e.shiftKey ? 'Shift+' : ''}${key}`) : (e.altKey && find(`Alt+${key}`)) || find(key);
  if (!hit) return;
  e.preventDefault();
  if (hit.matches('input, select')) hit.focus();
  else if (hit.hash && hit.hash === location.hash) document.querySelector('main [role=combobox]')?.focus(); // already on this page
  else hit.click();
}

export default function App() {
  const [data, setData] = useState(); // undefined: loading, null: signed out
  const [error, setError] = useState('');
  const [hash, setHash] = useState('');
  const [range, setRange] = useState({ from: '', to: '' });
  const [saved, setSaved] = useState([]); // rows added since the app was opened, newest first
  const [dialog, setDialog] = useState(null);
  const [toast, setToast] = useState(null);
  const [install, setInstall] = useState(null); // how this device installs the app, if it can and hasn't
  const main = useRef(null);
  const latest = useRef(0);
  const back = useRef('#parties'); // where Cancel returns to
  const landOn = useRef(''); // the row to choose when the next page opens

  const load = useCallback(async () => {
    const n = ++latest.current;
    try {
      const d = await api('data');
      if (n !== latest.current) return; // a newer load has started
      setData({ ...d, sales: d.sales.map((s) => ({ ...s, ...calc(s) })) });
      setError('');
    } catch (e) {
      if (e.status === 401) setData(null);
      else setError(e.message);
    }
  }, []);

  useEffect(() => {
    const sync = () => {
      if (!location.hash) return location.replace('#sale');
      setHash(location.hash);
    };
    sync();
    load();
    // Chrome and Edge hand over an install prompt. iPhones have none, so show the steps instead.
    if (navigator.standalone === false) setInstall('ios');
    const offer = (e) => { e.preventDefault(); setInstall(e); };
    const done = () => setInstall(null);
    addEventListener('beforeinstallprompt', offer);
    addEventListener('appinstalled', done);
    addEventListener('hashchange', sync);
    addEventListener('focus', load); // picks up what was added on another device
    addEventListener('keydown', onShortcut);
    return () => {
      removeEventListener('beforeinstallprompt', offer);
      removeEventListener('appinstalled', done);
      removeEventListener('hashchange', sync);
      removeEventListener('focus', load);
      removeEventListener('keydown', onShortcut);
    };
  }, [load]);

  const [page, a, b] = hash.slice(1).split('/');
  const onForm = page === 'edit' || page === 'copy';
  const onList = ['parties', 'all', 'party'].includes(page);

  useEffect(() => {
    if (!data || !onList) return;
    const row = landOn.current && document.querySelector(`[data-row="${landOn.current}"]`);
    landOn.current = '';
    if (!row) return;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'center' });
  }, [hash, data]);
  useEffect(() => {
    if (onForm) landOn.current = `${a}-${b}`; // come back to the same row
    else if (hash) back.current = hash;
    if (!onForm && !onList) landOn.current = '';
    if (document.activeElement?.closest('[data-row]')) return; // the effect above chose a row
    scrollTo(0, 0);
    if (!main.current?.contains(document.activeElement)) main.current?.focus({ preventScroll: true });
  }, [hash]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.bad ? 8000 : 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const parties = useMemo(() => (data?.parties ?? []).map((p) => {
    const acc = account(data, p.id);
    const dates = [...acc.sales, ...acc.payments].map((r) => r.date).sort();
    return { ...p, ...acc, lots: acc.sales.length, avgOil: average(acc.sales, 'oil'), avgRate: average(acc.sales, 'rate'), last: dates.at(-1) };
  }), [data]);

  if (data === null) return <Login onDone={load} />;
  if (!data || !hash) {
    return (
      <main className="wait jute">
        {error ? <div className="paper"><p role="alert">{error}</p><button onClick={load}>Try again</button></div> : <p className="stencil"><strong>Rice bran</strong></p>}
      </main>
    );
  }

  const signedOut = () => setData(null);
  const say = (text, bad) => setToast({ text, bad });
  const oops = (e) => (e.status === 401 ? signedOut() : say(e.message, true));

  async function saveParty(name, id) {
    const saved = await api(id ? `parties/${id}` : 'parties', id ? 'PUT' : 'POST', { name });
    await load();
    return id ?? saved.id;
  }
  async function quickParty(name) {
    try {
      const id = await saveParty(name);
      say(`${name} added`);
      return id;
    } catch (e) { oops(e); }
  }

  async function onSaved({ kind, id, party, date, editing, again }) {
    await load();
    const noun = kind === 'sales' ? 'Sale' : 'Payment';
    say(`${noun} saved to ${party.name}`);
    if (!editing) setSaved((list) => [`${kind}-${id}`, ...list]);
    if (again) {
      if (page === 'copy') location.hash = `${kind === 'sales' ? 'sale' : 'payment'}/${party.id}`;
      return;
    }
    if (date < range.from || (range.to && date > range.to)) setRange({ from: '', to: '' }); // never hide what was just saved
    landOn.current = `${kind}-${id}`;
    location.hash = editing ? back.current : `party/${party.id}`;
  }

  function onDelete(kind, row) {
    const what = {
      sales: () => ['sale', `${showDate(row.date)}, lot ${row.lot_no ?? 'not given'}, ${inr(row.total)}`],
      payments: () => ['payment', `${showDate(row.date)}, ${row.particular ?? 'no particular'}, ${inr(row.amount)}`],
      parties: () => ['party', row.name],
    }[kind]();
    setDialog({
      type: 'confirm', noun: what[0], text: what[1],
      run: async () => {
        const rows = [...document.querySelectorAll('[data-row]')];
        const i = rows.findIndex((r) => r.dataset.row === `${kind}-${row.id}`);
        try {
          await api(`${kind}/${row.id}`, 'DELETE');
          landOn.current = (rows[i + 1] ?? rows[i - 1])?.dataset.row ?? '';
          if (kind === 'parties') go('parties');
          await load();
          say(`The ${what[0]} was deleted`);
        } catch (e) { oops(e); }
      },
    });
  }

  async function onExport(party, dates = {}) {
    if (!parties.length) return say('Nothing to export yet. Add a party first.', true);
    try {
      const { workbook } = await import('../lib/xlsx');
      const list = party ? [party] : parties;
      const file = workbook(list.map((p) => ({ name: p.name, ...account(data, p.id, dates) })), dates, !party);
      const name = `${(party?.name ?? 'Rice bran, all parties').replace(/[\\/:*?"<>|]/g, ' ').trim()} ${showDate(today())}.xlsx`;
      const excel = new File([file], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      // Phones that can share the file (to WhatsApp, Files, mail) do that; the rest download it
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [excel] })) {
        try { return await navigator.share({ files: [excel] }); } catch (e) { if (e.name === 'AbortError') return; }
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(excel);
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      say(`Exported ${link.download}`);
    } catch (e) {
      console.error(e);
      say('The Excel file could not be made. Please try again.', true);
    }
  }

  async function installApp() {
    if (install === 'ios') return setDialog({ type: 'ios' });
    install.prompt();
    await install.userChoice;
    setInstall(null); // a prompt works only once
  }

  async function signOut() {
    try {
      await api('logout', 'POST', {});
      signedOut();
    } catch (e) { oops(e); }
  }

  const party = page === 'party' && parties.find((p) => p.id === Number(a));
  const row = onForm && ['sales', 'payments'].includes(a) && data[a].find((r) => r.id === Number(b));
  const desk = { data, parties, saved, onAddParty: quickParty, onSaved, onSignedOut: signedOut };
  const ledger = { data, parties, range, setRange, onExport, onDelete, onRename: (p) => setDialog({ type: 'party', party: p }) };

  let view;
  if (page === 'parties') view = <Parties parties={parties} onExport={onExport} onAdd={() => setDialog({ type: 'party' })} />;
  else if (page === 'all') view = <Ledger {...ledger} />;
  else if (party) view = <Ledger key={party.id} party={party} {...ledger} />;
  else if (row) view = <Entry key={hash} {...desk} kind={a} row={row} editing={page === 'edit'} back={back.current} />;
  else if (page === 'party' || onForm) view = <p className="empty">This was not found. It may have been deleted. <a href="#parties">See all parties</a></p>;
  else view = <Entry key={`new${a ?? ''}`} {...desk} kind={page === 'payment' ? 'payments' : 'sales'} partyId={parties.find((p) => p.id === Number(a))?.id} back={a ? `#party/${a}` : undefined} />;

  return (
    <div className="app">
      <aside className="side">
        <a className="brand stencil" href="#sale"><strong>Rice bran</strong></a>
        <PartyPicker label="Find a party" placeholder="Find a party" parties={parties} aria-keyshortcuts="F / Control+K"
          onPick={(id, quiet) => !quiet && go('party', id)}
          onAdd={async (name) => { const id = await quickParty(name); if (id) go('party', id); }} />
        <nav className="menu" aria-label="Main">
          {MENU.map(([key, to, label]) => (
            <a key={to} href={`#${to}`} aria-keyshortcuts={key} aria-current={page === to || (to === 'parties' && page === 'party') ? 'page' : undefined}>
              <Icon name={to} /> <span>{label}</span> <Key>{key}</Key>
            </a>
          ))}
          <button onClick={() => setDialog({ type: 'party' })} aria-keyshortcuts="N"><Icon name="add" /> <span>New party</span> <Key>N</Key></button>
        </nav>
        <div className="tools">
          {install && <button onClick={installApp}><Icon name="install" /> <span>Install app</span></button>}
          <button onClick={() => onExport()} aria-keyshortcuts="X"><Icon name="excel" /> <span>Export all to Excel</span> <Key>X</Key></button>
          <button className="keys" onClick={() => setDialog({ type: 'help' })} aria-keyshortcuts="?"><Icon name="keys" /> <span>Shortcuts</span> <Key>?</Key></button>
          <button onClick={signOut}><Icon name="leave" /> <span>Sign out</span></button>
        </div>
      </aside>

      <main ref={main} tabIndex={-1}>
        {error && <p role="alert" className="error banner">{error}</p>}
        {view}
      </main>

      <p role="status" className={`toast ${toast ? 'on' : ''} ${toast?.bad ? 'bad' : ''}`}>{toast?.text}</p>

      {dialog?.type === 'ios' && (
        <Dialog title="Install on this iPhone or iPad" onClose={() => setDialog(null)}>
          <ol>
            <li>Tap the <b>Share</b> button in the browser.</li>
            <li>Choose <b>Add to Home Screen</b>.</li>
            <li>Tap <b>Add</b>.</li>
          </ol>
          <button onClick={(e) => e.target.closest('dialog').close()}>Close</button>
        </Dialog>
      )}
      {dialog?.type === 'help' && <Help onClose={() => setDialog(null)} />}
      {dialog?.type === 'party' && (
        <PartyForm party={dialog.party} onClose={() => setDialog(null)} onSave={async (name) => {
          const id = await saveParty(name, dialog.party?.id);
          setDialog(null);
          say(dialog.party ? 'Party renamed' : `${name} added`);
          go('party', id);
        }} />
      )}
      {dialog?.type === 'confirm' && (
        <Dialog title={`Delete this ${dialog.noun}?`} onClose={() => setDialog(null)}>
          <p>{dialog.text}</p>
          <form method="dialog" className="save" onSubmit={dialog.run}>
            <button className="danger" autoFocus>Delete {dialog.noun} <Key>↵</Key></button>
            <button type="button" className="plain" onClick={(e) => e.target.closest('dialog').close()}>Keep it <Key>Esc</Key></button>
          </form>
        </Dialog>
      )}
    </div>
  );
}

function PartyForm({ party, onSave, onClose }) {
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    try { await onSave(new FormData(e.currentTarget).get('name').trim()); } catch (err) { setError(err.message); }
  }
  return (
    <Dialog title={party ? 'Rename party' : 'New party'} onClose={onClose}>
      <form onSubmit={submit}>
        <label><span>Party name</span><span className="box"><input name="name" defaultValue={party?.name} required maxLength={200} autoComplete="off" /></span></label>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="save">
          <button>Save <Key>↵</Key></button>
          <button type="button" className="plain" onClick={(e) => e.target.closest('dialog').close()}>Cancel <Key>Esc</Key></button>
        </div>
      </form>
    </Dialog>
  );
}

function Help({ onClose }) {
  return (
    <Dialog title="Keyboard shortcuts" className="help" onClose={onClose}>
      <button className="plain" autoFocus onClick={(e) => e.target.closest('dialog').close()}>Close <Key>Esc</Key></button>
      <div className="help-groups">
        {HELP.map(([title, note, keys]) => (
          <section key={title}>
            <h3>{title}</h3>
            {note && <p>{note}</p>}
            <dl>
              {keys.map(([key, what]) => (
                <div key={key}><dt>{key.split(' ').map((k) => <kbd key={k}>{k}</kbd>)}</dt><dd>{what}</dd></div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}

function Login({ onDone }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api('login', 'POST', Object.fromEntries(new FormData(e.currentTarget)));
      await onDone();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }
  return (
    <main className="login jute">
      <h1 className="stencil"><strong>Rice bran</strong><span>Sales and payments</span></h1>
      <div className="shadow">
        <form className="paper slip" onSubmit={submit}>
          <label><span>Username</span><span className="box"><input name="user" autoComplete="username" autoCapitalize="none" required autoFocus /></span></label>
          <label><span>Password</span><span className="box"><input name="password" type="password" autoComplete="current-password" required /></span></label>
          {error && <p role="alert" className="error">{error}</p>}
          <button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </div>
    </main>
  );
}
