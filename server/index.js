import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep } from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { createLobby } from './lobby.js';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png', '.ico':'image/x-icon', '.woff2':'font/woff2' };
export function createGameServer({ publicOrigin = process.env.PUBLIC_ORIGIN, maxClients = 500 } = {}) {
  const lobby = createLobby();
  const server = http.createServer(async (req,res) => {
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' ws: wss:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405, {Allow:'GET, HEAD'}).end(); return; }
    try {
      const path = decodeURIComponent(new URL(req.url,'http://localhost').pathname);
      if (path === '/api/health') {
        res.writeHead(200, {'Content-Type':'application/json','Cache-Control':'no-store'}).end(req.method === 'HEAD' ? undefined : '{"status":"ok"}'); return;
      }
      const root = resolve(dist);
      const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
      if (!file.startsWith(root+sep) || (path !== '/' && !path.startsWith('/assets/') && path !== '/favicon.svg')) { res.writeHead(404).end(); return; }
      const info = await stat(file);
      if (!info.isFile()) { res.writeHead(404).end(); return; }
      res.writeHead(200, {'Content-Type':types[extname(file)] || 'application/octet-stream','Content-Length':info.size,'Cache-Control':path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'});
      if (req.method === 'HEAD') res.end();
      else createReadStream(file).on('error',()=>res.destroy()).pipe(res);
    } catch { if (!res.headersSent) res.writeHead(404).end(); else res.destroy(); }
  });
  const wss = new WebSocketServer({noServer:true,maxPayload:1024,perMessageDeflate:false});
  server.on('upgrade',(req,socket,head)=>{
    let valid = false;
    try {
      const origin = new URL(req.headers.origin);
      valid = ['http:','https:'].includes(origin.protocol) && (publicOrigin ? origin.origin === new URL(publicOrigin).origin : origin.host === req.headers.host);
    } catch {}
    if (req.url !== '/api/play' || !valid || wss.clients.size >= maxClients) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); return;
    }
    wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
  });
  wss.on('connection', ws=>{
    ws.alive = true;
    const p = lobby.attach(message=>{
      if (ws.readyState === WebSocket.OPEN) {
        if (ws.bufferedAmount > 65536) ws.terminate();
        else ws.send(JSON.stringify(message));
      }
    });
    let count = 0, windowStart = Date.now();
    ws.on('pong',()=>{ws.alive=true;});
    ws.on('message',(data,binary)=>{
      if (Date.now()-windowStart >= 10000) { count=0; windowStart=Date.now(); }
      if (++count > 40 || binary) { ws.close(1008,'Invalid traffic'); return; }
      try { lobby.receive(p, JSON.parse(data.toString())); } catch { ws.close(1008,'Invalid message'); }
    });
    ws.on('error',()=>ws.terminate());
    ws.on('close',()=>lobby.detach(p));
  });
  const tick = setInterval(()=>lobby.expire(),1000);
  const heartbeat = setInterval(()=>{
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate();
      else { ws.alive=false; ws.ping(); }
    }
  },15000);
  server.on('close',()=>{clearInterval(tick);clearInterval(heartbeat);});
  function close() { for (const ws of wss.clients) ws.terminate(); wss.close(); return new Promise(r=>server.close(r)); }
  return {server,close};
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {server,close} = createGameServer();
  server.listen(Number(process.env.PORT || 3000),process.env.HOST || '0.0.0.0',()=>console.log('Rock Paper Scissors listening on',server.address().port));
  process.once('SIGTERM',()=>void close());
  process.once('SIGINT',()=>void close());
}
