import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVES, winner, randomMove } from '../shared/game.js';
import { createLobby } from '../server/lobby.js';
test('all nine outcomes and invalid inputs',()=>{
  const expected=[['draw','loss','win'],['win','draw','loss'],['loss','win','draw']];
  MOVES.forEach((a,i)=>MOVES.forEach((b,j)=>assert.equal(winner(a,b),expected[i][j])));
  assert.throws(()=>winner('bomb','rock'));for(let i=0;i<100;i++)assert.ok(MOVES.includes(randomMove()));
});
function setup(){
  let time=0;const lobby=createLobby({now:()=>time,timeout:100});
  let a,b;const p=lobby.attach(s=>a=s),q=lobby.attach(s=>b=s);
  const send=(player,type,extra={})=>lobby.receive(player,{type,...extra});
  send(p,'queue');assert.equal(a.status,'queued');send(p,'queue');assert.equal(a.status,'queued');send(q,'queue');
  return {lobby,p,q,send,get a(){return a},get b(){return b},advance(ms){time+=ms;lobby.expire();}};
}
test('queue, hidden choices, duplicate/stale rejection, scoring, ready and finish',()=>{
  const t=setup(),{p,q,send}=t;
  assert.equal(t.a.matchId,t.b.matchId);assert.equal(t.a.opponent,t.b.name);
  const id=t.a.matchId;
  for(let round=1;round<=5;round++){
    send(p,'move',{matchId:id,round,move:'bomb'});assert.equal(t.a.you,null);
    send(p,'move',{matchId:id,round,move:'rock'});assert.equal(t.b.opponentMove,null);assert.equal(t.b.opponentLocked,true);
    send(p,'move',{matchId:id,round,move:'paper'});assert.equal(t.a.you,'rock');
    send(q,'move',{matchId:id,round:round-1,move:'scissors'});assert.equal(t.b.you,null);
    send(q,'move',{matchId:id,round,move:'scissors'});assert.equal(t.a.outcome,'win');assert.equal(t.b.outcome,'loss');assert.equal(t.a.score.you,round);assert.equal(t.b.score.opponent,round);assert.equal(t.b.opponentMove,'rock');
    send(q,'move',{matchId:id,round,move:'paper'});assert.equal(t.a.score.you,round);
    if(round<5){send(p,'ready',{matchId:id,round});assert.equal(t.a.phase,'result');send(q,'ready',{matchId:id,round});assert.equal(t.a.round,round+1);assert.equal(t.b.opponentMove,null);}
  }
  assert.equal(t.a.phase,'finished');assert.equal(t.a.matchOutcome,'win');assert.equal(t.b.matchOutcome,'loss');
  t.lobby.detach(p);assert.equal(t.b.phase,'finished');assert.equal(t.b.matchOutcome,'loss');
  send(q,'queue');assert.equal(t.b.status,'queued');
});
test('draws, disconnect and expiry',()=>{
  const t=setup(),{p,q,send}=t,id=t.a.matchId;
  send(p,'move',{matchId:id,round:1,move:'paper'});send(q,'move',{matchId:id,round:1,move:'paper'});assert.equal(t.a.score.draws,1);assert.equal(t.a.score.you,0);
  t.lobby.detach(q);assert.equal(t.a.status,'idle');assert.match(t.a.notice,/disconnected/);
  const u=setup();u.advance(100);assert.equal(u.a.status,'idle');assert.match(u.b.notice,/timed out/);
});
test('cancelled and expired queues cannot be matched',()=>{
  let now=0;const lobby=createLobby({now:()=>now});let a,b;
  const p=lobby.attach(s=>a=s),q=lobby.attach(s=>b=s);
  lobby.receive(p,{type:'queue'});lobby.receive(p,{type:'leave'});lobby.receive(q,{type:'queue'});assert.equal(b.status,'queued');assert.equal(a.status,'idle');
  now=300001;lobby.expire();assert.equal(b.status,'idle');lobby.receive(p,{type:'queue'});assert.equal(a.status,'queued');
});
