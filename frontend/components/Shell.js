'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { api } from '../lib/api';
import { useAuth } from './Auth';

const linksByRole = {
  super_admin: [['/admin', 'Dashboard'], ['/admin/admins', 'Admins'], ['/events', 'Events'], ['/volunteers', 'Volunteers'], ['/stats', 'Stats']],
  admin: [['/events', 'Events'], ['/volunteers', 'Volunteers'], ['/stats', 'Stats']],
  volunteer: [['/scanner', 'Scan'], ['/scanner/logs', 'My logs']],
  attendee: [['/attendee', 'My pass']],
};

export function Shell({ title, children }) {
  const { user, setUser } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const links = linksByRole[user.role] || [];
  async function logout() {
    try { await api('/auth/logout', { method: 'POST' }); } finally {
      localStorage.removeItem('scannode-user');
      setUser(null);
      router.replace('/login');
    }
  }
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/" className="text-xl font-bold tracking-tight text-brand">ScanNode</Link>
          <div className="flex items-center gap-3 text-right">
            <div className="hidden text-sm sm:block"><p className="font-semibold">{user.name}</p><p className="text-slate-500">{user.role.replace('_', ' ')}</p></div>
            <button onClick={logout} className="button-secondary px-3 py-2 text-sm">Log out</button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 pb-2 sm:px-6">
          {links.map(([href, label]) => <Link key={href} href={href} className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${pathname === href ? 'bg-mist text-brand' : 'text-slate-600 hover:bg-slate-100'}`}>{label}</Link>)}
        </nav>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6"><h1 className="mb-6 text-2xl font-bold tracking-tight">{title}</h1>{children}</main>
    </div>
  );
}
