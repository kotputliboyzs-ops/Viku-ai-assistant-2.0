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
  'add_task',
  'add_event',
  'add_expense',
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
  let sensitive = false;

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
      sensitive = true;
      const platform = String(args.platform || 'whatsapp');
      const recipient = String(args.recipient || 'Contact');
      const msg = String(args.message || '');
      const matched = findContact(contacts, recipient);
      const digits = (matched?.phone || recipient).replace(/[^\d+]/g, '');
      if (platform === 'whatsapp') {
        launchUrl =
          digits.length >= 7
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
      sensitive = true;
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
    case 'add_task': {
      summary = `Task added: ${String(args.title || 'Task')}`;
      break;
    }
    case 'add_event': {
      summary = `Event: ${String(args.title || 'Event')} (${String(args.date || 'Today')})`;
      break;
    }
    case 'add_expense': {
      const amt = Number(args.amount || 0);
      summary = `Expense: ₹${amt} · ${String(args.label || 'Item')}`;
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

  return { name, args, launchUrl, launchLabel, summary, sensitive };
}

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description: 'Short, warm spoken reply (1-2 sentences max, no markdown). Match user language (Hinglish/Hindi/English).',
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
          date: { type: 'string' },
          label: { type: 'string' },
          amount: { type: 'number' },
          category: { type: 'string' },
          kind: { type: 'string', enum: ['event', 'birthday', 'reminder'] },
          priority: { type: 'string', enum: ['low', 'medium', 'high'] },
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
app.use(express.json({ limit: '10mb' }));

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
      memory = [],
      personality = 'Friendly',
      language = 'Hinglish',
    } = req.body as {
      command?: string;
      history?: Array<{ role: 'user' | 'assistant'; text: string }>;
      deviceState?: Record<string, unknown>;
      contacts?: ContactRef[];
      memory?: Array<{ key: string; value: string }>;
      personality?: string;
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

    const memoryText =
      Array.isArray(memory) && memory.length > 0
        ? memory.slice(0, 20).map((m) => `${m.key}: ${m.value}`).join('; ')
        : 'None';

    const personalityGuide: Record<string, string> = {
      Friendly: 'Warm, caring, natural human friend tone like Apple Siri.',
      Professional: 'Polite, articulate, calm executive assistant tone.',
      Playful: 'Witty, upbeat, lighthearted and cheerful tone.',
      Concise: 'Crisp, ultra-short, straight-to-the-point tone.',
    };

    const systemInstruction = `You are Viku, an advanced Apple Siri-inspired personal AI assistant.
Personality: ${personality} — ${personalityGuide[personality] || personalityGuide.Friendly}
Language: ${language} (natural Roman Hinglish if Hinglish).
Reply in 1-2 short natural spoken sentences with NO markdown or bullet lists.
Available appIds: ${Object.keys(APP_LINKS).join(', ')}.
Saved contacts: ${contactListText}.
User-approved memory/preferences: ${memoryText}.
Phone state: ${JSON.stringify(deviceState)}.
Today: ${new Date().toISOString().slice(0, 10)}.
Action rules:
- Open app -> open_app.
- Toggle setting (wifi/bluetooth/torch/dnd/airplane/ringer/hotspot/location/saver) -> toggle_setting.
- Adjust volume/brightness (0-100) -> adjust_level.
- Set timer -> set_timer (seconds + label). Alarm -> set_alarm (HH:MM 24h + label).
- Send WhatsApp/SMS/email -> send_message. Call -> make_call.
- Music -> play_music.
- Save note -> take_note. Add to-do task -> add_task (title, priority low/medium/high, optional date).
- Calendar event / birthday / reminder -> add_event (title, date YYYY-MM-DD, time HH:MM, kind event|birthday|reminder).
- Track expense -> add_expense (label, amount number, category Food|Travel|Bills|Shopping|Health|Other).
- Web/YouTube/Maps search -> search_web.
- General knowledge, math, explanation, translation, advice -> actions: [], give a clear accurate answer in reply.`;

    const contextSnippet =
      Array.isArray(history) && history.length > 0
        ? history.slice(-6).map((h) => `${h.role === 'user' ? 'U' : 'V'}: ${h.text}`).join('\n')
        : '';

    const prompt = contextSnippet ? `${contextSnippet}\nU: ${trimmed}` : trimmed;

    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: prompt,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'minimal' },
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

// Real AI Studio writing / translation / summarization / explanation endpoint
app.post('/api/smart-write', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured. Please check Settings > Secrets.' });
      return;
    }

    const {
      task = 'ask',
      text = '',
      targetLanguage = 'Hindi',
      tone = 'Professional',
      language = 'Hinglish',
    } = req.body as {
      task?: string;
      text?: string;
      targetLanguage?: string;
      tone?: string;
      language?: string;
    };

    const inputText = typeof text === 'string' ? text.trim().slice(0, 12000) : '';
    if (!inputText) {
      res.status(400).json({ error: 'Please enter some text or a prompt.' });
      return;
    }

    const instructions: Record<string, string> = {
      translate: `Translate the user's text accurately and naturally into ${targetLanguage}. Output ONLY the translated text without preamble.`,
      summarize: `Summarize the user's text clearly in 3-5 concise bullet points in ${language}.`,
      explain: `Explain this topic clearly and simply in ${language} so anyone can understand it easily, using short sections and one relatable example.`,
      email: `Draft a crisp, ready-to-send ${tone.toLowerCase()} email based on the user's request. Include a Subject line and polite closing.`,
      message: `Write a clean, natural ${tone.toLowerCase()} WhatsApp/SMS message or short application based on the user's prompt.`,
      ask: `You are Viku, a highly intelligent personal AI assistant. Answer accurately, clearly, and helpfully in ${language}.`,
    };

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputText,
      system_instruction: instructions[task] || instructions.ask,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const result = (interaction.output_text ?? '').trim();
    if (!result) {
      res.status(502).json({ error: 'No response generated. Please try again.' });
      return;
    }

    res.json({ result });
  } catch (err: unknown) {
    const errorObj = err as { status?: number; message?: string };
    const status = typeof errorObj?.status === 'number' && errorObj.status >= 400 ? errorObj.status : 500;
    console.error('[SmartWrite Error]', errorObj?.message);
    res.status(status).json({ error: errorObj?.message || 'AI request failed.' });
  }
});

// Real multimodal Image & Document Understanding endpoint
app.post('/api/analyze', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
      return;
    }

    const {
      prompt = 'Describe and extract key insights from this content clearly.',
      imageBase64,
      mimeType = 'image/jpeg',
      documentText = '',
      language = 'Hinglish',
    } = req.body as {
      prompt?: string;
      imageBase64?: string;
      mimeType?: string;
      documentText?: string;
      language?: string;
    };

    const contentBlocks: Array<
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'text'; text: string }
    > = [];

    if (typeof imageBase64 === 'string' && imageBase64.length > 20) {
      const cleanB64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
      contentBlocks.push({
        type: 'image',
        mime_type: mimeType || 'image/jpeg',
        data: cleanB64,
      });
    }

    const docSnippet = typeof documentText === 'string' ? documentText.trim().slice(0, 15000) : '';
    const fullPrompt = docSnippet
      ? `${prompt}\n\nDocument text:\n${docSnippet}`
      : prompt;

    if (!contentBlocks.length && !docSnippet) {
      res.status(400).json({ error: 'Upload an image or paste document text to analyze.' });
      return;
    }

    contentBlocks.push({ type: 'text', text: fullPrompt });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: contentBlocks,
      system_instruction: `You are Viku's visual & document AI assistant. Respond clearly in ${language} with crisp takeaways, extracted text/numbers if relevant, and helpful next steps.`,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const result = (interaction.output_text ?? '').trim();
    if (!result) {
      res.status(502).json({ error: 'Could not analyze the provided file.' });
      return;
    }

    res.json({ result });
  } catch (err: unknown) {
    const errorObj = err as { status?: number; message?: string };
    const status = typeof errorObj?.status === 'number' && errorObj.status >= 400 ? errorObj.status : 500;
    console.error('[Analyze Error]', errorObj?.message);
    res.status(status).json({ error: errorObj?.message || 'Image/document analysis failed.' });
  }
});

// Real Live Weather via Open-Meteo (free, no API key)
const WMO_LABELS: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Foggy',
  48: 'Icy fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  71: 'Light snow',
  73: 'Snow',
  80: 'Rain showers',
  81: 'Heavy showers',
  95: 'Thunderstorm',
};

app.get('/api/weather', async (req: Request, res: Response) => {
  try {
    const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
    const latParam = req.query.lat ? Number(req.query.lat) : NaN;
    const lonParam = req.query.lon ? Number(req.query.lon) : NaN;

    let lat = latParam;
    let lon = lonParam;
    let placeName = city || 'Current Location';

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      const q = city || 'Jaipur';
      const geoResp = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=en&format=json`
      );
      if (!geoResp.ok) throw new Error('Geocoding failed');
      const geoData = (await geoResp.json()) as {
        results?: Array<{ name: string; country?: string; latitude: number; longitude: number; admin1?: string }>;
      };
      const first = geoData.results?.[0];
      if (!first) {
        res.status(404).json({ error: `City "${q}" not found.` });
        return;
      }
      lat = first.latitude;
      lon = first.longitude;
      placeName = [first.name, first.admin1, first.country].filter(Boolean).join(', ');
    }

    const wxResp = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&timezone=auto`
    );
    if (!wxResp.ok) throw new Error('Weather API failed');
    const wx = (await wxResp.json()) as {
      current?: {
        temperature_2m: number;
        relative_humidity_2m: number;
        apparent_temperature: number;
        weather_code: number;
        wind_speed_10m: number;
      };
      daily?: {
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
      };
    };

    const cur = wx.current;
    if (!cur) throw new Error('No current weather data');

    res.json({
      location: placeName,
      tempC: Math.round(cur.temperature_2m),
      feelsLikeC: Math.round(cur.apparent_temperature),
      humidity: cur.relative_humidity_2m,
      windKmh: Math.round(cur.wind_speed_10m),
      condition: WMO_LABELS[cur.weather_code] || 'Partly cloudy',
      highC: wx.daily?.temperature_2m_max?.[0] !== undefined ? Math.round(wx.daily.temperature_2m_max[0]) : undefined,
      lowC: wx.daily?.temperature_2m_min?.[0] !== undefined ? Math.round(wx.daily.temperature_2m_min[0]) : undefined,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unable to fetch weather.';
    res.status(502).json({ error: msg });
  }
});

// Real Live Currency Exchange Rates via Frankfurter API (free, no API key)
app.get('/api/rates', async (req: Request, res: Response) => {
  try {
    const base = typeof req.query.base === 'string' ? req.query.base.toUpperCase().slice(0, 3) : 'USD';
    const resp = await fetch(`https://api.frankfurter.app/latest?from=${encodeURIComponent(base)}`);
    if (!resp.ok) throw new Error('Exchange rate service unavailable.');
    const data = (await resp.json()) as { base: string; date: string; rates: Record<string, number> };
    res.json({ base: data.base, date: data.date, rates: { [data.base]: 1, ...data.rates } });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load live exchange rates.';
    res.status(502).json({ error: msg });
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

type TtsModelId = 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';

const TTS_MODELS: TtsModelId[] = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
const ttsModelState: Record<TtsModelId, { recentCalls: number[]; cooldownUntil: number }> = {
  'gemini-3.8-flash-lite-tts': { recentCalls: [], cooldownUntil: 0 },
  'gemini-3.8-flash-tts': { recentCalls: [], cooldownUntil: 0 },
};

const ttsCache = new Map<string, { audioBase64: string; mimeType: string }>();
const ttsPcmCache = new Map<string, Buffer>();

function parseRetrySeconds(message: string): number {
  const m = message.match(/retry in\s+(\d+(?:\.\d+)?)\s*s/i);
  if (m) return Math.max(5, Math.min(65, Math.ceil(Number(m[1]))));
  return 20;
}

function getAvailableTtsModels(now: number): { models: TtsModelId[]; minRetrySec: number } {
  const windowMs = 62_000;
  const available: TtsModelId[] = [];
  let minRetrySec = 60;

  for (const model of TTS_MODELS) {
    const st = ttsModelState[model];
    while (st.recentCalls.length > 0 && now - st.recentCalls[0] > windowMs) {
      st.recentCalls.shift();
    }
    if (now < st.cooldownUntil) {
      minRetrySec = Math.min(minRetrySec, Math.max(2, Math.ceil((st.cooldownUntil - now) / 1000)));
      continue;
    }
    if (st.recentCalls.length >= 3) {
      const wait = Math.max(2, Math.ceil((st.recentCalls[0] + windowMs - now) / 1000));
      minRetrySec = Math.min(minRetrySec, wait);
      continue;
    }
    available.push(model);
  }
  return { models: available, minRetrySec: available.length ? 0 : Math.max(3, minRetrySec) };
}

function markTtsCall(model: TtsModelId, now: number) {
  ttsModelState[model].recentCalls.push(now);
}

function markTtsCooldown(model: TtsModelId, retrySec: number) {
  ttsModelState[model].cooldownUntil = Date.now() + retrySec * 1000;
}

// Low-latency real-time streaming HD human voice (raw 24kHz mono 16-bit LE PCM)
app.post('/api/tts/stream', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.json({ fallback: true, reason: 'missing_key', retryAfterSec: 60 });
    return;
  }

  const { text, voice = 'Zephyr', language = 'en-IN' } = req.body as {
    text?: string;
    voice?: string;
    language?: string;
  };

  const cleanText = typeof text === 'string' ? text.trim().slice(0, 320) : '';
  if (!cleanText) {
    res.status(400).json({ error: 'Text is required.' });
    return;
  }

  const safeVoice = Object.prototype.hasOwnProperty.call(TTS_STYLES, voice) ? voice : 'Zephyr';
  const cacheKey = `${safeVoice}|${language}|${cleanText.toLowerCase()}`;
  const cachedPcm = ttsPcmCache.get(cacheKey);
  if (cachedPcm) {
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('X-TTS-Format', 'pcm-24000');
    res.setHeader('X-TTS-Cached', '1');
    res.end(cachedPcm);
    return;
  }

  const now = Date.now();
  const { models, minRetrySec } = getAvailableTtsModels(now);
  if (!models.length) {
    res.json({ fallback: true, reason: 'rate_limited', retryAfterSec: minRetrySec });
    return;
  }

  let headersSent = false;
  let lastRetry = 15;

  for (const model of models) {
    try {
      markTtsCall(model, Date.now());
      const stream = await audioAi.interactions.create({
        model,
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
        stream: true,
        store: false,
      });

      const chunks: Buffer[] = [];
      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta.type === 'audio' && event.delta.data) {
          const buf = Buffer.from(event.delta.data, 'base64');
          if (buf.length === 0) continue;
          if (!headersSent) {
            headersSent = true;
            res.setHeader('Content-Type', 'application/octet-stream');
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('X-TTS-Format', 'pcm-24000');
            res.setHeader('X-TTS-Model', model);
          }
          chunks.push(buf);
          res.write(buf);
        }
      }

      if (headersSent) {
        if (cleanText.length <= 180 && chunks.length > 0) {
          if (ttsPcmCache.size > 120) {
            const firstKey = ttsPcmCache.keys().next().value;
            if (firstKey) ttsPcmCache.delete(firstKey);
          }
          ttsPcmCache.set(cacheKey, Buffer.concat(chunks));
        }
        res.end();
        return;
      }
    } catch (err: unknown) {
      const errorObj = err as { status?: number; message?: string };
      const message = String(errorObj?.message || '');
      const isRateLimit = errorObj?.status === 429 || /429|rate limit|quota/i.test(message);
      if (isRateLimit) {
        lastRetry = parseRetrySeconds(message);
        markTtsCooldown(model, lastRetry);
      } else {
        console.warn(`[Viku TTS Stream Fallback: ${model}]`, message);
        markTtsCooldown(model, 12);
      }
      if (headersSent) {
        res.end();
        return;
      }
      // Seamlessly try the next HD Gemini TTS model before falling back
    }
  }

  res.json({ fallback: true, reason: 'rate_limited', retryAfterSec: Math.min(lastRetry, 20) });
});

app.post('/api/tts', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.json({ fallback: true, reason: 'missing_key', retryAfterSec: 60 });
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

    const { models, minRetrySec } = getAvailableTtsModels(Date.now());
    if (!models.length) {
      res.json({ fallback: true, reason: 'rate_limited', retryAfterSec: minRetrySec });
      return;
    }

    let lastRetry = 15;
    for (const model of models) {
      try {
        markTtsCall(model, Date.now());
        const interaction = await audioAi.interactions.create({
          model,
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
        if (!audio?.data) continue;

        const payload = {
          audioBase64: audio.data,
          mimeType: audio.mime_type || 'audio/wav',
        };

        if (cleanText.length <= 180) {
          if (ttsCache.size > 120) {
            const firstKey = ttsCache.keys().next().value;
            if (firstKey) ttsCache.delete(firstKey);
          }
          ttsCache.set(cacheKey, payload);
        }

        res.json(payload);
        return;
      } catch (err: unknown) {
        const errorObj = err as { status?: number; message?: string };
        const message = String(errorObj?.message || '');
        const isRateLimit = errorObj?.status === 429 || /429|rate limit|quota/i.test(message);
        if (isRateLimit) {
          lastRetry = parseRetrySeconds(message);
          markTtsCooldown(model, lastRetry);
        } else {
          console.warn(`[Viku TTS Fallback: ${model}]`, message);
          markTtsCooldown(model, 12);
        }
      }
    }

    res.json({ fallback: true, reason: 'rate_limited', retryAfterSec: Math.min(lastRetry, 20) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'TTS generation failed.';
    console.warn('[Viku TTS Fallback]', message);
    res.json({ fallback: true, reason: 'tts_unavailable', retryAfterSec: 15 });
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
