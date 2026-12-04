'use client';

import { useCallback, useEffect, useState } from 'react';
import { Protected } from '../../components/Auth';
import { Shell } from '../../components/Shell';
import { Empty, ErrorState, Loading } from '../../components/States';
import { api, jsonBody } from '../../lib/api';

function VolunteersContent() {
  const [volunteers, setVolunteers] = useState(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [form, setForm] = useState({ name: '', email: '', password: '' });
  const load = useCallback(async () => { try { setError(''); const data = await api('/volunteers'); setVolunteers(data.volunteers); } catch (caught) { setError(caught.message); } }, []);
  useEffect(() => { load(); }, [load]);
  async function create(event) { event.preventDefault(); setBusy(true); try { await api('/volunteers', { method: 'POST', body: jsonBody(form) }); setForm({ name: '', email: '', password: '' }); load(); } catch (caught) { setError(caught.message); } finally { setBusy(false); } }
  async function deactivate(id) { if (!confirm('Deactivate this volunteer?')) return; try { await api(`/volunteers/${id}`, { method: 'DELETE' }); load(); } catch (caught) { setError(caught.message); } }
  if (error && !volunteers) return <ErrorState error={error} retry={load} />; if (!volunteers) return <Loading label="Loading volunteers…" />;
  return <div className="grid gap-6 lg:grid-cols-[360px_1fr]"><form onSubmit={create} className="card space-y-4"><h2 className="font-semibold">Add volunteer</h2>{error && <p className="text-sm text-rose-700">{error}</p>}<div><label className="label">Name</label><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div><div><label className="label">Email</label><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div><div><label className="label">Temporary password</label><input className="input" type="password" minLength="12" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div><button className="button w-full" disabled={busy}>{busy ? 'Creating…' : 'Create volunteer'}</button></form><section className="card"><h2 className="font-semibold">Volunteers</h2>{volunteers.length ? <ul className="mt-3 divide-y">{volunteers.map((volunteer) => <li key={volunteer.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><span><strong>{volunteer.name}</strong><span className="block text-sm text-slate-500">{volunteer.email}</span></span>{volunteer.isActive ? <button className="button-danger text-sm" onClick={() => deactivate(volunteer.id)}>Deactivate</button> : <span className="rounded-full bg-slate-100 px-3 py-1 text-sm">Inactive</span>}</li>)}</ul> : <Empty>Add a volunteer to assign them to events.</Empty>}</section></div>;
}
export default function VolunteersPage() { return <Protected roles={['super_admin', 'admin']}><Shell title="Volunteers"><VolunteersContent /></Shell></Protected>; }
