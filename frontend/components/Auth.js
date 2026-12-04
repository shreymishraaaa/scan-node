'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ApiError, api } from '../lib/api';

const AuthContext = createContext(null);

export function routeForRole(role) {
  if (role === 'super_admin') return '/admin';
  if (role === 'admin') return '/events';
  if (role === 'volunteer') return '/scanner';
  return '/attendee';
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try {
      const data = await api('/auth/me');
      setUser(data.user);
      localStorage.setItem('scannode-user', JSON.stringify(data.user));
      return data.user;
    } catch (caught) {
      if (caught instanceof ApiError) {
        localStorage.removeItem('scannode-user');
        setUser(null);
        return null;
      }
      try {
        const cached = JSON.parse(localStorage.getItem('scannode-user'));
        if (cached?.id && cached?.role) { setUser(cached); return cached; }
      } catch {}
      setUser(null); return null;
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  return <AuthContext.Provider value={{ user, loading, refresh, setUser }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

export function Protected({ roles, children }) {
  const router = useRouter();
  const { user, loading } = useAuth();
  useEffect(() => {
    if (!loading && !user) router.replace('/login');
    else if (!loading && user && roles && !roles.includes(user.role)) router.replace(routeForRole(user.role));
  }, [loading, user, roles, router]);
  if (loading || !user || (roles && !roles.includes(user.role))) {
    return <main className="grid min-h-screen place-items-center text-slate-500">Checking access…</main>;
  }
  return children;
}
