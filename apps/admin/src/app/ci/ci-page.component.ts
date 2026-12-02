import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { Store } from '@ngrx/store';
import { ConnectRepositoryDialogComponent } from './connect-repository-dialog.component';
import { CiActions } from './ci.actions';
import { ciFeature } from './ci.feature';
import {
  CI_PROVIDER_LABELS,
  PIPELINE_STATUS_LABELS,
  PIPELINE_STATUS_SUMMARY_LABELS,
  formatMoment,
  formatRunDuration,
  shortSha,
} from './pipeline-run-format';

export const CI_NO_PROJECTS_TEXT = 'В организации пока нет проектов';
export const CI_NOT_CONNECTED_TEXT = 'Репозиторий не подключён';
export const CI_LOADING_TEXT = 'Загружаем пайплайны…';
export const CI_NO_RUNS_TEXT = 'В репозитории пока нет прогонов';
export const CI_FAILED_TITLE = 'Не удалось получить пайплайны';
export const CI_DEMO_SOURCE_TEXT = 'Демо-источник: токен не задан';
export const CI_NO_CARD_TEXT = 'Не связан';

@Component({
  selector: 'app-ci-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule],
  templateUrl: './ci-page.component.html',
  styleUrl: './ci-page.component.scss',
})
export class CiPageComponent {
  private readonly store = inject(Store);
  private readonly dialog = inject(MatDialog);

  protected readonly texts = {
    noProjects: CI_NO_PROJECTS_TEXT,
    notConnected: CI_NOT_CONNECTED_TEXT,
    loading: CI_LOADING_TEXT,
    noRuns: CI_NO_RUNS_TEXT,
    failedTitle: CI_FAILED_TITLE,
    demoSource: CI_DEMO_SOURCE_TEXT,
    noCard: CI_NO_CARD_TEXT,
  };
  protected readonly statusLabels = PIPELINE_STATUS_LABELS;
  protected readonly summaryLabels = PIPELINE_STATUS_SUMMARY_LABELS;
  protected readonly formatDuration = formatRunDuration;
  protected readonly formatMoment = formatMoment;
  protected readonly shortSha = shortSha;

  protected readonly projects = this.store.selectSignal(ciFeature.selectProjects);
  protected readonly projectId = this.store.selectSignal(ciFeature.selectProjectId);
  protected readonly projectsStatus = this.store.selectSignal(ciFeature.selectProjectsStatus);
  protected readonly projectsError = this.store.selectSignal(ciFeature.selectProjectsError);
  protected readonly connection = this.store.selectSignal(ciFeature.selectConnection);
  protected readonly connectionStatus = this.store.selectSignal(ciFeature.selectConnectionStatus);
  protected readonly connectionError = this.store.selectSignal(ciFeature.selectConnectionError);
  protected readonly runs = this.store.selectSignal(ciFeature.selectRuns);
  protected readonly source = this.store.selectSignal(ciFeature.selectSource);
  protected readonly fetchedAt = this.store.selectSignal(ciFeature.selectFetchedAt);
  protected readonly runsStatus = this.store.selectSignal(ciFeature.selectRunsStatus);
  protected readonly runsError = this.store.selectSignal(ciFeature.selectRunsError);
  protected readonly statusCounts = this.store.selectSignal(ciFeature.selectStatusCounts);

  protected readonly subtitle = computed(() => {
    const connection = this.connection();
    return connection === null
      ? 'Источник не подключён'
      : `Источник: ${CI_PROVIDER_LABELS[connection.provider]}, ${connection.repository}`;
  });

  constructor() {
    this.store.dispatch(CiActions.opened());
    inject(DestroyRef).onDestroy(() => {
      this.store.dispatch(CiActions.closed());
    });
  }

  protected onProjectChange(event: Event): void {
    if (event.target instanceof HTMLSelectElement) {
      this.store.dispatch(CiActions.projectChanged({ projectId: event.target.value }));
    }
  }

  protected retryConnection(): void {
    const projectId = this.projectId();
    if (projectId !== null) this.store.dispatch(CiActions.projectChanged({ projectId }));
  }

  protected refresh(): void {
    this.store.dispatch(CiActions.refreshRequested());
  }

  protected openConnect(): void {
    this.dialog.open(ConnectRepositoryDialogComponent);
  }
}
