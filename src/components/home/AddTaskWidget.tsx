import React, { useState } from 'react';
import {
  Card, CardContent, Box, TextField, IconButton, MenuItem, Select,
  Typography, Stack, Chip, Collapse,
} from '@mui/material';
import { Add, ExpandMore, ExpandLess } from '@mui/icons-material';
import { parseISO } from 'date-fns';
import { useTasks, Task } from '../../hooks/useTasks';
import { colorSystem } from '../../theme/designSystem';
import { etNow } from '../../lib/et';

const P_COLOR: Record<number, string> = {
  1: colorSystem.priority.high,
  2: colorSystem.priority.medium,
  3: colorSystem.priority.low,
};

const isOverdue = (t: Task): boolean =>
  !!(t.due_date && t.status !== 'completed' && parseISO(t.due_date) < etNow());

const TaskWidget: React.FC = () => {
  const { data: tasks, loading, addTask, completeTask } = useTasks();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<1 | 2 | 3>(2);
  const [adding, setAdding] = useState(false);

  const pending = tasks
    .filter(t => t.status === 'pending' || t.status === 'blocked')
    .sort((a, b) => (a.priority ?? 3) - (b.priority ?? 3));

  const handleAdd = async () => {
    if (!title.trim()) return;
    setAdding(true);
    await addTask({ title: title.trim(), priority });
    setTitle('');
    setPriority(2);
    setAdding(false);
  };

  if (loading) return null;

  return (
    <Card>
      <CardContent sx={{ pb: '12px !important', px: 2 }}>
        <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.5, fontSize: '0.68rem', display: 'block', mb: 1.25 }}>
          Tasks · {pending.length} open
        </Typography>

        <Stack spacing={0} sx={{ mb: 1.5, maxHeight: 340, overflowY: 'auto' }}>
          {pending.length === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ px: 1, py: 0.5 }}>All clear 🎉</Typography>
          )}
          {pending.map(t => {
            const over = isOverdue(t);
            const open = expanded === t.id;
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
                  <Chip
                    label={`P${t.priority ?? 3}`}
                    size="small"
                    sx={{
                      height: 18, minWidth: 28, fontSize: '0.65rem', fontWeight: 700,
                      bgcolor: `${P_COLOR[t.priority ?? 3]}22`,
                      color: P_COLOR[t.priority ?? 3],
                      border: `1px solid ${P_COLOR[t.priority ?? 3]}44`,
                      borderRadius: '4px',
                    }}
                  />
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

        <Box sx={{ pt: 1, borderTop: '1px solid rgba(255,255,255,0.05)' }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <Select
              value={priority}
              onChange={e => setPriority(e.target.value as 1 | 2 | 3)}
              size="small"
              sx={{ minWidth: 68, '& .MuiSelect-select': { py: '7px', fontSize: '0.8rem' } }}
            >
              <MenuItem value={1}>P1</MenuItem>
              <MenuItem value={2}>P2</MenuItem>
              <MenuItem value={3}>P3</MenuItem>
            </Select>
            <TextField
              value={title}
              onChange={e => setTitle(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleAdd(); }}
              placeholder="Add a task…"
              size="small"
              fullWidth
              sx={{ '& .MuiInputBase-input': { fontSize: '0.875rem' } }}
            />
            <IconButton onClick={handleAdd} disabled={!title.trim() || adding} size="small" color="primary">
              <Add />
            </IconButton>
          </Stack>
        </Box>
      </CardContent>
    </Card>
  );
};

export default TaskWidget;
