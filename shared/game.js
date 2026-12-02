export const MOVES = Object.freeze(['rock', 'paper', 'scissors']);
export const TARGET = 5;
export const ROUND_MS = 45000;
export const isMove = move => MOVES.includes(move);
export function winner(a, b) {
  if (!isMove(a) || !isMove(b)) throw new TypeError('Invalid move');
  if (a === b) return 'draw';
  return ((MOVES.indexOf(a) - MOVES.indexOf(b) + 3) % 3 === 1) ? 'win' : 'loss';
}
export function randomMove() {
  const byte = new Uint8Array(1);
  do { globalThis.crypto.getRandomValues(byte); } while (byte[0] === 255);
  return MOVES[byte[0] % 3];
}
