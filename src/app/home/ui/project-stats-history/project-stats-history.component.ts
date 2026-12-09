import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ViewChild } from '@angular/core';
import { IonButton, IonButtons, IonCheckbox, IonContent, IonHeader, IonModal, IonTitle, IonToolbar } from '@ionic/angular/standalone';
import { ProjectAnalyticsService } from '../../analytics/project-analytics.service';
import { ProjectStorageService } from '../../data/project-storage.service';
import { StatsHistoryChart, StatsHistoryChartVisibility } from '../../data/project-storage.types';
import { baselineProjection, closingSummary } from '../../analytics/project-metrics';
import { formatHistoryDate, historyRows, shiftDate, signedChange, HistoryRow } from './stats-history';
import { historyTaskFacts, localActivityDate } from '../../analytics/task-activity.types';
import { ProjectBurndownChartComponent } from '../project-burndown-chart/project-burndown-chart.component';
import { ProjectStatsChartComponent } from '../project-stats-chart/project-stats-chart.component';

const SHOW_FULL_HISTORY_BY_DEFAULT = true;

@Component({
  selector: 'app-project-stats-history',
  templateUrl: './project-stats-history.component.html',
  styleUrls: ['./project-stats-history.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    IonButton, IonButtons, IonCheckbox, IonContent, IonHeader, IonModal, IonTitle, IonToolbar,
    ProjectStatsChartComponent, ProjectBurndownChartComponent,
  ],
})
export class ProjectStatsHistoryComponent {
  @ViewChild(IonModal) modal?: IonModal;

  rows: HistoryRow[] = [];
  historyLoading = false;
  historyError = false;
  canLoadOlder = false;
  chartVisibility?: StatsHistoryChartVisibility;
  chartVisibilityError = false;
  private historyProjectId = '';
  private days = 30;
  readonly formatDate = formatHistoryDate;
  readonly signedChange = signedChange;

  constructor(private analytics: ProjectAnalyticsService, private storage: ProjectStorageService,
    private changeDetector: ChangeDetectorRef) {}

  async setChartVisibility(chart: StatsHistoryChart, visible: boolean): Promise<void> {
    if (!this.chartVisibility) {
      return;
    }
    this.chartVisibility[chart] = visible;
    try {
      await this.storage.saveStatsHistoryChartVisibility(chart, visible);
    } catch {
      this.chartVisibilityError = true;
      this.changeDetector.markForCheck();
    }
  }

  get totals() {
    const totals = this.rows.reduce((total, row) => ({
      added: total.added + row.created, done: total.done + row.completed,
      existing: total.existing + row.completedExisting,
      peak: Math.max(total.peak, row.remaining),
    }), { added: 0, done: 0, existing: 0, peak: 0 });
    const current = this.rows[0]?.remaining ?? 0;
    const reduction = totals.peak - current;
    const percentLower = reduction > 0 ? Math.round(reduction / totals.peak * 100) : 0;
    return { ...totals, current, reduction, percentLower };
  }

  async open(projectId: string) {
    if (!projectId || this.historyLoading) {
      return;
    }
    this.historyProjectId = projectId;
    this.days = 30;
    this.rows = [];
    this.canLoadOlder = false;
    this.chartVisibilityError = false;
    void this.modal?.present();
    await this.loadHistory();
  }

  async loadHistory(older = false) {
    if (this.historyLoading) {
      return;
    }
    this.historyLoading = true;
    this.historyError = false;
    this.changeDetector.markForCheck();
    const days = this.days + (older ? 30 : 0);
    try {
      if (!older) {
        this.chartVisibility = await this.storage.getStatsHistoryChartVisibility();
      }
      const today = localActivityDate();
      const baseline = await this.storage.getTrackingBaseline(this.historyProjectId);
      let from = shiftDate(today, 1 - days);
      if (SHOW_FULL_HISTORY_BY_DEFAULT && baseline && baseline.localDate <= today) {
        from = baseline.localDate;
      }
      const summaries = await this.analytics.history(this.historyProjectId, shiftDate(from, -1), today);
      const opening = baseline ? closingSummary(baselineProjection({
        ...baseline, tasks: baseline.tasks.map((task) => ({
          ...task, facts: historyTaskFacts(task.facts, this.storage.excludedHistoryTags),
        })),
      }), baseline.localDate).remaining : 0;
      this.rows = historyRows(summaries, from, opening, baseline?.localDate);
      this.canLoadOlder = !!baseline && baseline.localDate < from;
      this.days = days;
    } catch {
      this.historyError = true;
    } finally {
      this.historyLoading = false;
      this.changeDetector.markForCheck();
    }
  }
}
