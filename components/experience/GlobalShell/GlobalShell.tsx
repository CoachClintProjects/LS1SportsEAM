'use client';

import React from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { AdminRoleBar } from '@/components/hubs/admin/AdminRoleBar';

interface GlobalShellProps {
  children: React.ReactNode;
  header: React.ReactNode;
  navigation: React.ReactNode;
}

export function GlobalShell({ children, header, navigation }: GlobalShellProps) {
  const pathname = usePathname();
  const params = useSearchParams();
  const role = params.get('role') || 'org_admin';
  const isPublicSurface = pathname === '/' || pathname === '/login';
  const isAdmin = pathname.startsWith('/admin');

  if (isPublicSurface) {
    return (
      <div className="min-h-screen w-full overflow-x-hidden bg-[var(--ms-page)] text-[var(--ms-text)]">
        {children}
      </div>
    );
  }

  return (
    <div className="ms-app-shell flex h-screen w-screen min-w-0 flex-col overflow-hidden antialiased">
      <div className="ms-app-topbar w-full shrink-0">{header}</div>
      {isAdmin && <div className="ms-app-rolebar shrink-0"><AdminRoleBar /></div>}
      <div className="ms-app-frame flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <aside className="ms-app-sidebar h-full w-[260px] shrink-0 overflow-hidden">
          {navigation}
        </aside>
        <main className="ms-app-main min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
          <div key={isAdmin ? role : pathname} className="ms-app-main__inner min-h-full w-full">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
