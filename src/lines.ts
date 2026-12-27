/** Every remark, by what has just happened. "You" is always blue. */
export const LINES = {
  first: ['No leaning on the table.', 'It’s only wood. Mostly.', 'Mind the pints.'],
  three: ['That’ll do.', 'Somebody’s been practising.', 'Straight on the three. Act normal.'],
  gutter: ['That one’s in the crisps.', 'Bold. Wrong, but bold.', 'It wanted to see the carpet.', 'Too much shove.'],
  short: ['It got tired.', 'Not even halfway. It’s come home.', 'That was more of a nudge.'],
  knock: ['Excuse me. Coming through.', 'They were sitting there.', 'It’s nothing personal. It is.'],
  theirKnock: ['They’ve cleared your table.', 'That was yours.', 'Rude. Accurate, but rude.'],
  own: ['That was one of yours.', 'Friendly fire.'],
  hang: ['It’s hanging. Nobody breathe.', 'Nobody touch the table.', 'Don’t even look at it.'],
  end: ['Get in.', 'Put that on the slate.', 'Don’t look so surprised.'],
  theirEnd: ['It’s only a bit of wood.', 'They’ll be unbearable.', 'Blame the wax.'],
  none: ['It’s a push.', 'All that, for nothing.', 'Nobody saw that end.'],
  big: ['That’s most of a round.', 'Ring the bell.'],
  won: ['Drinks are on them.', 'Do try to be modest.', 'You may lean on the table now.'],
  lost: ['The floor’s not level. Say that.', 'It was your round anyway.', 'It’s the taking part that stings.'],
  close: ['So close. The table heard you.'],
  friends: ['Shake hands. Nicely.', 'One of you is buying.'],
} as const
export type When = keyof typeof LINES

const last = new Map<When, string>()
/** Something to say, and never the same thing twice running. */
export function remark(when: When, random: () => number = Math.random): string {
  const all: readonly string[] = LINES[when], others = all.length > 1 ? all.filter(l => l !== last.get(when)) : all, line = others[Math.floor(random() * others.length)]!
  last.set(when, line)
  return line
}

/** The heading on the results. With two people, it says which colour. */
export const punchline = ([you, them]: readonly [number, number], friend: boolean) => friend ? `${you > them ? 'Blue' : 'Red'} shoved it.` : you > them ? 'You shoved it.' : 'Pushed your luck.'
/** The button that starts another, which has heard it before. */
export const again = (games: number) => games >= 3 ? 'You said that an hour ago.' : 'One more game'
