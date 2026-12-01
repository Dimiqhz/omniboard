import { Link } from '../app/link';
import { usePathname } from '../app/router';
import { ROUTES } from '../app/routes';
import { parseBoardRoute } from '../board/board-location';
import { parseChatRoute } from '../chat/chat-location';
import './side-nav.css';

const CANVAS_LABEL = 'Холст';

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
  return (
    <nav aria-label="Рабочее пространство" className="ob-side-nav">
      <ul className="ob-side-nav__list">
        <li>
          <NavLink to={ROUTES.board} isCurrent={isBoardOpen}>
            Доска
          </NavLink>
        </li>
        <li>
          <span className="ob-side-nav__item ob-side-nav__item--disabled" aria-disabled="true">
            <span>{CANVAS_LABEL}</span>
            <span className="ob-side-nav__hint">скоро</span>
          </span>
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
