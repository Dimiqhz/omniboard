import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatTableModule } from '@angular/material/table';
import { Store } from '@ngrx/store';
import { WORKSPACE_ORIGIN } from '../shell/workspace-origin.token';
import { buildReportCsvRows, reportCsvFileName, toCsv } from './analytics-csv';
import {
  ANALYTICS_PERIODS,
  PERIOD_LABELS,
  PREVIOUS_PERIOD_LABELS,
  type AnalyticsPeriod,
} from './analytics-period';
import { AnalyticsActions } from './analytics.actions';
import { analyticsFeature } from './analytics.feature';
import { FlowChartComponent } from './chart/flow-chart.component';
import type { FlowChartOptions } from './chart/flow-chart-data';
import { downloadCsv } from './csv-download';
import { describeDurationChange, formatDuration } from './format-duration';

export const ANALYTICS_EMPTY_TEXT = 'В этом периоде нет закрытых карточек';
export const ANALYTICS_NO_PROJECTS_TEXT = 'В организации пока нет проектов';
export const ANALYTICS_LOADING_TEXT = 'Считаем метрики…';
export const ANALYTICS_FAILED_TITLE = 'Не удалось посчитать';

const UPDATED_AT_FORMAT = new Intl.DateTimeFormat('ru', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

const THROUGHPUT_OPTIONS: FlowChartOptions = {
  kind: 'bar',
  ariaLabel: 'Закрыто карточек по неделям',
};
const CUMULATIVE_FLOW_OPTIONS: FlowChartOptions = {
  kind: 'stacked-area',
  ariaLabel: 'Накопительная диаграмма потока: карточек в колонках по дням',
};

@Component({
  selector: 'app-analytics-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatTableModule, FlowChartComponent],
  templateUrl: './analytics-page.component.html',
  styleUrl: './analytics-page.component.scss',
})
export class AnalyticsPageComponent {
  private readonly store = inject(Store);
  private readonly periodGroup = viewChild<ElementRef<HTMLElement>>('periodGroup');

  protected readonly workspaceOrigin = inject(WORKSPACE_ORIGIN);
  protected readonly periods = ANALYTICS_PERIODS.map((period) => ({
    period,
    label: PERIOD_LABELS[period],
  }));
  protected readonly formatDuration = formatDuration;
  protected readonly throughputOptions = THROUGHPUT_OPTIONS;
  protected readonly cumulativeFlowOptions = CUMULATIVE_FLOW_OPTIONS;
  protected readonly assigneeColumns = ['name', 'completed', 'cycleTime', 'inProgress'];
  protected readonly texts = {
    empty: ANALYTICS_EMPTY_TEXT,
    noProjects: ANALYTICS_NO_PROJECTS_TEXT,
    loading: ANALYTICS_LOADING_TEXT,
    failedTitle: ANALYTICS_FAILED_TITLE,
  };

  protected readonly period = this.store.selectSignal(analyticsFeature.selectPeriod);
  protected readonly projectId = this.store.selectSignal(analyticsFeature.selectProjectId);
  protected readonly roleId = this.store.selectSignal(analyticsFeature.selectRoleId);
  protected readonly projects = this.store.selectSignal(analyticsFeature.selectProjects);
  protected readonly projectsStatus = this.store.selectSignal(
    analyticsFeature.selectProjectsStatus,
  );
  protected readonly projectsError = this.store.selectSignal(analyticsFeature.selectProjectsError);
  protected readonly teams = this.store.selectSignal(analyticsFeature.selectTeams);
  protected readonly report = this.store.selectSignal(analyticsFeature.selectReport);
  protected readonly reportStatus = this.store.selectSignal(analyticsFeature.selectReportStatus);
  protected readonly reportError = this.store.selectSignal(analyticsFeature.selectReportError);
  protected readonly loadedAt = this.store.selectSignal(analyticsFeature.selectLoadedAt);
  protected readonly throughputChart = this.store.selectSignal(
    analyticsFeature.selectThroughputChart,
  );
  protected readonly cumulativeFlowChart = this.store.selectSignal(
    analyticsFeature.selectCumulativeFlowChart,
  );
  protected readonly wipRows = this.store.selectSignal(analyticsFeature.selectWipRows);
  protected readonly assigneeRows = this.store.selectSignal(analyticsFeature.selectAssigneeRows);
  protected readonly hasNoCompletedCards = this.store.selectSignal(
    analyticsFeature.selectHasNoCompletedCards,
  );
  private readonly previousCycleMedianHours = this.store.selectSignal(
    analyticsFeature.selectPreviousCycleMedianHours,
  );

  protected readonly cycleMedian = computed(() =>
    formatDuration(this.report()?.cycleTime.medianHours ?? null),
  );
  protected readonly cycleComparison = computed(() =>
    describeDurationChange(
      this.report()?.cycleTime.medianHours ?? null,
      this.previousCycleMedianHours(),
      PREVIOUS_PERIOD_LABELS[this.period()],
    ),
  );
  protected readonly leadTimeMedian = computed(() =>
    formatDuration(this.report()?.leadTime.medianHours ?? null),
  );
  protected readonly leadTimeP85 = computed(() =>
    formatDuration(this.report()?.leadTime.p85Hours ?? null),
  );
  protected readonly updatedAt = computed(() => {
    const loadedAt = this.loadedAt();
    return loadedAt === null ? null : UPDATED_AT_FORMAT.format(new Date(loadedAt));
  });

  constructor() {
    this.store.dispatch(AnalyticsActions.opened());
  }

  protected choosePeriod(period: AnalyticsPeriod): void {
    this.store.dispatch(AnalyticsActions.periodChanged({ period }));
  }

  protected onProjectChange(event: Event): void {
    if (event.target instanceof HTMLSelectElement) {
      this.store.dispatch(AnalyticsActions.projectChanged({ projectId: event.target.value }));
    }
  }

  protected onTeamChange(event: Event): void {
    if (event.target instanceof HTMLSelectElement) {
      const roleId = event.target.value === '' ? null : event.target.value;
      this.store.dispatch(AnalyticsActions.teamChanged({ roleId }));
    }
  }

  protected retry(): void {
    this.store.dispatch(AnalyticsActions.retryRequested());
  }

  protected focusPeriods(): void {
    this.periodGroup()?.nativeElement.querySelector('button')?.focus();
  }

  protected exportCsv(): void {
    const report = this.report();
    if (report === null) return;
    downloadCsv(reportCsvFileName(report), toCsv(buildReportCsvRows(report)));
  }
}
