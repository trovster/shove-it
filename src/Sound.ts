import { clamp, lerp, mulberry32 } from './sim/Noise.ts'

const LOUD = 0.9

/** Every sound is synthesised, so there are no recordings to download. */
export class Sound {
  readonly ctx: BaseAudioContext
  private master: GainNode
  private shots: GainNode
  private pink: AudioBuffer
  private murmur: GainNode
  private hiss: GainNode
  private hissing: BiquadFilterNode

  /** Create this inside the first press: iOS only lets sound start from a touch. */
  constructor(muted = false, ctx: BaseAudioContext = new AudioContext()) {
    this.ctx = ctx
    this.master = ctx.createGain(); this.master.gain.value = muted ? 0 : LOUD
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -12; limit.ratio.value = 7
    this.master.connect(limit).connect(ctx.destination)
    this.shots = ctx.createGain(); this.shots.gain.value = 2.2; this.shots.connect(this.master)
    this.pink = this.noise()
    // The room: people talking, too far away to follow.
    this.murmur = ctx.createGain(); this.murmur.gain.value = 0; this.murmur.connect(this.master)
    for (const [f, wag] of [[310, 1.7], [520, 2.3], [860, 3.1]] as const) {
      const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(), l = ctx.createOscillator(), depth = ctx.createGain()
      s.buffer = this.pink; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 5; g.gain.value = 0.5; l.frequency.value = wag; depth.gain.value = 0.35
      s.connect(b).connect(g).connect(this.murmur); l.connect(depth).connect(g.gain); s.start(0, wag); l.start()
    }
    // A puck on wax.
    this.hiss = ctx.createGain(); this.hiss.gain.value = 0; this.hissing = ctx.createBiquadFilter(); this.hissing.type = 'bandpass'; this.hissing.Q.value = 0.7
    const slide = ctx.createBufferSource(); slide.buffer = this.pink; slide.loop = true; slide.connect(this.hissing).connect(this.hiss).connect(this.master); slide.start()
  }
  /** Paul Kellet's pink noise filter, with the end blended into the start so the loop has no click. */
  private noise() {
    const { ctx } = this, buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), data = buffer.getChannelData(0), random = mulberry32(5)
    let a = 0, b = 0, c = 0
    for (let i = 0; i < data.length; i++) { const w = random() * 2 - 1; a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913; data[i] = (a + b + c + w * 0.1848) * 0.16 }
    const fade = Math.floor(ctx.sampleRate / 5)
    for (let i = 0; i < fade; i++) data[data.length - fade + i] = lerp(data[data.length - fade + i]!, data[i]!, i / fade)
    return buffer
  }
  setMuted(muted: boolean) { this.master.gain.setTargetAtTime(muted ? 0 : LOUD, this.ctx.currentTime, 0.04) }
  setActive(active: boolean) { if (this.ctx instanceof AudioContext) void (active ? this.ctx.resume() : this.ctx.suspend()).catch(() => {}) }
  /** How loud the room is, from 0 to 1. */
  room(loud: number) { this.murmur.gain.setTargetAtTime(loud * 0.5, this.ctx.currentTime, loud ? 0.8 : 0.12) }
  /** How fast the fastest puck is going. The note falls as it slows, so you can hear where it will stop. */
  slide(speed: number) { const s = clamp(speed / 5, 0, 1), t = this.ctx.currentTime; this.hiss.gain.setTargetAtTime(s ? 0.06 + s * 0.42 : 0, t, 0.04); this.hissing.frequency.setTargetAtTime(350 + s * 3800, t, 0.04) }

  /** One note that slides. */
  private hit(from: number, length: number, loud: number, type: OscillatorType = 'sine', to = from, wait = 0) {
    const { ctx } = this, t = ctx.currentTime + wait, o = ctx.createOscillator(), g = ctx.createGain()
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    o.connect(g).connect(this.shots); o.start(t); o.stop(t + length + 0.02)
  }
  /** A burst of filtered noise that slides. */
  private swish(from: number, to: number, length: number, loud: number, q = 1, wait = 0, type: BiquadFilterType = 'bandpass', soft = 0.02) {
    const { ctx } = this, t = ctx.currentTime + wait, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
    s.buffer = this.pink; f.type = type; f.Q.value = q
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + length)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + Math.min(soft, length / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    s.connect(f).connect(g).connect(this.shots); s.start(t, Math.random() * 3); s.stop(t + length + 0.02)
  }
  /** The mallet lets go of the puck. */
  shove(speed: number) { const s = clamp(speed / 5, 0.1, 1); this.hit(260, 0.09, 0.2 + s * 0.3, 'sine', 110); this.swish(900 + s * 1200, 400, 0.12, 0.3 + s * 0.6, 0.8) }
  /** Steel on steel, or stone on stone. `speed` is in table widths a second. */
  clack(speed: number, stone: boolean) {
    const s = clamp(speed / 4, 0.06, 1), f = (stone ? 520 : 2100) + s * 500
    this.hit(f, stone ? 0.09 : 0.16, 0.12 + s * 0.4, 'triangle', f * (stone ? 0.7 : 0.97)); this.hit(f * 2.76, stone ? 0.03 : 0.1, 0.05 + s * 0.14, 'sine', f * 2.7); this.hit(230, 0.09, 0.2 + s * 0.4, 'sine', 90)
    this.swish(2800 + s * 2600, 1400, 0.03, 0.2 + s * 0.6, 0.8, 0, 'bandpass', 0.001)
  }
  /** Over the edge, down into the gutter, and round. */
  gutter() { this.hit(150, 0.2, 0.8, 'sine', 55, 0.16); this.hit(410, 0.09, 0.3, 'triangle', 260, 0.16); this.swish(700, 240, 0.12, 0.9, 0.8, 0.16); this.hit(130, 0.12, 0.35, 'sine', 60, 0.34); this.swish(420, 260, 0.45, 0.3, 1.4, 0.4) }
  point(i: number) { const f = [392, 494, 587, 784][Math.min(i, 3)]!; this.hit(f, 0.3, 0.2, 'triangle', f, i * 0.16); this.hit(f * 2, 0.2, 0.06, 'sine', f * 2, i * 0.16) }
  /** Everybody breathes in. */
  gasp() { this.swish(500, 1500, 0.5, 0.7, 1.2, 0, 'bandpass', 0.4) }

  /** One person making a noise like "oh": a buzz through two bandpass filters, for the shape of the mouth. */
  private voice(pitch: number, to: number, length: number, loud: number, wait: number, shape: [number, number]) {
    const { ctx } = this, t = ctx.currentTime + wait, o = ctx.createOscillator(), g = ctx.createGain()
    o.type = 'sawtooth'; o.frequency.setValueAtTime(pitch, t); o.frequency.linearRampToValueAtTime(pitch * 1.05, t + length * 0.2); o.frequency.exponentialRampToValueAtTime(to, t + length)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + length * 0.25); g.gain.linearRampToValueAtTime(loud * 0.7, t + length * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    for (const f of shape) { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 7; o.connect(b).connect(g) }
    g.connect(this.shots); o.start(t); o.stop(t + length + 0.05)
  }
  private clap(wait: number, loud: number) { this.swish(1100 + Math.random() * 700, 900, 0.05, loud, 1.6, wait, 'bandpass', 0.001) }
  /** A few people are watching. They are not easily pleased. */
  crowd(mood: 'pleased' | 'sorry' | 'won' | 'lost') {
    const at = 0.45
    if (mood === 'sorry' || mood === 'lost') { for (const [p, w] of [[131, 0], [165, 0.07], [110, 0.12]] as const) this.voice(p * 1.12, p * 0.8, mood === 'lost' ? 1.3 : 0.75, 0.3, at + w, [520, 900]) }
    if (mood === 'pleased') { this.voice(147, 175, 0.4, 0.4, at, [420, 800]); for (let i = 0; i < 5; i++) this.clap(at + 0.25 + i * 0.27 + Math.random() * 0.03, 0.55) }
    if (mood === 'won') {
      for (const [p, w] of [[196, 0], [247, 0.06], [165, 0.1]] as const) this.voice(p, p * 1.25, 0.8, 0.4, at + w, [640, 1150])
      for (let i = 0; i < 26; i++) this.clap(at + 0.2 + i * 0.075 + Math.random() * 0.07, 0.4 * (1 - i / 34))
    }
    if (mood === 'lost') { this.swish(700, 500, 0.12, 1.1, 1.8, 2); this.swish(620, 420, 0.14, 1, 1.8, 2.2) } // somebody coughs
  }
  win() { [392, 494, 587, 784].forEach((f, i) => { this.hit(f, 0.4, 0.16, 'triangle', f, i * 0.1); this.hit(f * 2, 0.25, 0.05, 'sine', f * 2, i * 0.1) }) }
  lose() { [392, 370, 349, 294].forEach((f, i) => this.hit(f, i === 3 ? 0.7 : 0.24, 0.16, 'triangle', i === 3 ? f * 0.9 : f, i * 0.22)) }
  tap() { this.hit(620, 0.04, 0.16, 'triangle', 420) }
}
