/* ============================================================================
   games.js · 庭院游戏屋
   职责：小院段位、游戏卡片网格、赢家惩罚票根（票根夹）、五子棋、黄金矿工、
        你画我猜、记忆翻牌；离开游戏屋自动暂停 rAF 与计时器。
   ============================================================================ */
import {
  $, $$, S, TIERS, apiGet, apiPost, celebrate, clear, el, icon, nick, openSheet,
  otherSlot, pad2, refresh, sheetHeader, showSeal, toast
} from './core.js';
import { LB_picCurrent, LB_viewSlot } from './local.js';
import { artBlind, blindBuild, cleanupBlind } from './games-blind.js';
import { dewReward } from './yard.js';
/* ============================================================
   Winner's forfeit stub (赢家惩罚票根) — saved in localStorage
   ============================================================ */
var FORFEIT_KEY = 'yard.forfeits.v1';
var FORFEIT_PRESETS = ['欠一杯奶茶', '明天早安语音', '下次见面请吃烧烤', '连夸对方三句', '帮对方揉肩五分钟', '今晚的碗我来洗', '周末一起看一部老电影', '给对方唱一首歌'];
function loadForfeits(){
  try { var a = JSON.parse(localStorage.getItem(FORFEIT_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch(e){ return []; }
}
function saveForfeits(arr){
  try { localStorage.setItem(FORFEIT_KEY, JSON.stringify(arr.slice(-60))); } catch(e){}
}
function addForfeit(title, gameName){
  var arr = loadForfeits();
  var item = { id: 'f' + Date.now() + Math.floor(Math.random() * 1000), title: title, game: gameName || '', t: Date.now() };
  arr.push(item); saveForfeits(arr);
  renderForfeitCount();
  return item;
}
function renderForfeitCount(){
  var arr = loadForfeits();
  var b = $('#forfeitCount'); if(b) b.textContent = String(arr.length);
  var hb = $('#forfeitHintCount'); if(hb) hb.textContent = arr.length ? ('票根夹里已经攒了 ' + arr.length + ' 张') : '还没有票根，赢了游戏或随手开一张';
}
function fmtForfeitTime(t){
  var d = new Date(t);
  return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}
function forfeitTicketEl(item, withDel){
  var stamp = el('div', { class:'fx-stamp', 'aria-hidden':'true' }, ['小院', el('br'), '印章']);
  var title = el('b', { class:'fx-ticket-title', text: item.title });
  var meta = el('div', { class:'fx-ticket-meta', text: (item.game ? (item.game + ' · ') : '随手开一张 · ') + fmtForfeitTime(item.t) });
  var kids = [stamp, title, meta];
  if(withDel){
    var del = el('button', { type:'button', class:'fx-del', 'aria-label':'撕掉这张票根', text:'✕' });
    del.addEventListener('click', function(){
      var arr = loadForfeits().filter(function(x){ return x.id !== item.id; });
      saveForfeits(arr); renderForfeitCount(); renderForfeitList(); toast('票根撕掉啦');
    });
    kids.push(del);
  }
  return el('div', { class:'fx-ticket' }, kids);
}
var forfeitPick = '';
function openForfeitSheet(opts){
  opts = opts || {};
  if(opts.fromGame) forfeitPick = '';
  openSheet(function(root){ renderForfeitSheet(root, opts); }, { kind: 'forfeit' });
}
function renderForfeitSheet(root, opts){
  clear(root);
  root.appendChild(sheetHeader('赢家惩罚票根'));
  root.appendChild(el('p', { class:'soft', text: (opts && opts.note) ? opts.note : '小院里的小小仪式：抽一张票根，盖章生效，收进票根夹。' }));
  var preview = el('div', { class:'fx-preview' }, forfeitTicketEl({ title: forfeitPick || '抽一张或写一张惩罚', game: (opts && opts.game) || '', t: Date.now() }, false));
  root.appendChild(preview);
  var grid = el('div', { class:'fx-presets' });
  FORFEIT_PRESETS.forEach(function(name){
    var b = el('button', { type:'button', class:'fx-preset' + (forfeitPick === name ? ' on' : ''), text: name });
    b.addEventListener('click', function(){ forfeitPick = name; renderForfeitSheet(root, opts); });
    grid.appendChild(b);
  });
  root.appendChild(grid);
  var input = el('input', { type:'text', id:'forfeitInput', maxlength:'30', placeholder:'也可以自己写一张，比如：欠一顿火锅', style:'margin-top:10px' });
  input.value = FORFEIT_PRESETS.indexOf(forfeitPick) >= 0 ? '' : forfeitPick;
  input.addEventListener('input', function(){
    forfeitPick = input.value.trim();
    var pv = preview.querySelector('.fx-ticket-title');
    if(pv) pv.textContent = forfeitPick || '抽一张或写一张惩罚';
  });
  root.appendChild(input);
  var btn = el('button', { type:'button', class:'btn wide', style:'margin-top:10px', text:'盖上小院印章 · 收进票根夹' });
  btn.addEventListener('click', function(){
    var title = (input.value.trim() || (FORFEIT_PRESETS.indexOf(forfeitPick) >= 0 ? forfeitPick : '')).trim();
    if(!title){ toast('先选一张或写一张惩罚吧'); try { input.focus(); } catch(e){} return; }
    addForfeit(title, (opts && opts.game) || '');
    toast('啪嗒！票根已盖章存好', 'good');
    celebrate();
    forfeitPick = '';
    input.value = '';
    var pv2 = preview.querySelector('.fx-ticket-title'); if(pv2) pv2.textContent = title;
    renderForfeitList();
  });
  root.appendChild(btn);
  root.appendChild(el('div', { class:'divider' }));
  root.appendChild(el('h3', { style:'font-size:16px;margin-bottom:8px;font-family:var(--font-display)', text:'票根夹' }));
  var holder = el('div', { class:'fx-list', id:'forfeitList' });
  root.appendChild(holder);
  renderForfeitList();
}
function renderForfeitList(){
  var box = $('#forfeitList'); if(!box) return;
  clear(box);
  var arr = loadForfeits().slice().reverse();
  if(!arr.length){ box.appendChild(el('div', { class:'empty-note', text:'还没有票根，赢了游戏或随手开一张吧' })); return; }
  arr.forEach(function(it){ box.appendChild(forfeitTicketEl(it, true)); });
}
function promptForfeit(gameName){
  if(S.forfeitPrompting) return;
  S.forfeitPrompting = true;
  setTimeout(function(){ S.forfeitPrompting = false; }, 1800);
  toast('赢啦！来开一张「赢家惩罚票根」吧', 'good');
  setTimeout(function(){ openForfeitSheet({ fromGame: true, game: gameName, note: '刚才的' + gameName + '结束啦！赢了的人抽一张小惩罚，顺手存进票根夹。' }); }, 620);
}
function setupForfeit(){
  var n = $('#btnForfeitNew'); if(n) n.addEventListener('click', function(){ openForfeitSheet({}); });
  var l = $('#btnForfeitList'); if(l) l.addEventListener('click', function(){ openForfeitSheet({}); });
  renderForfeitCount();
}

/* ============================================================
   Arcade: rank, game grid, game stage
   ============================================================ */
var gm = { mode:'online', inited:false, canvas:null, ctx:null, statusEl:null, modeEl:null, board:[], turn:'a', status:'playing', winner:'', last:null, winLine:[], seq:0, aiThinking:false };
var mn = { inited:false, canvas:null, ctx:null, raf:0, phase:'idle', items:[], hook:null, score:0, timeLeft:60, endAt:0, lastT:0, popups:[], sparks:[], dropRequested:false, gainFlash:0, onKey:null, startBtn:null, timeEl:null, scoreEl:null, bestEl:null, best:0 };
var pic = { inited:false, container:null, canvas:null, ctx:null, undoStack:[], drawing:false, color:'#4a382c', size:10, eraser:false };
var mem = { inited:false, deck:[], flipped:[], matched:0, moves:0, combo:0, maxCombo:0, startAt:0, finished:false, busy:false, hudEl:null, gridEl:null, lbEl:null, startBtn:null };
var memoryTimer = null;
var MEM_ICONS = ['paw', 'heart', 'star', 'note', 'film', 'moon'];

function rankForWins(w){
  var tier = TIERS[0], next = null;
  for(var i = 0; i < TIERS.length; i++){
    if(w >= TIERS[i].min) tier = TIERS[i];
    else { next = TIERS[i]; break; }
  }
  return { tier: tier, next: next };
}
function rankSvg(tier){
  return '<svg viewBox="0 0 80 80" width="74" height="74" aria-hidden="true">' +
    '<defs><linearGradient id="rankGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + tier.c1 + '"/><stop offset="1" stop-color="' + tier.c2 + '"/></linearGradient></defs>' +
    '<path d="M40 6 L68 16 V40 C68 57 55 67 40 74 C25 67 12 57 12 40 V16 Z" fill="url(#rankGrad)" stroke="rgba(70,45,25,.55)" stroke-width="2.5" stroke-linejoin="round"/>' +
    '<path d="M40 14 L61 21 V40 C61 52 52 60 40 66 C28 60 19 52 19 40 V21 Z" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2"/>' +
    '<g fill="rgba(255,255,255,.92)"><circle cx="28" cy="35" r="4.2"/><circle cx="40" cy="29" r="4.2"/><circle cx="52" cy="35" r="4.2"/><path d="M40 39 c-7 0 -12 5 -12 10 c0 3.5 3 5.5 6 5.5 c2.5 0 4 -1 6 -1 s3.5 1 6 1 c3 0 6 -2 6 -5.5 c0 -5 -5 -10 -12 -10 z"/></g>' +
    '</svg>';
}
function renderRank(){
  var d = S.data;
  if(!d || !d.stats) return;
  var totalWins = (d.stats.a.wins || 0) + (d.stats.b.wins || 0);
  var streak = Math.max(d.stats.a.streak || 0, d.stats.b.streak || 0);
  var paws = (d.stats.a.paws || 0) + (d.stats.b.paws || 0);
  var r = rankForWins(totalWins);
  var nameEl = $('#rankName'); if(nameEl) nameEl.textContent = r.tier.name;
  var badge = $('#rankBadge'); if(badge) badge.innerHTML = rankSvg(r.tier);
  var winsEl = $('#rankWins'); if(winsEl) winsEl.textContent = String(totalWins);
  var streakEl = $('#rankStreak'); if(streakEl) streakEl.textContent = String(streak);
  var pawsEl = $('#rankPaws'); if(pawsEl) pawsEl.textContent = String(paws);
  var bar = $('#rankBar');
  var nextEl = $('#rankNext');
  if(r.next){
    var span = r.next.min - r.tier.min;
    var pct = Math.max(4, Math.min(100, Math.round((totalWins - r.tier.min) / span * 100)));
    if(bar) bar.style.transform = 'scaleX(' + (pct / 100) + ')';
    if(nextEl) nextEl.textContent = '再赢 ' + (r.next.min - totalWins) + ' 场升到「' + r.next.name + '」';
  } else {
    if(bar) bar.style.transform = 'scaleX(1)';
    if(nextEl) nextEl.textContent = '已经是最高段位，最强王者！';
  }
  var pp = $('#partnerPaws');
  if(pp){
    clear(pp);
    pp.appendChild(el('div', null, [ el('b', { text: nick('a') }), document.createTextNode(' · 小爪爪 ' + (d.stats.a.paws || 0) + ' · 胜场 ' + (d.stats.a.wins || 0)) ]));
    pp.appendChild(el('div', null, [ el('b', { text: nick('b') }), document.createTextNode(' · 小爪爪 ' + (d.stats.b.paws || 0) + ' · 胜场 ' + (d.stats.b.wins || 0)) ]));
    pp.appendChild(el('div', { class:'soft tiny', text: '当前最长连胜 ' + streak + ' 场（' + nick(aStreakSlot(d)) + '）' }));
  }
}
function aStreakSlot(d){
  return (d.stats.a.streak || 0) >= (d.stats.b.streak || 0) ? 'a' : 'b';
}
function artGomoku(){
  return '<svg viewBox="0 0 64 64" class="g-art" aria-hidden="true"><defs><linearGradient id="gArtGomoku" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe8c2"/><stop offset="1" stop-color="#f6c58a"/></linearGradient></defs><rect x="2" y="2" width="60" height="60" rx="17" fill="url(#gArtGomoku)"/><rect x="11" y="11" width="42" height="42" rx="9" fill="#fff9ec" opacity=".55"/><g stroke="#b58a5d" stroke-width="1.3" opacity=".7"><path d="M20 16V48M28 16V48M36 16V48M44 16V48"/><path d="M16 20H48M16 28H48M16 36H48M16 44H48"/></g><circle cx="20" cy="20" r="5" fill="#3b2f29"/><circle cx="18.4" cy="18.4" r="1.4" fill="#fff" opacity=".35"/><circle cx="28" cy="28" r="5" fill="#fffaf0" stroke="#3b2f29" stroke-width="1.6"/><circle cx="36" cy="28" r="5" fill="#3b2f29"/><circle cx="28" cy="36" r="5" fill="#3b2f29"/></svg>';
}
function artMiner(){
  return '<svg viewBox="0 0 64 64" class="g-art" aria-hidden="true"><defs><linearGradient id="gArtMiner" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffeaa9"/><stop offset="1" stop-color="#f6c266"/></linearGradient></defs><rect x="2" y="2" width="60" height="60" rx="17" fill="url(#gArtMiner)"/><path d="M32 11 V23" stroke="#8a6544" stroke-width="2" stroke-linecap="round"/><circle cx="32" cy="8.5" r="3.2" fill="#fff8ea" stroke="#8a6544" stroke-width="1.5"/><path d="M32 23 l-7.5 8.5 M32 23 l7.5 8.5 M32 23 v9.5" stroke="#8a6544" stroke-width="2.2" stroke-linecap="round" fill="none"/><circle cx="32" cy="23" r="3" fill="#f6b26b" stroke="#8a6544" stroke-width="1.4"/><path d="M13 46 C13 38.5 19 34.5 26 35.5 C32.5 36.5 35.5 41 34.5 47 C33.5 52 28 54.5 22 53.5 C16 52.5 13 50 13 46 Z" fill="#f2c14e" stroke="#8a5a1e" stroke-width="1.7"/><ellipse cx="20" cy="42" rx="4" ry="2.1" fill="#fff" opacity=".55" transform="rotate(-25 20 42)"/><path d="M47 34 L54.5 43 L47 52 L39.5 43 Z" fill="#9bd8f2" stroke="#2e6c8c" stroke-width="1.7" stroke-linejoin="round"/><path d="M42 43 H52 M47 34 V52" stroke="#fff" opacity=".5" stroke-width="1.1"/><path d="M14 21 l1.5 2.5 2.7 .6 -1.9 1.9 .4 2.7 -2.7 -1.4 -2.7 1.4 .4 -2.7 -1.9 -1.9 2.7 -.6 z" fill="#fffaf0" opacity=".9"/></svg>';
}
function artPictionary(){
  return '<svg viewBox="0 0 64 64" class="g-art" aria-hidden="true"><defs><linearGradient id="gArtPic" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e0f4ea"/><stop offset="1" stop-color="#a9dec4"/></linearGradient></defs><rect x="2" y="2" width="60" height="60" rx="17" fill="url(#gArtPic)"/><g transform="rotate(-4 28 30)"><rect x="10" y="12" width="34" height="34" rx="8" fill="#fffdf7" stroke="#6fa48a" stroke-width="1.7"/></g><path d="M16 37 C20 28 25 39 29 31 C33 24 37 34 42 27" fill="none" stroke="#e8744a" stroke-width="2.5" stroke-linecap="round"/><circle cx="19" cy="21" r="3.2" fill="#f6c453"/><g transform="rotate(38 47 43)"><rect x="43.5" y="30" width="7" height="20" rx="2" fill="#f6c453" stroke="#7a5a3a" stroke-width="1.5"/><rect x="43.5" y="30" width="7" height="4.5" rx="2" fill="#f29a9a"/><path d="M43.5 50 H50.5 L47 56 Z" fill="#f7e3c6" stroke="#7a5a3a" stroke-width="1.4" stroke-linejoin="round"/><path d="M45.8 53.2 H48.2 L47 55.4 Z" fill="#4a382c"/></g></svg>';
}
function artMemory(){
  return '<svg viewBox="0 0 64 64" class="g-art" aria-hidden="true"><defs><linearGradient id="gArtMem" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe4eb"/><stop offset="1" stop-color="#f7b6c6"/></linearGradient></defs><rect x="2" y="2" width="60" height="60" rx="17" fill="url(#gArtMem)"/><g transform="rotate(9 41 32)"><rect x="29" y="13" width="25" height="34" rx="7" fill="#fffaf3" stroke="#d8a5b3" stroke-width="1.6"/><g fill="#f6c453"><circle cx="37" cy="27" r="2.5"/><circle cx="45" cy="27" r="2.5"/><circle cx="41" cy="23.5" r="2.5"/><path d="M41 30 c-5 0 -8 4 -8 7 c0 2 2 3.4 4 3.4 c1.5 0 2.5 -.6 4 -.6 s2.5 .6 4 .6 c2 0 4 -1.4 4 -3.4 c0 -3 -3 -7 -8 -7 z"/></g></g><g transform="rotate(-9 24 33)"><rect x="11" y="15" width="25" height="34" rx="7" fill="#f27f9d" stroke="#fff" stroke-width="1.6"/><path d="M23.5 37 c-3.6 -5 -10 -1.5 -10 3 c0 4.3 10 8.4 10 8.4 s10 -4.1 10 -8.4 c0 -4.5 -6.4 -8 -10 -3 z" fill="#fff" opacity=".93"/></g></svg>';
}
var GAMES = [
  { id:'gomoku', name:'经典五子棋', tag:'联机 / 人机', desc:'15×15 暖木棋盘，五子连珠', art: artGomoku },
  { id:'miner', name:'黄金矿工 · 爪爪抢分赛', tag:'60 秒抢分', desc:'甩出猫爪钩子，挖金块和钻石', art: artMiner },
  { id:'pictionary', name:'你画我猜', tag:'双人互动', desc:'抽一个词画出来，让 TA 猜', art: artPictionary },
  { id:'memory', name:'闪电记忆翻牌', tag:'手速挑战', desc:'翻出成对小图案，越连越快', art: artMemory },
  { id:'blind', name:'盲选心动卡', tag:'只留共同心动', desc:'各自私密点想/跳过，只揭晓都想的', art: artBlind }
];
function setupArcade(){
  var grid = $('#gameGrid');
  if(!grid) return;
  clear(grid);
  GAMES.forEach(function(g){
    var card = el('button', { type:'button', class:'game-card g-' + g.id, 'aria-label': '打开 ' + g.name });
    card.innerHTML = g.art();
    card.appendChild(el('span', { class:'g-tag', text: g.tag }));
    card.appendChild(el('b', { text: g.name }));
    card.appendChild(el('span', { class:'g-desc', text: g.desc }));
    card.addEventListener('click', function(){ openGame(g.id); });
    grid.appendChild(card);
  });
  var back = $('#stageBack');
  if(back) back.addEventListener('click', closeGame);
}
/* 离开游戏屋 / 页面隐藏：暂停黄金矿工 rAF 与记忆翻牌计时器，回来自动续上 */
function pauseGameLoops(){
  if(mn.raf){ cancelAnimationFrame(mn.raf); mn.raf = 0; }
  if(mn.phase === 'playing' && !mn.paused){ mn.paused = true; mn.pausedAt = Date.now(); }
  if(memoryTimer){ clearInterval(memoryTimer); memoryTimer = null; }
  if(mem.startAt && !mem.finished && !mem.pausedAt){ mem.pausedAt = Date.now(); }
}
function resumeGameLoops(){
  if(document.hidden || S.view !== 'arcade') return;
  if(mn.phase === 'playing' && mn.paused && mn.ctx){
    if(mn.pausedAt){ mn.endAt += (Date.now() - mn.pausedAt); mn.pausedAt = 0; }
    mn.paused = false;
    mn.lastT = (window.performance && performance.now) ? performance.now() : Date.now();
    if(!mn.raf) mn.raf = requestAnimationFrame(minerLoop);
  }
  if(mem.pausedAt && mem.startAt && !mem.finished && mem.gridEl){
    mem.startAt += (Date.now() - mem.pausedAt);
    mem.pausedAt = 0;
    if(!memoryTimer) memoryTimer = setInterval(updateMemoryHud, 100);
  }
}
function cleanupGame(){
  try { if(typeof cleanupBlind === 'function') cleanupBlind(); } catch(e){}
  if(mn.raf){ cancelAnimationFrame(mn.raf); mn.raf = 0; }
  if(mn.phase === 'playing'){ mn.phase = 'idle'; }
  mn.paused = false; mn.pausedAt = 0;
  mem.pausedAt = 0;
  if(mn.onKey){ document.removeEventListener('keydown', mn.onKey); mn.onKey = null; }
  if(memoryTimer){ clearInterval(memoryTimer); memoryTimer = null; }
  mn.inited = false; gm.inited = false; pic.inited = false; mem.inited = false;
  pic.canvas = null; pic.ctx = null;
  gm.canvas = null; gm.ctx = null;
  mn.canvas = null; mn.ctx = null;
  mem.gridEl = null; mem.hudEl = null; mem.lbEl = null;
  pic.container = null;
  pic._wordAskedId = null;
}
function openGame(kind){
  cleanupGame();
  S.activeGame = kind;
  var grid = $('#gameGrid'); if(grid) grid.style.display = 'none';
  var rc = $('#rankCard'); if(rc) rc.style.display = 'none';
  var stage = $('#gameStage'); if(stage) stage.hidden = false;
  var title = $('#stageTitle');
  var body = $('#stageBody'); clear(body);
  var g = null;
  GAMES.forEach(function(x){ if(x.id === kind) g = x; });
  if(title) title.textContent = g ? g.name : '';
  if(kind === 'gomoku') buildGomoku(body);
  else if(kind === 'miner') buildMiner(body);
  else if(kind === 'pictionary') buildPictionary(body);
  else if(kind === 'memory') buildMemory(body);
  else if(kind === 'blind') blindBuild(body);
  if(stage){ try { stage.scrollIntoView({ behavior:'smooth', block:'start' }); } catch(e){} }
}
function closeGame(){
  cleanupGame();
  S.activeGame = null;
  var grid = $('#gameGrid'); if(grid) grid.style.display = '';
  var rc = $('#rankCard'); if(rc) rc.style.display = '';
  var stage = $('#gameStage'); if(stage) stage.hidden = true;
  var body = $('#stageBody'); if(body) clear(body);
  renderRank();
}

/* ---------------- Gomoku ---------------- */
function buildGomoku(body){
  gm.inited = true;
  gm.canvas = el('canvas', { id:'gmCanvas', width: 600, height: 600 });
  gm.statusEl = el('div', { class:'gm-status' });
  gm.modeEl = el('div', { class:'seg' });
  [['online', '联网对战'], ['ai', '人机试玩'], ['local', '本地双人']].forEach(function(pair){
    var b = el('button', { type:'button', text: pair[1], 'aria-pressed': (gm.mode === pair[0]) ? 'true' : 'false' });
    b.addEventListener('click', function(){
      gm.mode = pair[0];
      $$('button', gm.modeEl).forEach(function(x){ x.setAttribute('aria-pressed', x.textContent === pair[1] ? 'true' : 'false'); });
      resetGomokuBoard();
    });
    gm.modeEl.appendChild(b);
  });
  var resetBtn = el('button', { type:'button', class:'btn small ghost', text:'再来一局' });
  resetBtn.addEventListener('click', requestGomokuReset);
  var wrap = el('div', { class:'gm-wrap' }, [ gm.modeEl, gm.statusEl, gm.canvas, el('div', { class:'row', style:'justify-content:center' }, resetBtn) ]);
  body.appendChild(wrap);
  gm.ctx = gm.canvas.getContext('2d');
  gm.canvas.addEventListener('click', onGomokuClick);
  resetGomokuBoard();
}
function parseBoard(flat){
  var b = [];
  for(var i = 0; i < 225; i++){
    var c = (flat && flat.charAt) ? flat.charAt(i) : '0';
    b.push(c === '1' ? 1 : (c === '2' ? 2 : 0));
  }
  return b;
}
function resetGomokuBoard(){
  if(gm.mode === 'online'){
    var g = S.data.gomoku;
    gm.seq = g.seq;
    gm.board = parseBoard(g.board);
    gm.turn = g.turn;
    gm.status = g.status;
    gm.winner = g.winner || '';
    gm.last = g.last;
    gm.winLine = g.winLine || [];
    gm.aiThinking = false;
    drawGomoku();
    updateGomokuStatus();
    return;
  }
  var b = [];
  for(var i = 0; i < 225; i++) b.push(0);
  gm.board = b;
  gm.turn = 'a'; gm.status = 'playing'; gm.winner = ''; gm.last = null; gm.winLine = []; gm.aiThinking = false;
  gm._dew = false;
  drawGomoku();
  updateGomokuStatus();
}
function syncGomokuFromState(){
  if(S.activeGame !== 'gomoku' || gm.mode !== 'online' || !gm.ctx) return;
  var g = S.data.gomoku;
  if(g.seq === gm.seq) return;
  gm.seq = g.seq;
  gm.board = parseBoard(g.board);
  gm.turn = g.turn; gm.status = g.status; gm.winner = g.winner || ''; gm.last = g.last; gm.winLine = g.winLine || []; gm.aiThinking = false;
  drawGomoku();
  updateGomokuStatus();
  if(g.status === 'won' && g.winner === S.me){
    celebrate();
    showSeal('★', '五子连珠 · 胜利！');
    promptForfeit('五子棋');
  }
}
function gmMetrics(){ var size = 600, pad = 34; return { size: size, pad: pad, gap: (size - pad * 2) / 14 }; }
function roundRectPath(ctx, x, y, w, h, r){
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function drawGomoku(){
  if(!gm.ctx) return;
  var m = gmMetrics(), ctx = gm.ctx, pad = m.pad, gap = m.gap;
  ctx.clearRect(0, 0, 600, 600);
  var grad = ctx.createLinearGradient(0, 0, 600, 600);
  grad.addColorStop(0, '#f2d7a8'); grad.addColorStop(1, '#e2bd85');
  ctx.fillStyle = grad;
  roundRectPath(ctx, 0, 0, 600, 600, 26); ctx.fill();
  ctx.strokeStyle = 'rgba(150,110,60,.12)'; ctx.lineWidth = 2;
  for(var gi = 0; gi < 9; gi++){
    ctx.beginPath();
    ctx.moveTo(0, 40 + gi * 66);
    ctx.bezierCurveTo(180, 26 + gi * 66, 420, 60 + gi * 66, 600, 40 + gi * 66);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(96,66,40,.75)'; ctx.lineWidth = 1.6;
  for(var i = 0; i < 15; i++){
    var p = pad + i * gap;
    ctx.beginPath(); ctx.moveTo(pad, p); ctx.lineTo(600 - pad, p); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(p, pad); ctx.lineTo(p, 600 - pad); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(96,66,40,.9)'; ctx.lineWidth = 2.6;
  ctx.strokeRect(pad, pad, 600 - pad * 2, 600 - pad * 2);
  [[3,3],[11,3],[3,11],[11,11],[7,7]].forEach(function(pt){
    ctx.beginPath(); ctx.arc(pad + pt[0] * gap, pad + pt[1] * gap, 4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(96,66,40,.85)'; ctx.fill();
  });
  var r = gap * 0.43;
  for(var y = 0; y < 15; y++){
    for(var x = 0; x < 15; x++){
      var v = gm.board[y * 15 + x];
      if(!v) continue;
      var cx = pad + x * gap, cy = pad + y * gap;
      ctx.save();
      ctx.shadowColor = 'rgba(50,30,10,.4)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
      var g2 = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.15, cx, cy, r);
      if(v === 1){ g2.addColorStop(0, '#6e5c50'); g2.addColorStop(1, '#261e19'); }
      else { g2.addColorStop(0, '#ffffff'); g2.addColorStop(1, '#d6ccbb'); }
      ctx.fillStyle = g2;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      if(v === 2){
        ctx.strokeStyle = 'rgba(90,70,50,.35)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      }
    }
  }
  if(gm.last && gm.last[0] >= 0 && gm.last[1] >= 0 && gm.board[gm.last[1] * 15 + gm.last[0]]){
    var lx = pad + gm.last[0] * gap, ly = pad + gm.last[1] * gap;
    ctx.beginPath(); ctx.arc(lx, ly, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#e8633f'; ctx.fill();
  }
  if(gm.winLine && gm.winLine.length >= 5){
    var a = gm.winLine[0], b = gm.winLine[gm.winLine.length - 1];
    var x1 = pad + a[0] * gap, y1 = pad + a[1] * gap, x2 = pad + b[0] * gap, y2 = pad + b[1] * gap;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,214,102,.95)'; ctx.lineCap = 'round'; ctx.lineWidth = 9;
    ctx.shadowColor = 'rgba(255,200,80,.95)'; ctx.shadowBlur = 18;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.restore();
  }
}
function gomokuCellFromEvent(e){
  var rect = gm.canvas.getBoundingClientRect();
  var scale = 600 / rect.width;
  var px = (e.clientX - rect.left) * scale, py = (e.clientY - rect.top) * scale;
  var m = gmMetrics();
  var x = Math.round((px - m.pad) / m.gap), y = Math.round((py - m.pad) / m.gap);
  if(x < 0 || x > 14 || y < 0 || y > 14) return null;
  if(Math.abs(m.pad + x * m.gap - px) > m.gap * 0.56 || Math.abs(m.pad + y * m.gap - py) > m.gap * 0.56) return null;
  return { x: x, y: y };
}
function onGomokuClick(e){
  if(gm.mode === 'online'){
    if(S.data.gomoku.status !== 'playing'){ toast('这一局已经结束啦，点「再来一局」'); return; }
    if(S.data.gomoku.turn !== S.me){ toast('还没轮到你哦，等 ' + nick(otherSlot(S.me)) + ' 落子'); return; }
    if(gm.status !== 'playing') return;
    var cell = gomokuCellFromEvent(e);
    if(!cell) return;
    var idx = cell.y * 15 + cell.x;
    if(gm.board[idx]){ toast('这里已经有棋子啦'); return; }
    gm.board[idx] = (S.me === 'a') ? 1 : 2;
    gm.last = [cell.x, cell.y];
    drawGomoku();
    apiPost('api/gomoku/move', { x: cell.x, y: cell.y }).then(function(){
      return refresh().then(function(){
        if(S.activeGame === 'gomoku' && gm.mode === 'online') syncGomokuFromState();
      });
    }).catch(function(err){
      toast(err.message || '落子失败', 'warn');
      gm.board[idx] = 0;
      drawGomoku();
      return refresh().then(function(){ if(S.activeGame === 'gomoku' && gm.mode === 'online') syncGomokuFromState(); });
    });
    return;
  }
  if(gm.status !== 'playing' || gm.aiThinking) return;
  var cell2 = gomokuCellFromEvent(e);
  if(!cell2) return;
  if(gm.board[cell2.y * 15 + cell2.x]) return;
  placeLocalStone(cell2.x, cell2.y);
  if(gm.mode === 'ai' && gm.status === 'playing' && gm.turn === 'b'){
    gm.aiThinking = true;
    updateGomokuStatus();
    setTimeout(function(){
      if(!gm.ctx || gm.mode !== 'ai') return;
      var mv = aiPickMove(gm.board);
      gm.aiThinking = false;
      if(mv && gm.status === 'playing') placeLocalStone(mv.x, mv.y);
      else updateGomokuStatus();
    }, 280);
  }
}
function findWinLine(board, x, y, v){
  var dirs = [[1,0],[0,1],[1,1],[1,-1]];
  for(var d = 0; d < 4; d++){
    var dx = dirs[d][0], dy = dirs[d][1];
    var line = [[x, y]];
    for(var s = 1; s >= -1; s -= 2){
      var nx = x + dx * s, ny = y + dy * s;
      while(nx >= 0 && nx < 15 && ny >= 0 && ny < 15 && board[ny * 15 + nx] === v){
        if(s === 1) line.push([nx, ny]); else line.unshift([nx, ny]);
        nx += dx * s; ny += dy * s;
      }
    }
    if(line.length >= 5) return line;
  }
  return null;
}
function placeLocalStone(x, y){
  var v = gm.turn === 'a' ? 1 : 2;
  gm.board[y * 15 + x] = v;
  gm.last = [x, y];
  var line = findWinLine(gm.board, x, y, v);
  if(line){
    gm.status = 'won'; gm.winner = gm.turn; gm.winLine = line;
  } else if(gm.board.indexOf(0) < 0){
    gm.status = 'draw'; gm.winner = '';
  } else {
    gm.turn = otherSlot(gm.turn);
  }
  if((gm.status === 'won' || gm.status === 'draw') && !gm._dew){ gm._dew = true; try { dewReward('下完一局五子棋'); } catch(e){} }
  drawGomoku();
  updateGomokuStatus();
  if(gm.status === 'won' && gm.mode === 'ai' && gm.winner === 'a'){
    showSeal('★', '赢过人机啦！');
    celebrate();
    promptForfeit('五子棋');
    apiPost('api/gomoku/solo', { won: true }).then(function(){ return refresh(); }).catch(function(){});
  } else if(gm.status === 'draw' && gm.mode === 'ai'){
    apiPost('api/gomoku/solo', { won: false }).catch(function(){});
  }
}
function updateGomokuStatus(){
  var s = gm.statusEl;
  if(!s) return;
  var modeName = gm.mode === 'online' ? '联网对战' : (gm.mode === 'ai' ? '人机试玩' : '本地双人');
  if(gm.status === 'won'){
    if(gm.mode === 'online') s.textContent = gm.winner === S.me ? '五子连珠！你赢啦 ★ +5 小爪爪' : (nick(gm.winner) + ' 五子连珠，赢下这一局');
    else if(gm.mode === 'ai') s.textContent = gm.winner === 'a' ? '你赢过人机啦！★ +5 小爪爪' : '人机赢下这一局，再来一次！';
    else s.textContent = nick(gm.winner) + ' 五子连珠，赢下这一局！';
  } else if(gm.status === 'draw'){
    s.textContent = '棋盘满啦，这一局平手';
  } else if(gm.aiThinking){
    s.textContent = '人机思考中…';
  } else if(gm.mode === 'online'){
    s.textContent = (gm.turn === S.me ? '轮到你了' : '等 ' + nick(otherSlot(S.me)) + ' 落子…') + ' · ' + modeName;
  } else if(gm.mode === 'ai'){
    s.textContent = '你的回合（执黑先手）· ' + modeName;
  } else {
    s.textContent = '轮到 ' + nick(gm.turn) + ' 落子 · ' + modeName;
  }
}
function requestGomokuReset(){
  if(gm.mode === 'online'){
    apiPost('api/gomoku/reset', {}).then(function(){
      toast('棋盘清空，新的一局开始');
      return refresh().then(function(){ if(S.activeGame === 'gomoku' && gm.mode === 'online') syncGomokuFromState(); });
    }).catch(function(err){ toast(err.message || '没重置成功', 'warn'); });
  } else {
    resetGomokuBoard();
  }
}
function scoreAt(board, x, y, v){
  var dirs = [[1,0],[0,1],[1,1],[1,-1]];
  var total = 0;
  for(var d = 0; d < 4; d++){
    var dx = dirs[d][0], dy = dirs[d][1];
    var cnt = 1, openEnds = 0;
    for(var s = 1; s >= -1; s -= 2){
      var nx = x + dx * s, ny = y + dy * s;
      while(nx >= 0 && nx < 15 && ny >= 0 && ny < 15 && board[ny * 15 + nx] === v){
        cnt++; nx += dx * s; ny += dy * s;
      }
      if(nx >= 0 && nx < 15 && ny >= 0 && ny < 15 && board[ny * 15 + nx] === 0) openEnds++;
    }
    if(cnt >= 5) total += 1000000;
    else if(cnt === 4) total += (openEnds >= 2 ? 120000 : (openEnds === 1 ? 12000 : 0));
    else if(cnt === 3) total += (openEnds >= 2 ? 9000 : (openEnds === 1 ? 900 : 0));
    else if(cnt === 2) total += (openEnds >= 2 ? 600 : (openEnds === 1 ? 80 : 0));
    else total += (openEnds >= 2 ? 30 : (openEnds === 1 ? 6 : 0));
  }
  return total;
}
function aiPickMove(board){
  var best = null, bestScore = -1;
  for(var y = 0; y < 15; y++){
    for(var x = 0; x < 15; x++){
      if(board[y * 15 + x]) continue;
      var near = false;
      for(var dy = -2; dy <= 2 && !near; dy++){
        for(var dx = -2; dx <= 2; dx++){
          var nx = x + dx, ny = y + dy;
          if(nx >= 0 && nx < 15 && ny >= 0 && ny < 15 && board[ny * 15 + nx]){ near = true; break; }
        }
      }
      if(!near) continue;
      var atk = scoreAt(board, x, y, 2);
      var def = scoreAt(board, x, y, 1);
      var sc = atk * 1.1 + def + Math.random() * 5;
      if(sc > bestScore){ bestScore = sc; best = { x: x, y: y }; }
    }
  }
  if(!best) best = { x: 7, y: 7 };
  return best;
}

/* ---------------- Miner ---------------- */
function minerBestFor(slot){
  var rows = (S.data.scores && S.data.scores.miner) || [];
  var best = 0;
  rows.forEach(function(r){ if(r.slot === slot && r.score > best) best = r.score; });
  return best;
}
function buildMiner(body){
  mn.inited = true;
  mn.canvas = el('canvas', { id:'minerCanvas', width: 480, height: 640 });
  mn.timeEl = el('b', { id:'minerTime', text:'60' });
  mn.scoreEl = el('b', { id:'minerScore', text:'0' });
  mn.bestEl = el('b', { id:'minerBest', text: String(minerBestFor(S.me) || 0) });
  var hud = el('div', { class:'miner-hud' }, [
    el('span', null, ['时间 ', mn.timeEl, 's']),
    el('span', null, ['得分 ', mn.scoreEl]),
    el('span', null, ['最高 ', mn.bestEl])
  ]);
  var wrap = el('div', { class:'miner-wrap' }, [ mn.canvas, hud ]);
  mn.startBtn = el('button', { type:'button', class:'btn', text:'开始挖矿' });
  mn.startBtn.addEventListener('click', startMinerRound);
  var lbBox = el('div', { class:'lb', id:'minerLb' });
  var side = el('div', null, [
    el('div', { class:'lb-title' }, [icon('crown'), '抢分榜 · 小院共享']),
    lbBox,
    el('div', { class:'row', style:'margin-top:10px' }, mn.startBtn),
    el('p', { class:'soft tiny', style:'margin-top:8px', text:'点一下画布或按空格键，猫爪钩子就会甩出去。大金块、钻石最值钱，石头很沉，神秘袋里可能藏着惊喜。60 秒，冲！' })
  ]);
  body.appendChild(el('div', { class:'miner-layout' }, [ wrap, side ]));
  mn.ctx = mn.canvas.getContext('2d');
  mn.canvas.addEventListener('click', function(){ if(mn.phase === 'playing') mn.dropRequested = true; });
  mn.onKey = function(e){
    if(e.code === 'Space' || e.key === ' '){
      if(S.view === 'arcade' && S.activeGame === 'miner'){
        e.preventDefault();
        if(mn.phase === 'playing') mn.dropRequested = true;
      }
    }
  };
  document.addEventListener('keydown', mn.onKey);
  mn.phase = 'idle'; mn.items = []; mn.popups = []; mn.sparks = []; mn.gainFlash = 0;
  mn.hook = { angle: 0, t: 0, len: 62, state: 'swing', carried: null };
  mn.score = 0; mn.timeLeft = 60;
  drawMiner();
  renderMinerBoard();
}
function renderMinerBoard(){
  var box = $('#minerLb');
  if(!box) return;
  clear(box);
  var rows = (S.data.scores && S.data.scores.miner) || [];
  if(!rows.length){ box.appendChild(el('div', { class:'empty-note', text:'还没有人上榜，来抢第一个高分吧' })); return; }
  rows.slice(0, 6).forEach(function(r, i){
    var kids = [];
    if(i === 0) kids.push(el('span', { class:'crown' }, icon('crown')));
    kids.push(el('span', { class:'who', text: (i + 1) + '. ' + nick(r.slot) + (r.slot === S.me ? '（我）' : '') }));
    if(i === 0) kids.push(el('span', { class:'pill accent tiny', text:'MVP' }));
    kids.push(el('span', { class:'val', text: String(r.score) }));
    box.appendChild(el('div', { class:'lb-row' + (i === 0 ? ' top' : '') }, kids));
  });
}
function startMinerRound(){
  mn.phase = 'playing'; mn.score = 0; mn.timeLeft = 60; mn.dropRequested = false; mn.gainFlash = 0;
  mn.endAt = Date.now() + 60000;
  mn.popups = []; mn.sparks = [];
  mn.hook = { angle: 0, t: 0, len: 62, state: 'swing', carried: null };
  mn.items = genMinerItems();
  if(mn.startBtn) mn.startBtn.textContent = '重新开始';
  if(mn.timeEl) mn.timeEl.textContent = '60';
  if(mn.scoreEl) mn.scoreEl.textContent = '0';
  if(mn.raf) cancelAnimationFrame(mn.raf);
  mn.lastT = (window.performance && performance.now) ? performance.now() : Date.now();
  mn.raf = requestAnimationFrame(minerLoop);
}
function genMinerItems(){
  var items = [];
  var W = 480, H = 640;
  var types = [];
  var i;
  for(i = 0; i < 3; i++) types.push('goldBig');
  for(i = 0; i < 4; i++) types.push('goldSmall');
  for(i = 0; i < 2; i++) types.push('diamond');
  for(i = 0; i < 3; i++) types.push('rock');
  for(i = 0; i < 2; i++) types.push('bag');
  types.push('tnt');
  for(i = types.length - 1; i > 0; i--){ var j = Math.floor(Math.random() * (i + 1)); var tmp = types[i]; types[i] = types[j]; types[j] = tmp; }
  var sizes = { goldBig: 28, goldSmall: 16, diamond: 14, rock: 24, bag: 17, tnt: 15 };
  types.forEach(function(tp){
    var r = sizes[tp];
    var x = 240, y = 400, ok = false, guard = 0;
    while(!ok && guard < 90){
      guard++;
      x = 36 + Math.random() * (W - 72);
      y = 250 + Math.random() * (H - 300);
      ok = true;
      for(var k = 0; k < items.length; k++){
        var o = items[k];
        var d = Math.sqrt((o.x - x) * (o.x - x) + (o.y - y) * (o.y - y));
        if(d < o.r + r + 14){ ok = false; break; }
      }
      if(y < 320 && Math.abs(x - 240) < 80) ok = false;
    }
    items.push({ type: tp, x: x, y: y, r: r, value: minerValue(tp), weight: minerWeight(tp), rot: (Math.random() - 0.5) * 0.9 });
  });
  return items;
}
function minerValue(tp){
  if(tp === 'goldBig') return 500;
  if(tp === 'goldSmall') return 200;
  if(tp === 'diamond') return 600;
  if(tp === 'rock') return 30;
  if(tp === 'tnt') return 150;
  if(tp === 'bag'){ var opts = [120, 300, 800]; return opts[Math.floor(Math.random() * opts.length)]; }
  return 0;
}
function minerWeight(tp){
  if(tp === 'goldBig') return 0.55;
  if(tp === 'goldSmall') return 0.95;
  if(tp === 'diamond') return 1.2;
  if(tp === 'rock') return 0.3;
  if(tp === 'tnt') return 1.0;
  return 0.8;
}
function hookTip(){
  var hk = mn.hook, rad = hk.angle * Math.PI / 180;
  return { x: 240 + Math.sin(rad) * hk.len, y: 78 + Math.cos(rad) * hk.len };
}
function minerLoop(now){
  if(mn.phase !== 'playing' || !mn.ctx) return;
  if(document.hidden || S.view !== 'arcade'){ pauseGameLoops(); return; }
  var dt = Math.min(0.05, Math.max(0, (now - mn.lastT) / 1000));
  mn.lastT = now;
  var remain = (mn.endAt - Date.now()) / 1000;
  if(mn.timeLeft - remain > 1) remain = mn.timeLeft - 1;
  if(remain <= 0){
    mn.timeLeft = 0;
    if(mn.timeEl) mn.timeEl.textContent = '0';
    updateMiner(dt);
    drawMiner();
    endMinerRound();
    return;
  }
  mn.timeLeft = remain;
  if(mn.timeEl) mn.timeEl.textContent = String(Math.ceil(remain));
  updateMiner(dt);
  drawMiner();
  mn.raf = requestAnimationFrame(minerLoop);
}
function updateMiner(dt){
  var hk = mn.hook;
  if(hk.state === 'swing'){
    hk.t = (hk.t || 0) + dt;
    hk.angle = Math.sin(hk.t * 2.2) * 72;
    hk.len = 62;
    if(mn.dropRequested){ mn.dropRequested = false; hk.state = 'extend'; }
  } else if(hk.state === 'extend'){
    hk.len += 560 * dt;
    var tip = hookTip();
    for(var i = 0; i < mn.items.length; i++){
      var it = mn.items[i];
      var d = Math.sqrt((it.x - tip.x) * (it.x - tip.x) + (it.y - tip.y) * (it.y - tip.y));
      if(d < it.r + 9){
        hk.carried = it;
        hk.state = 'retract';
        hk.retractSpeed = 300 * it.weight;
        break;
      }
    }
    if(hk.state === 'extend' && hk.len > 590){ hk.state = 'retract'; hk.retractSpeed = 640; hk.carried = null; }
  } else if(hk.state === 'retract'){
    hk.len -= (hk.retractSpeed || 420) * dt;
    if(hk.carried){
      var tip2 = hookTip();
      hk.carried.x = tip2.x;
      hk.carried.y = tip2.y + hk.carried.r * 0.35;
    }
    if(hk.len <= 66){
      hk.len = 62;
      hk.state = 'swing';
      if(hk.carried) collectItem(hk.carried);
      hk.carried = null;
    }
  }
  if(mn.gainFlash > 0) mn.gainFlash = Math.max(0, mn.gainFlash - dt);
  mn.popups = mn.popups.filter(function(p){ p.t -= dt; p.y -= 40 * dt; return p.t > 0; });
  mn.sparks = mn.sparks.filter(function(sp){ sp.t -= dt; sp.x += sp.vx * dt; sp.y += sp.vy * dt; sp.vy += 220 * dt; return sp.t > 0; });
}
function collectItem(it){
  var gain = it.value;
  if(it.type === 'tnt'){
    mn.items.forEach(function(o){
      if(o === it || o.gone) return;
      var d = Math.sqrt((o.x - it.x) * (o.x - it.x) + (o.y - it.y) * (o.y - it.y));
      if(d < 105){ o.gone = true; gain += Math.max(40, Math.round(o.value * 0.2)); }
    });
    addSparks(it.x, it.y, 18, '#ffb057');
    addPopup(it.x, it.y, '轰！+' + gain, '#ffd27a');
  } else {
    addPopup(it.x, it.y, '+' + gain, it.type === 'diamond' ? '#bde9ff' : '#fff0b8');
    addSparks(it.x, it.y, 8, it.type === 'diamond' ? '#cfeeff' : '#ffe08a');
  }
  it.gone = true;
  mn.items = mn.items.filter(function(o){ return !o.gone && o !== it; });
  mn.score += gain;
  if(mn.scoreEl) mn.scoreEl.textContent = String(mn.score);
  mn.gainFlash = 0.35;
}
function addPopup(x, y, text, color){ mn.popups.push({ x: x, y: y, text: text, color: color, t: 1.0 }); }
function addSparks(x, y, n, color){
  for(var i = 0; i < n; i++){
    var a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 160;
    mn.sparks.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, t: 0.5 + Math.random() * 0.3, color: color });
  }
}
function endMinerRound(){
  mn.phase = 'over';
  if(mn.raf){ cancelAnimationFrame(mn.raf); mn.raf = 0; }
  mn.gainFlash = 0;
  drawMiner();
  var score = mn.score;
  if(mn.startBtn) mn.startBtn.textContent = '再挖一局';
  if(score > 0){
    apiPost('api/score', { game:'miner', score: score }).then(function(res){
      if(res.isBest){ showSeal('★', '新的个人最高分 ' + score + '！'); celebrate(); }
      else toast('这一局挖到 ' + score + ' 分，小爪爪 +2', 'good');
      return refresh();
    }).catch(function(err){ toast(err.message || '成绩没传上去', 'warn'); });
  }
  try { dewReward('玩完一局黄金矿工'); } catch(e){}
  promptForfeit('黄金矿工');
}
function drawMinerItem(ctx, it){
  ctx.save();
  ctx.translate(it.x, it.y);
  ctx.rotate(it.rot);
  var r = it.r;
  if(it.type === 'goldBig' || it.type === 'goldSmall'){
    var grd = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.15, 0, 0, r);
    grd.addColorStop(0, '#fff0a8'); grd.addColorStop(0.55, '#f2c14e'); grd.addColorStop(1, '#b9801f');
    ctx.fillStyle = grd; ctx.strokeStyle = '#6b4a18'; ctx.lineWidth = 2.2;
    ctx.beginPath();
    var pts = 7;
    for(var i = 0; i < pts; i++){
      var a = i / pts * Math.PI * 2;
      var rr = r * (0.82 + 0.2 * Math.sin(i * 2.3 + 1));
      var px = Math.cos(a) * rr, py = Math.sin(a) * rr * 0.86;
      if(i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.6)';
    ctx.beginPath(); ctx.ellipse(-r * 0.28, -r * 0.3, r * 0.28, r * 0.14, -0.5, 0, Math.PI * 2); ctx.fill();
  } else if(it.type === 'diamond'){
    var dg = ctx.createLinearGradient(-r, -r, r, r);
    dg.addColorStop(0, '#e8fbff'); dg.addColorStop(0.5, '#8fd4f2'); dg.addColorStop(1, '#4a9fd0');
    ctx.fillStyle = dg; ctx.strokeStyle = '#2e6c8c'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(0, -r * 1.05); ctx.lineTo(r * 0.92, -r * 0.15); ctx.lineTo(0, r * 1.05); ctx.lineTo(-r * 0.92, -r * 0.15); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-r * 0.92, -r * 0.15); ctx.lineTo(r * 0.92, -r * 0.15); ctx.moveTo(-r * 0.42, -r * 0.15); ctx.lineTo(0, -r * 1.05); ctx.lineTo(r * 0.42, -r * 0.15); ctx.stroke();
  } else if(it.type === 'rock'){
    var rg2 = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
    rg2.addColorStop(0, '#b9b3ab'); rg2.addColorStop(1, '#6f6a63');
    ctx.fillStyle = rg2; ctx.strokeStyle = '#44403b'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.86, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(60,55,50,.5)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-r * 0.4, -r * 0.1); ctx.lineTo(0, r * 0.25); ctx.lineTo(r * 0.45, -r * 0.2); ctx.stroke();
  } else if(it.type === 'bag'){
    ctx.fillStyle = '#c99a63'; ctx.strokeStyle = '#5b4132'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(-r * 0.5, -r); ctx.lineTo(r * 0.5, -r); ctx.lineTo(r * 0.95, r * 0.9); ctx.quadraticCurveTo(r, r, 0, r); ctx.quadraticCurveTo(-r, r, -r * 0.95, r * 0.9); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#8b5e34'; ctx.fillRect(-r * 0.5, -r * 1.05, r, r * 0.35);
    ctx.fillStyle = '#fff6e2'; ctx.font = '700 ' + Math.round(r * 1.25) + 'px "Jua", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, r * 0.25);
  } else if(it.type === 'tnt'){
    ctx.fillStyle = '#d9534a'; ctx.strokeStyle = '#5b2a26'; ctx.lineWidth = 2.2;
    roundRectPath(ctx, -r, -r * 0.85, r * 2, r * 1.7, 4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff3e0'; ctx.fillRect(-r, -r * 0.25, r * 2, r * 0.5);
    ctx.fillStyle = '#8a2f2a'; ctx.font = '700 ' + Math.round(r * 0.72) + 'px "JetBrains Mono", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('TNT', 0, 1);
    ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, -r * 0.85); ctx.quadraticCurveTo(r * 0.3, -r * 1.3, r * 0.6, -r * 1.05); ctx.stroke();
    ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.arc(r * 0.62, -r * 1.02, 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
function drawMiner(){
  var ctx = mn.ctx;
  if(!ctx) return;
  var W = 480, H = 640;
  ctx.clearRect(0, 0, W, H);
  var g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#6d5442'); g.addColorStop(0.35, '#5a4434'); g.addColorStop(1, '#33251d');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,230,190,.07)'; ctx.lineWidth = 10;
  for(var i = 0; i < 7; i++){
    var yy = 150 + i * 72;
    ctx.beginPath(); ctx.moveTo(-10, yy); ctx.bezierCurveTo(150, yy - 22, 330, yy + 22, W + 10, yy - 6); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,230,190,.08)';
  [[40,210,8],[120,330,6],[390,260,7],[440,420,9],[70,470,7],[300,560,8],[420,590,6],[180,590,5]].forEach(function(p){ ctx.beginPath(); ctx.arc(p[0], p[1], p[2], 0, Math.PI * 2); ctx.fill(); });
  var gg = ctx.createLinearGradient(0, 0, 0, 60);
  gg.addColorStop(0, '#a8c987'); gg.addColorStop(1, '#6f9558');
  ctx.fillStyle = gg; ctx.fillRect(0, 0, W, 46);
  ctx.fillStyle = 'rgba(60,90,45,.35)';
  for(var t = 0; t < 24; t++){ ctx.beginPath(); ctx.ellipse(10 + t * 21, 46, 6, 9, 0, 0, Math.PI * 2); ctx.fill(); }
  mn.items.forEach(function(it){ drawMinerItem(ctx, it); });
  var tip = hookTip();
  ctx.beginPath(); ctx.moveTo(240, 78); ctx.lineTo(tip.x, tip.y);
  ctx.strokeStyle = '#e9d6b4'; ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.stroke();
  ctx.fillStyle = '#7a5a3e'; roundRectPath(ctx, 214, 34, 52, 34, 8); ctx.fill();
  ctx.fillStyle = '#5f4430'; ctx.beginPath(); ctx.arc(240, 78, 15, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e9d6b4'; ctx.beginPath(); ctx.arc(240, 78, 6, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(tip.x, tip.y);
  ctx.rotate(mn.hook.angle * Math.PI / 180);
  ctx.fillStyle = '#f6b26b'; ctx.strokeStyle = '#5b4132'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#5b4132';
  ctx.beginPath(); ctx.arc(-5, 2, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(0, 5, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(5, 2, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  mn.popups.forEach(function(p){
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, p.t));
    ctx.font = '700 22px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(40,25,15,.6)';
    ctx.strokeText(p.text, p.x, p.y);
    ctx.fillStyle = p.color || '#fff0b8';
    ctx.fillText(p.text, p.x, p.y);
    ctx.restore();
  });
  mn.sparks.forEach(function(sp){
    ctx.globalAlpha = Math.max(0, sp.t / 0.7);
    ctx.fillStyle = sp.color; ctx.beginPath(); ctx.arc(sp.x, sp.y, 2.4, 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1;
  if(mn.phase === 'idle'){
    ctx.fillStyle = 'rgba(24,16,10,.45)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff6e2'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = '700 30px "Jua", "PingFang SC", sans-serif';
    ctx.fillText('猫爪黄金矿工', 240, 300);
    ctx.font = '500 17px "PingFang SC", sans-serif';
    ctx.fillText('点「开始挖矿」，60 秒抢分', 240, 338);
    ctx.fillText('点画布或按空格甩出钩子', 240, 366);
  } else if(mn.phase === 'over'){
    ctx.fillStyle = 'rgba(24,16,10,.55)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff6e2'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = '700 34px "Jua", "PingFang SC", sans-serif';
    ctx.fillText('时间到！', 240, 290);
    ctx.font = '700 46px "JetBrains Mono", monospace';
    ctx.fillStyle = '#ffd67a';
    ctx.fillText(String(mn.score) + ' 分', 240, 352);
    ctx.font = '500 16px "PingFang SC", sans-serif';
    ctx.fillStyle = '#fff6e2';
    ctx.fillText('点「再挖一局」继续冲榜', 240, 392);
  }
  if(mn.gainFlash > 0){ ctx.strokeStyle = 'rgba(255,220,130,' + (mn.gainFlash * 1.6).toFixed(2) + ')'; ctx.lineWidth = 10; ctx.strokeRect(5, 5, W - 10, H - 10); }
}

/* ---------------- Pictionary ---------------- */
function buildPictionary(body){
  pic.inited = true;
  pic.container = el('div', { class:'pic-wrap', id:'picWrap' });
  body.appendChild(pic.container);
  renderPictionary();
  refreshPic().then(function(){ if(S.activeGame === 'pictionary') renderPictionary(); });
}
var picFetching = false;
function refreshPic(){
  if(S.local){ S.pic = LB_picCurrent(LB_viewSlot()); return Promise.resolve(S.pic); }
  if(picFetching) return Promise.resolve(S.pic);
  picFetching = true;
  return apiGet('api/pictionary/current').then(function(res){
    picFetching = false;
    if(res && res.ok) S.pic = res.round;
    return S.pic;
  }, function(){ picFetching = false; return S.pic; });
}
function curPicMeta(){
  var lm = S.data.pictionary;
  var pm = S.pic;
  var merged = null;
  var k;
  if(lm && pm && lm.id === pm.id){
    merged = {};
    for(k in pm) merged[k] = pm[k];
    for(k in lm) if(lm[k] !== undefined) merged[k] = lm[k];
    if(pm.word && (merged.status === 'drawing' || merged.status === 'ready')) merged.word = pm.word;
  } else if(lm && pm && lm.id > pm.id){
    merged = {};
    for(k in lm) merged[k] = lm[k];
  } else {
    merged = pm || lm;
  }
  if(merged && merged.drawer !== undefined) merged.isDrawer = (merged.drawer === S.me);
  return merged;
}
function picImgSrc(meta){
  if(S.local && meta && meta.imgUrl) return meta.imgUrl;
  return 'api/pictionary/' + meta.id + '?t=' + Date.now();
}
function startPictionary(){
  apiPost('api/pictionary/start', {}).then(function(){
    return refreshPic().then(function(){ return refresh(); });
  }).then(function(){
    if(S.activeGame === 'pictionary') renderPictionary();
  }).catch(function(err){ toast(err.message || '没抽到词', 'warn'); });
}
function renderPictionary(){
  var box = pic.container;
  if(!box) return;
  clear(box);
  var meta = curPicMeta();
  var needWord = !!(meta && meta.isDrawer && !meta.word && (meta.status === 'drawing' || meta.status === 'ready'));
  if(needWord && pic._wordAskedId !== meta.id){
    pic._wordAskedId = meta.id;
    box.appendChild(el('div', { class:'pic-status', text:'正在取词…' }));
    refreshPic().then(function(){ if(S.activeGame === 'pictionary') renderPictionary(); });
    return;
  }
  if(!meta || !meta.id){
    box.appendChild(el('div', { class:'pic-status', text:'还没有画作 · 抽一个词，画给 TA 猜' }));
    var startBtn = el('button', { type:'button', class:'btn', text:'抽一个词开始画' });
    startBtn.addEventListener('click', startPictionary);
    box.appendChild(startBtn);
    box.appendChild(el('p', { class:'soft tiny', style:'text-align:center', text:'在另一台设备（或另一个标签页）打开小院，TA 就能看到你的画并来猜词。' }));
    return;
  }
  var iAmDrawer = (meta.drawer === S.me);
  if(meta.status === 'drawing' || meta.status === 'ready'){
    if(iAmDrawer){
      if(meta.status === 'drawing'){
        if(!meta.word){
          box.appendChild(el('div', { class:'pic-status', text:'正在取词…' }));
          return;
        }
        box.appendChild(el('div', { class:'pic-word' }, [ el('small', { text:'你的词' }), el('span', { text: meta.word }) ]));
        box.appendChild(el('div', { class:'pic-status soft tiny', text:'别让 TA 看见这个词 · 画完点「送给 TA 猜」' }));
        mountPicCanvas(box, meta);
      } else {
        box.appendChild(el('div', { class:'pic-status', text:'画已经送到草坪啦，等 ' + nick(otherSlot(S.me)) + ' 来猜～' }));
        var img = el('img', { class:'pic-img', alt:'我画的画' });
        img.src = picImgSrc(meta);
        box.appendChild(img);
        var again = el('button', { type:'button', class:'btn small ghost', text:'换一张重画' });
        again.addEventListener('click', startPictionary);
        box.appendChild(again);
      }
    } else {
      if(meta.status === 'drawing'){
        box.appendChild(el('div', { class:'pic-status', text: nick(meta.drawer) + ' 正在画画… 稍等一会儿再来猜' }));
        var refreshBtn = el('button', { type:'button', class:'btn small ghost', text:'刷新看看' });
        refreshBtn.addEventListener('click', function(){ refresh().then(function(){ return refreshPic(); }).then(function(){ renderPictionary(); }); });
        box.appendChild(refreshBtn);
        var mineBtn = el('button', { type:'button', class:'btn small ghost', text:'换我来画一幅' });
        mineBtn.addEventListener('click', startPictionary);
        box.appendChild(mineBtn);
      } else {
        box.appendChild(el('div', { class:'pic-status', text: nick(meta.drawer) + ' 画好啦，来猜猜是什么？' }));
        var img2 = el('img', { class:'pic-img', alt: nick(meta.drawer) + ' 画的画' });
        img2.src = picImgSrc(meta);
        box.appendChild(img2);
        var input = el('input', { type:'text', maxlength:'20', placeholder:'你的答案…', autocomplete:'off' });
        var gbtn = el('button', { type:'button', class:'btn', text:'猜一猜' });
        var doGuess = function(){
          var v = input.value.trim();
          if(!v){ toast('先写个答案吧'); return; }
          gbtn.disabled = true;
          apiPost('api/pictionary/guess', { id: meta.id, guess: v }).then(function(res){
            if(res.correct){
              toast('猜对啦！+5 小爪爪', 'good');
              celebrate();
              showSeal('★', '猜对啦：' + res.word);
              promptForfeit('你画我猜');
              try { dewReward('猜对一局你画我猜'); } catch(e){}
            } else {
              toast('还不对哦，再想想（已经猜了 ' + res.tries + ' 次）', 'warn');
              gbtn.disabled = false;
            }
            return refresh().then(function(){ return refreshPic(); }).then(function(){ if(S.activeGame === 'pictionary') renderPictionary(); });
          }).catch(function(err){ toast(err.message || '没猜成', 'warn'); gbtn.disabled = false; });
        };
        gbtn.addEventListener('click', doGuess);
        input.addEventListener('keydown', function(e){ if(e.key === 'Enter'){ e.preventDefault(); doGuess(); } });
        box.appendChild(el('div', { class:'pic-guess' }, [input, gbtn]));
        var tries = meta.tries || 0;
        var row = el('div', { class:'row', style:'justify-content:center' }, [ el('span', { class:'soft tiny', text:'已经猜了 ' + tries + ' 次' }) ]);
        var rev = el('button', { type:'button', class:'btn tiny ghost', text:'直接看答案' });
        rev.addEventListener('click', function(){
          apiPost('api/pictionary/reveal', { id: meta.id }).then(function(){ return refresh().then(function(){ return refreshPic(); }); }).then(function(){ renderPictionary(); }).catch(function(err){ toast(err.message || '没揭开', 'warn'); });
        });
        row.appendChild(rev);
        box.appendChild(row);
      }
    }
    return;
  }
  if(meta.status === 'guessed'){
    var mineGuessed = (meta.guesser === S.me);
    box.appendChild(el('div', { class:'pic-status', text: mineGuessed ? ('猜对啦！答案是「' + (meta.word || '') + '」 +5 小爪爪') : (nick(meta.guesser || otherSlot(S.me)) + ' 猜对啦！答案是「' + (meta.word || '') + '」') }));
    var img3 = el('img', { class:'pic-img', alt:'猜对的画' });
    img3.src = picImgSrc(meta);
    box.appendChild(img3);
    var nextBtn = el('button', { type:'button', class:'btn', text:'再来一题' });
    nextBtn.addEventListener('click', startPictionary);
    box.appendChild(nextBtn);
    return;
  }
  if(meta.status === 'revealed'){
    box.appendChild(el('div', { class:'pic-status', text:'答案揭晓：' + (meta.word || '') }));
    var img4 = el('img', { class:'pic-img', alt:'揭晓的画' });
    img4.src = picImgSrc(meta);
    box.appendChild(img4);
    var nextBtn2 = el('button', { type:'button', class:'btn', text:'再来一题' });
    nextBtn2.addEventListener('click', startPictionary);
    box.appendChild(nextBtn2);
  }
}
function mountPicCanvas(box, meta){
  var cv = el('canvas', { id:'picCanvas', width: 480, height: 360 });
  box.appendChild(cv);
  var ctx = cv.getContext('2d');
  function fillBg(){ ctx.fillStyle = '#fffaf0'; ctx.fillRect(0, 0, 480, 360); }
  fillBg();
  pic.canvas = cv; pic.ctx = ctx; pic.undoStack = []; pic.drawing = false; pic.color = '#4a382c'; pic.size = 10; pic.eraser = false;
  function pushUndo(){
    try { pic.undoStack.push(ctx.getImageData(0, 0, 480, 360)); if(pic.undoStack.length > 12) pic.undoStack.shift(); } catch(e){}
  }
  function pos(e){
    var r = cv.getBoundingClientRect();
    var srcEl = (e.touches && e.touches[0]) ? e.touches[0] : e;
    return { x: (srcEl.clientX - r.left) * (480 / r.width), y: (srcEl.clientY - r.top) * (360 / r.height) };
  }
  function start(e){ e.preventDefault(); pushUndo(); pic.drawing = true; var p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; }
  function move(e){ if(!pic.drawing) return; e.preventDefault(); var p = pos(e); ctx.strokeStyle = pic.eraser ? '#fffaf0' : pic.color; ctx.lineWidth = pic.eraser ? pic.size * 2.6 : pic.size; ctx.lineTo(p.x, p.y); ctx.stroke(); }
  function end(e){ if(pic.drawing && e && e.preventDefault) e.preventDefault(); pic.drawing = false; }
  cv.addEventListener('mousedown', start);
  cv.addEventListener('mousemove', move);
  window.addEventListener('mouseup', end);
  cv.addEventListener('touchstart', start, { passive: false });
  cv.addEventListener('touchmove', move, { passive: false });
  cv.addEventListener('touchend', end, { passive: false });
  var COLORS = ['#4a382c', '#d9534a', '#e8923f', '#e5b93c', '#5aa66f', '#3f8fd0', '#8f6ad6', '#e8799a'];
  var tools = el('div', { class:'pic-tools' });
  COLORS.forEach(function(c, i){
    var sw = el('button', { type:'button', class:'swatch' + (i === 0 ? ' on' : ''), style:'background:' + c, 'aria-label':'颜色 ' + c });
    sw.addEventListener('click', function(){
      pic.color = c; pic.eraser = false;
      $$('.swatch', tools).forEach(function(x){ x.classList.remove('on'); });
      sw.classList.add('on');
    });
    tools.appendChild(sw);
  });
  [5, 10, 20].forEach(function(sz, i){
    var sb = el('button', { type:'button', class:'size-btn' + (i === 1 ? ' on' : ''), 'aria-label':'笔刷粗细 ' + sz }, el('i', { style:'width:' + (sz + 4) + 'px;height:' + (sz + 4) + 'px' }));
    sb.addEventListener('click', function(){
      pic.size = sz;
      $$('.size-btn', tools).forEach(function(x){ x.classList.remove('on'); });
      sb.classList.add('on');
    });
    tools.appendChild(sb);
  });
  var erBtn = el('button', { type:'button', class:'tool-btn', text:'橡皮' });
  erBtn.addEventListener('click', function(){ pic.eraser = !pic.eraser; erBtn.style.borderColor = pic.eraser ? 'var(--accent)' : ''; });
  tools.appendChild(erBtn);
  var undoBtn = el('button', { type:'button', class:'tool-btn', text:'撤销' });
  undoBtn.addEventListener('click', function(){
    var snap = pic.undoStack.pop();
    if(snap) ctx.putImageData(snap, 0, 0); else fillBg();
  });
  tools.appendChild(undoBtn);
  var clrBtn = el('button', { type:'button', class:'tool-btn', text:'清空' });
  clrBtn.addEventListener('click', function(){ pushUndo(); fillBg(); });
  tools.appendChild(clrBtn);
  box.appendChild(tools);
  var sendBtn = el('button', { type:'button', class:'btn', text:'画好了 · 送给 TA 猜' });
  sendBtn.addEventListener('click', function(){
    sendBtn.disabled = true;
    var dataUrl = '';
    try { dataUrl = cv.toDataURL('image/jpeg', 0.62); } catch(err){ dataUrl = ''; }
    if(!dataUrl){ toast('画布出了点小问题，再试一次', 'warn'); sendBtn.disabled = false; return; }
    if(dataUrl.length > 185000){ toast('画得太满啦，点「清空」重新画一张再送出去', 'warn'); sendBtn.disabled = false; return; }
    apiPost('api/pictionary/draw', { id: meta.id, image: dataUrl }).then(function(){
      toast('画已经挂在草坪上啦，等 TA 来猜', 'good');
      return refreshPic().then(function(){ return refresh(); });
    }).then(function(){ if(S.activeGame === 'pictionary') renderPictionary(); }).catch(function(err){ toast(err.message || '没送出去', 'warn'); sendBtn.disabled = false; });
  });
  box.appendChild(sendBtn);
}

/* ---------------- Memory ---------------- */
function buildMemory(body){
  mem.inited = true;
  mem.hudEl = el('div', { class:'mem-hud' });
  mem.gridEl = el('div', { class:'memory-grid' });
  mem.startBtn = el('button', { type:'button', class:'btn', text:'重新洗牌' });
  mem.startBtn.addEventListener('click', startMemoryRound);
  mem.lbEl = el('div', { class:'lb', id:'memoryLb' });
  var wrap = el('div', { class:'memory-wrap' }, [ mem.hudEl, mem.gridEl, el('div', { class:'row', style:'justify-content:center' }, mem.startBtn) ]);
  var side = el('div', null, [
    el('div', { class:'lb-title' }, [icon('crown'), '记忆翻牌榜 · 最快用时']),
    mem.lbEl,
    el('p', { class:'soft tiny', style:'margin-top:8px', text:'翻出两两相同的图案。连续配对能攒连击，用时越短成绩越好。' })
  ]);
  body.appendChild(el('div', { class:'miner-layout' }, [ wrap, side ]));
  startMemoryRound();
  renderMemoryBoard();
}
function startMemoryRound(){
  if(memoryTimer){ clearInterval(memoryTimer); memoryTimer = null; }
  var deck = [];
  MEM_ICONS.forEach(function(ic, idx){ deck.push({ key: idx, icon: ic }); deck.push({ key: idx, icon: ic }); });
  for(var i = deck.length - 1; i > 0; i--){ var j = Math.floor(Math.random() * (i + 1)); var tmp = deck[i]; deck[i] = deck[j]; deck[j] = tmp; }
  mem.deck = deck; mem.flipped = []; mem.matched = 0; mem.moves = 0; mem.combo = 0; mem.maxCombo = 0; mem.startAt = 0; mem.finished = false; mem.busy = false; mem.finalSecs = 0;
  clear(mem.gridEl);
  deck.forEach(function(card, idx){
    var back = el('div', { class:'mem-face mem-back' }, icon('paw'));
    var front = el('div', { class:'mem-face mem-front' }, icon(card.icon));
    var btn = el('button', { type:'button', class:'mem-card', 'aria-label': '翻一张牌' }, [back, front]);
    btn.addEventListener('click', function(){ flipMemoryCard(idx); });
    card.el = btn;
    mem.gridEl.appendChild(btn);
  });
  updateMemoryHud();
  if(mem.startBtn) mem.startBtn.textContent = '重新洗牌';
}
function updateMemoryHud(){
  if(!mem.hudEl) return;
  clear(mem.hudEl);
  var secs = 0;
  if(mem.finished) secs = mem.finalSecs || 0;
  else if(mem.startAt) secs = (Date.now() - mem.startAt) / 1000;
  mem.hudEl.appendChild(el('span', { text:'用时 ' + secs.toFixed(1) + 's' }));
  mem.hudEl.appendChild(el('span', { text:'步数 ' + mem.moves }));
  mem.hudEl.appendChild(el('span', { text:'连击 x' + (1 + mem.combo) }));
  mem.hudEl.appendChild(el('span', { text:'已配对 ' + (mem.matched / 2) + '/6' }));
}
function sceneCenterOf(node){
  var r = node.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
function spawnGlobalHearts(x, y, n){
  var layer = $('#fxLayer');
  if(!layer) return;
  var cols = ['#f28ba8', '#f6c453', '#7fd1a6'];
  for(var i = 0; i < n; i++){
    var s = document.createElement('span');
    s.className = 'fx-burst-heart';
    s.textContent = '♥';
    s.style.left = x + 'px'; s.style.top = y + 'px';
    var ang = Math.random() * Math.PI * 2, dist = 30 + Math.random() * 54;
    s.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(0) + 'px');
    s.style.setProperty('--dy', (Math.sin(ang) * dist - 20).toFixed(0) + 'px');
    s.style.color = cols[i % cols.length];
    layer.appendChild(s);
    (function(node){ setTimeout(function(){ if(node.parentNode) node.parentNode.removeChild(node); }, 1400); })(s);
  }
}
function flipMemoryCard(idx){
  if(mem.busy || mem.finished) return;
  var card = mem.deck[idx];
  if(!card || !card.el) return;
  if(card.el.classList.contains('flipped') || card.el.classList.contains('matched')) return;
  if(!mem.startAt){
    mem.startAt = Date.now();
    memoryTimer = setInterval(updateMemoryHud, 100);
  }
  card.el.classList.add('flipped');
  mem.flipped.push(idx);
  if(mem.flipped.length === 2){
    mem.moves++;
    var a = mem.flipped[0], b = mem.flipped[1];
    if(mem.deck[a].key === mem.deck[b].key){
      mem.matched += 2; mem.combo++;
      mem.maxCombo = Math.max(mem.maxCombo, mem.combo);
      mem.deck[a].el.classList.add('matched');
      mem.deck[b].el.classList.add('matched');
      mem.flipped = [];
      var c = sceneCenterOf(mem.deck[a].el);
      spawnGlobalHearts(c.x, c.y, 3 + Math.min(5, mem.combo));
      updateMemoryHud();
      if(mem.matched === mem.deck.length) finishMemoryRound();
    } else {
      mem.combo = 0;
      mem.busy = true;
      setTimeout(function(){
        if(mem.deck[a] && mem.deck[a].el) mem.deck[a].el.classList.remove('flipped');
        if(mem.deck[b] && mem.deck[b].el) mem.deck[b].el.classList.remove('flipped');
        mem.flipped = []; mem.busy = false;
        updateMemoryHud();
      }, 740);
      updateMemoryHud();
    }
  } else {
    updateMemoryHud();
  }
}
function finishMemoryRound(){
  mem.finished = true;
  if(memoryTimer){ clearInterval(memoryTimer); memoryTimer = null; }
  mem.finalSecs = Math.max(0.5, (Date.now() - mem.startAt) / 1000);
  var ms = Math.max(500, Math.round(mem.finalSecs * 1000));
  updateMemoryHud();
  toast('全部配对完成！用时 ' + mem.finalSecs.toFixed(1) + ' 秒', 'good');
  celebrate();
  try { dewReward('翻完一局记忆翻牌'); } catch(e){}
  promptForfeit('记忆翻牌');
  apiPost('api/score', { game:'memory', score: ms, detail: mem.moves + ' 步' }).then(function(res){
    if(res.isBest) showSeal('★', '新的最快纪录 ' + mem.finalSecs.toFixed(1) + ' 秒！');
    return refresh();
  }).catch(function(err){ toast(err.message || '成绩没传上去', 'warn'); });
}
function renderMemoryBoard(){
  var box = $('#memoryLb');
  if(!box) return;
  clear(box);
  var rows = (S.data.scores && S.data.scores.memory) || [];
  if(!rows.length){ box.appendChild(el('div', { class:'empty-note', text:'还没有人翻完，来做第一个纪录吧' })); return; }
  rows.slice(0, 6).forEach(function(r, i){
    var kids = [];
    if(i === 0) kids.push(el('span', { class:'crown' }, icon('crown')));
    kids.push(el('span', { class:'who', text: (i + 1) + '. ' + nick(r.slot) + (r.slot === S.me ? '（我）' : '') + (r.detail ? ' · ' + r.detail : '') }));
    if(i === 0) kids.push(el('span', { class:'pill accent tiny', text:'MVP' }));
    kids.push(el('span', { class:'val', text: (r.score / 1000).toFixed(1) + 's' }));
    box.appendChild(el('div', { class:'lb-row' + (i === 0 ? ' top' : '') }, kids));
  });
}

export {
  loadForfeits, saveForfeits, addForfeit, renderForfeitCount, fmtForfeitTime, forfeitTicketEl, openForfeitSheet, renderForfeitSheet, renderForfeitList, promptForfeit, setupForfeit, rankForWins, rankSvg, renderRank, aStreakSlot, artGomoku, artMiner, artPictionary, artMemory, setupArcade, pauseGameLoops, resumeGameLoops, cleanupGame, openGame, closeGame, buildGomoku, parseBoard, resetGomokuBoard, syncGomokuFromState, gmMetrics, roundRectPath, drawGomoku, gomokuCellFromEvent, onGomokuClick, findWinLine, placeLocalStone, updateGomokuStatus, requestGomokuReset, scoreAt, aiPickMove, minerBestFor, buildMiner, renderMinerBoard, startMinerRound, genMinerItems, minerValue, minerWeight, hookTip, minerLoop, updateMiner, collectItem, addPopup, addSparks, endMinerRound, drawMinerItem, drawMiner, buildPictionary, refreshPic, curPicMeta, picImgSrc, startPictionary, renderPictionary, mountPicCanvas, buildMemory, startMemoryRound, updateMemoryHud, sceneCenterOf, spawnGlobalHearts, flipMemoryCard, finishMemoryRound, renderMemoryBoard, FORFEIT_KEY, FORFEIT_PRESETS, forfeitPick, gm, mn, pic, mem, memoryTimer, MEM_ICONS, GAMES, picFetching
};
