import React, { useState } from 'react';
import {
  Card, CardContent, Box, IconButton, Button, Typography, Stack, Chip, Collapse,
} from '@mui/material';
import { Add, ExpandMore, ExpandLess, CheckCircleOutline } from '@mui/icons-material';
import { parseISO, format } from 'date-fns';
import { useTasks, Task } from '../../hooks/useTasks';
import TaskModal from '../tasks/TaskModal';
import { colorSystem } from '../../theme/designSystem';
import { etNow } from '../../lib/et';

const P_COLOR: Record<number, string> = {
  1: colorSystem.priority.high,
  2: colorSystem.priority.medium,
  3: colorSystem.priority.low,
};

const isOverdue = (t: Task): boolean =>
  !!(t.due_date && t.status !== 'completed' && parseISO(t.due_date) < etNow());

const chipSx = { height: 18, fontSize: '0.65rem', fontWeight: 600, borderRadius: '4px' } as const;

interface TaskWidgetProps {
  readOnly?: boolean;
}

const TaskWidget: React.FC<TaskWidgetProps> = ({ readOnly = false }) => {
  const { data: tasks, loading, addTask, updateTask, completeTask } = useTasks();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);

  const pending = tasks
    .filter(t => t.status === 'pending' || t.status === 'blocked')
    .sort((a, b) => (a.priority ?? 3) - (b.priority ?? 3));

  if (loading && tasks.length === 0) return null;

  const openAdd = () => { setEditing(null); setModalOpen(true); };
  const openEdit = (t: Task) => { setEditing(t); setModalOpen(true); };
  const closeModal = () => setModalOpen(false);

  return (
    <Card>
      <CardContent sx={{ pb: '12px !important', px: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.25 }}>
          <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.5, fontSize: '0.68rem' }}>
            Tasks · {pending.length} open
          </Typography>
          {!readOnly && (
            <Button
              size="small"
              startIcon={<Add />}
              onClick={openAdd}
              sx={{ textTransform: 'none', minHeight: 32 }}
            >
              Add
            </Button>
          )}
        </Box>

        <Stack spacing={0} sx={{ maxHeight: 340, overflowY: 'auto' }}>
          {pending.length === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ px: 1, py: 0.5 }}>All clear 🎉</Typography>
          )}
          {pending.map(t => {
            const over = isOverdue(t);
            const open = readOnly && expanded === t.id;
            const pColor = P_COLOR[t.priority ?? 3];
            const priorityChip = (
              <Chip
                label={`P${t.priority ?? 3}`}
                size="small"
                sx={{
                  ...chipSx, minWidth: 28, fontWeight: 700,
                  bgcolor: `${pColor}22`, color: pColor, border: `1px solid ${pColor}44`,
                }}
              />
            );

            if (!readOnly) {
              return (
                <Box
                  key={t.id}
                  onClick={() => openEdit(t)}
                  sx={{
                    display: 'flex', alignItems: 'center', gap: 1, cursor: 'pointer',
                    py: 0.75, px: 1, borderRadius: 1.5,
                    '&:hover': { bgcolor: 'rgba(255,255,255,0.04)' },
                  }}
                >
                  {priorityChip}
                  <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1, rowGap: 0.5 }}>
                    <Typography
                      variant="body2"
                      noWrap
                      sx={{ flex: '1 1 140px', minWidth: 0, fontWeight: 500, color: over ? '#FF9800' : 'text.primary' }}
                    >
                      {t.title}
                    </Typography>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center' }}>
                      <Chip
                        label={t.assignee === 'dyno' ? 'Dyno' : 'Harry'}
                        size="small"
                        sx={{ ...chipSx, bgcolor: 'rgba(255,255,255,0.06)', color: 'text.secondary' }}
                      />
                      {t.due_date && (
                        <Chip
                          label={format(parseISO(t.due_date), 'MMM d')}
                          size="small"
                          sx={{
                            ...chipSx,
                            bgcolor: over ? 'rgba(255,152,0,0.15)' : 'rgba(255,255,255,0.06)',
                            color: over ? '#FF9800' : 'text.secondary',
                          }}
                        />
                      )}
                      {t.status === 'blocked' && (
                        <Chip
                          label="Blocked"
                          size="small"
                          sx={{ ...chipSx, bgcolor: 'rgba(244,67,54,0.15)', color: '#F44336' }}
                        />
                      )}
                    </Box>
                  </Box>
                  <IconButton
                    size="small"
                    aria-label="Mark complete"
                    onClick={e => { e.stopPropagation(); completeTask(t.id); }}
                    sx={{ color: '#4CAF50', flexShrink: 0 }}
                  >
                    <CheckCircleOutline fontSize="small" />
                  </IconButton>
                </Box>
              );
            }

            return (
              <Box key={t.id}>
                <Box
                  onClick={() => setExpanded(open ? null : t.id)}
                  sx={{
                    display: 'flex', alignItems: 'center', gap: 1, cursor: 'pointer',
                    py: 0.75, px: 1, borderRadius: 1.5,
                    '&:hover': { bgcolor: 'rgba(255,255,255,0.04)' },
                    bgcolor: open ? 'rgba(255,255,255,0.03)' : 'transparent',
                  }}
                >
                  {priorityChip}
                  <Typography
                    variant="body2"
                    noWrap
                    sx={{ flex: 1, fontWeight: 500, color: over ? '#FF9800' : 'text.primary' }}
                  >
                    {t.title}
                  </Typography>
                  {over && (
                    <Typography variant="caption" sx={{ color: '#FF9800', whiteSpace: 'nowrap', fontSize: '0.65rem' }}>
                      overdue
                    </Typography>
                  )}
                  {open
                    ? <ExpandLess sx={{ fontSize: 15, color: 'text.secondary', flexShrink: 0 }} />
                    : <ExpandMore sx={{ fontSize: 15, color: 'text.secondary', flexShrink: 0 }} />
                  }
                </Box>
                <Collapse in={open}>
                  <Box sx={{ pl: 5.5, pr: 1, pb: 1 }}>
                    {t.description && (
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
                        {t.description}
                      </Typography>
                    )}
                    {t.due_date && (
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
                        Due: {t.due_date}
                      </Typography>
                    )}
                    <Chip
                      label="Mark complete"
                      size="small"
                      onClick={() => { completeTask(t.id); setExpanded(null); }}
                      sx={{
                        bgcolor: 'rgba(76,175,80,0.1)', color: '#4CAF50', cursor: 'pointer',
                        '&:hover': { bgcolor: 'rgba(76,175,80,0.2)' },
                      }}
                    />
                  </Box>
                </Collapse>
              </Box>
            );
          })}
        </Stack>
      </CardContent>

      {!readOnly && (
        <TaskModal
          open={modalOpen}
          task={editing}
          onClose={closeModal}
          onSaved={closeModal}
          addTask={addTask}
          updateTask={updateTask}
        />
      )}
    </Card>
  );
};

export default TaskWidget;
