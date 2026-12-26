// Dźwięk rusza po pierwszej interakcji; głośność ma twardy limit i kompresor.
import { opening, Voice } from './voice.ts';

const QUACKS = ['quack1', 'quack2', 'quack3', 'quack4'];
const SPLASHES = ['splash1', 'splash2', 'splash3', 'splash4'];
/** Najwyższe wzmocnienie całości, także przy suwaku na 100%. */
const MAX_GAIN = 0.7;
const GAP = { quack: 0.6, splash: 0.12 };

export class Sound {
  private context: AudioContext | null = null;
  private master!: GainNode;
  private ambientGain!: GainNode;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly shapes = new Map<string, Float32Array>();
  private quacked = -Infinity;
  private readonly last = { quack: -1, splash: -1 };
  private volume = 0.7;
  private ambient = true;

  /** Wołać z obsługi zdarzenia użytkownika: tylko wtedy przeglądarka pozwala grać. */
  unlock(): void {
    if (this.context) {
      if (this.context.state === 'suspended' && !document.hidden) void this.context.resume();
      return;
    }
    const context = new AudioContext();
    this.context = context;
    const limiter = new DynamicsCompressorNode(context, { threshold: -12, knee: 0, ratio: 20, attack: 0.003, release: 0.2 });
    this.master = new GainNode(context, { gain: this.volume * MAX_GAIN });
    this.master.connect(limiter).connect(context.destination);
    this.ambientGain = new GainNode(context, { gain: 0 });
    this.ambientGain.connect(this.master);
    void context.resume();
    void this.load();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void context.suspend();
      else void context.resume();
    });
  }

  get state(): string {
    return this.context?.state ?? 'locked';
  }

  get loaded(): number {
    return this.buffers.size;
  }

  settings(volume: number, ambient: boolean): void {
    this.volume = volume;
    this.ambient = ambient;
    if (!this.context) return;
    this.master.gain.value = volume * MAX_GAIN;
    this.ambientGain.gain.value = ambient ? 0.45 : 0;
  }

  /** Kwaknięcie jednej kaczki; `null`, gdy przed chwilą odezwała się inna. Przebieg dzioba działa też bez dźwięku. */
  quack(gain = 0.55): Voice | null {
    const now = performance.now() / 1000;
    if (now - this.quacked < GAP.quack) return null;
    this.quacked = now;
    const played = this.play('quack', QUACKS, gain, 0.92, 1.12);
    return played ? new Voice(this.shapes.get(played.name), played.tempo, this.context!.outputLatency || 0) : new Voice();
  }

  splash(gain = 0.4): void {
    this.play('splash', SPLASHES, gain, 0.9, 1.15);
  }

  private play(kind: keyof typeof GAP, names: string[], gain: number, slow: number, fast: number): { name: string; tempo: number } | null {
    const context = this.context;
    if (!context || context.state !== 'running' || context.currentTime - this.last[kind] < GAP[kind]) return null;
    const name = names[Math.floor(Math.random() * names.length)]!;
    const buffer = this.buffers.get(name);
    if (!buffer) return null;
    this.last[kind] = context.currentTime;
    const tempo = slow + Math.random() * (fast - slow);
    const source = new AudioBufferSourceNode(context, { buffer, playbackRate: tempo });
    source.connect(new GainNode(context, { gain })).connect(this.master);
    source.start();
    return { name, tempo };
  }

  private async load(): Promise<void> {
    const context = this.context!;
    await Promise.all([...QUACKS, ...SPLASHES, 'ambient'].map(async (name) => {
      try {
        const response = await fetch(`assets/audio/${name}.mp3`);
        const buffer = await context.decodeAudioData(await response.arrayBuffer());
        this.buffers.set(name, buffer);
        if (QUACKS.includes(name)) this.shapes.set(name, opening(buffer.getChannelData(0), buffer.sampleRate));
        if (name === 'ambient') {
          const source = new AudioBufferSourceNode(context, { buffer, loop: true });
          source.connect(this.ambientGain);
          source.start();
          this.ambientGain.gain.setTargetAtTime(this.ambient ? 0.45 : 0, context.currentTime, 1);
        }
      } catch (error) {
        // Bez dźwięku gra działa dalej.
        console.warn(`Nie wczytano dźwięku ${name}`, error);
      }
    }));
  }
}
