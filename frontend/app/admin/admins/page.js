'use client';

import { useCallback, useEffect, useState } from 'react';
import { Protected } from '../../../components/Auth';
import { Shell } from '../../../components/Shell';
import { Empty, ErrorState, Loading } from '../../../components/States';
import { api, jsonBody } from '../../../lib/api';

function AdminsContent() {
  const [admins, setAdmins] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setError(''); const data = await api('/admins'); setAdmins(data.admins); } catch (caught) { setError(caught.message); } }, []);
  useEffect(() => { load(); }, [load]);
  async function create(event) { event.preventDefault(); setBusy(true); try { await api('/admins', { method: 'POST', body: jsonBody(form) }); setForm({ name: '', email: '', password: '' }); load(); } catch (caught) { setError(caught.message); } finally { setBusy(false); } }
  async function deactivate(id) { if (!confirm('Deactivate this admin?')) return; try { await api(`/admins/${id}`, { method: 'DELETE' }); load(); } catch (caught) { setError(caught.message); } }
  if (error && !admins) return <ErrorState error={error} retry={load} />; if (!admins) return <Loading />;
  return (
    <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
      <form onSubmit={create} className="card space-y-4">
        <h2 className="font-semibold">Add admin</h2>
        {error && <p className="text-sm text-rose-700">{error}</p>}
        <div><label className="label">Name</label><input className="input" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></div>
        <div><label className="label">Email</label><input className="input" type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></div>
        <div><label className="label">Temporary password</label><input className="input" type="password" minLength="12" required value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></div>
        <button className="button w-full" disabled={busy}>{busy ? 'Creating…' : 'Create admin'}</button>
      </form>

      <section className="card">
        <h2 className="font-semibold">Admins</h2>
        {admins.length ? <ul className="mt-3 divide-y">{admins.map((admin) => <li key={admin.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><span><strong>{admin.name}</strong><span className="block text-sm text-slate-500">{admin.email}</span></span>{admin.isActive ? <button className="button-danger text-sm" onClick={() => deactivate(admin.id)}>Deactivate</button> : <span className="rounded-full bg-slate-100 px-3 py-1 text-sm">Inactive</span>}</li>)}</ul> : <Empty>No admins yet.</Empty>}
      </section>
    </div>
  );
}
export default function AdminsPage() { return <Protected roles={['super_admin']}><Shell title="Admin management"><AdminsContent /></Shell></Protected>; }
