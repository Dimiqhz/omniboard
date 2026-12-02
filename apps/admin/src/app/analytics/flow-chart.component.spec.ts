import { Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Chart } from 'chart.js';
import type { FlowChartData, FlowChartOptions } from './chart/flow-chart-data';
import { FlowChartComponent } from './chart/flow-chart.component';

const barData: FlowChartData = {
  labels: ['26.10', '02.11'],
  datasets: [{ label: 'Закрыто', values: [14, 17], color: 'accent-fill' }],
};
const areaData: FlowChartData = {
  labels: ['01.11', '02.11'],
  datasets: [
    { label: 'Готово', values: [1, 2], color: 'status-success' },
    { label: 'В работе', values: [3, 3], color: 'accent-fill' },
  ],
};

@Component({
  imports: [FlowChartComponent],
  template: `<app-flow-chart [data]="data()" [options]="options()" />`,
})
class HostComponent {
  readonly data = signal(barData);
  readonly options = signal<FlowChartOptions>({ kind: 'bar', ariaLabel: 'Закрыто по неделям' });
}

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

function drawingContextOf(target: HTMLCanvasElement): CanvasRenderingContext2D {
  return new Proxy({} as CanvasRenderingContext2D, {
    get: (_object, property) => {
      if (property === 'canvas') return target;
      return property === 'measureText' ? () => ({ width: 0 }) : () => undefined;
    },
    set: () => true,
  });
}

describe('FlowChartComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  const canvas = (): HTMLCanvasElement => {
    const found = (fixture.nativeElement as HTMLElement).querySelector('canvas');
    if (found === null) throw new Error('canvas is not rendered');
    return found;
  };

  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      return drawingContextOf(this);
    });
    fixture = TestBed.createComponent(HostComponent);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('создаёт график после первой отрисовки: столбцы для kind bar, подпись для скринридера', async () => {
    await fixture.whenStable();

    const chart = Chart.getChart(canvas());
    expect(chart?.getDatasetMeta(0).type).toBe('bar');
    expect(chart?.data.labels).toEqual(['26.10', '02.11']);
    expect(chart?.data.datasets[0]).toMatchObject({ label: 'Закрыто', data: [14, 17] });
    expect(canvas().getAttribute('aria-label')).toBe('Закрыто по неделям');
  });

  it('стопка областей: линии с заливкой между рядами, ось Y накапливает, легенда в разметке', async () => {
    fixture.componentInstance.data.set(areaData);
    fixture.componentInstance.options.set({ kind: 'stacked-area', ariaLabel: 'CFD' });
    await fixture.whenStable();

    const chart = Chart.getChart(canvas());
    expect(chart?.getDatasetMeta(0).type).toBe('line');
    expect(chart?.options.scales?.['y']).toMatchObject({ stacked: true });
    expect(
      chart?.data.datasets.map((dataset) => ('fill' in dataset ? dataset.fill : undefined)),
    ).toEqual(['origin', '-1']);
    const legend = (fixture.nativeElement as HTMLElement).textContent;
    expect(legend).toContain('Готово');
    expect(legend).toContain('В работе');
  });

  it('новые данные обновляют тот же график, а не создают второй', async () => {
    await fixture.whenStable();
    const before = Chart.getChart(canvas());

    fixture.componentInstance.data.set({ ...barData, labels: ['09.11', '16.11'] });
    await fixture.whenStable();

    const after = Chart.getChart(canvas());
    expect(after).toBe(before);
    expect(after?.data.labels).toEqual(['09.11', '16.11']);
  });

  it('при уничтожении компонента график уничтожается', async () => {
    await fixture.whenStable();
    const element = canvas();
    expect(Chart.getChart(element)).toBeDefined();

    fixture.destroy();

    expect(Chart.getChart(element)).toBeUndefined();
  });
});
