import { applyTaskActivity, baselineProjection, closingSummary, dailyMetrics, metricDateRange, rebuildProjectMetrics } from './project-metrics';
import { TaskActivity, TaskFacts, TaskTrackingBaseline } from './task-activity.types';

describe('project task metrics', () => {
  const facts = (status = '❌', extra: Partial<TaskFacts> = {}): TaskFacts => ({
    status, hasText: true, sectionHeading: false, created: null, ...extra,
  });
  const baseline = (tasks: TaskTrackingBaseline['tasks'] = []): TaskTrackingBaseline => ({
    schemaVersion: 1, projectId: 'one', timestamp: '2026-10-01T12:00:00Z', localDate: '2026-10-01', tasks,
  });
  const event = (id: number, taskId: number, type: TaskActivity['type'], before: TaskFacts | null,
    after: TaskFacts | null, localDate = '2026-10-01'): TaskActivity => ({
    schemaVersion: 1, id, taskId, type, before, after, projectId: 'one', localDate,
    timestamp: `${localDate}T12:00:00Z`, source: 'normal',
  });

  it('counts remaining tasks with and without the configured history exclusions', () => {
    const initial = baseline([
      { taskId: 1, facts: facts('❌', { tags: ['PERSONAL'] }) },
      { taskId: 2, facts: facts('❌', { tags: ['PERSONAL-CLIENT'] }) },
      { taskId: 3, facts: facts('✅', { tags: ['PERSONAL'] }) },
      { taskId: 4, facts: facts('❌', { sectionHeading: true }) },
      { taskId: 5, facts: facts() },
    ]);
    const projection = baselineProjection(initial);

    expect(closingSummary(projection, initial.localDate, ['PERSONAL']).remaining).toBe(2);
    expect(closingSummary(projection, initial.localDate).remaining).toBe(3);
  });

  it('splits old/new completions without counting baseline green ticks', () => {
    const initial = baseline([{ taskId: 1, facts: facts() }, { taskId: 2, facts: facts('✅') }]);
    const result = rebuildProjectMetrics(initial, [
      event(1, 3, 'entered', null, facts()), event(2, 3, 'status-changed', facts(), facts('✅')),
      event(3, 1, 'status-changed', facts(), facts('✅')),
    ]);
    expect(result.summaries[0]).toEqual(jasmine.objectContaining({
      created: 1, completed: 2, completedNew: 1, completedExisting: 1, remaining: 0, closingCompleted: 3,
    }));
  });

  it('records completion dates, clears them on reopening, and uses the next completion date', () => {
    const initial = baseline([{ taskId: 1, facts: facts() }, { taskId: 2, facts: facts('✅') }]);
    const completed = event(1, 1, 'status-changed', facts(), facts('✅'), '2026-10-02');
    const reopened = event(2, 1, 'status-changed', facts('✅'), facts('☑️'), '2026-10-03');
    const recompleted = event(3, 1, 'status-changed', facts('☑️'), facts('✅'), '2026-10-04');
    expect(rebuildProjectMetrics(initial, [completed]).projection.tasks[1].completedOn).toBe('2026-10-02');
    expect(rebuildProjectMetrics(initial, [completed, reopened]).projection.tasks[1].completedOn).toBeUndefined();
    const result = rebuildProjectMetrics(initial, [completed, reopened, recompleted]);
    expect(result.projection.tasks[1].completedOn).toBe('2026-10-04');
    expect(result.projection.tasks[2].completedOn).toBeUndefined();
  });

  it('preserves known completion dates through deletion and undo, without dating pasted completions', () => {
    const result = rebuildProjectMetrics(baseline([{ taskId: 1, facts: facts() }]), [
      event(1, 1, 'status-changed', facts(), facts('✅')),
      event(2, 1, 'deleted', facts('✅'), null, '2026-10-03'),
      event(3, 1, 'restored', null, facts('✅'), '2026-10-04'),
      { ...event(4, 2, 'entered', null, facts('✅'), '2026-10-04'), source: 'paste' },
    ]);
    expect(result.projection.tasks[1].completedOn).toBe('2026-10-01');
    expect(result.projection.tasks[2].completedOn).toBeUndefined();
  });

  it('reverses only same-day credits and counts repeated completions once', () => {
    const events = [event(1, 1, 'status-changed', facts(), facts('✅')),
      event(2, 1, 'status-changed', facts('✅'), facts('☑️')),
      event(3, 1, 'status-changed', facts('☑️'), facts('✅'))];
    const initial = baseline([{ taskId: 1, facts: facts() }]);
    expect(rebuildProjectMetrics(initial, events.slice(0, 2)).summaries[0].completed).toBe(0);
    const result = rebuildProjectMetrics(initial, [...events,
      event(4, 1, 'status-changed', facts('✅'), facts(), '2026-10-03')]);
    expect(result.summaries[0].completed).toBe(1);
    const history = metricDateRange('one', '2026-10-01', '2026-10-03', result.summaries);
    expect(history.map((day) => [day.created, day.completed, day.remaining])).toEqual([[0, 1, 0], [0, 0, 0], [0, 0, 1]]);
  });

  it('retains activity/cohorts through deletion and undo, excluding non-task rows', () => {
    const initial = baseline([{ taskId: 1, facts: facts('☑️') },
      { taskId: 2, facts: facts('❌', { sectionHeading: true }) },
      { taskId: 3, facts: facts('❌', { hasText: false }) }]);
    const result = rebuildProjectMetrics(initial, [event(1, 4, 'entered', null, facts()),
      event(2, 4, 'status-changed', facts(), facts('✅')), event(3, 4, 'deleted', facts('✅'), null),
      event(4, 4, 'restored', null, facts('✅')), event(5, 4, 'deleted', facts('✅'), null)]);
    expect(result.summaries[0]).toEqual(jasmine.objectContaining({ created: 1, completed: 1, remaining: 1, closingTotal: 1 }));
    expect(result.projection.tasks[4].arrivalDate).toBe('2026-10-01');
  });

  it('heading/blank reentry is new work once per identity/day, not completion', () => {
    const heading = facts('✅', { sectionHeading: true });
    const result = rebuildProjectMetrics(baseline([{ taskId: 1, facts: heading }]), [
      event(1, 1, 'entered', heading, facts('✅')), event(2, 1, 'membership-changed', facts('✅'), heading),
      event(3, 1, 'entered', heading, facts('✅')), event(4, 1, 'status-changed', facts('✅'), facts()),
      event(5, 1, 'status-changed', facts(), facts('✅')),
    ]);
    expect(result.summaries[0]).toEqual(jasmine.objectContaining({ created: 1, completed: 1, completedNew: 1 }));
  });

  for (const kind of ['blank', 'heading']) {
    it(`removes creation credit when an unfinished task becomes a ${kind}, and restores it on reentry`, () => {
      const excluded = facts('❌', kind === 'blank' ? { hasText: false } : { sectionHeading: true });
      const events = [event(1, 1, 'entered', null, facts()),
        event(2, 1, 'membership-changed', facts(), excluded),
        event(3, 1, 'deleted', excluded, null),
        event(4, 1, 'restored', null, excluded),
        event(5, 1, 'entered', excluded, facts())];
      let result = rebuildProjectMetrics(baseline(), []);
      const counts: number[][] = [];
      for (const action of events) {
        result = applyTaskActivity(result.projection, [action], result.summaries);
        counts.push([result.summaries[0].created, result.summaries[0].remaining]);
        expect(result).toEqual(rebuildProjectMetrics(baseline(), events.slice(0, action.id)));
      }
      expect(counts).toEqual([[1, 1], [0, 0], [0, 0], [0, 0], [1, 1]]);
    });
  }

  it('excludes earlier additions after a later heading conversion without changing backlog snapshots', () => {
    const result = rebuildProjectMetrics(baseline(), [event(1, 1, 'entered', null, facts()),
      event(2, 1, 'membership-changed', facts(), facts('❌', { sectionHeading: true }), '2026-10-03')]);
    expect(result.summaries[0]).toEqual(jasmine.objectContaining({ created: 0, remaining: 1 }));
    expect(result.summaries[1]).toEqual(jasmine.objectContaining({ created: 0, remaining: 0 }));
  });

  it('preserves creation and completion credits when a completed task becomes a heading', () => {
    const result = rebuildProjectMetrics(baseline(), [event(1, 1, 'entered', null, facts()),
      event(2, 1, 'status-changed', facts(), facts('✅')),
      event(3, 1, 'membership-changed', facts('✅'), facts('✅', { sectionHeading: true }))]);
    expect(result.summaries[0]).toEqual(jasmine.objectContaining({ created: 1, completed: 1, remaining: 0 }));
  });

  it('paste arrives completed without earning a completion, and project queries isolate data', () => {
    const result = rebuildProjectMetrics(baseline(), [{ ...event(1, 1, 'entered', null, facts('✅')), source: 'paste' }]);
    expect(result.summaries[0]).toEqual(jasmine.objectContaining({ created: 1, completed: 0, closingCompleted: 1 }));
    expect(dailyMetrics('other', '2026-10-01', result.summaries)).toBeUndefined();
    expect(dailyMetrics('one', '2026-09-30', result.summaries)).toBeUndefined();
  });

  it('valid baseline dates classify cohorts; missing or invalid dates mean existing', () => {
    const initial = baseline([null, '2026/10/01', '2026/02/30'].map((created, i) => ({ taskId: i + 1, facts: facts('❌', { created }) })));
    const result = rebuildProjectMetrics(initial, initial.tasks.map(({ taskId, facts: before }, i) =>
      event(i + 1, taskId, 'status-changed', before, { ...before, status: '✅' })));
    expect(result.summaries[0]).toEqual(jasmine.objectContaining({ created: 0, completedNew: 1, completedExisting: 2 }));
  });

  it('incremental summaries match replay including an idle day and later deletion', () => {
    const initial = baseline();
    const events = [event(1, 1, 'entered', null, facts()), event(2, 1, 'status-changed', facts(), facts('✅')),
      event(3, 1, 'deleted', facts('✅'), null, '2026-10-03')];
    let incremental = rebuildProjectMetrics(initial, []);
    events.forEach((action) => incremental = applyTaskActivity(incremental.projection, [action], incremental.summaries));
    expect(incremental).toEqual(rebuildProjectMetrics(initial, events));
    expect(dailyMetrics('one', '2026-10-02', incremental.summaries)).toEqual(jasmine.objectContaining({ completed: 0, closingTotal: 1 }));
    expect(incremental.summaries[0].completed).toBe(1);
    expect(incremental.summaries[1].closingTotal).toBe(0);
  });

  it('drops additions across days without rewriting backlog snapshots, and undo restores them', () => {
    const initial = baseline();
    const events = [event(1, 1, 'entered', null, facts()),
      event(2, 1, 'deleted', facts(), null, '2026-10-03'),
      event(3, 1, 'restored', null, facts(), '2026-10-04')];
    const dropped = rebuildProjectMetrics(initial, events.slice(0, 2));
    expect(dropped.summaries[0]).toEqual(jasmine.objectContaining({ created: 0, remaining: 1, completed: 0 }));
    expect(dailyMetrics('one', '2026-10-02', dropped.summaries)?.remaining).toBe(1);
    expect(dropped.summaries[1].remaining).toBe(0);
    const undone = applyTaskActivity(dropped.projection, events.slice(2), dropped.summaries);
    expect(undone).toEqual(rebuildProjectMetrics(initial, events));
    expect(undone.summaries[0].created).toBe(1);
    expect(undone.summaries[2]).toEqual(jasmine.objectContaining({ created: 0, completed: 0, remaining: 1 }));
  });

  it('preserves earlier completions when reopened then dropped, but cancels same-day credits', () => {
    const initial = baseline();
    const events = [event(1, 1, 'entered', null, facts()),
      event(2, 1, 'status-changed', facts(), facts('✅')),
      event(3, 1, 'status-changed', facts('✅'), facts(), '2026-10-03'),
      event(4, 1, 'deleted', facts(), null, '2026-10-03')];
    const result = rebuildProjectMetrics(initial, events);
    expect(result.summaries[0]).toEqual(jasmine.objectContaining({ created: 0, completed: 1, remaining: 0 }));
    expect(result.summaries[1]).toEqual(jasmine.objectContaining({ created: 0, completed: 0, remaining: 0 }));
    const sameDay = rebuildProjectMetrics(initial, events.map(action => ({ ...action, localDate: '2026-10-01' })));
    expect(sameDay.summaries[0]).toEqual(jasmine.objectContaining({ created: 0, completed: 0, remaining: 0 }));
  });

  it('keeps event local dates when UTC ordering spans another calendar day', () => {
    const action = { ...event(1, 1, 'entered', null, facts(), '2026-10-02'), timestamp: '2026-10-01T16:30:00Z' };
    const result = rebuildProjectMetrics(baseline(), [action]);
    expect(result.summaries[1].localDate).toBe('2026-10-02');
    expect(result.summaries[1].created).toBe(1);
  });
});
