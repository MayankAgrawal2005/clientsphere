'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, PhoneCall, Plus } from 'lucide-react';
import { notify } from '@/lib/notify';
import { ActivityType, formatKolkataDateTime, formatStatusLabel, TaskPriority, TaskStatus } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/Providers';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';
import { EmptyState } from '@/components/ui/state-views';

export default function TasksAndActivitiesPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [showActivityModal, setShowActivityModal] = useState(false);
  const [taskForm, setTaskForm] = useState({ title: '', dueAt: '', priority: TaskPriority.MEDIUM, description: '' });
  const [actForm, setActForm] = useState({ type: ActivityType.CALL, subject: '', description: '', outcome: 'CONNECTED' });

  const { data: tasksRes, isLoading: loadingTasks } = useQuery({
    queryKey: ['tasks', user?.organizationId, user?.id],
    queryFn: () => apiFetch('/tasks'),
  });
  const { data: actRes, isLoading: loadingActs } = useQuery({
    queryKey: ['activities', user?.organizationId, user?.id],
    queryFn: () => apiFetch('/activities'),
  });

  const createTaskMut = useMutation({
    mutationFn: () =>
      apiFetch('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: taskForm.title,
          description: taskForm.description || null,
          dueAt: new Date(taskForm.dueAt).toISOString(),
          priority: taskForm.priority,
        }),
      }),
    onSuccess: () => {
      notify.success('Follow-up task scheduled');
      setShowTaskModal(false);
      setTaskForm({ title: '', dueAt: '', priority: TaskPriority.MEDIUM, description: '' });
      qc.invalidateQueries({ queryKey: ['tasks'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (e: any) => notify.error(e.message),
  });

  const completeTaskMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify({ status: TaskStatus.COMPLETED }) }),
    onSuccess: () => {
      notify.success('Task completed');
      qc.invalidateQueries({ queryKey: ['tasks'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
  });

  const logActivityMut = useMutation({
    mutationFn: () =>
      apiFetch('/activities', {
        method: 'POST',
        body: JSON.stringify(actForm),
      }),
    onSuccess: () => {
      notify.success('Interaction logged');
      setShowActivityModal(false);
      setActForm({ type: ActivityType.CALL, subject: '', description: '', outcome: 'CONNECTED' });
      qc.invalidateQueries({ queryKey: ['activities'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (e: any) => notify.error(e.message),
  });

  const tasks = tasksRes?.data || [];
  const activities = actRes?.data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Tasks &amp; Follow-ups</h1>
          <p className="text-sm text-[var(--cs-text-muted)]">Schedule customer follow-ups, manage deadlines, and log calls or meetings.</p>
        </div>
        <div className="flex gap-3">
          <button onClick={() => setShowActivityModal(true)} className="cs-btn-secondary text-xs">
            <PhoneCall className="h-3.5 w-3.5" /> Log Call / Note
          </button>
          <PearlButton onClick={() => setShowTaskModal(true)} variant="violet">
            <Plus className="h-4 w-4" /> Schedule Follow-up
          </PearlButton>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="cs-card rounded-2xl p-6 space-y-3">
          <h2 className="text-sm font-bold flex items-center gap-2"><Clock className="h-4 w-4 text-[var(--cs-accent)]" /> Tasks &amp; Deadlines</h2>
          {loadingTasks ? (
            <div className="py-8 flex justify-center"><NeumorphicLoader label="Loading tasks..." /></div>
          ) : tasks.length === 0 ? (
            <EmptyState title="No tasks scheduled." description="Create a follow-up task to stay on top of customer commitments." />
          ) : (
            tasks.map((t: any) => {
              const overdue = t.status !== 'COMPLETED' && new Date(t.dueAt) < new Date();
              return (
                <div key={t.id} className="cs-card-sm rounded-xl p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-sm">{t.title}</div>
                    <div className={`text-xs mt-0.5 ${overdue ? 'text-rose-500 font-semibold' : 'text-[var(--cs-text-muted)]'}`}>
                      {overdue ? 'Overdue · ' : 'Due '} {formatKolkataDateTime(t.dueAt)} · {formatStatusLabel(t.priority)}
                    </div>
                  </div>
                  {t.status !== 'COMPLETED' ? (
                    <button onClick={() => completeTaskMut.mutate(t.id)} className="cs-btn-secondary px-3 py-1 text-xs">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Complete
                    </button>
                  ) : (
                    <span className="cs-inset rounded-full px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      Completed
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="cs-card rounded-2xl p-6 space-y-3">
          <h2 className="text-sm font-bold flex items-center gap-2"><PhoneCall className="h-4 w-4 text-emerald-500" /> Activity Timeline</h2>
          {loadingActs ? (
            <div className="py-8 flex justify-center"><NeumorphicLoader label="Loading activities..." /></div>
          ) : activities.length === 0 ? (
            <EmptyState title="No interactions logged yet." />
          ) : (
            activities.map((a: any) => (
              <div key={a.id} className="cs-inset rounded-xl p-3.5 text-xs">
                <div className="flex justify-between">
                  <span className="font-bold">{a.subject}</span>
                  <span className="text-[var(--cs-text-muted)]">{formatStatusLabel(a.type)}</span>
                </div>
                {a.description && <p className="text-[var(--cs-text-muted)] mt-1">{a.description}</p>}
                <div className="text-[11px] text-[var(--cs-text-muted)] mt-1">{formatKolkataDateTime(a.occurredAt)}</div>
              </div>
            ))
          )}
        </div>
      </div>

      {showTaskModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="text-lg font-bold">Schedule Follow-up Task</h3>
            <div>
              <label className="block text-xs font-semibold mb-1">Task Title *</label>
              <input value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} placeholder="Call customer to review proposal" className="cs-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Due Date &amp; Time *</label>
              <input type="datetime-local" value={taskForm.dueAt} onChange={(e) => setTaskForm({ ...taskForm, dueAt: e.target.value })} className="cs-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Priority</label>
              <select value={taskForm.priority} onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value as TaskPriority })} className="cs-input">
                <option value={TaskPriority.LOW}>Low</option>
                <option value={TaskPriority.MEDIUM}>Medium</option>
                <option value={TaskPriority.HIGH}>High</option>
                <option value={TaskPriority.URGENT}>Urgent</option>
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowTaskModal(false)} className="cs-btn-secondary">Cancel</button>
              <PearlButton onClick={() => createTaskMut.mutate()} disabled={!taskForm.title || !taskForm.dueAt} loading={createTaskMut.isPending} variant="violet">
                Save Task
              </PearlButton>
            </div>
          </div>
        </div>
      )}

      {showActivityModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="text-lg font-bold">Log Customer Interaction</h3>
            <div>
              <label className="block text-xs font-semibold mb-1">Type</label>
              <select value={actForm.type} onChange={(e) => setActForm({ ...actForm, type: e.target.value as ActivityType })} className="cs-input">
                <option value={ActivityType.CALL}>Call</option>
                <option value={ActivityType.MEETING}>Meeting</option>
                <option value={ActivityType.EMAIL}>Email</option>
                <option value={ActivityType.NOTE}>Note</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Subject *</label>
              <input value={actForm.subject} onChange={(e) => setActForm({ ...actForm, subject: e.target.value })} placeholder="Discovery call summary" className="cs-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Notes</label>
              <textarea rows={3} value={actForm.description} onChange={(e) => setActForm({ ...actForm, description: e.target.value })} className="cs-input" />
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowActivityModal(false)} className="cs-btn-secondary">Cancel</button>
              <PearlButton onClick={() => logActivityMut.mutate()} disabled={!actForm.subject} loading={logActivityMut.isPending} variant="emerald">
                Log Interaction
              </PearlButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
