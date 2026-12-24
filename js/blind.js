// The logic of the minigame "blind guessing": a random board and the square to ask about. No page code, tested in Node.
export const PIECE_COUNT = [8, 12]; // fewest and most pieces on the board, kings included
export const SECONDS = 5;           // how long you see them
export const OCCUPIED = .75;        // how often the square asked about has a piece on it

const SET = { q: 1, r: 2, b: 2, n: 2, p: 8 }; // what each side has besides its king
export const SQUARES = [...'abcdefgh'].flatMap(f => [...'12345678'].map(r => f + r));
const adjacent = (a, b) => Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) < 2 && Math.abs(a[1] - b[1]) < 2;
const pick = (list, rand) => list[Math.floor(rand() * list.length)];
function shuffle(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// { e4: 'wk', ... }: the kings, and then pieces drawn at random from two normal sets.
export function randomLayout(rand = Math.random) {
  const [min, max] = PIECE_COUNT, n = min + Math.floor(rand() * (max - min + 1));
  const free = shuffle(SQUARES, rand), take = ok => free.splice(free.findIndex(ok), 1)[0];
  const white = take(() => true), layout = { [white]: 'wk', [take(s => !adjacent(s, white))]: 'bk' };
  const bag = [...'wb'].flatMap(c => Object.entries(SET).flatMap(([p, k]) => Array(k).fill(c + p)));
  for (const p of shuffle(bag, rand).slice(0, n - 2)) layout[take(s => p[1] !== 'p' || !'18'.includes(s[1]))] = p;
  return layout;
}
export const askSquare = (layout, rand = Math.random) => pick(rand() < OCCUPIED ? Object.keys(layout) : SQUARES.filter(s => !layout[s]), rand);
