import { useEffect } from 'react';
import { navigate } from '../app/router';
import { Button } from '../shared/ui/button';
import { useListProjectsQuery } from './board-api';
import { boardPath } from './board-location';
import './board-page.css';

/**
 * The `/board` route: opens the first board of the first project, or shows an empty state that
 * offers owners and admins to create a project in admin.
 */
export function BoardHome() {
  const projects = useListProjectsQuery();
  const firstBoardId = projects.data?.flatMap((project) => project.boards)[0]?.id;

  useEffect(() => {
    if (firstBoardId !== undefined) navigate(boardPath(firstBoardId), { replace: true });
  }, [firstBoardId]);

  return (
    <section className="ob-board-message" aria-labelledby="ob-board-title">
      <h1 id="ob-board-title" className="ob-board-message__title">
        Доска
      </h1>
      {projects.isError && (
        <div role="alert" className="ob-board-message__error">
          <p>Не удалось загрузить проекты. Проверьте соединение и повторите попытку.</p>
          <Button
            variant="primary"
            onClick={() => {
              void projects.refetch();
            }}
          >
            Повторить
          </Button>
        </div>
      )}
      {projects.isLoading && <p role="status">Загружаем проекты…</p>}
      {projects.isSuccess && firstBoardId === undefined && (
        <p>У вас пока нет досок. Когда вас добавят в проект, они появятся здесь.</p>
      )}
    </section>
  );
}
