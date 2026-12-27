import React, { useMemo, useState } from 'react';
import {
  Cake,
  Calendar,
  CheckCircle2,
  Circle,
  Lock,
  Plus,
  Sparkles,
  Trash2,
  Unlock,
  Wallet,
} from 'lucide-react';
import { CalendarEvent, ExpenseItem, PrivateNoteItem, TaskItem } from '../types/viku';
import { decryptNoteText, encryptNoteText } from '../utils/cryptoVault';

interface PlannerPanelProps {
  tasks: TaskItem[];
  events: CalendarEvent[];
  expenses: ExpenseItem[];
  privateNotes: PrivateNoteItem[];
  onAddTask: (title: string, priority: 'low' | 'medium' | 'high', due?: string) => void;
  onToggleTask: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onAddEvent: (ev: Omit<CalendarEvent, 'id'>) => void;
  onDeleteEvent: (id: string) => void;
  onAddExpense: (exp: Omit<ExpenseItem, 'id'>) => void;
  onDeleteExpense: (id: string) => void;
  onAddPrivateNote: (note: PrivateNoteItem) => void;
  onDeletePrivateNote: (id: string) => void;
}

const EXPENSE_CATEGORIES: ExpenseItem['category'][] = [
  'Food',
  'Travel',
  'Bills',
  'Shopping',
  'Health',
  'Other',
];

export const PlannerPanel: React.FC<PlannerPanelProps> = ({
  tasks,
  events,
  expenses,
  privateNotes,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onAddEvent,
  onDeleteEvent,
  onAddExpense,
  onDeleteExpense,
  onAddPrivateNote,
  onDeletePrivateNote,
}) => {
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [taskDue, setTaskDue] = useState('');

  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [evTime, setEvTime] = useState('10:00');
  const [evKind, setEvKind] = useState<CalendarEvent['kind']>('event');

  const [expLabel, setExpLabel] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCat, setExpCat] = useState<ExpenseItem['category']>('Food');

  // Encrypted Private Notes state
  const [vaultTitle, setVaultTitle] = useState('');
  const [vaultBody, setVaultBody] = useState('');
  const [vaultPass, setVaultPass] = useState('');
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [unlockPasswords, setUnlockPasswords] = useState<Record<string, string>>({});
  const [unlockedText, setUnlockedText] = useState<Record<string, string>>({});

  const pendingCount = useMemo(() => tasks.filter((t) => !t.done).length, [tasks]);
  const totalSpend = useMemo(() => expenses.reduce((sum, e) => sum + e.amount, 0), [expenses]);
  const upcomingBirthdays = useMemo(
    () => events.filter((e) => e.kind === 'birthday').length,
    [events]
  );

  const categoryTotals = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of expenses) map[e.category] = (map[e.category] || 0) + e.amount;
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [expenses]);

  const handleTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    onAddTask(taskTitle.trim(), taskPriority, taskDue || undefined);
    setTaskTitle('');
    setTaskDue('');
  };

  const handleEventSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) return;
    onAddEvent({ title: evTitle.trim(), date: evDate, time: evTime, kind: evKind });
    setEvTitle('');
  };

  const handleExpenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(expAmount);
    if (!expLabel.trim() || !Number.isFinite(amt) || amt <= 0) return;
    onAddExpense({
      label: expLabel.trim(),
      amount: amt,
      currency: '₹',
      category: expCat,
      date: new Date().toISOString().slice(0, 10),
    });
    setExpLabel('');
    setExpAmount('');
  };

  const handleSavePrivateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setVaultError(null);
    if (!vaultTitle.trim() || !vaultBody.trim() || vaultPass.length < 4) {
      setVaultError('Enter title, secret text, and a password (min 4 characters).');
      return;
    }
    try {
      const enc = await encryptNoteText(vaultBody.trim(), vaultPass);
      onAddPrivateNote({
        id: `pv-${Date.now()}`,
        title: vaultTitle.trim(),
        salt: enc.salt,
        iv: enc.iv,
        ciphertext: enc.ciphertext,
        createdAt: Date.now(),
      });
      setVaultTitle('');
      setVaultBody('');
      setVaultPass('');
    } catch {
      setVaultError('Encryption requires a secure browser context (HTTPS or localhost).');
    }
  };

  const handleUnlockNote = async (note: PrivateNoteItem) => {
    const pass = unlockPasswords[note.id] || '';
    if (!pass) return;
    setVaultError(null);
    try {
      const text = await decryptNoteText(note, pass);
      setUnlockedText((prev) => ({ ...prev, [note.id]: text }));
    } catch {
      setVaultError(`Incorrect password for "${note.title}".`);
    }
  };

  return (
    <div className="space-y-8">
      {/* Daily Briefing Overview */}
      <section className="viku-card rounded-3xl p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-3">
          <Sparkles className="h-4 w-4 text-sky-400" />
          <h2 className="font-display text-lg font-semibold">Daily Schedule Summary</h2>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className="viku-soft rounded-2xl p-3.5">
            <p className="text-[11px] opacity-60">Pending Tasks</p>
            <p className="font-mono-num text-2xl font-semibold mt-0.5">{pendingCount}</p>
          </div>
          <div className="viku-soft rounded-2xl p-3.5">
            <p className="text-[11px] opacity-60">Events / Birthdays</p>
            <p className="font-mono-num text-2xl font-semibold mt-0.5">
              {events.length}
              {upcomingBirthdays > 0 ? (
                <span className="text-xs font-normal opacity-60 ml-1">({upcomingBirthdays} b&apos;day)</span>
              ) : null}
            </p>
          </div>
          <div className="viku-soft rounded-2xl p-3.5">
            <p className="text-[11px] opacity-60">Total Expenses</p>
            <p className="font-mono-num text-2xl font-semibold mt-0.5">₹{totalSpend.toLocaleString('en-IN')}</p>
          </div>
        </div>
      </section>

      {/* Tasks & To-Do */}
      <section className="viku-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-lg font-semibold">Tasks & To-Do</h2>
          <span className="text-xs opacity-55">Say &ldquo;Add task Buy milk&rdquo;</span>
        </div>

        <form onSubmit={handleTaskSubmit} className="grid sm:grid-cols-[1fr_auto_auto_auto] gap-2.5">
          <input
            type="text"
            value={taskTitle}
            onChange={(e) => setTaskTitle(e.target.value)}
            placeholder="New task..."
            className="viku-soft h-11 rounded-xl px-3.5 text-sm focus:outline-none focus:border-sky-400"
          />
          <select
            value={taskPriority}
            onChange={(e) => setTaskPriority(e.target.value as 'low' | 'medium' | 'high')}
            className="viku-soft h-11 rounded-xl px-3 text-xs bg-transparent focus:outline-none"
          >
            <option value="low" className="text-black">Low</option>
            <option value="medium" className="text-black">Medium</option>
            <option value="high" className="text-black">High</option>
          </select>
          <input
            type="date"
            value={taskDue}
            onChange={(e) => setTaskDue(e.target.value)}
            className="viku-soft h-11 rounded-xl px-3 text-xs focus:outline-none"
          />
          <button
            type="submit"
            className="h-11 px-4 rounded-xl bg-sky-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-sky-400 transition cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Add</span>
          </button>
        </form>

        {tasks.length === 0 ? (
          <p className="text-xs opacity-55">No tasks yet. Add your first task above or by voice.</p>
        ) : (
          <div className="space-y-2">
            {tasks.map((t) => (
              <div
                key={t.id}
                className="viku-soft flex items-center justify-between gap-3 rounded-2xl px-4 py-3"
              >
                <button
                  type="button"
                  onClick={() => onToggleTask(t.id)}
                  className="flex items-center gap-3 min-w-0 text-left flex-1 cursor-pointer"
                >
                  {t.done ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                  ) : (
                    <Circle className="h-5 w-5 opacity-45 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className={`text-sm font-medium truncate ${t.done ? 'line-through opacity-45' : ''}`}>
                      {t.title}
                    </p>
                    <p className="text-[11px] opacity-55">
                      {t.priority.toUpperCase()} {t.due ? `· Due ${t.due}` : ''}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteTask(t.id)}
                  className="p-1.5 opacity-45 hover:text-rose-400 hover:opacity-100 cursor-pointer"
                  aria-label="Delete task"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Calendar, Reminders & Birthdays */}
      <section className="viku-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-violet-400" />
          <h2 className="font-display text-lg font-semibold">Calendar, Reminders & Birthdays</h2>
        </div>

        <form onSubmit={handleEventSubmit} className="grid sm:grid-cols-[1fr_auto_auto_auto_auto] gap-2.5">
          <input
            type="text"
            value={evTitle}
            onChange={(e) => setEvTitle(e.target.value)}
            placeholder="Event or birthday title..."
            className="viku-soft h-11 rounded-xl px-3.5 text-sm focus:outline-none"
          />
          <select
            value={evKind}
            onChange={(e) => setEvKind(e.target.value as CalendarEvent['kind'])}
            className="viku-soft h-11 rounded-xl px-3 text-xs focus:outline-none"
          >
            <option value="event" className="text-black">Event</option>
            <option value="reminder" className="text-black">Reminder</option>
            <option value="birthday" className="text-black">Birthday</option>
          </select>
          <input
            type="date"
            value={evDate}
            onChange={(e) => setEvDate(e.target.value)}
            className="viku-soft h-11 rounded-xl px-3 text-xs focus:outline-none"
          />
          <input
            type="time"
            value={evTime}
            onChange={(e) => setEvTime(e.target.value)}
            className="viku-soft h-11 rounded-xl px-3 text-xs focus:outline-none"
          />
          <button
            type="submit"
            className="h-11 px-4 rounded-xl bg-violet-500 text-white text-xs font-semibold hover:bg-violet-400 transition cursor-pointer"
          >
            Save
          </button>
        </form>

        {events.length === 0 ? (
          <p className="text-xs opacity-55">Track meetings, reminders, and important birthdays here.</p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-2.5">
            {events.map((ev) => (
              <div key={ev.id} className="viku-soft rounded-2xl px-4 py-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  {ev.kind === 'birthday' ? (
                    <Cake className="h-4 w-4 text-pink-400 shrink-0" />
                  ) : (
                    <Calendar className="h-4 w-4 text-violet-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{ev.title}</p>
                    <p className="text-[11px] opacity-55 font-mono-num">
                      {ev.date} · {ev.time} · {ev.kind}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteEvent(ev.id)}
                  className="p-1.5 opacity-45 hover:text-rose-400 hover:opacity-100 cursor-pointer"
                  aria-label="Delete event"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Expense Tracker */}
      <section className="viku-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-baseline justify-between">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-emerald-400" />
            <h2 className="font-display text-lg font-semibold">Expense Tracker</h2>
          </div>
          <span className="font-mono-num text-sm font-semibold text-emerald-400">
            ₹{totalSpend.toLocaleString('en-IN')}
          </span>
        </div>

        <form onSubmit={handleExpenseSubmit} className="grid sm:grid-cols-[1fr_120px_auto_auto] gap-2.5">
          <input
            type="text"
            value={expLabel}
            onChange={(e) => setExpLabel(e.target.value)}
            placeholder="Item (e.g. Lunch, Cab, Bill)"
            className="viku-soft h-11 rounded-xl px-3.5 text-sm focus:outline-none"
          />
          <input
            type="number"
            min={1}
            value={expAmount}
            onChange={(e) => setExpAmount(e.target.value)}
            placeholder="₹ Amount"
            className="viku-soft h-11 rounded-xl px-3.5 text-sm font-mono-num focus:outline-none"
          />
          <select
            value={expCat}
            onChange={(e) => setExpCat(e.target.value as ExpenseItem['category'])}
            className="viku-soft h-11 rounded-xl px-3 text-xs focus:outline-none"
          >
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c} className="text-black">{c}</option>
            ))}
          </select>
          <button
            type="submit"
            className="h-11 px-4 rounded-xl bg-emerald-500 text-white text-xs font-semibold hover:bg-emerald-400 transition cursor-pointer"
          >
            Log
          </button>
        </form>

        {categoryTotals.length > 0 && (
          <div className="space-y-2">
            {categoryTotals.map(([cat, amt]) => {
              const pct = totalSpend > 0 ? Math.round((amt / totalSpend) * 100) : 0;
              return (
                <div key={cat} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="opacity-75">{cat}</span>
                    <span className="font-mono-num">₹{amt.toLocaleString('en-IN')} ({pct}%)</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-500/20 overflow-hidden">
                    <div className="h-full bg-emerald-400 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {expenses.length > 0 && (
          <div className="space-y-2 pt-2">
            {expenses.slice(0, 8).map((exp) => (
              <div key={exp.id} className="viku-soft rounded-xl px-3.5 py-2.5 flex items-center justify-between text-xs">
                <div className="min-w-0">
                  <span className="font-medium">{exp.label}</span>
                  <span className="opacity-50 ml-2">{exp.category} · {exp.date}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono-num font-semibold">₹{exp.amount}</span>
                  <button
                    type="button"
                    onClick={() => onDeleteExpense(exp.id)}
                    className="opacity-45 hover:text-rose-400 cursor-pointer"
                    aria-label="Delete expense"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Password-Protected Encrypted Private Notes */}
      <section className="viku-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-amber-400" />
            <h2 className="font-display text-lg font-semibold">Private Vault (AES-256 Encrypted)</h2>
          </div>
        </div>

        <form onSubmit={handleSavePrivateNote} className="space-y-2.5">
          <div className="grid sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={vaultTitle}
              onChange={(e) => setVaultTitle(e.target.value)}
              placeholder="Secret note title"
              className="viku-soft h-11 rounded-xl px-3.5 text-sm focus:outline-none"
            />
            <input
              type="password"
              value={vaultPass}
              onChange={(e) => setVaultPass(e.target.value)}
              placeholder="Encryption password (min 4 chars)"
              className="viku-soft h-11 rounded-xl px-3.5 text-sm focus:outline-none"
            />
          </div>
          <textarea
            value={vaultBody}
            onChange={(e) => setVaultBody(e.target.value)}
            rows={2}
            placeholder="Write sensitive information — stored encrypted with AES-GCM..."
            className="viku-soft w-full rounded-xl p-3 text-sm focus:outline-none"
          />
          <button
            type="submit"
            className="h-10 px-4 rounded-xl bg-amber-500 text-black text-xs font-semibold hover:bg-amber-400 transition cursor-pointer inline-flex items-center gap-1.5"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>Encrypt & Save</span>
          </button>
        </form>

        {vaultError && (
          <p className="text-xs text-rose-400">{vaultError}</p>
        )}

        {privateNotes.length > 0 && (
          <div className="space-y-2.5 pt-1">
            {privateNotes.map((pn) => {
              const revealed = unlockedText[pn.id];
              return (
                <div key={pn.id} className="viku-soft rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {revealed ? (
                        <Unlock className="h-4 w-4 text-emerald-400 shrink-0" />
                      ) : (
                        <Lock className="h-4 w-4 text-amber-400 shrink-0" />
                      )}
                      <span className="text-sm font-semibold truncate">{pn.title}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setUnlockedText((p) => {
                          const next = { ...p };
                          delete next[pn.id];
                          return next;
                        });
                        onDeletePrivateNote(pn.id);
                      }}
                      className="opacity-45 hover:text-rose-400 cursor-pointer"
                      aria-label="Delete private note"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {revealed ? (
                    <div className="space-y-2">
                      <p className="text-sm opacity-90 whitespace-pre-wrap">{revealed}</p>
                      <button
                        type="button"
                        onClick={() =>
                          setUnlockedText((p) => {
                            const next = { ...p };
                            delete next[pn.id];
                            return next;
                          })
                        }
                        className="text-xs text-amber-400 hover:underline cursor-pointer"
                      >
                        Lock again
                      </button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <input
                        type="password"
                        value={unlockPasswords[pn.id] || ''}
                        onChange={(e) =>
                          setUnlockPasswords((p) => ({ ...p, [pn.id]: e.target.value }))
                        }
                        placeholder="Password to unlock"
                        className="viku-soft flex-1 h-9 rounded-lg px-3 text-xs focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleUnlockNote(pn)}
                        className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium cursor-pointer"
                      >
                        Unlock
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
