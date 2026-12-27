import React, { useState } from 'react';
import {
  AlarmClock,
  BatteryCharging,
  Bluetooth,
  Flashlight,
  MapPin,
  Moon,
  Pause,
  Phone,
  Plane,
  Play,
  Plus,
  Radio,
  StickyNote,
  Sun,
  Timer,
  Trash2,
  User,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import {
  DeviceState,
  SettingKey,
  VikuAlarm,
  VikuContact,
  VikuNote,
  VikuTimer,
} from '../types/viku';

interface ControlsPanelProps {
  device: DeviceState;
  contacts: VikuContact[];
  timers: VikuTimer[];
  alarms: VikuAlarm[];
  notes: VikuNote[];
  onToggleSetting: (key: SettingKey) => void;
  onAdjustLevel: (target: 'volume' | 'brightness', value: number) => void;
  onAddContact: (name: string, phone: string) => void;
  onDeleteContact: (id: string) => void;
  onToggleTimer: (id: string) => void;
  onDeleteTimer: (id: string) => void;
  onToggleAlarm: (id: string) => void;
  onDeleteAlarm: (id: string) => void;
  onDeleteNote: (id: string) => void;
}

function formatTimer(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const ControlsPanel: React.FC<ControlsPanelProps> = ({
  device,
  contacts,
  timers,
  alarms,
  notes,
  onToggleSetting,
  onAdjustLevel,
  onAddContact,
  onDeleteContact,
  onToggleTimer,
  onDeleteTimer,
  onToggleAlarm,
  onDeleteAlarm,
  onDeleteNote,
}) => {
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');

  const handleSaveContact = (e: React.FormEvent) => {
    e.preventDefault();
    const n = contactName.trim();
    const p = contactPhone.trim();
    if (!n || !p) return;
    onAddContact(n, p);
    setContactName('');
    setContactPhone('');
  };

  const toggles: Array<{
    key: SettingKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'wifi', label: 'Wi-Fi', icon: Wifi },
    { key: 'bluetooth', label: 'Bluetooth', icon: Bluetooth },
    { key: 'torch', label: 'Torch', icon: Flashlight },
    { key: 'dnd', label: 'Do Not Disturb', icon: Moon },
    { key: 'ringer', label: 'Ringer', icon: device.ringer ? Volume2 : VolumeX },
    { key: 'airplane', label: 'Airplane', icon: Plane },
    { key: 'hotspot', label: 'Hotspot', icon: Radio },
    { key: 'location', label: 'Location', icon: MapPin },
    { key: 'saver', label: 'Battery Saver', icon: BatteryCharging },
  ];

  return (
    <div className="space-y-8">
      {/* Saved Contacts for Voice Calling */}
      <section>
        <div className="flex items-baseline justify-between mb-3">
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-emerald-500 dark:text-emerald-300" />
            <h2 className="font-display text-lg font-semibold text-[var(--viku-fg)]">Voice Contacts</h2>
          </div>
          <span className="text-xs text-[var(--viku-muted)]">Say &ldquo;Call name&rdquo;</span>
        </div>

        <form onSubmit={handleSaveContact} className="grid sm:grid-cols-[1fr_1fr_auto] gap-2.5 mb-4">
          <input
            type="text"
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            placeholder="Name (e.g. Mummy, Rahul)"
            className="h-11 rounded-xl viku-soft px-3.5 text-sm text-[var(--viku-fg)] placeholder:text-[var(--viku-muted)] focus:outline-none focus:border-sky-400/60"
          />
          <input
            type="tel"
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            placeholder="Phone number"
            className="h-11 rounded-xl viku-soft px-3.5 text-sm text-[var(--viku-fg)] placeholder:text-[var(--viku-muted)] focus:outline-none focus:border-sky-400/60 font-mono-num"
          />
          <button
            type="submit"
            disabled={!contactName.trim() || !contactPhone.trim()}
            className="h-11 px-4 rounded-xl bg-[var(--viku-fg)] text-xs font-semibold text-[var(--viku-bg)] inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-35 transition cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Add</span>
          </button>
        </form>

        {contacts.length === 0 ? (
          <p className="text-xs text-[var(--viku-muted)]">
            Save a contact above, then say &ldquo;Hey Viku Rahul ko call kr&rdquo;.
          </p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-2.5">
            {contacts.map((c) => {
              const dial = c.phone.replace(/[^\d+]/g, '');
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-2xl viku-card px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--viku-fg)] truncate">{c.name}</p>
                    <p className="font-mono-num text-xs text-[var(--viku-muted)] truncate">{c.phone}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={`tel:${dial}`}
                      aria-label={`Call ${c.name}`}
                      className="rounded-full p-2 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/25 transition"
                    >
                      <Phone className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => onDeleteContact(c.id)}
                      aria-label={`Delete ${c.name}`}
                      className="rounded-full p-2 text-[var(--viku-muted)] hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Device toggles */}
      <section className="pt-4 border-t border-[var(--viku-border)]">
        <div className="flex items-baseline justify-between mb-4">
          <h2 className="font-display text-lg font-semibold text-[var(--viku-fg)]">Device Controls</h2>
          <span className="text-xs text-[var(--viku-muted)] font-mono-num">Battery {device.battery}%</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {toggles.map((item) => {
            const Icon = item.icon;
            const enabled = device[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onToggleSetting(item.key)}
                className={`flex items-center justify-between rounded-2xl p-4 text-left transition-colors cursor-pointer min-h-[58px] ${
                  enabled
                    ? 'bg-sky-500/15 border border-sky-400/50 text-sky-700 dark:text-sky-100'
                    : 'viku-card text-[var(--viku-muted)] hover:text-[var(--viku-fg)]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="text-sm font-medium truncate">{item.label}</span>
                </div>
                <span className="text-[11px] font-medium shrink-0">
                  {enabled ? 'On' : 'Off'}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Sliders */}
      <section className="grid sm:grid-cols-2 gap-6 pt-4 border-t border-[var(--viku-border)]">
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <span className="inline-flex items-center gap-2 text-sm font-medium text-[var(--viku-fg)]">
              <Sun className="h-4 w-4 text-amber-500 dark:text-amber-300" />
              Brightness
            </span>
            <span className="font-mono-num text-xs text-[var(--viku-muted)]">{device.brightness}%</span>
          </div>
          <input
            type="range"
            min={5}
            max={100}
            value={device.brightness}
            onChange={(e) => onAdjustLevel('brightness', Number(e.target.value))}
            aria-label="Screen brightness"
            className="w-full accent-sky-500 h-2 rounded-full bg-slate-500/20 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-2.5">
            <span className="inline-flex items-center gap-2 text-sm font-medium text-[var(--viku-fg)]">
              <Volume2 className="h-4 w-4 text-violet-500 dark:text-violet-300" />
              Media Volume
            </span>
            <span className="font-mono-num text-xs text-[var(--viku-muted)]">{device.volume}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={device.volume}
            onChange={(e) => onAdjustLevel('volume', Number(e.target.value))}
            aria-label="Media volume"
            className="w-full accent-violet-500 h-2 rounded-full bg-slate-500/20 cursor-pointer"
          />
        </div>
      </section>

      {/* Timers & Alarms */}
      <section className="grid sm:grid-cols-2 gap-6 pt-4 border-t border-[var(--viku-border)]">
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Timer className="h-4 w-4 text-amber-500 dark:text-amber-300" />
            <h3 className="font-display text-base font-semibold text-[var(--viku-fg)]">Timers</h3>
          </div>
          {timers.length === 0 ? (
            <p className="text-xs text-[var(--viku-muted)]">Say &ldquo;5 minute ka timer laga do&rdquo;</p>
          ) : (
            <div className="space-y-2.5">
              {timers.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-2xl viku-card px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs text-[var(--viku-muted)] truncate">{t.label}</p>
                    <p className="font-mono-num text-lg font-medium text-[var(--viku-fg)]">
                      {formatTimer(t.remainingSeconds)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onToggleTimer(t.id)}
                      className="rounded-full p-2 viku-soft text-[var(--viku-fg)] hover:opacity-80 cursor-pointer"
                      aria-label="Pause or resume timer"
                    >
                      {t.isRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTimer(t.id)}
                      className="rounded-full p-2 text-[var(--viku-muted)] hover:text-rose-500 cursor-pointer"
                      aria-label="Delete timer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center gap-2 mb-3">
            <AlarmClock className="h-4 w-4 text-sky-500 dark:text-sky-300" />
            <h3 className="font-display text-base font-semibold text-[var(--viku-fg)]">Alarms</h3>
          </div>
          {alarms.length === 0 ? (
            <p className="text-xs text-[var(--viku-muted)]">Say &ldquo;Subah 7 baje ka alarm laga do&rdquo;</p>
          ) : (
            <div className="space-y-2.5">
              {alarms.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between rounded-2xl viku-card px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="font-mono-num text-lg font-medium text-[var(--viku-fg)]">{a.time}</p>
                    <p className="text-xs text-[var(--viku-muted)] truncate">{a.label}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleAlarm(a.id)}
                      className={`rounded-full px-3 py-1 text-xs font-medium cursor-pointer transition ${
                        a.enabled
                          ? 'bg-sky-500/20 text-sky-700 dark:text-sky-200'
                          : 'viku-soft text-[var(--viku-muted)]'
                      }`}
                    >
                      {a.enabled ? 'On' : 'Off'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteAlarm(a.id)}
                      className="rounded-full p-1.5 text-[var(--viku-muted)] hover:text-rose-500 cursor-pointer"
                      aria-label="Delete alarm"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Notes */}
      <section className="pt-4 border-t border-[var(--viku-border)]">
        <div className="flex items-center gap-2 mb-3">
          <StickyNote className="h-4 w-4 text-emerald-500 dark:text-emerald-300" />
          <h3 className="font-display text-base font-semibold text-[var(--viku-fg)]">Viku Notes</h3>
        </div>
        {notes.length === 0 ? (
          <p className="text-xs text-[var(--viku-muted)]">Say &ldquo;Note save karo kal gym jana hai&rdquo;</p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3">
            {notes.map((n) => (
              <div
                key={n.id}
                className="rounded-2xl viku-card p-4 flex flex-col justify-between gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-medium text-[var(--viku-fg)]">{n.title}</p>
                  <button
                    type="button"
                    onClick={() => onDeleteNote(n.id)}
                    className="text-[var(--viku-muted)] hover:text-rose-500 cursor-pointer"
                    aria-label="Delete note"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="text-xs text-[var(--viku-muted)] leading-relaxed">{n.content}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
