import './style.css';
import { MOVES, TARGET, winner, randomMove } from '../shared/game.js';
const $ = id => document.getElementById(id);
const buttons = [...document.querySelectorAll('[data-move]')];
const symbols = {rock:'✊ Rock',paper:'✋ Paper',scissors:'✌ Scissors'};
let mode = null, socket = null, state = null, pending = false, connectTimer = null;
const set = (id,value)=>{ $(id).textContent = String(value); };
const show = (id,visible)=>{ $(id).hidden = !visible; };
const initial = () => ({status:'match', name:'You', opponent:'Computer', phase:'playing', round:1, score:{you:0,opponent:0,draws:0}, you:null, opponentMove:null, outcome:null, matchOutcome:null});
function closeSocket() {
  clearTimeout(connectTimer);
  const old = socket; socket = null;
  if (old) old.close();
}
function home() {
  closeSocket(); mode=null; state=null; pending=false;
  show('home',true);show('arena',false);$('online').focus();
}
function openArena(value) {
  mode=value; show('home',false);show('arena',true);
  set('mode-label',value==='cpu'?'Computer':'Online multiplayer');$('leave').focus();
}
function send(type, extras = {}) {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify({type,...extras}));return true;
}
function connect() {
  closeSocket();pending=false;state={status:'connecting'};render();
  const ws = new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/api/play');
  socket=ws;
  connectTimer=setTimeout(()=>{if(socket===ws){closeSocket();state={status:'offline',notice:'Connection timed out. Try again.'};render();}},10000);
  ws.addEventListener('open',()=>{if(socket===ws){clearTimeout(connectTimer);send('queue');}});
  ws.addEventListener('message',e=>{
    if(socket!==ws) return;
    try {
      const msg=JSON.parse(e.data);
      if(msg.type!=='state') return;
      pending=false;state=msg;render();
    } catch { ws.close(); }
  });
  ws.addEventListener('close',()=>{
    if(socket!==ws)return;
    clearTimeout(connectTimer);socket=null;pending=false;
    state={status:'offline',notice:'The multiplayer connection closed. You can reconnect or play the computer.'};render();
  });
  ws.addEventListener('error',()=>{if(socket===ws)ws.close();});
}
function render() {
  if(!mode||!state)return;
  const s=state, active=s.status==='match', scores=s.score||{you:0,opponent:0,draws:0};
  set('you-name',s.name||'You');set('opponent-name',s.opponent||'Opponent');set('you-score',scores.you);set('opponent-score',scores.opponent);
  set('round',active?'Round '+s.round:'First to '+TARGET);set('draws',scores.draws+' '+(scores.draws===1?'draw':'draws'));
  show('moves',active);show('reveal',active&&s.phase!=='playing');show('next',false);show('retry',false);
  for(const button of buttons){
    button.disabled=!active||s.phase!=='playing'||!!s.you||pending;
    button.classList.toggle('selected',s.you===button.dataset.move);
    button.setAttribute('aria-pressed',String(s.you===button.dataset.move));
  }
  if(!active){
    set('status',s.status==='queued'?'Finding an opponent…':s.status==='connecting'?'Connecting…':'Ready when you are');
    set('detail',s.status==='queued'?'You will be matched automatically when another player joins.':s.notice||'Connecting to the game server.');
    show('retry',s.status==='idle'||s.status==='offline');set('retry','Find opponent');
  } else if(s.phase==='playing'){
    set('status',s.you?'Move locked in':pending?'Submitting move…':'Choose your move');
    set('detail',s.you?'Waiting for your opponent.':s.opponentLocked?'Your opponent is ready. Make your move.':'Rock beats scissors. Paper beats rock. Scissors beats paper.');
  } else {
    set('your-reveal',symbols[s.you]||'—');set('their-reveal',symbols[s.opponentMove]||'—');
    set('status',s.phase==='finished'?(s.matchOutcome==='win'?'You won the match!':'Your opponent won the match'):(s.outcome==='win'?'You win this round!':s.outcome==='loss'?'Opponent wins this round':'It’s a draw!'));
    set('detail',s.phase==='finished'?'First to five wins. Play again?':s.ready?'Waiting for your opponent to continue.':'Both moves have been revealed.');
    if(s.phase==='finished'){
      show('retry',true);set('retry',mode==='cpu'?'Play again':'Find another opponent');
    }else{
      show('next',true);$('next').disabled=!!s.ready||pending;set('next',s.ready?'Waiting…':'Next round');
    }
  }
  updateTimer();
}
function updateTimer(){
  const deadline=state?.status==='match'&&state.phase!=='finished'&&mode==='online'&&state.deadline;
  set('timer',deadline?Math.max(0,Math.ceil((deadline-Date.now())/1000))+'s remaining':'');
}
setInterval(updateTimer,1000);
$('online').onclick=()=>{openArena('online');connect();};
$('computer').onclick=()=>{openArena('cpu');state=initial();render();};
$('leave').onclick=home;
for(const button of buttons)button.onclick=()=>{
  const move=button.dataset.move;
  if(!MOVES.includes(move)||state?.phase!=='playing'||state.you||pending)return;
  if(mode==='online'){
    pending=send('move',{matchId:state.matchId,round:state.round,move});render();return;
  }
  const opponentMove=randomMove(),outcome=winner(move,opponentMove);
  const score={...state.score};score[outcome==='win'?'you':outcome==='loss'?'opponent':'draws']++;
  const matchOutcome=score.you===TARGET?'win':score.opponent===TARGET?'loss':null;
  state={...state,you:move,opponentMove,outcome,score,matchOutcome,phase:matchOutcome?'finished':'result'};render();
};
$('next').onclick=()=>{
  if(state?.phase!=='result'||pending||state.ready)return;
  if(mode==='online'){pending=send('ready',{matchId:state.matchId,round:state.round});render();}
  else{state={...state,phase:'playing',round:state.round+1,you:null,opponentMove:null,outcome:null};render();buttons[0].focus();}
};
$('retry').onclick=()=>{
  if(mode==='cpu'){state=initial();render();buttons[0].focus();return;}
  if(state?.phase==='finished'){send('leave');send('queue');}
  else if(socket?.readyState===WebSocket.OPEN)send('queue');
  else connect();
};
const themeKey='rps.theme';
try{const saved=localStorage.getItem(themeKey);if(['light','dark'].includes(saved))document.documentElement.dataset.theme=saved;}catch{}
$('theme').onclick=()=>{
  const dark=document.documentElement.dataset.theme==='dark'||(!document.documentElement.dataset.theme&&matchMedia('(prefers-color-scheme: dark)').matches);
  const theme=dark?'light':'dark';document.documentElement.dataset.theme=theme;
  try{localStorage.setItem(themeKey,theme);}catch{}
};
window.addEventListener('pagehide',closeSocket);
window.addEventListener('pageshow',e=>{if(e.persisted&&mode==='online')connect();});
