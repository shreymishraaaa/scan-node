'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Protected } from '../../components/Auth';
import { CreateEventForm } from '../../components/CreateEventForm';
import { Shell } from '../../components/Shell';
import { Empty, ErrorState, Loading } from '../../components/States';
import { StatsPanel } from '../../components/StatsPanel';
import { api } from '../../lib/api';

function EventsContent() {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try { setError(''); const data = await api('/events'); setEvents(data.events); } catch (caught) { setError(caught.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (error && !events) return <ErrorState error={error} retry={load} />;
  if (!events) return <Loading label="Loading events…" />;
  return (
    <div className="space-y-6">
      <StatsPanel />
      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <div className="self-start"><CreateEventForm onCreated={load} /></div>
        <section className="space-y-3">
          {events.length ? events.map((event) => (
            <Link key={event.id} href={`/events/${event.id}`} className="card block transition hover:border-brand">
              <h2 className="font-semibold">{event.name}</h2>
              <p className="mt-1 text-sm text-slate-600">{event.venue}</p>
              <p className="mt-2 text-sm text-slate-500">{new Date(event.startsAt).toLocaleString()} – {new Date(event.endsAt).toLocaleString()}</p>
              <p className="mt-2 text-sm">{event.googleSheet?.spreadsheetId ? <span className="text-emerald-700">Google Sheet linked · open guests and sync</span> : <span className="text-slate-500">No Google Sheet linked · open to configure</span>}</p>
            </Link>
          )) : <Empty>Create the first event to begin importing guests.</Empty>}
        </section>
      </div>
    </div>
  );
}

export default function EventsPage() { return <Protected roles={['super_admin', 'admin']}><Shell title="Events"><EventsContent /></Shell></Protected>; }
