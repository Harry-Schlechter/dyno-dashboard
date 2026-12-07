import { useCallback } from 'react';
import { useSupabase } from './useSupabase';
import { supabase, USER_ID } from '../lib/supabase';

export interface Task {
  id: string;
  title: string;
  description: string;
  status: 'pending' | 'blocked' | 'completed' | 'cancelled';
  assignee: 'dyno' | 'harry';
  detail_path: string | null;
  priority: 1 | 2 | 3;
  due_date: string | null;
  tags: string[];
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export const useTasks = () => {
  const result = useSupabase<Task>({
    table: 'tasks',
    order: { column: 'due_date', ascending: true },
  });

  const completeTask = useCallback(async (id: string) => {
    const { error } = await supabase
      .from('tasks')
      .update({ status: 'completed', completed_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', USER_ID);
    if (!error) result.refetch();
    return error;
  }, [result.refetch]);

  const addTask = useCallback(async (input: {
    title: string;
    priority?: 1 | 2 | 3;
    due_date?: string | null;
  }) => {
    const { error } = await supabase.from('tasks').insert({
      user_id: USER_ID,
      title: input.title.trim(),
      status: 'pending',
      priority: input.priority ?? 2,
      due_date: input.due_date ?? null,
    });
    if (!error) result.refetch();
    return error;
  }, [result.refetch]);

  return { ...result, completeTask, addTask };
};
