import { LEVELS } from './sim/Rival.ts'
import type { Level } from './sim/Rival.ts'
import { BOARDS } from './sim/Score.ts'
import type { Board } from './sim/Score.ts'

const NS = 'shove-it:'
const read = (key: string) => { try { return localStorage.getItem(NS + key) } catch { return null } }
const write = (key: string, value: string) => { try { localStorage.setItem(NS + key, value) } catch { /* Storage may be full or switched off. */ } }

/** Who's playing: the computer, or somebody else on this device. */
export type Who = Level | 'friend'
export const PLAYERS: readonly Who[] = [...LEVELS, 'friend']
export const readWho = (): Who => PLAYERS.find(l => l === read('who')) ?? 'easy'
export const saveWho = (who: Who) => write('who', who)
export const readBoard = (): Board => BOARDS.find(b => b.id === read('board')) ?? BOARDS[0]
export const saveBoard = (board: Board) => write('board', board.id)
export const readMuted = () => read('muted') === '1'
export const saveMuted = (muted: boolean) => write('muted', muted ? '1' : '0')
