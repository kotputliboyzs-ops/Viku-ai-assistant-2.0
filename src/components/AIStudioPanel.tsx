import React, { useEffect, useState } from 'react';
import {
  Calculator,
  CloudSun,
  Copy,
  FileImage,
  Globe,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Send,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { isAndroidApk } from '../utils/nativeBridge';

interface AIStudioPanelProps {
  language: 'Hinglish' | 'Hindi' | 'English';
  onSpeakText: (text: string) => void;
}

type SmartTool = 'ask' | 'translate' | 'summarize' | 'explain' | 'email' | 'message';

interface WeatherData {
  location: string;
  tempC: number;
  feelsLikeC: number;
  humidity: number;
  windKmh: number;
  condition: string;
  highC?: number;
  lowC?: number;
}

const TOOL_OPTIONS: Array<{ id: SmartTool; label: string; placeholder: string }> = [
  { id: 'ask', label: 'Ask AI', placeholder: 'Ask any general knowledge or coding question...' },
  { id: 'translate', label: 'Translate', placeholder: 'Paste text to translate accurately...' },
  { id: 'summarize', label: 'Summarize', placeholder: 'Paste a long article, note, or paragraph...' },
  { id: 'explain', label: 'Explain', placeholder: 'Topic to explain simply (e.g. Black holes, SIP)...' },
  { id: 'email', label: 'Write Email', placeholder: 'e.g. Leave request email for 2 days to my manager...' },
  { id: 'message', label: 'Draft Message', placeholder: 'e.g. Polite WhatsApp follow-up about payment...' },
];

const CURRENCIES = ['USD', 'INR', 'EUR', 'GBP', 'AED', 'JPY', 'CAD', 'AUD'];

export const AIStudioPanel: React.FC<AIStudioPanelProps> = ({ language, onSpeakText }) => {
  const isOfflineApk = isAndroidApk() || (typeof window !== 'undefined' && window.location.hostname === 'appassets.androidplatform.net');

  // Smart AI tool state
  const [tool, setTool] = useState<SmartTool>('ask');
  const [prompt, setPrompt] = useState('');
  const [targetLang, setTargetLang] = useState('Hindi');
  const [tone, setTone] = useState('Professional');
  const [aiResult, setAiResult] = useState('');
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  // Image & Document Analyzer state
  const [docText, setDocText] = useState('');
  const [imageData, setImageData] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [analyzePrompt, setAnalyzePrompt] = useState('Summarize and extract key information clearly.');
  const [analyzeResult, setAnalyzeResult] = useState('');
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [analyzeLoading, setAnalyzeLoading] = useState(false);

  // Weather & Navigation state
  const [cityInput, setCityInput] = useState('Jaipur');
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [weatherErr, setWeatherErr] = useState<string | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [mapDest, setMapDest] = useState('');

  // Calculator & Currency Converter
  const [calcExpr, setCalcExpr] = useState('');
  const [calcOut, setCalcOut] = useState('');
  const [amount, setAmount] = useState('100');
  const [fromCur, setFromCur] = useState('USD');
  const [toCur, setToCur] = useState('INR');
  const [rates, setRates] = useState<Record<string, number> | null>(null);
  const [rateDate, setRateDate] = useState('');
  const [rateErr, setRateErr] = useState<string | null>(null);

  const runSmartTool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setAiLoading(true);
    setAiError(null);
    setAiResult('');
    try {
      const resp = await fetch('/api/smart-write', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ task: tool, text: prompt, targetLanguage: targetLang, tone, language }),
      });
      const data = (await resp.json()) as { result?: string; error?: string };
      if (!resp.ok) throw new Error(data.error || 'AI service unavailable.');
      setAiResult(data.result || '');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach AI server.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type.startsWith('text/')) {
      const reader = new FileReader();
      reader.onload = () => setDocText(String(reader.result || ''));
      reader.readAsText(file);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImageData({
        base64: String(reader.result || ''),
        mimeType: file.type || 'image/jpeg',
        name: file.name,
      });
    };
    reader.readAsDataURL(file);
  };

  const runAnalyze = async () => {
    setAnalyzeLoading(true);
    setAnalyzeError(null);
    setAnalyzeResult('');
    try {
      const resp = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: analyzePrompt,
          imageBase64: imageData?.base64,
          mimeType: imageData?.mimeType,
          documentText: docText,
          language,
        }),
      });
      const data = (await resp.json()) as { result?: string; error?: string };
      if (!resp.ok) throw new Error(data.error || 'Analysis failed.');
      setAnalyzeResult(data.result || '');
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : 'Could not analyze file.');
    } finally {
      setAnalyzeLoading(false);
    }
  };

  const fetchWeather = async (cityOverride?: string, coords?: { lat: number; lon: number }) => {
    setWeatherLoading(true);
    setWeatherErr(null);
    try {
      const qs = coords
        ? `lat=${coords.lat}&lon=${coords.lon}`
        : `city=${encodeURIComponent(cityOverride ?? cityInput)}`;
      const resp = await fetch(`/api/weather?${qs}`);
      const data = (await resp.json()) as WeatherData & { error?: string };
      if (!resp.ok) throw new Error(data.error || 'Weather unavailable.');
      setWeather(data);
    } catch (err) {
      setWeatherErr(err instanceof Error ? err.message : 'Unable to fetch weather.');
    } finally {
      setWeatherLoading(false);
    }
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setWeatherErr('Geolocation not supported in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => fetchWeather(undefined, { lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => setWeatherErr('Location permission denied. Enter a city name instead.')
    );
  };

  const fetchRates = async (base: string) => {
    setRateErr(null);
    try {
      const resp = await fetch(`/api/rates?base=${encodeURIComponent(base)}`);
      const data = (await resp.json()) as { date: string; rates: Record<string, number>; error?: string };
      if (!resp.ok) throw new Error(data.error || 'Rate service unavailable.');
      setRates(data.rates);
      setRateDate(data.date);
    } catch (err) {
      setRateErr(err instanceof Error ? err.message : 'Could not load rates.');
    }
  };

  useEffect(() => {
    if (!isOfflineApk) {
      fetchRates(fromCur);
    }
  }, [fromCur, isOfflineApk]);

  const evalCalc = (expr: string) => {
    setCalcExpr(expr);
    const safe = expr.replace(/[^0-9+\-*/().%\s]/g, '').replace(/(\d+(?:\.\d+)?)%/g, '($1/100)');
    if (!safe.trim()) {
      setCalcOut('');
      return;
    }
    try {
      const val = Function(`"use strict"; return (${safe});`)() as number;
      setCalcOut(Number.isFinite(val) ? String(Number(val.toFixed(6))) : '');
    } catch {
      setCalcOut('');
    }
  };

  const convertedAmount =
    rates && rates[toCur] && Number.isFinite(Number(amount))
      ? (Number(amount) * rates[toCur]).toFixed(2)
      : '—';

  return (
    <div className="space-y-8">
      {isOfflineApk && (
        <div className="rounded-2xl bg-amber-500/15 border border-amber-400/35 px-4 py-3 text-xs text-amber-200">
          Offline APK mode: Calculator & Maps navigation work locally. Cloud AI writing, image analysis, live weather, and live FX rates require the connected web server.
        </div>
      )}

      {/* Smart AI Writing, Translation & Knowledge */}
      <section className="viku-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-sky-400" />
          <h2 className="font-display text-lg font-semibold">Smart AI Intelligence</h2>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {TOOL_OPTIONS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTool(t.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
                tool === t.id
                  ? 'bg-sky-500 text-white'
                  : 'viku-soft opacity-75 hover:opacity-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <form onSubmit={runSmartTool} className="space-y-3">
          {tool === 'translate' && (
            <select
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              className="viku-soft h-10 rounded-xl px-3 text-xs focus:outline-none"
            >
              {['Hindi', 'English', 'Hinglish', 'Spanish', 'French', 'German', 'Japanese', 'Arabic'].map((l) => (
                <option key={l} value={l} className="text-black">Translate to {l}</option>
              ))}
            </select>
          )}
          {(tool === 'email' || tool === 'message') && (
            <select
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className="viku-soft h-10 rounded-xl px-3 text-xs focus:outline-none"
            >
              {['Professional', 'Friendly', 'Polite', 'Short & Crisp'].map((tn) => (
                <option key={tn} value={tn} className="text-black">Tone: {tn}</option>
              ))}
            </select>
          )}

          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={TOOL_OPTIONS.find((t) => t.id === tool)?.placeholder}
            className="viku-soft w-full rounded-2xl p-3.5 text-sm focus:outline-none focus:border-sky-400"
          />

          <button
            type="submit"
            disabled={aiLoading || !prompt.trim() || isOfflineApk}
            className="h-11 px-5 rounded-xl bg-sky-500 text-white text-xs font-semibold inline-flex items-center gap-2 hover:bg-sky-400 disabled:opacity-40 transition cursor-pointer"
          >
            {aiLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span>Generate</span>
          </button>
        </form>

        {aiError && <p className="text-xs text-rose-400">{aiError}</p>}

        {aiResult && (
          <div className="viku-soft rounded-2xl p-4 space-y-3">
            <p className="text-sm whitespace-pre-wrap leading-relaxed">{aiResult}</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(aiResult)}
                className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </button>
              <button
                type="button"
                onClick={() => onSpeakText(aiResult.slice(0, 320))}
                className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Speak
              </button>
            </div>
          </div>
        )}
      </section>

      {/* AI Image & Document Analyzer */}
      <section className="viku-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <FileImage className="h-4 w-4 text-violet-400" />
          <h2 className="font-display text-lg font-semibold">Image & Document Assistant</h2>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <label className="viku-soft rounded-2xl p-4 flex flex-col items-center justify-center text-center cursor-pointer hover:border-violet-400/50 transition min-h-[110px]">
            <FileImage className="h-5 w-5 text-violet-400 mb-2" />
            <span className="text-xs font-medium">
              {imageData ? imageData.name : 'Upload image or .txt document'}
            </span>
            <span className="text-[11px] opacity-55 mt-0.5">Bills, notes, screenshots, photos</span>
            <input type="file" accept="image/*,.txt,.md,.csv" onChange={handleFilePick} className="hidden" />
          </label>
          <textarea
            value={docText}
            onChange={(e) => setDocText(e.target.value)}
            placeholder="Or paste document / screen text here to summarize or explain..."
            className="viku-soft rounded-2xl p-3 text-xs min-h-[110px] focus:outline-none"
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={analyzePrompt}
            onChange={(e) => setAnalyzePrompt(e.target.value)}
            className="viku-soft flex-1 h-11 rounded-xl px-3.5 text-sm focus:outline-none"
          />
          <button
            type="button"
            disabled={analyzeLoading || (!imageData && !docText.trim()) || isOfflineApk}
            onClick={runAnalyze}
            className="h-11 px-5 rounded-xl bg-violet-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-violet-400 disabled:opacity-40 cursor-pointer"
          >
            {analyzeLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            <span>Analyze</span>
          </button>
        </div>

        {analyzeError && <p className="text-xs text-rose-400">{analyzeError}</p>}
        {analyzeResult && (
          <div className="viku-soft rounded-2xl p-4 text-sm whitespace-pre-wrap leading-relaxed">
            {analyzeResult}
          </div>
        )}
      </section>

      {/* Live Weather & Maps Navigation */}
      <section className="grid md:grid-cols-2 gap-6">
        <div className="viku-card rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CloudSun className="h-4 w-4 text-amber-400" />
              <h3 className="font-display text-base font-semibold">Live Weather</h3>
            </div>
            <button
              type="button"
              onClick={handleUseGps}
              className="text-xs text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <MapPin className="h-3.5 w-3.5" />
              GPS
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={cityInput}
              onChange={(e) => setCityInput(e.target.value)}
              placeholder="City name..."
              className="viku-soft flex-1 h-10 rounded-xl px-3 text-sm focus:outline-none"
            />
            <button
              type="button"
              disabled={weatherLoading || isOfflineApk}
              onClick={() => fetchWeather()}
              className="h-10 px-4 rounded-xl bg-amber-500 text-black text-xs font-semibold hover:bg-amber-400 disabled:opacity-40 cursor-pointer"
            >
              {weatherLoading ? '...' : 'Check'}
            </button>
          </div>
          {weatherErr && <p className="text-xs text-rose-400">{weatherErr}</p>}
          {weather && (
            <div className="viku-soft rounded-2xl p-4 space-y-1">
              <p className="text-xs opacity-60">{weather.location}</p>
              <div className="flex items-baseline justify-between">
                <p className="font-display text-3xl font-semibold">{weather.tempC}°C</p>
                <p className="text-sm font-medium">{weather.condition}</p>
              </div>
              <p className="text-[11px] opacity-60 font-mono-num">
                Feels {weather.feelsLikeC}° · Humidity {weather.humidity}% · Wind {weather.windKmh} km/h
                {weather.highC !== undefined ? ` · H:${weather.highC}° L:${weather.lowC}°` : ''}
              </p>
            </div>
          )}
        </div>

        <div className="viku-card rounded-3xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Navigation className="h-4 w-4 text-emerald-400" />
            <h3 className="font-display text-base font-semibold">Maps & Nearby Services</h3>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={mapDest}
              onChange={(e) => setMapDest(e.target.value)}
              placeholder="Destination for directions..."
              className="viku-soft flex-1 h-10 rounded-xl px-3 text-sm focus:outline-none"
            />
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(mapDest || 'Jaipur Junction')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="h-10 px-4 rounded-xl bg-emerald-500 text-white text-xs font-semibold inline-flex items-center"
            >
              Route
            </a>
          </div>
          <div className="flex flex-wrap gap-2">
            {['Hospital', 'Petrol Pump', 'ATM', 'Restaurants', 'Pharmacy', 'Metro Station'].map((q) => (
              <a
                key={q}
                href={`https://www.google.com/maps/search/${encodeURIComponent(`${q} near me`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="viku-soft px-3 py-1.5 rounded-full text-xs hover:border-emerald-400/50 transition"
              >
                {q}
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* Calculator & Live Currency Converter */}
      <section className="grid md:grid-cols-2 gap-6">
        <div className="viku-card rounded-3xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-cyan-400" />
            <h3 className="font-display text-base font-semibold">Quick Calculator</h3>
          </div>
          <input
            type="text"
            value={calcExpr}
            onChange={(e) => evalCalc(e.target.value)}
            placeholder="e.g. (1250 * 18%) + 450"
            className="viku-soft w-full h-11 rounded-xl px-3.5 text-sm font-mono-num focus:outline-none"
          />
          <p className="font-mono-num text-2xl font-semibold text-cyan-400 min-h-[32px]">
            {calcOut ? `= ${calcOut}` : ''}
          </p>
        </div>

        <div className="viku-card rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-indigo-400" />
              <h3 className="font-display text-base font-semibold">Live Currency Converter</h3>
            </div>
            <button
              type="button"
              onClick={() => fetchRates(fromCur)}
              disabled={isOfflineApk}
              className="opacity-60 hover:opacity-100 cursor-pointer"
              aria-label="Refresh rates"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-[1fr_auto_auto] gap-2">
            <input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="viku-soft h-10 rounded-xl px-3 text-sm font-mono-num focus:outline-none"
            />
            <select value={fromCur} onChange={(e) => setFromCur(e.target.value)} className="viku-soft h-10 rounded-xl px-2 text-xs">
              {CURRENCIES.map((c) => <option key={c} value={c} className="text-black">{c}</option>)}
            </select>
            <select value={toCur} onChange={(e) => setToCur(e.target.value)} className="viku-soft h-10 rounded-xl px-2 text-xs">
              {CURRENCIES.map((c) => <option key={c} value={c} className="text-black">{c}</option>)}
            </select>
          </div>
          {rateErr ? (
            <p className="text-xs text-rose-400">{rateErr}</p>
          ) : (
            <p className="font-mono-num text-xl font-semibold text-indigo-400">
              {convertedAmount} {toCur}
              {rateDate ? <span className="text-[11px] opacity-55 font-normal ml-2">as of {rateDate}</span> : null}
            </p>
          )}
        </div>
      </section>
    </div>
  );
};
