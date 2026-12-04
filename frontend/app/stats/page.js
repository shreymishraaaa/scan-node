'use client';

import { Protected, useAuth } from '../../components/Auth';
import { LiveSheetPanel } from '../../components/LiveSheetPanel';
import { Shell } from '../../components/Shell';
import { StatsPanel } from '../../components/StatsPanel';

function StatsContent() {
  const { user } = useAuth();
  return (
    <div className="space-y-6">
      <StatsPanel />
      {/* The live sheet feed is super-admin only on the backend. */}
      {user?.role === 'super_admin' && <LiveSheetPanel />}
    </div>
  );
}

export default function StatsPage() {
  return <Protected roles={['super_admin', 'admin']}><Shell title="Live statistics"><StatsContent /></Shell></Protected>;
}
