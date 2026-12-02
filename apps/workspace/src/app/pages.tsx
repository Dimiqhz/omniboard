import { useEffect } from 'react';
import { BoardHome } from '../board/board-home';
import { parseBoardRoute } from '../board/board-location';
import { BoardPage } from '../board/board-page';
import { parseChatRoute } from '../chat/chat-location';
import { ChatPage } from '../chat/chat-page';
import { Link } from './link';
import { PagePlaceholder } from './page-placeholder';
import { navigate, usePathname } from './router';
import { DEFAULT_ROUTE, ROUTES } from './routes';

function Redirect({ to }: { readonly to: string }) {
  useEffect(() => {
    navigate(to, { replace: true });
  }, [to]);
  return null;
}

export interface PagesProps {
  readonly adminOrigin?: string | null;
}

/** The page content for the current URL. */
export function Pages({ adminOrigin = null }: PagesProps) {
  const pathname = usePathname();
  const chatRoute = parseChatRoute(pathname);
  if (chatRoute !== null) return <ChatPage channelId={chatRoute.channelId} />;

  switch (pathname) {
    case '/':
      return <Redirect to={DEFAULT_ROUTE} />;
    case ROUTES.board:
      return <BoardHome adminOrigin={adminOrigin} />;
    default: {
      const boardRoute = parseBoardRoute(pathname);
      if (boardRoute !== null) return <BoardPage key={boardRoute.boardId} route={boardRoute} />;
      return (
        <PagePlaceholder title="Страница не найдена">
          Проверьте адрес или откройте <Link to={DEFAULT_ROUTE}>доску</Link>.
        </PagePlaceholder>
      );
    }
  }
}
