/* ============================================================================
   core.js · 小院公共内核
   职责：DOM 小工具、全局状态 S、安全本地存储 safeStorage / v3 数据清洗、
        XSS 转义 escapeHTML、toast / 弹层 openSheet、月相计算、门牌改名、确认框。
   所有模块都只从这里取公共能力，不反向依赖视图模块。
   ============================================================================ */
/* ============================================================
   Core helpers
   ============================================================ */
var SVGNS = 'http://www.w3.org/2000/svg';
function $(s, r){ return (r || document).querySelector(s); }
function $$(s, r){ return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
function clear(node){ while(node && node.firstChild){ node.removeChild(node.firstChild); } }
function svgEl(tag, attrs){
  var n = document.createElementNS(SVGNS, tag);
  if(attrs){ for(var k in attrs){ n.setAttribute(k, attrs[k]); } }
  return n;
}
function addKid(n, kid){
  if(kid === null || kid === undefined || kid === false) return;
  if(typeof kid === 'string' || typeof kid === 'number'){ n.appendChild(document.createTextNode(String(kid))); }
  else { n.appendChild(kid); }
}
function el(tag, props, kids){
  var n = document.createElement(tag);
  if(props){
    for(var k in props){
      var v = props[k];
      if(v === null || v === undefined || v === false) continue;
      if(k === 'class') n.className = v;
      else if(k === 'text') n.textContent = v;
      else if(k === 'html') n.innerHTML = v;
      else if(k === 'style') n.style.cssText = v;
      else if(k.slice(0,2) === 'on' && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else if(k === 'dataset'){ for(var dk in v){ n.dataset[dk] = v[dk]; } }
      else n.setAttribute(k, v === true ? '' : v);
    }
  }
  if(kids !== undefined && kids !== null){
    var arr = Array.isArray(kids) ? kids : [kids];
    for(var i = 0; i < arr.length; i++){
      var kid = arr[i];
      if(Array.isArray(kid)){ for(var j = 0; j < kid.length; j++){ addKid(n, kid[j]); } }
      else addKid(n, kid);
    }
  }
  return n;
}
function icon(name, cls){
  var s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('class', 'ic' + (cls ? (' ' + cls) : ''));
  s.setAttribute('aria-hidden', 'true');
  var u = document.createElementNS(SVGNS, 'use');
  u.setAttribute('href', '#ic-' + name);
  s.appendChild(u);
  return s;
}
function pad2(n){ return n < 10 ? ('0' + n) : ('' + n); }
function todayStr(){ var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function parseDate(s){
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if(!m) return null;
  var d = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
  if(isNaN(d.getTime())) return null;
  return d;
}
function daysBetween(a, b){ return Math.round((b.getTime() - a.getTime()) / 86400000); }
function fmtDay(day){
  if(!day) return '';
  if(S.data && day === S.data.day) return '今天';
  var p = parseDate(day);
  if(!p) return day;
  return (p.getMonth() + 1) + '月' + p.getDate() + '日';
}
function relTime(t){
  var diff = Date.now() - t;
  if(diff < 60000) return '刚刚';
  if(diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
  if(diff < 86400000) return Math.floor(diff / 3600000) + ' 小时前';
  var d = new Date(t);
  return (d.getMonth() + 1) + '月' + d.getDate() + '日';
}
function fmtClock(sec){
  sec = Math.max(0, Math.floor(sec));
  var m = Math.floor(sec / 60), s = sec % 60;
  return pad2(m) + ':' + pad2(s);
}

/* ============================================================
   Constants
   ============================================================ */
var MOODS = { '开心':'#f6c453', '想你':'#f28ba8', '元气':'#7fd1a6', '犯困':'#b9a8e8', '小委屈':'#8cc4e8', '平淡':'#d9cdb8' };
var MOOD_NOTES = {
  '开心':'今天的开心，分你一半', '想你':'忽然很想你，就投一颗', '元气':'满格元气，冲呀',
  '犯困':'眼皮打架，准备躺平', '小委屈':'有一点点小委屈，想要抱抱', '平淡':'平平淡淡也很好'
};
var REACTIONS = ['哈哈', '泪目', '抱抱', '好甜', '吓死了'];
var TIERS = [
  { min:0, name:'青铜萌爪', c1:'#d3a077', c2:'#8f5e3f' },
  { min:3, name:'白银喵汪', c1:'#d8e0ea', c2:'#7f8c9c' },
  { min:6, name:'黄金搭档', c1:'#f8d878', c2:'#c48f27' },
  { min:10, name:'铂金拍档', c1:'#a8e6e2', c2:'#3f9a96' },
  { min:15, name:'钻石心动', c1:'#b3ddff', c2:'#4a8fd8' },
  { min:22, name:'星耀神仙', c1:'#d9c2ff', c2:'#7a57cf' },
  { min:30, name:'最强王者', c1:'#ffe596', c2:'#d4901c' }
];
var HOT = [
  { key:'jar', x:546, y:366 },
  { key:'mailbox', x:254, y:344 },
  { key:'screen', x:383, y:164 },
  { key:'music', x:398, y:354 },
  { key:'arcade', x:352, y:438 },
  { key:'pets', x:477, y:462 }
];

function moodColor(name){ return MOODS[name] || '#d9cdb8'; }

/* ============================================================
   State
   ============================================================ */
var S = {
  data: null, me: 'a', role: '', myAnswer: null, liked: [],
  pic: null, view: 'yard', scene: 'sunset', rain: false, autoScene: 'sunset',
  vb: { x:0, w:800, h:560 },
  readonly: false, refreshing: false,
  wheelRot: 0, wheelIndex: -1, wheelPicked: null,
  dmSeen: {}, dmInit: false,
  openSheetKind: null,
  activeGame: null
};

function defaultData(){
  return {
    v: 1, day: todayStr(),
    settings: { nickA:'小猫', nickB:'小狗', anniversary:'', meetDate:'' },
    stats: { a:{paws:0,wins:0,streak:0,best:0}, b:{paws:0,wins:0,streak:0,best:0} },
    moods: [],
    question: { day: todayStr(), qid: 0, text: '如果我们的故事拍成电影，你希望片名叫什么？', has:{a:false,b:false}, revealed:false, answers:{} },
    history: [], pokes: { count:0, last:null },
    movies: { watchlist: [], tonight: 0, syncTarget: 0, syncBy: '', syncSeq: 0, danmaku: [], stubs: [] },
    music: { songs: [] },
    gomoku: { board: (new Array(226)).join('0'), turn: 'a', status: 'playing', winner: '', seq: 0, last: null, winLine: [] },
    scores: { miner: [], memory: [] },
    pictionary: null
  };
}

function nick(slot){
  var st = (S.data && S.data.settings) || {};
  return slot === 'a' ? (st.nickA || '小猫') : (st.nickB || '小狗');
}
function otherSlot(slot){ return slot === 'a' ? 'b' : 'a'; }

/* 应用启动时刻（用于判断刚打开页面时不要重放“揭晓动画”） */
var BOOT_AT = Date.now();

/* 环境音开关状态（music 模块驱动，yard 的热点用来显示音符） */
var mixOn = { rain:false, wind:false, cricket:false, vinyl:false, fire:false };

/* 跨模块重绘入口：main.js 启动时把 renderAll 挂到 S.rerender 上，避免模块循环依赖 */
function rerenderAll(){
  if(typeof S.rerender === 'function') S.rerender();
}

/* 安全本地存储：防投毒（畸形 JSON / 错类型由调用方清洗）、防满额（配额不足温和提示 + 内存兜底） */
var safeStorage = (function(){
  var mem = {};
  function rawGet(key){
    try {
      var v = localStorage.getItem(key);
      return (typeof v === 'string') ? v : (key in mem ? mem[key] : null);
    } catch(e){ return (key in mem) ? mem[key] : null; }
  }
  function rawSet(key, val){
    mem[key] = val;
    try { localStorage.setItem(key, val); return true; }
    catch(e){ try { v3QuotaWarn(); } catch(e2){} return false; }
  }
  function rawRemove(key){
    delete mem[key];
    try { localStorage.removeItem(key); } catch(e){}
  }
  function getJSON(key, fallback){
    var raw = rawGet(key);
    if(raw === null || raw === undefined) return { ok:false, missing:true, val:fallback };
    try {
      var val = JSON.parse(raw);
      return { ok:true, missing:false, corrupt:false, val:val };
    } catch(e){
      return { ok:false, missing:false, corrupt:true, val:fallback };
    }
  }
  function setJSON(key, val){
    var str;
    try { str = JSON.stringify(val); } catch(e){ return false; }
    if(typeof str !== 'string') return false;
    return rawSet(key, str);
  }
  return { get: rawGet, set: rawSet, remove: rawRemove, getJSON: getJSON, setJSON: setJSON };
})();

/* ============================================================
   API client
   ============================================================ */
/* 每台设备一个稳定的身份 ID（存 localStorage）：后端用 X-User 区分两个人，
   第一台打开小院的设备成为 A（小猫），第二台成为 B（小狗）；同一个浏览器多个标签页视为同一个人。 */
var DEVICE_UID_KEY = 'yard.device.v1';
function deviceUid(){
  var v = null;
  try { v = localStorage.getItem(DEVICE_UID_KEY); } catch(e){}
  if(!v || !/^[A-Za-z0-9_-]{8,48}$/.test(v)){
    v = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    try { localStorage.setItem(DEVICE_UID_KEY, v); } catch(e){}
  }
  return v;
}
function apiGet(path){
  if(S.local && S.localApi){ return S.localApi.get(path); }
  return fetch(path, { headers: { 'Accept': 'application/json', 'X-User': deviceUid() } }).then(function(r){
    if(!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  });
}
function apiPost(path, body){
  if(S.local && S.localApi){ return S.localApi.post(path, body); }
  if(S.readonly) return Promise.reject(new Error('小院现在是只读状态，稍后再试试'));
  return fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-User': deviceUid() },
    body: JSON.stringify(body || {})
  }).then(function(r){
    return r.text().then(function(txt){
      var j = null;
      try { j = JSON.parse(txt); } catch(e) {}
      if(!j || !j.ok){ throw new Error((j && j.error) || ('小院没有回应（' + r.status + '）')); }
      return j;
    });
  }, function(){
    throw new Error('连不上小院，稍后再试试');
  });
}
function refresh(){
  if(S.refreshing) return Promise.resolve();
  S.refreshing = true;
  return apiGet('api/load').then(function(d){
    S.refreshing = false;
    if(!d || !d.settings) return;
    var changed = JSON.stringify(d) !== JSON.stringify(S.data);
    S.data = d;
    S.readonly = false;
    if(changed) rerenderAll();
  }, function(){
    S.refreshing = false;
  });
}

/* ============================================================
   Toast / FX / Sheet
   ============================================================ */
function toast(msg, kind){
  var wrap = $('#toastWrap');
  if(!wrap) return;
  var t = el('div', { class: 'toast' + (kind ? (' ' + kind) : ''), text: String(msg) });
  wrap.appendChild(t);
  setTimeout(function(){ if(t.parentNode) t.parentNode.removeChild(t); }, 3000);
}
function spawnHearts(x, y, n){
  var fx = $('#fx');
  if(!fx) return;
  for(var i = 0; i < n; i++){
    var s = document.createElement('span');
    s.className = 'fx-heart';
    s.textContent = '♥';
    s.style.left = (x + (Math.random() * 36 - 18)) + 'px';
    s.style.top = (y + (Math.random() * 14 - 7)) + 'px';
    s.style.fontSize = (14 + Math.random() * 10).toFixed(0) + 'px';
    s.style.setProperty('--dx', (Math.random() * 60 - 30).toFixed(0) + 'px');
    s.style.setProperty('--rot', (Math.random() * 40 - 20).toFixed(0) + 'deg');
    s.style.animationDelay = (i * 0.06).toFixed(2) + 's';
    fx.appendChild(s);
    (function(node){ setTimeout(function(){ if(node.parentNode) node.parentNode.removeChild(node); }, 1500); })(s);
  }
}
function celebrate(){
  var layer = $('#fxLayer');
  if(!layer) return;
  var cols = ['#f28ba8', '#f6c453', '#7fd1a6', '#8cc4e8', '#d9c2ff', '#ffb37a'];
  var glyphs = ['♥', '✦', '❀', '♥', '✧'];
  for(var i = 0; i < 24; i++){
    var s = document.createElement('span');
    s.className = 'fx-petal';
    s.textContent = glyphs[i % glyphs.length];
    s.style.left = (Math.random() * 100) + 'vw';
    s.style.top = '-4vh';
    s.style.color = cols[i % cols.length];
    s.style.fontSize = (14 + Math.random() * 12).toFixed(0) + 'px';
    s.style.setProperty('--spin', (Math.random() * 720 - 360).toFixed(0) + 'deg');
    s.style.animationDuration = (2.4 + Math.random() * 1.8).toFixed(2) + 's';
    s.style.animationDelay = (Math.random() * 0.5).toFixed(2) + 's';
    layer.appendChild(s);
    (function(node){ setTimeout(function(){ if(node.parentNode) node.parentNode.removeChild(node); }, 5400); })(s);
  }
}
function showSeal(glyph, cap){
  var d = el('div', { class: 'fx-seal' }, [
    el('div', { class: 'big', text: glyph }),
    el('div', { class: 'cap', text: cap })
  ]);
  document.body.appendChild(d);
  setTimeout(function(){ if(d.parentNode) d.parentNode.removeChild(d); }, 2100);
}
function dualHearts(caption){
  var h1 = el('span', { class: 'h1', text: '♥' });
  var h2 = el('span', { class: 'h2', text: '♥' });
  var cap = el('span', { class: 'cap', text: caption || '双红心 · 同频啦' });
  var pair = el('div', { class: 'pair' }, [h1, h2, cap]);
  var wrap = el('div', { class: 'fx-dual' }, pair);
  document.body.appendChild(wrap);
  setTimeout(function(){ if(wrap.parentNode) wrap.parentNode.removeChild(wrap); }, 1700);
}
function openSheet(builder, opts){
  var wrap = $('#sheetWrap'), sheet = $('#sheet');
  sheet.className = 'sheet' + (opts && opts.wide ? ' wide' : '');
  clear(sheet);
  builder(sheet);
  wrap.classList.add('open');
  wrap.setAttribute('aria-hidden', 'false');
  S.openSheetKind = (opts && opts.kind) || 'custom';
  document.body.style.overflow = 'hidden';
  setTimeout(function(){ try { sheet.focus({ preventScroll:true }); } catch(e) { try { sheet.focus(); } catch(e2){} } }, 80);
}
function closeSheet(){
  var wrap = $('#sheetWrap');
  wrap.classList.remove('open');
  wrap.setAttribute('aria-hidden', 'true');
  S.openSheetKind = null;
  document.body.style.overflow = '';
}
function sheetHeader(title){
  return el('div', { class: 'sheet-head' }, [
    el('h3', { text: title }),
    el('button', { class: 'icon-btn sm', type: 'button', 'aria-label': '关掉', onclick: closeSheet }, icon('x'))
  ]);
}
function escapeHTML(s){
  return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
var escHtml = escapeHTML;

/* 小院门牌渲染（改名后同步 <title> 与左上角门牌） */
function renderBrand(){
  var st = (S.data && S.data.settings) || {};
  var bs = $('#brandSub');
  if(bs) bs.textContent = nick('a') + ' & ' + nick('b') + ' 的四季小院';
  var t = yardTitle();
  var bt = $('#brandTitle');
  if(bt) bt.textContent = t;
  try { document.title = t; } catch(e){}
}
/* ---- real astronomical moon phase (synodic month from known new moon) ---- */
var SYNODIC = 29.530588853;
var MOON_EPOCH = Date.UTC(2000, 0, 6, 18, 14, 0);
function moonInfo(now){
  var t = (now === undefined ? Date.now() : now);
  var days = (t - MOON_EPOCH) / 86400000;
  var age = ((days % SYNODIC) + SYNODIC) % SYNODIC;
  var frac = age / SYNODIC;
  var illum = (1 - Math.cos(2 * Math.PI * frac)) / 2;
  var name;
  if(frac < 0.02 || frac > 0.98) name = '新月';
  else if(Math.abs(frac - 0.5) < 0.02) name = '满月';
  else if(Math.abs(frac - 0.25) < 0.03) name = '上弦月';
  else if(Math.abs(frac - 0.75) < 0.03) name = '下弦月';
  else if(frac < 0.25) name = '蛾眉月';
  else if(frac < 0.5) name = '盈凸月';
  else if(frac < 0.75) name = '亏凸月';
  else name = '残月';
  var toFull = (((0.5 - frac) % 1) + 1) % 1;
  var toNew = (((1 - frac) % 1) + 1) % 1;
  return {
    age: age, frac: frac, illum: illum, name: name, waxing: frac < 0.5,
    nextFull: new Date(t + toFull * SYNODIC * 86400000),
    nextNew: new Date(t + toNew * SYNODIC * 86400000)
  };
}
var moonUid = 0;
function moonSvg(frac, opt){
  var f = ((frac % 1) + 1) % 1;
  var waxing = f < 0.5;
  var k = Math.cos(2 * Math.PI * f);
  var R = 41, cx = 50, cy = 50;
  var rx = Math.max(0.001, Math.abs(k) * R);
  var outerSweep = waxing ? 1 : 0;
  var termSweep = waxing ? (k < 0 ? 1 : 0) : (k < 0 ? 0 : 1);
  var lit = 'M ' + cx + ' ' + (cy - R) + ' A ' + R + ' ' + R + ' 0 0 ' + outerSweep + ' ' + cx + ' ' + (cy + R) +
            ' A ' + rx.toFixed(2) + ' ' + R + ' 0 0 ' + termSweep + ' ' + cx + ' ' + (cy - R) + ' Z';
  var id = 'mn' + (++moonUid);
  var glow = (opt && opt.glow)
    ? '<circle cx="50" cy="50" r="46" fill="none" stroke="rgba(255,224,160,.34)" stroke-width="1.2"/><circle cx="50" cy="50" r="48.6" fill="none" stroke="rgba(255,224,160,.13)" stroke-width="2"/>'
    : '';
  return '<svg viewBox="0 0 100 100" aria-hidden="true">' +
    '<defs>' +
      '<radialGradient id="' + id + 'm" cx="38%" cy="32%" r="80%"><stop offset="0" stop-color="#FFF9E4"/><stop offset=".55" stop-color="#F6E2AE"/><stop offset="1" stop-color="#E2C27E"/></radialGradient>' +
      '<clipPath id="' + id + 'c"><path d="' + lit + '"/></clipPath>' +
    '</defs>' + glow +
    '<circle cx="50" cy="50" r="' + R + '" fill="#1E274F" stroke="rgba(168,184,240,.5)" stroke-width="1.4"/>' +
    '<path d="' + lit + '" fill="url(#' + id + 'm)"/>' +
    '<g clip-path="url(#' + id + 'c)" fill="rgba(178,138,84,.24)">' +
      '<circle cx="40" cy="42" r="5.5"/><circle cx="60" cy="60" r="7"/><circle cx="55" cy="35" r="3.4"/><circle cx="43" cy="63" r="4"/><circle cx="64" cy="44" r="2.6"/>' +
    '</g>' +
    '<circle cx="50" cy="50" r="' + R + '" fill="none" stroke="rgba(255,236,190,.3)" stroke-width="1"/>' +
  '</svg>';
}
var moonPillSig = '';
function renderMoon(){
  var strip = $('#moonStrip'), pill = $('#moonPill');
  if(!strip || !pill) return;
  var night = (S.scene === 'night');
  /* 月相槽位永远占同一行固定高度：白天也显示（换成浅色纸笺样式），
     这样昼夜切换时下面所有卡片一像素都不跳，也不会出现空荡的占位带。 */
  var wasDay = strip.classList.contains('is-day');
  if((!night) !== wasDay) strip.classList.toggle('is-day', !night);
  var m = moonInfo();
  var pct = Math.round(m.illum * 100);
  var sig = (night ? 'n|' : 'd|') + m.name + '|' + pct + '|' + Math.floor(m.frac * 200);
  if(sig === moonPillSig) return; /* 内容没变就不重建节点 */
  moonPillSig = sig;
  pill.innerHTML = '<span class="moon-mini">' + moonSvg(m.frac) + '</span>' +
    '<span class="moon-tx"><b>' + m.name + '</b><span class="moon-pct">亮 ' + pct + '%</span></span>' +
    '<span class="moon-go">同一轮月亮 ›</span>';
  pill.setAttribute('aria-label', '今晚是' + m.name + '，亮 ' + pct + '%，点开看看');
}
function fmtMonthDay(d){ return (d.getMonth() + 1) + '月' + d.getDate() + '日'; }
function fmtWhen(d){ return fmtMonthDay(d) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
function openMoonSheet(){
  var m = moonInfo();
  var pct = Math.round(m.illum * 100);
  openSheet(function(root){
    root.appendChild(sheetHeader('今晚的月亮'));
    root.appendChild(el('div', { class: 'moon-sheet-visual', html:
      '<div class="moon-big">' + moonSvg(m.frac, { glow: true }) + '</div>' +
      '<h3>' + m.name + ' · 亮 ' + pct + '%</h3>' +
      '<div class="moon-meta">月龄 ' + m.age.toFixed(1) + ' 天 · ' + (m.waxing ? '盈（正慢慢圆满）' : '亏（正慢慢收拢）') + '</div>' }));
    root.appendChild(el('p', { class: 'moon-quote', text: '不管隔多远，今晚看的是同一轮月亮。' }));
    root.appendChild(el('div', { class: 'moon-facts' }, [
      el('div', { class: 'moon-fact' }, [el('small', { text: '下一次满月' }), el('b', { text: fmtWhen(m.nextFull) })]),
      el('div', { class: 'moon-fact' }, [el('small', { text: '下一次新月' }), el('b', { text: fmtWhen(m.nextNew) })])
    ]));
    root.appendChild(el('p', { class: 'soft tiny', style: 'margin-top:10px', text: '月相按真实的朔望周期（29.530588853 天）在这台设备上算出来，和你抬头看到的夜空同步。' }));
  }, { kind: 'moon' });
}

/* ---- doorplate / rename settings drawer ---- */
var YARD_TITLE_KEY = 'yard.title.v1';
function yardTitle(){
  var t = null;
  if(!S.local){
    /* 后端模式：院名以服务器 settings.yardTitle 为准（空 = 默认），不用本机缓存覆盖 */
    try {
      t = (S.data && S.data.settings && typeof S.data.settings.yardTitle === 'string') ? S.data.settings.yardTitle : '';
    } catch(e){ t = ''; }
  } else {
    try { t = localStorage.getItem(YARD_TITLE_KEY); } catch(e){ return '猫狗的四季小院'; }
  }
  if(typeof t !== 'string') return '猫狗的四季小院';
  t = t.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  if(/^[\[{"]/.test(t) || /^(null|undefined|true|false)$/i.test(t) || /^\d+$/.test(t)) return '猫狗的四季小院';
  if(t.length > 24) t = t.slice(0, 24);
  return t ? t : '猫狗的四季小院';
}
function setYardTitle(t){
  try {
    if(t && t !== '猫狗的四季小院') localStorage.setItem(YARD_TITLE_KEY, t);
    else localStorage.removeItem(YARD_TITLE_KEY);
  } catch(e){ try { v3QuotaWarn(); } catch(e2){} }
  renderBrand();
}
/* v6：门牌弹层扩展块（同频 / 备份）由 sync.js 注册，core 不反向依赖视图模块 */
var settingsExtras = [];
function addSettingsExtra(fn){ if(typeof fn === 'function') settingsExtras.push(fn); }
function openSettingsSheet(){
  if(!S.data) return;
  var st = S.data.settings || {};
  openSheet(function(root){
    root.appendChild(sheetHeader('小院门牌 · 设置'));
    var b1 = el('section', { class: 'set-block', id: 'setBlockName' });
    b1.appendChild(el('div', { class: 'set-block-head' }, [
      el('span', { class: 'set-block-ico' }, icon('home', 'sm')),
      el('h4', { text: '改门牌与称呼' })
    ]));
    b1.appendChild(el('p', { class: 'soft tiny set-block-sub', text: '小院的名字和两个人的昵称随时都能改，改完就挂在新门牌上。' }));
    var form = el('form', { class: 'settings-form', autocomplete: 'off' });
    function field(txt, inp){ return el('label', { class: 'f' }, [txt, inp]); }
    var yardIn = el('input', { type: 'text', maxlength: '12', placeholder: '猫狗的四季小院' });
    var curT = yardTitle();
    yardIn.value = curT === '猫狗的四季小院' ? '' : curT;
    var na = el('input', { type: 'text', maxlength: '10', placeholder: '小猫' }); na.value = st.nickA || '';
    var nb = el('input', { type: 'text', maxlength: '10', placeholder: '小狗' }); nb.value = st.nickB || '';
    var an = el('input', { type: 'date' }); an.value = st.anniversary || '';
    var mt = el('input', { type: 'date' }); mt.value = st.meetDate || '';
    form.appendChild(field('小院名字（留空就用「猫狗的四季小院」）', yardIn));
    form.appendChild(el('div', { class: 'frow' }, [field('昵称 A（小猫）', na), field('昵称 B（小狗）', nb)]));
    form.appendChild(el('div', { class: 'frow' }, [field('在一起的日子', an), field('下次见面', mt)]));
    var saveBtn = el('button', { class: 'btn small', type: 'submit', text: '挂好门牌' });
    form.appendChild(saveBtn);
    form.addEventListener('submit', function(e){
      e.preventDefault();
      var tt = yardIn.value.trim().slice(0, 12) || '猫狗的四季小院';
      setYardTitle(tt);
      saveBtn.disabled = true;
      apiPost('api/settings', { nickA: na.value, nickB: nb.value, anniversary: an.value, meetDate: mt.value, yardTitle: tt }).then(function(){
        closeSheet();
        toast('门牌挂好啦', 'good');
        return refresh();
      }).catch(function(err){ toast(err.message || '没挂上', 'warn'); saveBtn.disabled = false; });
    });
    b1.appendChild(form);
    root.appendChild(b1);
    for(var i = 0; i < settingsExtras.length; i++){
      try { settingsExtras[i](root); } catch(e){}
    }
  }, { kind: 'settings' });
}
/* ============================================================
   Confirm sheet
   ============================================================ */
function openConfirm(title, message, yesLabel, onYes){
  openSheet(function(root){
    root.appendChild(sheetHeader(title));
    root.appendChild(el('p', { class: 'soft', text: message, style: 'margin-bottom:14px' }));
    root.appendChild(el('div', { class: 'row', style: 'justify-content:flex-end' }, [
      el('button', { type:'button', class:'btn ghost', text:'再想想', onclick: closeSheet }),
      el('button', { type:'button', class:'btn', text: yesLabel || '确定', onclick: function(){ closeSheet(); onYes(); } })
    ]));
  }, { kind: 'confirm' });
}

/* ============================================================
   v3 数据清洗工具 · 刮刮乐 / 窗台小花 / 拍立得 / 盲选心动卡 · 窗台小花 · 拍立得回忆墙 · 盲选心动卡
   All data is stored locally (localStorage) and self-heals from
   malformed / missing values.
   ============================================================ */
var V3_SCRATCH_KEY = 'yard.scratch.v1';
var V3_PLANT_KEY = 'yard.plant.v1';
var V3_POLA_KEY = 'yard.polaroids.v1';
var V3_BLIND_KEY = 'yard.blind.v1';
var v3Ready = false;
var v3QuotaToastAt = 0;

function v3StorageGet(key){
  return safeStorage.get(key);
}
function v3ReadJSON(key){
  var r = safeStorage.getJSON(key, null);
  if(r.missing) return { exists:false, val:null, corrupt:false };
  if(r.corrupt) return { exists:true, val:null, corrupt:true };
  return { exists:true, val:r.val, corrupt:false };
}
function v3QuotaWarn(){
  var now = Date.now();
  if(now - v3QuotaToastAt < 2200) return;
  v3QuotaToastAt = now;
  try { toast('小院的手账本塞满啦，先删掉一点旧内容再试试', 'warn'); } catch(e){}
}
function v3Save(key, val){
  var ok = safeStorage.setJSON(key, val);
  if(!ok) v3QuotaWarn();
  return ok;
}
function v3Slice(s, max){
  if(s.length <= max) return s;
  var cut = s.slice(0, max);
  if(/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
  return cut;
}
function v3Clean(v, max){
  if(v === null || v === undefined) return '';
  var s = String(v);
  s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  s = s.replace(/[\s\u00A0]+/g, ' ').trim();
  if(max) s = v3Slice(s, max);
  return s;
}
function v3CleanMulti(v, max){
  if(v === null || v === undefined) return '';
  var s = String(v);
  s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  s = s.replace(/\r\n?/g, '\n').replace(/[ \t\u00A0]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if(max) s = v3Slice(s, max);
  return s;
}
function v3Id(prefix){
  return String(prefix || 'v') + Date.now().toString(36) + Math.floor(Math.random() * 1679616).toString(36);
}
function v3ValidDay(s){
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !!parseDate(s);
}
function v3FmtDay(dateStr){
  if(!v3ValidDay(dateStr)) return '';
  return parseInt(dateStr.slice(5, 7), 10) + '月' + parseInt(dateStr.slice(8, 10), 10) + '日';
}
function v3FmtDate(t){
  var d = new Date(typeof t === 'number' ? t : Date.parse(t));
  if(isNaN(d.getTime())) d = new Date();
  return (d.getMonth() + 1) + '月' + d.getDate() + '日';
}
function v3Download(url, name){
  var a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.style.display = 'none';
  document.body.appendChild(a);
  try { a.click(); } catch(e){}
  setTimeout(function(){ if(a.parentNode) a.parentNode.removeChild(a); }, 800);
}

/* 绑定门牌改名 / 月相胶囊 / 每分钟刷新一次月相（v2 交互） */
function setupCoreV2(){
  var bb = $('#brandBtn'); if(bb) bb.addEventListener('click', openSettingsSheet);
  var mp = $('#moonPill'); if(mp) mp.addEventListener('click', openMoonSheet);
  if(!S._moonTimer){ S._moonTimer = setInterval(function(){ try { renderMoon(); } catch(e){} }, 60000); }
}

export {
  $, $$, clear, svgEl, addKid, el, icon, pad2, todayStr, parseDate, daysBetween, fmtDay, relTime, fmtClock, moodColor, defaultData, nick, otherSlot, rerenderAll, deviceUid, apiGet, apiPost, refresh, toast, spawnHearts, celebrate, showSeal, dualHearts, openSheet, closeSheet, sheetHeader, escapeHTML, renderBrand, moonInfo, moonSvg, renderMoon, fmtMonthDay, fmtWhen, openMoonSheet, yardTitle, setYardTitle, openSettingsSheet, addSettingsExtra, openConfirm, v3StorageGet, v3ReadJSON, v3QuotaWarn, v3Save, v3Slice, v3Clean, v3CleanMulti, v3Id, v3ValidDay, v3FmtDay, v3FmtDate, v3Download, SVGNS, MOODS, MOOD_NOTES, REACTIONS, TIERS, HOT, S, BOOT_AT, mixOn, safeStorage, escHtml, SYNODIC, MOON_EPOCH, moonUid, moonPillSig, YARD_TITLE_KEY, DEVICE_UID_KEY, V3_SCRATCH_KEY, V3_PLANT_KEY, V3_POLA_KEY, V3_BLIND_KEY, v3Ready, v3QuotaToastAt, setupCoreV2
};
