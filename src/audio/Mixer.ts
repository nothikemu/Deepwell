/** Plays cues after a user gesture, with voice limits and tab suspension. Silent is fine. */
import { CUES, type CueId } from "./Cues";

export class Mixer {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private readonly lastPlayed = new Map<CueId, number>();
  private readonly voices = new Map<CueId, number>();
  private muted = false;

  /** Browsers only allow audio after a gesture; call from one. */
  unlock(): void {
    if (this.context || typeof AudioContext === "undefined") return;
    this.context = new AudioContext();
    this.master = this.context.createGain();
    this.level();
    this.master.connect(this.context.destination);
    this.effects = this.context.createGain();
    this.effects.connect(this.master);
    this.warnings = this.context.createGain();
    this.warnings.connect(this.master);
    this.level();
    const length = Math.floor(this.context.sampleRate * 0.25);
    this.noise = this.context.createBuffer(1, length, this.context.sampleRate);
    const data = this.noise.getChannelData(0);
    let state = 1;
    for (let i = 0; i < length; i += 1) {
      state = (state * 16807) % 2147483647;
      data[i] = (state / 2147483647) * 2 - 1;
    }
  }

  private volume = 1;
  private effectsLevel = 1;
  private warningsLevel = 1;
  private effects: GainNode | null = null;
  private warnings: GainNode | null = null;

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.level();
  }

  setVolume(volume: number, effects = this.effectsLevel, warnings = this.warningsLevel): void {
    this.volume = volume;
    this.effectsLevel = effects;
    this.warningsLevel = warnings;
    this.level();
  }

  private level(): void {
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.6 * this.volume;
    if (this.effects) this.effects.gain.value = this.effectsLevel;
    if (this.warnings) this.warnings.gain.value = this.warningsLevel;
  }

  play(id: CueId): void {
    const context = this.context;
    if (!context || !this.master || !this.noise || this.muted || context.state !== "running")
      return;
    const cue = CUES[id];
    const now = context.currentTime;
    if (now - (this.lastPlayed.get(id) ?? -1) < cue.minInterval) return;
    if ((this.voices.get(id) ?? 0) >= cue.maxVoices) return;
    this.lastPlayed.set(id, now);
    this.voices.set(id, (this.voices.get(id) ?? 0) + 1);

    const envelope = context.createGain();
    envelope.gain.setValueAtTime(cue.gain, now);
    envelope.gain.exponentialRampToValueAtTime(0.001, now + cue.shape.seconds);
    envelope.connect((cue.bus === "warnings" ? this.warnings : this.effects) ?? this.master);

    let source: AudioScheduledSourceNode;
    if (cue.shape.kind === "noise") {
      const buffer = context.createBufferSource();
      buffer.buffer = this.noise;
      const filter = context.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = cue.shape.frequency;
      filter.Q.value = cue.shape.q;
      buffer.connect(filter).connect(envelope);
      source = buffer;
    } else {
      const tone = context.createOscillator();
      tone.type = cue.shape.wave;
      tone.frequency.setValueAtTime(cue.shape.from, now);
      tone.frequency.exponentialRampToValueAtTime(cue.shape.to, now + cue.shape.seconds);
      tone.connect(envelope);
      source = tone;
    }
    source.onended = () => {
      this.voices.set(id, Math.max(0, (this.voices.get(id) ?? 1) - 1));
      envelope.disconnect();
    };
    source.start(now);
    source.stop(now + cue.shape.seconds);
  }

  suspend(): void {
    void this.context?.suspend();
  }

  resume(): void {
    void this.context?.resume();
  }

  dispose(): void {
    void this.context?.close();
    this.context = null;
  }
}
