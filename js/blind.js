// The logic of the minigame "blind guessing": a random board and the square to ask about. No page code, tested in Node.
// The first board has one piece, and every next one has one more.
export const MOST = 32;             // more pieces than this never come
export const seconds = n => n < 4 ? 3 : 5; // how long you see n pieces
export const OCCUPIED = .75;        // how often the square asked about has a piece on it

const SET = { k: 1, q: 1, r: 2, b: 2, n: 2, p: 8 };
export const SQUARES = [...'abcdefgh'].flatMap(f => [...'12345678'].map(r => f + r));
const adjacent = (a, b) => Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) < 2 && Math.abs(a[1] - b[1]) < 2;
const pick = (list, rand) => list[Math.floor(rand() * list.length)];
function shuffle(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// { e4: 'wn', ... }: n pieces drawn at random from two normal sets. Kings never stand side by side, and pawns not on the first or last row.
export function randomLayout(n, rand = Math.random) {
  const free = shuffle(SQUARES, rand), layout = {}, bag = [...'wb'].flatMap(c => Object.entries(SET).flatMap(([p, k]) => Array(k).fill(c + p))); let king;
  // The pieces that can't stand everywhere go first, or there could be no square left for them.
  for (const p of shuffle(bag, rand).slice(0, n).sort((a, b) => 'kp'.includes(b[1]) - 'kp'.includes(a[1]))) {
    const sq = free.splice(free.findIndex(s => p[1] === 'p' ? !'18'.includes(s[1]) : p[1] === 'k' && king ? !adjacent(s, king) : true), 1)[0];
    if (p[1] === 'k') king = sq; layout[sq] = p;
  }
  return layout;
}
export const askSquare = (layout, rand = Math.random) => pick(rand() < OCCUPIED ? Object.keys(layout) : SQUARES.filter(s => !layout[s]), rand);
