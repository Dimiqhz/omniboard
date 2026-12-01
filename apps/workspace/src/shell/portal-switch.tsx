import { Menu, type MenuItem } from '../shared/ui/menu';

export interface PortalSwitchProps {
  /** Admin origin; null means admin is not configured and no switch is offered. */
  readonly adminOrigin: string | null;
}

const WORKSPACE_LABEL = 'Рабочее пространство';
const ADMIN_LABEL = 'Администрирование';

/** Portal switcher; sign-in is shared, so moving to admin needs no new sign-in. */
export function PortalSwitch({ adminOrigin }: PortalSwitchProps) {
  const items: MenuItem[] = [{ id: 'workspace', label: WORKSPACE_LABEL, checked: true }];
  if (adminOrigin !== null) {
    items.push({ id: 'admin', label: ADMIN_LABEL, href: adminOrigin, checked: false });
  }
  return <Menu label={WORKSPACE_LABEL} items={items} align="end" />;
}
