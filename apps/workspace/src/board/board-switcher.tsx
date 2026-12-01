import { navigate } from '../app/router';
import { Menu, type MenuItem } from '../shared/ui/menu';
import { useListProjectsQuery } from './board-api';
import { boardPath } from './board-location';

export interface BoardSwitcherProps {
  readonly currentBoardId: string;
}

/**
 * Switches boards across the user's projects, resetting filters; hidden while projects load or if
 * there is only one board.
 */
export function BoardSwitcher({ currentBoardId }: BoardSwitcherProps) {
  const projects = useListProjectsQuery();
  const items: MenuItem[] = (projects.data ?? []).flatMap((project) =>
    project.boards.map((board) => ({
      id: board.id,
      label: `${project.name} / ${board.name}`,
      checked: board.id === currentBoardId,
      onSelect: () => {
        navigate(boardPath(board.id));
      },
    })),
  );
  if (items.length < 2) return null;
  return <Menu label="Сменить доску" items={items} />;
}
