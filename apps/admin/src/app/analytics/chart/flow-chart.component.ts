import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  Filler,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
  type ChartConfiguration,
} from 'chart.js';
import type { ChartColorToken, FlowChartData, FlowChartOptions } from './flow-chart-data';

Chart.register(
  BarController,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Filler,
  Tooltip,
);

const MAX_LABEL_TICKS = 8;
const TOKEN_PREFIX = '--ob-';
const SURFACE_TOKEN = 'bg-base';
const GRID_TOKEN = 'border-default';
const TEXT_TOKEN = 'text-muted';

type FlowChartConfiguration = ChartConfiguration<'bar' | 'line', number[], string>;

function readToken(element: Element, token: string): string {
  return getComputedStyle(element).getPropertyValue(`${TOKEN_PREFIX}${token}`).trim();
}

function buildConfiguration(
  data: FlowChartData,
  options: FlowChartOptions,
  element: Element,
): FlowChartConfiguration {
  const isArea = options.kind === 'stacked-area';
  const surface = readToken(element, SURFACE_TOKEN);
  const color = (token: ChartColorToken): string => readToken(element, token);
  const textColor = readToken(element, TEXT_TOKEN);
  return {
    type: isArea ? 'line' : 'bar',
    data: {
      labels: [...data.labels],
      datasets: data.datasets.map((dataset, index) => ({
        label: dataset.label,
        data: [...dataset.values],
        backgroundColor: color(dataset.color),
        borderColor: isArea ? surface : color(dataset.color),
        borderWidth: isArea ? 1 : 0,
        pointRadius: 0,
        fill: isArea ? (index === 0 ? 'origin' : '-1') : undefined,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: { tooltip: { enabled: true } },
      scales: {
        x: {
          stacked: isArea,
          grid: { display: false },
          ticks: { color: textColor, autoSkip: true, maxTicksLimit: MAX_LABEL_TICKS },
        },
        y: {
          stacked: isArea,
          beginAtZero: true,
          grid: { color: readToken(element, GRID_TOKEN) },
          ticks: { color: textColor, precision: 0 },
        },
      },
    },
  };
}

/**
 * The only wrapper around chart.js. The chart is created after the first render, updated in place
 * and destroyed with the component.
 */
@Component({
  selector: 'app-flow-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="frame">
      <canvas #canvas role="img" [attr.aria-label]="options().ariaLabel"></canvas>
    </div>
    <div class="ob-sr-only">
      <table>
        <caption>
          {{
            options().ariaLabel
          }}
        </caption>
        <thead>
          <tr>
            <th scope="col">Серия</th>
            @for (label of data().labels; track $index) {
              <th scope="col">{{ label }}</th>
            }
          </tr>
        </thead>
        <tbody>
          @for (dataset of data().datasets; track dataset.label) {
            <tr>
              <th scope="row">{{ dataset.label }}</th>
              @for (value of dataset.values; track $index) {
                <td>{{ value }}</td>
              }
            </tr>
          }
        </tbody>
      </table>
    </div>
    @if (options().kind === 'stacked-area') {
      <ul class="legend">
        @for (dataset of data().datasets; track dataset.label) {
          <li>
            <span
              class="swatch"
              [style.background-color]="'var(--ob-' + dataset.color + ')'"
            ></span>
            {{ dataset.label }}
          </li>
        }
      </ul>
    }
  `,
  styleUrl: './flow-chart.component.scss',
})
export class FlowChartComponent {
  readonly data = input.required<FlowChartData>();
  readonly options = input.required<FlowChartOptions>();

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly chart = signal<Chart<'bar' | 'line', number[], string> | null>(null);

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const canvas = this.canvas().nativeElement;
      this.chart.set(new Chart(canvas, buildConfiguration(this.data(), this.options(), canvas)));
    });

    effect(() => {
      const chart = this.chart();
      const data = this.data();
      const options = this.options();
      if (chart === null) return;
      const next = buildConfiguration(data, options, chart.canvas);
      chart.data = next.data;
      chart.options = next.options ?? {};
      chart.update('none');
    });

    destroyRef.onDestroy(() => this.chart()?.destroy());
  }
}
