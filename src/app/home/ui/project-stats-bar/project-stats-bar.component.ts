import { ChangeDetectionStrategy, Component, Input, ViewChild } from '@angular/core';
import type { TodayStats } from '../../analytics/project-analytics.service';
import { ProjectStatsHistoryComponent } from '../project-stats-history/project-stats-history.component';

@Component({
  selector: 'app-project-stats-bar',
  templateUrl: './project-stats-bar.component.html',
  styleUrls: ['./project-stats-bar.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [ProjectStatsHistoryComponent],
})
export class ProjectStatsBarComponent {
  @Input() summary: TodayStats | null | undefined;
  @Input() loading = false;
  @Input() error: unknown;
  @Input() hasProject = false;
  @Input() projectId = '';
  @ViewChild(ProjectStatsHistoryComponent) history?: ProjectStatsHistoryComponent;

  async openHistory() {
    if (!this.projectId || this.loading) {
      return;
    }
    await this.history?.open(this.projectId);
  }
}
