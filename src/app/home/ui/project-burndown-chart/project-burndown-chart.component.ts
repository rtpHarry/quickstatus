import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, Input, NgZone, OnChanges, OnDestroy, ViewChild,
} from '@angular/core';
import { CategoryScale, Chart, Filler, LineController, LineElement, LinearScale, PointElement, Tooltip } from 'chart.js';
import { formatHistoryDate, HistoryRow } from '../project-stats-history/stats-history';

Chart.register(CategoryScale, Filler, LineController, LineElement, LinearScale, PointElement, Tooltip);

@Component({
  selector: 'app-project-burndown-chart',
  templateUrl: './project-burndown-chart.component.html',
  styleUrls: ['./project-burndown-chart.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
})
export class ProjectBurndownChartComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() rows: readonly HistoryRow[] = [];
  @ViewChild('canvas') canvas!: ElementRef<HTMLCanvasElement>;

  private chart?: Chart<'line', number[], string>;
  private backlog?: { lowest: number; peak: number };

  constructor(private zone: NgZone) {}

  ngAfterViewInit(): void {
    const styles = getComputedStyle(this.canvas.nativeElement);
    const color = (property: string, fallback: string) => styles.getPropertyValue(property).trim() || fallback;

    this.zone.runOutsideAngular(() => {
      this.chart = new Chart(this.canvas.nativeElement, {
        type: 'line',
        data: { labels: [], datasets: [{
          data: [],
          borderColor: ({ chart }) => this.burndownGradient(chart, [
            [0, '#344840'],
            [1, '#1d8b52'],
          ]),
          borderWidth: 2,
          backgroundColor: ({ chart }) => this.burndownGradient(chart, [
            [0, 'rgba(29, 139, 82, 0.14)'],
            [1, 'rgba(29, 139, 82, 0)'],
          ], true),
          fill: 'origin',
          pointRadius: ({ dataset }) => dataset.data.length === 1 ? 3 : 0,
        }] },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          interaction: { mode: 'index', intersect: false },
          font: { family: styles.fontFamily },
          layout: { autoPadding: false, padding: { top: 4, bottom: 4 } },
          plugins: {
            tooltip: {
              displayColors: false,
              backgroundColor: color('--ion-text-color', '#1f2937'),
              titleColor: color('--ion-background-color', '#ffffff'),
              bodyColor: color('--ion-background-color', '#ffffff'),
              padding: 8,
              titleFont: { size: 11 },
              bodyFont: { size: 11 },
              cornerRadius: 8,
              callbacks: {
                title: items => items.length ? formatHistoryDate(items[0].label) : '',
                label: item => `${item.formattedValue} remaining`,
              },
            },
          },
          scales: {
            x: { type: 'category', display: false },
            y: { type: 'linear', display: false },
          },
        },
      });
      this.updateChart();
    });
  }

  ngOnChanges(): void {
    this.zone.runOutsideAngular(() => this.updateChart());
  }

  ngOnDestroy(): void {
    this.chart?.destroy();
  }

  private burndownGradient(
    { chartArea, ctx, scales }: Chart, stops: [number, string][], fadeToBaseline = false,
  ): CanvasGradient | string {
    if (!this.backlog || !chartArea || chartArea.bottom <= chartArea.top) {
      return 'transparent';
    }

    const y = scales['y'];
    const top = y.getPixelForValue(this.backlog.peak);
    const bottom = fadeToBaseline ? chartArea.bottom : y.getPixelForValue(this.backlog.lowest);
    if (bottom <= top) {
      return fadeToBaseline ? 'transparent' : stops[0][1];
    }

    const gradient = ctx.createLinearGradient(0, top, 0, bottom);
    for (const [position, color] of stops) {
      gradient.addColorStop(position, color);
    }
    return gradient;
  }

  private updateChart(): void {
    if (!this.chart) {
      return;
    }

    const days = [...this.rows].sort((a, b) => a.localDate.localeCompare(b.localDate));
    const remaining = days.map(day => day.remaining);
    this.backlog = remaining.length ? {
      lowest: Math.min(...remaining),
      peak: Math.max(...remaining),
    } : undefined;

    this.chart.data.labels = days.map(day => day.localDate);
    this.chart.data.datasets[0].data = remaining;
    const x = this.chart.options.scales?.['x'];
    if (x?.type === 'category') {
      x.offset = days.length === 1;
    }

    const y = this.chart.options.scales?.['y'];
    if (this.backlog && y?.type === 'linear') {
      const { lowest, peak } = this.backlog;
      const range = peak - lowest;
      // Give small changes room without making a one-task drop fill the chart.
      const padding = Math.max(2, Math.ceil(range * 0.12), Math.ceil((10 - range) / 2));
      y.min = Math.max(0, lowest - padding);
      y.max = peak + padding;
    }
    this.chart.update('none');
  }
}
