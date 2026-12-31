import { useEffect, useRef, useState } from 'react';
import { calc, oilFromRetest, round, toNumber } from '../lib/calc';
import { api, fmt, inr, Key, money, PartyPicker, RowAction, showDate, Table, today } from './ui';

const DATE = { name: 'date', label: 'Date', type: 'date', required: true, min: '2000-01-01', max: '2099-12-31', title: 'T for today, Y for yesterday' };
const FIELDS = {
  sales: [
    DATE,
    { name: 'lot_no', label: 'Lot no' },
    { name: 'bags', label: 'Bags', num: true, required: true },
    { name: 'weight', label: 'Weight', unit: 'quintal', num: true, required: true },
    { name: 'lab_name', label: 'Lab name' },
    { name: 'retest_oil', label: 'Retest oil', unit: '%', num: true },
    { name: 'oil', label: 'Oil', unit: '%', num: true },
    { name: 'rate', label: 'Rate', unit: '₹', num: true },
    { name: 'ffa', label: 'FFA', wide: true },
    { name: 'ffa_cut', label: 'FFA cut', unit: '₹', num: true, wide: true },
  ],
  payments: [
    DATE,
    { name: 'amount', label: 'Amount received', unit: '₹', num: true, required: true },
    { name: 'particular', label: 'Particular' },
  ],
};
const NOUN = { sales: 'sale', payments: 'payment' };
const typedFields = [...FIELDS.sales, ...FIELDS.payments].filter((f) => f !== DATE);
const numeric = { inputMode: 'decimal', pattern: '[0-9,]*[.]?[0-9]*', title: 'Numbers only' };

// The desk where every sale and payment is added, edited and copied.
// row: the saved entry to edit or copy. partyId: the party to start with.
export function Entry({ kind, row, editing, partyId, data, parties, saved, back, onAddParty, onSaved, onSignedOut }) {
  const form = useRef(null);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // A new entry begins with the bag weight from that party's last sale, and no bardana money.
  const bagsLike = (id) => {
    const last = data.sales.findLast((s) => s.party_id === id);
    return { bag_kg: last?.bag_kg ?? 1, bag_rate: 0 };
  };
  const draftKey = `draft:${partyId || ''}`;
  const [values, setValues] = useState(() => {
    if (row) {
      const names = ['party_id', 'bag_kg', 'bag_rate', ...FIELDS[kind].map((f) => f.name)];
      return Object.fromEntries(names.filter((n) => editing || n !== 'date').map((n) => [n, row[n]]));
    }
    return JSON.parse(sessionStorage.getItem(draftKey)) ?? { party_id: partyId, ...bagsLike(partyId) };
  });
  const set = (more) => setValues((v) => ({ ...v, ...more }));

  // The date stays empty in `values` until changed, so a page left open overnight still says today.
  const v = { ...values, date: values.date ?? today() };
  const party = parties.find((p) => p.id === v.party_id);
  const c = calc(v);

  // Half-typed new entries survive leaving the page, a reload or a sign-out.
  useEffect(() => {
    if (row) return;
    if (typedFields.some((f) => values[f.name])) sessionStorage.setItem(draftKey, JSON.stringify(values));
    else sessionStorage.removeItem(draftKey);
  }, [values, row, draftKey]);

  const focusOn = (selector) => form.current?.querySelector(selector)?.focus();
  useEffect(() => {
    if (matchMedia('(hover: hover)').matches) focusOn(values.party_id ? '[name=date]' : '[role=combobox]');
  }, [kind]);

  function pickParty(id, quiet) {
    set({ party_id: id, ...(!editing && bagsLike(id)) });
    if (!quiet) focusOn('[name=date]');
  }
  async function addParty(name) {
    focusOn('[name=date]');
    const id = await onAddParty(name);
    if (id) pickParty(id, true);
  }

  // Enter goes to the next box, as in Excel. In the last box it saves.
  function enterMoves(e) {
    if (e.key !== 'Enter' || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing) return;
    if (e.target.tagName !== 'INPUT') return;
    e.preventDefault();
    if (e.repeat) return; // held down
    const boxes = [...form.current.querySelectorAll('.work input')];
    const i = boxes.indexOf(e.target);
    if (i < 0) return focusOn('.save [type=submit]'); // the two boxes on the slip
    const next = boxes[i + (e.shiftKey ? -1 : 1)];
    if (next) { next.focus(); next.select(); }
    else if (!e.shiftKey) form.current.requestSubmit();
  }

  const ready = () => { saving.current = false; setBusy(false); };
  async function submit(e) {
    e.preventDefault();
    if (saving.current) return; // never save the same entry twice
    saving.current = true;
    setBusy(true);
    setError('');
    const again = !editing && e.nativeEvent.submitter?.value !== 'open';
    try {
      const { id } = await api(editing ? `${kind}/${row.id}` : kind, editing ? 'PUT' : 'POST', v);
      sessionStorage.removeItem(draftKey);
      await onSaved({ kind, id: editing ? row.id : id, party, date: v.date, editing, again });
      if (again && !row) {
        setValues({ party_id: party.id, date: values.date, bag_kg: v.bag_kg, bag_rate: 0 });
        focusOn('[role=combobox]');
        ready();
      } // otherwise this page is closing: stay locked
    } catch (err) {
      ready();
      if (err.status === 401) onSignedOut();
      else setError(err.message);
    }
  }

  const effect = kind === 'sales' ? c.total : -(toNumber(v.amount) || 0);
  const own = editing && row.party_id === v.party_id ? (kind === 'sales' ? row.total : -row.amount) : 0;
  const before = round((party?.balance ?? 0) - own);

  const seen = (table, field, more = []) => [...new Set([...more, ...data[table].map((r) => r[field]).filter(Boolean)])];
  const lists = { lab_name: seen('sales', 'lab_name'), particular: seen('payments', 'particular', ['CASH', 'ONLINE', 'CHEQUE']) };

  const input = (f) => ({
    name: f.name,
    value: v[f.name] ?? '',
    required: f.required,
    maxLength: 200,
    enterKeyHint: 'next',
    autoComplete: 'off',
    // The retest fills in the oil; the oil can still be typed over
    onChange: (e) => set({ [f.name]: e.target.value, ...(f.name === 'retest_oil' && { oil: oilFromRetest(e.target.value) }) }),
    ...(f.num && numeric),
  });
  const dateInput = {
    onKeyDown: (e) => {
      const days = { t: 0, y: -1 }[e.key.toLowerCase()];
      if (days === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      set({ date: today(days) });
    },
    onBlur: (e) => set({ date: values.date && e.target.value.replace(/^00(\d\d)/, '20$1') }), // "26" typed as the year
  };

  return (
    <form ref={form} className={`desk ${kind}`} onSubmit={submit} onKeyDown={enterMoves}>
      <div className="work">
        <div className="top">
          <h1>{editing ? 'Edit' : 'New'} {NOUN[kind]}</h1>
          {back && <a className="link" href={back} aria-keyshortcuts="Escape">Cancel <Key>Esc</Key></a>}
          {!row && (
            <nav className="tabs" aria-label="What to add">
              <a href={`#sale/${partyId || ''}`} aria-current={kind === 'sales' ? 'page' : undefined} aria-keyshortcuts="S">Sale <Key>S</Key></a>
              <a href={`#payment/${partyId || ''}`} aria-current={kind === 'payments' ? 'page' : undefined} aria-keyshortcuts="P">Payment <Key>P</Key></a>
            </nav>
          )}
        </div>

        <PartyPicker label="Party" placeholder="Type a party name to search or add" required
          parties={parties} value={v.party_id} onPick={pickParty} onAdd={addParty} />

        <div className="fields">
          {FIELDS[kind].map((f) => (
            <label key={f.name} className={f.wide && 'wide'}>
              <span>{f.label}</span>
              <span className="box">
                {f.unit === '₹' && <i>₹</i>}
                <input {...input(f)} type={f.type ?? 'text'} min={f.min} max={f.max} title={f.title ?? (f.num ? numeric.title : undefined)}
                  list={lists[f.name] && `list-${f.name}`} {...(f === DATE && dateInput)} />
                {f.unit && f.unit !== '₹' && <i>{f.unit}</i>}
              </span>
              {lists[f.name] && <datalist id={`list-${f.name}`}>{lists[f.name].map((o) => <option key={o} value={o} />)}</datalist>}
            </label>
          ))}
        </div>

        {error && <p role="alert" className="error">{error}</p>}
        <div className="quick">
          <p>{kind === 'sales' ? 'Total' : 'Received'} <b>{inr(kind === 'sales' ? c.total : toNumber(v.amount) || 0)}</b></p>
          <button type="submit" disabled={busy}>{busy ? 'Saving…' : `Save ${NOUN[kind]}`}</button>
        </div>
        <div className="save">
          <button type="submit" disabled={busy} aria-keyshortcuts="Control+Enter Control+S">
            {busy ? 'Saving…' : `Save ${NOUN[kind]}`} <Key>Ctrl ↵</Key>
          </button>
          {!editing && (
            <button type="submit" value="open" className="plain" disabled={busy} aria-keyshortcuts="Control+Shift+Enter">
              Save and open party <Key>Ctrl Shift ↵</Key>
            </button>
          )}
          {!row && (
            <button type="button" className="link" aria-keyshortcuts="Alt+C"
              onClick={() => { setValues({ party_id: partyId, ...bagsLike(partyId) }); focusOn('[role=combobox]'); }}>
              Clear <Key>Alt C</Key>
            </button>
          )}
        </div>

        {!row && <Latest {...{ data, parties, party, saved }} />}
      </div>

      <div className="jute">
        <div className="stencil">
          <strong style={{ fontSize: party?.name.length > 24 ? '1.7rem' : party?.name.length > 11 ? '2.3rem' : '3.4rem' }}>{party?.name ?? 'Rice bran'}</strong>
          {kind === 'sales' && v.lot_no && <span>Lot {v.lot_no}</span>}
          {kind === 'sales' && toNumber(v.bags) > 0 && (
            <span>{fmt(toNumber(v.bags))} bags{c.net > 0 && <> · Net {fmt(round((c.net * 100) / toNumber(v.bags), 1))} kg</>}</span>
          )}
        </div>
        <Slip {...{ kind, v, c, before, after: round(before + effect), party }}
          blank={(name, label) => (
            <input {...input({ name, num: true, required: true })} aria-label={label} className="blank" style={{ width: `${Math.max(2, String(v[name] ?? '').length) + 1.4}ch` }} />
          )} />
      </div>
    </form>
  );
}

// The last few entries, for the chosen party or for everyone, with the ones just added on top.
function Latest({ data, parties, party, saved }) {
  const rank = (key) => (saved.indexOf(key) + 1 || Infinity);
  const rows = ['sales', 'payments']
    .flatMap((kind) => data[kind].filter((r) => !party || r.party_id === party.id).map((r) => ({
      ...r, kind, key: `${kind}-${r.id}`,
      party: parties.find((p) => p.id === r.party_id)?.name,
      entry: kind === 'sales' ? `Sale${r.lot_no ? `, lot ${r.lot_no}` : ''}` : `Payment${r.particular ? `, ${r.particular}` : ''}`,
      total: r.total ?? r.amount,
    })))
    .sort((a, b) => (rank(a.key) - rank(b.key) || 0) || b.date.localeCompare(a.date) || b.id - a.id)
    .slice(0, 6);
  if (!rows.length) return null;
  const cols = [
    { k: 'date', label: 'Date', date: true, show: showDate },
    { k: 'party', label: 'Party' },
    { k: 'entry', label: 'Entry', show: (v, r) => <>{v}{saved.includes(r.key) && <mark>Just added</mark>}</> },
    { k: 'oil', label: 'Oil', n: true },
    { k: 'rate', label: 'Rate', n: true, show: money },
    { k: 'total', label: 'Amount', n: true, strong: true, show: inr },
  ];
  return (
    <section className="latest">
      <div className="top">
        <h2>Latest entries {party && <small>{party.name}</small>}</h2>
        {party && <a className="link" href={`#party/${party.id}`} aria-keyshortcuts="V">See all <Key>V</Key></a>}
      </div>
      <Table label="Latest entries" rows={rows} cols={party ? cols.filter((c) => c.k !== 'party') : cols}
        actions={(r) => <RowAction icon="edit" label="Edit" keys="Enter" href={`#edit/${r.kind}/${r.id}`} />} />
    </section>
  );
}

// The weighbridge slip: shows how the total is worked out, line by line, as you type.
function Slip({ kind, v, c, before, after, party, blank }) {
  const n = (name) => fmt(toNumber(v[name]) || 0);
  const sale = kind === 'sales';
  return (
    <div className="shadow">
      <div className="paper slip">
        <p className="slip-top"><b>{sale ? 'Sale' : 'Payment received'}</b><span>{showDate(v.date)}</span></p>
        <dl>
          {sale ? (
            <>
              <div><dt>Weight</dt><dd>{n('weight')}</dd></div>
              <div><dt>Bardana weight <small>{n('bags')} bags × {blank('bag_kg', 'Bardana weight per bag, in kg')} kg</small></dt><dd>− {fmt(round((toNumber(v.bags) || 0) * (toNumber(v.bag_kg) || 0) / 100, 4))}</dd></div>
              <div className="line"><dt>Less bardana weight</dt><dd>{fmt(c.net)}</dd></div>
              {toNumber(v.retest_oil) > 0 && toNumber(v.oil) === oilFromRetest(v.retest_oil) && (
                <div><dt>Oil <small>{n('retest_oil')} − 1{toNumber(v.retest_oil) > 16 && ` − half of ${fmt(round(toNumber(v.retest_oil) - 16, 4))}`}</small></dt><dd>{n('oil')}</dd></div>
              )}
              <div><dt>Amount <small>{fmt(c.net)} × {n('oil')} × ₹{n('rate')}</small></dt><dd>{inr(c.amount)}</dd></div>
              <div><dt>Bardana <small>{n('bags')} bags × ₹{blank('bag_rate', 'Bardana rupees per bag')}</small></dt><dd>+ {inr(c.bardana)}</dd></div>
              <div><dt>FFA cut {v.ffa && <small>FFA {v.ffa}</small>}</dt><dd>− {inr(toNumber(v.ffa_cut) || 0)}</dd></div>
              <div className="total"><dt>Total amount</dt><dd><output aria-live="polite">{inr(c.total)}</output></dd></div>
            </>
          ) : (
            <div className="total"><dt>Received {v.particular && <small>{v.particular}</small>}</dt><dd><output aria-live="polite">{inr(toNumber(v.amount) || 0)}</output></dd></div>
          )}
          {party && (
            <>
              <div><dt>Balance before</dt><dd>{inr(before)}</dd></div>
              <div className="after"><dt>Balance after</dt><dd>{inr(after)}</dd></div>
            </>
          )}
        </dl>
      </div>
    </div>
  );
}
