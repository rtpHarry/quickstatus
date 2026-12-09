import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  BehaviorSubject, catchError, defer, distinctUntilChanged, EMPTY, filter, finalize,
  fromEvent, interval, map, merge, skip, startWith, Subject, switchMap, tap,
} from 'rxjs';
import { ProjectStorageService } from '../data/project-storage.service';
import { closingSummary } from './project-metrics';
import { localActivityDate, ProjectDailySummary } from './task-activity.types';

export interface TodayStats extends ProjectDailySummary {
  filteredRemaining?: number;
}

/** Step 8 selects a project and consumes today$; this service owns no UI. */
@Injectable({ providedIn: 'root' })
export class ProjectAnalyticsService {
  private readonly todaySubject = new BehaviorSubject<TodayStats | undefined>(undefined);
  readonly today$ = this.todaySubject.asObservable();
  private readonly completionDatesSubject = new BehaviorSubject<Readonly<Record<number, string>>>({});
  readonly completionDates$ = this.completionDatesSubject.asObservable();
  private readonly errorSubject = new BehaviorSubject<unknown>(null);
  readonly error$ = this.errorSubject.asObservable();
  private readonly refreshRequests = new Subject<() => void>();
  private projectId = '';

  constructor(private storage: ProjectStorageService) {
    const document = inject(DOCUMENT);
    const window = document.defaultView;
    const dayChanged$ = interval(60000).pipe(
      map(() => localActivityDate()),
      startWith(localActivityDate()),
      distinctUntilChanged(),
      skip(1),
    );
    const visible$ = fromEvent(document, 'visibilitychange').pipe(
      filter(() => document.visibilityState === 'visible'),
    );
    const automaticRefresh$ = merge(
      storage.committedActivity$.pipe(filter(({ projectId }) => projectId === this.projectId)),
      storage.excludedHistoryTagsChanged$,
      storage.restored$,
      dayChanged$,
      visible$,
      window ? fromEvent(window, 'focus') : EMPTY,
    ).pipe(map(() => undefined));

    merge(this.refreshRequests, automaticRefresh$).pipe(
      switchMap(done => defer(async () => {
        if (!this.projectId) {
          return { summary: undefined, projection: undefined };
        }
        const [summary, projection] = await Promise.all([
          this.storage.getDailySummary(this.projectId, localActivityDate()),
          this.storage.getTaskProjection(this.projectId),
        ]);
        return { summary, projection };
      }).pipe(
        tap(({ summary, projection }) => {
          const dates: Record<number, string> = {};
          for (const [id, task] of Object.entries(projection?.tasks ?? {})) {
            if (!task.deleted && task.completedOn) {
              dates[Number(id)] = task.completedOn;
            }
          }
          this.errorSubject.next(null);
          const excludedTags = this.storage.excludedHistoryTags;
          const today = summary && projection && excludedTags.length
            ? { ...summary, filteredRemaining: closingSummary(projection, summary.localDate, excludedTags).remaining }
            : summary;
          this.todaySubject.next(today);
          this.completionDatesSubject.next(dates);
        }),
        // A failed read must not terminate future refreshes.
        catchError(error => {
          this.errorSubject.next(error);
          this.completionDatesSubject.next({});
          return EMPTY;
        }),
        // Superseded reads also settle callers awaiting refresh/navigation.
        finalize(() => done?.()),
      )),
      takeUntilDestroyed(),
    ).subscribe();
  }

  selectProject(projectId: string): Promise<void> {
    this.projectId = projectId;
    this.todaySubject.next(undefined);
    this.completionDatesSubject.next({});
    this.errorSubject.next(null);
    return this.refresh();
  }

  refresh(): Promise<void> {
    return new Promise(resolve => this.refreshRequests.next(resolve));
  }

  history(projectId: string, fromDate: string, toDate: string): Promise<ProjectDailySummary[]> {
    return this.storage.getDailyHistory(projectId, fromDate, toDate);
  }
}
