import { Task } from '../hooks/useTasks';
import { etToday } from './et';

export const FUTURE_DAYS = 7;

export const splitTasks = (tasks: Task[], today = etToday()) => {
  const open: Task[] = [];
  const parked: Task[] = [];
  const future: Task[] = [];
  const todayDay = Date.parse(`${today}T00:00:00Z`);
  for (const task of tasks) {
    if (task.status === 'backlog') { parked.push(task); continue; }
    if (task.status !== 'pending' && task.status !== 'blocked') continue;
    if (task.due_date) {
      const dueDay = Date.parse(`${task.due_date.slice(0, 10)}T00:00:00Z`);
      if ((dueDay - todayDay) / 86400000 > FUTURE_DAYS) { future.push(task); continue; }
    }
    open.push(task);
  }
  return { open, parked, future };
};
