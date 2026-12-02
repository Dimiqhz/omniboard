import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Store } from '@ngrx/store';
import { PROJECT_NAME_MAX_LENGTH } from '@omniboard/contracts';
import { pluralRu } from '../core/plural-ru';
import { WORKSPACE_ORIGIN } from '../shell/workspace-origin.token';
import { buildBoardLink } from './project-board-link';
import { projectKeyValidator } from './project-key.validator';
import { ProjectsActions } from './projects.actions';
import { projectsFeature } from './projects.feature';

export const PROJECTS_EMPTY_TEXT = 'В организации пока нет проектов. Создайте первый.';
export const PROJECTS_LOADING_TEXT = 'Загружаем проекты…';
const BOARD_FORMS = ['доска', 'доски', 'досок'] as const;

@Component({
  selector: 'app-projects-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatInputModule],
  templateUrl: './projects-page.component.html',
  styleUrl: './projects-page.component.scss',
})
export class ProjectsPageComponent {
  private readonly store = inject(Store);
  private readonly workspaceOrigin = inject(WORKSPACE_ORIGIN);

  protected readonly texts = { empty: PROJECTS_EMPTY_TEXT, loading: PROJECTS_LOADING_TEXT };
  protected readonly projects = this.store.selectSignal(projectsFeature.selectProjects);
  protected readonly status = this.store.selectSignal(projectsFeature.selectStatus);
  protected readonly loadError = this.store.selectSignal(projectsFeature.selectLoadError);
  protected readonly isCreating = this.store.selectSignal(projectsFeature.selectIsCreating);
  protected readonly createError = this.store.selectSignal(projectsFeature.selectCreateError);
  protected readonly created = this.store.selectSignal(projectsFeature.selectCreated);
  protected readonly createdBoardLink = computed(() => {
    const boardId = this.created()?.boards[0]?.id;
    return boardId === undefined ? null : buildBoardLink(this.workspaceOrigin, boardId);
  });

  protected readonly nameMaxLength = PROJECT_NAME_MAX_LENGTH;

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      // eslint-disable-next-line @typescript-eslint/unbound-method
      validators: [Validators.required, Validators.maxLength(PROJECT_NAME_MAX_LENGTH)],
    }),
    key: new FormControl('', {
      nonNullable: true,
      // eslint-disable-next-line @typescript-eslint/unbound-method
      validators: [Validators.required, projectKeyValidator],
    }),
  });

  constructor() {
    this.store.dispatch(ProjectsActions.opened());
  }

  protected boardsLabel(count: number): string {
    return `${String(count)} ${pluralRu(count, BOARD_FORMS)}`;
  }

  protected boardLink(boardId: string): string {
    return buildBoardLink(this.workspaceOrigin, boardId);
  }

  submit(): void {
    if (this.form.invalid || this.isCreating()) return;
    const { name, key } = this.form.getRawValue();
    this.store.dispatch(ProjectsActions.createRequested({ name: name.trim(), key }));
  }

  protected retry(): void {
    this.store.dispatch(ProjectsActions.opened());
  }

  protected dismissCreated(): void {
    this.form.reset();
    this.store.dispatch(ProjectsActions.createDismissed());
  }
}
