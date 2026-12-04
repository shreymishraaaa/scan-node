'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth, routeForRole } from '../components/Auth';

export default function Home() {
  const router = useRouter();
  const { user, loading } = useAuth();
  useEffect(() => {
    if (!loading) router.replace(user ? routeForRole(user.role) : '/login');
  }, [loading, router, user]);
  return <main className="grid min-h-screen place-items-center text-slate-500">Loading ScanNode…</main>;
}
