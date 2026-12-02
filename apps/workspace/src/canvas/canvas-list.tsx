import { useId, useState, type FormEvent } from 'react';
import { createCanvasRequestSchema } from '@omniboard/contracts';
import { Link } from '../app/link';
import { navigate } from '../app/router';
import { useListProjectsQuery } from '../board/board-api';
import { Button } from '../shared/ui/button';
import { TextField } from '../shared/ui/text-field';
import { useToast } from '../shared/ui/toast-context';
import { useCreateCanvasMutation, useListProjectCanvasesQuery } from './canvas-api';
import { canvasPath } from './canvas-location';
import './canvas.css';

export const CANVASES_PAGE_SIZE = 20;
const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' });

function CanvasesPage({
  projectId,
  cursor,
}: {
  readonly projectId: string;
  readonly cursor: string | undefined;
}) {
  const [showNext, setShowNext] = useState(false);
  const page = useListProjectCanvasesQuery({
    projectId,
    limit: CANVASES_PAGE_SIZE,
    ...(cursor === undefined ? {} : { cursor }),
  });

  if (page.isLoading) return <p role="status">Загружаем схемы…</p>;
  if (page.data === undefined) {
    return (
      <div role="alert" className="ob-canvas-panel__error">
        <p>Не удалось загрузить схемы. Проверьте соединение и повторите попытку.</p>
        <Button
          variant="primary"
          onClick={() => {
            void page.refetch();
          }}
        >
          Повторить
        </Button>
      </div>
    );
  }
  const { items, nextCursor } = page.data;
  return (
    <>
      {cursor === undefined && items.length === 0 && (
        <p className="ob-canvas-panel__hint">В проекте пока нет схем. Создайте первую.</p>
      )}
      <ul className="ob-canvas-list__items">
        {items.map((canvas) => (
          <li key={canvas.id} className="ob-canvas-list__item">
            <Link to={canvasPath(canvas.id)} className="ob-canvas-list__link">
              {canvas.name}
            </Link>
            <span className="ob-canvas-versions__meta">
              {`Изменена ${dateFormat.format(new Date(canvas.updatedAt))}`}
            </span>
          </li>
        ))}
      </ul>
      {nextCursor !== null && !showNext && (
        <Button
          onClick={() => {
            setShowNext(true);
          }}
        >
          Показать ещё
        </Button>
      )}
      {nextCursor !== null && showNext && (
        <CanvasesPage projectId={projectId} cursor={nextCursor} />
      )}
    </>
  );
}

function CreateCanvasForm({ projectId }: { readonly projectId: string }) {
  const { showToast } = useToast();
  const [createCanvas, creating] = useCreateCanvasMutation();
  const [name, setName] = useState('');
  const request = createCanvasRequestSchema.safeParse({ name });
  const isInvalid = name !== '' && !request.success;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!request.success) return;
    createCanvas({ projectId, request: request.data })
      .unwrap()
      .then(
        (canvas) => {
          setName('');
          navigate(canvasPath(canvas.id));
        },
        () => {
          showToast({ text: 'Не удалось создать схему.', tone: 'danger' });
        },
      );
  };

  return (
    <form className="ob-canvas-list__form" onSubmit={submit}>
      <TextField
        label="Название новой схемы"
        value={name}
        error={isInvalid ? 'Введите название до 120 символов.' : undefined}
        onChange={(event) => {
          setName(event.target.value);
        }}
      />
      <Button type="submit" variant="primary" disabled={!request.success || creating.isLoading}>
        Создать схему
      </Button>
    </form>
  );
}

/** The `/canvas` route: paginated list of the project's canvases and creation of a new one. */
export function CanvasList() {
  const projects = useListProjectsQuery();
  const [chosenId, setChosenId] = useState<string | null>(null);
  const selectId = useId();
  const items = projects.data ?? [];
  const projectId = chosenId ?? items[0]?.id;

  return (
    <section className="ob-canvas-list" aria-labelledby="ob-canvas-list-title">
      <h1 id="ob-canvas-list-title" className="ob-canvas-list__title">
        Схемы
      </h1>
      {projects.isError && (
        <div role="alert" className="ob-canvas-panel__error">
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
      {projects.isSuccess && projectId === undefined && (
        <p className="ob-canvas-panel__hint">
          У вас пока нет проектов. Когда вас добавят в проект, здесь появятся его схемы.
        </p>
      )}
      {items.length > 1 && (
        <div className="ob-text-field">
          <label className="ob-text-field__label" htmlFor={selectId}>
            Проект
          </label>
          <select
            id={selectId}
            className="ob-text-field__input"
            value={projectId}
            onChange={(event) => {
              setChosenId(event.target.value);
            }}
          >
            {items.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {projectId !== undefined && (
        <>
          <CreateCanvasForm key={projectId} projectId={projectId} />
          <CanvasesPage key={projectId} projectId={projectId} cursor={undefined} />
        </>
      )}
    </section>
  );
}
