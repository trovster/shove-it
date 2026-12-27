import { generate } from 'lean-qr'
import { BoxGeometry, LoadingManager, Mesh, MeshBasicMaterial } from 'three'
import { Haptics } from '../Haptics.ts'
import { Input } from '../Input.ts'
import { Link } from '../Link.ts'
import { Sound } from '../Sound.ts'
import { PLAYERS, readBoard, readMuted, readWho, saveBoard, saveMuted, saveWho } from '../Storage.ts'
import { MEETING, again, punchline, remark } from '../lines.ts'
import type { When } from '../lines.ts'
import { aim, hear, tell } from '../sim/Duel.ts'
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
import { BLUE, PuckView, RED, pusher } from './Pieces.ts'
import { GUTTER, K, Stage } from './Stage.ts'
import type { World } from './Stage.ts'
import { Strip } from './Strip.ts'
import { DEEP, TableView, paint } from './TableView.ts'

type State = 'title' | 'meeting' | 'playing' | 'paused' | 'results'
/** What two devices say to each other, one at a time. `start` numbers the game, and `again` says which one has just finished. */
type Message = Partial<{ start: number; board: string; shove: number[]; pause: boolean; again: number }>
const IDS = ['boards', 'board-line', 'who', 'who-line', 'go', 'pause', 'strip', 'marks', 'remark', 'hint', 'power', 'status', 'scores', 'yours', 'theirs', 'rules', 'end', 'verdict', 'blue', 'red', 'again', 'home', 'resume', 'leave', 'mute', 'hud', 'multiplayer', 'meeting-title', 'meeting-line', 'meeting-leave', 'code'] as const
/** Vibration: milliseconds on, off, on… */
const FEEL = { shove: [24], fall: [90, 30, 40], score: [40, 50, 40] }
/** On a phone, a table width is about this many pixels. Fingers go no further on bigger screens, so there they count for more. */
const PHONE = 228
/** Seconds the computer takes to line up, and to pull back, and how far it does. */
const BOT = { line: 1, back: 0.3, run: 0.5 }
/** The keyboard: how fast left and right line up and aim, and how long full power takes. */
const KEYS = { line: 0.55, aim: 0.22, widest: 0.25, power: 1.3 }
/** Seconds that a remark is up for, and how much of that it spends going away. */
const SAY = 2.2, FADE = 0.25
/** Seconds to gather the pucks up for the next round. */
const SWAP = 1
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
  private pushers = [pusher(BLUE), pusher(RED)]
  /** Where each pusher is, by the puck it would be holding, and which way it points. The one that isn't playing waits off the end. */
  private hands = [{ x: 0, y: -0.6, a: 0 }, { x: 0, y: -0.6, a: 0 }]
  private line = new Mesh(new BoxGeometry(0.14, 1, 0.02).translate(0, 0.5, 0), new MeshBasicMaterial({ transparent: true, opacity: 0.7 }))
  private sound?: Sound
  private haptics: Haptics
  private options = new URLSearchParams(location.search)
  private calm = matchMedia('(prefers-reduced-motion: reduce)')
  private state: State = 'title'
  private who = readWho()
  private board: Board = readBoard()
  private muted = readMuted()
  private games = 0

  /** The other person's device, and the shoves from it that haven't been played here yet. */
  private link?: Link
  private inbox: unknown[] = []

  private owed = 0
  private time = 0
  private last = 0
  /** Your hand, or the computer's: a puck in front of a pusher. */
  private shove = new Shove()
  /** A shove that is on its way to the line by itself. */
  private run?: { shot: Shot; t: number; from: { x: number; y: number }; bot: boolean }
  private power = 0
  /** Whether a finger or the mouse is pointing at somewhere to aim for. */
  private aiming = false
  private angle = 0
  private turnTime = 0
  private slid = 0
  private falls = new Map<number, Fall>()
  private lost: [number, number] = [0, 0]
  private hush = 0
  /** Seconds left of looking at the far end. */
  private look = 0
  private pull = 0
  /** Seconds left of gathering up the pucks, and where each one is drawn: it comes back from there. */
  private swap = 0
  private spots: { x: number; y: number; z: number }[] = []
  private from: { x: number; y: number; z: number }[] = []
  private over = 0
  /** Seconds since the score was counted. */
  private counted = 0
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
    const stage = this.stage = new Stage(canvas, '#241712'); this.strip = new Strip(ui.strip.querySelector('canvas')!)
    this.line.visible = false
    this.stage.scene.add(this.table.root, this.effects.root, this.line, ...this.pushers)
    this.input = new Input(ui.hud, {
      // Past the line is for aiming, and behind it is for shoving.
      down: (t, at) => { if (!this.mine) return; this.aiming = stage.fromScreen(at).y > LINE; if (this.aiming) this.aimAt(at); else { this.shove.start(t); this.ready() } },
      drag: (t, by, at) => { if (!this.mine) return; if (this.aiming) { this.aimAt(at); return } const { scale } = this.stage, d = this.stage.world(by), shot = this.shove.move(t, d.x / scale, d.y / scale, this.gain); if (shot) this.go(shot) },
      way: screen => stage.world(screen),
      up: t => { this.aiming = false; if (!this.mine) return; const shot = this.shove.end(t, this.gain); if (shot) this.go(shot) },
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
    on(ui.go, () => this.begin()); on(ui.again, () => { if (!this.link || this.link.hosting) this.begin(); else this.link.sure({ again: this.games } satisfies Message) }); on(ui.multiplayer, () => this.meet()); on(ui['meeting-leave'], () => this.home()); on(ui.home, () => this.home()); on(ui.leave, () => this.home()); on(ui.resume, () => this.resume()); on(ui.mute, () => this.mute()); on(ui.pause, () => this.pause())
    on(ui.strip, () => { this.look = this.look ? 0 : 2.2; ui.strip.blur() })
    for (const type of ['keydown', 'pointerup', 'click'] as const) addEventListener(type, () => this.wake(), { signal })
    addEventListener('blur', () => { if (this.link) this.drop(); else this.pause() }, { signal }) // two windows can't both be in front
    addEventListener('pagehide', () => { if (this.link) this.home() }, { signal })
    addEventListener('hashchange', () => this.arrive(), { signal })
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.pause(); this.sound?.setActive(false) } else this.sound?.setActive(this.state !== 'paused') }, { signal })
    ui.mute.setAttribute('aria-pressed', String(this.muted))

    this.home(); this.stage.focus = LONG - 1
    if (options.has('score') || options.has('pucks')) this.begin()
    this.arrive()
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
    for (const who of PLAYERS) radio('who', who, who === this.who, ui.who, () => { this.who = who; if (!this.options.has('level')) saveWho(who); this.describe(); this.demo() }).append(who === 'friend' ? 'Friend' : RIVALS[who].name)
    this.describe()
  }
  private describe() { const { ui, who, board } = this; ui['board-line'].textContent = board.line; ui['who-line'].textContent = who === 'friend' ? 'Same table, same phone, same excuses.' : RIVALS[who].line }

  /** Two computer players, behind the choices. The red one plays as well as it's going to. */
  private demo() { this.play(new Match(this.board, { first: Math.random() < 0.5 ? 0 : 1 })) }
  private play(match: Match, swap = false) {
    this.match = match; this.over = 0; this.owed = 0; this.falls.clear(); this.effects.clear();
    const granite = match.board.id === 'rink'
    if (granite !== this.granite) { this.granite = granite; for (const p of this.pucks) p.root.removeFromParent(); this.pucks = match.table.pucks.map(p => new PuckView(p.side ? RED : BLUE, granite)); this.stage.scene.add(...this.pucks.map(p => p.root)) }
    this.newTurn(true, swap)
  }
  private show(state: State) { this.state = state; this.app.dataset.state = state }
  private home() { this.link?.close(); this.link = undefined; this.games = 0; this.show('title'); this.hushUp(); if (this.stage.flipped) this.turnRound(); this.demo(); this.sound?.setActive(true); this.input.clear() }

  // Playing

  /** Whether two computers are playing, behind the choices. */
  private get idle() { return this.state === 'title' || this.state === 'meeting' }
  /** Whether there are two people on this device. */
  private get friend() { return this.who === 'friend' && !this.link }
  /** You are blue, unless you joined somebody else's game: each colour is the same person on both screens. */
  private get me(): Side { return this.link && !this.link.hosting ? 1 : 0 }
  private yours(side: Side) { return side === this.me || this.friend }
  /** Whether it's somebody's turn who is holding this device. */
  private get mine() { return this.state === 'playing' && this.match.phase === 'aim' && !this.run && this.yours(this.match.turn) }
  private get gain() { return clamp(this.stage.scale / PHONE, 1, 3) }
  private player(side: Side): Player | undefined { return this.idle ? side ? RIVALS[this.level] : RIVALS.medium : side && this.who !== 'friend' && !this.link ? RIVALS[this.who] : undefined }
  private get level(): Level { return this.who === 'friend' ? 'medium' : this.who }

  /** With two devices, the one that showed the code starts every game, on its board. */
  private begin(board = this.board) {
    const { options, link } = this, from = (options.get('score') ?? '0-0').split('-').map(n => clamp(Math.floor(Number(n)) || 0, 0, board.to - 1)) as [number, number], again = this.state === 'results'
    if (!link || link.hosting) this.games++
    if (link?.hosting) link.sure({ start: this.games, board: board.id } satisfies Message)
    this.inbox = []; this.shoved = 0; this.show('playing')
    this.play(new Match(board, { first: this.games % 2 ? 0 : 1, ...(link ? {} : { score: from.length === 2 ? from : [0, 0], each: clamp(Number(options.get('pucks')) || 4, 1, 4) }) }), again)
    this.input.clear(); this.sound?.setActive(true); this.say('first'); if (!again) this.look = SAY; (document.activeElement as HTMLElement | null)?.blur()
    this.ui.rules.textContent = board.id === 'rink' ? 'Nearest the middle scores: one for each puck that beats their best. First to 6.' : 'Only the furthest side scores, for every puck that beats their best. Hanging over the end is 4. First to 15.'
  }
  /** Points the pusher at somewhere on the screen. If it's looking at the far end, it stays for a moment. */
  private aimAt(screen: World) { const { x, y } = this.stage.fromScreen(screen); this.shove.target = { x: clamp(x, -HALF, HALF), y: Math.max(LINE + 0.2, y) }; if (this.look) this.look = Math.max(this.look, 0.8) }
  /** Lets go of everything, without shoving it. */
  private drop() { this.input.clear(); this.power = 0; this.aiming = false; this.shove.end(Infinity) }
  /** With two devices, whatever one does happens to both, so each tells the other unless that's who said so. */
  private pause(tell = true) {
    this.drop()
    if (this.state !== 'playing' || this.over) return
    if (tell) this.link?.sure({ pause: true } satisfies Message)
    this.haptics.stop(); this.show('paused'); this.sound?.setActive(false); this.ui.resume.focus({ preventScroll: true })
  }
  private resume(tell = true) {
    if (this.state !== 'paused') return
    if (tell) this.link?.sure({ pause: false } satisfies Message)
    this.show('playing'); this.input.clear(); this.sound?.setActive(true); (document.activeElement as HTMLElement | null)?.blur()
    if (this.link && document.hidden) this.pause() // nobody is looking at this one
  }

  // Playing somebody on another device

  /** Shows a code to scan, or calls whoever is showing one. */
  private meet(host?: string) {
    this.link?.close(); this.card(host ? 'joining' : 'waiting')
    const link = this.link = new Link(host, {
      ready: () => generate(`${location.origin}${location.pathname}#join=${link.id}`).toCanvas(this.ui.code as HTMLCanvasElement, { off: [255, 255, 255] }),
      open: () => { if (link.hosting) this.begin() },
      gone: why => { this.home(); this.card(why) },
      fast: numbers => this.watch(numbers),
      sure: message => this.obey(message as Message),
    })
  }
  /** Opened from somebody's code. It only works once, so it doesn't stay in the address. */
  private arrive() {
    const host = /^#join=([0-9a-f]{24})$/.exec(location.hash)?.[1]
    if (!host) return
    history.replaceState(null, '', location.pathname + location.search); this.home(); this.meet(host)
  }
  private card(which: keyof typeof MEETING) {
    const { ui } = this, code = ui.code as HTMLCanvasElement, [title, line, button] = MEETING[which]
    ui['meeting-title'].textContent = title; ui['meeting-line'].textContent = line; ui['meeting-leave'].firstElementChild!.textContent = button
    code.hidden = which !== 'waiting'; code.width = code.width // blank, until there is a new one
    this.show('meeting'); ui['meeting-leave'].focus({ preventScroll: true })
  }
  private obey(m: Message | null) {
    if (!m) return
    if (m.pause !== undefined) { if (m.pause) this.pause(false); else this.resume(false) }
    if (m.shove) this.inbox.push(m.shove)
    if (this.link?.hosting) { if (m.again === this.games) this.begin() }
    else if (m.start) { this.games = Number(m.start); this.begin(BOARDS.find(b => b.id === m.board)) }
  }
  /** They are lining one up. */
  private watch([game, played, x, y, angle]: number[]) {
    const { match, shove } = this
    if (this.state !== 'playing' || game !== this.games || played !== match.played || match.phase !== 'aim' || this.yours(match.turn) || ![x, y, angle].every(Number.isFinite)) return
    const at = aim(x!, y!, angle!); shove.x = at.x; shove.y = at.y; this.angle = at.angle
  }
  private keepInTouch() {
    const { link, match, shove, run } = this
    if (!link || this.state !== 'playing' || match.phase !== 'aim') return
    if (this.yours(match.turn)) { link.fast([this.games, match.played, shove.x, shove.y, run ? run.shot.angle : this.angle]); return }
    const shot = this.inbox.length ? hear(match, this.inbox.shift()) : undefined
    if (shot) this.go(shot)
  }
  /** Sound can only start inside a press. */
  private wake() { try { this.sound ??= new Sound(this.muted) } catch { return } if (this.state !== 'paused') this.sound.setActive(true) }
  private mute() { this.muted = !this.muted; saveMuted(this.muted); this.wake(); this.sound?.setMuted(this.muted); this.ui.mute.setAttribute('aria-pressed', String(this.muted)) }

  private newTurn(fresh = false, swap = false) {
    this.shove = new Shove(); this.run = undefined; this.power = this.angle = this.turnTime = 0; this.lost = [0, 0]
    if (fresh) { this.falls.clear(); this.clearMarks() }
    if (swap) this.swapEnds()
    const player = this.player(this.match.turn)
    // The first time, you get a moment to see where you're aiming. After that it goes straight back from wherever the puck stopped.
    this.look = fresh && !swap ? 1.1 : 0
    if (player) this.send(choose(this.match, player, Math.random), true)
    this.tell()
  }
  /** The next round goes back the other way, from the end that the pucks are at. */
  private swapEnds() {
    this.turnRound(); this.swap = this.calm.matches ? 0 : SWAP
    this.from = this.spots.map(({ x, y, z }) => ({ x: -x, y: LONG - y, z })); this.hands.forEach(h => { h.x = 0; h.y = -0.6 })
  }
  /** The rules always go from 0 to the far end. So to go the other way, the room and the camera both turn right round, which looks as if nothing has moved. */
  private turnRound() {
    const { stage } = this
    stage.flipped = !stage.flipped; stage.focus = LONG - stage.focus; this.table.turn(stage.flipped); this.app.classList.toggle('flipped', stage.flipped)
  }
  /** Runs up to the line, and lets go there. */
  private send(shot: Shot, bot: boolean) {
    const from = bot ? { x: clamp(shot.x - Math.sin(shot.angle) * BOT.run, -HALF + PUCK, HALF - PUCK), y: LINE - Math.cos(shot.angle) * BOT.run } : { x: this.shove.x, y: this.shove.y }
    this.run = { shot, t: 0, from, bot }
  }
  private go(shot: Shot) {
    const { match } = this
    if (this.state === 'playing' && this.yours(match.turn)) { this.shoved++; this.link?.sure({ shove: tell(match, shot) } satisfies Message) }
    this.run = undefined; this.power = 0; this.slid = 0; this.look = 0
    for (const e of match.shove(shot)) this.hear(e)
  }

  private say(when: When) { const text = remark(when, this.match.board.id === 'rink'), { ui } = this; ui.remark.textContent = text; ui.remark.toggleAttribute('data-show', true); this.saying = SAY; ui.status.textContent = `Blue ${this.match.score[0]}, red ${this.match.score[1]}. ${text}` }
  /** You've started, so there's no more waiting about. */
  private ready() { this.look = 0; if (this.saying) this.hushUp() }
  private hushUp() { this.ui.remark.removeAttribute('data-show'); this.saying = 0 }
  private tell() {
    const { ui, match } = this, [yours, theirs] = match.score
    ui.yours.textContent = String(yours); ui.theirs.textContent = String(theirs)
    ;[...ui.scores.children].forEach((el, i) => { el.classList.toggle('turn', match.turn === i && match.phase !== 'count'); (el as HTMLElement).style.setProperty('--left-over', String(match.left[i])) })
  }
  private clearMarks() { for (const m of this.marks) m.el.remove(); this.marks = [] }

  private hear(e: Event) {
    const { match, effects, haptics } = this, playing = this.state === 'playing', sound = playing ? this.sound : undefined, stone = !!this.granite, calm = this.calm.matches
    if (e.type === 'shove') { sound?.shove(e.speed); if (playing && this.yours(match.turn)) haptics.play(FEEL.shove); this.tell() }
    else if (e.type === 'hit') { sound?.clack(e.speed, stone); if (e.speed > 0.35 && !calm) effects.hit(e.x, e.y, e.nx, e.ny, clamp(e.speed / 3.5, 0, 1), stone ? ['#ffffff', '#cfe4f2'] : ['#ffe9a8', '#ffffff']); if (playing && e.speed > 0.3) haptics.play([Math.round(10 + clamp(e.speed / 3.5, 0, 1) * 26)]) }
    else if (e.type === 'fall') { this.falls.set(e.id, { x: e.x, y: e.y, z: 0, vx: e.vx, vy: e.vy, vz: 0, short: false }); this.lost[match.table.pucks[e.id]!.side]++; sound?.gutter(); if (playing) haptics.play(FEEL.fall) }
    else if (e.type === 'short') { const p = match.table.pucks[e.id]!; this.falls.set(e.id, { x: p.x, y: p.y, z: 0, vx: p.x < 0 ? -1.6 : 1.6, vy: 0, vz: 0, short: true }) }
    else if (e.type === 'hang') { this.hush = 1.1; sound?.gasp() }
    else if (e.type === 'stopped') { if (playing) this.judge(e.side, e.id) }
    else if (e.type === 'turn') this.newTurn(match.played === 0, playing && match.played === 0)
    else if (e.type === 'count') this.settle()
    else if (e.type === 'over') { if (playing) this.over = 0.001; else this.demo() }
  }
  /** Something to say about a shove: the oddest thing about it, and not every time. */
  private judge(side: Side, id: number) {
    const { match, lost } = this, p = match.table.pucks[id]!, you = this.yours(side), sometimes = Math.random() < 0.5
    if (p.state === 'on' && hangs(p) && match.board.id === 'plank') this.say('hang')
    else if (this.falls.get(id)?.short) { if (you) this.say('short') }
    else if (lost[1 - side]!) { if (you || sometimes) this.say(you ? 'knock' : 'theirKnock') }
    else if (lost[side]! > (p.state === 'off' ? 1 : 0)) this.say('own')
    else if (p.state === 'off') { if (you || sometimes) this.say('gutter') }
    else if (you && match.board.id === 'plank' && worth(p) === 3 && sometimes) this.say('three')
  }
  private settle() {
    const { match, ui, sound } = this, { last } = match
    this.tell(); this.counted = 0
    if (this.state !== 'playing') return
    if (!last) { this.say('none'); return }
    const good = this.yours(last.side), { pucks } = match.table
    last.pucks.forEach(({ id, points }, i) => { const el = document.createElement('b'); el.textContent = String(points); el.style.animationDelay = `${i * 0.16}s`; ui.marks.append(el); this.marks.push({ el, x: pucks[id]!.x, y: pucks[id]!.y }); sound?.point(i) })
    sound?.crowd(good ? 'pleased' : 'sorry'); this.haptics.play(FEEL.score)
    this.say(last.points >= 6 ? 'big' : good ? 'end' : 'theirEnd')
  }
  private finish() {
    const { ui, friend, me, match: { score, board } } = this, mine = score[me], won = mine > score[1 - me]!
    ui.end.textContent = punchline(friend ? score : [mine, score[1 - me]!], friend); ui.verdict.textContent = remark(friend ? 'friends' : won ? 'won' : board.to - mine <= 2 ? 'close' : 'lost', board.id === 'rink')
    ui.blue.textContent = String(score[0]); ui.red.textContent = String(score[1]); ui.again.firstElementChild!.textContent = again(this.games); ui.home.firstElementChild!.textContent = this.link ? 'Leave' : 'Change things'
    this.hushUp(); this.show('results'); this.sound?.crowd(won || friend ? 'won' : 'lost'); if (won || friend) this.sound?.win(); else this.sound?.lose()
    ui.again.focus({ preventScroll: true })
  }

  // Every frame

  private tick(dt: number) {
    const { stage, state, match, ui } = this, canvas = stage.renderer.domElement, calm = this.calm.matches
    if (!canvas.clientWidth || !canvas.clientHeight) return
    if (state === 'paused') dt = 0 // still drawn, because the device might be turned
    this.time += dt; this.counted += dt
    if (state !== 'paused') this.advance(dt)
    this.view(dt, canvas.clientWidth, canvas.clientHeight)
    this.pieces(dt); this.effects.update(dt)
    if (state === 'playing') this.hud()
    if (this.saying) { this.saying = Math.max(0, this.saying - dt); if (this.saying < FADE) ui.remark.removeAttribute('data-show') }
    if (this.over && (this.over += dt) > 0.6) { this.over = 0; this.finish() }

    // Nobody cheers for a hanger until they're sure of it.
    if (this.hush && (this.hush -= dt) <= 0) { this.hush = 0; if (state === 'playing') { this.sound?.crowd('won'); const p = match.table.pucks.findLast(p => p.state === 'on' && hangs(p)); if (p && !calm) this.effects.party(p.x, p.y, -1) } }
    const speed = Math.max(0, ...match.table.pucks.map(p => Math.hypot(p.vx, p.vy)))
    this.sound?.slide(state === 'playing' ? speed : 0)
    const hint = this.hint()
    ui.hint.toggleAttribute('data-show', !!hint); if (hint && ui.hint.textContent !== hint) ui.hint.textContent = hint
    stage.render()
  }

  /** How to shove, then how to aim. */
  private hint() {
    const { match, shoved } = this, touch = this.app.classList.contains('touch')
    if (this.state !== 'playing' || match.phase !== 'aim' || shoved > 1 || this.look || this.swap || this.shove.held || this.power) return ''
    if (!this.mine) return this.link && !shoved ? `You’re ${this.me ? 'red' : 'blue'}. They’re first.` : ''
    if (this.turnTime < 1.4) return ''
    if (shoved) return `To aim, ${touch ? 'tap' : 'click'} past the red line`
    const { turned, flipped } = this.stage
    return touch ? 'Pull back a little, then push' : `Hold the mouse, pull back and push. Or hold ${turned ? flipped ? '→' : '←' : flipped ? '↓' : '↑'}`
  }

  private advance(dt: number) {
    const { match, input, shove, run } = this
    if (match.phase === 'aim') {
      this.turnTime += dt
      if (run) this.runUp(run, dt)
      else if (this.mine) {
        const side = input.sideways
        if (side || input.power) this.ready()
        if (input.power && side) shove.target = undefined
        if (input.power) { const t = (this.power ? Math.abs(this.power) : 0) + dt / KEYS.power; this.power = t > 1 ? 0.01 : t; this.angle = clamp(this.angle + side * KEYS.aim * dt, -KEYS.widest, KEYS.widest); shove.y = HOME - (HOME - BACK) * this.power }
        else if (side) { shove.x = clamp(shove.x + side * KEYS.line * dt, -HALF + PUCK, HALF - PUCK) }
        if (shove.target) this.angle = shove.angle
        else if (shove.held && !input.power) this.angle += (shove.angle - this.angle) * Math.min(1, dt * 30)
        if (!shove.held && !input.power) { shove.y += (HOME - shove.y) * (1 - Math.exp(-dt * 9)); if (!shove.target) this.angle *= Math.exp(-dt * 6) }
      }
    }
    this.keepInTouch()
    match.hold = this.saying > 0 // the camera waits until it has gone
    this.owed += dt
    while (this.owed >= STEP) { this.owed -= STEP; for (const e of this.match.step()) this.hear(e) }
  }
  /** The pusher lines up, pulls back and goes. */
  private runUp(run: NonNullable<typeof this.run>, dt: number) {
    const { shot, from, bot } = run, { shove } = this, wait = bot ? BOT.line + BOT.back : 0, far = Math.hypot(LINE - from.y, shot.x - from.x), long = 2 * far / shot.speed
    run.t += dt
    if (run.t < wait) { const a = smooth(0, BOT.line * 0.8, run.t), b = smooth(BOT.line, wait, run.t); shove.x = lerp(0, from.x, a); shove.y = lerp(HOME, from.y, b); return }
    const t = (run.t - wait) / long
    if (t >= 1) { this.go(shot); return }
    shove.x = lerp(from.x, shot.x, t * t); shove.y = lerp(from.y, LINE, t * t)
  }

  private view(dt: number, w: number, h: number) {
    const { stage, match, state } = this, calm = this.calm.matches, title = this.idle, p = match.table.pucks.find(p => p.vx || p.vy), wide = w > h
    const was = this.pull, to = title ? 0 : 1; this.pull = calm ? to : to > was ? Math.min(to, was + dt * 1.8) : Math.max(to, was - dt * 1.8)
    const k = 1 - smooth(0, 1, this.pull), fast = p && !calm ? clamp(p.vy / 5, 0, 1) : 0
    this.slid += (fast - this.slid) * Math.min(1, dt * 4)
    this.swap = Math.max(0, this.swap - dt)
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
    this.app.classList.toggle('close-up', stage.focus < (stage.near + stage.far) / 2 !== stage.flipped) // the bottom of the screen, or the right
    stage.fit(w, h, stage.scale / (Math.min(Math.min(w, h) / 1.72, Math.max(w, h) / 2.35)), { x: stage.middle.x - w / 2, y: stage.middle.y - h / 2 })
  }

  private pieces(dt: number) {
    const { match, stage, shove, hands, run, owed } = this, { angle } = stage, { pucks } = match.table, moving = pucks.filter(p => p.vx || p.vy).sort((a, b) => Math.hypot(b.vx, b.vy) - Math.hypot(a.vx, a.vy))[0], hand = match.current, racked = [0, 0], over = stage.flipped, scoring = match.phase === 'count' || match.phase === 'over' ? match.last?.pucks.map(p => p.id) : undefined
    const watch = moving ?? (hand ? shove : undefined)
    pucks.forEach((p, i) => {
      const view = this.pucks[i]!, fall = this.falls.get(p.id), from = this.from[i], late = from ? smooth(0, SWAP, this.swap) : 0
      // On its way back from the last round, over the top of everything.
      const put = (x: number, y: number, z: number) => [lerp(x, from?.x ?? x, late), lerp(y, from?.y ?? y, late), lerp(z, from?.z ?? z, late) + Math.sin(late * Math.PI)] as const
      // The ones that score jump about, and the rest fade.
      const place = scoring?.indexOf(p.id) ?? -1, faded = !!scoring && place < 0, t = this.counted - place * 0.16, hop = place < 0 || t < 0 || this.calm.matches ? 0 : Math.abs(Math.sin(t * 6)), twist = hop * Math.sin(t * 31) * 0.16
      view.root.visible = p.state !== 'off' || !!fall
      if (p.state === 'hand') { view.update(...put(shove.x, shove.y, 0.03), { at: { x: shove.x + Math.sin(this.angle), y: LONG }, angle, dt }); return }
      if (p.state === 'rack') { const s = !p.side === over ? 1 : -1; view.update(...put(s * (HALF + GUTTER / 2), (over ? 0.28 : 0.05) + racked[p.side]!++ * 0.22, DEEP + 0.1), { at: watch, angle, dt }); return }
      if (fall) {
        const off = Math.abs(fall.x) > HALF || fall.y > LONG || fall.y < 0
        if (off) { fall.vz -= 26 * dt; fall.z = Math.max(DEEP + 0.1, fall.z + fall.vz * dt) }
        const down = fall.z <= DEEP + 0.1, drag = Math.exp(-dt * (down ? 5 : 0.4)), edge = HALF + GUTTER / 2
        fall.vx *= drag; fall.vy *= drag; fall.x = clamp(fall.x + fall.vx * dt, -edge, edge); fall.y = clamp(fall.y + fall.vy * dt, -GUTTER / 2, LONG + GUTTER / 2)
        // It settles in the middle of the gutter.
        if (off && fall.y < LONG && fall.y > 0) fall.x += (Math.sign(fall.x) * edge - fall.x) * Math.min(1, dt * 9); else if (off) fall.y += ((fall.y > LONG ? LONG + GUTTER / 2 : -GUTTER / 2) - fall.y) * Math.min(1, dt * 9)
        const tip = off && !down ? 0.9 : 0
        view.update(fall.x, fall.y, fall.z, { worried: off, faded, tilt: { x: Math.sign(fall.x) * (Math.abs(fall.x) > HALF ? tip : 0), y: fall.y > LONG ? tip : 0 }, angle, dt })
        return
      }
      // Close to an edge it teeters, and thinks about it.
      const near = Math.max(Math.abs(p.x) - 0.41, p.y - (LONG - 0.09), 0) / 0.09, side = Math.abs(p.x) - 0.41 > p.y - (LONG - 0.09), sway = this.calm.matches ? 0 : near * 0.12 * (1 + Math.sin(this.time * 7 + i)), rink = match.board.id === 'rink'
      const coming = moving && moving !== p && Math.hypot(moving.x - p.x, moving.y - p.y) < 0.55 && (p.x - moving.x) * moving.vx + (p.y - moving.y) * moving.vy > 0.1
      view.update(p.x + p.vx * owed, p.y + p.vy * owed, 0.03, { at: p === moving ? { x: p.x + p.vx, y: p.y + p.vy } : near ? { x: p.x + (side ? Math.sign(p.x) : 0), y: p.y + (side ? 0 : 1) } : watch, worried: near > 0 && !rink, wince: !!coming, faded, hop, twist, tilt: { x: side ? Math.sign(p.x) * sway : 0, y: side ? 0 : sway }, angle, dt })
    })
    if (moving && dt) this.effects.streak(moving.x, moving.y, Math.hypot(moving.vx, moving.vy), moving.side ? RED : BLUE, this.calm.matches); else if (!moving) this.effects.cut()

    this.spots = this.pucks.map(({ root: { position: p } }) => ({ x: p.x / K, y: p.y / K, z: p.z }))

    // The pusher holds the back of the puck, and stops at the line.
    hands.forEach((h, i) => {
      const playing = match.turn === i && match.phase === 'aim', soon = Math.min(1, dt * (this.turnTime < 0.3 ? 14 : 200))
      if (playing) { h.x += (shove.x - h.x) * soon; h.y += (shove.y - h.y) * soon; h.a += ((run ? run.shot.angle : this.angle) - h.a) * Math.min(1, dt * 14) }
      else if (match.phase === 'aim' || match.phase === 'count') { h.y += (-0.6 - h.y) * Math.min(1, dt * 6); h.a *= Math.exp(-dt * 6) }
      const { position, rotation } = this.pushers[i]!; position.set(h.x * K, h.y * K, 0.03); rotation.z = -h.a
    })
    this.line.visible = match.phase === 'aim' && (this.power > 0 || shove.held || !!shove.target)
    if (this.line.visible) { const { target } = shove; this.line.material.color.set(match.turn ? RED : BLUE); this.line.position.set(shove.x * K, (target ? LINE : shove.y) * K, 0.04); this.line.rotation.z = -this.angle; this.line.scale.y = this.power || !target ? 5 + this.power * 14 : Math.hypot(target.x - shove.x, target.y - LINE) * K }
  }

  private hud() {
    const { stage, match, ui, shove } = this, { style } = ui.power
    ui.power.toggleAttribute('data-show', this.power > 0)
    if (this.power) { const at = stage.toScreen(shove.x, shove.y); style.left = `${at.x + (stage.turned ? -9 : stage.scale * 0.2)}px`; style.top = `${at.y + (stage.turned ? stage.scale * 0.2 + 65 : 0)}px`; style.setProperty('--power', String(this.power)) }
    const pucks = match.current ? match.table.pucks.map(p => p.state === 'hand' ? { ...p, x: shove.x, y: shove.y } : p) : match.table.pucks
    this.strip.draw(match.board.id, stage.turned, stage.flipped, pucks, stage.focus - stage.sees / 2, stage.focus + stage.sees / 2)
    for (const m of this.marks) { const at = stage.toScreen(m.x, m.y); m.el.style.left = `${at.x}px`; m.el.style.top = `${at.y}px` }
  }

  dispose() { this.link?.close(); cancelAnimationFrame(this.frame); this.controller.abort(); this.input.dispose(); this.stats?.remove(); this.ui.boards.querySelectorAll('label').forEach(l => l.remove()); this.ui.who.querySelectorAll('label').forEach(l => l.remove()); this.stage.dispose(); this.sound?.setActive(false) }
}
