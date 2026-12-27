// Lightweight pleasant Web Audio chord-pad player for instant "song chala" playback
const TRACKS = [
  { title: 'Midnight Lo-Fi Beat', artist: 'Viku Radio', chords: [[220, 261.63, 329.63], [174.61, 220, 261.63], [196, 246.94, 293.66], [164.81, 196, 246.94]], bpm: 92 },
  { title: 'Monsoon Chill', artist: 'Viku Radio', chords: [[261.63, 329.63, 392], [220, 261.63, 329.63], [174.61, 220, 261.63], [196, 246.94, 392]], bpm: 84 },
  { title: 'Late Night Drive', artist: 'Viku Radio', chords: [[196, 233.08, 293.66], [155.56, 196, 233.08], [174.61, 220, 261.63], [146.83, 174.61, 220]], bpm: 100 },
];

class VikuMusicEngine {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private timer: number | null = null;
  private trackIndex = 0;
  private step = 0;
  private playing = false;
  private volume = 0.7;

  private ensureContext() {
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.gain = this.ctx.createGain();
      this.gain.gain.value = Math.max(0.02, this.volume * 0.14);
      this.gain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private playBeat() {
    if (!this.playing || !this.ctx || !this.gain) return;
    const track = TRACKS[this.trackIndex % TRACKS.length];
    const chord = track.chords[this.step % track.chords.length];
    const now = this.ctx.currentTime;
    const dur = 60 / track.bpm * 2;

    chord.forEach((freq, idx) => {
      if (!this.ctx || !this.gain) return;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq * (idx === 2 ? 1 : 0.5), now);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.18 / (idx + 1), now + 0.16);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(env);
      env.connect(this.gain);
      osc.start(now);
      osc.stop(now + dur + 0.05);
    });

    this.step += 1;
  }

  public start(customTitle?: string, volPercent = 70) {
    this.volume = Math.max(0, Math.min(1, volPercent / 100));
    this.ensureContext();
    if (this.gain) {
      this.gain.gain.value = Math.max(0.01, this.volume * 0.14);
    }
    if (this.timer) window.clearInterval(this.timer);
    this.playing = true;
    const track = TRACKS[this.trackIndex % TRACKS.length];
    this.playBeat();
    const interval = Math.round((60 / track.bpm) * 2000);
    this.timer = window.setInterval(() => this.playBeat(), interval);
    return {
      title: customTitle?.trim() || track.title,
      artist: customTitle?.trim() ? 'Tap to open YouTube' : track.artist,
      isPlaying: true,
    };
  }

  public pause() {
    this.playing = false;
    if (this.timer) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  public next() {
    this.trackIndex = (this.trackIndex + 1) % TRACKS.length;
    this.step = 0;
    return this.start(undefined, Math.round(this.volume * 100));
  }

  public setVolume(volPercent: number) {
    this.volume = Math.max(0, Math.min(1, volPercent / 100));
    if (this.gain) {
      this.gain.gain.value = Math.max(0.01, this.volume * 0.14);
    }
  }
}

export const musicEngine = new VikuMusicEngine();
