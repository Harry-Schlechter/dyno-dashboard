import React, { useState } from 'react';
import {
  Card, CardContent, Box, TextField, IconButton,
  MenuItem, Select, Typography, Stack,
} from '@mui/material';
import { Add, CheckCircleOutline } from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useTasks } from '../../hooks/useTasks';

const AddTaskWidget: React.FC = () => {
  const { addTask } = useTasks();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<1 | 2 | 3>(2);
  const [adding, setAdding] = useState(false);

  const handleAdd = async () => {
    if (!title.trim()) return;
    setAdding(true);
    await addTask({ title: title.trim(), priority });
    setTitle('');
    setPriority(2);
    setAdding(false);
  };

  return (
    <Card>
      <CardContent sx={{ py: '12px !important', px: 2 }}>
        <Stack direction="row" alignItems="center" mb={1.25}>
          <CheckCircleOutline sx={{ fontSize: 15, color: 'text.secondary', mr: 0.75 }} />
          <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.5, lineHeight: 1, fontSize: '0.68rem' }}>
            Quick task
          </Typography>
          <Typography
            variant="caption"
            onClick={() => navigate('/tasks')}
            sx={{ ml: 'auto', color: 'primary.main', cursor: 'pointer', '&:hover': { opacity: 0.8 } }}
          >
            All tasks →
          </Typography>
        </Stack>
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
      </CardContent>
    </Card>
  );
};

export default AddTaskWidget;
