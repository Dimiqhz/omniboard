import { Link } from '../app/link';
import { usePathname } from '../app/router';
import { ROUTES } from '../app/routes';
import { parseBoardRoute } from '../board/board-location';
import { parseCanvasRoute } from '../canvas/canvas-location';
import { parseChatRoute } from '../chat/chat-location';
import './side-nav.css';

function NavLink({
  to,
  isCurrent,
  children,
}: {
  readonly to: string;
  readonly isCurrent: boolean;
  readonly children: string;
}) {
  return (
    <Link to={to} className="ob-side-nav__item" aria-current={isCurrent ? 'page' : undefined}>
      {children}
    </Link>
  );
}

export function SideNav() {
  const pathname = usePathname();
  const isBoardOpen = pathname === ROUTES.board || parseBoardRoute(pathname) !== null;
  const isCanvasOpen = pathname === ROUTES.canvas || parseCanvasRoute(pathname) !== null;
  return (
    <nav aria-label="Рабочее пространство" className="ob-side-nav">
      <ul className="ob-side-nav__list">
        <li>
          <NavLink to={ROUTES.board} isCurrent={isBoardOpen}>
            Доска
          </NavLink>
        </li>
        <li>
          <NavLink to={ROUTES.canvas} isCurrent={isCanvasOpen}>
            Холст
          </NavLink>
        </li>
        <li>
          <NavLink to={ROUTES.chat} isCurrent={parseChatRoute(pathname) !== null}>
            Чат
          </NavLink>
        </li>
      </ul>
    </nav>
  );
}
