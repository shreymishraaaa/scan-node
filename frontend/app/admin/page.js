'use client';

import { Protected } from '../../components/Auth';
import { Shell } from '../../components/Shell';
import { AllEventsPanel } from '../../components/AllEventsPanel';

export default function AdminDashboard() {
  return (
    <Protected roles={['super_admin']}>
      <Shell title="Super admin dashboard">
        <AllEventsPanel />
      </Shell>
    </Protected>
  );
}
