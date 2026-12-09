import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Chart } from 'chart.js';
import { baselineProjection, closingSummary } from '../../analytics/project-metrics';
import { TaskTrackingBaseline } from '../../analytics/task-activity.types';
import { HistoryRow } from '../project-stats-history/stats-history';
import { ProjectBurndownChartComponent } from './project-burndown-chart.component';

describe('ProjectBurndownChartComponent', () => {
  let fixture: ComponentFixture<ProjectBurndownChartComponent>;
  const baseline: TaskTrackingBaseline = {
    schemaVersion: 1, projectId: 'one', timestamp: '2026-11-01T00:00:00Z', localDate: '2026-11-01', tasks: [],
  };
  const day = (date: string, remaining: number): HistoryRow => ({
    ...closingSummary(baselineProjection(baseline), date), remaining, start: remaining, change: 0, baselineDay: false,
  });
  const chart = () => Chart.getChart(fixture.nativeElement.querySelector('canvas'))!;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ProjectBurndownChartComponent] });
    fixture = TestBed.createComponent(ProjectBurndownChartComponent);
  });

  afterEach(() => {
    fixture.destroy();
  });

  it('plots the remaining task counts in date order and extends the line when older history arrives', () => {
    const today = day('2026-11-03', 8);
    const yesterday = day('2026-11-02', 4);
    fixture.componentRef.setInput('rows', [today, yesterday]);
    fixture.detectChanges();

    const original = chart();
    expect(original.data.labels).toEqual(['2026-11-02', '2026-11-03']);
    expect(original.data.datasets[0].data).toEqual([4, 8]);

    const older = day('2026-11-01', 7);
    fixture.componentRef.setInput('rows', [today, yesterday, older]);
    fixture.detectChanges();

    expect(chart()).toBe(original);
    expect(original.data.labels).toEqual(['2026-11-01', '2026-11-02', '2026-11-03']);
    expect(original.data.datasets[0].data).toEqual([7, 4, 8]);
  });

  it('centers a single day and plots multiple days from edge to edge', () => {
    const today = day('2026-11-03', 8);
    const yesterday = day('2026-11-02', 4);
    fixture.componentRef.setInput('rows', [today]);
    fixture.detectChanges();
    const line = chart();
    line.resize(600, 112);
    line.update('none');

    expect(line.getDatasetMeta(0).data[0].x).toBe(300);

    fixture.componentRef.setInput('rows', [today, yesterday]);
    fixture.detectChanges();

    expect(line.getDatasetMeta(0).data.map(point => point.x)).toEqual([0, 600]);
  });

  it('colours the line from the peak to the lowest count', () => {
    fixture.componentRef.setInput('rows', [
      day('2026-11-05', 35),
      day('2026-11-04', 33),
      day('2026-11-03', 33),
      day('2026-11-02', 54),
      day('2026-11-01', 54),
    ]);
    fixture.detectChanges();
    const line = chart();
    line.resize(600, 112);
    line.update('none');

    const points = line.getDatasetMeta(0).data;
    const plotHeight = line.chartArea.bottom - line.chartArea.top;
    expect(points[3].y - points[0].y).toBeGreaterThan(plotHeight * 0.7);
    const ratio = line.currentDevicePixelRatio;
    const high = line.ctx.getImageData(75 * ratio, Math.floor(points[0].y * ratio), 1, 1).data;
    const low = line.ctx.getImageData(375 * ratio, Math.floor(points[3].y * ratio), 1, 1).data;

    expect(high[1]).toBeGreaterThan(high[0]);
    expect(low[1]).toBeGreaterThan(high[1] + 50);
    expect(low[1] - low[0]).toBeGreaterThan(high[1] - high[0]);
  });

  it('releases the canvas when the component is removed', () => {
    fixture.detectChanges();
    const canvas = fixture.nativeElement.querySelector('canvas');
    expect(Chart.getChart(canvas)).toBeDefined();
    fixture.destroy();
    expect(Chart.getChart(canvas)).toBeUndefined();
  });
});
