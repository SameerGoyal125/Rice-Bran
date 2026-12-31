import { account, average } from '../lib/calc';
import { useState } from 'react';
import { fmt, Icon, inr, Key, money, RowAction, showDate, Table, today } from './ui';

const SALES = [
  { k: 'sno', label: 'S.No', n: true },
  { k: 'date', label: 'Date', date: true, show: showDate },
  { k: 'party', label: 'Party', strong: true },
  { k: 'lot_no', label: 'Lot no' },
  { k: 'bags', label: 'Bags', n: true, sum: true },
  { k: 'weight', label: 'Weight', n: true, sum: true },
  { k: 'net', label: 'Less\u00a0bardana weight', n: true, sum: true },
  { k: 'lab_name', label: 'Lab name' },
  { k: 'retest_oil', label: 'Retest oil', n: true },
  { k: 'oil', label: 'Oil', n: true, foot: (rows) => average(rows, 'oil') },
  { k: 'rate', label: 'Rate', n: true, show: money, foot: (rows) => average(rows, 'rate') },
  { k: 'amount', label: 'Amount', n: true, sum: true, show: money },
  { k: 'bardana', label: 'Bardana', n: true, sum: true, show: money },
  { k: 'ffa', label: 'FFA' },
  { k: 'ffa_cut', label: 'FFA cut', n: true, sum: true, show: money },
  { k: 'total', label: 'Total amount', n: true, sum: true, strong: true, show: inr },
];
const PAYMENTS = [
  { k: 'sno', label: 'S.No', n: true },
  { k: 'date', label: 'Date', date: true, show: showDate },
  { k: 'party', label: 'Party', strong: true },
  { k: 'particular', label: 'Particular' },
  { k: 'amount', label: 'Amount', n: true, sum: true, strong: true, show: inr },
];
const share = (p) => (p.sold > 0 ? Math.min(100, Math.max(0, Math.round((p.received / p.sold) * 100))) : 0);
const PARTIES = [
  { k: 'name', label: 'Party', strong: true, show: (name, p) => <a href={`#party/${p.id}`} aria-keyshortcuts="Enter">{name}</a> },
  { k: 'lots', label: 'Sales', n: true, sum: true },
  { k: 'last', label: 'Last entry', date: true, show: showDate },
  { k: 'avgOil', label: 'Avg oil', n: true, foot: (ps) => average(ps.flatMap((p) => p.sales), 'oil') },
  { k: 'avgRate', label: 'Avg rate', n: true, show: money, foot: (ps) => average(ps.flatMap((p) => p.sales), 'rate') },
  { k: 'sold', label: 'Total sales', n: true, sum: true, show: inr },
  {
    k: 'received', label: 'Received', n: true, sum: true,
    show: (value, p) => <>{inr(value)}{p && <span className="meter" title={`${share(p)}% of sales received`}><i style={{ width: `${share(p)}%` }} /></span>}</>,
  },
  { k: 'balance', label: 'Balance', n: true, sum: true, strong: true, show: inr },
];

const Sum = ({ items }) => (
  <div className="shadow">
    <dl className="paper sum">
      {items.map(([sign, label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{sign && <i>{sign}</i>}{inr(value)}</dd></div>
      ))}
    </dl>
  </div>
);
const balanceItems = (a) => [
  ...(a.opening ? [['', 'Opening balance', a.opening]] : []),
  [a.opening ? '+' : '', 'Sales', a.sold],
  ['−', 'Received', a.received],
  a.balance < 0 ? ['=', 'Advance with you', -a.balance] : ['=', 'Balance to receive', a.balance],
];

export function Parties({ parties, onAdd, onExport }) {
  const total = (k) => parties.reduce((t, p) => t + p[k], 0);
  return (
    <>
      <header className="band jute">
        <h1 className="stencil"><strong>Parties</strong></h1>
        {parties.length > 0 && <Sum items={balanceItems({ opening: 0, sold: total('sold'), received: total('received'), balance: total('balance') })} />}
      </header>
      <div className="bar">
        <button onClick={onAdd} aria-keyshortcuts="N">New party <Key>N</Key></button>
        <button className="plain" onClick={() => onExport()} aria-keyshortcuts="X"><Icon name="excel" /> Export all to Excel <Key>X</Key></button>
      </div>
      {parties.length ? (
        <Table label="Parties" className="two" cols={PARTIES} rows={parties.map((p) => ({ ...p, key: `party-${p.id}` }))} actions={(p) => (
          <>
            <RowAction icon="sale" label="New sale" keys="S" href={`#sale/${p.id}`} />
            <RowAction icon="payment" label="New payment" keys="P" href={`#payment/${p.id}`} />
            <RowAction icon="excel" label="Export to Excel" keys="X" onClick={() => onExport(p)} />
          </>
        )} />
      ) : <p className="empty">No parties yet. Add the shops and mills you sell bran to, then record sales and payments against them.</p>}
    </>
  );
}

function datePresets() {
  const [y, m] = today().split('-').map(Number);
  const day = (...ymd) => new Date(Date.UTC(...ymd)).toISOString().slice(0, 10);
  const fy = m >= 4 ? y : y - 1; // April to March
  const year = (start) => [`Year ${start}-${String(start + 1).slice(2)}`, `${start}-04-01`, `${start + 1}-03-31`];
  return [
    ['All dates', '', ''],
    ['Today', today(), today()],
    ['This month', day(y, m - 1, 1), day(y, m, 0)],
    ['Last month', day(y, m - 2, 1), day(y, m - 1, 0)],
    year(fy),
    year(fy - 1),
  ];
}

function Dates({ range, setRange }) {
  const presets = datePresets();
  const at = presets.findIndex(([, from, to]) => from === range.from && to === range.to);
  const [own, setOwn] = useState(at < 0);
  function pick(e) {
    setOwn(e.target.value === '-1');
    if (e.target.value === '-1') return;
    const [, from, to] = presets[e.target.value];
    setRange({ from, to });
  }
  return (
    <div className="dates">
      <Key>D</Key>
      <select aria-label="Dates to show" aria-keyshortcuts="D" value={own ? -1 : at} onChange={pick}>
        {presets.map(([label], i) => <option key={label} value={i}>{label}</option>)}
        <option value={-1}>Choose dates</option>
      </select>
      {(own || range.from || range.to) && (
        <>
          <label>From <input type="date" value={range.from} max={range.to || undefined} onChange={(e) => { setOwn(true); setRange({ ...range, from: e.target.value }); }} /></label>
          <label>to <input type="date" value={range.to} min={range.from || undefined} onChange={(e) => { setOwn(true); setRange({ ...range, to: e.target.value }); }} /></label>
        </>
      )}
    </div>
  );
}

// One party's particulars, or everyone's entries together when no party is given.
export function Ledger({ party, data, parties, range, setRange, onExport, onRename, onDelete }) {
  const a = account(data, party?.id, range);
  const names = new Map(parties.map((p) => [p.id, p.name]));
  // ponytail: draws every row; show a page at a time if a ledger passes a few thousand
  const rows = (kind) => {
    const list = a[kind].map((r, i) => ({ ...r, key: `${kind}-${r.id}`, sno: i + 1, party: names.get(r.party_id) }));
    return party ? list : list.reverse(); // a party reads like the Excel sheet, everyone together reads newest first
  };
  const cols = (list) => list.filter((c) => c.k !== (party ? 'party' : 'sno'));
  const actions = (kind) => (r) => (
    <>
      <RowAction icon="edit" label="Edit" keys="Enter" href={`#edit/${kind}/${r.id}`} />
      <RowAction icon="copy" label="Copy" keys="C" href={`#copy/${kind}/${r.id}`} />
      <RowAction icon="delete" label="Delete" keys="Delete" onClick={() => onDelete(kind, r)} />
    </>
  );
  const at = parties.findIndex((p) => p.id === party?.id);
  const beside = (step) => `#party/${parties.at((at + step) % parties.length).id}`;
  const none = range.from || range.to ? 'in these dates' : 'yet';

  return (
    <>
      <header className="band jute">
        <div>
          {party && (
            <nav className="flip" aria-label="Other parties">
              <a href="#parties" aria-keyshortcuts="Escape"><Icon name="back" /> Parties <Key>Esc</Key></a>
              {parties.length > 1 && (
                <>
                  <a href={beside(-1)} aria-keyshortcuts="[">Previous <Key>[</Key></a>
                  <a href={beside(1)} aria-keyshortcuts="]">Next <Key>]</Key></a>
                </>
              )}
            </nav>
          )}
          <h1 className="stencil"><strong style={{ fontSize: party?.name.length > 24 ? '2.1rem' : undefined }}>{party?.name ?? 'All entries'}</strong></h1>
        </div>
        <Sum items={balanceItems(a)} />
      </header>

      <div className="bar">
        {party && (
          <>
            <a className="button" href={`#sale/${party.id}`} aria-keyshortcuts="S">Add sale <Key>S</Key></a>
            <a className="button" href={`#payment/${party.id}`} aria-keyshortcuts="P">Add payment <Key>P</Key></a>
          </>
        )}
        <button className="plain" onClick={() => onExport(party, range)} aria-keyshortcuts="X"><Icon name="excel" /> Export to Excel <Key>X</Key></button>
        {party && <button className="link" onClick={() => onRename(party)} aria-keyshortcuts="R">Rename <Key>R</Key></button>}
        {party && !party.sales.length && !party.payments.length && <button className="link danger" onClick={() => onDelete('parties', party)}>Delete party</button>}
        <Dates range={range} setRange={setRange} />
      </div>

      <section>
        <h2>Sales <small>{fmt(a.sales.length)}</small></h2>
        {a.sales.length ? <Table label="Sales" className={party ? 'sales' : 'sales all'} cols={cols(SALES)} rows={rows('sales')} actions={actions('sales')} /> : <p className="empty">No sales {none}.</p>}
      </section>
      <section className="narrow">
        <h2>Payments received <small>{fmt(a.payments.length)}</small></h2>
        {a.payments.length ? <Table label="Payments received" cols={cols(PAYMENTS)} rows={rows('payments')} actions={actions('payments')} /> : <p className="empty">No payments {none}.</p>}
      </section>
    </>
  );
}
