import { BoxGeometry, LoadingManager, Mesh, MeshBasicMaterial } from 'three'
import { Haptics } from '../Haptics.ts'
import { Input } from '../Input.ts'
import { Sound } from '../Sound.ts'
import { PLAYERS, readBoard, readMuted, readWho, saveBoard, saveMuted, saveWho } from '../Storage.ts'
import { again, punchline, remark } from '../lines.ts'
import type { When } from '../lines.ts'
import { Match } from '../sim/Match.ts'
import type { Event } from '../sim/Match.ts'
import { clamp, lerp, smooth } from '../sim/Noise.ts'
import { RIVALS, choose } from '../sim/Rival.ts'
import type { Level, Player } from '../sim/Rival.ts'
import { BOARDS, hangs, worth } from '../sim/Score.ts'
import type { Board } from '../sim/Score.ts'
import { BACK, HOME, Shove, powered } from '../sim/Shove.ts'
import type { Shot } from '../sim/Shove.ts'
import { HALF, LINE, LONG, PUCK, STEP } from '../sim/Table.ts'
import type { Side } from '../sim/Table.ts'
import { Effects } from './Effects.ts'
import { loadFabrics } from './Fabric.ts'
import { BLUE, MALLET, MalletView, PuckView, RED } from './Pieces.ts'
import { GUTTER, K, Stage } from './Stage.ts'
import { Strip } from './Strip.ts'
import { DEEP, TableView, paint } from './TableView.ts'

type State = 'title' | 'playing' | 'paused' | 'results'
const IDS = ['boards', 'board-line', 'who', 'who-line', 'go', 'pause', 'strip', 'marks', 'remark', 'hint', 'power', 'status', 'scores', 'yours', 'theirs', 'rules', 'end', 'verdict', 'blue', 'red', 'again', 'home', 'resume', 'leave', 'mute', 'hud'] as const
/** Vibration: milliseconds on, off, on… */
const FEEL = { shove: [24], fall: [90, 30, 40], score: [40, 50, 40] }
/** On a phone, a table width is about this many pixels. Fingers go no further on bigger screens, so there they count for more. */
const PHONE = 228
/** Seconds the computer takes to line up, and to pull back, and how far it does. */
const BOT = { line: 1, back: 0.3, run: 0.5 }
/** The keyboard: how fast left and right line up and aim, and how long full power takes. */
const KEYS = { line: 0.55, aim: 0.22, widest: 0.25, power: 1.3 }
/** A puck on its way down, in scene units a second for `vz`. */
interface Fall { x: number; y: number; z: number; vx: number; vy: number; vz: number; short: boolean }

export class Game {
  static async create(app: HTMLElement, progress: (part: number) => void, ready: () => void) {
    const manager = new LoadingManager()
    const loaded = new Promise<void>((done, fail) => {
      manager.onProgress = (_, now, all) => progress(now / all * 0.9)
      manager.onLoad = done; manager.onError = url => fail(new Error(`Couldn't load ${url}`))
    })
    loadFabrics(manager)
    await Promise.all([loaded, document.fonts.load('900 36px "Fraunces Variable"')])
    const game = new Game(app)
    await game.stage.renderer.compileAsync(game.stage.scene, game.stage.camera)
    progress(1); game.start(ready)
    return game
  }

  readonly stage: Stage
  readonly input: Input
  match!: Match
  private app: HTMLElement
  private table = new TableView()
  private strip: Strip
  private effects = new Effects()
  private pucks: PuckView[] = []
  private granite?: boolean
  private mallets = [new MalletView(BLUE), new MalletView(RED)]
  /** Where each mallet is. The one that isn't playing waits off the end. */
  private hands = [{ x: 0, y: -0.6 }, { x: 0, y: -0.6 }]
  private line = new Mesh(new BoxGeometry(0.12, 1, 0.02).translate(0, 0.5, 0), new MeshBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: 0.75 }))
  private sound?: Sound
  private haptics: Haptics
  private options = new URLSearchParams(location.search)
  private calm = matchMedia('(prefers-reduced-motion: reduce)')
  private state: State = 'title'
  private who = readWho()
  private board: Board = readBoard()
  private muted = readMuted()
  private games = 0

  private owed = 0
  private time = 0
  private last = 0
  /** Your hand, or the computer's: a puck in front of a mallet. */
  private shove = new Shove()
  /** A shove that is on its way to the line by itself. */
  private run?: { shot: Shot; t: number; from: { x: number; y: number }; bot: boolean }
  private power = 0
  private angle = 0
  private turnTime = 0
  private slid = 0
  private falls = new Map<number, Fall>()
  private lost: [number, number] = [0, 0]
  private hush = 0
  /** Seconds left of looking at the far end. */
  private look = 0
  private pull = 0
  private over = 0
  private saying = 0
  private shoved = 0
  private marks: { el: HTMLElement; x: number; y: number }[] = []
  private controller = new AbortController()
  private frame = 0
  private stats?: HTMLElement
  private pacing = { time: 0, frames: 0 }
  private ui: Record<(typeof IDS)[number], HTMLElement>

  private constructor(app: HTMLElement) {
    this.app = app
    this.ui = Object.fromEntries(IDS.map(id => [id, document.getElementById(id)!])) as typeof this.ui
    const canvas = app.querySelector<HTMLCanvasElement>('#scene')!, { options, ui } = this
    this.stage = new Stage(canvas, '#241712'); this.strip = new Strip(ui.strip.querySelector('canvas')!)
    this.line.visible = false
    this.stage.scene.add(this.table.root, this.effects.root, this.line, ...this.mallets.map(m => m.root))
    this.input = new Input(ui.hud, {
      down: t => { if (this.mine) { this.shove.start(t); this.look = 0 } },
      drag: (t, by) => { if (!this.mine) return; const { scale } = this.stage, d = this.stage.world(by), shot = this.shove.move(t, d.x / scale, d.y / scale, this.gain); if (shot) this.go(shot) },
      up: t => { if (!this.mine) return; const shot = this.shove.end(t, this.gain); if (shot) this.go(shot) },
      shove: () => { if (this.mine && this.power) this.send(powered(this.shove.x, this.power, this.angle), false); this.power = 0 },
      cancel: () => { this.power = 0; this.shove.end(Infinity) },
      pause: () => (this.state === 'paused' ? this.resume() : this.pause()), mute: () => this.mute(), touched: () => app.classList.add('touch'),
    })
    this.haptics = new Haptics(ui.hud)
    if (matchMedia('(pointer: coarse)').matches || options.has('touch')) app.classList.add('touch')

    // Dev options, for looking at things.
    this.board = BOARDS.find(b => b.id === options.get('board')) ?? this.board; this.who = PLAYERS.find(l => l === options.get('level')) ?? this.who
    if (options.has('stats')) { this.stats = document.createElement('div'); this.stats.className = 'stats'; app.append(this.stats) }

    this.choices()
    const { signal } = this.controller, on = (el: HTMLElement, act: () => void) => { el.addEventListener('click', () => { this.wake(); act() }, { signal }); this.haptics.button(el) }
    on(ui.go, () => this.begin()); on(ui.again, () => this.begin()); on(ui.home, () => this.home()); on(ui.leave, () => this.home()); on(ui.resume, () => this.resume()); on(ui.mute, () => this.mute()); on(ui.pause, () => this.pause())
    on(ui.strip, () => { this.look = this.look ? 0 : 2.2; ui.strip.blur() })
    for (const type of ['keydown', 'pointerup', 'click'] as const) addEventListener(type, () => this.wake(), { signal })
    addEventListener('blur', () => this.pause(), { signal })
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.pause(); this.sound?.setActive(false) } else this.sound?.setActive(this.state !== 'paused') }, { signal })
    ui.mute.setAttribute('aria-pressed', String(this.muted))

    this.home(); this.stage.focus = LONG - 1
    if (options.has('score') || options.has('pucks')) this.begin()
  }

  private start(ready: () => void) {
    this.last = performance.now()
    let first = true
    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop)
      const ms = now - this.last; this.last = now
      this.tick(clamp(ms / 1000, 0, 0.1))
      if (first) { first = false; ready() } else this.stage.pace(ms)
      if (this.stats) this.count(ms)
    }
    this.frame = requestAnimationFrame(loop)
  }
  private count(ms: number) {
    const p = this.pacing, { info } = this.stage.renderer
    p.time += ms; p.frames++
    if (p.time > 500) { this.stats!.textContent = `${Math.round(p.frames / p.time * 1000)} fps  ${info.render.calls} calls  ${Math.round(info.render.triangles / 1000)}k triangles`; p.time = p.frames = 0 }
  }

  // The opening screen

  private choices() {
    const { ui } = this, radio = (group: string, value: string, checked: boolean, to: HTMLElement, pick: () => void) => {
      const label = document.createElement('label'), input = document.createElement('input')
      input.type = 'radio'; input.name = group; input.value = value; input.checked = checked; label.append(input); to.append(label)
      input.addEventListener('change', () => { this.wake(); this.sound?.tap(); pick() })
      return label
    }
    for (const board of BOARDS) {
      const label = radio('board', board.id, board === this.board, ui.boards, () => { this.board = board; if (!this.options.has('board')) saveBoard(board); this.describe(); this.demo() }), frame = document.createElement('i'), canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!
      // The scoring end, on its side.
      canvas.width = 480; canvas.height = 170; ctx.setTransform(0, -170, -170, 0, LONG * 170, 85); paint(board.id, ctx, true); frame.append(canvas); label.append(frame, board.name)
    }
    for (const who of PLAYERS) radio('who', who, who === this.who, ui.who, () => { this.who = who; if (!this.options.has('level')) saveWho(who); this.describe(); this.demo() }).append(who === 'friend' ? 'A friend' : RIVALS[who].name)
    this.describe()
  }
  private describe() { const { ui, who, board } = this; ui['board-line'].textContent = board.line; ui['who-line'].textContent = who === 'friend' ? 'Same table, same phone, same excuses.' : RIVALS[who].line }

  /** Two computer players, behind the choices. The red one plays as well as it's going to. */
  private demo() { this.play(new Match(this.board, { first: Math.random() < 0.5 ? 0 : 1 })) }
  private play(match: Match) {
    this.match = match; this.over = 0; this.owed = 0; this.falls.clear(); this.effects.clear(); this.mallets[0]!.look('medium'); this.mallets[1]!.look(this.who === 'friend' ? 'medium' : this.who)
    const granite = match.board.id === 'rink'
    if (granite !== this.granite) { this.granite = granite; for (const p of this.pucks) p.root.removeFromParent(); this.pucks = match.table.pucks.map(p => new PuckView(p.side ? RED : BLUE, granite)); this.stage.scene.add(...this.pucks.map(p => p.root)) }
    this.clearMarks(); this.newTurn(true); this.tell()
  }
  private show(state: State) { this.state = state; this.app.dataset.state = state }
  private home() { this.games = 0; this.show('title'); this.hushUp(); this.demo(); this.sound?.setActive(true); this.input.clear() }

  // Playing

  /** Whether it's somebody's turn who is holding this device. */
  private get mine() { return this.state === 'playing' && this.match.phase === 'aim' && !this.run && (this.match.turn === 0 || this.who === 'friend') }
  private get gain() { return clamp(this.stage.scale / PHONE, 1, 3) }
  private player(side: Side): Player | undefined { return this.state === 'title' ? side ? RIVALS[this.level] : RIVALS.medium : side && this.who !== 'friend' ? RIVALS[this.who] : undefined }
  private get level(): Level { return this.who === 'friend' ? 'medium' : this.who }

  private begin() {
    const { options } = this, from = (options.get('score') ?? '0-0').split('-').map(n => clamp(Math.floor(Number(n)) || 0, 0, this.board.to - 1)) as [number, number]
    this.games++; this.shoved = 0; this.show('playing')
    this.play(new Match(this.board, { score: from.length === 2 ? from : [0, 0], first: this.games % 2 ? 0 : 1, each: clamp(Number(options.get('pucks')) || 4, 1, 4) }))
    this.input.clear(); this.sound?.setActive(true); this.say('first'); (document.activeElement as HTMLElement | null)?.blur()
    this.ui.rules.textContent = this.board.id === 'rink' ? 'Nearest the middle scores: one for each puck that beats their best. First to 6.' : 'Only the furthest side scores, for every puck that beats their best. Hanging over the end is 4. First to 15.'
  }
  private pause() { this.input.clear(); this.power = 0; this.shove.end(Infinity); if (this.state !== 'playing' || this.over) return; this.haptics.stop(); this.show('paused'); this.sound?.setActive(false); this.ui.resume.focus({ preventScroll: true }) }
  private resume() { if (this.state !== 'paused') return; this.show('playing'); this.input.clear(); this.sound?.setActive(true); (document.activeElement as HTMLElement | null)?.blur() }
  /** Sound can only start inside a press. */
  private wake() { try { this.sound ??= new Sound(this.muted) } catch { return } if (this.state !== 'paused') this.sound.setActive(true) }
  private mute() { this.muted = !this.muted; saveMuted(this.muted); this.wake(); this.sound?.setMuted(this.muted); this.ui.mute.setAttribute('aria-pressed', String(this.muted)) }

  private newTurn(fresh = false) {
    this.shove = new Shove(); this.run = undefined; this.power = this.angle = this.turnTime = 0; this.lost = [0, 0]
    if (fresh) { this.falls.clear(); this.clearMarks() }
    const player = this.player(this.match.turn)
    // You get a moment to see how things stand.
    this.look = player ? 0.25 : fresh ? 1.1 : 0.5
    if (player) this.send(choose(this.match, player, Math.random), true)
    this.tell()
  }
  /** Runs up to the line, and lets go there. */
  private send(shot: Shot, bot: boolean) {
    const from = bot ? { x: clamp(shot.x - Math.sin(shot.angle) * BOT.run, -HALF + PUCK, HALF - PUCK), y: LINE - Math.cos(shot.angle) * BOT.run } : { x: this.shove.x, y: this.shove.y }
    this.run = { shot, t: 0, from, bot }
  }
  private go(shot: Shot) { this.run = undefined; this.power = 0; this.slid = 0; this.look = 0; if (this.player(this.match.turn) === undefined) this.shoved++; for (const e of this.match.shove(shot)) this.hear(e) }

  private say(when: When) { const text = remark(when), { ui } = this; ui.remark.textContent = text; ui.remark.toggleAttribute('data-show', true); this.saying = 2.3; ui.status.textContent = `Blue ${this.match.score[0]}, red ${this.match.score[1]}. ${text}` }
  private hushUp() { this.ui.remark.removeAttribute('data-show'); this.saying = 0 }
  private tell() {
    const { ui, match } = this, [yours, theirs] = match.score
    ui.yours.textContent = String(yours); ui.theirs.textContent = String(theirs)
    ;[...ui.scores.children].forEach((el, i) => { el.classList.toggle('turn', match.turn === i && match.phase !== 'count'); (el as HTMLElement).style.setProperty('--left-over', String(match.left[i])) })
  }
  private clearMarks() { for (const m of this.marks) m.el.remove(); this.marks = [] }

  private hear(e: Event) {
    const { match, effects, haptics } = this, playing = this.state === 'playing', sound = playing ? this.sound : undefined, stone = !!this.granite, calm = this.calm.matches, friend = this.who === 'friend'
    if (e.type === 'shove') { sound?.shove(e.speed); if (playing && (!match.turn || friend)) haptics.play(FEEL.shove); this.tell() }
    else if (e.type === 'hit') { sound?.clack(e.speed, stone); if (e.speed > 0.35 && !calm) effects.hit(e.x, e.y, e.nx, e.ny, clamp(e.speed / 3.5, 0, 1), stone ? ['#ffffff', '#cfe4f2'] : ['#ffe9a8', '#ffffff']); if (playing && e.speed > 0.3) haptics.play([Math.round(10 + clamp(e.speed / 3.5, 0, 1) * 26)]) }
    else if (e.type === 'fall') { this.falls.set(e.id, { x: e.x, y: e.y, z: 0, vx: e.vx, vy: e.vy, vz: 0, short: false }); this.lost[match.table.pucks[e.id]!.side]++; sound?.gutter(); if (playing) haptics.play(FEEL.fall) }
    else if (e.type === 'short') { const p = match.table.pucks[e.id]!; this.falls.set(e.id, { x: p.x, y: p.y, z: 0, vx: p.x < 0 ? -1.6 : 1.6, vy: 0, vz: 0, short: true }) }
    else if (e.type === 'hang') { this.hush = 1.1; sound?.gasp() }
    else if (e.type === 'stopped') { if (playing) this.judge(e.side, e.id) }
    else if (e.type === 'turn') this.newTurn(match.played === 0)
    else if (e.type === 'count') this.settle()
    else if (e.type === 'over') { if (playing) this.over = 0.001; else this.demo() }
  }
  /** Something to say about a shove: the oddest thing about it, and not every time. */
  private judge(side: Side, id: number) {
    const { match, lost, who } = this, friend = who === 'friend', p = match.table.pucks[id]!, you = !side || friend, sometimes = Math.random() < 0.5
    if (p.state === 'on' && hangs(p) && match.board.id === 'plank') this.say('hang')
    else if (this.falls.get(id)?.short) { if (you) this.say('short') }
    else if (lost[1 - side]!) { if (you || sometimes) this.say(you ? 'knock' : 'theirKnock') }
    else if (lost[side]! > (p.state === 'off' ? 1 : 0)) this.say('own')
    else if (p.state === 'off') { if (you || sometimes) this.say('gutter') }
    else if (you && match.board.id === 'plank' && worth(p) === 3 && sometimes) this.say('three')
  }
  private settle() {
    const { match, ui, sound } = this, { last } = match
    this.tell()
    if (this.state !== 'playing') return
    if (!last) { this.say('none'); return }
    const good = !last.side || this.who === 'friend', { pucks } = match.table
    last.pucks.forEach(({ id, points }, i) => { const el = document.createElement('b'); el.textContent = String(points); el.style.animationDelay = `${i * 0.16}s`; ui.marks.append(el); this.marks.push({ el, x: pucks[id]!.x, y: pucks[id]!.y }); sound?.point(i) })
    sound?.crowd(good ? 'pleased' : 'sorry'); this.haptics.play(FEEL.score); this.mallets[1 - last.side]!.spin(1.5)
    this.say(last.points >= 6 ? 'big' : good ? 'end' : 'theirEnd')
  }
  private finish() {
    const { ui, match: { score } } = this, won = score[0] > score[1], friend = this.who === 'friend'
    ui.end.textContent = punchline(score, friend); ui.verdict.textContent = remark(friend ? 'friends' : won ? 'won' : this.board.to - score[0] <= 2 ? 'close' : 'lost')
    ui.blue.textContent = String(score[0]); ui.red.textContent = String(score[1]); ui.again.firstElementChild!.textContent = again(this.games)
    this.hushUp(); this.show('results'); this.sound?.crowd(won || friend ? 'won' : 'lost'); if (won || friend) this.sound?.win(); else this.sound?.lose()
    ui.again.focus({ preventScroll: true })
  }

  // Every frame

  private tick(dt: number) {
    const { stage, state, match, ui } = this, canvas = stage.renderer.domElement, calm = this.calm.matches
    if (!canvas.clientWidth || !canvas.clientHeight) return
    if (state === 'paused') dt = 0 // still drawn, because the device might be turned
    this.time += dt
    if (state !== 'paused') this.advance(dt)
    this.view(dt, canvas.clientWidth, canvas.clientHeight)
    this.pieces(dt); this.effects.update(dt)
    if (state === 'playing') this.hud()
    if (this.saying && (this.saying -= dt) <= 0) this.hushUp()
    if (this.over && (this.over += dt) > 0.6) { this.over = 0; this.finish() }

    // The room goes quiet for a hanger, and then it doesn't.
    if (this.hush && (this.hush -= dt) <= 0) { this.hush = 0; if (state === 'playing') { this.sound?.crowd('won'); const p = match.table.pucks.findLast(p => p.state === 'on' && hangs(p)); if (p && !calm) this.effects.party(p.x, p.y, -1) } }
    const speed = Math.max(0, ...match.table.pucks.map(p => Math.hypot(p.vx, p.vy)))
    this.sound?.slide(state === 'playing' ? speed : 0); this.sound?.room(state === 'paused' || this.hush ? 0 : state === 'playing' ? 1 : 0.5)
    const hint = this.mine && !this.shoved && this.turnTime > 1.4 && !this.look && !this.shove.held && !this.power ? (this.app.classList.contains('touch') ? 'Pull back a little, then push' : 'Hold the mouse, pull back and push. Or hold ↑') : ''
    ui.hint.toggleAttribute('data-show', !!hint); if (hint && ui.hint.textContent !== hint) ui.hint.textContent = hint
    stage.render()
  }

  private advance(dt: number) {
    const { match, input, shove, run } = this
    if (match.phase === 'aim') {
      this.turnTime += dt
      if (run) this.runUp(run, dt)
      else if (this.mine) {
        const side = input.sideways
        if (input.power) { const t = (this.power ? Math.abs(this.power) : 0) + dt / KEYS.power; this.power = t > 1 ? 0.01 : t; this.angle = clamp(this.angle + side * KEYS.aim * dt, -KEYS.widest, KEYS.widest); shove.y = HOME - (HOME - BACK) * this.power }
        else if (side) { shove.x = clamp(shove.x + side * KEYS.line * dt, -HALF + PUCK, HALF - PUCK); this.look = 0 }
        if (!shove.held && !input.power) { shove.y += (HOME - shove.y) * (1 - Math.exp(-dt * 9)); this.angle *= Math.exp(-dt * 6) }
      }
    }
    this.owed += dt
    while (this.owed >= STEP) { this.owed -= STEP; for (const e of this.match.step()) this.hear(e) }
  }
  /** The mallet lines up, pulls back and goes. */
  private runUp(run: NonNullable<typeof this.run>, dt: number) {
    const { shot, from, bot } = run, { shove } = this, wait = bot ? BOT.line + BOT.back : 0, far = Math.hypot(LINE - from.y, shot.x - from.x), long = 2 * far / shot.speed
    run.t += dt
    if (run.t < wait) { const a = smooth(0, BOT.line * 0.8, run.t), b = smooth(BOT.line, wait, run.t); shove.x = lerp(0, from.x, a); shove.y = lerp(HOME, from.y, b); return }
    const t = (run.t - wait) / long
    if (t >= 1) { this.go(shot); return }
    shove.x = lerp(from.x, shot.x, t * t); shove.y = lerp(from.y, LINE, t * t)
  }

  private view(dt: number, w: number, h: number) {
    const { stage, match, state } = this, calm = this.calm.matches, title = state === 'title', p = match.table.pucks.find(p => p.vx || p.vy), wide = w > h
    const was = this.pull, to = title ? 0 : 1; this.pull = calm ? to : to > was ? Math.min(to, was + dt * 1.8) : Math.max(to, was - dt * 1.8)
    const k = 1 - smooth(0, 1, this.pull), fast = p && !calm ? clamp(p.vy / 5, 0, 1) : 0
    this.slid += (fast - this.slid) * Math.min(1, dt * 4)
    // On the opening screen the choices cover the bottom, or the right in landscape. The table moves out of their way.
    stage.fit(w, h, 1 - this.slid * 0.07 - k * (wide ? 0.1 : 0), wide ? { x: 0, y: 0 } : { x: 0, y: h * 0.1 * k })
    if (this.table.root.parent) this.table.show(match.board.id, stage.turned)
    if (dt) this.look = Math.max(0, this.look - dt)
    let focus = stage.focus, rate = 5
    if (title || state === 'results' || match.phase === 'count' || match.phase === 'over') focus = stage.far
    else if (match.phase === 'aim') focus = this.look && !this.shove.held ? stage.far : stage.near
    else if (p) { focus = clamp(Math.max(focus, p.y + Math.max(0, p.vy) * 0.45), stage.near, stage.far); rate = 8 }
    focus = clamp(focus, stage.near, stage.far)
    stage.focus += (focus - stage.focus) * (calm && match.phase !== 'slide' ? 1 : 1 - Math.exp(-dt * rate))
    this.app.classList.toggle('close-up', stage.focus < (stage.near + stage.far) / 2)
    stage.fit(w, h, stage.scale / (Math.min(Math.min(w, h) / 1.72, Math.max(w, h) / 2.35)), { x: stage.middle.x - w / 2, y: stage.middle.y - h / 2 })
  }

  private pieces(dt: number) {
    const { match, stage, shove, hands, run, owed } = this, { turned } = stage, { pucks } = match.table, moving = pucks.filter(p => p.vx || p.vy).sort((a, b) => Math.hypot(b.vx, b.vy) - Math.hypot(a.vx, a.vy))[0], hand = match.current, racked = [0, 0]
    const watch = moving ?? (hand ? shove : undefined)
    pucks.forEach((p, i) => {
      const view = this.pucks[i]!, fall = this.falls.get(p.id)
      view.root.visible = p.state !== 'off' || !!fall
      if (p.state === 'hand') { view.update(shove.x, shove.y, 0.03, { at: { x: shove.x + Math.sin(this.angle), y: LONG }, turned, dt }); return }
      if (p.state === 'rack') { const s = p.side ? 1 : -1; view.update(s * (HALF + GUTTER / 2), 0.05 + racked[p.side]!++ * 0.22, DEEP + 0.1, { at: watch, turned, dt }); return }
      if (fall) {
        const over = Math.abs(fall.x) > HALF || fall.y > LONG || fall.y < 0
        if (over) { fall.vz -= 26 * dt; fall.z = Math.max(DEEP + 0.1, fall.z + fall.vz * dt) }
        const down = fall.z <= DEEP + 0.1, drag = Math.exp(-dt * (down ? 5 : 0.4)), edge = HALF + GUTTER / 2
        fall.vx *= drag; fall.vy *= drag; fall.x = clamp(fall.x + fall.vx * dt, -edge, edge); fall.y = clamp(fall.y + fall.vy * dt, -GUTTER / 2, LONG + GUTTER / 2)
        // It settles in the middle of the gutter.
        if (over && fall.y < LONG && fall.y > 0) fall.x += (Math.sign(fall.x) * edge - fall.x) * Math.min(1, dt * 9); else if (over) fall.y += ((fall.y > LONG ? LONG + GUTTER / 2 : -GUTTER / 2) - fall.y) * Math.min(1, dt * 9)
        const tip = over && !down ? 0.9 : 0
        view.update(fall.x, fall.y, fall.z, { worried: over, tilt: { x: Math.sign(fall.x) * (Math.abs(fall.x) > HALF ? tip : 0), y: fall.y > LONG ? tip : 0 }, turned, dt })
        return
      }
      // Close to an edge it teeters, and thinks about it.
      const near = Math.max(Math.abs(p.x) - 0.41, p.y - (LONG - 0.09), 0) / 0.09, side = Math.abs(p.x) - 0.41 > p.y - (LONG - 0.09), sway = this.calm.matches ? 0 : near * 0.12 * (1 + Math.sin(this.time * 7 + i)), rink = match.board.id === 'rink'
      const coming = moving && moving !== p && Math.hypot(moving.x - p.x, moving.y - p.y) < 0.55 && (p.x - moving.x) * moving.vx + (p.y - moving.y) * moving.vy > 0.1
      view.update(p.x + p.vx * owed, p.y + p.vy * owed, 0.03, { at: p === moving ? { x: p.x + p.vx, y: p.y + p.vy } : near ? { x: p.x + (side ? Math.sign(p.x) : 0), y: p.y + (side ? 0 : 1) } : watch, worried: near > 0 && !rink, wince: !!coming, tilt: { x: side ? Math.sign(p.x) * sway : 0, y: side ? 0 : sway }, turned, dt })
    })
    if (moving && dt) this.effects.streak(moving.x, moving.y, Math.hypot(moving.vx, moving.vy), moving.side ? RED : BLUE, this.calm.matches); else if (!moving) this.effects.cut()

    // The mallet pushes from behind, and stops at the line.
    hands.forEach((h, i) => {
      const playing = match.turn === i && match.phase === 'aim', a = run ? run.shot.angle : this.angle, gap = MALLET + PUCK
      if (playing) { const k = Math.min(1, dt * (this.turnTime < 0.3 ? 14 : 200)); h.x += (shove.x - Math.sin(a) * gap - h.x) * k; h.y += (shove.y - Math.cos(a) * gap - h.y) * k }
      else if (match.phase === 'aim' || match.phase === 'count') h.y += (-0.6 - h.y) * Math.min(1, dt * 6)
      this.mallets[i]!.update(h.x, h.y, watch ?? { x: 0, y: LONG }, turned, dt, this.calm.matches)
    })
    this.line.visible = this.power > 0
    if (this.power) { this.line.position.set(shove.x * K, shove.y * K, 0.04); this.line.rotation.z = -this.angle; this.line.scale.y = 5 + this.power * 14 }
  }

  private hud() {
    const { stage, match, ui, shove } = this, { style } = ui.power
    ui.power.toggleAttribute('data-show', this.power > 0)
    if (this.power) { const at = stage.toScreen(shove.x, shove.y); style.left = `${at.x + (stage.turned ? -9 : stage.scale * 0.2)}px`; style.top = `${at.y + (stage.turned ? stage.scale * 0.2 + 65 : 0)}px`; style.setProperty('--power', String(this.power)) }
    const pucks = match.current ? match.table.pucks.map(p => p.state === 'hand' ? { ...p, x: shove.x, y: shove.y } : p) : match.table.pucks
    this.strip.draw(match.board.id, stage.turned, pucks, stage.focus - stage.sees / 2, stage.focus + stage.sees / 2)
    for (const m of this.marks) { const at = stage.toScreen(m.x, m.y); m.el.style.left = `${at.x}px`; m.el.style.top = `${at.y}px` }
  }

  dispose() { cancelAnimationFrame(this.frame); this.controller.abort(); this.input.dispose(); this.stats?.remove(); this.ui.boards.querySelectorAll('label').forEach(l => l.remove()); this.ui.who.querySelectorAll('label').forEach(l => l.remove()); this.stage.dispose(); this.sound?.setActive(false) }
}
