import { describe, test, expect } from '@jest/globals';
import { splitTasks, FUTURE_DAYS } from './taskGrouping';
import { Task } from '../hooks/useTasks';

const mk = (id: string, status: string, due_date: string | null): Task => ({ id, title: id, status, due_date } as unknown as Task);
const TODAY = '2026-12-17';

describe('splitTasks', () => {
  test('threshold is 7 days', () => expect(FUTURE_DAYS).toBe(7));

  test('exactly 7 days out stays open; 8 days is Future', () => {
    const r = splitTasks([mk('d7', 'pending', '2026-12-24'), mk('d8', 'pending', '2026-12-25')], TODAY);
    expect(r.open.map(t => t.id)).toEqual(['d7']);
    expect(r.future.map(t => t.id)).toEqual(['d8']);
  });

  test('no date, overdue, and today stay open; blocked counts as open/future', () => {
    const r = splitTasks([
      mk('none', 'pending', null), mk('over', 'pending', '2026-12-01'), mk('today', 'pending', TODAY),
      mk('blk', 'blocked', '2027-03-01'),
    ], TODAY);
    expect(r.open.map(t => t.id)).toEqual(['none', 'over', 'today']);
    expect(r.future.map(t => t.id)).toEqual(['blk']);
  });

  test('parked tasks stay parked regardless of date; done tasks dropped', () => {
    const r = splitTasks([mk('p', 'backlog', '2027-06-01'), mk('x', 'done', '2026-12-18')], TODAY);
    expect(r.parked.map(t => t.id)).toEqual(['p']);
    expect(r.open).toEqual([]);
    expect(r.future).toEqual([]);
  });

  test('timestamp due dates use the date part; year/DST boundaries', () => {
    const r = splitTasks([mk('a', 'pending', '2027-01-03T23:30:00-05:00'), mk('b', 'pending', '2027-01-02')], '2026-12-26');
    expect(r.future.map(t => t.id)).toEqual(['a']);
    expect(r.open.map(t => t.id)).toEqual(['b']);
    const dst = splitTasks([mk('c', 'pending', '2027-03-14'), mk('d', 'pending', '2027-03-15')], '2027-03-07');
    expect(dst.open.map(t => t.id)).toEqual(['c']);
    expect(dst.future.map(t => t.id)).toEqual(['d']);
  });
});
