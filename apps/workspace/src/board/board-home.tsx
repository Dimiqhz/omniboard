import type { MembershipRole } from '@omniboard/contracts';
import { useEffect } from 'react';
import { navigate } from '../app/router';
import { Button } from '../shared/ui/button';
import { useListMembershipsQuery, useListProjectsQuery } from './board-api';
import { boardPath } from './board-location';
import './board-page.css';

const PROJECT_CREATORS: readonly MembershipRole[] = ['owner', 'admin'];

/**
 * `adminOrigin` is the admin app origin; without it the link to create a project cannot be shown.
 */
export interface BoardHomeProps {
  readonly adminOrigin?: string | null;
}

/**
 * The `/board` route: opens the first board of the first project, or shows an empty state that
 * offers owners and admins to create a project in admin.
 */
export function BoardHome({ adminOrigin = null }: BoardHomeProps) {
  const projects = useListProjectsQuery();
  const firstBoardId = projects.data?.flatMap((project) => project.boards)[0]?.id;
  const hasNoBoards = projects.isSuccess && firstBoardId === undefined;
  const memberships = useListMembershipsQuery(undefined, { skip: !hasNoBoards });
  const canCreateProject =
    adminOrigin !== null &&
    (memberships.data ?? []).some((membership) => PROJECT_CREATORS.includes(membership.role));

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
      {hasNoBoards && canCreateProject && (
        <>
          <p>
            У вас пока нет досок. Создайте первый проект в администрировании: доска появится сама.
          </p>
          <a
            className="ob-button ob-button--primary ob-board-message__action"
            href={`${adminOrigin}/projects`}
          >
            Создать проект
          </a>
        </>
      )}
      {hasNoBoards && !memberships.isLoading && !canCreateProject && (
        <p>У вас пока нет досок. Когда вас добавят в проект, они появятся здесь.</p>
      )}
    </section>
  );
}
