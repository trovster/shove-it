// The moment on the social card. scripts/artwork.mjs runs this in the game: a red one hangs off the end, worried, as a blue one arrives.
const g = game, wait = ms => new Promise(r => setTimeout(r, ms))
document.querySelectorAll('#hud, #title, .top, #splash, #status').forEach(e => { e.style.display = 'none' })
g.who = 'friend'; g.board = { id: 'plank', to: 15 }; g.begin(); await wait(900); cancelAnimationFrame(g.frame); g.hushUp()
const m = g.match, p = m.table.pucks, on = (i, x, y, vx = 0, vy = 0) => Object.assign(p[i], { x, y, vx, vy, state: 'on' })
on(1, 0.3, 5.97); on(0, -0.31, 5.5); on(2, 0.02, 5.74); on(3, 0.33, 5.24); on(5, -0.12, 5.12); on(4, -0.3, 4.08, 0, 2.1)
m.hung.add(1); m.phase = 'slide'; m.played = 5; g.stage.focus = g.stage.far
for (let i = 0; i < 40; i++) g.tick(1 / 120)
const logo = new Image(); logo.src = 'assets/ui/logo.webp?' + Date.now()
logo.style.cssText = 'position:absolute;left:71%;top:50%;translate:-50% -50%;width:560px;height:auto;filter:drop-shadow(0 12px 22px rgb(0 0 0 / 0.5))'
document.getElementById('app').append(logo); await logo.decode()
