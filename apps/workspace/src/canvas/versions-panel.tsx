import { useState, type FormEvent } from 'react';
import { saveCanvasVersionRequestSchema, type CanvasVersion } from '@omniboard/contracts';
import { Button } from '../shared/ui/button';
import { TextField } from '../shared/ui/text-field';
import { useToast } from '../shared/ui/toast-context';
import { useAppDispatch } from '../store/hooks';
import {
  useListCanvasVersionsQuery,
  useRestoreCanvasVersionMutation,
  useSaveCanvasVersionMutation,
} from './canvas-api';
import { documentReset } from './canvas-sync.slice';

export const VERSIONS_PAGE_SIZE = 20;
const HTTP_NOT_FOUND = 404;
const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' });

export interface VersionsPanelProps {
  readonly canvasId: string;
}

interface VersionsPageProps {
  readonly canvasId: string;
  readonly cursor: string | undefined;
  readonly restoringId: string | null;
  readonly onAskRestore: (versionId: string | null) => void;
  readonly onRestore: (version: CanvasVersion) => void;
}

function statusOf(error: unknown): number | null {
  return typeof error === 'object' && error !== null && 'status' in error
    ? Number(error.status)
    : null;
}

function VersionsPage({
  canvasId,
  cursor,
  restoringId,
  onAskRestore,
  onRestore,
}: VersionsPageProps) {
  const [showNext, setShowNext] = useState(false);
  const page = useListCanvasVersionsQuery({
    canvasId,
    limit: VERSIONS_PAGE_SIZE,
    ...(cursor === undefined ? {} : { cursor }),
  });

  if (page.isLoading) return <p role="status">Загружаем версии…</p>;
  if (page.data === undefined) {
    return (
      <div role="alert" className="ob-canvas-panel__error">
        <p>Не удалось загрузить версии.</p>
        <Button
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
        <p className="ob-canvas-panel__hint">Версий пока нет.</p>
      )}
      <ul className="ob-canvas-versions">
        {items.map((version) => (
          <li key={version.id} className="ob-canvas-versions__item">
            <div className="ob-canvas-versions__title">
              <span className="ob-canvas-versions__number">{`№ ${String(version.number)}`}</span>
              <span>{version.label}</span>
            </div>
            <span className="ob-canvas-versions__meta">
              {`${dateFormat.format(new Date(version.createdAt))}, ревизия ${String(version.revision)}`}
            </span>
            {restoringId === version.id ? (
              <div
                className="ob-canvas-versions__confirm"
                role="group"
                aria-label="Подтверждение отката"
              >
                <p>Текущая схема сохранится как «до отката», затем будет заменена этой версией.</p>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    onRestore(version);
                  }}
                >
                  Откатить
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    onAskRestore(null);
                  }}
                >
                  Отмена
                </Button>
              </div>
            ) : (
              <Button
                size="sm"
                aria-label={`Откатить к версии ${String(version.number)}`}
                onClick={() => {
                  onAskRestore(version.id);
                }}
              >
                Откатить к версии
              </Button>
            )}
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
        <VersionsPage
          canvasId={canvasId}
          cursor={nextCursor}
          restoringId={restoringId}
          onAskRestore={onAskRestore}
          onRestore={onRestore}
        />
      )}
    </>
  );
}

/** Versions panel: saves a named snapshot, lists versions page by page and restores one. */
export function VersionsPanel({ canvasId }: VersionsPanelProps) {
  const dispatch = useAppDispatch();
  const { showToast } = useToast();
  const [saveVersion, saving] = useSaveCanvasVersionMutation();
  const [restoreVersion] = useRestoreCanvasVersionMutation();
  const [label, setLabel] = useState('');
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const request = saveCanvasVersionRequestSchema.safeParse({ label });
  const isInvalid = label !== '' && !request.success;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!request.success) return;
    saveVersion({ canvasId, request: request.data })
      .unwrap()
      .then(
        (version) => {
          setLabel('');
          showToast({ text: `Версия № ${String(version.number)} сохранена.` });
        },
        () => {
          showToast({ text: 'Не удалось сохранить версию.', tone: 'danger' });
        },
      );
  };

  const restore = (version: CanvasVersion) => {
    restoreVersion({ canvasId, versionId: version.id })
      .unwrap()
      .then(
        (view) => {
          dispatch(
            documentReset({
              canvasId,
              revision: view.canvas.revision,
              document: view.document,
            }),
          );
          setRestoringId(null);
          showToast({ text: `Схема откачена к версии № ${String(version.number)}.` });
        },
        (error: unknown) => {
          setRestoringId(null);
          showToast({
            text:
              statusOf(error) === HTTP_NOT_FOUND
                ? 'Версия не найдена.'
                : 'Не удалось откатить схему.',
            tone: 'danger',
          });
        },
      );
  };

  return (
    <aside className="ob-canvas-panel" aria-label="Версии">
      <h2 className="ob-canvas-panel__title">Версии</h2>
      <form className="ob-canvas-versions__form" onSubmit={submit}>
        <TextField
          label="Название версии"
          value={label}
          error={isInvalid ? 'Введите название до 120 символов.' : undefined}
          onChange={(event) => {
            setLabel(event.target.value);
          }}
        />
        <Button type="submit" variant="primary" disabled={!request.success || saving.isLoading}>
          Сохранить версию
        </Button>
      </form>
      <VersionsPage
        canvasId={canvasId}
        cursor={undefined}
        restoringId={restoringId}
        onAskRestore={setRestoringId}
        onRestore={restore}
      />
    </aside>
  );
}
