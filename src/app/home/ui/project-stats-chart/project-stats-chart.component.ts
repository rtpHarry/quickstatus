import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, Input, NgZone, OnChanges, OnDestroy, ViewChild,
} from '@angular/core';
import { BarController, BarElement, CategoryScale, Chart, LinearScale, Tooltip } from 'chart.js';
import { formatHistoryDate, HistoryRow } from '../project-stats-history/stats-history';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

@Component({
  selector: 'app-project-stats-chart',
  templateUrl: './project-stats-chart.component.html',
  styleUrls: ['./project-stats-chart.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
})
export class ProjectStatsChartComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() rows: readonly HistoryRow[] = [];
  @ViewChild('canvas') canvas!: ElementRef<HTMLCanvasElement>;

  private chart?: Chart<'bar', number[], string>;

  constructor(private zone: NgZone) {}

  ngAfterViewInit(): void {
    const styles = getComputedStyle(this.canvas.nativeElement);
    const color = (property: string, fallback: string) => styles.getPropertyValue(property).trim() || fallback;
    const green = color('--ion-color-success-shade', '#258341');
    const red = color('--ion-color-danger-shade', '#c53030');

    this.zone.runOutsideAngular(() => {
      this.chart = new Chart(this.canvas.nativeElement, {
        type: 'bar',
        data: { labels: [], datasets: [{
          data: [],
          backgroundColor: context => (context.parsed?.y ?? 0) > 0 ? green : red,
          borderRadius: 2,
          borderSkipped: 'start',
          maxBarThickness: 10,
          categoryPercentage: 0.8,
          barPercentage: 0.8,
        }] },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          interaction: { mode: 'index', intersect: false },
          font: { family: styles.fontFamily },
          layout: { padding: 2 },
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
                label: item => {
                  const value = item.parsed.y ?? 0;
                  if (value === 0) {
                    return 'Backlog unchanged';
                  }
                  return `Backlog ${value > 0 ? 'reduced' : 'increased'} by ${Math.abs(value)}`;
                },
              },
            },
          },
          scales: {
            x: {
              display: false,
            },
            y: {
              type: 'linear',
              display: false,
            },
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

  private updateChart(): void {
    if (!this.chart) {
      return;
    }
    const days = [...this.rows].sort((a, b) => a.localDate.localeCompare(b.localDate));
    // The table uses End minus Start; here positive means progress.
    const values = days.map(day => day.change === 0 ? 0 : -day.change);
    const largest = values.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
    const step = Math.max(1, Math.ceil(largest * 1.15 / 2));
    const limit = largest === 0 ? 1 : step * 2;
    this.chart.data.labels = days.map(day => day.localDate);
    this.chart.data.datasets[0].data = values;
    const y = this.chart.options.scales?.['y'];
    if (y?.type === 'linear') {
      y.min = -limit;
      y.max = limit;
    }
    this.chart.update('none');
  }
}
