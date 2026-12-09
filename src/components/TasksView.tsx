import { useState } from "react";
import { Check, Circle, ListTodo, Pencil, Plus, Trash2, X } from "lucide-react";
import type { FormEvent } from "react";
import type { Task } from "../domain/tasks";
import "./TasksView.css";

const taskCardColors = ["amber", "blue", "violet", "green"] as const;

function formatUpdatedAt(timestamp: number) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
  }).format(timestamp);
}

function TaskCard({
  task,
  color,
  onToggle,
  onRemove,
  onEdit,
}: {
  task: Task;
  color: (typeof taskCardColors)[number];
  onToggle: (task: Task) => void;
  onRemove: (id: string) => void;
  onEdit: (task: Task) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes);
  const [saving, setSaving] = useState(false);

  const saveEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle || saving) return;

    setSaving(true);
    const saved = await onEdit({ ...task, title: trimmedTitle, notes: notes.trim() });
    setSaving(false);
    if (saved) setEditing(false);
  };

  return (
    <article className={`task-card task-card--${color}`}>
      {editing ? (
        <form className="flex h-full flex-col" onSubmit={(event) => void saveEdit(event)}>
          <label className="sr-only" htmlFor={`task-title-${task.id}`}>Task title</label>
          <input
            autoFocus
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
            id={`task-title-${task.id}`}
            onChange={(event) => setTitle(event.currentTarget.value)}
            value={title}
          />
          <label className="sr-only" htmlFor={`task-notes-${task.id}`}>Task notes</label>
          <textarea
            className="mt-2 min-h-20 w-full flex-1 resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
            id={`task-notes-${task.id}`}
            onChange={(event) => setNotes(event.currentTarget.value)}
            placeholder="Add a note"
            value={notes}
          />
          <div className="mt-3 flex justify-end gap-2">
            <button
              aria-label="Cancel editing task"
              className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100"
              disabled={saving}
              onClick={() => setEditing(false)}
              type="button"
            >
              <X size={15} />
            </button>
            <button
              className="inline-flex items-center gap-1.5 rounded-lg bg-black px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
              disabled={!title.trim() || saving}
              type="submit"
            >
              <Check size={14} /> {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="task-card__icon flex size-8 shrink-0 items-center justify-center rounded-lg">
              <ListTodo size={18} />
            </div>
            <div className="flex items-center gap-1">
              <button
                aria-label={`Edit ${task.title}`}
                className="task-card__muted rounded-lg p-2 transition hover:bg-black/5"
                onClick={() => setEditing(true)}
                type="button"
              >
                <Pencil size={14} />
              </button>
              <button
                aria-label={`Remove ${task.title}`}
                className="task-card__muted rounded-lg p-2 transition hover:bg-black/5"
                onClick={() => onRemove(task.id)}
                type="button"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
          <h3 className={`mt-4 text-base font-semibold leading-snug ${task.completed ? "line-through opacity-60" : ""}`}>
            {task.title}
          </h3>
          {task.notes && (
            <p className="task-card__muted mt-2 line-clamp-3 whitespace-pre-wrap text-xs leading-5">
              {task.notes}
            </p>
          )}
          <div className="mt-auto flex items-center justify-between gap-3 pt-5">
            <button
              aria-label={task.completed ? `Reopen ${task.title}` : `Complete ${task.title}`}
              className="inline-flex min-w-0 items-center gap-2 text-xs font-medium"
              onClick={() => onToggle(task)}
              type="button"
            >
              {task.completed ? <Check size={16} /> : <Circle size={16} />}
              <span>{task.completed ? "Completed" : "In progress"}</span>
            </button>
            <time className="task-card__muted shrink-0 text-[10px]" dateTime={new Date(task.updatedAt).toISOString()}>
              {formatUpdatedAt(task.updatedAt)}
            </time>
          </div>
        </>
      )}
    </article>
  );
}

export function TasksView({
  tasks,
  title,
  notes,
  loading,
  onTitleChange,
  onNotesChange,
  onAddTask,
  onToggleTask,
  onRemoveTask,
  onEditTask,
}: {
  tasks: Task[];
  title: string;
  notes: string;
  loading: boolean;
  onTitleChange: (value: string) => void;
  onNotesChange: (value: string) => void;
  onAddTask: (event: FormEvent<HTMLFormElement>) => void;
  onToggleTask: (task: Task) => void;
  onRemoveTask: (id: string) => void;
  onEditTask: (task: Task) => Promise<boolean>;
}) {
  const [addOpen, setAddOpen] = useState(false);
  const openCount = tasks.filter((task) => !task.completed).length;
  const doneCount = tasks.length - openCount;
  const completionRate = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">Your tasks</h2>
            <p className="mt-1 text-xs text-slate-500">A little progress, one task at a time.</p>
          </div>
          <button
            aria-expanded={addOpen}
            className="inline-flex items-center gap-2 rounded-xl bg-black px-3.5 py-2.5 text-xs font-semibold text-white transition hover:opacity-90"
            onClick={() => setAddOpen((open) => !open)}
            type="button"
          >
            {addOpen ? <X size={15} /> : <Plus size={15} />}
            {addOpen ? "Close" : "Add task"}
          </button>
        </div>

        {addOpen && (
          <form
            className="mb-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
            onSubmit={onAddTask}
          >
            <label className="sr-only" htmlFor="new-task-title">Task title</label>
            <input
              autoFocus
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
              id="new-task-title"
              onChange={(event) => onTitleChange(event.currentTarget.value)}
              placeholder="What needs doing?"
              value={title}
            />
            <label className="sr-only" htmlFor="new-task-notes">Task notes</label>
            <textarea
              className="mt-3 min-h-20 w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
              id="new-task-notes"
              onChange={(event) => onNotesChange(event.currentTarget.value)}
              placeholder="Add a note (optional)"
              value={notes}
            />
            <button
              className="mt-3 inline-flex items-center gap-2 rounded-xl bg-black px-4 py-2.5 text-xs font-semibold text-white hover:opacity-90"
              type="submit"
            >
              <Plus size={15} /> Add to tasks
            </button>
          </form>
        )}

        {tasks.length ? (
          <div className="grid gap-3.5 sm:grid-cols-2">
            {tasks.map((task, index) => (
              <TaskCard
                color={taskCardColors[index % taskCardColors.length]}
                key={task.id}
                onEdit={onEditTask}
                onRemove={onRemoveTask}
                onToggle={onToggleTask}
                task={task}
              />
            ))}
          </div>
        ) : (
          <div className="flex min-h-52 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-10 text-center">
            <div className="flex size-11 items-center justify-center rounded-xl bg-gray-100 text-black">
              <ListTodo size={20} />
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-800">
              {loading ? "Loading your tasks…" : "A fresh start"}
            </p>
            <p className="mt-1 max-w-xs text-xs leading-5 text-slate-500">
              {loading ? "Your saved tasks will appear here." : "Add your first task and make space for what matters."}
            </p>
          </div>
        )}
      </section>

      <aside className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-4 py-4">
          <h2 className="text-sm font-semibold text-slate-900">Attention</h2>
          <p className="mt-1 text-xs text-slate-500">Your progress at a glance</p>
        </div>
        <div className="divide-y divide-slate-100">
          <div className="flex items-center justify-between gap-3 px-4 py-4">
            <div>
              <p className="text-xs font-medium text-slate-700">In progress</p>
              <p className="mt-1 text-[10px] text-slate-400">Tasks still on your list</p>
            </div>
            <span className="text-2xl font-semibold tracking-tight text-violet-600">{openCount}</span>
          </div>
          <div className="flex items-center justify-between gap-3 px-4 py-4">
            <div>
              <p className="text-xs font-medium text-slate-700">Completed</p>
              <p className="mt-1 text-[10px] text-slate-400">Tasks you have finished</p>
            </div>
            <span className="text-2xl font-semibold tracking-tight text-emerald-600">{doneCount}</span>
          </div>
          <div className="px-4 py-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-700">Completion rate</p>
                <p className="mt-1 text-[10px] text-slate-400">Of all your saved tasks</p>
              </div>
              <span className="text-2xl font-semibold tracking-tight text-slate-900">{completionRate}%</span>
            </div>
            <div
              aria-label={`${completionRate}% of tasks completed`}
              className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-valuemax={100}
              aria-valuemin={0}
              aria-valuenow={completionRate}
            >
              <div className="h-full rounded-full bg-black transition-all" style={{ width: `${completionRate}%` }} />
            </div>
          </div>
        </div>
        <div className="border-t border-slate-100 bg-slate-50 px-4 py-3">
          <p className="text-[11px] leading-5 text-slate-500">
            Your tasks stay private and are saved on this device.
          </p>
        </div>
      </aside>
    </div>
  );
}
