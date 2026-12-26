/** Short sine blips through the Web Audio API, pitched by value. */
let context: AudioContext | null = null;

const LOWEST = 150;
const HIGHEST = 800;
const DURATION = 0.08;

/** `level` runs from 0 (smallest value) to 1 (largest). */
export function playTone(level: number) {
  context ??= new AudioContext(); // created on first use; browsers limit how many exist
  if (context.state === 'suspended') void context.resume();

  const now = context.currentTime;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.connect(gain).connect(context.destination);
  oscillator.frequency.value = LOWEST + level * (HIGHEST - LOWEST);
  gain.gain.setValueAtTime(0.12, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + DURATION);
  oscillator.start(now);
  oscillator.stop(now + DURATION);
}
