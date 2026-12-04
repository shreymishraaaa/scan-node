// Pure analytics for an event's Google Sheet (no React). Every number and sentence the
// dashboard shows is derived here from the real rows; nothing is hard-coded.

export const DAYS = [1, 2, 3];

export const SPEND_BINS = [
  { key: '0-500', label: '₹0–₹500', min: 0, max: 500 },
  { key: '501-1000', label: '₹501–₹1,000', min: 500, max: 1000 },
  { key: '1001-2000', label: '₹1,001–₹2,000', min: 1000, max: 2000 },
  { key: '2001-3000', label: '₹2,001–₹3,000', min: 2000, max: 3000 },
  { key: '3001-5000', label: '₹3,001–₹5,000', min: 3000, max: 5000 },
  { key: '5000+', label: 'Above ₹5,000', min: 5000, max: Infinity },
];

export const PARTICIPATION = [
  { key: '111', label: 'All 3 days' },
  { key: '100', label: 'Only Day 1' },
  { key: '010', label: 'Only Day 2' },
  { key: '001', label: 'Only Day 3' },
  { key: '110', label: 'Day 1 & Day 2' },
  { key: '011', label: 'Day 2 & Day 3' },
  { key: '101', label: 'Day 1 & Day 3' },
  { key: '000', label: 'No day attended' },
];

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
export const formatINR = (value) => (value === null || value === undefined || Number.isNaN(value)
  ? '—'
  : (Number.isInteger(Math.round(value * 100) / 100) ? inr : inr2).format(value));
export const pct = (part, whole, digits = 0) => (whole ? `${((part / whole) * 100).toFixed(digits)}%` : '0%');

const norm = (header) => String(header ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const isBlank = (value) => value === null || value === undefined || String(value).trim() === '';

// ---------------------------------------------------------------- column detection

export function detectColumns(headers) {
  const used = new Set();
  const find = (test) => {
    const index = headers.findIndex((header, i) => !used.has(i) && test(norm(header)));
    if (index >= 0) used.add(index);
    return index >= 0 ? index : null;
  };
  const columns = {};
  columns.email = find((h) => /\be ?mail\b/.test(h));
  columns.phone = find((h) => /\b(phone|mobile|contact|whatsapp)\b/.test(h));
  columns.name = find((h) => /\bname\b/.test(h));
  DAYS.forEach((day) => { columns[`day${day}`] = find((h) => new RegExp(`\\bday ?0?${day}\\b`).test(h)); });
  columns.spend = find((h) => /\b(money|spent|spend|spending|amount|revenue|paid|purchase)\b/.test(h));
  columns.attendance = find((h) => /\b(attendance|attended|present|status)\b/.test(h));
  return columns;
}

export const COLUMN_LABELS = {
  name: 'Name', email: 'Email', phone: 'Phone', attendance: 'Attendance Status',
  day1: 'Visited Day 1', day2: 'Visited Day 2', day3: 'Visited Day 3', spend: 'Total Money Spent',
};

// ---------------------------------------------------------------- value parsing

const YES = new Set(['yes', 'y', 'true', '1', 'visited', 'present', 'attended', '✓', '✔', 'x']);
const NO = new Set(['no', 'n', 'false', '0', 'absent', 'not visited', '✗', '✘', '-']);
const PRESENT = new Set(['present', 'p', 'yes', 'y', 'attended', 'true', '1']);
const ABSENT = new Set(['absent', 'a', 'no', 'n', 'not attended', 'false', '0']);

function parseYesNo(value) {
  if (value === true) return { value: true };
  if (value === false) return { value: false };
  if (isBlank(value)) return { value: null, missing: true };
  const text = String(value).trim().toLowerCase();
  if (YES.has(text)) return { value: true };
  if (NO.has(text)) return { value: false };
  return { value: null, invalid: String(value).trim() };
}

function parseAttendance(value) {
  if (value === true) return { value: 'Present' };
  if (value === false) return { value: 'Absent' };
  if (isBlank(value)) return { value: null, missing: true };
  const text = String(value).trim().toLowerCase();
  if (PRESENT.has(text)) return { value: 'Present' };
  if (ABSENT.has(text)) return { value: 'Absent' };
  return { value: null, invalid: String(value).trim() };
}

function parseMoney(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? { value } : { value: null, invalid: String(value) };
  if (isBlank(value)) return { value: null, missing: true };
  const text = String(value).trim();
  if (/^(n\/?a|na|none|nil|-|—)$/i.test(text)) return { value: null, missing: true };
  const cleaned = text.replace(/₹|rs\.?|inr|,|\s/gi, '');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return { value: null, invalid: text };
  return { value: Number(cleaned) };
}

const normEmail = (value) => (isBlank(value) ? '' : String(value).trim().toLowerCase());
const normPhone = (value) => {
  if (isBlank(value)) return '';
  const digits = String(value).replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
};
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------------------------------------------------------------- members + data quality

export function buildMembers(headers, rows) {
  const columns = detectColumns(headers);
  const cell = (row, key) => (columns[key] === null || columns[key] === undefined ? undefined : row[columns[key]]);
  const quality = {
    totalRows: rows.length, blankRows: 0, duplicateRows: [], duplicatePhones: [],
    invalidEmails: [], invalidAttendance: [], missingAttendance: 0, invalidDays: [], missingDays: 0,
    invalidSpend: [], missingSpend: 0, negativeSpend: [], inconsistent: [],
  };

  const byEmail = new Map();
  const byPhone = new Map();
  const members = [];

  rows.forEach((row, index) => {
    const sheetRow = index + 2; // header is row 1
    if (!row || row.every(isBlank)) { quality.blankRows += 1; return; }

    const name = isBlank(cell(row, 'name')) ? '' : String(cell(row, 'name')).trim();
    const emailRaw = isBlank(cell(row, 'email')) ? '' : String(cell(row, 'email')).trim();
    const email = normEmail(emailRaw);
    const phoneRaw = isBlank(cell(row, 'phone')) ? '' : String(cell(row, 'phone')).trim();
    const phone = normPhone(phoneRaw);
    const label = name || emailRaw || `Row ${sheetRow}`;

    // Duplicate detection: the same email is the same member, so later rows are excluded
    // from every metric (no double counting). A shared phone is only flagged.
    if (email && byEmail.has(email)) {
      quality.duplicateRows.push({ sheetRow, label, email: emailRaw, firstRow: byEmail.get(email).sheetRow });
      return;
    }
    if (emailRaw && !EMAIL_PATTERN.test(emailRaw)) quality.invalidEmails.push({ sheetRow, label, value: emailRaw });

    const attendance = parseAttendance(cell(row, 'attendance'));
    if (columns.attendance !== null) {
      if (attendance.invalid) quality.invalidAttendance.push({ sheetRow, label, value: attendance.invalid });
      if (attendance.missing) quality.missingAttendance += 1;
    }

    const days = {};
    DAYS.forEach((day) => {
      if (columns[`day${day}`] === null) { days[day] = null; return; }
      const parsed = parseYesNo(cell(row, `day${day}`));
      if (parsed.invalid) quality.invalidDays.push({ sheetRow, label, day, value: parsed.invalid });
      if (parsed.missing) quality.missingDays += 1;
      days[day] = parsed.value;
    });
    const daysAttended = DAYS.filter((day) => days[day] === true).length;
    const pattern = DAYS.map((day) => (days[day] === true ? '1' : '0')).join('');

    const spend = parseMoney(cell(row, 'spend'));
    if (columns.spend !== null) {
      if (spend.invalid) quality.invalidSpend.push({ sheetRow, label, value: spend.invalid });
      if (spend.missing) quality.missingSpend += 1;
      if (spend.value !== null && spend.value < 0) quality.negativeSpend.push({ sheetRow, label, value: spend.value });
    }

    if (attendance.value === 'Absent' && daysAttended > 0) {
      quality.inconsistent.push({ sheetRow, label, issue: `marked Absent but visited ${daysAttended} day${daysAttended > 1 ? 's' : ''}` });
    } else if (attendance.value === 'Present' && daysAttended === 0 && DAYS.some((day) => days[day] === false)) {
      quality.inconsistent.push({ sheetRow, label, issue: 'marked Present but visited no day' });
    }

    const member = {
      id: `${sheetRow}`, sheetRow, name: name || '(no name)', email: emailRaw, phone: phoneRaw,
      attendance: attendance.value, days, daysAttended, pattern,
      spend: spend.value, spendStatus: spend.value !== null ? 'ok' : spend.invalid ? 'invalid' : 'missing',
      raw: row,
    };
    if (email) byEmail.set(email, member);
    if (phone) {
      if (byPhone.has(phone)) quality.duplicatePhones.push({ sheetRow, label, phone: phoneRaw, firstRow: byPhone.get(phone).sheetRow, firstLabel: byPhone.get(phone).name });
      else byPhone.set(phone, member);
    }
    members.push(member);
  });

  quality.analyzedMembers = members.length;
  quality.issueCount = quality.duplicateRows.length + quality.duplicatePhones.length + quality.invalidEmails.length
    + quality.invalidAttendance.length + quality.invalidDays.length + quality.invalidSpend.length
    + quality.negativeSpend.length + quality.inconsistent.length;
  return { columns, members, quality };
}

export function spendBin(value) {
  if (value === null || value === undefined) return null;
  return SPEND_BINS.find((bin) => (bin.min === 0 ? value >= 0 && value <= bin.max : value > bin.min && value <= bin.max)) || null;
}

// ---------------------------------------------------------------- filters

export function applyFilters(members, { search = '', attendance = 'all', day = 'all', spendRange = 'all' }) {
  const term = search.trim().toLowerCase();
  return members.filter((member) => {
    if (term && ![member.name, member.email, member.phone].some((value) => String(value || '').toLowerCase().includes(term))) return false;
    if (attendance === 'Present' || attendance === 'Absent') { if (member.attendance !== attendance) return false; }
    if (attendance === 'unknown' && member.attendance) return false;
    if (day !== 'all') {
      if (day === 'all3' && member.daysAttended !== 3) return false;
      if (day === 'none' && member.daysAttended !== 0) return false;
      if (/^\d$/.test(day) && member.days[Number(day)] !== true) return false;
    }
    if (spendRange !== 'all') {
      if (spendRange === 'missing') { if (member.spendStatus === 'ok') return false; } else if (spendBin(member.spend)?.key !== spendRange) return false;
    }
    return true;
  });
}

// ---------------------------------------------------------------- metrics

const sum = (values) => values.reduce((total, value) => total + value, 0);
const mean = (values) => (values.length ? sum(values) / values.length : null);
function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
function pearson(xs, ys) {
  if (xs.length < 3) return null;
  const mx = mean(xs); const my = mean(ys);
  let num = 0; let dx = 0; let dy = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); dx += (x - mx) ** 2; dy += (ys[i] - my) ** 2; });
  return dx && dy ? num / Math.sqrt(dx * dy) : null;
}

export function computeMetrics(members, columns) {
  const has = {
    attendance: columns.attendance !== null,
    days: DAYS.some((day) => columns[`day${day}`] !== null),
    spend: columns.spend !== null,
  };
  const total = members.length;
  const present = members.filter((m) => m.attendance === 'Present');
  const absent = members.filter((m) => m.attendance === 'Absent');
  const unknownAttendance = members.filter((m) => !m.attendance);

  const dayVisitors = Object.fromEntries(DAYS.map((day) => [day, members.filter((m) => m.days[day] === true)]));
  const dayNotVisited = Object.fromEntries(DAYS.map((day) => [day, members.filter((m) => m.days[day] === false)]));
  const dayMissing = Object.fromEntries(DAYS.map((day) => [day, members.filter((m) => m.days[day] === null)]));
  const byDaysAttended = [0, 1, 2, 3].map((count) => members.filter((m) => m.daysAttended === count));
  const participation = PARTICIPATION.map((category) => ({ ...category, members: members.filter((m) => m.pattern === category.key) }));

  const withSpend = members.filter((m) => m.spendStatus === 'ok');
  const spendValues = withSpend.map((m) => m.spend);
  const revenue = sum(spendValues);
  const maxSpend = spendValues.length ? Math.max(...spendValues) : null;
  const topSpenders = maxSpend === null ? [] : withSpend.filter((m) => m.spend === maxSpend);
  const sortedBySpend = [...withSpend].sort((a, b) => b.spend - a.spend || a.name.localeCompare(b.name));
  const presentWithSpend = present.filter((m) => m.spendStatus === 'ok');
  const absentWithSpend = absent.filter((m) => m.spendStatus === 'ok');
  const bins = SPEND_BINS.map((bin) => {
    const inBin = withSpend.filter((m) => spendBin(m.spend)?.key === bin.key);
    return { ...bin, members: inBin, revenue: sum(inBin.map((m) => m.spend)) };
  });
  const spendByDays = [0, 1, 2, 3].map((count) => {
    const group = byDaysAttended[count].filter((m) => m.spendStatus === 'ok');
    return { days: count, count: group.length, avg: mean(group.map((m) => m.spend)), total: sum(group.map((m) => m.spend)) };
  });
  const correlation = pearson(withSpend.map((m) => m.daysAttended), withSpend.map((m) => m.spend));

  const dayCounts = DAYS.map((day) => ({ day, count: dayVisitors[day].length }));
  const dayColumnsPresent = DAYS.filter((day) => columns[`day${day}`] !== null);
  const rankedDays = dayCounts.filter(({ day }) => dayColumnsPresent.includes(day)).sort((a, b) => b.count - a.count);

  return {
    has, total, present, absent, unknownAttendance, dayVisitors, dayNotVisited, dayMissing, byDaysAttended,
    participation, withSpend, revenue, avgSpend: mean(spendValues), medianSpend: median(spendValues), maxSpend, topSpenders,
    sortedBySpend, top10: sortedBySpend.slice(0, 10), bottom10: [...sortedBySpend].reverse().slice(0, 10),
    missingSpend: members.filter((m) => m.spendStatus !== 'ok'), zeroSpend: withSpend.filter((m) => m.spend === 0),
    avgPresentSpend: mean(presentWithSpend.map((m) => m.spend)), avgAbsentSpend: mean(absentWithSpend.map((m) => m.spend)),
    presentRevenue: sum(presentWithSpend.map((m) => m.spend)), absentRevenue: sum(absentWithSpend.map((m) => m.spend)),
    presentWithSpend, absentWithSpend, bins, spendByDays, correlation, dayCounts, rankedDays,
    over2000: withSpend.filter((m) => m.spend > 2000),
    mostEngaged: [...members].filter((m) => m.daysAttended === 3).sort((a, b) => (b.spend ?? -1) - (a.spend ?? -1)),
  };
}

// ---------------------------------------------------------------- automated insights

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const names = (list, max = 3) => {
  const shown = list.slice(0, max).map((m) => m.name);
  return list.length > max ? `${shown.join(', ')} and ${list.length - max} more` : shown.join(list.length === 2 ? ' and ' : ', ');
};
function describeCorrelation(r) {
  if (r === null) return null;
  const strength = Math.abs(r) >= 0.7 ? 'strong' : Math.abs(r) >= 0.4 ? 'moderate' : Math.abs(r) >= 0.2 ? 'weak' : 'no clear';
  if (strength === 'no clear') return 'there is no clear relationship between how many days members attended and how much they spent';
  return `there is a ${strength} ${r > 0 ? 'positive' : 'negative'} relationship between days attended and money spent (r = ${r.toFixed(2)}) — members who came on ${r > 0 ? 'more' : 'fewer'} days tended to spend more`;
}

export function buildInsights(m) {
  const insights = [];
  if (!m.total) return ['No member rows match the current filters.'];
  if (m.has.attendance) {
    insights.push(`${plural(m.present.length, 'member')} out of ${m.total} were present (${pct(m.present.length, m.total)} attendance), and ${m.absent.length} ${m.absent.length === 1 ? 'was' : 'were'} absent${m.unknownAttendance.length ? `; ${m.unknownAttendance.length} had no valid attendance value` : ''}.`);
  }
  if (m.has.days && m.rankedDays.length) {
    const [best] = m.rankedDays; const worst = m.rankedDays[m.rankedDays.length - 1];
    const tiedBest = m.rankedDays.filter((d) => d.count === best.count);
    insights.push(tiedBest.length > 1
      ? `Days ${tiedBest.map((d) => d.day).join(' and ')} tied for the highest attendance with ${plural(best.count, 'visitor')} each.`
      : `Day ${best.day} recorded the highest attendance with ${plural(best.count, 'visitor')}${worst.day !== best.day ? `, while Day ${worst.day} was the lowest with ${worst.count}` : ''}.`);
    const first = m.dayCounts[0].count; const last = m.dayCounts[m.dayCounts.length - 1].count;
    if (first && last !== first) insights.push(`Attendance ${last < first ? 'dropped' : 'grew'} by ${pct(Math.abs(first - last), first)} from Day 1 (${first}) to Day 3 (${last}).`);
    insights.push(`${plural(m.byDaysAttended[3].length, 'member')} (${pct(m.byDaysAttended[3].length, m.total)}) attended all three days; ${m.byDaysAttended[1].length} came on only one day and ${plural(m.byDaysAttended[0].length, 'member')} missed the entire event.`);
  }
  if (m.has.spend && m.withSpend.length) {
    insights.push(`Members spent ${formatINR(m.revenue)} in total — an average of ${formatINR(m.avgSpend)} per member (median ${formatINR(m.medianSpend)}).`);
    if (m.has.attendance && m.avgPresentSpend !== null) {
      insights.push(`The average spending per present member was ${formatINR(m.avgPresentSpend)}${m.avgAbsentSpend !== null ? ` versus ${formatINR(m.avgAbsentSpend)} for absent members` : ''}.`);
    }
    insights.push(`${names(m.topSpenders)} ${m.topSpenders.length > 1 ? 'were the highest spenders' : 'was the highest spender'} at ${formatINR(m.maxSpend)}; ${pct(m.over2000.length, m.withSpend.length)} of members spent more than ₹2,000.`);
    const topBin = [...m.bins].sort((a, b) => b.members.length - a.members.length)[0];
    if (topBin?.members.length) insights.push(`The most common spending range was ${topBin.label} (${plural(topBin.members.length, 'member')}).`);
    if (m.zeroSpend.length) insights.push(`${plural(m.zeroSpend.length, 'member')} spent ₹0${m.missingSpend.length ? `, and ${m.missingSpend.length} had no spending recorded` : ''}.`);
    const corr = describeCorrelation(m.correlation);
    if (m.has.days && corr) insights.push(`${corr[0].toUpperCase()}${corr.slice(1)}.`);
  }
  return insights;
}

// ---------------------------------------------------------------- exports

const csvCell = (value) => {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function membersToCsv(members) {
  const header = ['Sheet row', 'Name', 'Email', 'Phone', 'Attendance', 'Day 1', 'Day 2', 'Day 3', 'Days attended', 'Participation', 'Money spent (INR)', 'Spending range', 'Spending data'];
  const yesNo = (value) => (value === true ? 'Yes' : value === false ? 'No' : '');
  const lines = members.map((m) => [
    m.sheetRow, m.name, m.email, m.phone, m.attendance || '', yesNo(m.days[1]), yesNo(m.days[2]), yesNo(m.days[3]),
    m.daysAttended, PARTICIPATION.find((p) => p.key === m.pattern)?.label || '', m.spend ?? '', spendBin(m.spend)?.label || '', m.spendStatus,
  ].map(csvCell).join(','));
  return `﻿${[header.join(','), ...lines].join('\r\n')}`; // BOM so Excel reads ₹ and UTF-8 names
}

export function downloadText(content, filename, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url; link.download = filename;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

const esc = (value) => String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function buildReportHtml({ eventName, sheet, metrics: m, insights, quality, answers, filtersLabel }) {
  const table = (head, rows) => `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const kpis = [
    ['Registered members', m.total], ['Present', m.present.length], ['Absent', m.absent.length], ['Attendance', pct(m.present.length, m.total, 1)],
    ...DAYS.map((d) => [`Day ${d} visitors`, m.dayVisitors[d].length]), ['All 3 days', m.byDaysAttended[3].length], ['Only 1 day', m.byDaysAttended[1].length],
    ['Total money spent', formatINR(m.revenue)], ['Average per member', formatINR(m.avgSpend)], ['Highest spender', m.topSpenders.length ? `${names(m.topSpenders, 2)} (${formatINR(m.maxSpend)})` : '—'],
  ];
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(eventName)} — event analytics report</title>
<style>body{font:14px/1.5 system-ui,sans-serif;color:#102033;max-width:960px;margin:32px auto;padding:0 16px}h1{margin:0}h2{margin-top:32px;border-bottom:1px solid #e2e8f0;padding-bottom:4px}.muted{color:#64748b}.kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px}.kpi{border:1px solid #e2e8f0;border-radius:8px;padding:8px 12px}.kpi b{display:block;font-size:20px}table{border-collapse:collapse;width:100%;margin-top:8px}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #e2e8f0}th{background:#f8fafc;font-size:12px;text-transform:uppercase;color:#64748b}@media print{h2{break-after:avoid}}</style></head><body>
<h1>${esc(eventName)}</h1><p class="muted">Event analytics report · source: Google Sheet “${esc(sheet.title)}” (${esc(sheet.tab)}) · generated ${esc(new Date().toLocaleString())}${filtersLabel ? ` · filters: ${esc(filtersLabel)}` : ''}</p>
<p class="muted">${quality.totalRows} sheet rows read · ${m.total} unique members analyzed${quality.duplicateRows.length ? ` · ${quality.duplicateRows.length} duplicate rows excluded` : ''}${quality.blankRows ? ` · ${quality.blankRows} blank rows skipped` : ''}</p>
<h2>Key figures</h2><div class="kpis">${kpis.map(([k, v]) => `<div class="kpi"><span class="muted">${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>
<h2>Summary</h2><ul>${insights.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
<h2>Questions answered</h2>${table(['Question', 'Answer'], answers.map((a) => [a.q, a.a]))}
<h2>Participation</h2>${table(['Category', 'Members', '% of members'], m.participation.map((p) => [p.label, p.members.length, pct(p.members.length, m.total, 1)]))}
<h2>Spending ranges</h2>${table(['Range', 'Members', 'Money spent', '% of total spend'], m.bins.map((b) => [b.label, b.members.length, formatINR(b.revenue), pct(b.revenue, m.revenue, 1)]))}
<h2>Attendance vs spending</h2>${table(['Group', 'Members with spend data', 'Total spent', 'Average'], [['Present', m.presentWithSpend.length, formatINR(m.presentRevenue), formatINR(m.avgPresentSpend)], ['Absent', m.absentWithSpend.length, formatINR(m.absentRevenue), formatINR(m.avgAbsentSpend)]])}
<h2>Top 10 spenders</h2>${table(['#', 'Name', 'Attendance', 'Days', 'Spent'], m.top10.map((x, i) => [i + 1, x.name, x.attendance || '—', x.daysAttended, formatINR(x.spend)]))}
<h2>Bottom 10 spenders</h2>${table(['#', 'Name', 'Attendance', 'Days', 'Spent'], m.bottom10.map((x, i) => [i + 1, x.name, x.attendance || '—', x.daysAttended, formatINR(x.spend)]))}
<h2>Data quality</h2><ul>${qualityLines(quality).map((l) => `<li>${esc(l)}</li>`).join('') || '<li>No issues found.</li>'}</ul>
</body></html>`;
}

export function qualityLines(q) {
  const lines = [];
  if (q.duplicateRows.length) lines.push(`${plural(q.duplicateRows.length, 'duplicate email row')} excluded (rows ${q.duplicateRows.map((d) => `${d.sheetRow}→${d.firstRow}`).join(', ')}).`);
  if (q.duplicatePhones.length) lines.push(`${plural(q.duplicatePhones.length, 'phone number')} shared by different emails (rows ${q.duplicatePhones.map((d) => `${d.sheetRow}&${d.firstRow}`).join(', ')}).`);
  if (q.invalidEmails.length) lines.push(`${plural(q.invalidEmails.length, 'invalid email')}: ${q.invalidEmails.map((d) => `row ${d.sheetRow} “${d.value}”`).join(', ')}.`);
  if (q.invalidAttendance.length) lines.push(`${plural(q.invalidAttendance.length, 'unrecognised attendance value')}: ${[...new Set(q.invalidAttendance.map((d) => d.value))].map((v) => `“${v}”`).join(', ')} (expected Present/Absent).`);
  if (q.missingAttendance) lines.push(`${plural(q.missingAttendance, 'row')} with blank attendance.`);
  if (q.invalidDays.length) lines.push(`${plural(q.invalidDays.length, 'unrecognised day value')}: ${[...new Set(q.invalidDays.map((d) => d.value))].map((v) => `“${v}”`).join(', ')} (expected Yes/No).`);
  if (q.missingDays) lines.push(`${plural(q.missingDays, 'blank day cell')} (not counted as a visit).`);
  if (q.invalidSpend.length) lines.push(`${plural(q.invalidSpend.length, 'non-numeric spending value')}: ${q.invalidSpend.map((d) => `row ${d.sheetRow} “${d.value}”`).join(', ')} (excluded from money totals).`);
  if (q.missingSpend) lines.push(`${plural(q.missingSpend, 'member')} with no spending recorded (treated as missing, not ₹0).`);
  if (q.negativeSpend.length) lines.push(`${plural(q.negativeSpend.length, 'negative spending value')} (rows ${q.negativeSpend.map((d) => d.sheetRow).join(', ')}).`);
  if (q.inconsistent.length) lines.push(`${plural(q.inconsistent.length, 'inconsistent row')}: ${q.inconsistent.map((d) => `row ${d.sheetRow} ${d.issue}`).join('; ')}.`);
  return lines;
}

export function buildAnswers(m) {
  const answers = [];
  if (m.has.days && m.rankedDays.length) {
    const best = m.rankedDays[0]; const worst = m.rankedDays[m.rankedDays.length - 1];
    const tie = (count) => m.rankedDays.filter((d) => d.count === count).map((d) => `Day ${d.day}`).join(' & ');
    answers.push({ q: 'Which day had the highest attendance?', a: `${tie(best.count)} — ${plural(best.count, 'member')} (${pct(best.count, m.total)})` });
    answers.push({ q: 'Which day had the lowest attendance?', a: `${tie(worst.count)} — ${plural(worst.count, 'member')} (${pct(worst.count, m.total)})` });
    answers.push({ q: 'What percentage attended all three days?', a: `${pct(m.byDaysAttended[3].length, m.total, 1)} (${m.byDaysAttended[3].length} of ${m.total})` });
    answers.push({ q: 'How many members missed the entire event?', a: `${plural(m.byDaysAttended[0].length, 'member')} (${pct(m.byDaysAttended[0].length, m.total, 1)})` });
  }
  if (m.has.spend && m.withSpend.length) {
    answers.push({ q: 'What percentage of members spent more than ₹2,000?', a: `${pct(m.over2000.length, m.withSpend.length, 1)} (${m.over2000.length} of ${m.withSpend.length} with spending data)` });
    if (m.has.days) {
      const corr = describeCorrelation(m.correlation);
      const avgLine = m.spendByDays.filter((g) => g.count).map((g) => `${g.days} day${g.days === 1 ? '' : 's'}: ${formatINR(g.avg)}`).join(' · ');
      answers.push({ q: 'How does attendance frequency relate to money spent?', a: `${corr ? `${corr[0].toUpperCase()}${corr.slice(1)}. ` : ''}Average spend by days attended — ${avgLine}` });
    }
    answers.push({ q: 'Which members spent the most money?', a: m.top10.slice(0, 5).map((x) => `${x.name} (${formatINR(x.spend)})`).join(', ') });
  }
  if (m.has.days) {
    answers.push({ q: 'Which members participated the most?', a: m.mostEngaged.length ? `${plural(m.mostEngaged.length, 'member')} attended all 3 days: ${names(m.mostEngaged, 8)}` : `Nobody attended all 3 days; the most was ${Math.max(...m.byDaysAttended.map((g, i) => (g.length ? i : 0)))} days.` });
  }
  return answers;
}
