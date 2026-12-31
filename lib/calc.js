// Reads 150000, "1,50,000" and "" alike
export const toNumber = (v) => Number(String(v ?? '').replace(/[,\s]/g, ''));
const num = (v) => toNumber(v) || 0;

// Rounds the way Excel's ROUND does. Plain Math.round can lose a paisa,
// because 8.575 * 100 is 857.4999999999999 in binary.
export const round = (n, places = 2) => {
  const p = 10 ** places;
  return Math.round(Number((n * p).toPrecision(15))) / p;
};

// Oil to bill on, from the retest: take off 1, then half of whatever is still above 15.
// 16 -> 15, 18 -> 17 -> 16
export function oilFromRetest(retest) {
  const less = toNumber(retest) - 1;
  return String(retest ?? '').trim() === '' || Number.isNaN(less) ? '' : Math.max(0, round(less - Math.max(0, less - 15) / 2, 4));
}

// Same formulas as the Excel sheet. Weights are in quintals, so kg / 100.
export function calc(s) {
  const bags = num(s.bags);
  const net = round(num(s.weight) - (bags * num(s.bag_kg)) / 100, 6); // F = E - D/100
  const amount = round(net * num(s.oil) * num(s.rate)); // K = F * I * J
  const bardana = round(bags * num(s.bag_rate)); // L = D * 5
  return { net, amount, bardana, total: round(amount + bardana - num(s.ffa_cut)) }; // O = K + L - N
}

export const sum = (rows, key) => round(rows.reduce((t, r) => t + (r[key] || 0), 0), 6);

// Plain average of the sales that have a figure, as Excel's AVERAGE does
export const average = (rows, key) => {
  const list = rows.filter((r) => r[key] != null);
  return list.length ? round(sum(list, key) / list.length) : null;
};

// One party's account, or everyone's when no party is given, between two dates.
// Opening is the balance carried in from before the first date.
export function account({ sales, payments }, partyId, { from = '', to = '' } = {}) {
  const mine = (r) => !partyId || r.party_id === partyId;
  const before = (r) => mine(r) && from && r.date < from;
  const inside = (r) => mine(r) && (!from || r.date >= from) && (!to || r.date <= to);
  const s = sales.filter(inside);
  const p = payments.filter(inside);
  const opening = round(sum(sales.filter(before), 'total') - sum(payments.filter(before), 'amount'));
  const sold = sum(s, 'total');
  const received = sum(p, 'amount');
  return { sales: s, payments: p, opening, sold, received, balance: round(opening + sold - received) };
}

// Every typed word must be in the name. Names that begin with the text come first.
export function findParties(parties, text) {
  const q = text.trim().toLowerCase();
  const words = q.split(/\s+/);
  const rank = (p) => {
    const name = p.name.toLowerCase();
    return name.startsWith(q) ? 0 : name.includes(` ${q}`) ? 1 : 2;
  };
  return parties
    .filter((p) => words.every((w) => p.name.toLowerCase().includes(w)))
    .sort((a, b) => rank(a) - rank(b));
}
