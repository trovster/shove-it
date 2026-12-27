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
/** What it says instead on the Rink, which isn't a table and isn't made of wood. */
const ICE: Record<string, string> = {
  'No leaning on the table.': 'No leaning on the ice.',
  'It’s only wood. Mostly.': 'It’s only water. Mostly.',
  'They’ve cleared your table.': 'They’ve cleared your house.',
  'It’s only a bit of wood.': 'It’s only a bit of ice.',
  'Blame the wax.': 'Blame the ice.',
  'You may lean on the table now.': 'You may lean on the ice now.',
  'So close. The table heard you.': 'So close. The ice heard you.',
}

const last = new Map<When, string>()
/** Something to say, and never the same thing twice running. */
export function remark(when: When, rink = false, random: () => number = Math.random): string {
  const all: readonly string[] = LINES[when], others = all.length > 1 ? all.filter(l => l !== last.get(when)) : all, line = others[Math.floor(random() * others.length)]!
  last.set(when, line)
  return rink ? ICE[line] ?? line : line
}

/** What the card says while two devices find each other, or lose each other: a heading, a line and its button. */
export const MEETING = {
  waiting: ['Two can play.', 'Point the other phone’s camera at this. It helps to share the same Wi-Fi.', 'Never mind'],
  joining: ['Pulling up a stool…', 'Looking for the other player.', 'Never mind'],
  offline: ['Nobody’s picking up.', 'You both need the internet for a moment, just to be introduced.', 'Back to the start'],
  silent: ['No answer.', 'Get on the same Wi-Fi, ask them for a new code, and scan that.', 'Back to the start'],
  left: ['They’ve gone.', 'Either they left, or the Wi-Fi did.', 'Back to the start'],
} as const

/** The heading on the results. With two people, it says which colour. */
export const punchline = ([you, them]: readonly [number, number], friend: boolean) => friend ? `${you > them ? 'Blue' : 'Red'} shoved it.` : you > them ? 'You shoved it.' : 'Pushed your luck.'
/** The button that starts another, which has heard it before. */
export const again = (games: number) => games >= 3 ? 'You said that an hour ago.' : 'One more game'
