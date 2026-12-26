const ADJECTIVES = [
  'amber', 'bold', 'brave', 'breezy', 'bright', 'calm', 'cheery', 'clever', 'cosy', 'curious',
  'dapper', 'dusty', 'eager', 'early', 'fancy', 'fuzzy', 'gentle', 'giddy', 'golden', 'happy',
  'hasty', 'humble', 'jolly', 'keen', 'kind', 'late', 'lively', 'lucky', 'mellow', 'merry',
  'mighty', 'neat', 'nimble', 'odd', 'patient', 'plucky', 'polite', 'proud', 'quick', 'quiet',
  'rapid', 'rusty', 'shy', 'sleepy', 'snowy', 'steady', 'sunny', 'tidy', 'wise', 'witty',
];

const ANIMALS = [
  'alpaca', 'badger', 'bat', 'bear', 'beaver', 'bison', 'camel', 'cat', 'crab', 'crane',
  'crow', 'deer', 'dolphin', 'duck', 'eagle', 'falcon', 'ferret', 'finch', 'fox', 'frog',
  'gecko', 'goose', 'hare', 'hedgehog', 'heron', 'ibex', 'jackal', 'koala', 'lemur', 'lizard',
  'llama', 'lynx', 'magpie', 'marmot', 'mole', 'moose', 'newt', 'octopus', 'otter', 'owl',
  'panda', 'penguin', 'puffin', 'rabbit', 'raven', 'seal', 'sparrow', 'tiger', 'turtle', 'walrus',
];

/** FNV-1a: a short, well-known way to turn text into an evenly spread number. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value = Math.imul(value ^ text.charCodeAt(i), 0x01000193);
  }
  return value >>> 0;
}

/**
 * The same browser always gets the same name, and nobody has to store it. The
 * server works it out, so people can't pick a name or borrow someone else's.
 */
export function nameFor(browserId: string): string {
  const pick = (list: string[], salt: string) => list[hash(salt + browserId) % list.length] ?? '';
  const number = 1 + (hash(`number${browserId}`) % 99);
  return `${pick(ADJECTIVES, 'adjective')}-${pick(ANIMALS, 'animal')}-${number.toString()}`;
}

const COLOURS = ['#c2410c', '#0f766e', '#7e22ce', '#be123c', '#1d4ed8', '#4d7c0f', '#a21caf', '#b45309'];

export const colourFor = (name: string) => COLOURS[hash(name) % COLOURS.length] ?? '#1d4ed8';
