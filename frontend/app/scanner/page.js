'use client';

import { Scanner } from '@yudiel/react-qr-scanner';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Protected } from '../../components/Auth';
import { Shell } from '../../components/Shell';
import { Empty, ErrorState, Loading } from '../../components/States';
import { api, jsonBody } from '../../lib/api';

function ScannerContent() {
  const [events, setEvents] = useState(null); const [eventId, setEventId] = useState(''); const [result, setResult] = useState(null); const [error, setError] = useState(''); const [manualToken, setManualToken] = useState(''); const lastScan = useRef({ token: '', at: 0 });
  const load = useCallback(async () => { try { setError(''); const data = await api('/scan/assigned-events'); setEvents(data.events); if (!eventId && data.events[0]) setEventId(data.events[0].id); } catch (caught) { setError(caught.message); } }, [eventId]);
  useEffect(() => { load(); }, [load]);
  async function submit(token) {
    if (!eventId || !token) return; const now = Date.now(); if (lastScan.current.token === token && now - lastScan.current.at < 2200) return; lastScan.current = { token, at: now }; setError('');
    try { const data = await api('/scan', { method: 'POST', body: jsonBody({ qrToken: token, eventId }) }); setResult(data); } catch (caught) { setError(caught.message); setResult({ result: 'invalid', attendee: null }); }
  }
  function onScan(codes) { const first = Array.isArray(codes) ? codes[0] : codes; const token = first?.rawValue || first?.raw || ''; if (token) submit(token); }
  function manualSubmit(event) { event.preventDefault(); submit(manualToken.trim()); setManualToken(''); }
  if (error && !events) return <ErrorState error={error} retry={load} />; if (!events) return <Loading label="Loading your assigned events…" />; if (!events.length) return <Empty>You are not assigned to any events yet. Ask an admin to assign you.</Empty>;
  const success = result?.result === 'valid';
  return <div className="mx-auto max-w-xl space-y-4"><section className="card"><label className="label">Scanning event</label><select className="input" value={eventId} onChange={(e) => { setEventId(e.target.value); setResult(null); }} >{events.map((event) => <option key={event.id} value={event.id}>{event.name} — {event.venue}</option>)}</select></section>{result && <section className={`rounded-2xl p-6 text-center ${success ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}`}><p className="text-sm font-semibold uppercase tracking-widest">{success ? 'Valid pass' : result.result.replace('_', ' ')}</p><p className="mt-2 text-3xl font-bold">{result.attendee?.name || 'Pass not recognised'}</p><p className="mt-2 text-sm opacity-90">{success ? result.sheetSync?.status === 'synced' ? 'Checked in and saved to Google Sheets.' : 'Checked in successfully.' : result.result === 'duplicate' ? 'This pass was already checked in.' : result.result === 'wrong_event' ? 'This pass belongs to a different event.' : 'Try scanning again or enter the token manually.'}</p>{result.sheetSync?.status === 'failed' && <p className="mt-2 text-sm font-medium">{result.sheetSync.message}</p>}</section>}{error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}<section className="overflow-hidden rounded-2xl bg-black"><Scanner onScan={onScan} onError={(caught) => setError(caught?.message || 'Camera access failed')} constraints={{ facingMode: 'environment' }} styles={{ container: { width: '100%' } }} /></section><form onSubmit={manualSubmit} className="card"><label className="label">Manual QR token fallback</label><div className="flex gap-2"><input className="input font-mono text-sm" placeholder="Paste the 32-character token" value={manualToken} onChange={(e) => setManualToken(e.target.value)} /><button className="button" disabled={!manualToken}>Check</button></div></form></div>;
}
export default function ScannerPage() { return <Protected roles={['volunteer']}><Shell title="Scan passes"><ScannerContent /></Shell></Protected>; }
