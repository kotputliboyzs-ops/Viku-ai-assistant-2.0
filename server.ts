import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Shared Gemini client for Interactions API
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for Gemini 3.8 TTS
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const APP_LINKS: Record<string, { name: string; webUrl: string; searchBase?: string }> = {
  youtube: { name: 'YouTube', webUrl: 'https://www.youtube.com', searchBase: 'https://www.youtube.com/results?search_query=' },
  whatsapp: { name: 'WhatsApp', webUrl: 'https://wa.me/' },
  instagram: { name: 'Instagram', webUrl: 'https://www.instagram.com' },
  spotify: { name: 'Spotify', webUrl: 'https://open.spotify.com', searchBase: 'https://open.spotify.com/search/' },
  maps: { name: 'Google Maps', webUrl: 'https://maps.google.com', searchBase: 'https://www.google.com/maps/search/' },
  camera: { name: 'Camera', webUrl: '' },
  phone: { name: 'Phone', webUrl: 'tel:' },
  clock: { name: 'Clock', webUrl: '' },
  settings: { name: 'Settings', webUrl: '' },
  chrome: { name: 'Chrome', webUrl: 'https://www.google.com', searchBase: 'https://www.google.com/search?q=' },
  calculator: { name: 'Calculator', webUrl: '' },
  notes: { name: 'Notes', webUrl: '' },
  gmail: { name: 'Gmail', webUrl: 'https://mail.google.com' },
  calendar: { name: 'Calendar', webUrl: 'https://calendar.google.com' },
  files: { name: 'Files', webUrl: '' },
  playstore: { name: 'Play Store', webUrl: 'https://play.google.com/store', searchBase: 'https://play.google.com/store/search?q=' },
};

const VALID_ACTIONS = new Set([
  'open_app',
  'toggle_setting',
  'adjust_level',
  'set_timer',
  'set_alarm',
  'send_message',
  'make_call',
  'play_music',
  'take_note',
  'search_web',
  'get_device_status',
]);

interface ContactRef {
  name: string;
  phone: string;
}

function findContact(contacts: ContactRef[], query: string): ContactRef | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  return (
    contacts.find((c) => c.name.toLowerCase() === q) ||
    contacts.find((c) => c.name.toLowerCase().includes(q) || q.includes(c.name.toLowerCase()))
  );
}

function buildActionMeta(name: string, args: Record<string, unknown>, contacts: ContactRef[]) {
  let launchUrl: string | undefined;
  let launchLabel: string | undefined;
  let summary = '';

  switch (name) {
    case 'open_app': {
      const appId = String(args.appId || 'chrome').toLowerCase();
      const query = typeof args.query === 'string' && args.query.trim() ? args.query.trim() : '';
      const meta = APP_LINKS[appId] || { name: String(args.appName || appId), webUrl: '' };
      if (query && meta.searchBase) {
        launchUrl = `${meta.searchBase}${encodeURIComponent(query)}`;
        launchLabel = `Open ${meta.name}`;
        summary = `${meta.name} · "${query}"`;
      } else {
        if (meta.webUrl) {
          launchUrl = meta.webUrl;
          launchLabel = `Open ${meta.name}`;
        }
        summary = `Opened ${meta.name}`;
      }
      break;
    }
    case 'toggle_setting': {
      const setting = String(args.setting || 'wifi');
      const enabled = Boolean(args.enabled);
      summary = `${setting.toUpperCase()} ${enabled ? 'ON' : 'OFF'}`;
      break;
    }
    case 'adjust_level': {
      const target = String(args.target || 'volume');
      const val = Math.max(0, Math.min(100, Math.round(Number(args.value ?? 50))));
      summary = `${target === 'brightness' ? 'Brightness' : 'Volume'} ${val}%`;
      break;
    }
    case 'set_timer': {
      const secs = Math.max(1, Math.round(Number(args.seconds ?? 60)));
      const label = String(args.label || 'Timer');
      summary = `${label} · ${secs >= 60 ? `${Math.round(secs / 60)} min` : `${secs} sec`}`;
      break;
    }
    case 'set_alarm': {
      const time = String(args.time || '07:00');
      const label = String(args.label || 'Alarm');
      summary = `Alarm · ${time} (${label})`;
      break;
    }
    case 'send_message': {
      const platform = String(args.platform || 'whatsapp');
      const recipient = String(args.recipient || 'Contact');
      const msg = String(args.message || '');
      const matched = findContact(contacts, recipient);
      const digits = (matched?.phone || recipient).replace(/[^\d+]/g, '');
      if (platform === 'whatsapp') {
        launchUrl = digits.length >= 7
          ? `https://wa.me/${digits.replace(/\+/g, '')}?text=${encodeURIComponent(msg)}`
          : `https://wa.me/?text=${encodeURIComponent(msg)}`;
        launchLabel = 'Send on WhatsApp';
      } else if (platform === 'sms') {
        launchUrl = `sms:${digits}?body=${encodeURIComponent(msg)}`;
        launchLabel = 'Open SMS';
      } else {
        launchUrl = `mailto:?subject=${encodeURIComponent(`Message for ${recipient}`)}&body=${encodeURIComponent(msg)}`;
        launchLabel = 'Open Email';
      }
      summary = `${platform} to ${matched?.name || recipient}`;
      break;
    }
    case 'make_call': {
      const contact = String(args.contact || 'Contact');
      const matched = findContact(contacts, contact);
      const rawNum = String(args.number || matched?.phone || '');
      const digits = rawNum.replace(/[^\d+]/g, '');
      if (digits.length >= 3) {
        launchUrl = `tel:${digits}`;
        launchLabel = `Call ${matched?.name || contact}`;
        args.number = digits;
        args.contact = matched?.name || contact;
        summary = `Calling ${matched?.name || contact}`;
      } else {
        summary = `Number not saved for ${contact}`;
      }
      break;
    }
    case 'play_music': {
      const action = String(args.action || 'play');
      const query = typeof args.query === 'string' && args.query.trim() ? args.query.trim() : '';
      if (action === 'play') {
        const searchTerm = query || 'Trending Hindi songs';
        launchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchTerm)}`;
        launchLabel = 'Play on YouTube';
        summary = query ? `Playing "${query}"` : 'Playing music';
      } else {
        summary = `Music ${action}`;
      }
      break;
    }
    case 'take_note': {
      summary = `Note saved: ${String(args.title || 'Note')}`;
      break;
    }
    case 'search_web': {
      const q = String(args.query || '');
      const plat = String(args.platform || 'google');
      if (plat === 'youtube') {
        launchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
        launchLabel = 'Open YouTube';
      } else if (plat === 'maps') {
        launchUrl = `https://www.google.com/maps/search/${encodeURIComponent(q)}`;
        launchLabel = 'Open Maps';
      } else {
        launchUrl = `https://www.google.com/search?q=${encodeURIComponent(q)}`;
        launchLabel = 'Open Google';
      }
      summary = `Search ${plat}: "${q}"`;
      break;
    }
    case 'get_device_status': {
      summary = 'Device status';
      break;
    }
    default:
      summary = name;
  }

  return { name, args, launchUrl, launchLabel, summary };
}

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description: 'Short, warm spoken reply (1 sentence max, no markdown, no bullets). Match user language (Hinglish/Hindi/English).',
    },
    actions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            enum: Array.from(VALID_ACTIONS),
          },
          appId: { type: 'string' },
          appName: { type: 'string' },
          query: { type: 'string' },
          setting: {
            type: 'string',
            enum: ['wifi', 'bluetooth', 'torch', 'dnd', 'airplane', 'ringer', 'hotspot', 'location', 'saver'],
          },
          enabled: { type: 'boolean' },
          target: { type: 'string', enum: ['volume', 'brightness'] },
          value: { type: 'number' },
          seconds: { type: 'number' },
          time: { type: 'string' },
          label: { type: 'string' },
          recipient: { type: 'string' },
          message: { type: 'string' },
          platform: { type: 'string' },
          contact: { type: 'string' },
          number: { type: 'string' },
          action: { type: 'string', enum: ['play', 'pause', 'next', 'previous'] },
          title: { type: 'string' },
          content: { type: 'string' },
        },
        required: ['name'],
      },
    },
  },
  required: ['reply', 'actions'],
};

const app = express();
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, hasKey: Boolean(process.env.GEMINI_API_KEY) });
});

app.post('/api/viku', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Please check Settings > Secrets.',
      });
      return;
    }

    const {
      command,
      history = [],
      deviceState = {},
      contacts = [],
      language = 'Hinglish',
    } = req.body as {
      command?: string;
      history?: Array<{ role: 'user' | 'assistant'; text: string }>;
      deviceState?: Record<string, unknown>;
      contacts?: ContactRef[];
      language?: string;
    };

    const trimmed = typeof command === 'string' ? command.trim() : '';
    if (!trimmed) {
      res.status(400).json({ error: 'Command text is required.' });
      return;
    }

    const safeContacts = Array.isArray(contacts)
      ? contacts.filter((c) => c && typeof c.name === 'string' && typeof c.phone === 'string')
      : [];

    const contactListText =
      safeContacts.length > 0
        ? safeContacts.map((c) => `${c.name}: ${c.phone}`).join(', ')
        : 'None saved yet';

    const systemInstruction = `You are Viku, a warm, natural, human-sounding voice assistant like Apple Siri on an Android phone.
Language preference: ${language} (natural Roman Hinglish if Hinglish — speak warmly like a real human friend: "Haan, YouTube khol rahi hoon.", "Ho gaya!", "Bilkul, suno.").
Respond in 1 short, natural, conversational sentence without markdown or robotic stiffness.
Available appIds for open_app: ${Object.keys(APP_LINKS).join(', ')}.
Saved contacts: ${contactListText}.
Phone state: ${JSON.stringify(deviceState)}.
Rules:
- Map user intent to exact actions[].
- If user says "song chala", "gana bajao", "play music", or names a song -> play_music with action="play" and query=song/artist (or "Chill Hindi Vibes" if none named).
- If user says "<name> ko call kr" / "call <name>" -> make_call with contact=<name> and number from Saved contacts if matched.
- If user asks to open any app -> open_app with matching appId and appName.
- If user asks to toggle wifi/bluetooth/torch/dnd/airplane/ringer/hotspot/location/saver -> toggle_setting.
- If user asks to change volume/brightness -> adjust_level (0-100).
- If user sets timer -> set_timer (seconds + label). If alarm -> set_alarm (HH:MM 24h + label).
- If messaging -> send_message (platform whatsapp/sms/email).
- If general question (weather concept, joke, calculation, advice) -> actions: [], answer concisely in reply.`;

    const contextSnippet = Array.isArray(history) && history.length > 0
      ? history.slice(-4).map((h) => `${h.role === 'user' ? 'U' : 'V'}: ${h.text}`).join('\n')
      : '';

    const prompt = contextSnippet ? `${contextSnippet}\nU: ${trimmed}` : trimmed;

    // Single fast pass using gemini-3.5-flash-lite (zero thinking delay!)
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: prompt,
      system_instruction: systemInstruction,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: RESPONSE_SCHEMA,
      },
      store: false,
    });

    const raw = (interaction.output_text ?? '').trim();
    let parsed: { reply?: string; actions?: Array<Record<string, unknown>> } = {};
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = { reply: raw || 'Ho gaya!', actions: [] };
    }

    const actions = (Array.isArray(parsed.actions) ? parsed.actions : [])
      .filter((a) => typeof a?.name === 'string' && VALID_ACTIONS.has(a.name))
      .map((a) => {
        const name = String(a.name);
        const args: Record<string, unknown> = { ...a };
        delete args.name;
        return buildActionMeta(name, args, safeContacts);
      });

    const reply =
      (typeof parsed.reply === 'string' && parsed.reply.trim()) ||
      actions.map((a) => a.summary).join('. ') ||
      (language === 'English' ? 'Done!' : 'Ho gaya!');

    const speakText = reply.replace(/[*_`#]+/g, '').trim();

    res.json({ reply: speakText, speakText, actions });
  } catch (err: unknown) {
    const errorObj = err as { status?: number; message?: string };
    const status = typeof errorObj?.status === 'number' && errorObj.status >= 400 ? errorObj.status : 500;
    const message = errorObj?.message || 'Failed to process Viku command.';
    console.error('[Viku API Error]', message);
    res.status(status).json({ error: message });
  }
});

const TTS_STYLES: Record<string, string> = {
  Zephyr:
    'Warm, soft, effortless young woman voice like Apple Siri — natural relaxed human breathing, gentle smile in tone, smooth conversational Indian Hinglish cadence, crisp pronunciation, never robotic or stiff.',
  Kore:
    'Friendly, calm, natural human voice like a close helpful friend — warm midrange, smooth conversational pacing, soft natural inflections, zero announcer stiffness.',
  Puck:
    'Relaxed, upbeat, natural young man voice — warm everyday conversational flow, friendly casual Indian-English and Hinglish tone, effortless phrasing, never robotic.',
  Charon:
    'Smooth, grounded, reassuring calm voice — quiet confidence, relaxed human rhythm, warm natural warmth like a personal concierge, never monotone.',
};

const ttsCache = new Map<string, { audioBase64: string; mimeType: string }>();

app.post('/api/tts', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
      return;
    }

    const { text, voice = 'Zephyr', language = 'en-IN' } = req.body as {
      text?: string;
      voice?: string;
      language?: string;
    };

    const cleanText = typeof text === 'string' ? text.trim().slice(0, 360) : '';
    if (!cleanText) {
      res.status(400).json({ error: 'Text is required.' });
      return;
    }

    const safeVoice = Object.prototype.hasOwnProperty.call(TTS_STYLES, voice) ? voice : 'Zephyr';
    const cacheKey = `${safeVoice}|${language}|${cleanText.toLowerCase()}`;
    const cached = ttsCache.get(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: cleanText,
          annotations: [
            {
              type: 'speech_metadata',
              style: TTS_STYLES[safeVoice],
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [{ language, voice: safeVoice }],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'No audio returned from TTS model.' });
      return;
    }

    const payload = {
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
    };

    if (cleanText.length <= 90) {
      if (ttsCache.size > 60) {
        const firstKey = ttsCache.keys().next().value;
        if (firstKey) ttsCache.delete(firstKey);
      }
      ttsCache.set(cacheKey, payload);
    }

    res.json(payload);
  } catch (err: unknown) {
    const errorObj = err as { status?: number; message?: string };
    const status = typeof errorObj?.status === 'number' && errorObj.status >= 400 ? errorObj.status : 500;
    console.error('[Viku TTS Error]', errorObj?.message);
    res.status(status).json({ error: errorObj?.message || 'TTS generation failed.' });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Viku server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
