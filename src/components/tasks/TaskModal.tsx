import React, { useEffect, useState } from 'react';
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, TextField,
  MenuItem, Stack, ToggleButton, ToggleButtonGroup, Typography, Alert,
  useMediaQuery, useTheme,
} from '@mui/material';
import { Check } from '@mui/icons-material';
import { Task, TaskPatch } from '../../hooks/useTasks';

type Assignee = 'harry' | 'dyno';
type Priority = 1 | 2 | 3;
type Status = Task['status'];

interface AddInput {
  title: string;
  priority: Priority;
  due_date: string | null;
  assignee: Assignee;
  description: string | null;
}

interface TaskModalProps {
  open: boolean;
  task?: Task | null;
  onClose: () => void;
  onSaved: () => void;
  addTask: (input: AddInput) => Promise<{ message: string } | null | undefined>;
  updateTask: (id: string, patch: TaskPatch) => Promise<{ message: string } | null | undefined>;
}

const TaskModal: React.FC<TaskModalProps> = ({ open, task, onClose, onSaved, addTask, updateTask }) => {
  const isEdit = !!task;
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState<Assignee>('harry');
  const [priority, setPriority] = useState<Priority>(2);
  const [dueDate, setDueDate] = useState('');
  const [status, setStatus] = useState<Status>('pending');
  const [details, setDetails] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(task?.title ?? '');
    setAssignee(task?.assignee ?? 'harry');
    setPriority(task?.priority ?? 2);
    setDueDate(task?.due_date ?? '');
    setStatus(task?.status ?? 'pending');
    setDetails(task?.description ?? '');
    setError(null);
    setSaving(false);
  }, [open, task]);

  const canSubmit = title.trim().length > 0 && !saving;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    setError(null);
    let err;
    if (task) {
      const patch: TaskPatch = {
        title: title.trim(),
        priority,
        due_date: dueDate || null,
        status,
        description: details.trim() || null,
      };
      if (status !== task.status) {
        patch.completed_at = status === 'completed' ? new Date().toISOString() : null;
      }
      err = await updateTask(task.id, patch);
    } else {
      err = await addTask({
        title: title.trim(),
        assignee,
        priority,
        due_date: dueDate || null,
        description: details.trim() || null,
      });
    }
    setSaving(false);
    if (err) {
      setError(err.message || 'Failed to save task');
      return;
    }
    onSaved();
  };

  const runAction = async (patch: TaskPatch) => {
    if (!task || saving) return;
    setSaving(true);
    setError(null);
    const err = await updateTask(task.id, patch);
    setSaving(false);
    if (err) {
      setError(err.message || 'Failed to update task');
      return;
    }
    onSaved();
  };

  const markComplete = () => runAction({ status: 'completed', completed_at: new Date().toISOString() });
  const assignTo = (a: Assignee) => runAction({ assignee: a });

  const assignSx = (current: boolean) => ({
    textTransform: 'none', minHeight: 40, flex: '1 1 auto',
    ...(current && { '&.Mui-disabled': { bgcolor: 'primary.main', color: 'primary.contrastText', opacity: 0.6 } }),
  } as const);

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="sm" fullScreen={fullScreen}>
      <DialogTitle sx={{ fontWeight: 700 }}>{isEdit ? 'Edit task' : 'Add task'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {isEdit && (
            <Stack direction="row" useFlexGap flexWrap="wrap" spacing={1}>
              <Button
                variant="outlined"
                color="success"
                onClick={markComplete}
                disabled={saving}
                sx={{ textTransform: 'none', minHeight: 40, flex: '1 1 auto' }}
              >
                Mark complete
              </Button>
              {(['dyno', 'harry'] as const).map(a => {
                const current = task?.assignee === a;
                return (
                  <Button
                    key={a}
                    variant={current ? 'contained' : 'outlined'}
                    onClick={() => assignTo(a)}
                    disabled={saving || current}
                    aria-pressed={current}
                    startIcon={current ? <Check /> : undefined}
                    sx={assignSx(current)}
                  >
                    Assign to {a === 'dyno' ? 'Dyno' : 'Harry'}
                  </Button>
                );
              })}
            </Stack>
          )}
          <TextField
            label="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSubmit(); } }}
            autoFocus={!isEdit}
            required
            fullWidth
          />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            {!isEdit && <Stack spacing={0.5} sx={{ flex: 1 }}>
              <Typography variant="caption" color="text.secondary">Assignee</Typography>
              <ToggleButtonGroup
                value={assignee}
                exclusive
                size="small"
                fullWidth
                onChange={(_, v) => v && setAssignee(v)}
              >
                <ToggleButton value="harry">Harry</ToggleButton>
                <ToggleButton value="dyno">Dyno</ToggleButton>
              </ToggleButtonGroup>
            </Stack>}
            <TextField
              select
              label="Priority"
              value={priority}
              onChange={(e) => setPriority(Number(e.target.value) as Priority)}
              fullWidth
              sx={{ flex: 1 }}
            >
              <MenuItem value={1}>High</MenuItem>
              <MenuItem value={2}>Medium</MenuItem>
              <MenuItem value={3}>Low</MenuItem>
            </TextField>
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              type="date"
              label="Due date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              InputLabelProps={{ shrink: true }}
              fullWidth
              sx={{ flex: 1, '& input': { minHeight: '1.4375em' } }}
            />
            {isEdit && (
              <TextField
                select
                label="Status"
                value={status}
                onChange={(e) => setStatus(e.target.value as Status)}
                fullWidth
                sx={{ flex: 1 }}
              >
                <MenuItem value="pending">Pending</MenuItem>
                <MenuItem value="blocked">Blocked</MenuItem>
                <MenuItem value="backlog">Backlog</MenuItem>
                <MenuItem value="completed">Completed</MenuItem>
                <MenuItem value="cancelled">Cancelled</MenuItem>
                <MenuItem value="archived">Archived</MenuItem>
              </TextField>
            )}
          </Stack>
          <TextField
            label="Details"
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            multiline
            minRows={3}
            maxRows={10}
            fullWidth
          />
          {task?.detail_path && (
            <Typography variant="caption" color="text.secondary" sx={{ opacity: 0.7 }}>
              {task.detail_path}
            </Typography>
          )}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={saving} sx={{ textTransform: 'none' }}>Cancel</Button>
        <Button variant="contained" onClick={handleSubmit} disabled={!canSubmit} sx={{ textTransform: 'none' }}>
          {isEdit ? 'Save' : 'Add'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default TaskModal;
