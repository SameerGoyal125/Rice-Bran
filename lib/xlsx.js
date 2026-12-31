import { strToU8, zipSync } from 'fflate';
import { average, oilFromRetest, round, sum } from './calc.js';

// Builds a real .xlsx laid out like the original sheet, with live formulas.
// Each formula also carries its result, so phone previews show the numbers.

const esc = (s) =>
  String(s).toWellFormed().replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
    .replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const serial = (date) => Date.parse(date) / 864e5 + 25569; // Excel counts days from 1900
const asTyped = (v) => (Number.isFinite(Number(v)) && String(Number(v)) === v ? Number(v) : v); // "20" -> 20, "OK" and "007" stay

const FONTS = [
  '<sz val="11"/><name val="Calibri"/>',
  '<b/><sz val="16"/><color rgb="FF12392B"/><name val="Calibri"/>',
  '<b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/>',
  '<b/><sz val="11"/><name val="Calibri"/>',
  '<sz val="11"/><color rgb="FF59665E"/><name val="Calibri"/>',
  '<u/><sz val="11"/><color rgb="FF12392B"/><name val="Calibri"/>',
];
// [font, fill, border, number format, alignment]
const [MONEY_FMT, DATE_FMT] = [164, 165];
const STYLES = {
  plain: [0, 0, 0, 0, ''],
  title: [1, 0, 0, 0, ''],
  note: [4, 0, 0, 0, ''],
  head: [2, 2, 1, 0, 'horizontal="center" vertical="center" wrapText="1"'],
  text: [0, 0, 1, 0, 'horizontal="left"'],
  link: [5, 0, 1, 0, 'horizontal="left"'],
  date: [0, 0, 1, DATE_FMT, 'horizontal="center"'],
  number: [0, 0, 1, 0, 'horizontal="right"'],
  money: [0, 0, 1, MONEY_FMT, 'horizontal="right"'],
  totalText: [3, 3, 1, 0, 'horizontal="left"'],
  totalNumber: [3, 3, 1, 0, 'horizontal="right"'],
  totalMoney: [3, 3, 1, MONEY_FMT, 'horizontal="right"'],
};
const styleIds = Object.keys(STYLES);

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG = 'http://schemas.openxmlformats.org/package/2006';
const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
const all = (list, fn) => list.map(fn).join('');

const stylesXml = () => {
  const line = '<{} style="thin"><color rgb="FFB9C2BA"/></{}>';
  const box = all(['left', 'right', 'top', 'bottom'], (side) => line.replaceAll('{}', side));
  const solid = (rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/></patternFill></fill>`;
  const lakhs = esc('[>=10000000]##\\,##\\,##\\,##0.00;[>=100000]##\\,##\\,##0.00;##,##0.00');
  return `${HEAD}<styleSheet ${MAIN}>
<numFmts count="2"><numFmt numFmtId="${MONEY_FMT}" formatCode="${lakhs}"/><numFmt numFmtId="${DATE_FMT}" formatCode="dd\\.mm\\.yyyy"/></numFmts>
<fonts count="${FONTS.length}">${all(FONTS, (f) => `<font>${f}</font>`)}</fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${solid('FF12392B')}${solid('FFF3E8CF')}</fills>
<borders count="2"><border><left/><right/><top/><bottom/></border><border>${box}</border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${styleIds.length}">${all(Object.values(STYLES), ([font, fill, border, fmt, align]) =>
    `<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${align && `<alignment ${align}/>`}</xf>`)}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
};

// cells: [column, row, style, value, formula]
function sheetXml({ cells, widths, merges = [], links = [] }, textId) {
  const rows = new Map();
  for (const [col, r, style, value, formula] of cells) {
    const isText = typeof value === 'string' && value !== '';
    const v = value == null || value === '' ? '' : `<v>${isText ? textId(value) : value}</v>`;
    const xml = `<c r="${col}${r}" s="${styleIds.indexOf(style)}"${isText ? ' t="s"' : ''}>${formula ? `<f>${esc(formula)}</f>` : ''}${v}</c>`;
    rows.set(r, [...(rows.get(r) ?? []), [col, xml]]);
  }
  const sorted = [...rows].sort(([a], [b]) => a - b);
  return `${HEAD}<worksheet ${MAIN}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${all(widths, (w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)}</cols>
<sheetData>${all(sorted, ([r, list]) => `<row r="${r}">${all(list.sort(([a], [b]) => (a < b ? -1 : 1)), ([, xml]) => xml)}</row>`)}</sheetData>
${merges.length ? `<mergeCells count="${merges.length}">${all(merges, (m) => `<mergeCell ref="${m}"/>`)}</mergeCells>` : ''}
${links.length ? `<hyperlinks>${all(links, ([ref, to]) => `<hyperlink ref="${ref}" location="${esc(to)}"/>`)}</hyperlinks>` : ''}
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/>
</worksheet>`;
}

const COLUMNS = [
  ['A', 'S.No', 6], ['B', 'DATED', 12], ['C', 'LOT NO', 13], ['D', 'BAGS', 8], ['E', 'WEIGHT', 10],
  ['F', 'LESS BARDANA WEIGHT', 14], ['G', 'LAB NAME', 17], ['H', 'RETEST OIL', 9], ['I', 'OIL', 8], ['J', 'RATE', 9],
  ['K', 'AMOUNT', 16], ['L', 'BARDANA', 12], ['M', 'FFA', 9], ['N', 'FFA CUT', 12], ['O', 'TOTAL AMOUNT', 17],
];
const PAYMENT_WIDTHS = [3, 12, 18, 16]; // P to S

const period = ({ from, to }) => {
  const show = (d) => d.split('-').reverse().join('.');
  return [from && `From ${show(from)}`, to && `${from ? 'to' : 'Up to'} ${show(to)}`].filter(Boolean).join(' ');
};

function partySheet({ name, sales, payments, opening, sold, received, balance }, range) {
  const cells = [['C', 1, 'title', name], ['C', 2, 'note', period(range)]];
  const merges = ['Q3:S3'];
  for (const [col, label] of COLUMNS) cells.push([col, 3, 'head', label]);
  cells.push(['Q', 3, 'head', 'PAYMENT RECEIVED'], ['R', 3, 'head'], ['S', 3, 'head']);
  cells.push(['Q', 4, 'head', 'DATE'], ['R', 4, 'head', 'PARTICULAR'], ['S', 4, 'head', 'AMOUNT']);

  sales.forEach((s, i) => {
    const r = i + 4;
    const kg = s.bag_kg === 1 ? '' : `*${s.bag_kg}`;
    cells.push(
      ['A', r, 'number', i + 1], ['B', r, 'date', serial(s.date)], ['C', r, 'text', asTyped(s.lot_no)],
      ['D', r, 'number', s.bags], ['E', r, 'number', s.weight],
      ['F', r, 'number', s.net, `E${r}-(D${r}${kg}/100)`],
      ['G', r, 'text', s.lab_name], ['H', r, 'number', s.retest_oil], ['I', r, 'number', s.oil, s.retest_oil >= 1 && s.oil === oilFromRetest(s.retest_oil) ? `H${r}-1-MAX(0,H${r}-16)/2` : ''], ['J', r, 'number', s.rate],
      ['K', r, 'money', s.amount, `ROUND(F${r}*I${r}*J${r},2)`],
      ['L', r, 'money', s.bardana, `ROUND(D${r}*${s.bag_rate},2)`],
      ['M', r, 'text', asTyped(s.ffa)], ['N', r, 'money', s.ffa_cut],
      ['O', r, 'money', s.total, `K${r}+L${r}-N${r}`],
    );
  });
  payments.forEach((p, i) => {
    const r = i + 5;
    cells.push(['Q', r, 'date', serial(p.date)], ['R', r, 'text', p.particular], ['S', r, 'money', p.amount]);
  });

  const last = Math.max(3 + sales.length, 4 + payments.length, 5);
  const t = last + 1;
  const total = (col, style, value, first = 4) => cells.push([col, t, style, value, `SUM(${col}${first}:${col}${last})`]);
  for (const col of 'ABCGHMQR') cells.push([col, t, 'totalText', col === 'C' ? 'GRAND TOTAL' : col === 'Q' ? 'TOTAL' : col === 'H' ? 'AVERAGE' : '']);
  for (const [col, key] of [['D', 'bags'], ['E', 'weight'], ['F', 'net']]) total(col, 'totalNumber', sum(sales, key));
  for (const [col, key] of [['K', 'amount'], ['L', 'bardana'], ['N', 'ffa_cut']]) total(col, 'totalMoney', sum(sales, key));
  for (const [col, key] of [['I', 'oil'], ['J', 'rate']]) cells.push([col, t, 'totalNumber', average(sales, key), `IFERROR(ROUND(AVERAGE(${col}4:${col}${last}),2),"")`]);
  total('O', 'totalMoney', sold);
  total('S', 'totalMoney', received, 5);

  let r = t;
  const line = (label, value, formula) => {
    r += 1;
    merges.push(`L${r}:N${r}`);
    cells.push(['L', r, 'totalText', label], ['M', r, 'totalText'], ['N', r, 'totalText'], ['O', r, 'totalMoney', value, formula]);
    return `O${r}`;
  };
  const open = range.from ? line('OPENING BALANCE', opening) : '';
  const paid = line('PAYMENT RECEIVED', received, `S${t}`);
  const due = line('BALANCE', balance, `${open && `${open}+`}O${t}-${paid}`);
  return { name, cells, merges, widths: [...COLUMNS.map(([, , w]) => w), ...PAYMENT_WIDTHS], at: { oil: `I${t}`, rate: `J${t}`, opening: open, sold: `O${t}`, received: paid, balance: due } };
}

function summarySheet(accounts, sheets, range) {
  const cols = [...(range.from ? [['opening', 'OPENING BALANCE']] : []), ['sold', 'TOTAL SALES'], ['received', 'RECEIVED'], ['balance', 'BALANCE']]
    .map(([key, label], i) => ['EFGH'[i], key, label]);
  const cells = [['B', 1, 'title', 'Rice bran, all parties'], ['B', 2, 'note', period(range)], ['A', 3, 'head', 'S.No'], ['B', 3, 'head', 'PARTY']];
  const links = [];
  const t = accounts.length + 4;
  cells.push(['A', t, 'totalText'], ['B', t, 'totalText', 'TOTAL']);
  for (const [col, key, label] of cols) {
    cells.push([col, 3, 'head', label], [col, t, 'totalMoney', round(sum(accounts, key)), `SUM(${col}4:${col}${t - 1})`]);
  }
  const everySale = accounts.flatMap((a) => a.sales);
  for (const [col, key, label] of [['C', 'oil', 'AVG OIL'], ['D', 'rate', 'AVG RATE']]) {
    cells.push([col, 3, 'head', label], [col, t, 'totalNumber', average(everySale, key)]);
    accounts.forEach((a, i) => cells.push([col, i + 4, 'number', average(a.sales, key), `'${sheets[i].name.replaceAll("'", "''")}'!${sheets[i].at[key]}`]));
  }
  accounts.forEach((a, i) => {
    const r = i + 4;
    const sheet = `'${sheets[i].name.replaceAll("'", "''")}'!`;
    cells.push(['A', r, 'number', i + 1], ['B', r, 'link', a.name]);
    links.push([`B${r}`, `${sheet}A1`]);
    for (const [col, key] of cols) cells.push([col, r, 'money', a[key], sheet + sheets[i].at[key]]);
  });
  return { name: 'Summary', cells, links, widths: [6, 34, 10, 10, 18, 18, 18, 18] };
}

// Excel allows 31 characters, no []:*?/\ and no two sheets with the same name.
function nameSheets(names) {
  const used = new Set(['summary', 'history']);
  return names.map((name) => {
    const tidy = (length) => name.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, length).replace(/^['\s]+|['\s]+$/g, '') || 'Party';
    let out = tidy(31);
    for (let n = 2; used.has(out.toLowerCase()); n++) out = `${tidy(26)} (${n})`;
    used.add(out.toLowerCase());
    return out;
  });
}

// accounts: [{ name, sales, payments, opening, sold, received, balance }]
export function workbook(accounts, range = {}, withSummary = accounts.length !== 1) {
  const names = nameSheets(accounts.map((a) => a.name));
  const parties = accounts.map((a, i) => ({ ...partySheet(a, range), name: names[i] }));
  const sheets = withSummary ? [summarySheet(accounts, parties, range), ...parties] : parties;

  const texts = new Map();
  const textId = (s) => (texts.has(s) || texts.set(s, texts.size), texts.get(s));
  const files = Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s, textId)]));
  Object.assign(files, {
    '[Content_Types].xml': `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${TYPE}.sharedStrings+xml"/>${all(sheets, (_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${TYPE}.worksheet+xml"/>`)}</Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook ${MAIN} xmlns:r="${REL}"><sheets>${all(sheets, (s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="${PKG}/relationships">${all(sheets, (_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)}<Relationship Id="styles" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="texts" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    'xl/styles.xml': stylesXml(),
    'xl/sharedStrings.xml': `${HEAD}<sst ${MAIN} count="${texts.size}" uniqueCount="${texts.size}">${all([...texts.keys()], (s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`)}</sst>`,
  });
  return zipSync(Object.fromEntries(Object.entries(files).map(([path, xml]) => [path, strToU8(xml)])));
}
