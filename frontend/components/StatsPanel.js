'use client';

import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Empty, ErrorState, Loading } from './States';

function formatIntervalLabel(value, interval) {
  const date = new Date(value);
  return interval === 'day'
    ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : date.toLocaleTimeString(undefined, { hour: 'numeric' });
}

export function StatsPanel({ eventId }) {
  const [stats, setStats] = useState(null);
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState(eventId || '');
  const [interval, setStatsInterval] = useState('hour');
  const [error, setError] = useState('');
  const [eventsError, setEventsError] = useState('');
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    let active = true;
    api('/events')
      .then((data) => {
        if (active) {
          setEvents(data.events);
          setEventsError('');
        }
      })
      .catch((caught) => { if (active) setEventsError(caught.message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const loadStats = async () => {
      try {
        const activeEventId = eventId || selectedEventId;
        const query = new URLSearchParams({ interval });
        if (activeEventId) query.set('eventId', activeEventId);
        const data = await api(`/stats?${query}`);
        if (active) {
          setStats(data.stats);
          setError('');
        }
      } catch (caught) {
        if (active) setError(caught.message);
      }
    };

    loadStats();
    const timer = setInterval(loadStats, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [eventId, interval, selectedEventId, refreshVersion]);

  if (error && !stats) {
    return <ErrorState error={error} retry={() => setRefreshVersion((version) => version + 1)} />;
  }
  if (!stats) return <Loading label="Loading live statistics…" />;

  const cards = [
    ['Guests', stats.totalGuests],
    ['Checked in', stats.checkedIn],
    ['Check-in rate', `${stats.checkInRate}%`],
    ['Duplicate scans', stats.duplicateScans],
    ['Invalid scans', stats.invalidScans],
    ['Wrong-event scans', stats.wrongEventScans],
  ];
  const maxScans = Math.max(1, ...stats.scansPerVolunteer.map((row) => row.scans));
  const maxCheckIns = Math.max(1, ...stats.checkInsByInterval.map((point) => point.checkIns));

  return (
    <div className="space-y-6">
      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-3">
          {!eventId && (
            <div className="min-w-52">
              <label className="label" htmlFor="stats-event-filter">Event</label>
              <select
                id="stats-event-filter"
                className="input"
                value={selectedEventId}
                onChange={(event) => setSelectedEventId(event.target.value)}
              >
                <option value="">All events</option>
                {events.map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}
              </select>
            </div>
          )}
          <div className="min-w-36">
            <label className="label" htmlFor="stats-interval">Check-in interval</label>
            <select
              id="stats-interval"
              className="input"
              value={interval}
              onChange={(event) => setStatsInterval(event.target.value)}
            >
              <option value="hour">Hourly</option>
              <option value="day">Daily</option>
            </select>
          </div>
        </div>
        {eventsError && <p className="text-sm text-rose-700">Could not load event filters: {eventsError}</p>}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        {cards.map(([label, value]) => (
          <div key={label} className="card">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-1 text-3xl font-bold text-ink">{value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="font-semibold">Scans per volunteer</h2>
          {stats.scansPerVolunteer.length ? (
            <ul className="mt-4 space-y-4">
              {stats.scansPerVolunteer.map(({ volunteer, scans, validScans }) => (
                <li key={volunteer.id}>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="font-medium">{volunteer.name}</span>
                    <strong>{scans} scans</strong>
                  </div>
                  <div
                    className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"
                    role="progressbar"
                    aria-label={`${volunteer.name} scans`}
                    aria-valuemin={0}
                    aria-valuemax={maxScans}
                    aria-valuenow={scans}
                  >
                    <div className="h-full rounded-full bg-brand" style={{ width: `${(scans / maxScans) * 100}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{validScans} valid scans · {volunteer.email}</p>
                </li>
              ))}
            </ul>
          ) : <Empty>No scan activity yet.</Empty>}
        </section>

        <section className="card">
          <h2 className="font-semibold">Check-ins over time</h2>
          {stats.checkInsByInterval.length ? (
            <div className="mt-5 overflow-x-auto pb-2">
              <div className="flex h-56 min-w-max items-end gap-2" role="img" aria-label={`Check-ins by ${interval}`}>
                {stats.checkInsByInterval.map((point) => {
                  const height = point.checkIns === 0 ? 2 : Math.max(8, (point.checkIns / maxCheckIns) * 100);
                  return (
                    <div
                      key={point.intervalStart}
                      className="flex h-full w-12 flex-col items-center justify-end gap-2"
                      title={`${new Date(point.intervalStart).toLocaleString()}: ${point.checkIns} check-ins`}
                    >
                      <span className="text-xs font-medium text-slate-600">{point.checkIns}</span>
                      <div className="flex h-36 w-full items-end">
                        <div className="w-full rounded-t bg-brand" style={{ height: `${height}%` }} />
                      </div>
                      <time className="whitespace-nowrap text-[10px] text-slate-500">
                        {formatIntervalLabel(point.intervalStart, interval)}
                      </time>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : <Empty>No check-ins yet.</Empty>}
        </section>
      </div>
    </div>
  );
}
