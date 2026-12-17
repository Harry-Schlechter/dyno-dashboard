import React from 'react';
import { Box, Checkbox, Chip, Typography } from '@mui/material';
import { CheckBoxOutlineBlank } from '@mui/icons-material';
import { parseISO, format } from 'date-fns';
import { Task } from '../../hooks/useTasks';
import { colorSystem } from '../../theme/designSystem';
import { etToday } from '../../lib/et';
import { C } from '../../tv/ui';

export type TaskRowData = Pick<Task, 'id' | 'title' | 'status' | 'priority' | 'due_date' | 'assignee'>;

export type TaskRowDensity = 'default' | 'tv';

const P_COLOR: Record<number, string> = {
  1: colorSystem.priority.high,
  2: colorSystem.priority.medium,
  3: colorSystem.priority.low,
};

const OVERDUE = '#FF5722';
const TODAY = '#FFC107';
const BLOCKED = '#F44336';
const DYNO = '#6ea8ff';
const NEUTRAL_BG = 'rgba(255,255,255,0.07)';

export type DueState = 'overdue' | 'today' | 'later';

/** Calendar-day comparison against today's Eastern date; a task due today is 'today', never 'overdue'. */
export const dueState = (due: string): DueState => {
  const today = etToday();
  if (due < today) return 'overdue';
  if (due === today) return 'today';
  return 'later';
};

/** Number of columns used when listing every task at once (TV layouts). Order is fill-down-then-across. */
export const taskColumns = (n: number): 1 | 2 => (n > 10 ? 2 : 1);

export const TaskGrid: React.FC<{ count: number; children: React.ReactNode }> = ({ count, children }) => {
  const cols = taskColumns(count);
  return (
    <div style={{
      display: 'grid', gridAutoFlow: 'column',
      gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
      gridTemplateRows: `repeat(${Math.max(1, Math.ceil(count / cols))}, auto)`,
      columnGap: 20, rowGap: 4,
    }}>
      {children}
    </div>
  );
};

interface TaskRowProps {
  task: TaskRowData;
  density?: TaskRowDensity;
  onClick?: () => void;
  /** When set, a real checkbox is shown; otherwise a non-interactive checkbox glyph. */
  onComplete?: () => void;
  completing?: boolean;
  focused?: boolean;
  /** Optional trailing controls (e.g. quick actions); clicks do not open the row. */
  actions?: React.ReactNode;
}

const TaskRow: React.FC<TaskRowProps> = ({ task, density = 'default', onClick, onComplete, completing = false, focused = false, actions }) => {
  const tv = density === 'tv';
  const pColor = P_COLOR[task.priority ?? 3];
  const due = task.due_date ? dueState(task.due_date) : null;

  const chipSx = tv
    ? { height: 26, fontSize: 17, fontWeight: 700, borderRadius: '7px', '& .MuiChip-label': { px: 1 } }
    : { height: 18, fontSize: '0.65rem', fontWeight: 600, borderRadius: '4px', '& .MuiChip-label': { px: 0.75 } };

  const dueColor = due === 'overdue' ? OVERDUE : due === 'today' ? TODAY : undefined;

  return (
    <Box
      data-task-id={task.id}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
      sx={tv ? {
        display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0, flexWrap: 'nowrap',
        px: 1.25, minHeight: 38, borderRadius: '10px', boxSizing: 'border-box',
        bgcolor: focused ? C.panel2 : C.panel,
        border: `3px solid ${focused ? C.accent : 'transparent'}`,
      } : {
        display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0, flexWrap: 'nowrap',
        minHeight: 40, px: 0.5, borderRadius: 1.5,
        cursor: onClick ? 'pointer' : 'default',
        opacity: completing ? 0.5 : 1,
        '&:hover': onClick ? { bgcolor: 'rgba(255,255,255,0.04)' } : undefined,
      }}
    >
      {onComplete ? (
        <Checkbox
          size="small"
          checked={completing}
          disabled={completing}
          inputProps={{ 'aria-label': `Mark "${task.title}" complete` }}
          onClick={(e) => e.stopPropagation()}
          onChange={() => onComplete()}
          sx={{ p: 0.75, flexShrink: 0, color: 'text.secondary' }}
        />
      ) : (
        <CheckBoxOutlineBlank sx={{ fontSize: tv ? 28 : 20, color: tv ? C.dim : 'text.secondary', flexShrink: 0 }} />
      )}

      <Chip
        label={`P${task.priority ?? 3}`}
        size="small"
        sx={{
          ...chipSx, flexShrink: 0, minWidth: tv ? 40 : 26,
          bgcolor: `${pColor}22`, color: pColor, border: `1px solid ${pColor}55`,
        }}
      />

      <Typography
        noWrap
        sx={{
          flex: 1, minWidth: 0, fontWeight: 500, color: tv ? C.text : 'text.primary',
          fontSize: tv ? 24 : '0.875rem', lineHeight: tv ? 1.25 : 1.43,
        }}
      >
        {task.title}
      </Typography>

      <Chip
        label={task.assignee === 'dyno' ? 'Dyno' : 'Harry'}
        size="small"
        sx={{
          ...chipSx, flexShrink: 0,
          bgcolor: task.assignee === 'dyno' ? 'rgba(110,168,255,0.16)' : NEUTRAL_BG,
          color: task.assignee === 'dyno' ? DYNO : tv ? C.dim : 'text.secondary',
        }}
      />

      {task.due_date && (
        <Chip
          label={format(parseISO(task.due_date), 'MMM d')}
          size="small"
          sx={{
            ...chipSx, flexShrink: 0,
            bgcolor: dueColor ? `${dueColor}26` : NEUTRAL_BG,
            color: dueColor ?? (tv ? C.dim : 'text.secondary'),
          }}
        />
      )}

      {task.status === 'blocked' && (
        <Chip
          label="Blocked"
          size="small"
          sx={{ ...chipSx, flexShrink: 0, bgcolor: `${BLOCKED}26`, color: BLOCKED }}
        />
      )}

      {task.status === 'backlog' && (
        <Chip
          label="Backlog"
          size="small"
          sx={{ ...chipSx, flexShrink: 0, bgcolor: NEUTRAL_BG, color: tv ? C.dim : 'text.secondary' }}
        />
      )}

      {actions && (
        <Box onClick={(e) => e.stopPropagation()} sx={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
          {actions}
        </Box>
      )}
    </Box>
  );
};

export default TaskRow;
