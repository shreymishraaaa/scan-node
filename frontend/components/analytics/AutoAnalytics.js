'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { downloadText } from '../../lib/eventAnalytics';
import { exportDashboardPdf } from '../../lib/pdfExport';
import {
  TYPE_LABELS, buildAutoInsights, cellValue, correlationStrength, foldOther, formatPct, formatValue, groupBy,
  histogram, planCharts, profileSheet, qualityIssues, rowsToCsv, timeline,
} from '../../lib/sheetProfiler';
import { COLORS, Columns, Donut, HBars, LineChart, SERIES, Scatter } from './Charts';

const slug = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const TYPE_BADGE = {
  currency: 'bg-emerald-50 text-emerald-700', number: 'bg-sky-50 text-sky-700', percent: 'bg-sky-50 text-sky-700',
  date: 'bg-violet-50 text-violet-700', boolean: 'bg-amber-50 text-amber-700', category: 'bg-orange-50 text-orange-700',
  email: 'bg-slate-100 text-slate-600', phone: 'bg-slate-100 text-slate-600', id: 'bg-slate-100 text-slate-600',
  text: 'bg-slate-100 text-slate-600', empty: 'bg-rose-50 text-rose-600',
};
const PAGE = 25;

function Card({ title, question, insight, children, className = '' }) {
  return (
    <section data-pdf-block className={`rounded-xl border border-slate-200 bg-white p-4 ${className}`}>
      <h4 className="font-semibold text-ink">{title}</h4>
      {question && <p className="text-xs text-slate-500">{question}</p>}
      <div className="mt-4">{children}</div>
      {insight && <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700"><span className="font-semibold text-brand">Insight · </span>{insight}</p>}
    </section>
  );
}

function Section({ id, title, description, children, pdf = true }) {
  return (
    <section className="space-y-4">
      <div id={id} data-pdf-block={pdf ? '' : undefined} data-pdf-keep-next className="scroll-mt-6 border-b border-slate-200 pb-2 pt-2">
        <h3 className="text-lg font-semibold text-ink">{title}</h3>
        {description && <p className="text-sm text-slate-500">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function Kpi({ label, value, sub }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="truncate text-xs text-slate-500" title={label}>{label}</p>
      <p className="mt-1 truncate text-2xl font-bold tabular-nums text-ink" title={String(value)}>{value}</p>
      {sub && <p className="mt-0.5 truncate text-xs text-slate-500" title={sub}>{sub}</p>}
    </div>
  );
}

function RowsTable({ columns, rows }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200">
      <table className="min-w-full text-left text-sm">
        <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500">
          <tr>{columns.map((c) => <th key={c.index} className="whitespace-nowrap px-3 py-2 font-medium">{c.header}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <tr key={i} className="hover:bg-slate-50">
              {columns.map((c) => {
                const v = row[c.index];
                const typed = ['number', 'currency', 'percent'].includes(c.type) ? cellValue(row, c) : null;
                return (
                  <td key={c.index} className={`whitespace-nowrap px-3 py-2 ${typed !== null ? 'text-right tabular-nums' : ''}`}>
                    {typed !== null ? formatValue(c, typed) : c.type === 'boolean' ? (cellValue(row, c) === null ? '' : cellValue(row, c) ? c.trueLabel : c.falseLabel) : String(v ?? '')}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="p-3 text-sm text-slate-500">No rows.</p>}
    </div>
  );
}

function RowsDrawer({ selection, columns, headers, onClose, eventName }) {
  useEffect(() => {
    if (!selection) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selection, onClose]);
  if (!selection) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/30" onClick={onClose} role="presentation">
      <aside className="flex h-full w-full max-w-4xl flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={selection.title}>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 p-5">
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-500">Rows</p>
            <h3 className="text-lg font-semibold text-ink">{selection.title}</h3>
            <p className="text-sm text-slate-500">{selection.rows.length} row{selection.rows.length === 1 ? '' : 's'}</p>
          </div>
          <div className="flex gap-2">
            <button type="button" className="button-secondary px-3 py-2 text-sm" onClick={() => downloadText(rowsToCsv(headers, selection.rows, headers.length), `${slug(eventName)}-${slug(selection.title)}.csv`, 'text/csv;charset=utf-8')}>Export CSV</button>
            <button type="button" className="button-secondary px-3 py-2 text-sm" onClick={onClose}>Close</button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-5"><RowsTable columns={columns} rows={selection.rows} /></div>
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------- report

function buildAutoReport({ eventName, sheet, profile, plan, rows, insights, issues, filtersLabel }) {
  const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const table = (head, body) => `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const colRows = profile.columns.map((c) => [c.header, TYPE_LABELS[c.type], `${c.filled}/${c.filled + c.blank}`, c.distinct ?? '—',
    c.sum !== undefined ? `total ${formatValue(c, c.sum)} · avg ${formatValue(c, c.mean)} · min ${formatValue(c, c.min)} · max ${formatValue(c, c.max)}` : c.type === 'boolean' ? `${c.trueCount} ${c.trueLabel} / ${c.falseCount} ${c.falseLabel}` : c.type === 'date' ? `${c.minDate?.toLocaleDateString() ?? ''} – ${c.maxDate?.toLocaleDateString() ?? ''}` : '']);
  const groups = plan.groupables.slice(0, 8).map((col) => `<h3>${esc(col.header)}</h3>${table(['Value', 'Rows', '%'], foldOther(groupBy(rows, col, profile.dateMaps), 15).map((g) => [g.label, g.count, formatPct(g.count, rows.length, 1)]))}`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(eventName)} — sheet analysis</title>
<style>body{font:14px/1.5 system-ui,sans-serif;color:#102033;max-width:960px;margin:32px auto;padding:0 16px}h2{margin-top:32px;border-bottom:1px solid #e2e8f0;padding-bottom:4px}h3{margin-top:20px}.muted{color:#64748b}table{border-collapse:collapse;width:100%;margin-top:8px}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #e2e8f0;vertical-align:top}th{background:#f8fafc;font-size:12px;text-transform:uppercase;color:#64748b}</style></head><body>
<h1>${esc(eventName)}</h1><p class="muted">Automatic analysis of Google Sheet “${esc(sheet.title)}” (tab “${esc(sheet.tab)}”) · generated ${esc(new Date().toLocaleString())}${filtersLabel ? ` · filters: ${esc(filtersLabel)}` : ''}</p>
<p class="muted">${profile.totalRows} rows read · ${rows.length} rows analysed · ${profile.columns.length} columns · ${(profile.completeness * 100).toFixed(0)}% of cells filled</p>
<h2>Summary</h2><ul>${insights.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
<h2>Columns</h2>${table(['Column', 'Type', 'Filled', 'Distinct', 'Statistics'], colRows)}
${groups ? `<h2>Breakdowns</h2>${groups}` : ''}
<h2>Data quality</h2><ul>${issues.map((i) => `<li>${esc(i)}</li>`).join('') || '<li>No issues found.</li>'}</ul>
</body></html>`;
}

// ---------------------------------------------------------------- main

export function AutoAnalytics({ data, eventName }) {
  const profile = useMemo(() => profileSheet(data.headers, data.rows), [data]);
  const plan = useMemo(() => planCharts(profile), [profile]);
  const filterColumns = useMemo(() => plan.groupables.filter((c) => c.distinct <= 30).slice(0, 4), [plan]);
  const [search, setSearch] = useState('');
  const [picks, setPicks] = useState({});
  const [selection, setSelection] = useState(null);
  const [showQuality, setShowQuality] = useState(false);
  const [page, setPage] = useState(1);
  const pdfRoot = useRef(null);
  const [pdfStatus, setPdfStatus] = useState('');

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return profile.rows.filter((row) => {
      if (term && !row.some((v) => String(v ?? '').toLowerCase().includes(term))) return false;
      return Object.entries(picks).every(([index, key]) => {
        if (!key) return true;
        const col = profile.columns.find((c) => c.index === Number(index));
        const v = cellValue(row, col);
        const k = v === null ? '__blank' : col.type === 'boolean' ? (v ? 'yes' : 'no') : String(v).toLowerCase();
        return k === key;
      });
    });
  }, [profile, search, picks]);

  useEffect(() => { setPage(1); }, [search, picks]);

  const insights = useMemo(() => buildAutoInsights(profile, plan, rows), [profile, plan, rows]);
  const issues = useMemo(() => qualityIssues(profile), [profile]);
  const visibleColumns = profile.columns.filter((c) => c.type !== 'empty');
  const label = (row) => (profile.labelColumn ? String(row[profile.labelColumn.index] ?? '').trim() || '(unnamed)' : `Row ${profile.rows.indexOf(row) + 2}`);
  const select = (title, selectedRows) => setSelection({ title, rows: selectedRows });
  const filterActive = Boolean(search.trim() || Object.values(picks).some(Boolean));
  const filtersLabel = [search.trim() && `search “${search.trim()}”`, ...Object.entries(picks).filter(([, k]) => k).map(([i, k]) => {
    const col = profile.columns.find((c) => c.index === Number(i));
    const g = groupBy(profile.rows, col, profile.dateMaps).find((x) => x.key === k);
    return `${col.header} = ${g?.label ?? k}`;
  })].filter(Boolean).join(', ');

  if (!profile.rows.length) {
    return <section className="card text-center text-slate-500">This tab has no data rows yet. Add a header row and some data in the sheet; it will appear here on the next refresh.</section>;
  }

  const numericKpis = plan.numeric.slice(0, 4).flatMap((col) => {
    const values = rows.map((r) => cellValue(r, col)).filter((v) => v !== null);
    const total = values.reduce((a, b) => a + b, 0);
    return col.type === 'percent'
      ? [{ label: `Average ${col.header}`, value: formatValue(col, values.length ? total / values.length : null), sub: `${values.length} values` }]
      : [{ label: /^(total|sum)\b/i.test(col.header.trim()) ? col.header : `Total ${col.header}`, value: formatValue(col, total), sub: `${values.length} values` }, { label: `Average ${col.header.replace(/^(total|sum)\s+/i, '')}`, value: formatValue(col, values.length ? total / values.length : null), sub: `max ${formatValue(col, values.length ? Math.max(...values) : null)}` }];
  });
  const boolKpis = plan.booleans.slice(0, 4).map((col) => {
    const yes = rows.filter((r) => cellValue(r, col) === true).length;
    const known = rows.filter((r) => cellValue(r, col) !== null).length;
    return { label: `${col.header}: ${col.trueLabel}`, value: formatPct(yes, known), sub: `${yes} of ${known}` };
  });
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE));

  async function downloadPdf() {
    if (!pdfRoot.current || pdfStatus) return;
    setPdfStatus('Preparing PDF…');
    try {
      await exportDashboardPdf(pdfRoot.current, {
        filename: `${slug(eventName)}-${slug(data.sheet.tab)}-analysis.pdf`,
        title: `${eventName} — sheet analysis`,
        subtitle: `Google Sheet “${data.sheet.title}” (tab “${data.sheet.tab}”) · ${rows.length} of ${profile.rows.length} rows · ${profile.columns.length} columns (${profile.columns.map((c) => `${c.header}: ${TYPE_LABELS[c.type]}`).join(', ')}) · ${(profile.completeness * 100).toFixed(0)}% filled · ${issues.length ? `${issues.length} data issue${issues.length === 1 ? '' : 's'}` : 'no data issues'}${filterActive ? ` · filters: ${filtersLabel}` : ''}`,
        onProgress: (done, total) => setPdfStatus(`Preparing PDF… ${Math.round((done / total) * 100)}%`),
      });
    } catch (caught) {
      window.alert(`Could not create the PDF: ${caught.message}`);
    } finally {
      setPdfStatus('');
    }
  }

  return (
    <div className="space-y-6" ref={pdfRoot}>
      {/* ---------------- overview */}
      <section className="card space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-ink">How this sheet was read</h3>
            <p className="text-sm text-slate-500">Column types are detected from the values, so any sheet layout works.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="button-secondary px-3 py-2 text-sm" onClick={() => downloadText(rowsToCsv(data.headers, rows, Math.max(data.headers.length, ...rows.map((r) => r.length))), `${slug(eventName)}-${slug(data.sheet.tab)}${filterActive ? '-filtered' : ''}.csv`, 'text/csv;charset=utf-8')}>Export {filterActive ? 'filtered ' : ''}CSV / Excel</button>
            <button type="button" className="button-secondary px-3 py-2 text-sm" onClick={() => downloadText(buildAutoReport({ eventName, sheet: data.sheet, profile, plan, rows, insights, issues, filtersLabel }), `${slug(eventName)}-${slug(data.sheet.tab)}-report.html`, 'text/html;charset=utf-8')}>Report (HTML)</button>
            <button type="button" className="button px-3 py-2 text-sm" onClick={downloadPdf} disabled={Boolean(pdfStatus) || !rows.length}>{pdfStatus || 'Download PDF'}</button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {profile.columns.map((c) => (
            <span key={c.index} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1 text-xs" title={`${c.filled} filled, ${c.blank} blank${c.distinct ? `, ${c.distinct} distinct` : ''}`}>
              <span className="font-medium text-ink">{c.header}</span>
              <span className={`rounded px-1.5 py-0.5 font-medium ${TYPE_BADGE[c.type]}`}>{TYPE_LABELS[c.type]}</span>
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-slate-50 px-4 py-3 text-sm">
          <span><strong className="tabular-nums">{profile.totalRows}</strong> rows read</span>
          <span><strong className="tabular-nums">{profile.columns.length}</strong> columns</span>
          <span><strong className="tabular-nums">{(profile.completeness * 100).toFixed(0)}%</strong> of cells filled</span>
          <button type="button" onClick={() => setShowQuality((v) => !v)} className={`ml-auto font-semibold hover:underline ${issues.length ? 'text-amber-700' : 'text-emerald-700'}`}>
            {issues.length ? `${issues.length} data issue${issues.length === 1 ? '' : 's'}` : '✓ No data issues'} {showQuality ? '▲' : '▼'}
          </button>
        </div>
        {showQuality && (
          <ul className="list-disc space-y-1 rounded-xl border border-slate-200 p-4 pl-8 text-sm text-slate-700">
            {issues.length ? issues.map((i) => <li key={i}>{i}</li>) : <li className="text-emerald-700">No duplicates, type mismatches or large gaps found.</li>}
          </ul>
        )}

        {/* filters */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))_auto] lg:items-end">
          <div>
            <label className="label" htmlFor="aa-search">Search rows</label>
            <input id="aa-search" className="input" type="search" placeholder="Any value" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {filterColumns.map((col) => (
            <div key={col.index}>
              <label className="label truncate" htmlFor={`aa-f-${col.index}`} title={col.header}>{col.header}</label>
              <select id={`aa-f-${col.index}`} className="input" value={picks[col.index] || ''} onChange={(e) => setPicks((p) => ({ ...p, [col.index]: e.target.value }))}>
                <option value="">All</option>
                {groupBy(profile.rows, col, profile.dateMaps).map((g) => <option key={g.key} value={g.key}>{g.label} ({g.count})</option>)}
              </select>
            </div>
          ))}
          <button type="button" className="button-secondary h-[42px] px-3 text-sm" disabled={!filterActive} onClick={() => { setSearch(''); setPicks({}); }}>Reset</button>
        </div>
        {filterActive && <p className="text-sm text-slate-600">Showing <strong>{rows.length}</strong> of {profile.rows.length} rows ({filtersLabel}). Everything below reflects this filter.</p>}
      </section>

      {!rows.length ? (
        <section className="card text-center text-slate-500">No rows match these filters.</section>
      ) : (
        <>
          {/* ---------------- KPIs + insights */}
          <section data-pdf-block className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Kpi label="Rows" value={rows.length.toLocaleString('en-IN')} sub={filterActive ? `of ${profile.rows.length}` : `${profile.columns.length} columns`} />
            {[...numericKpis, ...boolKpis].slice(0, 11).map((k) => <Kpi key={k.label} {...k} />)}
          </section>

          <section data-pdf-block className="card">
            <h3 className="font-semibold text-ink">What the data says</h3>
            <p className="text-xs text-slate-500">Generated from the current sheet data{filterActive ? ' and filters' : ''}.</p>
            <ul className="mt-3 space-y-2">
              {insights.map((line) => <li key={line} className="flex gap-2 text-sm text-slate-700"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden="true" />{line}</li>)}
            </ul>
          </section>

          {/* ---------------- categories & yes/no */}
          {plan.groupables.length > 0 && (
            <Section id="aa-groups" title="Breakdowns" description="How rows split across each category and yes/no column. Click any slice or bar to see the rows.">
              {plan.booleans.length >= 2 && (
                <Card title="Yes/No columns compared" question="Which yes/no column has the highest positive share?"
                  insight={(() => {
                    const rates = plan.booleans.map((c) => { const known = rows.filter((r) => cellValue(r, c) !== null).length; return { c, rate: known ? rows.filter((r) => cellValue(r, c) === true).length / known : 0 }; }).sort((a, b) => b.rate - a.rate);
                    return `${rates[0].c.header} is highest at ${(rates[0].rate * 100).toFixed(0)}%; ${rates[rates.length - 1].c.header} is lowest at ${(rates[rates.length - 1].rate * 100).toFixed(0)}%.`;
                  })()}
                >
                  <Columns
                    categories={plan.booleans.map((c) => c.header)}
                    series={[{ key: 'yes', label: 'Positive', color: COLORS.s1, values: plan.booleans.map((c) => rows.filter((r) => cellValue(r, c) === true).length) }]}
                    tipTotal={rows.length}
                    onSelect={(i) => select(`${plan.booleans[i].header}: ${plan.booleans[i].trueLabel}`, rows.filter((r) => cellValue(r, plan.booleans[i]) === true))}
                  />
                </Card>
              )}
              <div className="grid gap-4 lg:grid-cols-2">
                {plan.groupables.slice(0, 10).map((col) => {
                  const groups = foldOther(groupBy(rows, col, profile.dateMaps), col.type === 'boolean' ? 3 : 12);
                  const real = groups.filter((g) => g.key !== '__blank');
                  const top = real[0];
                  const colorFor = (g, i) => (g.key === '__blank' || g.key === '__other' ? COLORS.muted : SERIES[i % SERIES.length]);
                  const items = groups.map((g, i) => ({ key: g.key, label: g.label, value: g.count, color: colorFor(g, i), rows: g.rows }));
                  return (
                    <Card key={col.index} title={col.header} question={`How do rows split by ${col.header}?`}
                      insight={top ? `“${top.label}” is the largest group with ${top.count} row${top.count === 1 ? '' : 's'} (${formatPct(top.count, rows.length)}) across ${real.length} value${real.length === 1 ? '' : 's'}.` : null}
                    >
                      {groups.length <= 6
                        ? <Donut data={items} centerValue={real.length} centerLabel={real.length === 1 ? 'value' : 'values'} unit="rows" ariaLabel={`Rows by ${col.header}`} onSelect={(d) => select(`${col.header}: ${d.label}`, d.rows)} />
                        : <HBars data={items} total={rows.length} onSelect={(d) => select(`${col.header}: ${d.label}`, d.rows)} format={(v) => `${v} rows`} />}
                    </Card>
                  );
                })}
              </div>
            </Section>
          )}

          {/* ---------------- numbers */}
          {plan.numeric.length > 0 && (
            <Section id="aa-numbers" title="Numbers" description="Distribution and extremes of each numeric column. Blank or non-numeric cells are excluded, not treated as zero.">
              <div className="grid gap-4 lg:grid-cols-2">
                {plan.numeric.slice(0, 6).map((col) => {
                  const values = rows.map((r) => cellValue(r, col)).filter((v) => v !== null);
                  if (!values.length) return null;
                  const bins = histogram(rows, col);
                  const sorted = rows.filter((r) => cellValue(r, col) !== null).sort((a, b) => cellValue(b, col) - cellValue(a, col));
                  const total = values.reduce((a, b) => a + b, 0);
                  const fmt = (v) => formatValue(col, v);
                  const biggest = [...bins].sort((a, b) => b.rows.length - a.rows.length)[0];
                  return (
                    <Card key={col.index} title={col.header} question={`How are ${col.header} values distributed?`}
                      insight={`Most values (${biggest.rows.length}) fall between ${fmt(biggest.from)} and ${fmt(biggest.to)}. ${sorted.length ? `Highest: ${label(sorted[0])} (${fmt(cellValue(sorted[0], col))}).` : ''}`}
                    >
                      <div className="mb-4 grid grid-cols-3 gap-2 text-center text-xs sm:grid-cols-5">
                        {[['Min', Math.min(...values)], ['Median', [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]], ['Average', total / values.length], ['Max', Math.max(...values)], ...(col.type === 'percent' ? [] : [['Total', total]])].map(([k, v]) => (
                          <div key={k} className="rounded-lg bg-slate-50 px-2 py-1.5"><p className="text-slate-500">{k}</p><p className="truncate font-semibold tabular-nums text-ink" title={fmt(v)}>{fmt(v)}</p></div>
                        ))}
                      </div>
                      <Columns
                        height={170}
                        categories={bins.map((b) => (bins.length === 1 ? fmt(b.from) : `${fmt(b.from)}–${fmt(b.to)}`))}
                        series={[{ key: 'n', label: 'Rows', color: COLORS.s3, values: bins.map((b) => b.rows.length) }]}
                        tipTotal={values.length}
                        onSelect={(i) => select(`${col.header} ${fmt(bins[i].from)}–${fmt(bins[i].to)}`, bins[i].rows)}
                      />
                      {profile.labelColumn && sorted.length > 1 && (
                        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                          {[['Top 5', sorted.slice(0, 5)], ['Bottom 5', [...sorted].reverse().slice(0, 5)]].map(([title, list]) => (
                            <div key={title}>
                              <p className="mb-1 text-xs font-medium text-slate-500">{title}</p>
                              <ol className="space-y-0.5">
                                {list.map((r, i) => (
                                  // eslint-disable-next-line react/no-array-index-key
                                  <li key={i} className="flex justify-between gap-2"><span className="truncate">{label(r)}</span><span className="tabular-nums text-slate-600">{fmt(cellValue(r, col))}</span></li>
                                ))}
                              </ol>
                            </div>
                          ))}
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            </Section>
          )}

          {/* ---------------- comparisons */}
          {(plan.cross.length > 0 || plan.pairs.length > 0) && (
            <Section id="aa-compare" title="Comparisons" description="How numeric columns differ between groups, and how they move together.">
              <div className="grid gap-4 lg:grid-cols-2">
                {plan.cross.map(({ measure, group }) => {
                  const groups = foldOther(groupBy(rows, group, profile.dateMaps), 10).map((g) => {
                    const vals = g.rows.map((r) => cellValue(r, measure)).filter((v) => v !== null);
                    return { ...g, avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0, total: vals.reduce((a, b) => a + b, 0), n: vals.length };
                  }).filter((g) => g.n);
                  if (groups.length < 2) return null;
                  const ranked = [...groups].sort((a, b) => b.avg - a.avg);
                  const fmt = (v) => formatValue(measure, v);
                  return (
                    <Card key={`${measure.index}-${group.index}`} title={`${measure.header} by ${group.header}`} question={`Does ${measure.header} differ by ${group.header}?`}
                      insight={`Average ${measure.header} is highest for “${ranked[0].label}” (${fmt(ranked[0].avg)}) and lowest for “${ranked[ranked.length - 1].label}” (${fmt(ranked[ranked.length - 1].avg)}).${measure.type !== 'percent' ? ` “${[...groups].sort((a, b) => b.total - a.total)[0].label}” contributes the largest total.` : ''}`}
                    >
                      {groups.length <= 5 ? (
                        <Columns
                          height={180} format={fmt}
                          categories={groups.map((g) => g.label)}
                          series={[{ key: 'avg', label: `Average ${measure.header}`, color: COLORS.s7, values: groups.map((g) => g.avg) }]}
                          onSelect={(i) => select(`${group.header}: ${groups[i].label}`, groups[i].rows)}
                        />
                      ) : (
                        <HBars data={ranked.map((g, i) => ({ key: g.key, label: g.label, value: g.avg, color: g.key === '__blank' ? COLORS.muted : SERIES[i % SERIES.length], sub: `${g.n} rows · total ${fmt(g.total)}`, rows: g.rows }))} format={fmt} total={0} onSelect={(d) => select(`${group.header}: ${d.label}`, d.rows)} />
                      )}
                      <p className="mt-2 text-xs text-slate-500">Bars show the average per row in each group.</p>
                    </Card>
                  );
                })}
                {plan.pairs.slice(0, 2).map((pair) => {
                  const points = rows.map((r) => ({ x: cellValue(r, pair.a), y: cellValue(r, pair.b), label: label(r), row: r })).filter((p) => p.x !== null && p.y !== null);
                  const s = correlationStrength(pair.r);
                  return (
                    <Card key={`${pair.a.index}-${pair.b.index}`} title={`${pair.b.header} vs ${pair.a.header}`} question="Do these two numbers move together?"
                      insight={s ? `${s[0].toUpperCase()}${s.slice(1)} ${pair.r > 0 ? 'positive' : 'negative'} relationship (r = ${pair.r.toFixed(2)}, ${pair.n} rows).` : `No clear relationship (r = ${pair.r.toFixed(2)}).`}
                    >
                      <Scatter points={points} xLabel={pair.a.header} yLabel={pair.b.header} formatX={(v) => formatValue(pair.a, v)} formatY={(v) => formatValue(pair.b, v)} onSelect={(p) => select(p.label, [p.row])} />
                    </Card>
                  );
                })}
              </div>
            </Section>
          )}

          {/* ---------------- time */}
          {plan.dates.length > 0 && (
            <Section id="aa-time" title="Over time" description="Rows per period for each date column (empty periods are shown as zero).">
              <div className="grid gap-4">
                {plan.dates.slice(0, 3).map((col) => {
                  const { unit, points } = timeline(rows, col, profile.dateMaps);
                  if (points.length < 2) return <Card key={col.index} title={col.header} question="Rows over time">{points.length ? `All ${points[0].rows.length} dated rows fall in ${points[0].label}.` : 'No valid dates.'}</Card>;
                  const peak = [...points].sort((a, b) => b.rows.length - a.rows.length)[0];
                  const measure = plan.numeric[0];
                  return (
                    <Card key={col.index} title={`${col.header} — rows per ${unit}`} question={`When did activity happen by ${col.header}?`}
                      insight={`Busiest ${unit}: ${peak.label} with ${peak.rows.length} row${peak.rows.length === 1 ? '' : 's'}.`}
                    >
                      <LineChart points={points.map((p) => ({ label: p.label, value: p.rows.length }))} onSelect={(i) => select(`${col.header}: ${points[i].label}`, points[i].rows)} />
                      {measure && (
                        <div className="mt-4">
                          <p className="mb-1 text-xs font-medium text-slate-500">Total {measure.header} per {unit}</p>
                          <LineChart color={COLORS.s2} format={(v) => formatValue(measure, v)} points={points.map((p) => ({ label: p.label, value: p.rows.reduce((s, r) => s + (cellValue(r, measure) ?? 0), 0) }))} onSelect={(i) => select(`${col.header}: ${points[i].label}`, points[i].rows)} />
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            </Section>
          )}

          {/* ---------------- data table */}
          <Section id="aa-data" pdf={false} title="Data" description={`${rows.length} row${rows.length === 1 ? '' : 's'}${filterActive ? ' (filtered)' : ''}.`}>
            <RowsTable columns={visibleColumns} rows={rows.slice((page - 1) * PAGE, page * PAGE)} />
            {pageCount > 1 && (
              <div className="flex items-center justify-between text-sm text-slate-600">
                <button type="button" className="button-secondary px-3 py-1.5" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
                <span>Page {page} of {pageCount}</span>
                <button type="button" className="button-secondary px-3 py-1.5" disabled={page >= pageCount} onClick={() => setPage((p) => p + 1)}>Next</button>
              </div>
            )}
          </Section>
        </>
      )}

      <RowsDrawer selection={selection} columns={visibleColumns} headers={data.headers} onClose={() => setSelection(null)} eventName={eventName} />
    </div>
  );
}

