import { randomInt, randomUUID } from 'node:crypto';
import { isMove, winner, TARGET, ROUND_MS } from '../shared/game.js';

const adjectives = ['Swift', 'Quiet', 'Cosmic', 'Lucky', 'Bold', 'Mighty', 'Clever', 'Neon', 'Gentle', 'Wild'];
const animals = ['Otter', 'Fox', 'Raven', 'Panda', 'Lynx', 'Gecko', 'Owl', 'Moth', 'Wolf', 'Koala'];
export function createLobby({ now = Date.now, timeout = ROUND_MS } = {}) {
  const players = new Set(), queue = new Set(), matches = new Set();
  function send(p, state) { p.send({ type: 'state', name: p.name, ...state }); }
  function idle(p, notice = '') { send(p, { status: 'idle', notice }); }
  function snapshot(m, i) {
    const j = 1-i;
    const revealed = m.phase !== 'playing';
    return {
      status: 'match', matchId: m.id, opponent: m.players[j].name,
      round: m.round, phase: m.phase, deadline: m.deadline,
      score: { you: m.scores[i], opponent: m.scores[j], draws: m.draws },
      you: m.moves[i], opponentMove: revealed ? m.moves[j] : null,
      opponentLocked: m.moves[j] !== null,
      ready: m.ready[i], opponentReady: m.ready[j],
      outcome: revealed ? winner(m.moves[i], m.moves[j]) : null,
      matchOutcome: m.phase === 'finished' ? (m.scores[i] === TARGET ? 'win' : 'loss') : null
    };
  }
  function publish(m) { m.players.forEach((p,i) => send(p, snapshot(m,i))); }
  function end(m, leaver, notice) {
    matches.delete(m);
    for (const p of m.players) {
      p.match = null;
      if (players.has(p) && (m.phase !== 'finished' || p === leaver)) idle(p, p === leaver ? '' : notice);
    }
  }
  function attach(sendMessage) {
    const p = { name: adjectives[randomInt(adjectives.length)] + animals[randomInt(animals.length)] + randomInt(1000,10000), send: sendMessage, match: null, queuedAt: 0 };
    players.add(p); idle(p); return p;
  }
  function leave(p) {
    queue.delete(p);
    if (p.match) end(p.match, p, 'Your opponent left the match.');
    else idle(p);
  }
  function detach(p) {
    players.delete(p); queue.delete(p);
    if (p.match) end(p.match, p, 'Your opponent disconnected.');
  }
  function join(p) {
    if (p.match || queue.has(p)) return;
    const other = queue.values().next().value;
    if (!other) {
      p.queuedAt = now(); queue.add(p); send(p, {status:'queued'}); return;
    }
    queue.delete(other);
    const m = { id: randomUUID(), players: [other,p], scores:[0,0], draws:0, moves:[null,null], ready:[false,false], round:1, phase:'playing', deadline:now()+timeout };
    other.match = p.match = m; matches.add(m); publish(m);
  }
  function expire() {
    const t = now();
    for (const p of queue) if (t-p.queuedAt >= 300000) { queue.delete(p); idle(p,'No opponent found. Try again or play the computer.'); }
    for (const m of matches) if (t >= m.deadline) {
      end(m, null, m.phase === 'finished' ? 'Match complete. Find another opponent to play again.' : 'The round timed out. Find a new opponent to continue.');
    }
  }
  function receive(p, msg) {
    if (!players.has(p) || !msg || typeof msg !== 'object' || Array.isArray(msg)) return;
    expire();
    if (msg.type === 'queue') return join(p);
    if (msg.type === 'leave') return leave(p);
    const m = p.match;
    if (!m || msg.matchId !== m.id || msg.round !== m.round) return;
    const i = m.players.indexOf(p);
    if (msg.type === 'move' && m.phase === 'playing' && m.moves[i] === null && isMove(msg.move)) {
      m.moves[i] = msg.move;
      if (m.moves.every(isMove)) {
        const result = winner(...m.moves);
        if (result === 'draw') m.draws++;
        else m.scores[result === 'win' ? 0 : 1]++;
        m.phase = m.scores.includes(TARGET) ? 'finished' : 'result';
        m.deadline = now()+timeout;
      }
      publish(m);
    } else if (msg.type === 'ready' && m.phase === 'result') {
      m.ready[i] = true;
      if (m.ready.every(Boolean)) {
        m.round++; m.moves = [null,null]; m.ready = [false,false]; m.phase = 'playing'; m.deadline = now()+timeout;
      }
      publish(m);
    }
  }
  return { attach, detach, receive, expire };
}
