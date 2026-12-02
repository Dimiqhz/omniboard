/**
 * Series color as a theme token name; the component reads `--ob-<name>`, so colors follow the
 * theme.
 */
export type ChartColorToken =
  'accent-fill' | 'chart-series' | 'border-strong' | 'text-primary' | 'status-success';

export interface FlowChartDataset {
  readonly label: string;
  readonly values: readonly number[];
  readonly color: ChartColorToken;
}

export interface FlowChartData {
  readonly labels: readonly string[];
  readonly datasets: readonly FlowChartDataset[];
}

export type FlowChartKind = 'bar' | 'stacked-area';

export interface FlowChartOptions {
  readonly kind: FlowChartKind;
  readonly ariaLabel: string;
}
