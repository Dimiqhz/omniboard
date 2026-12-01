import type { ReactNode } from 'react';
import type { SessionUser } from '../auth/session-slice';
import { Avatar } from '../shared/ui/avatar';
import { PortalSwitch } from './portal-switch';
import { SideNav } from './side-nav';
import { ThemeSwitch } from './theme-switch';
import './shell.css';

export interface ShellProps {
  readonly user: SessionUser;
  readonly adminOrigin: string | null;
  readonly children: ReactNode;
}

/**
 * App shell: side navigation with the account, header with portal switcher and theme, and the page
 * area.
 */
export function Shell({ user, adminOrigin, children }: ShellProps) {
  return (
    <div className="ob-shell">
      <aside className="ob-shell__side">
        <div className="ob-shell__brand">
          <span className="ob-shell__logo">OmniBoard</span>
        </div>
        <SideNav />
        <div className="ob-shell__account">
          <Avatar name={user.displayName} size="lg" decorative />
          <div className="ob-shell__account-text">
            <b className="ob-shell__account-name">{user.displayName}</b>
            <span className="ob-shell__account-email">{user.email}</span>
          </div>
        </div>
      </aside>
      <div className="ob-shell__body">
        <header className="ob-shell__header">
          <PortalSwitch adminOrigin={adminOrigin} />
          <ThemeSwitch />
        </header>
        <main className="ob-shell__main">{children}</main>
      </div>
    </div>
  );
}
