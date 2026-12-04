'use client';

import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Protected } from '../../components/Auth';
import { Shell } from '../../components/Shell';
import { Empty, ErrorState, Loading } from '../../components/States';
import { api } from '../../lib/api';

function PassContent() {
  const [passes, setPasses] = useState(null); const [offline, setOffline] = useState(false); const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      setError(''); const data = await api('/attendee-auth/me/pass'); setPasses(data.passes); setOffline(false); localStorage.setItem('scannode-last-passes', JSON.stringify(data.passes));
    } catch (caught) {
      try { const cached = JSON.parse(localStorage.getItem('scannode-last-passes')); if (Array.isArray(cached)) { setPasses(cached); setOffline(true); return; } } catch {}
      setError(caught.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  if (error) return <ErrorState error={error} retry={load} />; if (!passes) return <Loading label="Loading your digital pass…" />; if (!passes.length) return <Empty>No passes are linked to this account yet.</Empty>;
  return <div className="mx-auto max-w-lg space-y-4">{offline && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Showing your last saved pass. Connect to the internet to refresh its check-in status.</p>}{passes.map((pass) => <section key={pass.id} className="overflow-hidden rounded-3xl bg-white shadow-lg shadow-slate-200"><header className="bg-brand px-6 py-5 text-white"><p className="text-sm font-medium uppercase tracking-widest opacity-80">Event pass</p><h2 className="mt-1 text-2xl font-bold">{pass.event.name}</h2><p className="mt-1 opacity-90">{pass.event.venue}</p></header><div className="p-6"><div className="flex flex-col items-center rounded-2xl bg-white p-3"><p className="text-sm font-semibold text-slate-600">Scan this QR code at the entrance</p><QRCodeSVG value={pass.qrToken} size={230} level="M" includeMargin title={`QR pass for ${pass.event.name}`} /><div className="mt-3 text-center"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Virtual ID</p><p className="mt-1 font-mono text-lg font-bold tracking-wider text-ink">{pass.virtualId}</p></div></div><div className="mt-6 space-y-2"><p><span className="text-sm text-slate-500">Guest</span><strong className="block text-lg">{pass.name}</strong></p><p><span className="text-sm text-slate-500">When</span><strong className="block">{new Date(pass.event.startsAt).toLocaleString()}</strong></p></div><p className={`mt-5 rounded-xl px-4 py-3 text-sm font-semibold ${pass.checkedIn ? 'bg-emerald-50 text-emerald-800' : 'bg-mist text-brand'}`}>{pass.checkedIn ? `Checked in${pass.checkedInAt ? ` at ${new Date(pass.checkedInAt).toLocaleTimeString()}` : ''}` : 'Ready to scan at the entrance'}</p></div></section>)}</div>;
}
export default function AttendeePage() { return <Protected roles={['attendee']}><Shell title="My digital pass"><PassContent /></Shell></Protected>; }
