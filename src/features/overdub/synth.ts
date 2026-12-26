import { DRUMS, LAYERS, PITCH_ROWS, type Position } from '../../../shared/overdub/sheet';

/** A minor pentatonic. Any two of these sound fine together, so nobody can draw a wrong note. */
const SCALE = [0, 3, 5, 7, 10];
const LOWEST_NOTE: Record<string, number> = { bass: 33, keys: 45, pad: 45 };

export function frequencyOf({ layer, row }: Position): number {
  const pitch = PITCH_ROWS - 1 - row;
  const semitones = Math.floor(pitch / SCALE.length) * 12 + (SCALE[pitch % SCALE.length] ?? 0);
  const midi = (LOWEST_NOTE[LAYERS[layer] ?? ''] ?? 45) + semitones;
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Every sound is made from oscillators and noise. There are no samples to download. */
export class Synth {
  private readonly context: BaseAudioContext;
  private readonly output: GainNode;
  private readonly room: GainNode;
  private readonly noise: AudioBuffer;

  constructor(context: BaseAudioContext) {
    this.context = context;
    this.noise = makeNoise(context, 1, () => 1);

    const limiter = new DynamicsCompressorNode(context, { threshold: -14, ratio: 6, attack: 0.004, release: 0.18 });
    // The limiter boosts what it squashes, so bring the result back below clipping.
    limiter.connect(new GainNode(context, { gain: 0.7 })).connect(context.destination);
    this.output = new GainNode(context, { gain: 0.8 });
    this.output.connect(limiter);

    // Noise that dies away over two seconds is a passable recording of a room.
    const echo = new ConvolverNode(context, { buffer: makeNoise(context, 2, (t) => (1 - t) ** 3) });
    this.room = new GainNode(context, { gain: 0.35 });
    this.room.connect(echo).connect(limiter);
  }

  play(position: Position, at: number, seconds: number): void {
    if (position.layer === DRUMS) this.drum(position.row, at);
    else if (LAYERS[position.layer] === 'bass') this.bass(frequencyOf(position), at, seconds);
    else if (LAYERS[position.layer] === 'keys') this.keys(frequencyOf(position), at);
    else this.pad(frequencyOf(position), at, seconds);
  }

  private bass(frequency: number, at: number, seconds: number): void {
    const end = at + seconds;
    const level = this.envelope(this.output, [[at, 0], [at + 0.01, 0.2], [end - 0.03, 0.15], [end + 0.05, 0]]);
    const filter = new BiquadFilterNode(this.context, { type: 'lowpass', Q: 3 });
    filter.frequency.setValueAtTime(1100, at);
    filter.frequency.exponentialRampToValueAtTime(260, at + 0.25);
    filter.connect(level);
    this.tone('sawtooth', frequency, at, end + 0.05).connect(filter);
    this.tone('sine', frequency, at, end + 0.05).connect(level);
  }

  /** An electric piano: one sine wave bends the pitch of another, less and less as it rings. */
  private keys(frequency: number, at: number): void {
    const end = at + 1.1;
    const level = this.envelope(this.output, [[at, 0], [at + 0.004, 0.27], [at + 0.3, 0.1], [end, 0]]);
    level.connect(this.room);
    const carrier = this.tone('sine', frequency, at, end);
    const bend = new GainNode(this.context);
    bend.gain.setValueAtTime(frequency * 2.2, at);
    bend.gain.exponentialRampToValueAtTime(frequency * 0.05, at + 0.35);
    this.tone('sine', frequency * 2, at, end).connect(bend).connect(carrier.frequency);
    carrier.connect(level);
  }

  private pad(frequency: number, at: number, seconds: number): void {
    const end = at + seconds;
    const attack = Math.min(0.25, seconds / 2);
    const level = this.envelope(this.output, [[at, 0], [at + attack, 0.075], [end, 0.065], [end + 0.4, 0]]);
    level.connect(this.room);
    const filter = new BiquadFilterNode(this.context, { type: 'lowpass', frequency: 1500 });
    filter.connect(level);
    for (const detune of [-8, 7]) this.tone('sawtooth', frequency, at, end + 0.4, detune).connect(filter);
  }

  private drum(row: number, at: number): void {
    if (row === 2) {
      const level = this.envelope(this.output, [[at, 0], [at + 0.003, 0.75], [at + 0.32, 0]]);
      const kick = this.tone('sine', 150, at, at + 0.34);
      kick.frequency.setValueAtTime(150, at);
      kick.frequency.exponentialRampToValueAtTime(46, at + 0.1);
      kick.connect(level);
    } else if (row === 1) {
      const level = this.envelope(this.output, [[at, 0], [at + 0.002, 0.26], [at + 0.17, 0]]);
      level.connect(this.room);
      this.hiss('bandpass', 1900, at, 0.18).connect(level);
      this.tone('triangle', 185, at, at + 0.1).connect(level);
    } else {
      const level = this.envelope(this.output, [[at, 0], [at + 0.001, 0.12], [at + 0.05, 0]]);
      this.hiss('highpass', 7500, at, 0.06).connect(level);
    }
  }

  private envelope(output: AudioNode, points: [time: number, level: number][]): GainNode {
    const node = new GainNode(this.context, { gain: 0 });
    points.forEach(([time, level], i) => {
      if (i === 0) node.gain.setValueAtTime(level, time);
      else node.gain.linearRampToValueAtTime(level, time);
    });
    node.connect(output);
    return node;
  }

  private tone(type: OscillatorType, frequency: number, from: number, to: number, detune = 0): OscillatorNode {
    const oscillator = new OscillatorNode(this.context, { type, frequency, detune });
    oscillator.start(from);
    oscillator.stop(to);
    return oscillator;
  }

  private hiss(type: BiquadFilterType, frequency: number, at: number, seconds: number): AudioNode {
    const source = new AudioBufferSourceNode(this.context, { buffer: this.noise });
    source.start(at, 0, seconds);
    return source.connect(new BiquadFilterNode(this.context, { type, frequency }));
  }
}

function makeNoise(context: BaseAudioContext, seconds: number, level: (progress: number) => number): AudioBuffer {
  const length = Math.floor(seconds * context.sampleRate);
  const buffer = new AudioBuffer({ length, sampleRate: context.sampleRate, numberOfChannels: 2 });
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * level(i / length);
  }
  return buffer;
}
