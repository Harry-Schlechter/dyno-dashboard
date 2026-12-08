import React, { useState } from 'react';
import { Card, CardContent, Box, IconButton, Typography, Stack } from '@mui/material';
import { Add } from '@mui/icons-material';
import { useTasks, Task } from '../../hooks/useTasks';
import TaskModal from '../tasks/TaskModal';
import TaskRow, { TaskGrid } from '../tasks/TaskRow';
import { C } from '../../tv/ui';

interface TaskWidgetProps {
  /** TV mode: every open task at once, 10-foot density, no add/edit/complete. */
  tv?: boolean;
}

const TaskWidget: React.FC<TaskWidgetProps> = ({ tv = false }) => {
  const { data: tasks, loading, addTask, updateTask, completeTask } = useTasks();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [completing, setCompleting] = useState<Set<string>>(new Set());

  const pending = tasks
    .filter(t => t.status === 'pending' || t.status === 'blocked')
    .sort((a, b) => (a.priority ?? 3) - (b.priority ?? 3));

  if (loading && tasks.length === 0) return null;

  const openAdd = () => { setEditing(null); setModalOpen(true); };
  const openEdit = (t: Task) => { setEditing(t); setModalOpen(true); };
  const closeModal = () => setModalOpen(false);

  const complete = async (id: string) => {
    setCompleting(s => new Set(s).add(id));
    const err = await completeTask(id);
    if (err) setCompleting(s => { const n = new Set(s); n.delete(id); return n; });
  };

  const heading = `Tasks · ${pending.length} open`;

  if (tv) {
    return (
      <Card>
        <CardContent sx={{ p: '12px 16px !important' }}>
          <Typography sx={{ color: C.dim, fontSize: 20, fontWeight: 600, letterSpacing: 2, textTransform: 'uppercase', mb: 0.75 }}>
            {heading}
          </Typography>
          {pending.length === 0 ? (
            <Typography sx={{ color: C.dim, fontSize: 26 }}>All clear 🎉</Typography>
          ) : (
            <TaskGrid count={pending.length}>
              {pending.map(t => <TaskRow key={t.id} task={t} density="tv" />)}
            </TaskGrid>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent sx={{ pb: '12px !important', px: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
          <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.5, fontSize: '0.68rem' }}>
            {heading}
          </Typography>
          <IconButton aria-label="Add task" onClick={openAdd} color="primary" sx={{ mr: -1 }}>
            <Add />
          </IconButton>
        </Box>

        <Stack spacing={0} sx={{ maxHeight: 340, overflowY: 'auto' }}>
          {pending.length === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ px: 1, py: 0.5 }}>All clear 🎉</Typography>
          )}
          {pending.map(t => (
            <TaskRow
              key={t.id}
              task={t}
              onClick={() => openEdit(t)}
              onComplete={() => complete(t.id)}
              completing={completing.has(t.id)}
            />
          ))}
        </Stack>
      </CardContent>

      <TaskModal
        open={modalOpen}
        task={editing}
        onClose={closeModal}
        onSaved={closeModal}
        addTask={addTask}
        updateTask={updateTask}
      />
    </Card>
  );
};

export default TaskWidget;
