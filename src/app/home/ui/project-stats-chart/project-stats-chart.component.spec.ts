import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Chart } from 'chart.js';
import { baselineProjection, closingSummary } from '../../analytics/project-metrics';
import { TaskTrackingBaseline } from '../../analytics/task-activity.types';
import { HistoryRow } from '../project-stats-history/stats-history';
import { ProjectStatsChartComponent } from './project-stats-chart.component';

describe('ProjectStatsChartComponent', () => {
  let fixture: ComponentFixture<ProjectStatsChartComponent>;
  const baseline: TaskTrackingBaseline = {
    schemaVersion: 1, projectId: 'one', timestamp: '2026-11-01T00:00:00Z', localDate: '2026-11-01', tasks: [],
  };
  const day = (date: string, change: number): HistoryRow => ({
    ...closingSummary(baselineProjection(baseline), date), start: 10, change, baselineDay: false,
  });
  const chart = () => Chart.getChart(fixture.nativeElement.querySelector('canvas'))!;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ProjectStatsChartComponent] });
    fixture = TestBed.createComponent(ProjectStatsChartComponent);
  });

  afterEach(() => {
    fixture.destroy();
  });

  it('plots backlog reduction above zero in chronological order without changing the table rows', () => {
    const rows = [day('2026-11-03', 4), day('2026-11-02', 0), day('2026-11-01', -7)];
    fixture.componentRef.setInput('rows', rows);
    fixture.detectChanges();
    // TestBed's host has no layout size; give the canvas a displayed chart's dimensions.
    chart().resize(600, 73);
    chart().update('none');

    expect(chart().data.labels).toEqual(['2026-11-01', '2026-11-02', '2026-11-03']);
    expect(chart().data.datasets[0].data).toEqual([7, 0, -4]);
    expect(rows.map(row => row.localDate)).toEqual(['2026-11-03', '2026-11-02', '2026-11-01']);
    expect(chart().options.scales?.['y']?.min).toBe(-10);
    expect(chart().options.scales?.['y']?.max).toBe(10);
    const bars = chart().getDatasetMeta(0).data;
    const styles = getComputedStyle(fixture.nativeElement.querySelector('canvas'));
    expect(bars[0].options['backgroundColor']).toBe(styles.getPropertyValue('--ion-color-success-shade').trim() || '#258341');
    expect(bars[2].options['backgroundColor']).toBe(styles.getPropertyValue('--ion-color-danger-shade').trim() || '#c53030');
    expect(chart().options.scales?.['x']?.display).toBeFalse();
    expect(chart().options.scales?.['y']?.display).toBeFalse();
  });

  it('updates the existing chart when older history arrives and keeps an all-zero range visible', () => {
    fixture.componentRef.setInput('rows', [day('2026-11-02', 0)]);
    fixture.detectChanges();
    const original = chart();
    fixture.componentRef.setInput('rows', [day('2026-11-02', 0), day('2026-11-01', 0)]);
    fixture.detectChanges();

    expect(chart()).toBe(original);
    expect(chart().data.datasets[0].data).toEqual([0, 0]);
    expect(chart().options.scales?.['y']?.min).toBe(-1);
    expect(chart().options.scales?.['y']?.max).toBe(1);
  });

  it('releases the canvas when the history component is removed', () => {
    fixture.detectChanges();
    const canvas = fixture.nativeElement.querySelector('canvas');
    expect(Chart.getChart(canvas)).toBeDefined();
    fixture.destroy();
    expect(Chart.getChart(canvas)).toBeUndefined();
  });
});
