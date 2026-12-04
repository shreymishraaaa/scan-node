'use client';

import { useCallback, useEffect, useState } from 'react';
import { Protected } from '../../../components/Auth';
import { Shell } from '../../../components/Shell';
import { Empty, ErrorState, Loading } from '../../../components/States';
import { api } from '../../../lib/api';

function LogsContent() {
  const [data, setData] = useState(null); const [error, setError] = useState('');
  const load = useCallback(async () => { try { setError(''); setData(await api('/scan/my-logs?page=1&pageSize=100')); } catch (caught) { setError(caught.message); } }, []);
  useEffect(() => { load(); }, [load]);
  if (error) return <ErrorState error={error} retry={load} />; if (!data) return <Loading label="Loading scan logs…" />; if (!data.logs.length) return <Empty>No scans yet.</Empty>;
  return <section className="card overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="border-b text-slate-500"><tr><th className="p-2">Time</th><th className="p-2">Event</th><th className="p-2">Attendee</th><th className="p-2">Result</th></tr></thead><tbody>{data.logs.map((log) => <tr key={log.id} className="border-b last:border-0"><td className="p-2">{new Date(log.scannedAt).toLocaleString()}</td><td className="p-2">{log.event.name}</td><td className="p-2">{log.attendee?.name || '—'}</td><td className="p-2"><span className={log.result === 'valid' ? 'text-emerald-700' : 'text-rose-700'}>{log.result.replace('_', ' ')}</span></td></tr>)}</tbody></table></section>;
}
export default function LogsPage() { return <Protected roles={['volunteer']}><Shell title="My scan logs"><LogsContent /></Shell></Protected>; }
