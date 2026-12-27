import React, { useState } from 'react';
import {
  Brain,
  Fan,
  Home,
  Lightbulb,
  Lock,
  PhoneCall,
  Play,
  Plus,
  ShieldCheck,
  Snowflake,
  Plug,
  Trash2,
  Workflow,
  AlertTriangle,
} from 'lucide-react';
import {
  AssistantPersonality,
  CustomRoutine,
  MemoryItem,
  PrivacyPrefs,
  SmartDevice,
  VikuContact,
} from '../types/viku';
import { isAndroidApk } from '../utils/nativeBridge';

interface AssistantExtrasPanelProps {
  contacts: VikuContact[];
  smartDevices: SmartDevice[];
  routines: CustomRoutine[];
  memory: MemoryItem[];
  personality: AssistantPersonality;
  privacy: PrivacyPrefs;
  onToggleEmergency: (id: string) => void;
  onToggleSmartDevice: (id: string) => void;
  onSetSmartDeviceValue: (id: string, value: number) => void;
  onAddRoutine: (routine: Omit<CustomRoutine, 'id'>) => void;
  onDeleteRoutine: (id: string) => void;
  onRunRoutine: (routine: CustomRoutine) => void;
  onAddMemory: (key: string, value: string) => void;
  onDeleteMemory: (id: string) => void;
  onSetPersonality: (p: AssistantPersonality) => void;
  onSetPrivacy: (next: Partial<PrivacyPrefs>) => void;
  onClearAllData: () => void;
}

const PERSONALITIES: Array<{ id: AssistantPersonality; desc: string }> = [
  { id: 'Friendly', desc: 'Warm Siri-like friend' },
  { id: 'Professional', desc: 'Calm executive helper' },
  { id: 'Playful', desc: 'Light & cheerful' },
  { id: 'Concise', desc: 'Ultra-short replies' },
];

export const AssistantExtrasPanel: React.FC<AssistantExtrasPanelProps> = ({
  contacts,
  smartDevices,
  routines,
  memory,
  personality,
  privacy,
  onToggleEmergency,
  onToggleSmartDevice,
  onSetSmartDeviceValue,
  onAddRoutine,
  onDeleteRoutine,
  onRunRoutine,
  onAddMemory,
  onDeleteMemory,
  onSetPersonality,
  onSetPrivacy,
  onClearAllData,
}) => {
  const [routineName, setRoutineName] = useState('');
  const [routineTrigger, setRoutineTrigger] = useState('');
  const [routineSteps, setRoutineSteps] = useState('');
  const [memKey, setMemKey] = useState('');
  const [memVal, setMemVal] = useState('');

  const apk = isAndroidApk();
  const emergencyContacts = contacts.filter((c) => c.emergency);

  const handleRoutineAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const steps = routineSteps
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!routineName.trim() || !routineTrigger.trim() || steps.length === 0) return;
    onAddRoutine({
      name: routineName.trim(),
      triggerPhrase: routineTrigger.trim(),
      steps,
      enabled: true,
    });
    setRoutineName('');
    setRoutineTrigger('');
    setRoutineSteps('');
  };

  const handleMemoryAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memKey.trim() || !memVal.trim()) return;
    onAddMemory(memKey.trim(), memVal.trim());
    setMemKey('');
    setMemVal('');
  };

  const iconForDevice = (type: SmartDevice['type']) => {
    if (type === 'light') return Lightbulb;
    if (type === 'ac') return Snowflake;
    if (type === 'fan') return Fan;
    if (type === 'lock') return Lock;
    return Plug;
  };

  return (
    <div className="space-y-8 pt-4 border-t border-slate-500/15">
      {/* Emergency Contacts */}
      <section className="viku-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-400" />
            <h2 className="font-display text-lg font-semibold">Emergency Shortcuts</h2>
          </div>
          <span className="text-[11px] opacity-55">1-tap dial</span>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href="tel:112"
            className="px-4 py-2 rounded-full bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            SOS 112
          </a>
          <a
            href="tel:108"
            className="px-4 py-2 rounded-full bg-amber-500 text-black text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            Ambulance 108
          </a>
          {emergencyContacts.map((c) => (
            <a
              key={c.id}
              href={`tel:${c.phone.replace(/[^\d+]/g, '')}`}
              className="viku-soft px-4 py-2 rounded-full text-xs font-medium inline-flex items-center gap-1.5 border-rose-400/40"
            >
              <PhoneCall className="h-3.5 w-3.5 text-rose-400" />
              {c.name}
            </a>
          ))}
        </div>

        {contacts.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {contacts.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onToggleEmergency(c.id)}
                className={`px-3 py-1 rounded-full text-[11px] cursor-pointer transition ${
                  c.emergency
                    ? 'bg-rose-500/20 border border-rose-400/50 text-rose-300'
                    : 'viku-soft opacity-70 hover:opacity-100'
                }`}
              >
                {c.emergency ? `★ ${c.name}` : `+ Mark ${c.name} Emergency`}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* AI Automation & Routines */}
      <section className="viku-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Workflow className="h-4 w-4 text-sky-400" />
          <h2 className="font-display text-lg font-semibold">Routines & Custom Voice Commands</h2>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          {routines.map((rt) => (
            <div key={rt.id} className="viku-soft rounded-2xl p-4 flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{rt.name}</p>
                  <p className="text-[11px] opacity-55 truncate">Say &ldquo;{rt.triggerPhrase}&rdquo;</p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteRoutine(rt.id)}
                  className="opacity-40 hover:text-rose-400 cursor-pointer"
                  aria-label="Delete routine"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="text-xs opacity-70 leading-snug">{rt.steps.join(' → ')}</p>
              <button
                type="button"
                onClick={() => onRunRoutine(rt)}
                className="self-start inline-flex items-center gap-1.5 rounded-full bg-sky-500/20 text-sky-300 px-3.5 py-1.5 text-xs font-medium hover:bg-sky-500/30 transition cursor-pointer"
              >
                <Play className="h-3 w-3" />
                Run Now
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={handleRoutineAdd} className="space-y-2.5 pt-2">
          <div className="grid sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={routineName}
              onChange={(e) => setRoutineName(e.target.value)}
              placeholder="Routine name (e.g. Study Mode)"
              className="viku-soft h-10 rounded-xl px-3 text-xs focus:outline-none"
            />
            <input
              type="text"
              value={routineTrigger}
              onChange={(e) => setRoutineTrigger(e.target.value)}
              placeholder="Voice trigger (e.g. study time)"
              className="viku-soft h-10 rounded-xl px-3 text-xs focus:outline-none"
            />
          </div>
          <textarea
            rows={2}
            value={routineSteps}
            onChange={(e) => setRoutineSteps(e.target.value)}
            placeholder={'One command per line:\nDND on karo\nBrightness 60%\n5 minute ka timer lagao'}
            className="viku-soft w-full rounded-xl p-3 text-xs focus:outline-none"
          />
          <button
            type="submit"
            className="h-10 px-4 rounded-xl bg-sky-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-sky-400 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Save Custom Routine
          </button>
        </form>
      </section>

      {/* Smart Home Scene Controller (honest disclosure!) */}
      <section className="viku-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
          <div className="flex items-center gap-2">
            <Home className="h-4 w-4 text-amber-400" />
            <h2 className="font-display text-lg font-semibold">Smart Home Scenes</h2>
          </div>
          <span className="text-[11px] opacity-60">
            Local scene state — connect Google Home / Home Assistant for real hardware
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {smartDevices.map((d) => {
            const Icon = iconForDevice(d.type);
            return (
              <div
                key={d.id}
                className={`rounded-2xl p-3.5 space-y-2.5 border transition ${
                  d.on ? 'bg-amber-500/12 border-amber-400/40' : 'viku-soft'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleSmartDevice(d.id)}
                  className="w-full flex items-center justify-between text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Icon className={`h-4 w-4 shrink-0 ${d.on ? 'text-amber-400' : 'opacity-50'}`} />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{d.name}</p>
                      <p className="text-[10px] opacity-55 truncate">{d.room}</p>
                    </div>
                  </div>
                  <span className="text-[11px] font-medium shrink-0">{d.on ? 'On' : 'Off'}</span>
                </button>
                {d.type === 'ac' && d.on && (
                  <div className="flex items-center gap-2 text-[11px]">
                    <input
                      type="range"
                      min={16}
                      max={30}
                      value={d.value ?? 24}
                      onChange={(e) => onSetSmartDeviceValue(d.id, Number(e.target.value))}
                      className="flex-1 accent-amber-400 h-1.5"
                    />
                    <span className="font-mono-num">{d.value ?? 24}°C</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Memory & AI Personality */}
      <section className="viku-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Brain className="h-4 w-4 text-violet-400" />
          <h2 className="font-display text-lg font-semibold">Memory & Personality</h2>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {PERSONALITIES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSetPersonality(p.id)}
              className={`rounded-2xl p-3 text-left transition cursor-pointer border ${
                personality === p.id
                  ? 'bg-violet-500/20 border-violet-400/50'
                  : 'viku-soft hover:opacity-100 opacity-80'
              }`}
            >
              <p className="text-xs font-semibold">{p.id}</p>
              <p className="text-[10px] opacity-60 mt-0.5">{p.desc}</p>
            </button>
          ))}
        </div>

        <form onSubmit={handleMemoryAdd} className="grid sm:grid-cols-[1fr_1fr_auto] gap-2">
          <input
            type="text"
            value={memKey}
            onChange={(e) => setMemKey(e.target.value)}
            placeholder="Preference (e.g. Favorite city)"
            className="viku-soft h-10 rounded-xl px-3 text-xs focus:outline-none"
          />
          <input
            type="text"
            value={memVal}
            onChange={(e) => setMemVal(e.target.value)}
            placeholder="Value (e.g. Jaipur)"
            className="viku-soft h-10 rounded-xl px-3 text-xs focus:outline-none"
          />
          <button
            type="submit"
            className="h-10 px-4 rounded-xl bg-violet-500 text-white text-xs font-semibold hover:bg-violet-400 cursor-pointer"
          >
            Remember
          </button>
        </form>

        {memory.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {memory.map((m) => (
              <div key={m.id} className="viku-soft rounded-full pl-3 pr-2 py-1 text-xs inline-flex items-center gap-2">
                <span>
                  <strong className="font-semibold">{m.key}:</strong> {m.value}
                </span>
                <button
                  type="button"
                  onClick={() => onDeleteMemory(m.id)}
                  className="opacity-50 hover:text-rose-400 cursor-pointer"
                  aria-label="Delete memory"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Privacy, Permissions & Honest Capability Status */}
      <section className="viku-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <h2 className="font-display text-lg font-semibold">Privacy, Security & Capabilities</h2>
        </div>

        <div className="space-y-2.5 text-xs">
          <label className="viku-soft rounded-2xl px-4 py-3 flex items-center justify-between cursor-pointer">
            <span>Ask confirmation before sending messages or placing calls</span>
            <input
              type="checkbox"
              checked={privacy.confirmSensitiveActions}
              onChange={(e) => onSetPrivacy({ confirmSensitiveActions: e.target.checked })}
              className="accent-emerald-400 h-4 w-4"
            />
          </label>
          <label className="viku-soft rounded-2xl px-4 py-3 flex items-center justify-between cursor-pointer">
            <span>Save conversation history locally</span>
            <input
              type="checkbox"
              checked={privacy.saveHistory}
              onChange={(e) => onSetPrivacy({ saveHistory: e.target.checked })}
              className="accent-emerald-400 h-4 w-4"
            />
          </label>
          <label className="viku-soft rounded-2xl px-4 py-3 flex items-center justify-between cursor-pointer">
            <span>Use approved memory for personalized replies</span>
            <input
              type="checkbox"
              checked={privacy.allowMemory}
              onChange={(e) => onSetPrivacy({ allowMemory: e.target.checked })}
              className="accent-emerald-400 h-4 w-4"
            />
          </label>
        </div>

        <div className="grid sm:grid-cols-2 gap-2 text-[11px]">
          <div className="viku-soft rounded-xl px-3.5 py-2.5">
            <span className="font-semibold text-emerald-400">Available:</span> Voice/Chat AI, Notes, AES-256 Vault, Tasks, Calendar, Expenses, Weather, FX Rates, Image/Doc AI, Alarms & Timers.
          </div>
          <div className="viku-soft rounded-xl px-3.5 py-2.5">
            <span className="font-semibold text-amber-400">Platform-limited:</span>{' '}
            {apk
              ? 'Native app launch/torch/volume/calls work; deep-sleep locked-screen wake & reading other apps’ SMS/notifications need OS privileges.'
              : 'Direct Android flashlight/volume/app-launch require the Android APK; Smart Home needs an external hub bridge.'}
          </div>
        </div>

        <button
          type="button"
          onClick={onClearAllData}
          className="text-xs text-rose-400 hover:underline cursor-pointer"
        >
          Clear all locally saved Viku data
        </button>
      </section>
    </div>
  );
};
