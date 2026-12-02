import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { createGameServer } from '../server/index.js';
function client(url,origin){
  const ws=new WebSocket(url,{origin}), inbox=[], waiting=[];
  ws.on('message',data=>{const value=JSON.parse(data.toString());const next=waiting.shift();if(next)next(value);else inbox.push(value);});
  return {ws,send:data=>ws.send(JSON.stringify(data)),next:()=>inbox.length?Promise.resolve(inbox.shift()):new Promise(resolve=>waiting.push(resolve))};
}
test('two actual WebSocket clients play a private round',{timeout:10000},async t=>{
  const app=createGameServer();app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  t.after(()=>app.close());
  const host='127.0.0.1:'+app.server.address().port,origin='http://'+host,url='ws://'+host+'/api/play';
  assert.equal((await fetch(origin+'/api/health')).status,200);
  const a=client(url,origin),b=client(url,origin);
  await Promise.all([once(a.ws,'open'),once(b.ws,'open')]);await a.next();await b.next();
  a.send({type:'queue'});assert.equal((await a.next()).status,'queued');b.send({type:'queue'});
  const m=await a.next();await b.next();const round={matchId:m.matchId,round:m.round};
  a.send({type:'move',...round,move:'rock'});await a.next();assert.equal((await b.next()).opponentMove,null);
  b.send({type:'move',...round,move:'scissors'});assert.equal((await a.next()).outcome,'win');assert.equal((await b.next()).outcome,'loss');
  a.ws.close();assert.match((await b.next()).notice,/disconnected/);
});
test('rejects foreign origins',{timeout:5000},async t=>{
  const app=createGameServer();app.server.listen(0,'127.0.0.1');await once(app.server,'listening');t.after(()=>app.close());
  const ws=new WebSocket('ws://127.0.0.1:'+app.server.address().port+'/api/play',{origin:'https://example.invalid'});
  const [err]=await once(ws,'error');assert.match(err.message,/403/);
});
