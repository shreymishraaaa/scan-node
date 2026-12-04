// Automatic analysis for ANY spreadsheet: infers each column's type from its values,
// computes statistics, and decides which charts make sense. No column names are assumed.

const isBlank = (v) => v === null || v === undefined || String(v).trim() === '';
const normHeader = (h) => String(h ?? '').toLowerCase().replace(/[^a-z0-9₹$%]+/g, ' ').trim();

export const TYPE_LABELS = {
  number: 'Number', currency: 'Money', percent: 'Percent', date: 'Date', boolean: 'Yes / No',
  category: 'Category', email: 'Email', phone: 'Phone', id: 'ID', text: 'Text', empty: 'Empty',
};

// ---------------------------------------------------------------- value parsers

const BOOL_TRUE = new Set(['yes', 'y', 'true', 'present', 'done', 'paid', 'checked', '✓', '✔']);
const BOOL_FALSE = new Set(['no', 'n', 'false', 'absent', 'pending', 'unpaid', 'unchecked', '✗', '✘']);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean' || isBlank(value)) return null;
  let text = String(value).trim();
  const negative = /^\(.*\)$/.test(text); // accounting negatives: (500)
  text = text.replace(/^\(|\)$/g, '').replace(/₹|rs\.?|inr|\$|€|£|usd|,|\s/gi, '');
  const percent = text.endsWith('%');
  if (percent) text = text.slice(0, -1);
  if (!/^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(text)) return null;
  const n = Number(text) * (negative ? -1 : 1);
  return Number.isFinite(n) ? n : null;
}

function parseBool(value) {
  if (value === true || value === false) return value;
  if (isBlank(value)) return null;
  const t = String(value).trim().toLowerCase();
  if (BOOL_TRUE.has(t)) return true;
  if (BOOL_FALSE.has(t)) return false;
  return undefined; // not a boolean word
}

// Dates arrive as formatted strings. d/m/y vs m/d/y is decided per column.
function dateParts(text) {
  const m = String(text).trim().match(/^(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]m)?)?$/i);
  return m ? m.slice(1) : null;
}
function makeDate(parts, order) {
  let [a, b, c, hh, mm, ss, ampm] = parts.map((x) => (x === undefined ? x : x));
  let y; let mo; let d;
  if (a.length === 4) { y = +a; mo = +b; d = +c; } else if (order === 'dmy') { d = +a; mo = +b; y = +c; } else { mo = +a; d = +b; y = +c; }
  if (y < 100) y += 2000;
  let h = hh ? +hh : 0;
  if (ampm) { if (/pm/i.test(ampm) && h < 12) h += 12; if (/am/i.test(ampm) && h === 12) h = 0; }
  const date = new Date(y, mo - 1, d, h, mm ? +mm : 0, ss ? +ss : 0);
  return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d ? date : null;
}
function parseDateColumn(values) {
  const parts = values.map((v) => (typeof v === 'string' ? dateParts(v) : null));
  const dmy = parts.some((p) => p && p[0].length <= 2 && +p[0] > 12);
  const order = dmy ? 'dmy' : 'mdy';
  return values.map((v, i) => {
    if (parts[i]) return makeDate(parts[i], order);
    if (typeof v === 'string' && /[a-z]{3}/i.test(v) && /\d{4}/.test(v)) { const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d; }
    return null;
  });
}

const normPhone = (v) => String(v ?? '').replace(/\D/g, '').slice(-10);

// ---------------------------------------------------------------- profiling

const share = (part, whole) => (whole ? part / whole : 0);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q; const lo = Math.floor(pos); const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function profileColumn(header, index, rows) {
  const raw = rows.map((row) => row[index]);
  const filled = raw.filter((v) => !isBlank(v));
  const h = normHeader(header);
  const base = { index, header: String(header || `Column ${index + 1}`), filled: filled.length, blank: raw.length - filled.length };
  if (!filled.length) return { ...base, type: 'empty' };

  const n = filled.length;
  const distinctRaw = new Set(filled.map((v) => String(v).trim().toLowerCase()));
  const nums = filled.map(parseNumber);
  const numOk = nums.filter((x) => x !== null).length;
  const bools = filled.map(parseBool);
  const boolOk = bools.filter((x) => x === true || x === false).length;
  const emailOk = filled.filter((v) => EMAIL.test(String(v).trim())).length;
  const dates = parseDateColumn(filled);
  const dateOk = dates.filter(Boolean).length;
  const phoneHeader = /\b(phone|mobile|contact|whatsapp|tel)\b/.test(h);
  const idHeader = /\b(id|no|number|code|roll|ref|reference|serial|sr|s no|uid)\b/.test(h) && !/\b(amount|price|cost|count|qty|quantity|age|score)\b/.test(h);

  let type;
  if (emailOk / n >= 0.8) type = 'email';
  else if (phoneHeader && filled.filter((v) => normPhone(v).length >= 7).length / n >= 0.8) type = 'phone';
  else if (boolOk / n >= 0.9 && distinctRaw.size <= 4) type = 'boolean';
  else if (dateOk / n >= 0.8 && numOk / n < 0.8) type = 'date';
  else if (numOk / n >= 0.8) {
    const isInt = nums.every((x) => x === null || Number.isInteger(x));
    const unique = new Set(nums.filter((x) => x !== null)).size === numOk;
    // ID-like header and (almost) all values distinct: a few repeats are duplicates, not a measure.
    if ((idHeader && distinctRaw.size >= n * 0.9) || (isInt && unique && n > 20 && distinctRaw.size === n && nums.filter((x) => x !== null).every((x) => x > 1e6))) type = 'id';
    else if (/₹|\$|\b(rs|inr|usd|amount|price|cost|fee|fees|spent|spend|revenue|salary|paid|payment|money|total|budget|income|expense|sales)\b/.test(h) || filled.some((v) => /₹|\$|rs\.?\s?\d/i.test(String(v)))) type = 'currency';
    else if (/%/.test(h) || filled.filter((v) => /%$/.test(String(v).trim())).length / n >= 0.5) type = 'percent';
    else if (distinctRaw.size <= 12 && distinctRaw.size < n * 0.5 && isInt) type = 'category'; // e.g. ratings 1-5
    else type = 'number';
  } else if (distinctRaw.size <= 25 && distinctRaw.size <= n * 0.6) type = 'category';
  else if (distinctRaw.size === n || distinctRaw.size > n * 0.9) type = idHeader ? 'id' : 'text';
  else type = distinctRaw.size <= 60 ? 'category' : 'text';

  const profile = { ...base, type, distinct: distinctRaw.size };

  if (['number', 'currency', 'percent'].includes(type)) {
    const values = nums.filter((x) => x !== null);
    const sorted = [...values].sort((a, b) => a - b);
    Object.assign(profile, {
      invalid: n - values.length,
      invalidSamples: filled.filter((_, i) => nums[i] === null).slice(0, 3).map(String),
      sum: sum(values), mean: values.length ? sum(values) / values.length : null, min: sorted[0], max: sorted[sorted.length - 1],
      median: quantile(sorted, 0.5), q1: quantile(sorted, 0.25), q3: quantile(sorted, 0.75), zeros: values.filter((x) => x === 0).length,
      negatives: values.filter((x) => x < 0).length,
    });
    const iqr = profile.q3 - profile.q1;
    profile.outliers = iqr > 0 ? values.filter((x) => x < profile.q1 - 1.5 * iqr || x > profile.q3 + 1.5 * iqr).length : 0;
  }
  if (type === 'boolean') {
    profile.trueCount = bools.filter((x) => x === true).length;
    profile.falseCount = bools.filter((x) => x === false).length;
    profile.invalid = n - boolOk;
    // Keep the sheet's own wording (Present/Absent, Paid/Unpaid…) instead of a generic Yes/No.
    const spelling = (want) => {
      const counts = new Map();
      filled.forEach((v, i) => { if (bools[i] === want && typeof v !== 'boolean') { const t = String(v).trim(); counts.set(t, (counts.get(t) || 0) + 1); } });
      const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      if (!top || /^(true|false)$/i.test(top)) return want ? 'Yes' : 'No';
      return top.length <= 3 ? top.toUpperCase() === top ? top : top[0].toUpperCase() + top.slice(1) : top[0].toUpperCase() + top.slice(1);
    };
    profile.trueLabel = spelling(true);
    profile.falseLabel = spelling(false);
  }
  if (type === 'date') {
    const valid = dates.filter(Boolean).sort((a, b) => a - b);
    Object.assign(profile, { invalid: n - valid.length, minDate: valid[0], maxDate: valid[valid.length - 1] });
  }
  if (['email', 'phone', 'id'].includes(type)) {
    const keys = filled.map((v) => (type === 'phone' ? normPhone(v) : String(v).trim().toLowerCase()));
    const seen = new Map(); const dups = [];
    keys.forEach((k, i) => { if (seen.has(k)) dups.push(String(filled[i]).trim()); else seen.set(k, i); });
    profile.duplicates = dups.length;
    profile.duplicateSamples = [...new Set(dups)].slice(0, 3);
    if (type === 'email') { profile.invalid = n - emailOk; profile.invalidSamples = filled.filter((v) => !EMAIL.test(String(v).trim())).slice(0, 3).map(String); }
  }
  return profile;
}

// Typed cell accessor used by charts and filters.
export function cellValue(row, col, parsedDates) {
  const v = row[col.index];
  switch (col.type) {
    case 'number': case 'currency': case 'percent': return parseNumber(v);
    case 'boolean': { const b = parseBool(v); return b === true || b === false ? b : null; }
    case 'date': return parsedDates?.get(row) ?? null;
    case 'category': return isBlank(v) ? null : String(v).trim();
    default: return isBlank(v) ? null : String(v).trim();
  }
}

export function profileSheet(headers, rawRows) {
  const width = Math.max(headers.length, ...rawRows.map((r) => r.length), 0);
  const rows = rawRows.filter((r) => r && !r.every(isBlank));
  const columns = Array.from({ length: width }, (_, i) => profileColumn(headers[i], i, rows)).filter((c) => !(c.type === 'empty' && !String(headers[c.index] ?? '').trim()));

  // Pre-parse dates per row so charts/filters don't re-run the heuristic.
  const dateMaps = {};
  columns.filter((c) => c.type === 'date').forEach((c) => {
    const parsed = parseDateColumn(rows.map((r) => r[c.index]));
    dateMaps[c.index] = new Map(rows.map((r, i) => [r, parsed[i]]));
  });

  // Fully duplicated rows.
  const seen = new Set(); let duplicateRows = 0;
  rows.forEach((r) => { const key = JSON.stringify(r.map((v) => String(v ?? '').trim().toLowerCase())); if (seen.has(key)) duplicateRows += 1; else seen.add(key); });

  const labelColumn = columns.find((c) => /\bname\b/.test(normHeader(c.header)) && c.type === 'text')
    || columns.find((c) => c.type === 'text') || columns.find((c) => c.type === 'email') || columns.find((c) => c.type === 'id') || null;

  const cells = rows.length * columns.length;
  const filledCells = sum(columns.map((c) => c.filled));
  return {
    rows, columns, dateMaps, labelColumn, duplicateRows,
    blankRows: rawRows.length - rows.length, totalRows: rawRows.length,
    completeness: cells ? filledCells / cells : 1,
  };
}

// ---------------------------------------------------------------- grouping helpers

export function groupBy(rows, col, dateMaps) {
  const buckets = new Map();
  rows.forEach((row) => {
    let key; let label;
    const v = cellValue(row, col, dateMaps[col.index]);
    if (v === null || v === undefined) { key = '__blank'; label = '(blank)'; } else if (col.type === 'boolean') { key = v ? 'yes' : 'no'; label = v ? col.trueLabel || 'Yes' : col.falseLabel || 'No'; } else { key = String(v).toLowerCase(); label = String(v); }
    const bucket = buckets.get(key) || { key, rows: [], spellings: new Map() };
    bucket.rows.push(row);
    bucket.spellings.set(label, (bucket.spellings.get(label) || 0) + 1);
    buckets.set(key, bucket);
  });
  return [...buckets.values()].map((b) => ({ key: b.key, label: [...b.spellings.entries()].sort((x, y) => y[1] - x[1])[0][0], rows: b.rows, count: b.rows.length }))
    .sort((a, b) => (a.key === '__blank') - (b.key === '__blank') || b.count - a.count || a.label.localeCompare(b.label));
}

export function foldOther(groups, max) {
  const real = groups.filter((g) => g.key !== '__blank');
  const blank = groups.filter((g) => g.key === '__blank');
  if (real.length <= max) return groups;
  const kept = real.slice(0, max - 1);
  const rest = real.slice(max - 1);
  return [...kept, { key: '__other', label: `Other (${rest.length})`, rows: rest.flatMap((g) => g.rows), count: sum(rest.map((g) => g.count)) }, ...blank];
}

const niceStep = (range, target) => {
  const raw = range / target; const exp = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 2.5, 5, 10].map((m) => m * exp).find((s) => s >= raw) || raw;
};

export function histogram(rows, col, target = 8) {
  const values = rows.map((r) => ({ r, v: cellValue(r, col) })).filter((x) => x.v !== null);
  if (!values.length) return [];
  const min = Math.min(...values.map((x) => x.v)); const max = Math.max(...values.map((x) => x.v));
  if (min === max) return [{ from: min, to: max, rows: values.map((x) => x.r) }];
  const step = niceStep(max - min, target);
  const start = Math.floor(min / step) * step;
  const bins = [];
  for (let from = start; from <= max; from += step) bins.push({ from, to: from + step, rows: [] });
  values.forEach(({ r, v }) => { const i = Math.min(bins.length - 1, Math.floor((v - start) / step)); bins[i].rows.push(r); });
  return bins;
}

export function timeline(rows, col, dateMaps) {
  const map = dateMaps[col.index];
  const dated = rows.map((r) => ({ r, d: map?.get(r) })).filter((x) => x.d);
  if (!dated.length) return { unit: 'day', points: [] };
  const min = Math.min(...dated.map((x) => x.d)); const max = Math.max(...dated.map((x) => x.d));
  const spanDays = (max - min) / 864e5;
  const sameDay = spanDays < 1;
  const unit = sameDay ? 'hour' : spanDays <= 62 ? 'day' : spanDays <= 400 ? 'week' : 'month';
  const keyOf = (d) => {
    if (unit === 'hour') return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours());
    if (unit === 'day') return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    if (unit === 'week') { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
    return new Date(d.getFullYear(), d.getMonth(), 1);
  };
  const buckets = new Map();
  dated.forEach(({ r, d }) => { const k = keyOf(d).getTime(); const b = buckets.get(k) || []; b.push(r); buckets.set(k, b); });
  // Fill gaps so the trend line is honest about quiet periods (cap to keep it readable).
  const keys = [...buckets.keys()].sort((a, b) => a - b);
  const points = [];
  const step = (t) => { const d = new Date(t); if (unit === 'hour') d.setHours(d.getHours() + 1); else if (unit === 'day') d.setDate(d.getDate() + 1); else if (unit === 'week') d.setDate(d.getDate() + 7); else d.setMonth(d.getMonth() + 1); return d.getTime(); };
  for (let t = keys[0]; t <= keys[keys.length - 1] && points.length < 120; t = step(t)) points.push({ t, rows: buckets.get(t) || [] });
  const fmt = (t) => {
    const d = new Date(t);
    if (unit === 'hour') return d.toLocaleTimeString(undefined, { hour: 'numeric' });
    if (unit === 'month') return d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  };
  return { unit, points: points.map((p) => ({ ...p, label: fmt(p.t) })) };
}

export function pearson(rows, a, b) {
  const pairs = rows.map((r) => [cellValue(r, a), cellValue(r, b)]).filter(([x, y]) => x !== null && y !== null);
  if (pairs.length < 5) return null;
  const mx = sum(pairs.map((p) => p[0])) / pairs.length; const my = sum(pairs.map((p) => p[1])) / pairs.length;
  let num = 0; let dx = 0; let dy = 0;
  pairs.forEach(([x, y]) => { num += (x - mx) * (y - my); dx += (x - mx) ** 2; dy += (y - my) ** 2; });
  return dx && dy ? { r: num / Math.sqrt(dx * dy), n: pairs.length } : null;
}

// ---------------------------------------------------------------- chart planning

export const isNumeric = (c) => ['number', 'currency', 'percent'].includes(c.type);
export const isGroupable = (c) => c.type === 'boolean' || (c.type === 'category' && c.distinct >= 2);

export function planCharts(profile) {
  const { columns } = profile;
  const numeric = columns.filter(isNumeric);
  const groupables = columns.filter(isGroupable).sort((a, b) => (a.type === 'boolean') - (b.type === 'boolean') || a.distinct - b.distinct);
  const booleans = columns.filter((c) => c.type === 'boolean');
  const dates = columns.filter((c) => c.type === 'date');

  // Cross charts: each numeric measure broken down by the most useful grouping columns.
  const cross = [];
  numeric.slice(0, 4).forEach((measure) => {
    groupables.filter((g) => g.distinct <= 15).slice(0, 3).forEach((group) => cross.push({ measure, group }));
  });

  // Numeric pairs for correlation, strongest first.
  const pairs = [];
  for (let i = 0; i < numeric.length; i += 1) for (let j = i + 1; j < numeric.length; j += 1) {
    const result = pearson(profile.rows, numeric[i], numeric[j]);
    if (result) pairs.push({ a: numeric[i], b: numeric[j], ...result });
  }
  pairs.sort((x, y) => Math.abs(y.r) - Math.abs(x.r));

  return { numeric, groupables, booleans, dates, cross: cross.slice(0, 8), pairs };
}

// ---------------------------------------------------------------- formatting + insights

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
export function formatValue(col, v) {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  if (col.type === 'currency') return Math.abs(v) >= 1 && Number.isInteger(Math.round(v)) && Math.abs(v - Math.round(v)) < 0.005 ? inr.format(v) : `₹${num.format(v)}`;
  if (col.type === 'percent') return `${num.format(v)}%`;
  return num.format(v);
}
export const formatPct = (part, whole, d = 0) => (whole ? `${((part / whole) * 100).toFixed(d)}%` : '0%');

function strength(r) {
  const a = Math.abs(r);
  return a >= 0.7 ? 'strong' : a >= 0.4 ? 'moderate' : a >= 0.2 ? 'weak' : null;
}
export { strength as correlationStrength };

export function buildAutoInsights(profile, plan, rows) {
  const out = [];
  const total = rows.length;
  if (!total) return ['No rows match the current filters.'];
  out.push(`${total.toLocaleString('en-IN')} row${total === 1 ? '' : 's'} across ${profile.columns.length} columns analysed; the sheet is ${(profile.completeness * 100).toFixed(0)}% filled in.`);

  plan.groupables.filter((c) => c.type === 'category').slice(0, 3).forEach((col) => {
    const groups = groupBy(rows, col, profile.dateMaps).filter((g) => g.key !== '__blank');
    if (groups.length >= 2) out.push(`Most common ${col.header}: “${groups[0].label}” (${groups[0].count}, ${formatPct(groups[0].count, total)} of rows)${groups.length > 1 ? `, followed by “${groups[1].label}” (${groups[1].count})` : ''}.`);
  });
  plan.booleans.slice(0, 4).forEach((col) => {
    const yes = rows.filter((r) => cellValue(r, col) === true).length;
    const known = rows.filter((r) => cellValue(r, col) !== null).length;
    if (known) out.push(`${col.header}: ${formatPct(yes, known)} “${col.trueLabel}” (${yes} of ${known}), ${known - yes} “${col.falseLabel}”.`);
  });
  if (plan.booleans.length >= 2) {
    const rates = plan.booleans.map((c) => { const known = rows.filter((r) => cellValue(r, c) !== null).length; return { c, rate: known ? rows.filter((r) => cellValue(r, c) === true).length / known : 0 }; }).sort((a, b) => b.rate - a.rate);
    out.push(`Highest positive rate: ${rates[0].c.header} (${(rates[0].rate * 100).toFixed(0)}%); lowest: ${rates[rates.length - 1].c.header} (${(rates[rates.length - 1].rate * 100).toFixed(0)}%).`);
  }
  plan.numeric.slice(0, 4).forEach((col) => {
    const values = rows.map((r) => cellValue(r, col)).filter((v) => v !== null);
    if (!values.length) return;
    const s = sum(values); const avg = s / values.length;
    const best = rows.reduce((acc, r) => { const v = cellValue(r, col); return v !== null && (acc === null || v > cellValue(acc, col)) ? r : acc; }, null);
    const who = profile.labelColumn && best ? ` (${String(best[profile.labelColumn.index] ?? '').trim() || 'unnamed'})` : '';
    out.push(`${col.header}: ${col.type === 'percent' ? '' : `total ${formatValue(col, s)}, `}average ${formatValue(col, avg)}, highest ${formatValue(col, cellValue(best, col))}${who}.`);
  });
  plan.cross.slice(0, 3).forEach(({ measure, group }) => {
    const groups = groupBy(rows, group, profile.dateMaps).filter((g) => g.key !== '__blank').map((g) => {
      const vals = g.rows.map((r) => cellValue(r, measure)).filter((v) => v !== null);
      return { label: g.label, avg: vals.length ? sum(vals) / vals.length : null, n: vals.length };
    }).filter((g) => g.avg !== null && g.n >= 2).sort((a, b) => b.avg - a.avg);
    if (groups.length >= 2 && groups[0].avg !== groups[groups.length - 1].avg) {
      out.push(`Average ${measure.header} is highest for ${group.header} = “${groups[0].label}” (${formatValue(measure, groups[0].avg)}) and lowest for “${groups[groups.length - 1].label}” (${formatValue(measure, groups[groups.length - 1].avg)}).`);
    }
  });
  const pair = plan.pairs.find((p) => strength(p.r));
  if (pair) out.push(`${pair.a.header} and ${pair.b.header} have a ${strength(pair.r)} ${pair.r > 0 ? 'positive' : 'negative'} relationship (r = ${pair.r.toFixed(2)}): when one ${pair.r > 0 ? 'rises' : 'falls'}, the other tends to ${pair.r > 0 ? 'rise' : 'fall'}.`);
  plan.dates.slice(0, 1).forEach((col) => {
    const { unit, points } = timeline(rows, col, profile.dateMaps);
    if (points.length >= 2) { const peak = [...points].sort((a, b) => b.rows.length - a.rows.length)[0]; out.push(`Busiest ${unit} by ${col.header}: ${peak.label} with ${peak.rows.length} row${peak.rows.length === 1 ? '' : 's'}.`); }
  });
  return out;
}

export function qualityIssues(profile) {
  const issues = [];
  if (profile.duplicateRows) issues.push(`${profile.duplicateRows} fully duplicated row${profile.duplicateRows === 1 ? '' : 's'}.`);
  if (profile.blankRows) issues.push(`${profile.blankRows} empty row${profile.blankRows === 1 ? '' : 's'} skipped.`);
  profile.columns.forEach((c) => {
    if (c.duplicates) issues.push(`${c.header}: ${c.duplicates} duplicate value${c.duplicates === 1 ? '' : 's'} (e.g. ${c.duplicateSamples.join(', ')}).`);
    if (c.invalid) issues.push(`${c.header}: ${c.invalid} value${c.invalid === 1 ? '' : 's'} not matching the column type (${TYPE_LABELS[c.type]})${c.invalidSamples?.length ? `, e.g. “${c.invalidSamples.join('”, “')}”` : ''}.`);
    if (c.negatives && c.type === 'currency') issues.push(`${c.header}: ${c.negatives} negative amount${c.negatives === 1 ? '' : 's'}.`);
    if (c.blank && c.type !== 'empty' && c.blank / (c.blank + c.filled) >= 0.2) issues.push(`${c.header}: ${c.blank} blank cell${c.blank === 1 ? '' : 's'} (${formatPct(c.blank, c.blank + c.filled)}).`);
    if (c.type === 'empty') issues.push(`${c.header}: column is empty.`);
  });
  return issues;
}

// ---------------------------------------------------------------- export

const csvCell = (v) => { const t = v === null || v === undefined ? '' : String(v); return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
export function rowsToCsv(headers, rows, width) {
  const w = width ?? headers.length;
  const head = Array.from({ length: w }, (_, i) => headers[i] ?? `Column ${i + 1}`);
  return `﻿${[head, ...rows.map((r) => Array.from({ length: w }, (_, i) => r[i]))].map((r) => r.map(csvCell).join(',')).join('\r\n')}`;
}

// ---------------------------------------------------------------- header row detection

// Many sheets start with a title/metadata block ("Event: X, Synced at: …") above the real
// header row. Row 1 is kept unless it clearly isn't a header (blank, a single cell, or it
// contains data-like values such as emails, dates or numbers); then the first row in the
// top 15 that looks like a header — several distinct, non-numeric text labels — is used.
function looksLikeData(v) {
  if (typeof v === 'number' || typeof v === 'boolean') return true;
  const t = String(v).trim();
  if (EMAIL.test(t) || dateParts(t) || /^\d{4}-\d{2}-\d{2}/.test(t)) return true;
  const digits = (t.match(/\d/g) || []).length;
  return t.length > 0 && digits / t.length >= 0.5;
}
function headerLike(row) {
  const cells = (row || []).filter((v) => !isBlank(v));
  if (cells.length < 2 || cells.some(looksLikeData)) return false;
  return new Set(cells.map((v) => String(v).trim().toLowerCase())).size === cells.length;
}

export function locateHeader(headers, rows) {
  const all = [headers || [], ...(rows || [])];
  const first = all[0].filter((v) => !isBlank(v));
  const firstIsBad = first.length < 2 || first.some((v) => typeof v !== 'number' && looksLikeData(v));
  if (!firstIsBad) return { headers: all[0], rows: all.slice(1), headerRow: 1 };
  for (let i = 1; i < Math.min(15, all.length - 1); i += 1) {
    if (headerLike(all[i]) && all.slice(i + 1).some((r) => r && r.some((v) => !isBlank(v)))) {
      return { headers: all[i], rows: all.slice(i + 1), headerRow: i + 1 };
    }
  }
  return { headers: all[0], rows: all.slice(1), headerRow: 1 };
}
