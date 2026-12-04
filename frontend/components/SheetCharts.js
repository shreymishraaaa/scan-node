'use client';

import { useMemo, useState } from 'react';

// Validated categorical palette (fixed order, never cycled). Slot 8+ folds into "Other".
const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2'];
const OTHER_COLOR = '#9ca3af';
const MAX_SLICES = SERIES.length;
const EMPTY_LABEL = '(blank)';

function isBlank(value) {
  return value === null || value === undefined || String(value).trim() === '';
}

// A column is chartable when it groups rows: 2..20 distinct values, fewer than the row
// count (so names/emails/phones are skipped), and not email-like.
export function findGroupingColumns(rows, columns) {
  return columns.filter((column) => {
    const values = rows.map((row) => row[column]).filter((value) => !isBlank(value));
    if (values.length < 2) return false;
    if (values.some((value) => /@/.test(String(value)))) return false;
    const distinct = new Set(values.map((value) => String(value).trim()));
    return distinct.size >= 2 && distinct.size <= 20 && distinct.size < values.length;
  });
}

function groupCounts(rows, column) {
  // Group case-insensitively ("Active" == "active"), labelled with the most common spelling.
  const buckets = new Map();
  for (const row of rows) {
    const label = isBlank(row[column]) ? EMPTY_LABEL : String(row[column]).trim();
    const id = label.toLowerCase();
    const bucket = buckets.get(id) || { total: 0, spellings: new Map() };
    bucket.total += 1;
    bucket.spellings.set(label, (bucket.spellings.get(label) || 0) + 1);
    buckets.set(id, bucket);
  }
  const counts = new Map([...buckets.values()].map(({ total, spellings }) => [
    [...spellings.entries()].sort((a, b) => b[1] - a[1])[0][0],
    total,
  ]));
  // Color follows the category (alphabetical slot), never its rank.
  const colorOrder = [...counts.keys()].sort((a, b) => a.localeCompare(b));
  let groups = [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  if (groups.length > MAX_SLICES) {
    const kept = groups.slice(0, MAX_SLICES - 1);
    const other = groups.slice(MAX_SLICES - 1).reduce((sum, group) => sum + group.count, 0);
    groups = [...kept, { label: 'Other', count: other, isOther: true }];
  }
  const total = rows.length || 1;
  return groups.map((group) => ({
    ...group,
    share: group.count / total,
    color: group.isOther ? OTHER_COLOR : SERIES[colorOrder.indexOf(group.label) % SERIES.length],
  }));
}

const pct = (share) => `${Math.round(share * 100)}%`;

function Tooltip({ tip }) {
  if (!tip) return null;
  return (
    <div
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-ink px-3 py-2 text-xs text-white shadow-lg"
      style={{ left: tip.x, top: tip.y - 8 }}
      role="status"
    >
      <div className="flex items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: tip.group.color }} aria-hidden="true" />
        <span className="font-medium">{tip.group.label}</span>
      </div>
      <div className="mt-0.5 text-slate-300">{tip.group.count} rows · {pct(tip.group.share)}</div>
    </div>
  );
}

function useTooltip() {
  const [tip, setTip] = useState(null);
  const show = (group) => (event) => {
    const box = event.currentTarget.closest('[data-tip-root]').getBoundingClientRect();
    setTip({ group, x: event.clientX - box.left, y: event.clientY - box.top });
  };
  return { tip, show, hide: () => setTip(null) };
}

function arcPath(cx, cy, outer, inner, start, end) {
  const point = (radius, angle) => [cx + radius * Math.sin(angle), cy - radius * Math.cos(angle)];
  const large = end - start > Math.PI ? 1 : 0;
  const [x1, y1] = point(outer, start);
  const [x2, y2] = point(outer, end);
  const [x3, y3] = point(inner, end);
  const [x4, y4] = point(inner, start);
  return `M${x1} ${y1}A${outer} ${outer} 0 ${large} 1 ${x2} ${y2}L${x3} ${y3}A${inner} ${inner} 0 ${large} 0 ${x4} ${y4}Z`;
}

function DonutChart({ groups, total, column }) {
  const { tip, show, hide } = useTooltip();
  const size = 200;
  const center = size / 2;
  let angle = 0;
  const slices = groups.map((group) => {
    const start = angle;
    angle += group.share * Math.PI * 2;
    return { group, start, end: angle };
  });

  return (
    <div className="relative flex flex-col items-center gap-5 sm:flex-row sm:items-center" data-tip-root>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Share of rows by ${column}`} className="shrink-0">
        {slices.map(({ group, start, end }) => (
          groups.length === 1 ? (
            <circle key={group.label} cx={center} cy={center} r={74} fill="none" stroke={group.color} strokeWidth={36} />
          ) : (
            <path
              key={group.label}
              d={arcPath(center, center, 92, 56, start, end)}
              fill={group.color}
              stroke="#ffffff"
              strokeWidth={2}
              className="cursor-pointer transition-opacity hover:opacity-80"
              onMouseMove={show(group)}
              onMouseLeave={hide}
            >
              <title>{`${group.label}: ${group.count} (${pct(group.share)})`}</title>
            </path>
          )
        ))}
        <text x={center} y={center - 2} textAnchor="middle" className="fill-ink text-3xl font-bold">{total}</text>
        <text x={center} y={center + 18} textAnchor="middle" className="fill-slate-500 text-xs">total rows</text>
      </svg>
      <ul className="w-full space-y-2 text-sm">
        {groups.map((group) => (
          <li key={group.label} className="flex items-center gap-2">
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: group.color }} aria-hidden="true" />
            <span className="truncate text-ink">{group.label}</span>
            <span className="ml-auto tabular-nums text-slate-500">{group.count} · {pct(group.share)}</span>
          </li>
        ))}
      </ul>
      <Tooltip tip={tip} />
    </div>
  );
}

function BarChart({ groups, column }) {
  const { tip, show, hide } = useTooltip();
  const max = Math.max(1, ...groups.map((group) => group.count));
  return (
    <div className="relative" data-tip-root>
      <ul className="space-y-3" role="img" aria-label={`Rows per ${column}`}>
        {groups.map((group) => (
          <li key={group.label} className="cursor-pointer py-0.5" onMouseMove={show(group)} onMouseLeave={hide}>
            <div className="flex justify-between gap-3 text-sm">
              <span className="truncate font-medium text-ink">{group.label}</span>
              <span className="tabular-nums text-slate-600">{group.count}</span>
            </div>
            <div className="mt-1.5 h-3">
              <div
                className="h-full rounded-r transition-[width] duration-500"
                style={{ width: `${Math.max(1, (group.count / max) * 100)}%`, background: group.color }}
              />
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex justify-between border-t border-slate-200 pt-1 text-[11px] tabular-nums text-slate-400">
        <span>0</span><span>{max}</span>
      </div>
      <Tooltip tip={tip} />
    </div>
  );
}

export function SheetCharts({ rows, columns }) {
  const groupingColumns = useMemo(() => findGroupingColumns(rows, columns), [rows, columns]);
  const [selected, setSelected] = useState('');
  const column = groupingColumns.includes(selected) ? selected : groupingColumns[0];
  const groups = useMemo(() => (column ? groupCounts(rows, column) : []), [rows, column]);

  if (!rows.length) return null;
  if (!column) {
    return (
      <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-500">
        Add a column with repeating values (for example <code>status</code>, <code>event</code> or <code>city</code>) to see charts.
      </p>
    );
  }

  return (
    <div className="mt-4 space-y-4">
      {groupingColumns.length > 1 && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Chart column">
          <span className="text-xs text-slate-500">Group by</span>
          {groupingColumns.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setSelected(name)}
              aria-pressed={name === column}
              className={`rounded-full border px-3 py-1 text-xs font-medium ${name === column ? 'border-brand bg-brand text-white' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
            >
              {name}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 p-3">
          <p className="text-xs text-slate-500">Total rows</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-ink">{rows.length}</p>
        </div>
        {groups.slice(0, 3).map((group) => (
          <div key={group.label} className="rounded-xl border border-slate-200 p-3">
            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: group.color }} aria-hidden="true" />
              {column}: {group.label}
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-ink">
              {group.count} <span className="text-sm font-normal text-slate-500">{pct(group.share)}</span>
            </p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 p-4">
          <h3 className="text-sm font-semibold text-ink">Share by {column}</h3>
          <div className="mt-4"><DonutChart groups={groups} total={rows.length} column={column} /></div>
        </section>
        <section className="rounded-xl border border-slate-200 p-4">
          <h3 className="text-sm font-semibold text-ink">Rows per {column}</h3>
          <div className="mt-4"><BarChart groups={groups} column={column} /></div>
        </section>
      </div>
    </div>
  );
}
