/* ============================================================================
   music.js · 树下留声机 & 助眠小屋（v5 真曲库版）
   职责：mhub（music.op.wiki）真曲库搜歌与完整播放、iTunes 30 秒试听自动降级、
        今晚播放队列（插播/上移下移/移除/清空/持久化）、列表循环/单曲循环/随机、
        Media Session 锁屏连播、滚动歌词、此刻小纸条、本地音频 IndexedDB 完整版、
        封面柔光、离线白噪音混音台、4-4-4 同频深呼吸、助眠定时淡出。
   ============================================================================ */
import {
  $, $$, S, apiPost, celebrate, clear, closeSheet, dualHearts, el, icon, mixOn, nick,
  openConfirm, openSheet, pad2, refresh, safeStorage, sheetHeader, showSeal, toast, v3QuotaWarn
} from './core.js';
import { APPLE_PREVIEW } from './local.js';
import { syncStageMusic } from './yard.js';
import { cloudPush } from './cloud.js';

/* ============================================================
   Music: ambient mixer + gas noises + breathing + sleep timer
   ============================================================ */
var AudioCtor = window.AudioContext || window.webkitAudioContext;
var actx = null, mixNodes = {}, noiseBuf = null, crackleBuf = null;
var mixVols = { rain:55, wind:45, cricket:35, vinyl:35, fire:40 };
var MIX_MAX = { rain:0.5, wind:0.6, cricket:0.14, vinyl:0.4, fire:0.55 };
var MIX_DEFS = [
  { id:'rain', name:'细雨声', icon:'rain', sub:'沙沙的雨' },
  { id:'wind', name:'风吹树叶', icon:'leaf', sub:'叶子在摩擦' },
  { id:'cricket', name:'夏夜虫鸣', icon:'moon', sub:'草丛里的合唱' },
  { id:'vinyl', name:'黑胶底噪', icon:'note', sub:'唱片的沙沙声' },
  { id:'fire', name:'壁炉劈啪', icon:'fire', sub:'木柴轻轻响' }
];
function mixVol(id){ return (mixVols[id] / 100) * (MIX_MAX[id] || 0.5); }
function buildBuffers(){
  var sr = actx.sampleRate;
  var len = sr * 2;
  noiseBuf = actx.createBuffer(1, len, sr);
  var d = noiseBuf.getChannelData(0);
  for(var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  var clen = sr * 4;
  crackleBuf = actx.createBuffer(1, clen, sr);
  var c = crackleBuf.getChannelData(0);
  for(var j = 0; j < clen; j++){
    if(Math.random() < 0.0009){
      var amp = (Math.random() * 0.8 + 0.2) * (Math.random() < 0.5 ? 1 : -1);
      for(var k = 0; k < 60 && j + k < clen; k++) c[j + k] += amp * Math.exp(-k / 8);
    }
  }
}
function ensureAudio(){
  if(!AudioCtor){ toast('这个浏览器还放不了环境音，换一个试试'); return null; }
  if(!actx){
    try { actx = new AudioCtor(); buildBuffers(); } catch(e){ toast('环境音没点着，再试一次'); return null; }
  }
  if(actx.state === 'suspended'){ try { actx.resume(); } catch(e){} }
  return actx;
}
function startMix(id){
  var ctx = ensureAudio();
  if(!ctx) return null;
  if(mixNodes[id]) return mixNodes[id];
  var node = { gain: ctx.createGain(), srcs: [] };
  node.gain.gain.value = 0;
  node.gain.connect(ctx.destination);
  var src, f, g, lfo, lfoG;
  if(id === 'rain'){
    src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 900;
    g = ctx.createBiquadFilter(); g.type = 'lowpass'; g.frequency.value = 7000;
    src.connect(f); f.connect(g); g.connect(node.gain);
    src.start(0); node.srcs.push(src);
  } else if(id === 'wind'){
    src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.6;
    g = ctx.createGain(); g.gain.value = 0.7;
    lfo = ctx.createOscillator(); lfo.frequency.value = 0.14;
    lfoG = ctx.createGain(); lfoG.gain.value = 260;
    lfo.connect(lfoG); lfoG.connect(f.frequency);
    src.connect(f); f.connect(g); g.connect(node.gain);
    src.start(0); lfo.start(0); node.srcs.push(src, lfo);
  } else if(id === 'cricket'){
    var carrier = ctx.createOscillator(); carrier.type = 'sine'; carrier.frequency.value = 3900;
    var am = ctx.createOscillator(); am.type = 'sawtooth'; am.frequency.value = 26;
    var amGain = ctx.createGain(); amGain.gain.value = 0.42;
    var vca = ctx.createGain(); vca.gain.value = 0.5;
    var lfo2 = ctx.createOscillator(); lfo2.type = 'sine'; lfo2.frequency.value = 0.22;
    var lfo2G = ctx.createGain(); lfo2G.gain.value = 0.38;
    am.connect(amGain); amGain.connect(vca.gain);
    lfo2.connect(lfo2G); lfo2G.connect(vca.gain);
    carrier.connect(vca); vca.connect(node.gain);
    carrier.start(0); am.start(0); lfo2.start(0);
    node.srcs.push(carrier, am, lfo2);
  } else if(id === 'vinyl'){
    src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 0.5;
    g = ctx.createGain(); g.gain.value = 0.5;
    src.connect(f); f.connect(g); g.connect(node.gain);
    var cr = ctx.createBufferSource(); cr.buffer = crackleBuf; cr.loop = true;
    var cg = ctx.createGain(); cg.gain.value = 2.2;
    cr.connect(cg); cg.connect(node.gain);
    src.start(0); cr.start(0); node.srcs.push(src, cr);
  } else if(id === 'fire'){
    src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520;
    g = ctx.createGain(); g.gain.value = 0.55;
    src.connect(f); f.connect(g); g.connect(node.gain);
    var cr2 = ctx.createBufferSource(); cr2.buffer = crackleBuf; cr2.loop = true; cr2.playbackRate.value = 0.8;
    var cg2 = ctx.createGain(); cg2.gain.value = 3.0;
    cr2.connect(cg2); cg2.connect(node.gain);
    src.start(0); cr2.start(0); node.srcs.push(src, cr2);
  }
  mixNodes[id] = node;
  node.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
  return node;
}
function applyMixGains(){
  if(!actx) return;
  Object.keys(mixNodes).forEach(function(id){
    var target = mixOn[id] ? mixVol(id) : 0;
    try {
      var g = mixNodes[id].gain.gain;
      g.cancelScheduledValues(actx.currentTime);
      g.setTargetAtTime(target, actx.currentTime, 0.12);
    } catch(e){}
  });
}
function toggleMix(id){
  mixOn[id] = !mixOn[id];
  if(mixOn[id]){ if(!startMix(id)){ mixOn[id] = false; } }
  applyMixGains();
  updateMixToggles();
}
function stopAllMix(){
  Object.keys(mixOn).forEach(function(id){ mixOn[id] = false; });
  applyMixGains();
  updateMixToggles();
}
function updateMixToggles(){
  $$('#mixer .mix-toggle').forEach(function(b){
    var id = b.getAttribute('data-mix');
    if(mixOn[id]) b.classList.add('on'); else b.classList.remove('on');
    b.setAttribute('aria-pressed', mixOn[id] ? 'true' : 'false');
  });
  try { syncStageMusic(); } catch(e){}
}
function setupMixer(){
  var box = $('#mixer');
  if(!box) return;
  clear(box);
  MIX_DEFS.forEach(function(def){
    var tog = el('button', { type:'button', class:'mix-toggle', 'aria-label': def.name + ' 开关', 'data-mix': def.id, 'aria-pressed': 'false' }, icon(def.icon));
    tog.addEventListener('click', function(){ toggleMix(def.id); });
    var name = el('div', { class:'mixer-name' }, [
      el('span', { text: def.name }),
      el('span', { class:'soft tiny', style:'font-weight:500', text: def.sub })
    ]);
    var range = el('input', { type:'range', min:'0', max:'100', step:'1', 'aria-label': def.name + ' 音量', 'data-mixvol': def.id });
    range.value = String(mixVols[def.id]);
    var val = el('span', { class:'mix-val', text: String(mixVols[def.id]) });
    range.addEventListener('input', function(){
      mixVols[def.id] = parseInt(range.value, 10) || 0;
      val.textContent = String(mixVols[def.id]);
      if(!mixOn[def.id] && mixVols[def.id] > 0){ mixOn[def.id] = true; startMix(def.id); }
      applyMixGains();
      updateMixToggles();
    });
    var main = el('div', { class:'mixer-main' }, [name, range]);
    box.appendChild(el('div', { class:'mixer-row' }, [tog, main, val]));
  });
  updateMixToggles();
}
var MIX_SUB_UNUSED = null;

/* ============================================================
   v5 · 真曲库 / 队列 / 播放引擎 / 歌词 / 本地音频
   ============================================================ */
var MUSIC_SERVER_KEY = 'yard.musicServer.v1';
var DEFAULT_MUSIC_SERVER = 'https://music.op.wiki';
var PLAYLIST_KEY = 'yard.playlist.v1';
var LOCAL_AUDIO_DB = 'couple-yard-audio';
var LOCAL_AUDIO_STORE = 'files';
var LOCAL_AUDIO_MAX = 25 * 1024 * 1024;
var MUSIC_TIMEOUT = 8000;

var SRC_LABEL = { mhub:'mhub 曲库', itunes:'iTunes 30s 试听', local:'本地音频' };
var TRACK_LABEL = { mhub:'完整版 · mhub 曲库', itunes:'30s 试听 · iTunes', local:'本地音频 · 完整版', openmusic:'完整版 · QQ音乐' };

/* ---- v7.1 · 四平台聚合：Apple Music / 网易云 / B站 / YouTube（都已实测能放整首） ---- */
var PLATFORM_ORDER = ['applemusic', 'netease', 'bilibili', 'youtubemusic'];
var PLATFORM_DEFS = {
  applemusic: { label:'Apple Music', short:'Apple', tone:'apple' },
  netease:    { label:'网易云',       short:'网易云', tone:'netease' },
  bilibili:   { label:'B站',          short:'B站',   tone:'bili' },
  youtubemusic: { label:'YouTube',    short:'YouTube', tone:'yt' }
};
var SEARCH_PLATFORMS = [
  { id:'all', label:'全部' },
  { id:'applemusic', label:'Apple Music' },
  { id:'netease', label:'网易云' },
  { id:'bilibili', label:'B站' },
  { id:'youtubemusic', label:'YouTube' }
];
/* v10 · QQ音乐（OpenMusic 只读代理）：只在真后端模式且代理已配好 Cookie 时出现 */
PLATFORM_DEFS.openmusic = { label:'QQ音乐', short:'QQ', tone:'qq' };
var OM_PLATFORM = { id:'openmusic', label:'QQ音乐' };
var omState = { checked:false, ready:false, down:false };
function omReady(){ return !S.local && omState.ready && !omState.down; }
function omApi(path){ return 'api/openmusic/' + path; }
function omDown(){
  omState.down = true; omState.ready = false;
  if(searchState.platform === 'openmusic'){ searchState.platform = 'all'; try { saveSearchPlatform('all'); } catch(e){} }
  try { renderPlatformBar(); } catch(e){}
}
var omTries = 0;
function omCheck(){
  if(omState.checked || omState.down) return;
  if(S.local === true) return;
  /* GitHub Pages / 静态直开：没有后端代理，不探测、不发任何请求 */
  if(window.location.protocol === 'file:' || /github\.io$/i.test(window.location.hostname) || window.location.pathname.indexOf('/couple/') === 0) return;
  if(S.local !== false){ if(omTries++ < 5) setTimeout(omCheck, 700); return; }
  omState.checked = true;
  try {
    fetch('api/openmusic/health', { cache:'no-store' }).then(function(r){ return r.json(); }).then(function(j){
      omState.ready = !!(j && j.ok && j.ready);
      renderPlatformBar();
      if(searchState.platform === 'openmusic' && !omState.ready){ searchState.platform = 'all'; saveSearchPlatform('all'); renderPlatformBar(); }
    }).catch(function(){ omState.ready = false; });
  } catch(e){}
}
function mapOpenMusic(x){
  if(!x || typeof x !== 'object') return null;
  var id = mClean(x.id !== undefined ? x.id : (x.songId !== undefined ? x.songId : (x.mid !== undefined ? x.mid : '')), 40);
  if(!id && typeof x.url === 'string'){
    var mm = /[?&]id=([^&]+)/.exec(x.url);
    if(mm){ try { id = mClean(decodeURIComponent(mm[1]), 40); } catch(e){ id = mClean(mm[1], 40); } }
  }
  var title = mClean(x.name || x.title, 80);
  if(!id || !title) return null;
  var ar = x.artist !== undefined ? x.artist : x.author;
  var artist = Array.isArray(ar) ? ar.map(function(a){ return (a && a.name) || a; }).join(' / ') : mClean(ar, 60);
  var pic = x.pic || x.cover || '';
  var d = Number(x.duration) || 0;
  if(d > 1000) d = d / 1000;
  return {
    key: 'om:qq:' + id, source:'openmusic', platform:'openmusic', trackId:id,
    title: title, artist: artist || '未知歌手', cover: mHttpUrl(pic, 400),
    query: title + ' ' + (artist || ''), duration: Math.max(0, Math.round(d))
  };
}
function searchOpenMusic(q, limit){
  return fetch(omApi('meting?server=tencent&type=search&id=' + encodeURIComponent(q)), { cache:'no-store' }).then(function(r){
    return r.text();
  }).then(function(t){
    var j = null;
    try { j = JSON.parse(t); } catch(e){}
    if(j && j.reason === 'need_cookie'){ omDown(); return { platform:'openmusic', ok:false, tracks:[], error:'need_cookie' }; }
    if(!Array.isArray(j)) return { platform:'openmusic', ok:false, tracks:[], error:'bad shape' };
    var out = [], seen = {};
    j.forEach(function(x){ var tk = mapOpenMusic(x); if(tk && !seen[tk.key]){ seen[tk.key] = 1; out.push(tk); } });
    return { platform:'openmusic', ok:true, tracks: out.slice(0, limit || 15) };
  }, function(){ return { platform:'openmusic', ok:false, tracks:[], error:'net' }; });
}
function resolveOpenMusic(track){
  var url = omApi('meting?server=tencent&type=url&id=' + encodeURIComponent(track.trackId));
  return fetch(url, { cache:'no-store', headers:{ 'Accept':'application/json' } }).then(function(r){
    if(!r.ok) throw new Error('om http ' + r.status);
    return r.text();
  }).then(function(txt){
    txt = String(txt || '').trim();
    var out = '';
    if(txt.charAt(0) === '{'){
      var j = null; try { j = JSON.parse(txt); } catch(e){}
      if(j && j.reason === 'need_cookie'){ omDown(); var ex = new Error('need_cookie'); ex.code = 'unplayable'; throw ex; }
      out = (j && (j.url || (j.data && j.data.url))) || '';
    } else if(/^https?:\/\//i.test(txt)){ out = txt; }
    out = mHttpUrl(out, 1200);
    if(!out){ var e2 = new Error('no audio url'); e2.code = 'unplayable'; throw e2; }
    return { src: out, label: TRACK_LABEL.openmusic, cover: track.cover || '' };
  });
}
function normPlatform(p){
  p = mClean(p, 20).toLowerCase();
  if(p === 'youtube' || p === 'ytmusic' || p === 'youtube-music') p = 'youtubemusic';
  return PLATFORM_DEFS[p] ? p : '';
}
function platformLabel(p){
  var d = PLATFORM_DEFS[normPlatform(p)];
  return d ? d.label : 'mhub 曲库';
}
function platformShort(p){
  var d = PLATFORM_DEFS[normPlatform(p)];
  return d ? d.short : '曲库';
}
function platformTone(p){
  var d = PLATFORM_DEFS[normPlatform(p)];
  return d ? d.tone : 'mhub';
}
function mhubTrackLabel(track){
  return '完整版 · ' + platformLabel(track && track.platform);
}
/* 某平台若实测播不出（400/500/超时），本次会话 10 分钟内把它排到聚合结果后面并诚实提示降级 */
var platPlayFail = {};
function markPlatFail(p){
  p = normPlatform(p);
  if(p) platPlayFail[p] = Date.now();
}
function platformDegraded(p){
  p = normPlatform(p);
  return !!(p && platPlayFail[p] && (Date.now() - platPlayFail[p]) < 10 * 60 * 1000);
}
var ITUNES_RECO_TERMS = [
  '周杰伦 晴天', '孙燕姿 遇见', '毛不易 消愁', '房东的猫 云烟成雨', '陈奕迅 十年',
  '林俊杰 江南', '邓紫棋 光年之外', '五月天 后来的我们', '治愈 钢琴 纯音乐',
  '王心凌 爱你', '周杰伦 告白气球', '夜空中最亮的星'
];
var MODE_DEFS = [
  { id:'loop', label:'列表循环', icon:'repeat' },
  { id:'one', label:'单曲循环', icon:'repeat' },
  { id:'shuffle', label:'随机播放', icon:'shuffle' }
];

function mClean(v, max){
  if(v === null || v === undefined) return '';
  var s = String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim();
  if(max && s.length > max) s = s.slice(0, max);
  return s;
}
function mHttpUrl(s, max){
  s = String(s === null || s === undefined ? '' : s).trim();
  if(!s || s.length > (max || 500)) return '';
  if(!/^https?:\/\//i.test(s)) return '';
  try {
    var u = new URL(s);
    if(u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.href;
  } catch(e){ return ''; }
}
function normalizeServer(s){
  s = String(s || '').trim();
  if(!s || s.length > 200 || /\s/.test(s)) return '';
  if(!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try {
    var u = new URL(s);
    if(u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return (u.origin + u.pathname).replace(/\/+$/, '');
  } catch(e){ return ''; }
}
function loadServerBase(){
  var raw = '';
  try { raw = safeStorage.get(MUSIC_SERVER_KEY); } catch(e){ raw = ''; }
  var u = raw ? normalizeServer(raw) : '';
  return u || DEFAULT_MUSIC_SERVER;
}
function absUrl(base, p){
  p = String(p || '').trim();
  if(!p) return '';
  if(/^https?:\/\//i.test(p)) return p;
  try { return new URL(p, base + '/').href; } catch(e){ return ''; }
}

/* ---- timed JSON fetch: 8s 超时，失败/畸形 JSON 都返回 rejected Promise ---- */
function fetchJSON(url, opts, timeoutMs){
  timeoutMs = timeoutMs || MUSIC_TIMEOUT;
  var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  var timedOut = false;
  var timer = setTimeout(function(){
    timedOut = true;
    if(ctrl){ try { ctrl.abort(); } catch(e){} }
  }, timeoutMs);
  var o = {};
  if(opts){ for(var k in opts) o[k] = opts[k]; }
  if(ctrl) o.signal = ctrl.signal;
  o.cache = 'no-store';
  return fetch(url, o).then(function(r){
    clearTimeout(timer);
    if(!r.ok){
      var e = new Error('HTTP ' + r.status);
      e.status = r.status;
      throw e;
    }
    return r.text();
  }, function(){
    clearTimeout(timer);
    var e = new Error(timedOut ? 'timeout' : 'network');
    e.status = 0;
    throw e;
  }).then(function(txt){
    if(typeof txt !== 'string') return txt;
    try { return JSON.parse(txt); }
    catch(e){ var err = new Error('bad json'); err.status = -1; throw err; }
  });
}

/* ---- music server (mhub) health memory: failure cools down 60s before retry ---- */
var serverState = { downUntil: 0, lastFailAt: 0 };
function serverUsable(){ return Date.now() >= serverState.downUntil; }
function markServerUp(){ serverState.downUntil = 0; }
function markServerDown(ms){
  serverState.lastFailAt = Date.now();
  serverState.downUntil = Date.now() + (ms || 60000);
}

/* ---- source mappers ---- */
function mapMhubTrack(x, hintPlatform){
  if(!x || typeof x !== 'object') return null;
  var id = mClean(x.id !== undefined ? x.id : x.track_id, 40);
  if(!id) return null;
  var title = mClean(x.song || x.title, 80);
  if(!title) return null;
  var platform = normPlatform(x.platform) || normPlatform(hintPlatform) || mClean(x.platform, 20).toLowerCase() || 'applemusic';
  if(!/^[a-z0-9_-]{2,20}$/i.test(platform)) platform = 'applemusic';
  var artist = mClean(x.singer || x.artist, 60) || '未知歌手';
  return {
    key: 'mhub:' + platform + ':' + id,
    source: 'mhub', platform: platform, trackId: id,
    title: title, artist: artist,
    cover: mHttpUrl(x.cover, 400),
    previewUrl: '',
    query: title + ' ' + artist
  };
}
function upgradeArtwork(u){
  if(!u) return '';
  return u.replace(/\/\d+x\d+(?:bb|cc|sr|sc)?\.(jpg|jpeg|png|webp)(\?.*)?$/i, '/600x600bb.jpg');
}
function mapItunes(j){
  if(!j || !Array.isArray(j.results)) return [];
  var out = [], seen = {};
  j.results.forEach(function(r){
    if(!r || typeof r !== 'object') return;
    var id = String(r.trackId || '');
    if(!id) return;
    var preview = mHttpUrl(r.previewUrl, 500);
    if(!preview) return;
    var title = mClean(r.trackName, 80);
    if(!title) return;
    var key = 'itunes:' + id;
    if(seen[key]) return;
    seen[key] = 1;
    out.push({
      key: key, source: 'itunes', platform: 'itunes', trackId: id,
      title: title, artist: mClean(r.artistName, 60) || '未知歌手',
      cover: upgradeArtwork(mHttpUrl(r.artworkUrl100, 400)),
      previewUrl: preview,
      duration: isFinite(Number(r.trackTimeMillis)) ? Math.round(Number(r.trackTimeMillis) / 1000) : 30,
      album: mClean(r.collectionName, 60)
    });
  });
  return out;
}
function itunesUrl(term, limit, country){
  return 'https://itunes.apple.com/search?term=' + encodeURIComponent(term) +
    '&entity=song&limit=' + (limit || 15) + (country ? ('&country=' + encodeURIComponent(country)) : '');
}
var jsonpSeq = 0;
function itunesJsonp(url, timeoutMs){
  return new Promise(function(resolve, reject){
    var cb = '__yardItunesCb' + (++jsonpSeq);
    var script = document.createElement('script');
    var done = false;
    var timer = setTimeout(function(){ finish(null); }, timeoutMs || 8000);
    function finish(data){
      if(done) return;
      done = true;
      clearTimeout(timer);
      try { delete window[cb]; } catch(e){ window[cb] = undefined; }
      if(script.parentNode) script.parentNode.removeChild(script);
      if(data) resolve(data); else reject(new Error('itunes jsonp timeout'));
    }
    window[cb] = function(data){ finish(data); };
    script.src = url + (url.indexOf('?') >= 0 ? '&' : '?') + 'callback=' + cb;
    script.onerror = function(){ finish(null); };
    document.head.appendChild(script);
  });
}
/* 先按 brief 用 country=CN 搜；CN 店铺搜空时再退回默认店铺，保证回退永远有歌 */
function fetchItunes(term, limit){
  term = mClean(term, 80);
  if(!term) return Promise.resolve([]);
  return fetchJSON(itunesUrl(term, limit, 'CN'), null, MUSIC_TIMEOUT).then(function(j){
    var list = mapItunes(j);
    if(list.length) return list;
    return fetchJSON(itunesUrl(term, limit, ''), null, MUSIC_TIMEOUT).then(mapItunes, function(){ return []; });
  }, function(){
    return itunesJsonp(itunesUrl(term, limit, ''), MUSIC_TIMEOUT).then(mapItunes, function(){ return []; });
  });
}

/* ---- 降级到 iTunes 时，把 B站 那种「【无损】｜《晴天》- 周杰伦」长标题洗成能搜到的关键词 ---- */
function itunesFallbackTerms(track){
  var title = mClean(track && track.title, 80);
  var artist = mClean(track && track.artist, 60);
  var terms = [];
  var m = /《([^》]{1,40})》/.exec(title);
  var core = m ? m[1] : title.replace(/[【\[（(][^】\]）)]*[】\]）)]/g, ' ').replace(/[｜|].*$/, '');
  core = mClean(core.replace(/[·•_\-–—~～'"“”‘’!！?？]/g, ' '), 60);
  if(m) terms.push(core);
  if(core && artist) terms.push(mClean(core + ' ' + artist, 80));
  if(core && core !== title) terms.push(mClean(core + ' ' + artist, 80));
  terms.push(mClean(title + ' ' + artist, 80));
  var seen = {}, out = [];
  terms.forEach(function(t){ if(t && !seen[t]){ seen[t] = 1; out.push(t); } });
  return out;
}
function fetchItunesFallback(track, tries){
  var terms = itunesFallbackTerms(track).slice(0, tries || 3);
  var chain = Promise.resolve(null);
  terms.forEach(function(term){
    chain = chain.then(function(found){
      if(found) return found;
      return fetchItunes(term, 3).then(function(list){
        var hit = null;
        list.forEach(function(x){ if(!hit && x && x.previewUrl) hit = x; });
        return hit;
      }, function(){ return null; });
    });
  });
  return chain;
}

/* ---- search (v7.1 四平台聚合) ----
   · 单平台搜索：超时 8s（MUSIC_TIMEOUT），失败或 0 条→ iTunes 30s 兜底
   · 全部：四平台并发，互不拖累；按 platform:id 去重；轮转交错排（第一屏就能看到四家徽章）；
     总结果 <3 条再拿 iTunes 补足；全都失败才整体回退 iTunes
   · 曾实测播不出的平台排到后面（platformDegraded），绝不骗用户说能放 */
function dedupByPlatId(list){
  var seen = {}, out = [];
  (list || []).forEach(function(t){
    if(!t) return;
    var id = t.source === 'mhub' ? ('mhub:' + t.platform + ':' + t.trackId) : t.key;
    if(seen[id]) return;
    seen[id] = 1;
    out.push(t);
  });
  return out;
}
function searchMhubPlatform(q, platform, limit){
  var url = loadServerBase() + '/api/v1/search?platform=' + encodeURIComponent(platform) +
    '&q=' + encodeURIComponent(q) + '&limit=' + (limit || 15);
  return fetchJSON(url, null, MUSIC_TIMEOUT).then(function(j){
    if(!Array.isArray(j)) throw new Error('bad search shape');
    var tracks = [];
    j.forEach(function(x){
      var t = mapMhubTrack(x, platform);
      if(!t) return;
      /* 搜索结果属于这次请求的平台，标清楚（即使接口没回 platform 字段） */
      if(!normPlatform(x && x.platform)) t.platform = platform;
      t.key = 'mhub:' + t.platform + ':' + t.trackId;
      tracks.push(t);
    });
    /* 统一用 mhub 自家的封面代理（https + CORS）：网易云原封面是 http，在 https 线上会被浏览器当混合内容拦掉 */
    tracks.forEach(function(t){
      var proxy = mhubCoverUrl(platform, t.trackId);
      if(proxy){ t.coverFallback = (t.cover && /^https:\/\//i.test(t.cover)) ? t.cover : ''; t.cover = proxy; }
    });
    return { platform: platform, ok: true, status: 200, tracks: dedupByPlatId(tracks) };
  }, function(err){
    return { platform: platform, ok: false, status: (err && err.status) || 0, error: (err && err.message) || 'search failed', tracks: [] };
  });
}
function interleavePlatforms(per){
  var lists = PLATFORM_ORDER.map(function(p){ return (per[p] || []).slice(); });
  var out = [], added = true;
  while(added){
    added = false;
    for(var i = 0; i < lists.length; i++){
      if(lists[i].length){ out.push(lists[i].shift()); added = true; }
    }
  }
  out = dedupByPlatId(out);
  /* 播不出的平台排到后面，不让它挡在默认结果最前面 */
  var good = [], bad = [];
  out.forEach(function(t){ (platformDegraded(t.platform) ? bad : good).push(t); });
  return good.concat(bad);
}
function mhubCoverUrl(platform, id){
  platform = normPlatform(platform);
  id = mClean(id, 40);
  if(!platform || !id) return '';
  return loadServerBase() + '/api/v1/playbacks/' + encodeURIComponent(platform + '--' + id + '--high') + '/cover';
}
function groupStats(results){
  return PLATFORM_ORDER.map(function(p){
    var r = null;
    results.forEach(function(x){ if(x.platform === p) r = x; });
    return { platform: p, ok: !!(r && r.ok), count: r ? r.tracks.length : 0, status: r ? r.status : 0 };
  });
}
function itunesOnlyResult(q, failed, serverDown, error){
  return fetchItunes(q, 15).then(function(list){
    if(list.length) return { source: 'itunes', tracks: list, groups: [], failed: failed || [], itunesFallback: true, serverDown: !!serverDown };
    return { source: '', tracks: [], groups: [], failed: failed || [], itunesFallback: false, serverDown: !!serverDown, error: error || ('没找到《' + q + '》，换个歌名或平台试试') };
  });
}
function searchAllPlatforms(q){
  var jobs = PLATFORM_ORDER.map(function(p){ return searchMhubPlatform(q, p, 15); });
  return Promise.all(jobs).then(function(results){
    var groups = groupStats(results);
    var failed = groups.filter(function(g){ return !g.ok; }).map(function(g){ return g.platform; });
    var per = {};
    results.forEach(function(r){ per[r.platform] = r.tracks; });
    var tracks = interleavePlatforms(per);
    if(tracks.length) markServerUp();
    else {
      /* 全挂/全空：只有真·网络/限流问题才冷却整个 mhub，免得一个平台的小毛病拖累所有平台 */
      var allNet = results.every(function(r){ return !r.ok && (r.status === 0 || r.status === 429); });
      if(allNet){
        var any429 = results.some(function(r){ return r.status === 429; });
        markServerDown(any429 ? 15000 : 60000);
      }
      return itunesOnlyResult(q, failed, allNet, PLATFORM_ORDER.length + ' 个平台这会儿都没接上，已换成 iTunes 30 秒试听').then(function(res){
        res.groups = groups;
        return res;
      });
    }
    var base = { source: 'mhub', tracks: tracks, groups: groups, failed: failed, itunesFallback: false };
    if(tracks.length >= 3) return base;
    /* 不够 3 条：再去 iTunes 补几首 30 秒试听，凑够一屏 */
    return fetchItunes(q, 6).then(function(list){
      var have = {};
      tracks.forEach(function(t){ have[t.key] = 1; });
      var extra = list.filter(function(t){ return !have[t.key]; }).slice(0, Math.max(0, 3 - tracks.length));
      if(!extra.length) return base;
      return { source: 'mhub', tracks: tracks.concat(extra), groups: groups, failed: failed, itunesFallback: true, extraItunes: extra.length };
    }, function(){ return base; });
  });
}
function searchSinglePlatform(q, platform){
  return searchMhubPlatform(q, platform, 15).then(function(r){
    if(r.ok && r.tracks.length){
      markServerUp();
      var tracks = dedupByPlatId(r.tracks);
      var good = [], bad = [];
      tracks.forEach(function(t){ (platformDegraded(t.platform) ? bad : good).push(t); });
      return { source: 'mhub', tracks: good.concat(bad), groups: [{ platform: platform, ok: true, count: tracks.length }], failed: [], itunesFallback: false };
    }
    if(r.status === 0 || r.status === 429) markServerDown(r.status === 429 ? 15000 : 60000);
    return itunesOnlyResult(q, [platform], false, '「' + platformLabel(platform) + '」这会儿没接上或没搜到《' + q + '》，已换成 iTunes 30 秒试听').then(function(res){
      res.groups = [{ platform: platform, ok: false, count: 0 }];
      if(res.source === 'itunes') res.singleFallback = true;
      return res;
    });
  });
}
function searchTracks(q, platform){
  q = mClean(q, 60);
  platform = (platform === 'all' || !platform) ? 'all' : (normPlatform(platform) || 'all');
  if(!q) return Promise.resolve({ source: '', tracks: [], groups: [], failed: [] });
  if(platform === 'openmusic'){
    if(!omReady()) return searchAllPlatforms(q);
    return searchOpenMusic(q, 15).then(function(r){
      if(r.ok && r.tracks.length) return { source:'openmusic', tracks:r.tracks, groups:[{ platform:'openmusic', ok:true, count:r.tracks.length }], failed:[], itunesFallback:false };
      return itunesOnlyResult(q, ['openmusic'], true, 'QQ音乐没接上，已换 iTunes 30s 试听').then(function(res){
        res.groups = [{ platform:'openmusic', ok:false, count:0 }];
        if(res.source === 'itunes') res.singleFallback = true;
        return res;
      });
    });
  }
  if(!serverUsable()){
    return itunesOnlyResult(q, platform === 'all' ? PLATFORM_ORDER.slice() : [platform], true, '');
  }
  if(platform !== 'all') return searchSinglePlatform(q, platform);
  return searchAllPlatforms(q).then(function(res){
    if(!omReady()) return res;
    return searchOpenMusic(q, 12).then(function(om){
      if(!om.ok || !om.tracks.length){ if(!om.ok && om.error === 'need_cookie') omDown(); return res; }
      var a = res.tracks || [], merged = [], i = 0, j = 0;
      while(i < a.length || j < om.tracks.length){
        if(i < a.length) merged.push(a[i++]);
        if(j < om.tracks.length) merged.push(om.tracks[j++]);
      }
      res.tracks = dedupByPlatId(merged);
      res.groups = (res.groups || []).concat([{ platform:'openmusic', ok:true, count:om.tracks.length }]);
      return res;
    });
  });
}

/* ---- recommendations / 换一批 ---- */
function recoFromItunes(){
  var pool = ITUNES_RECO_TERMS.slice();
  for(var i = pool.length - 1; i > 0; i--){
    var j = Math.floor(Math.random() * (i + 1));
    var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
  }
  var terms = pool.slice(0, 3);
  return Promise.all(terms.map(function(t){ return fetchItunes(t, 3).catch(function(){ return []; }); })).then(function(lists){
    var out = [], seen = {};
    lists.forEach(function(list){
      list.forEach(function(t){
        if(!seen[t.key] && out.length < 8){ seen[t.key] = 1; out.push(t); }
      });
    });
    return { source: 'itunes', tracks: out };
  });
}
var recoState = { tracks: [], all: [], source: '', loading: false, seq: 0, batch: 0, error: '' };
function loadReco(force){
  var seq = ++recoState.seq;
  recoState.loading = true;
  if(force) recoState.error = '';
  renderReco();
  var task;
  if(serverUsable()){
    var url = loadServerBase() + '/api/v1/recommendations/home?platform=applemusic&limit=12' + (force ? '&refresh=true' : '');
    task = fetchJSON(url, null, MUSIC_TIMEOUT).then(function(j){
      var arr = j && Array.isArray(j.tracks) ? j.tracks : null;
      if(!arr) throw new Error('bad reco shape');
      markServerUp();
      var tracks = arr.map(mapMhubTrack).filter(Boolean).slice(0, 12);
      if(!tracks.length) throw new Error('empty reco');
      return { source: 'mhub', tracks: tracks };
    }).catch(function(err){
      if(err && err.status === 429) markServerDown(15000);
      else markServerDown(60000);
      return recoFromItunes();
    });
  } else {
    task = recoFromItunes();
  }
  return task.then(function(res){
    if(seq !== recoState.seq) return;
    recoState.loading = false;
    recoState.source = res.source;
    recoState.all = res.tracks;
    recoState.batch = force ? recoState.batch + 1 : 0;
    var list = res.tracks.slice();
    if(force && list.length > 3){
      var rot = (recoState.batch * 3) % list.length;
      list = list.slice(rot).concat(list.slice(0, rot));
    }
    recoState.tracks = list.slice(0, 5);
    if(!recoState.tracks.length) recoState.error = '直接搜歌名试试';
    renderReco();
  }).catch(function(){
    if(seq !== recoState.seq) return;
    recoState.loading = false;
    recoState.tracks = [];
    recoState.error = '连不上音源';
    renderReco();
  });
}

/* ---- IndexedDB: 本地音频完整版 (couple-yard-audio) ---- */
var idbPromise = null;
var idbRef = null;
function openAudioDB(){
  if(idbPromise) return idbPromise;
  idbPromise = new Promise(function(resolve, reject){
    if(!window.indexedDB){ reject(new Error('no indexedDB')); return; }
    var req;
    try { req = indexedDB.open(LOCAL_AUDIO_DB, 1); } catch(e){ reject(e); return; }
    req.onupgradeneeded = function(){
      var db = req.result;
      if(!db.objectStoreNames.contains(LOCAL_AUDIO_STORE)) db.createObjectStore(LOCAL_AUDIO_STORE, { keyPath: 'id' });
    };
    req.onsuccess = function(){ idbRef = req.result; resolve(req.result); };
    req.onerror = function(){ reject(req.error || new Error('idb open')); };
    req.onblocked = function(){ reject(new Error('idb blocked')); };
  }).catch(function(err){ idbPromise = null; throw err; });
  return idbPromise;
}
function idbPut(rec){
  return openAudioDB().then(function(db){
    return new Promise(function(resolve, reject){
      var tx;
      try { tx = db.transaction(LOCAL_AUDIO_STORE, 'readwrite'); } catch(e){ reject(e); return; }
      try { tx.objectStore(LOCAL_AUDIO_STORE).put(rec); } catch(e){ reject(e); return; }
      tx.oncomplete = function(){ resolve(true); };
      tx.onerror = function(){ reject(tx.error || new Error('idb write')); };
      tx.onabort = function(){ reject(tx.error || new Error('idb quota')); };
    });
  });
}
function idbGet(id){
  return openAudioDB().then(function(db){
    return new Promise(function(resolve, reject){
      var tx;
      try { tx = db.transaction(LOCAL_AUDIO_STORE, 'readonly'); } catch(e){ reject(e); return; }
      var req;
      try { req = tx.objectStore(LOCAL_AUDIO_STORE).get(id); } catch(e){ reject(e); return; }
      req.onsuccess = function(){ resolve(req.result || null); };
      req.onerror = function(){ reject(req.error || new Error('idb read')); };
    });
  });
}
function idbDel(id){
  return openAudioDB().then(function(db){
    return new Promise(function(resolve, reject){
      var tx;
      try { tx = db.transaction(LOCAL_AUDIO_STORE, 'readwrite'); } catch(e){ reject(e); return; }
      try { tx.objectStore(LOCAL_AUDIO_STORE).delete(id); } catch(e){ reject(e); return; }
      tx.oncomplete = function(){ resolve(true); };
      tx.onerror = function(){ reject(tx.error || new Error('idb delete')); };
    });
  });
}
var localBlobUrls = {};
function localAudioUrl(localId){
  if(localBlobUrls[localId]) return Promise.resolve(localBlobUrls[localId]);
  return idbGet(localId).then(function(rec){
    if(!rec || !rec.blob) return '';
    var url = URL.createObjectURL(rec.blob);
    localBlobUrls[localId] = url;
    return url;
  }).catch(function(){ return ''; });
}
function releaseLocalUrl(localId){
  if(!localId) return;
  var url = localBlobUrls[localId];
  if(url){ try { URL.revokeObjectURL(url); } catch(e){} delete localBlobUrls[localId]; }
  delete srcCache['local:' + localId];
}

/* ---- queue state + persistence (yard.playlist.v1) ---- */
var queue = { items: [], cur: -1, mode: 'loop' };
var queueUid = 0;
function sanitizeTrack(x){
  if(!x || typeof x !== 'object') return null;
  var source = (x.source === 'mhub' || x.source === 'itunes' || x.source === 'local' || x.source === 'openmusic') ? x.source : '';
  if(!source) return null;
  var title = mClean(x.title, 80);
  if(!title) return null;
  var t = {
    uid: mClean(x.uid, 60) || ('q' + Date.now().toString(36) + (++queueUid)),
    source: source,
    key: '',
    title: title,
    artist: mClean(x.artist, 60) || '未知歌手',
    cover: mHttpUrl(x.cover, 400),
    platform: (source === 'mhub' ? (normPlatform(x.platform) || (/^[a-z0-9_-]{2,20}$/i.test(mClean(x.platform, 20)) ? mClean(x.platform, 20).toLowerCase() : 'applemusic')) : (source === 'openmusic' ? 'openmusic' : (source === 'itunes' ? 'itunes' : ''))),
    trackId: mClean(x.trackId, 40),
    previewUrl: mHttpUrl(x.previewUrl, 500),
    localId: mClean(x.localId, 60),
    wallId: (x.wallId !== undefined && x.wallId !== null && x.wallId !== '') ? x.wallId : null,
    wallFallback: mHttpUrl(x.wallFallback, 500),
    duration: isFinite(Number(x.duration)) ? Math.max(0, Math.round(Number(x.duration))) : 0
  };
  if(source === 'mhub') t.key = 'mhub:' + t.platform + ':' + t.trackId;
  else if(source === 'openmusic') t.key = 'om:qq:' + t.trackId;
  else if(source === 'itunes') t.key = 'itunes:' + t.trackId;
  else if(source === 'local') t.key = 'local:' + t.localId;
  if(source === 'mhub' && !t.trackId) return null;
  if(source === 'openmusic' && !/^[A-Za-z0-9_-]{1,40}$/.test(t.trackId)) return null;
  if(source === 'itunes' && (!t.trackId || !t.previewUrl)) return null;
  if(source === 'local' && !t.localId) return null;
  return t;
}
function loadQueue(){
  var q = { items: [], cur: -1, mode: 'loop' };
  var r = null;
  try { r = safeStorage.getJSON(PLAYLIST_KEY, null); } catch(e){ r = null; }
  if(r && r.ok && r.val && typeof r.val === 'object' && Array.isArray(r.val.items)){
    var seen = {};
    r.val.items.slice(0, 80).forEach(function(it){
      var t = sanitizeTrack(it);
      if(t && !seen[t.key]){ seen[t.key] = 1; q.items.push(t); }
    });
    var c = parseInt(r.val.cur, 10);
    q.cur = (isFinite(c) && c >= 0 && c < q.items.length) ? c : (q.items.length ? 0 : -1);
    q.mode = (r.val.mode === 'loop' || r.val.mode === 'one' || r.val.mode === 'shuffle') ? r.val.mode : 'loop';
  }
  return q;
}
function persistQueue(){
  try { safeStorage.setJSON(PLAYLIST_KEY, { v: 1, items: queue.items, cur: queue.cur, mode: queue.mode }); } catch(e){}
}
function saveQueue(){
  persistQueue();
  try { cloudPush('music_queue', { v: 1, items: queue.items, cur: queue.cur, mode: queue.mode }); } catch(e){}
}
function currentTrack(){
  if(queue.cur >= 0 && queue.cur < queue.items.length) return queue.items[queue.cur];
  return null;
}
function currentSong(){
  var t = currentTrack();
  if(t){
    if(t.wallId !== null && t.wallId !== undefined){
      var list = (S.data && S.data.music && S.data.music.songs) || [];
      var w = null;
      list.forEach(function(x){ if(x.id === t.wallId) w = x; });
      if(w) return w;
    }
    return { id: 'q:' + t.key, title: t.title, artist: t.artist || '', qtrack: t };
  }
  return null;
}
function queueAdd(track){
  if(!track) return -1;
  var exist = -1;
  queue.items.forEach(function(it, i){ if(it.key === track.key) exist = i; });
  if(exist >= 0) return exist;
  var t = sanitizeTrack(track);
  if(!t) return -1;
  if(track.uid) t.uid = mClean(track.uid, 60);
  else t.uid = 'q' + Date.now().toString(36) + (++queueUid);
  queue.items.push(t);
  if(queue.items.length > 80){
    var cut = queue.items.length - 80;
    queue.items.splice(0, cut);
    if(queue.cur >= 0) queue.cur = Math.max(0, queue.cur - cut);
    if(queue.cur < 0) queue.cur = 0;
  }
  if(queue.cur < 0) queue.cur = queue.items.length - 1;
  saveQueue();
  renderQueue();
  return queue.items.length - 1;
}
function queueInsertNext(track){
  if(!track || !track.key) return -1;
  var exist = -1;
  queue.items.forEach(function(it, i){ if(it.key === track.key) exist = i; });
  if(exist >= 0){
    var item = queue.items.splice(exist, 1)[0];
    if(exist < queue.cur) queue.cur--;
    var ins0 = queue.cur >= 0 ? queue.cur + 1 : 0;
    if(ins0 > queue.items.length) ins0 = queue.items.length;
    queue.items.splice(ins0, 0, item);
    saveQueue();
    return ins0;
  }
  var t = sanitizeTrack(track);
  if(!t) return -1;
  t.uid = track.uid || ('q' + Date.now().toString(36) + (++queueUid));
  var ins = queue.cur >= 0 ? queue.cur + 1 : 0;
  if(ins > queue.items.length) ins = queue.items.length;
  queue.items.splice(ins, 0, t);
  if(queue.cur < 0) queue.cur = ins;
  saveQueue();
  return ins;
}
function queueMove(idx, dir){
  var j = idx + dir;
  if(idx < 0 || j < 0 || idx >= queue.items.length || j >= queue.items.length) return;
  var tmp = queue.items[idx];
  queue.items[idx] = queue.items[j];
  queue.items[j] = tmp;
  if(queue.cur === idx) queue.cur = j;
  else if(queue.cur === j) queue.cur = idx;
  saveQueue();
}

/* ---- playable source resolution ---- */
var srcCache = {};

function playTrackNow(track){
  if(!track || !track.key) return;
  var idx = -1;
  queue.items.forEach(function(it, i){ if(it.key === track.key) idx = i; });
  if(idx < 0) idx = queueAdd(track);
  else if(track.wallId !== undefined && track.wallId !== null){
    queue.items[idx].wallId = track.wallId;
    if(track.wallFallback && !queue.items[idx].wallFallback) queue.items[idx].wallFallback = track.wallFallback;
    saveQueue();
  }
  if(idx < 0){ toast('没排进队列，再试一次'); return; }
  queue.cur = idx;
  playTrackAt(idx);
}

function pbInfo(base, wrapper, pb){
  var audioPath = pb.audio_url || (wrapper && wrapper.audio_url) || '';
  var coverPath = pb.cover_url || (wrapper && wrapper.cover_url) || '';
  var lyrPath = pb.lyrics_url || (wrapper && wrapper.lyrics_url) || '';
  return {
    id: String(pb.id || ''),
    src: absUrl(base, audioPath),
    cover: absUrl(base, coverPath),
    lyricsUrl: absUrl(base, lyrPath),
    title: mClean(pb.title, 80),
    artist: mClean(pb.artist, 60),
    duration: Number(pb.duration) || 0,
    status: pb.status || ''
  };
}
function pollPlayback(base, id, seed){
  var deadline = Date.now() + 14000;
  function once(){
    if(Date.now() > deadline) return Promise.reject(new Error('playback timeout'));
    return fetchJSON(base + '/api/v1/playbacks/' + encodeURIComponent(id), null, 6000).then(function(res){
      var pb = (res && res.playback) ? res.playback : res;
      if(!pb) throw new Error('bad playback status');
      var cur = pbInfo(base, res, pb);
      if(pb.status === 'completed' || pb.status === 'streaming'){
        if(!cur.src) cur.src = seed.src;
        if(!cur.cover) cur.cover = seed.cover;
        if(!cur.lyricsUrl) cur.lyricsUrl = seed.lyricsUrl;
        if(!cur.title) cur.title = seed.title;
        if(!cur.artist) cur.artist = seed.artist;
        return cur;
      }
      if(pb.status === 'failed' || pb.status === 'error'){
        var e = new Error(pb.error || 'playback failed');
        e.code = 'unplayable';
        throw e;
      }
      return new Promise(function(r){ setTimeout(r, 900); }).then(once);
    });
  }
  return once();
}
function resolveMhubPlayback(track){
  if(!serverUsable()){
    var cool = new Error('server cooling down');
    cool.status = 0;
    return Promise.reject(cool);
  }
  var base = loadServerBase();
  var body = {
    platform: track.platform || 'applemusic',
    query: track.query || mClean((track.title || '') + ' ' + (track.artist || ''), 120),
    selected_id: track.trackId || null,
    quality: 'high',
    include_cover: true
  };
  return fetchJSON(base + '/api/v1/playbacks', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  }, 9000).then(function(res){
    var pb = (res && res.playback) ? res.playback : res;
    if(!pb || !pb.id) throw new Error('bad playback response');
    var info = pbInfo(base, res, pb);
    if(pb.status === 'failed' || pb.status === 'error'){
      var e = new Error(pb.error || 'playback failed');
      e.code = 'unplayable';
      throw e;
    }
    if(info.src && (pb.status === 'completed' || pb.status === 'streaming')){
      markServerUp();
      return info;
    }
    return pollPlayback(base, pb.id, info).then(function(final){ markServerUp(); return final; });
  });
}
function resolveTrackSource(track){
  if(!track) return Promise.reject(new Error('no track'));
  var cached = srcCache[track.key];
  if(cached){
    if(!cached.fallback) return Promise.resolve(cached);
    if(cached.fallbackAt && Date.now() - cached.fallbackAt < 120000) return Promise.resolve(cached);
    delete srcCache[track.key];
  }
  if(track.source === 'itunes'){
    var src = mHttpUrl(track.previewUrl, 500);
    if(!src) return Promise.reject(new Error('no preview'));
    var info = { src: src, label: TRACK_LABEL.itunes, cover: track.cover || '' };
    srcCache[track.key] = info;
    return Promise.resolve(info);
  }
  if(track.source === 'local'){
    return localAudioUrl(track.localId).then(function(url){
      if(!url) throw new Error('local audio missing');
      return { src: url, label: TRACK_LABEL.local, cover: track.cover || '' };
    });
  }
  if(track.source === 'openmusic'){
    if(!omReady()) return Promise.reject(Object.assign(new Error('openmusic off'), { code:'unplayable' }));
    return resolveOpenMusic(track).then(function(info){
      srcCache[track.key] = info;
      return info;
    }).catch(function(err){
      if(err && err.code === 'unplayable') markPlatFail(track.platform);
      return fetchItunesFallback(track, 3).then(function(hit){
        if(hit && hit.previewUrl) return { src: hit.previewUrl, label: '30s 试听 · iTunes（QQ音乐自动降级）', cover: hit.cover || track.cover || '', fallback: true, fallbackAt: Date.now() };
        throw err;
      });
    });
  }
  if(track.source === 'mhub'){
    return resolveMhubPlayback(track).then(function(info){
      if(!info || !info.src) throw new Error('no audio url');
      info.label = mhubTrackLabel(track);
      srcCache[track.key] = info;
      return info;
    }).catch(function(err){
      /* 仅有真·网络断开/限流才冷却整个 mhub；单个平台 400/500/单个任务超时只记这个平台，绝不拖累其他平台 */
      if(err && err.status === 429) markServerDown(15000);
      else if(err && err.status === 0) markServerDown(60000);
      var platBad = !!(err && (err.code === 'unplayable' || (err.status >= 400 && err.status < 600 && err.status !== 429) || /timeout/i.test(err.message || '')));
      if(platBad){
        markPlatFail(track.platform);
        try { renderSearchResults(); } catch(e){}
      }
      return fetchItunesFallback(track, 3).then(function(hit){
        if(hit && hit.previewUrl){
          if(platBad){
            var pn = platformLabel(track.platform);
            if(track._degradeToast !== pn){ track._degradeToast = pn; toast('「' + pn + '」没放出声音，已换 iTunes 试听', 'warn'); }
          }
          return { src: hit.previewUrl, label: platBad ? ('30s 试听 · iTunes（' + platformLabel(track.platform) + ' 自动降级）') : '30s 试听 · iTunes（自动降级）', cover: hit.cover || track.cover || '', fallback: true, fallbackAt: Date.now() };
        }
        throw err;
      }).catch(function(){
        var wf = mHttpUrl(track.wallFallback, 500);
        if(wf) return { src: wf, label: '留言墙试听', cover: track.cover || '', fallback: true, fallbackAt: Date.now() };
        throw err;
      });
    });
  }
  return Promise.reject(new Error('unknown source'));
}

/* ---- player ---- */
var audio = null, preloadEl = null;
var player = { token: 0, loading: false, loadedKey: '', srcLabel: '', errSkips: 0, preloadTimer: 0 };
function sourceLabel(t){
  if(t && t.source === 'mhub') return mhubTrackLabel(t);
  if(t && t.source === 'openmusic') return TRACK_LABEL.openmusic;
  return TRACK_LABEL[t && t.source] || '小院留声机';
}
function nextIndex(auto){
  var n = queue.items.length;
  if(!n) return -1;
  if(auto && queue.mode === 'one') return queue.cur;
  if(queue.mode === 'shuffle' && n > 1){
    var r = queue.cur, guard = 0;
    while(r === queue.cur && guard++ < 24) r = Math.floor(Math.random() * n);
    return r;
  }
  return (queue.cur + 1 + n) % n;
}
function prevIndex(){
  var n = queue.items.length;
  if(!n) return -1;
  if(queue.mode === 'shuffle' && n > 1){
    var r = queue.cur, guard = 0;
    while(r === queue.cur && guard++ < 24) r = Math.floor(Math.random() * n);
    return r;
  }
  return (queue.cur - 1 + n) % n;
}
function syncPlayState(){
  S.audioPlaying = !!(audio && !audio.paused && !audio.ended && player.loadedKey);
  updateVinylVisual();
  updateTransportUI();
  updateMediaSession();
}
function updateTransportUI(){
  var btn = $('#btnPlayToggle');
  if(btn){
    var use = btn.querySelector('use');
    var playing = !!(audio && !audio.paused && !audio.ended && player.loadedKey);
    if(use) use.setAttribute('href', playing ? '#ic-pause' : '#ic-play');
    btn.setAttribute('aria-label', playing ? '暂停' : '播放');
    btn.classList.toggle('playing', playing);
  }
  var has = queue.items.length > 0;
  var prev = $('#btnPrev'), next = $('#btnNext');
  if(prev) prev.disabled = !has;
  if(next) next.disabled = !has;
}
function updateModeUI(){
  var btn = $('#btnPlayMode');
  if(!btn) return;
  var def = MODE_DEFS[0];
  MODE_DEFS.forEach(function(m){ if(m.id === queue.mode) def = m; });
  clear(btn);
  btn.appendChild(icon(def.icon, 'sm'));
  btn.appendChild(el('span', { id:'btnPlayModeLabel', text: def.label }));
  btn.setAttribute('aria-label', '播放模式：' + def.label + '，点一下切换');
}
function cycleMode(){
  var order = ['loop', 'one', 'shuffle'];
  var i = order.indexOf(queue.mode);
  queue.mode = order[(i + 1) % order.length];
  saveQueue();
  updateModeUI();
  var def = MODE_DEFS[0];
  MODE_DEFS.forEach(function(m){ if(m.id === queue.mode) def = m; });
  toast('播放模式换成「' + def.label + '」啦');
}

function setupMediaSession(){
  if(!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.setActionHandler('play', function(){ togglePlay(); });
    navigator.mediaSession.setActionHandler('pause', function(){ if(audio) audio.pause(); });
    navigator.mediaSession.setActionHandler('previoustrack', function(){ prevTrack(); });
    navigator.mediaSession.setActionHandler('nexttrack', function(){ nextTrack(false); });
    try {
      navigator.mediaSession.setActionHandler('seekto', function(d){
        if(d && audio && player.loadedKey && isFinite(d.seekTime)) audio.currentTime = d.seekTime;
      });
    } catch(e){}
  } catch(e){}
}
function updateMediaMetadata(track, cover){
  if(!('mediaSession' in navigator) || !window.MediaMetadata) return;
  try {
    if(!track){ navigator.mediaSession.metadata = null; return; }
    var art = mHttpUrl(cover, 500);
    var meta = { title: track.title, artist: track.artist || '小院留声机', album: '树下留声机' };
    if(art) meta.artwork = [{ src: art, sizes: '512x512', type: 'image/jpeg' }];
    navigator.mediaSession.metadata = new MediaMetadata(meta);
  } catch(e){}
}
function updateMediaSession(){
  if(!('mediaSession' in navigator)) return;
  try { navigator.mediaSession.playbackState = S.audioPlaying ? 'playing' : 'paused'; } catch(e){}
}
function syncMediaPosition(){
  if(!('mediaSession' in navigator) || !audio || !audio.duration || !isFinite(audio.duration)) return;
  try {
    if(navigator.mediaSession.setPositionState){
      navigator.mediaSession.setPositionState({
        duration: audio.duration,
        playbackRate: audio.playbackRate || 1,
        position: Math.min(audio.currentTime || 0, audio.duration)
      });
    }
  } catch(e){}
}

function stopAndUnload(){
  player.token++;
  player.loading = false;
  player.loadedKey = '';
  player.srcLabel = '';
  clearTimeout(player.preloadTimer); player.preloadTimer = 0;
  if(audio){
    try { audio.pause(); } catch(e){}
    try { audio.removeAttribute('src'); audio.load(); } catch(e){}
  }
  S.audioPlaying = false;
  updateVinylVisual();
  updateTransportUI();
  updateMediaSession();
}
function handleTrackFailure(track, alreadyCounted){
  if(!alreadyCounted) player.errSkips++;
  var n = queue.items.length;
  if(n > 1 && player.errSkips < n){
    var ni = nextIndex(true);
    if(ni >= 0 && ni !== queue.cur){ playTrackAt(ni); return; }
  }
  player.errSkips = 0;
  stopAndUnload();
  nowKey = '';
  renderNowPlaying();
  if(n <= 1) toast('这首歌暂时放不出来', 'warn');
  else toast('这几首暂时都放不出来', 'warn');
}
function onAudioError(){
  if(!audio || !player.loadedKey) return;
  var track = currentTrack();
  if(!track) return;
  toast('音频没放出来，跳下一首');
  player.errSkips++;
  handleTrackFailure(track, true);
}
function onTrackEnded(){
  if(!queue.items.length) return;
  if(queue.mode === 'one'){
    var track = currentTrack();
    if(track && audio && player.loadedKey === track.uid){
      try { audio.currentTime = 0; } catch(e){}
      var p = audio.play();
      if(p && p.catch) p.catch(function(){});
      return;
    }
  }
  var ni = nextIndex(true);
  if(ni >= 0) playTrackAt(ni);
}
function onAudioTime(){
  if(!audio) return;
  var t = audio.currentTime || 0;
  try {
    var elT = $('#noteTime');
    if(elT && noteTimeAuto && document.activeElement !== elT && !audio.paused){
      elT.value = fmtTs(t);
    }
  } catch(e){}
  updateLyricsAt(t);
  syncMediaPosition();
}
function preloadNext(){
  if(!queue.items.length || !audio) return;
  if(queue.mode === 'shuffle') return;
  var ni = nextIndex(true);
  if(ni < 0 || ni === queue.cur) return;
  var nt = queue.items[ni];
  if(!nt) return;
  var cached = srcCache[nt.key];
  if(cached && cached.src && !cached.fallback){
    if(preloadEl){ try { preloadEl.src = cached.src; } catch(e){} }
    return;
  }
  if(nt.source === 'mhub') return; /* 真曲库的链接等快听完再按需解析，免得一顿乱发请求 */
  resolveTrackSource(nt).then(function(info){
    if(info && info.src && preloadEl && nt.key !== (currentTrack() && currentTrack().key)){
      try { preloadEl.src = info.src; } catch(e){}
    }
  }).catch(function(){});
}
function schedulePreload(){
  clearTimeout(player.preloadTimer);
  var token = player.token;
  player.preloadTimer = setTimeout(function(){
    if(token === player.token && audio && !audio.paused) preloadNext();
  }, 3500);
}

function playTrackAt(idx, opts){
  opts = opts || {};
  if(!audio) return Promise.resolve();
  if(idx < 0 || idx >= queue.items.length) return Promise.resolve();
  var track = queue.items[idx];
  queue.cur = idx;
  S.playingSongId = (track.wallId !== null && track.wallId !== undefined) ? track.wallId : null;
  var token = ++player.token;
  clearTimeout(player.preloadTimer); player.preloadTimer = 0;
  player.loading = true;
  player.loadedKey = '';
  player.srcLabel = '';
  saveQueue();
  try { audio.pause(); } catch(e){}
  try { audio.removeAttribute('src'); audio.load(); } catch(e){}
  S.audioPlaying = false;
  updateVinylVisual();
  updateTransportUI();
  setLyricsLoading(track);
  updateVinylCover(track);
  if(track.cover) applyCoverTint(track.cover);
  updateMediaMetadata(track, track.cover || '');
  nowKey = '';
  renderNowPlaying();
  renderQueue();
  renderSongs();
  renderSearchResults();
  renderReco();
  return resolveTrackSource(track).then(function(info){
    if(token !== player.token) return;
    if(!info || !info.src) throw new Error('empty src');
    player.loading = false;
    player.loadedKey = track.uid;
    player.srcLabel = info.label || sourceLabel(track);
    if(info.cover && info.cover !== track.cover){
      track.cover = info.cover;
      saveQueue();
    }
    updateVinylCover(track);
    applyCoverTint(info.cover || track.cover);
    updateMediaMetadata(track, info.cover || track.cover);
    loadLyricsFor(track, info, token);
    audio.src = info.src;
    try { audio.load(); } catch(e){}
    nowKey = '';
    renderNowPlaying();
    renderQueue();
    renderSongs();
    renderSearchResults();
    renderReco();
    if(opts.autoplay === false){ syncPlayState(); return; }
    if(typeof audio.volume === 'number' && audio.volume === 0){ try { audio.volume = 1; } catch(e){} }
    var p = null;
    try { p = audio.play(); } catch(e){ p = null; }
    if(p && typeof p.catch === 'function'){
      return p.catch(function(err){
        if(token !== player.token) return;
        if(err && err.name === 'NotAllowedError'){
          toast('点播放键开唱');
          syncPlayState();
        } else if(err && err.name !== 'AbortError'){
          onAudioError();
        }
      });
    }
  }).catch(function(){
    if(token !== player.token) return;
    player.loading = false;
    var msg = queue.items.length > 1 ? ('《' + track.title + '》暂时没找到能放的音频，先跳下一首') : ('《' + track.title + '》暂时没找到能放的音频');
    toast(msg, 'warn');
    handleTrackFailure(track);
  });
}
function togglePlay(){
  var track = currentTrack();
  if(!track){
    if(queue.items.length) playTrackAt(0);
    else toast('先搜一首歌吧');
    return;
  }
  if(player.loading){ toast('正在找音源…'); return; }
  if(player.loadedKey === track.uid && audio && audio.getAttribute('src')){
    if(audio.paused){
      var p = audio.play();
      if(p && p.catch) p.catch(function(err){
        if(err && err.name === 'NotAllowedError') toast('再点一下播放键试试');
      });
    } else {
      audio.pause();
    }
  } else {
    playTrackAt(queue.cur);
  }
}
function nextTrack(auto){
  if(!queue.items.length){ toast('队列里还没有歌'); return; }
  if(queue.loadingShield){ return; }
  var ni = nextIndex(auto);
  if(ni >= 0) playTrackAt(ni);
}
function prevTrack(){
  if(!queue.items.length){ toast('队列里还没有歌'); return; }
  var track = currentTrack();
  if(track && audio && player.loadedKey === track.uid && audio.currentTime > 3){
    try { audio.currentTime = 0; } catch(e){}
    return;
  }
  var pi = prevIndex();
  if(pi >= 0) playTrackAt(pi);
}

/* ---- cover tint + vinyl center cover ---- */
var tintToken = 0;
var DEFAULT_TINT_A = 'rgba(232,137,154,.34)';
var DEFAULT_TINT_B = 'rgba(246,196,148,.24)';
function setStageTint(a, b){
  var stage = $('#vinylStage');
  if(!stage) return;
  stage.style.setProperty('--cover-a', a);
  stage.style.setProperty('--cover-b', b);
}
function tintHostSafe(url){
  try {
    var hu = new URL(url);
    var bu = new URL(loadServerBase());
    if(hu.hostname === bu.hostname) return true;
    if(window.location && hu.hostname === window.location.hostname) return true;
  } catch(e){}
  return false;
}
function applyCoverTint(url){
  var token = ++tintToken;
  url = mHttpUrl(url, 500);
  if(!url){ setStageTint(DEFAULT_TINT_A, DEFAULT_TINT_B); return; }
  /* 只在同源/音乐服务自家封面（带 CORS）上取色；第三方封面直接柔光回退，控制台干干净净 */
  if(!tintHostSafe(url)){ setStageTint(DEFAULT_TINT_A, DEFAULT_TINT_B); return; }
  var img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = function(){
    if(token !== tintToken) return;
    try {
      var c = document.createElement('canvas');
      c.width = 12; c.height = 12;
      var ctx = c.getContext('2d');
      if(!ctx) throw new Error('no ctx');
      ctx.drawImage(img, 0, 0, 12, 12);
      var d = ctx.getImageData(0, 0, 12, 12).data;
      var r = 0, g = 0, b = 0, n = 0;
      for(var i = 0; i < d.length; i += 4){
        if(d[i + 3] < 180) continue;
        r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
      }
      if(!n) throw new Error('empty');
      r = r / n; g = g / n; b = b / n;
      var pr = Math.round(r + (255 - r) * 0.30);
      var pg = Math.round(g + (255 - g) * 0.30);
      var pb = Math.round(b + (255 - b) * 0.30);
      setStageTint('rgba(' + pr + ',' + pg + ',' + pb + ',.40)', 'rgba(' + pr + ',' + pg + ',' + pb + ',.18)');
    } catch(e){
      setStageTint(DEFAULT_TINT_A, DEFAULT_TINT_B);
    }
  };
  img.onerror = function(){
    if(token === tintToken) setStageTint(DEFAULT_TINT_A, DEFAULT_TINT_B);
  };
  img.src = url;
}
function updateVinylCover(t){
  var img = $('#vinylCover'), label = $('#vinylLabel');
  if(!img || !label) return;
  var cover = t && t.cover ? mHttpUrl(t.cover, 500) : '';
  if(cover){
    if(img.getAttribute('src') !== cover) img.setAttribute('src', cover);
    img.hidden = false;
    label.classList.add('has-cover');
  } else {
    img.hidden = true;
    try { img.removeAttribute('src'); } catch(e){}
    label.classList.remove('has-cover');
  }
}

/* ---- lyrics (LRC / lines / words) ---- */
var lyricsState = { lines: [], active: -1, seq: 0, uid: '', hasTime: false };
function lyrScroller(){ return $('#lyricsScroll') || $('#lyricsBox'); }
function updateLyricsFade(){
  var sc = $('#lyricsScroll');
  if(!sc) return;
  var can = sc.scrollHeight > sc.clientHeight + 2;
  sc.classList.toggle('can-scroll', can);
  sc.classList.toggle('at-top', can && sc.scrollTop <= 2);
  sc.classList.toggle('at-end', can && sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 3);
}
function renderLyricsPlaceholder(text){
  lyricsState.lines = [];
  lyricsState.active = -1;
  lyricsState.uid = '';
  lyricsState.hasTime = false;
  var box = lyrScroller();
  if(box){ clear(box); box.appendChild(el('p', { class:'lyr-empty', text: text })); box.scrollTop = 0; }
  updateLyricsFade();
  var hint = $('#lyricsHint');
  if(hint) hint.textContent = '歌词暂缺';
}
function setLyricsLoading(track){
  lyricsState.lines = [];
  lyricsState.active = -1;
  lyricsState.uid = '';
  lyricsState.hasTime = false;
  var box = lyrScroller();
  if(box){
    clear(box);
    box.appendChild(el('p', { class:'lyr-empty', text: '正在为《' + track.title + '》找歌词…' }));
    box.scrollTop = 0;
  }
  updateLyricsFade();
  var hint = $('#lyricsHint');
  if(hint) hint.textContent = '正在找歌词';
}
function parseLyricsPayload(j){
  if(!j || typeof j !== 'object' || j.available === false) return [];
  var raw = '';
  if(typeof j.plain === 'string' && j.plain.trim()) raw = j.plain;
  else if(typeof j.lrc === 'string' && j.lrc.trim()) raw = j.lrc;
  else if(typeof j.lyrics === 'string' && j.lyrics.trim()) raw = j.lyrics;
  var out = [];
  if(raw){
    raw.split(/\r?\n/).forEach(function(line){
      line = line.trim();
      if(!line) return;
      var tags = [];
      var rest = line;
      var re = /^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/;
      var m;
      while((m = re.exec(rest))){
        var sec = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
        if(m[3]) sec += parseFloat('0.' + m[3]);
        tags.push(sec);
        rest = rest.slice(m[0].length);
      }
      rest = rest.replace(/\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/g, '').trim();
      if(!rest) return;
      if(tags.length){
        tags.forEach(function(t){ out.push({ t: t, text: rest }); });
      } else {
        out.push({ t: null, text: rest });
      }
    });
  } else if(Array.isArray(j.lines)){
    j.lines.forEach(function(x){
      if(typeof x === 'string'){ out.push({ t: null, text: x }); return; }
      if(!x || typeof x !== 'object') return;
      var txt = '';
      if(typeof x.text === 'string') txt = x.text;
      else if(typeof x.word === 'string') txt = x.word;
      if(!txt) return;
      var t = Number(x.start !== undefined ? x.start : (x.time !== undefined ? x.time : x.t));
      if(isFinite(t) && t > 1000) t = t / 1000;
      out.push({ t: isFinite(t) ? t : null, text: txt });
    });
  } else if(Array.isArray(j.words) && j.words.length){
    j.words.forEach(function(w){
      if(!w || !Array.isArray(w.words)) return;
      var txt = w.words.map(function(p){ return Array.isArray(p) ? String(p[2] || '') : ''; }).join('');
      var t = Number(w.start);
      if(isFinite(t) && t > 1000) t = t / 1000;
      if(mClean(txt, 200)) out.push({ t: isFinite(t) ? t : null, text: txt });
    });
  }
  var clean = [];
  out.forEach(function(o){
    var txt = mClean(o.text, 200);
    if(txt) clean.push({ t: (o.t === null || !isFinite(o.t)) ? null : Math.max(0, Number(o.t)), text: txt });
  });
  clean.sort(function(a, b){
    if(a.t === null && b.t === null) return 0;
    if(a.t === null) return 1;
    if(b.t === null) return -1;
    return a.t - b.t;
  });
  return clean.slice(0, 220);
}
function renderLyricsLines(lines){
  var box = lyrScroller();
  if(!box) return;
  clear(box);
  lyricsState.lines = lines;
  lyricsState.active = -1;
  var hasTime = lines.some(function(l){ return l.t !== null; });
  lyricsState.hasTime = hasTime;
  lines.forEach(function(l, i){
    if(l.t !== null){
      var b = el('button', { type:'button', class:'lyr-line', text: l.text, 'data-i': String(i), 'aria-label': '跳到 ' + fmtTs(l.t) + '：' + l.text });
      b.addEventListener('click', function(){ seekToLyric(i); });
      box.appendChild(b);
    } else {
      box.appendChild(el('span', { class:'lyr-line plain', text: l.text, 'data-i': String(i) }));
    }
  });
  var hint = $('#lyricsHint');
  if(hint) hint.textContent = hasTime ? '点一句就能跳过去听' : '歌词没有时间轴';
  box.scrollTop = 0;
  if(audio && player.loadedKey && hasTime) updateLyricsAt(audio.currentTime || 0);
  updateLyricsFade();
}
function loadLyricsFor(track, info, token){
  var seq = ++lyricsState.seq;
  lyricsState.uid = track.uid;
  if(track.source === 'openmusic' && track.trackId){
    fetch(omApi('meting?server=tencent&type=lrc&id=' + encodeURIComponent(track.trackId)), { cache:'no-store' }).then(function(r){ return r.text(); }).then(function(txt){
      if(seq !== lyricsState.seq || token !== player.token) return;
      txt = String(txt || '').trim();
      var lines = [];
      if(txt && txt.charAt(0) !== '{') lines = parseLyricsPayload({ lrc: txt });
      else if(txt.charAt(0) === '{'){ try { var j = JSON.parse(txt); lines = parseLyricsPayload(j); } catch(e){} }
      if(!lines.length){ renderLyricsPlaceholder('暂无歌词'); return; }
      renderLyricsLines(lines);
    }).catch(function(){ if(seq === lyricsState.seq && token === player.token) renderLyricsPlaceholder('暂无歌词'); });
    return;
  }
  if(!info || !info.lyricsUrl){
    if(track.source === 'itunes') renderLyricsPlaceholder('30 秒试听没有歌词');
    else if(track.source === 'local') renderLyricsPlaceholder('纯音乐，没有歌词');
    else renderLyricsPlaceholder('暂无歌词');
    return;
  }
  fetchJSON(info.lyricsUrl, null, MUSIC_TIMEOUT).then(function(j){
    if(seq !== lyricsState.seq || token !== player.token) return;
    var lines = parseLyricsPayload(j);
    if(!lines.length){ renderLyricsPlaceholder('暂无歌词'); return; }
    renderLyricsLines(lines);
  }).catch(function(){
    if(seq !== lyricsState.seq || token !== player.token) return;
    renderLyricsPlaceholder('歌词没接上');
  });
}
function seekToLyric(i){
  var l = lyricsState.lines[i];
  if(!l || l.t === null) return;
  var track = currentTrack();
  if(!audio || !track || player.loadedKey !== track.uid){ toast('先点播放，再跳到这一句'); return; }
  try { audio.currentTime = Math.max(0, l.t); } catch(e){}
  if(audio.paused){
    var p = audio.play();
    if(p && p.catch) p.catch(function(){});
  }
  updateLyricsAt(l.t);
}
function updateLyricsAt(t){
  if(!lyricsState.lines.length || !lyricsState.hasTime) return;
  var idx = -1;
  for(var i = 0; i < lyricsState.lines.length; i++){
    var lt = lyricsState.lines[i].t;
    if(lt === null) continue;
    if(lt <= t + 0.15) idx = i;
    else break;
  }
  if(idx === lyricsState.active) return;
  lyricsState.active = idx;
  var box = lyrScroller();
  if(!box) return;
  $$('.lyr-line', box).forEach(function(n, i){ n.classList.toggle('on', i === idx); });
  if(idx >= 0 && S.view === 'music'){
    var active = box.querySelector('.lyr-line.on');
    if(active){
      var top = active.offsetTop - box.clientHeight / 2 + active.offsetHeight / 2;
      try { box.scrollTo({ top: Math.max(0, top), behavior: 'smooth' }); }
      catch(e){ box.scrollTop = Math.max(0, top); }
    }
  }
}

/* ---- UI rendering: now playing / queue / search / reco ---- */
function updateVinylVisual(){
  var v = $('#vinyl'), arm = $('#tonearm');
  if(v){ if(S.audioPlaying) v.classList.add('playing'); else v.classList.remove('playing'); }
  if(arm){ if(S.audioPlaying) arm.classList.add('on'); else arm.classList.remove('on'); }
  try { syncStageMusic(); } catch(e){}
}
function renderNowPlaying(){
  var titleEl = $('#nowTitle'), artistEl = $('#nowArtist'), appleEl = $('#nowApple'), audioEl = $('#yardAudio');
  if(!titleEl || !appleEl) return;
  var t = currentTrack();
  var w = null;
  if(t && t.wallId !== null && t.wallId !== undefined){
    var list = (S.data && S.data.music && S.data.music.songs) || [];
    list.forEach(function(x){ if(x.id === t.wallId) w = x; });
  }
  var key = t ? [t.uid, t.key, t.title, t.artist, t.cover, player.loading ? 'L' : '', player.loadedKey === t.uid ? 'R' : '', player.srcLabel].join('|') : (queue.items.length ? 'none' : 'empty');
  if(key === nowKey) return;
  nowKey = key;
  clear(appleEl);
  if(!t){
    titleEl.textContent = '—';
    if(artistEl) artistEl.textContent = '还没放歌';
    if(audioEl) audioEl.hidden = true;
    updateVinylCover(null);
    applyCoverTint('');
    updateTransportUI();
    updateMediaMetadata(null);
    return;
  }
  titleEl.textContent = t.title;
  if(artistEl) artistEl.textContent = (t.artist || '未知歌手') + ((t.source === 'mhub' || t.source === 'openmusic') ? ' · 来自 ' + platformLabel(t.platform) : '');
  updateVinylCover(t);
  if(t.cover) applyCoverTint(t.cover);
  updateMediaMetadata(t, t.cover || '');
  if(player.loading){
    appleEl.appendChild(el('span', { class:'preview-tag', text:'正在准备音源…' }));
  } else if(player.loadedKey === t.uid && audioEl && audioEl.getAttribute('src')){
    appleEl.appendChild(el('span', { class:'preview-tag', text: player.srcLabel || sourceLabel(t) }));
    if(audioEl) audioEl.hidden = false;
  } else {
    appleEl.appendChild(el('span', { class:'preview-tag', text: sourceLabel(t) }));
    var rb = el('button', { type:'button', class:'btn small resume-btn', text:'▶ 继续听《' + t.title + '》' });
    rb.addEventListener('click', function(){ playTrackAt(queue.cur); });
    appleEl.appendChild(rb);
    if(audioEl) audioEl.hidden = true;
  }
  if(t.source === 'local'){
    appleEl.appendChild(el('small', { class:'np-sub', text:'来自本机导入的完整版音频' }));
  } else if(t.source === 'itunes'){
    appleEl.appendChild(el('small', { class:'np-sub', text:'30 秒试听' }));
  } else if(t.source === 'mhub'){
    appleEl.appendChild(el('small', { class:'np-sub', text: platformLabel(t.platform) + ' · mhub 真曲库 · 整首播放' }));
  } else if(t.source === 'openmusic'){
    appleEl.appendChild(el('small', { class:'np-sub', text: 'QQ音乐 · 完整版' }));
  }
  if(w && w.viewUrl && mHttpUrl(w.viewUrl, 500)){
    appleEl.appendChild(el('a', { href: w.viewUrl, target:'_blank', rel:'noopener', text:'在 Apple Music 听完整版' }));
  }
  updateTransportUI();
  try { syncNoteTimeField(); } catch(e){}
}
function renderQueue(){
  var box = $('#queueList');
  if(!box) return;
  clear(box);
  var cnt = $('#queueCount');
  if(cnt) cnt.textContent = queue.items.length + ' 首';
  var clr = $('#btnQueueClear');
  if(clr) clr.disabled = !queue.items.length;
  var qsh = $('#btnQueueShare');
  if(qsh) qsh.disabled = !queue.items.length;
  if(!queue.items.length){
    box.appendChild(el('div', { class:'empty-note', text:'队列空空的' }));
    return;
  }
  queue.items.forEach(function(it, i){
    var isCur = i === queue.cur;
    var cover = el('span', { class:'q-cover-in' });
    if(it.cover && mHttpUrl(it.cover, 400)){
      var im = el('img', { src: it.cover, alt:'', loading:'lazy', decoding:'async' });
      im.addEventListener('error', function(){ clear(cover); cover.appendChild(icon('note', 'sm')); });
      cover.appendChild(im);
    } else {
      cover.appendChild(icon('note', 'sm'));
    }
    var coverBtn = el('button', { type:'button', class:'q-cover', 'aria-label': '播放 ' + it.title }, cover);
    coverBtn.addEventListener('click', function(){ playQueueIndex(i); });
    var titleRow = el('div', { class:'q-title-row' }, [
      el('b', { class:'q-title', text: it.title }),
      isCur ? el('span', { class:'q-now', text: player.loading ? '找音源…' : '在唱' }) : null
    ]);
    var titleBtn = el('button', { type:'button', class:'q-title-btn' }, [
      titleRow,
      el('span', { class:'q-artist', text: (it.artist || '未知歌手') + ' · ' + sourceLabel(it) })
    ]);
    titleBtn.addEventListener('click', function(){ playQueueIndex(i); });
    var acts = el('div', { class:'q-acts' });
    var bInsert = el('button', { type:'button', class:'q-btn q-insert', text:'插播', 'aria-label': '把 ' + it.title + ' 插到下一首播放' });
    bInsert.disabled = isCur;
    bInsert.addEventListener('click', function(){
      queueInsertNext(it);
      afterQueueChange();
      toast('《' + it.title + '》排在下一首啦');
    });
    acts.appendChild(bInsert);
    var bUp = el('button', { type:'button', class:'q-btn q-ico', text:'↑', 'aria-label': '上移 ' + it.title });
    bUp.disabled = i === 0;
    bUp.addEventListener('click', function(){ queueMove(i, -1); afterQueueChange(); });
    acts.appendChild(bUp);
    var bDown = el('button', { type:'button', class:'q-btn q-ico', text:'↓', 'aria-label': '下移 ' + it.title });
    bDown.disabled = i === queue.items.length - 1;
    bDown.addEventListener('click', function(){ queueMove(i, 1); afterQueueChange(); });
    acts.appendChild(bDown);
    var bDel = el('button', { type:'button', class:'q-btn q-ico q-del', 'aria-label': (it.source === 'local' ? '删除本地音频 ' : '移出队列 ') + it.title });
    bDel.appendChild(icon('x', 'sm'));
    bDel.addEventListener('click', function(){ removeQueueItem(it); });
    acts.appendChild(bDel);
    box.appendChild(el('div', { class:'q-item' + (isCur ? ' playing' : '') + (isCur && player.loading ? ' loading' : '') }, [
      coverBtn,
      el('div', { class:'q-body' }, [titleBtn, acts])
    ]));
  });
}
function playQueueIndex(i){
  if(i < 0 || i >= queue.items.length) return;
  if(i === queue.cur && player.loadedKey === queue.items[i].uid){ togglePlay(); return; }
  playTrackAt(i);
}
function queueRemoveAt(idx){
  var item = queue.items[idx];
  if(!item) return;
  var wasCur = (idx === queue.cur);
  var wasPlaying = !!(audio && !audio.paused && player.loadedKey === item.uid);
  queue.items.splice(idx, 1);
  if(!queue.items.length){
    queue.cur = -1;
    stopAndUnload();
    saveQueue();
    renderQueue();
    renderSongs();
    updateTransportUI();
    nowKey = '';
    renderNowPlaying();
    renderSearchResults();
    renderReco();
    renderLyricsPlaceholder('放一首歌吧');
    applyCoverTint('');
    updateVinylCover(null);
    return;
  }
  if(idx < queue.cur){
    queue.cur = queue.cur - 1;
    saveQueue();
    renderQueue();
    updateTransportUI();
    return;
  }
  if(idx > queue.cur){
    saveQueue();
    renderQueue();
    updateTransportUI();
    return;
  }
  /* removed current */
  queue.cur = Math.min(idx, queue.items.length - 1);
  if(wasPlaying){
    playTrackAt(queue.cur);
    return;
  }
  stopAndUnload();
  saveQueue();
  renderQueue();
  renderSongs();
  updateTransportUI();
  nowKey = '';
  renderNowPlaying();
  renderSearchResults();
  renderReco();
  var nt = queue.items[queue.cur];
  renderLyricsPlaceholder('点一下播放，就能听《' + nt.title + '》');
  updateVinylCover(nt);
  applyCoverTint(nt.cover || '');
}
function removeQueueItem(item){
  if(!item) return;
  var idx = -1;
  queue.items.forEach(function(it, i){ if(it.uid === item.uid) idx = i; });
  if(idx < 0) return;
  if(item.source === 'local'){
    openConfirm('删掉这首本地音频？', '「' + item.title + '」会从队列和本机删除。', '删掉', function(){
      queueRemoveAt(idx);
      releaseLocalUrl(item.localId);
      try { idbDel(item.localId).catch(function(){}); } catch(e){}
      renderSearchResults();
      renderReco();
      toast('本地音频删掉啦，空间腾出来了');
    });
  } else {
    queueRemoveAt(idx);
    renderSearchResults();
    renderReco();
  }
}
function clearQueue(){
  if(!queue.items.length){ toast('队列本来就是空的'); return; }
  var hasLocal = queue.items.some(function(x){ return x.source === 'local'; });
  openConfirm('清空今晚队列？', '队列里的歌都会移走' + (hasLocal ? '' : '') + '。', '清空', function(){
    var locals = queue.items.filter(function(x){ return x.source === 'local'; });
    queue.items = [];
    queue.cur = -1;
    stopAndUnload();
    saveQueue();
    renderQueue();
    updateTransportUI();
    nowKey = '';
    renderNowPlaying();
    renderSongs();
    renderSearchResults();
    renderReco();
    renderLyricsPlaceholder('放一首歌吧');
    applyCoverTint('');
    updateVinylCover(null);
    locals.forEach(function(x){
      releaseLocalUrl(x.localId);
      try { idbDel(x.localId).catch(function(){}); } catch(e){}
    });
    toast('队列清空啦');
  });
}
function afterQueueChange(){
  saveQueue();
  renderQueue();
  updateTransportUI();
  nowKey = '';
  renderNowPlaying();
  renderSongs();
  renderSearchResults();
  renderReco();
}

/* ============================================================
   v7 · 今晚歌单「送给 TA 听」（复用 v6 的 #gift= 信封链路）
   只装线上可播的歌：mhub 整首（platform + trackId + query）与 iTunes 30s 试听；
   本地音频（local）永不进信封，遇到就温柔跳过并告知。
   ============================================================ */
function sharePlaylistToTA(){
  if(!S.shareGift){ toast('信封还没准备好，稍后再试一次', 'warn'); return; }
  var list = [];
  var skippedLocal = 0;
  var n = queue.items.length;
  var start = queue.cur >= 0 ? queue.cur : 0;
  for(var step = 0; step < n && list.length < 8; step++){
    var it = queue.items[(start + step) % n];
    if(!it) continue;
    if(it.source === 'mhub'){
      if(!it.trackId) continue;
      list.push({ t: it.title, a: it.artist || '', s: 'mhub', p: it.platform || 'applemusic', id: it.trackId, c: it.cover || '', q: mClean((it.title || '') + ' ' + (it.artist || ''), 120), d: it.duration || 0 });
    } else if(it.source === 'itunes'){
      if(!it.trackId || !it.previewUrl) continue;
      list.push({ t: it.title, a: it.artist || '', s: 'itunes', p: 'itunes', id: it.trackId, c: it.cover || '', pv: it.previewUrl, d: it.duration || 0 });
    } else if(it.source === 'openmusic'){
      if(!it.trackId) continue;
      list.push({ t: it.title, a: it.artist || '', s:'om', p:'openmusic', id: it.trackId, c: it.cover || '', d: it.duration || 0 });
    } else {
      skippedLocal++;
    }
  }
  if(!list.length){
    toast(skippedLocal ? '本地音频塞不进信封' : '队列里还没有能送出去的线上歌曲', 'warn');
    return;
  }
  if(skippedLocal) toast('本地音频带不进信封，已跳过 ' + skippedLocal + ' 首本地歌');
  S.shareGift('playlist', { items: list });
}
/* 收到 TA 的今晚歌单：清洗后一首首排进今晚队列（不碰本地音频库） */
function acceptSharedPlaylist(items){
  if(!Array.isArray(items)) return 0;
  var ok = 0;
  var wasEmpty = !queue.items.length;
  items.slice(0, 8).forEach(function(it){
    if(!it || typeof it !== 'object') return;
    var src = it.s === 'mhub' ? 'mhub' : (it.s === 'itunes' ? 'itunes' : (it.s === 'om' ? 'openmusic' : ''));
    if(!src) return;
    var track = sanitizeTrack({
      source: src,
      title: it.t,
      artist: it.a || '未知歌手',
      cover: it.c || '',
      platform: it.p || (src === 'itunes' ? 'itunes' : (src === 'openmusic' ? 'openmusic' : 'applemusic')),
      trackId: it.id,
      previewUrl: src === 'itunes' ? (it.pv || '') : '',
      duration: it.d || 0
    });
    if(!track) return;
    var idx = queueAdd(track);
    if(idx >= 0) ok++;
  });
  if(ok){
    if(wasEmpty && queue.cur < 0){ queue.cur = 0; }
    saveQueue();
    renderQueue();
    updateTransportUI();
    nowKey = '';
    renderNowPlaying();
    renderSongs();
  }
  return ok;
}

/* ---- search / reco UI (v7.1 platform pills) ---- */
var MUSIC_PLATFORM_KEY = 'yard.musicPlatform.v1';
var searchState = { seq: 0, query: '', loading: false, tracks: [], source: '', error: '', platform: 'all', groups: [], failed: [], itunesFallback: false, serverDown: false, singleFallback: false };
var searchTimer = 0;
function loadSearchPlatform(){
  var raw = '';
  try { raw = safeStorage.get(MUSIC_PLATFORM_KEY); } catch(e){ raw = ''; }
  if(raw === 'all') return 'all';
  return normPlatform(raw) || 'all';
}
function saveSearchPlatform(p){
  try { safeStorage.set(MUSIC_PLATFORM_KEY, p); } catch(e){}
}
function renderPlatformBar(){
  var bar = $('#musicPlatformBar');
  if(!bar) return;
  clear(bar);
  var plats = SEARCH_PLATFORMS.slice();
  if(omReady()) plats.push(OM_PLATFORM);
  plats.forEach(function(def){
    var on = searchState.platform === def.id;
    var kids = [el('span', { text: def.label })];
    var b = el('button', {
      type:'button',
      class:'plat-pill' + (on ? ' on' : '') + (def.id !== 'all' ? ' tone-' + platformTone(def.id) : ''),
      'data-platform': def.id,
      'aria-pressed': on ? 'true' : 'false',
      'aria-label': (def.id === 'all' ? '全部平台一起搜' : ('只搜 ' + def.label))
    }, kids);
    b.addEventListener('click', function(){ setSearchPlatform(def.id); });
    bar.appendChild(b);
  });
  var act = bar.querySelector('.plat-pill.on');
  if(act && act.scrollIntoView){ try { act.scrollIntoView({ block:'nearest', inline:'nearest' }); } catch(e){} }
}
function setSearchPlatform(p){
  p = (p === 'all' || !p) ? 'all' : (normPlatform(p) || 'all');
  if(searchState.platform === p) return;
  searchState.platform = p;
  saveSearchPlatform(p);
  renderPlatformBar();
  /* 切换平台 = 新世代：旧请求的结果即使晚到也会被 seq 丢掉，不会乱序混进新平台 */
  if(searchState.query) runSearch(searchState.query);
  else renderSearchResults();
}
function runSearch(q){
  q = mClean(q, 60);
  searchState.query = q;
  var seq = ++searchState.seq;
  searchState.groups = [];
  searchState.failed = [];
  searchState.itunesFallback = false;
  searchState.serverDown = false;
  searchState.singleFallback = false;
  if(!q){
    searchState.tracks = [];
    searchState.source = '';
    searchState.loading = false;
    searchState.error = '';
    renderSearchResults();
    return;
  }
  var platform = searchState.platform;
  searchState.loading = true;
  searchState.error = '';
  renderSearchResults();
  searchTracks(q, platform).then(function(res){
    if(seq !== searchState.seq || platform !== searchState.platform) return;
    searchState.loading = false;
    searchState.tracks = res.tracks || [];
    searchState.source = res.source || '';
    searchState.groups = res.groups || [];
    searchState.failed = res.failed || [];
    searchState.itunesFallback = !!res.itunesFallback;
    searchState.serverDown = !!res.serverDown;
    searchState.singleFallback = !!res.singleFallback;
    if(!searchState.tracks.length) searchState.error = res.error || ('没找到《' + q + '》，换个歌名或歌手试试');
    renderSearchResults();
  }).catch(function(){
    if(seq !== searchState.seq || platform !== searchState.platform) return;
    searchState.loading = false;
    searchState.tracks = [];
    searchState.source = '';
    searchState.error = '连不上音源';
    renderSearchResults();
  });
}
function trackRow(track, onPlay, onAdd){
  var cur = currentTrack();
  var isCur = !!(cur && cur.key === track.key);
  var cover = el('span', { class:'tr-cover' });
  if(track.cover && mHttpUrl(track.cover, 400)){
    var im = el('img', { src: track.cover, alt:'', loading:'lazy', decoding:'async' });
    im.addEventListener('error', function(){
      var fb = mHttpUrl(track.coverFallback, 400);
      if(fb && im.getAttribute('src') !== fb){ im.setAttribute('src', fb); return; }
      clear(cover); cover.appendChild(icon('note'));
    });
    cover.appendChild(im);
  } else {
    cover.appendChild(icon('note'));
  }
  var degraded = track.source === 'mhub' && platformDegraded(track.platform);
  var tagTxt = track.source === 'mhub' ? (degraded ? '降级试听' : '完整版') : (track.source === 'openmusic' ? (platformDegraded(track.platform) ? '降级试听' : '完整版') : '30s 试听');
  var playBtn = el('button', { type:'button', class:'btn tiny tr-play' + (isCur ? ' ghost' : ''), text: isCur ? '在唱机上' : '放上唱机', 'aria-label': (isCur ? '正在播放 ' : '播放 ') + track.title });
  if(isCur) playBtn.disabled = true;
  playBtn.addEventListener('click', function(){ onPlay(track); });
  var addBtn = el('button', { type:'button', class:'tr-add', 'aria-label': '把 ' + track.title + ' 加入今晚队列' });
  addBtn.appendChild(icon('plus', 'sm'));
  addBtn.addEventListener('click', function(){ onAdd(track, addBtn); });
  var footKids = [];
  if(track.source === 'mhub' || track.source === 'openmusic'){
    footKids.push(el('span', { class:'tr-plat tone-' + platformTone(track.platform) }, [
      el('i', { class:'plat-dot tone-' + platformTone(track.platform), 'aria-hidden':'true' }),
      el('span', { text: platformShort(track.platform) })
    ]));
  }
  footKids.push(el('span', { class:'tr-tag ' + track.source, text: tagTxt }));
  footKids.push(playBtn);
  footKids.push(addBtn);
  var foot = el('div', { class:'tr-foot' }, footKids);
  var body = el('div', { class:'tr-body' }, [
    el('div', { class:'tr-meta' }, [
      el('b', { class:'tr-title', text: track.title }),
      el('span', { class:'tr-artist', text: track.artist || '未知歌手' })
    ]),
    foot
  ]);
  return el('div', { class:'tr-item' + (isCur ? ' playing' : ''), 'data-key': track.key }, [cover, body]);
}
function playFromList(track){ playTrackNow(track); }
function addFromList(track, btn){
  var idx = queueAdd(track);
  if(idx < 0){ toast('这首歌没排进队列，再试一次'); return; }
  if(btn){ btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
  toast('《' + track.title + '》已经排进今晚队列');
  afterQueueChange();
}
function renderSearchMeta(){
  var meta = $('#musicSearchMeta');
  if(!meta) return;
  clear(meta);
  if(!searchState.query && !searchState.loading){ meta.hidden = true; return; }
  meta.hidden = false;
  if(searchState.loading){
    meta.appendChild(el('span', { class:'sc-status', text: '正在翻曲库…' }));
    return;
  }
  var badgeTxt = SRC_LABEL[searchState.source] || '音源未连接';
  if(searchState.source === 'mhub') badgeTxt = searchState.platform === 'all' ? ((searchState.groups || []).some(function(g){ return g.platform === 'openmusic' && g.count > 0; }) ? '聚合曲库' : '四平台曲库') : platformLabel(searchState.platform);
  if(searchState.source === 'openmusic') badgeTxt = 'QQ音乐';
  if(searchState.source === 'itunes') badgeTxt = 'iTunes 30s 试听';
  meta.appendChild(el('span', { class:'src-badge ' + (searchState.source || 'none'), text: badgeTxt }));
  if(searchState.tracks.length){
    var txt = '找到 ' + searchState.tracks.length + ' 首';
    if(searchState.platform === 'all' && searchState.groups && searchState.groups.length){
      var parts = [];
      searchState.groups.forEach(function(g){ if(g.count > 0) parts.push(platformShort(g.platform) + ' ' + g.count); });
      if(parts.length) txt += '（' + parts.join(' · ') + '）';
    }
    meta.appendChild(el('span', { class:'sc-count', text: txt }));
  }
}
function renderSearchResults(){
  var box = $('#searchResults');
  if(!box) return;
  clear(box);
  var rb = $('#recoBlock');
  if(rb) rb.hidden = !!searchState.query;
  renderSearchMeta();
  if(!searchState.query){
    box.appendChild(el('p', { class:'sc-idle', text:'搜歌名或歌手' }));
    return;
  }
  if(searchState.loading){
    box.appendChild(el('div', { class:'sc-loading' }, [
      el('i', { class:'sc-dot' }),
      el('span', { text: '正在翻曲库…' })
    ]));
    return;
  }
  if(searchState.error){
    box.appendChild(el('div', { class:'empty-note', text: searchState.error }));
    return;
  }
  /* 刚实测播不出的平台，保持稳定顺序挪到列表最后面（不删结果，但不挡在前面） */
  if(searchState.tracks.length > 1 && PLATFORM_ORDER.some(function(p){ return platformDegraded(p); })){
    var goodT = [], badT = [];
    searchState.tracks.forEach(function(t){ ((t.source === 'mhub' && platformDegraded(t.platform)) ? badT : goodT).push(t); });
    if(badT.length) searchState.tracks = goodT.concat(badT);
  }
  searchState.tracks.forEach(function(t){
    box.appendChild(trackRow(t, playFromList, addFromList));
  });
  /* 诚实的降级提示：哪个平台没接上、哪个平台刚实测播不出、哪些是 iTunes 补位，都说清楚 */
  if(searchState.source === 'itunes'){
    var note;
    if(searchState.singleFallback) note = '「' + platformLabel(searchState.platform) + '」没接上，已换 iTunes 30s 试听';
    else if(searchState.serverDown) note = '曲库没接上，已换 iTunes 30s 试听';
    else note = (searchState.failed && searchState.failed.length ? '「' + searchState.failed.map(platformLabel).join('」「') + '」没接上，' : '') + '已换 iTunes 30s 试听';
    box.appendChild(el('p', { class:'sc-note', text: note }));
  } else if(searchState.source === 'mhub'){
    if(searchState.failed && searchState.failed.length){
      box.appendChild(el('p', { class:'sc-note', text:'「' + searchState.failed.map(platformLabel).join('」「') + '」没接上' }));
    }
    if(searchState.itunesFallback && searchState.extraItunes){
      box.appendChild(el('p', { class:'sc-note', text:'又从 iTunes 补了 ' + searchState.extraItunes + ' 首试听' }));
    }
    var badPlats = [];
    PLATFORM_ORDER.forEach(function(p){ if(platformDegraded(p)) badPlats.push(platformLabel(p)); });
    if(badPlats.length){
      box.appendChild(el('p', { class:'sc-note', text:'「' + badPlats.join('」「') + '」刚才没放出声音，已排到后面' }));
    }
  }
}
function renderReco(){
  var box = $('#recoList');
  if(!box) return;
  clear(box);
  if(recoState.loading){
    box.appendChild(el('div', { class:'sc-loading' }, [
      el('i', { class:'sc-dot' }),
      el('span', { text:'正在挑今晚的歌…' })
    ]));
    return;
  }
  if(recoState.error){
    box.appendChild(el('div', { class:'empty-note', text: recoState.error }));
    return;
  }
  if(!recoState.tracks.length){
    box.appendChild(el('p', { class:'sc-idle', text:'推荐加载中…' }));
    return;
  }
  recoState.tracks.forEach(function(t){
    box.appendChild(trackRow(t, playFromList, addFromList));
  });
  if(recoState.source){
    box.appendChild(el('p', { class:'sc-note', text:'推荐来自 ' + (SRC_LABEL[recoState.source] || '小院曲库') }));
  }
}

/* ---- local audio import ---- */
function importLocalFiles(files){
  var arr = Array.prototype.slice.call(files || []);
  if(!arr.length) return;
  var added = 0, errors = [];
  var chain = Promise.resolve();
  arr.forEach(function(file){
    chain = chain.then(function(){
      var name = mClean(file && file.name, 120) || '未命名音频';
      var extM = name.match(/\.([a-z0-9]+)$/i);
      var ext = extM ? extM[1].toLowerCase() : '';
      var okExt = ['mp3', 'm4a', 'wav', 'flac', 'ogg', 'oga'].indexOf(ext) >= 0;
      var okMime = /^audio\//i.test((file && file.type) || '');
      if(!okExt && !okMime){ errors.push('「' + name + '」不是支持的音频格式（MP3 / M4A / WAV / FLAC / OGG）'); return; }
      if(!file.size){ errors.push('「' + name + '」好像是空的'); return; }
      if(file.size > LOCAL_AUDIO_MAX){ errors.push('「' + name + '」超过 25MB，太大了放不进小院'); return; }
      var base = name.replace(/\.[a-z0-9]+$/i, '');
      var artist = '本地音频', title = mClean(base, 80) || '本地音频';
      var mm = /^(.{1,40}?)\s*[-–—]\s*(.{1,60})$/.exec(base);
      if(mm){
        artist = mClean(mm[1], 40) || '本地音频';
        title = mClean(mm[2], 80) || title;
      }
      var id = 'la' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      var rec = { id: id, name: name, title: title, artist: artist, type: file.type || '', size: file.size, blob: file, addedAt: Date.now() };
      return idbPut(rec).then(function(){
        var track = { key: 'local:' + id, source: 'local', title: title, artist: artist, localId: id, cover: '', duration: 0 };
        var idx = queueAdd(track);
        if(idx >= 0) added++;
      }).catch(function(){
        errors.push('「' + name + '」没存进本机（浏览器空间不够或隐身模式）');
      });
    });
  });
  chain.then(function(){
    var inp = $('#localAudioFile');
    if(inp){ try { inp.value = ''; } catch(e){} }
    if(added > 0){
      afterQueueChange();
      toast('已导入 ' + added + ' 首本地音频，完整版就在队列里啦', 'good');
    }
    if(errors.length){
      toast(errors[0] + (errors.length > 1 ? ('（还有 ' + (errors.length - 1) + ' 个没导进来）') : ''), 'warn');
    }
  });
}

/* ---- music server settings sheet ---- */
function openMusicServerSheet(){
  var base = loadServerBase();
  openSheet(function(root){
    root.appendChild(sheetHeader('音源设置'));
    
    var lab = el('label', { class:'f' }, ['mhub 音源地址']);
    var inp = el('input', { type:'url', maxlength:'200', placeholder:DEFAULT_MUSIC_SERVER, value: base });
    lab.appendChild(inp);
    root.appendChild(lab);
    root.appendChild(el('p', { class:'soft tiny', style:'margin:8px 0 12px', text:'地址要以 http:// 或 https:// 开头，保存后会记在这台设备上。' }));
    var row = el('div', { class:'row', style:'justify-content:flex-end' });
    var resetBtn = el('button', { type:'button', class:'btn small ghost', text:'恢复默认' });
    var saveBtn = el('button', { type:'button', class:'btn small', text:'保存并测一测' });
    resetBtn.addEventListener('click', function(){ inp.value = DEFAULT_MUSIC_SERVER; });
    saveBtn.addEventListener('click', function(){
      var u = normalizeServer(inp.value);
      if(!u){ toast('地址要以 http:// 或 https:// 开头', 'warn'); return; }
      saveBtn.disabled = true;
      saveBtn.textContent = '测一测…';
      try { safeStorage.set(MUSIC_SERVER_KEY, u); } catch(e){}
      serverState.downUntil = 0;
      serverState.lastFailAt = 0;
      Object.keys(srcCache).forEach(function(k){ if(k.indexOf('mhub:') === 0) delete srcCache[k]; });
      var origin = '';
      try { origin = new URL(u).origin; } catch(e){}
      fetchJSON(origin + '/health', null, 5000).then(function(){
        saveBtn.disabled = false;
        saveBtn.textContent = '保存并测一测';
        toast('保存好啦，mhub 曲库连得上', 'good');
      }, function(){
        saveBtn.disabled = false;
        saveBtn.textContent = '保存并测一测';
        toast('地址记下了，不过这会儿没连上，会先用 iTunes 试听', 'warn');
      }).then(function(){
        closeSheet();
        if(searchState.query) runSearch(searchState.query);
        loadReco(true);
      });
    });
    row.appendChild(resetBtn);
    row.appendChild(saveBtn);
    root.appendChild(row);
    root.appendChild(el('p', { class:'soft tiny', style:'margin-top:12px', text:'现在用的地址：' + base }));
  }, { kind:'music-server' });
}

/* ---- legacy wall songs ---- */
var nowKey = '';
function setupMusic(){
  setupMixer();
  var stop = $('#mixerStop');
  if(stop) stop.addEventListener('click', stopAllMix);
  var form = $('#songForm');
  if(form){
    form.addEventListener('submit', function(e){
      e.preventDefault();
      var titleEl = $('#sgTitle');
      var title = titleEl ? titleEl.value.trim() : '';
      if(!title){ toast('先写个歌名吧'); return; }
      var btn = form.querySelector('button[type=submit]');
      if(btn) btn.disabled = true;
      apiPost('api/songs', {
        title: title,
        artist: ($('#sgArtist') ? $('#sgArtist').value.trim() : ''),
        note: ($('#sgNote') ? $('#sgNote').value.trim() : '')
      }).then(function(){
        toast('已经贴上留言墙啦  +1 小爪爪', 'good');
        ['sgTitle','sgArtist','sgNote'].forEach(function(id){ var x = $('#' + id); if(x) x.value = ''; });
        return refresh();
      }).catch(function(err){ toast(err.message || '没贴上', 'warn'); }).then(function(){ if(btn) btn.disabled = false; });
    });
  }
  queue = loadQueue();
  var cur0 = currentTrack();
  S.playingSongId = (cur0 && cur0.wallId !== null && cur0.wallId !== undefined) ? cur0.wallId : null;
  setupPlayer();
  searchState.platform = loadSearchPlatform();
  renderPlatformBar();
  omCheck();
  bindMusicV5();
  updateModeUI();
  updateTransportUI();
  updateVinylCover(cur0);
  if(cur0) applyCoverTint(cur0.cover || '');
  var box = lyrScroller();
  if(box && !box.children.length) renderLyricsPlaceholder('放一首歌吧');
  renderSearchResults();
  renderReco();
  renderQueue();
  nowKey = '';
  renderNowPlaying();
  loadReco(false);
  window.__yardMusic = {
    queue: function(){ return queue; },
    player: player,
    searchState: searchState,
    recoState: recoState,
    serverState: serverState,
    runSearch: runSearch,
    loadReco: loadReco,
    playTrackAt: playTrackAt,
    queueAdd: queueAdd,
    queueInsertNext: queueInsertNext,
    queueMove: queueMove,
    queueRemoveAt: queueRemoveAt,
    playTrackNow: playTrackNow,
    resolveTrackSource: resolveTrackSource,
    parseLyricsPayload: parseLyricsPayload,
    musicServer: loadServerBase,
    importLocalFiles: importLocalFiles,
    currentTrack: currentTrack,
    currentSong: currentSong,
    nextTrack: nextTrack,
    prevTrack: prevTrack,
    togglePlay: togglePlay,
    cycleMode: cycleMode,
    playWallSong: playWallSong,
    stepSong: stepSong,
    sharePlaylistToTA: sharePlaylistToTA,
    acceptSharedPlaylist: acceptSharedPlaylist,
    setSearchPlatform: setSearchPlatform,
    renderPlatformBar: renderPlatformBar,
    platformLabel: platformLabel,
    PLATFORM_ORDER: PLATFORM_ORDER,
    omState: omState
  };
}
function setupPlayer(){
  audio = $('#yardAudio');
  if(audio){
    S.audioEl = audio;
    audio.addEventListener('play', function(){ S.audioPlaying = true; updateVinylVisual(); updateTransportUI(); updateMediaSession(); });
    audio.addEventListener('pause', function(){ S.audioPlaying = false; updateVinylVisual(); updateTransportUI(); updateMediaSession(); });
    audio.addEventListener('playing', function(){
      player.errSkips = 0;
      S.audioPlaying = true;
      updateVinylVisual();
      updateTransportUI();
      updateMediaSession();
      schedulePreload();
    });
    audio.addEventListener('ended', function(){
      S.audioPlaying = false;
      updateVinylVisual();
      updateTransportUI();
      updateMediaSession();
      onTrackEnded();
    });
    audio.addEventListener('timeupdate', onAudioTime);
    audio.addEventListener('error', onAudioError);
    audio.addEventListener('loadedmetadata', function(){ syncMediaPosition(); });
  }
  preloadEl = new Audio();
  preloadEl.preload = 'metadata';
  preloadEl.muted = true;
  var vc = $('#vinylCover');
  if(vc){
    vc.addEventListener('error', function(){
      vc.hidden = true;
      var label = $('#vinylLabel');
      if(label) label.classList.remove('has-cover');
    });
  }
  setupMediaSession();
}
function bindMusicV5(){
  var lsc = $('#lyricsScroll');
  if(lsc) lsc.addEventListener('scroll', updateLyricsFade, { passive: true });
  var prev = $('#btnPrev'), next = $('#btnNext');
  if(prev) prev.addEventListener('click', function(){ prevTrack(); });
  if(next) next.addEventListener('click', function(){ nextTrack(false); });
  var toggle = $('#btnPlayToggle');
  if(toggle) toggle.addEventListener('click', togglePlay);
  var modeBtn = $('#btnPlayMode');
  if(modeBtn) modeBtn.addEventListener('click', cycleMode);
  var srv = $('#btnMusicServer');
  if(srv) srv.addEventListener('click', openMusicServerSheet);
  var sf = $('#musicSearchForm');
  var si = $('#musicSearchInput');
  if(sf && si){
    sf.addEventListener('submit', function(e){
      e.preventDefault();
      clearTimeout(searchTimer);
      runSearch(si.value);
    });
    si.addEventListener('input', function(){
      clearTimeout(searchTimer);
      var v = si.value;
      searchTimer = setTimeout(function(){
        if(mClean(v, 60) !== searchState.query) runSearch(v);
      }, 400);
    });
    si.addEventListener('search', function(){
      clearTimeout(searchTimer);
      if(mClean(si.value, 60) !== searchState.query) runSearch(si.value);
    });
  }
  var rr = $('#btnRecoRefresh');
  if(rr) rr.addEventListener('click', function(){ loadReco(true); });
  var imp = $('#btnImportAudio'), fi = $('#localAudioFile');
  if(imp && fi) imp.addEventListener('click', function(){ try { fi.click(); } catch(e){} });
  if(fi) fi.addEventListener('change', function(){ importLocalFiles(fi.files); });
  var clr = $('#btnQueueClear');
  if(clr) clr.addEventListener('click', clearQueue);
  var qsh = $('#btnQueueShare');
  if(qsh) qsh.addEventListener('click', sharePlaylistToTA);
}
function playWallSong(s){
  if(!s) return;
  S.playingSongId = s.id;
  var q = mClean((s.title || '') + ' ' + (s.artist || ''), 80);
  if(s.builtin && s.trackId){
    var pv = '';
    if(S.local && APPLE_PREVIEW[s.trackId]) pv = APPLE_PREVIEW[s.trackId];
    else if(!S.local) pv = 'preview/apple/us/' + s.trackId + '.m4a';
    var t = {
      key: 'mhub:applemusic:' + s.trackId, source: 'mhub', platform: 'applemusic', trackId: String(s.trackId),
      title: s.title, artist: s.artist || '', cover: '', query: q, wallId: s.id,
      wallFallback: /^https?:\/\//i.test(pv) ? pv : ''
    };
    playTrackNow(t);
    return;
  }
  toast('正在为《' + s.title + '》找音源…');
  searchTracks(q).then(function(res){
    var list = res.tracks || [];
    if(!list.length) throw new Error('empty');
    var pick = list[0];
    var t = sanitizeTrack(pick);
    if(!t) throw new Error('bad track');
    t.uid = 'q' + Date.now().toString(36) + (++queueUid);
    t.wallId = s.id;
    playTrackNow(t);
  }).catch(function(){
    toast('没找到《' + s.title + '》的音源，先在留言墙留着吧', 'warn');
  });
}
function stepSong(dir){
  if(!queue.items.length){
    var list = (S.data && S.data.music && S.data.music.songs) || [];
    if(list.length) playWallSong(list[0]);
    return;
  }
  if(dir > 0) nextTrack(false);
  else prevTrack();
}
function renderSongs(){
  var box = $('#songList');
  if(!box) return;
  clear(box);
  var list = (S.data && S.data.music && S.data.music.songs) || [];
  if(!list.length){
    box.appendChild(el('div', { class:'empty-note', text:'还没有歌' }));
    return;
  }
  var cur = currentSong();
  list.forEach(function(s){
    var liked = s.likes && s.likes.indexOf(S.me) >= 0;
    var isPlaying = cur && cur.id === s.id;
    var disc = el('div', { class:'song-disc' }, icon('note'));
    var metaRow = el('div', { class:'row', style:'margin-top:6px' }, [
      s.builtin ? el('span', { class:'pill soft tiny', text:'30 秒试听' }) : el('span', { class:'pill tiny', text:'留言墙点歌' }),
      s.double ? el('span', { class:'dbl-flag', text:'♥ 双红心' }) : null
    ]);
    var playBtn = el('button', { type:'button', class:'btn tiny' + (isPlaying ? ' ghost' : ''), text: isPlaying ? '在唱机上' : '放上唱机' });
    if(isPlaying) playBtn.disabled = true;
    playBtn.addEventListener('click', function(){ playWallSong(s); });
    metaRow.appendChild(playBtn);
    var main = el('div', { class:'song-main' }, [
      el('b', { text: s.title }),
      el('div', { class:'soft', text: s.artist + ' · ' + nick(s.by) + ' 点的' }),
      s.note ? el('div', { class:'song-note', text: '“' + s.note + '”' }) : null,
      metaRow
    ]);
    var likeBtn = el('button', { type:'button', class:'like-btn' + (liked ? ' on' : ''), 'aria-label': (liked ? '取消喜欢 ' : '喜欢 ') + s.title }, icon('heart'));
    likeBtn.addEventListener('click', function(){ likeSong(s, likeBtn); });
    var side = el('div', { class:'song-side' }, [likeBtn]);
    if(!s.builtin){
      var del = el('button', { type:'button', class:'btn tiny ghost', 'aria-label': '删掉 ' + s.title }, icon('trash','sm'));
      del.addEventListener('click', function(){
        openConfirm('拿下这首歌？', '「' + s.title + '」会从留言墙上取下来。', '拿下来', function(){
          apiPost('api/songs/remove', { id: s.id }).then(function(){ toast('已经取下来啦'); return refresh(); }).catch(function(err){ toast(err.message || '没取下来', 'warn'); });
        });
      });
      side.appendChild(del);
    }
    box.appendChild(el('div', { class:'song' + (isPlaying ? ' playing' : '') + (s.double ? ' double' : '') }, [disc, main, side]));
  });
}
function likeSong(s, btn){
  apiPost('api/songs/like', { id: s.id }).then(function(res){
    if(btn){ btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
    if(res.double){
      dualHearts('双红心碰撞！你们都喜欢这一首');
      showSeal('♪', '同频心动');
      celebrate();
    }
    return refresh();
  }).catch(function(err){ toast(err.message || '没点上', 'warn'); });
}

/* ---- guided sleep breathing (4 · 4 · 4) ---- */
var breath = { on: false, paused: false, pausedAt: 0, raf: 0, t0: 0, phase: -1, sec: -1, cyc: -1 };
var BREATH_PH = ['吸气', '屏住', '呼气'];
function breathNow(){ return (window.performance && performance.now) ? performance.now() : Date.now(); }
function breathEase(u){ u = Math.max(0, Math.min(1, u)); return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; }
function breathFrame(){
  if(!breath.on) return;
  var orb = $('#breathOrb');
  if(!orb){ breath.on = false; return; }
  var elapsed = (breathNow() - breath.t0) / 1000;
  if(elapsed < 0) elapsed = 0;
  var cyc = Math.floor(elapsed / 12);
  var p = elapsed - cyc * 12;
  var phase = p < 4 ? 0 : (p < 8 ? 1 : 2);
  var inPhase = p - phase * 4;
  var secLeft = Math.max(1, Math.ceil(4 - inPhase));
  var s = phase === 0 ? (0.66 + 0.34 * breathEase(inPhase / 4)) : (phase === 1 ? 1 : (1 - 0.34 * breathEase(inPhase / 4)));
  orb.style.setProperty('--s', s.toFixed(3));
  if(phase !== breath.phase || secLeft !== breath.sec || cyc !== breath.cyc){
    breath.phase = phase; breath.sec = secLeft; breath.cyc = cyc;
    var ph = $('#breathPhase'), sc = $('#breathSec');
    if(ph) ph.textContent = BREATH_PH[phase];
    if(sc) sc.textContent = secLeft + 's · 第 ' + (cyc + 1) + ' 轮';
    $$('#breathSteps i').forEach(function(n, i){ n.classList.toggle('on', i === phase); });
    orb.setAttribute('aria-label', BREATH_PH[phase] + '，还有 ' + secLeft + ' 秒');
  }
  if(!breath.paused) breath.raf = requestAnimationFrame(breathFrame);
}
/* 离开留声机视图 / 页面隐藏时暂停呼吸 rAF，回来时时间轴无缝续上 */
function pauseBreath(){
  if(!breath.on || breath.paused) return;
  breath.paused = true;
  breath.pausedAt = breathNow();
  cancelAnimationFrame(breath.raf); breath.raf = 0;
}
function resumeBreath(){
  if(!breath.on || !breath.paused) return;
  breath.paused = false;
  breath.t0 += breathNow() - breath.pausedAt;
  cancelAnimationFrame(breath.raf);
  breath.raf = requestAnimationFrame(breathFrame);
}
function startBreath(){
  var orb = $('#breathOrb'); if(!orb) return;
  breath.on = true;
  breath.paused = false;
  breath.t0 = breathNow();
  breath.phase = -1; breath.sec = -1; breath.cyc = -1;
  orb.classList.remove('idle'); orb.classList.add('on');
  var btn = $('#breathBtn'); if(btn) btn.textContent = '停下来';
  var line = $('#breathLine'); if(line) line.textContent = '吸气 4s · 屏住 4s · 呼气 4s';
  cancelAnimationFrame(breath.raf);
  breath.raf = requestAnimationFrame(breathFrame);
}
function stopBreath(msg){
  breath.on = false;
  breath.paused = false;
  cancelAnimationFrame(breath.raf); breath.raf = 0;
  var orb = $('#breathOrb');
  if(orb){ orb.style.setProperty('--s', '0.7'); orb.classList.add('idle'); orb.classList.remove('on'); orb.setAttribute('aria-label', '呼吸引导光圈'); }
  var ph = $('#breathPhase'), sc = $('#breathSec');
  if(ph) ph.textContent = '准备好了吗';
  if(sc) sc.textContent = '4 · 4 · 4';
  $$('#breathSteps i').forEach(function(n){ n.classList.remove('on'); });
  var btn = $('#breathBtn'); if(btn) btn.textContent = '开始深呼吸';
  var line = $('#breathLine'); if(line) line.textContent = msg || '吸气 4s · 屏住 4s · 呼气 4s';
}

/* ---- sleep timer: gentle fade of ambient noise + player at zero ---- */
var sleepT = { min: 0, endAt: 0, tickId: 0, fading: false, fadeId: 0 };
function fmtSleep(sec){
  sec = Math.max(0, Math.ceil(sec));
  var m = Math.floor(sec / 60), s = sec % 60;
  return pad2(m) + ':' + pad2(s);
}
function updateSleepUI(){
  var clock = $('#sleepClock'), state = $('#sleepState'), note = $('#sleepNote');
  if(!clock) return;
  if(sleepT.min > 0 && sleepT.endAt){
    var remain = (sleepT.endAt - Date.now()) / 1000;
    if(remain <= 0){ sleepAsleep(); return; }
    clock.textContent = fmtSleep(remain);
    clock.classList.add('on');
    if(state) state.textContent = '还剩 ' + sleepT.min + ' 分钟';
    if(note) note.textContent = '到点自动淡出';
  } else if(sleepT.fading){
    clock.textContent = '00:00';
    clock.classList.add('on');
    if(state) state.textContent = '晚安';
    if(note) note.textContent = '晚安';
  } else {
    clock.textContent = '--:--';
    clock.classList.remove('on');
    if(state) state.textContent = '不定时';
    if(note) note.textContent = '到点自动淡出';
  }
  $$('#sleepSeg button').forEach(function(b){
    b.setAttribute('aria-pressed', (parseInt(b.getAttribute('data-min'), 10) === sleepT.min) ? 'true' : 'false');
  });
}
function setSleepTimer(min){
  clearInterval(sleepT.tickId); sleepT.tickId = 0;
  clearInterval(sleepT.fadeId); sleepT.fadeId = 0;
  sleepT.fading = false;
  sleepT.min = min;
  if(S.audioEl && S.audioEl.volume === 0 && !S.audioEl.paused){
    try { S.audioEl.volume = 1; } catch(e){}
  }
  if(min > 0){
    sleepT.endAt = Date.now() + min * 60000;
    sleepT.tickId = setInterval(updateSleepUI, 500);
    toast('好，' + min + ' 分钟后声音会自己轻轻停下');
  } else {
    sleepT.endAt = 0;
  }
  updateSleepUI();
}
function sleepAsleep(){
  clearInterval(sleepT.tickId); sleepT.tickId = 0;
  sleepT.endAt = 0;
  sleepT.min = 0;
  sleepT.fading = true;
  var had = false;
  Object.keys(mixOn).forEach(function(id){ if(mixOn[id]) had = true; mixOn[id] = false; });
  if(actx){
    Object.keys(mixNodes).forEach(function(id){
      try {
        var g = mixNodes[id].gain.gain;
        var cur = Math.max(0.0001, g.value || 0.0001);
        g.cancelScheduledValues(actx.currentTime);
        g.setValueAtTime(cur, actx.currentTime);
        g.exponentialRampToValueAtTime(0.0001, actx.currentTime + 4.2);
      } catch(e){}
    });
  }
  try { updateMixToggles(); } catch(e){}
  var a = S.audioEl;
  if(a && !a.paused){
    had = true;
    var v0 = a.volume || 1, steps = 42, i = 0;
    sleepT.fadeId = setInterval(function(){
      i++;
      try { a.volume = Math.max(0, v0 * (1 - i / steps)); } catch(e){}
      if(i >= steps){
        clearInterval(sleepT.fadeId); sleepT.fadeId = 0;
        try { a.pause(); a.volume = 1; } catch(e){}
        try { updateVinylVisual(); } catch(e){}
      }
    }, 100);
  }
  try { updateVinylVisual(); } catch(e){}
  updateSleepUI();
  toast(had ? '晚安，声音慢慢淡下去了' : '夜深了，早点休息呀', 'good');
  setTimeout(function(){
    if(sleepT.min === 0 && sleepT.fading){ sleepT.fading = false; updateSleepUI(); }
  }, 4600);
}
/* ---- song timestamp notes (此刻小纸条) ---- */
var SNOTE_KEY = 'yard.songnotes.v1';
var noteTimeAuto = true;
function loadSongNotes(){
  var a = null;
  try { a = JSON.parse(localStorage.getItem(SNOTE_KEY) || '[]'); } catch(e){ a = null; }
  if(!Array.isArray(a)){
    try { localStorage.setItem(SNOTE_KEY, '[]'); } catch(e2){}
    return [];
  }
  var out = [];
  for(var i = 0; i < a.length && out.length < 60; i++){
    var n = a[i];
    if(!n || typeof n !== 'object' || Array.isArray(n)) continue;
    var text = (typeof n.text === 'string') ? n.text.replace(/\s+/g, ' ').trim() : '';
    if(!text) continue;
    var time = (typeof n.time === 'string' && /^\d{1,3}:[0-5]\d$/.test(n.time)) ? n.time : fmtTs(Number(n.sec) || 0);
    var id = (typeof n.id === 'string' && n.id) ? n.id.slice(0, 40) : ('n' + i + '_' + Date.now());
    var t = Number(n.t); if(!isFinite(t)) t = Date.now();
    out.push({ id: id, songId: (n.songId === undefined || n.songId === null) ? '' : n.songId, songTitle: (typeof n.songTitle === 'string') ? n.songTitle.slice(0, 40) : '', time: time, sec: Number(n.sec) || 0, text: text.slice(0, 40), t: t });
  }
  return out;
}
function saveSongNotes(a){
  try { localStorage.setItem(SNOTE_KEY, JSON.stringify(a.slice(-60))); } catch(e){ try { v3QuotaWarn(); } catch(e2){} }
  try { cloudPush('lyric_notes', a.slice(-60)); } catch(e){}
}
function parseTs(s){
  s = String(s || '').trim();
  if(!s) return null;
  var m = /^(\d{1,3}):([0-5]?\d)$/.exec(s);
  if(m) return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  if(/^\d{1,4}(\.\d+)?$/.test(s)) return Math.floor(parseFloat(s));
  return null;
}
function fmtTs(sec){
  sec = Math.max(0, Math.floor(sec || 0));
  var m = Math.floor(sec / 60), s = sec % 60;
  return m + ':' + pad2(s);
}
function syncNoteTimeField(){
  var elT = $('#noteTime'); if(!elT) return;
  if(noteTimeAuto && S.audioEl && !S.audioEl.paused){ elT.value = fmtTs(S.audioEl.currentTime); }
}
function renderSongNotes(){
  var box = $('#songNotes'); if(!box) return;
  clear(box);
  var s = currentSong();
  var all = loadSongNotes();
  var list = s ? all.filter(function(n){ return String(n.songId) === String(s.id); }) : [];
  if(!list.length){
    box.appendChild(el('span', { class: 'note-empty', text: s ? '还没有小纸条' : '放一首歌吧' }));
    return;
  }
  list.forEach(function(n){
    var chip = el('div', { class: 'note-chip' }, [
      el('span', { class: 'nts', text: n.time }),
      el('span', { class: 'ntx', text: n.text }),
      el('button', { type: 'button', class: 'nx', 'aria-label': '取下这张小纸条', text: '×', onclick: function(){
        saveSongNotes(loadSongNotes().filter(function(x){ return x.id !== n.id; }));
        renderSongNotes();
        toast('小纸条取下来啦');
      } })
    ]);
    box.appendChild(chip);
  });
}
function submitSongNote(){
  var s = currentSong();
  if(!s){ toast('先放一首歌，再钉小纸条'); return; }
  var textEl = $('#noteText'), timeEl = $('#noteTime');
  var text = textEl ? textEl.value.trim() : '';
  if(!text){ toast('写一句此刻想说的话吧'); return; }
  var sec = parseTs(timeEl ? timeEl.value : '');
  if(sec === null) sec = (S.audioEl && !S.audioEl.paused) ? Math.floor(S.audioEl.currentTime || 0) : 0;
  var arr = loadSongNotes();
  arr.push({ id: 'n' + Date.now() + Math.floor(Math.random() * 1000), songId: s.id, songTitle: s.title, time: fmtTs(sec), sec: sec, text: text.slice(0, 40), t: Date.now() });
  saveSongNotes(arr);
  if(textEl) textEl.value = '';
  if(timeEl) timeEl.value = '';
  noteTimeAuto = true;
  renderSongNotes();
  toast('小纸条钉在唱片旁啦');
}

/* ============================================================================
   v9 云端同步 hook：今晚队列 / 歌词小纸条
   ============================================================================ */
function queueApplyCloud(val, meta){
  if(!val || typeof val !== 'object' || Array.isArray(val) || !Array.isArray(val.items)) return true;
  var q = { items: [], cur: -1, mode: 'loop' };
  var seen = {};
  val.items.slice(0, 80).forEach(function(it){
    var t = sanitizeTrack(it);
    if(t && !seen[t.key]){ seen[t.key] = 1; q.items.push(t); }
  });
  var c = parseInt(val.cur, 10);
  q.cur = (isFinite(c) && c >= 0 && c < q.items.length) ? c : (q.items.length ? 0 : -1);
  q.mode = (val.mode === 'loop' || val.mode === 'one' || val.mode === 'shuffle') ? val.mode : 'loop';
  /* 绝不打断正在播放的音频：正在唱的那首还在新队列里，就让指针留在它身上 */
  var playing = null;
  try { playing = currentTrack(); } catch(e){}
  var playingNow = false;
  try { playingNow = !!(S.audioEl && !S.audioEl.paused); } catch(e){}
  if(playing && playingNow){
    var pi = -1;
    q.items.forEach(function(it, i){ if(it.key === playing.key) pi = i; });
    if(pi >= 0) q.cur = pi;
  }
  var incoming = '', prev = '';
  try {
    incoming = JSON.stringify({ items: q.items, cur: q.cur, mode: q.mode });
    prev = JSON.stringify({ items: queue.items, cur: queue.cur, mode: queue.mode });
  } catch(e){ return true; }
  if(incoming === prev) return true;
  var grew = q.items.length > queue.items.length;
  queue.items = q.items;
  queue.cur = q.cur;
  queue.mode = q.mode;
  persistQueue();
  try { renderQueue(); } catch(e){}
  try { updateTransportUI(); } catch(e){}
  if(!meta.silent && grew){
    var from = (meta.updated_by && meta.updated_by !== S.me) ? nick(meta.updated_by) + ' ' : '';
    toast(from + '往留声机今晚队列里加歌啦', 'good');
  }
  return true;
}
function notesApplyCloud(val, meta){
  if(!Array.isArray(val)) return true;
  var clean = [];
  for(var i = 0; i < val.length && clean.length < 60; i++){
    var n = val[i];
    if(!n || typeof n !== 'object' || Array.isArray(n)) continue;
    var text = (typeof n.text === 'string') ? n.text.replace(/\s+/g, ' ').trim() : '';
    if(!text) continue;
    var sec = Number(n.sec) || 0;
    var time = (typeof n.time === 'string' && /^\d{1,3}:[0-5]\d$/.test(n.time)) ? n.time : fmtTs(sec);
    clean.push({
      id: (typeof n.id === 'string' && n.id) ? n.id.slice(0, 40) : ('n' + i + '_' + Date.now()),
      songId: (n.songId === undefined || n.songId === null) ? '' : n.songId,
      songTitle: (typeof n.songTitle === 'string') ? n.songTitle.slice(0, 40) : '',
      time: time, sec: sec, text: text.slice(0, 40),
      t: isFinite(Number(n.t)) ? Number(n.t) : Date.now()
    });
  }
  var incoming = '', prev = '';
  try { incoming = JSON.stringify(clean); prev = JSON.stringify(loadSongNotes()); } catch(e){ return true; }
  if(incoming === prev) return true;
  try { localStorage.setItem(SNOTE_KEY, JSON.stringify(clean)); } catch(e){ return true; }
  try { renderSongNotes(); } catch(e){}
  if(!meta.silent) toast('歌词小纸条更新啦', 'good');
  return true;
}

/* 绑定 4-4-4 深呼吸、助眠定时、此刻小纸条 */
function setupMusicSleep(){
  var brb = $('#breathBtn');
  if(brb) brb.addEventListener('click', function(){ if(breath.on) stopBreath(); else startBreath(); });
  var seg = $('#sleepSeg');
  if(seg) seg.addEventListener('click', function(e){
    var b = e.target.closest ? e.target.closest('button[data-min]') : null;
    if(!b) return;
    setSleepTimer(parseInt(b.getAttribute('data-min'), 10) || 0);
  });
  updateSleepUI();
  var nf = $('#noteForm');
  if(nf) nf.addEventListener('submit', function(e){ e.preventDefault(); submitSongNote(); });
  var nt = $('#noteTime');
  if(nt){
    nt.addEventListener('input', function(){ noteTimeAuto = false; });
    nt.addEventListener('blur', function(){ if(!nt.value.trim()){ noteTimeAuto = true; syncNoteTimeField(); } });
  }
}

export {
  mixVol, buildBuffers, ensureAudio, startMix, applyMixGains, toggleMix, stopAllMix, updateMixToggles, setupMixer, currentSong, setupMusic, updateVinylVisual, renderNowPlaying, stepSong, renderSongs, likeSong, breathNow, breathEase, breathFrame, pauseBreath, resumeBreath, startBreath, stopBreath, fmtSleep, updateSleepUI, setSleepTimer, sleepAsleep, loadSongNotes, saveSongNotes, parseTs, fmtTs, syncNoteTimeField, renderSongNotes, submitSongNote, AudioCtor, actx, mixVols, MIX_MAX, MIX_DEFS, MIX_SUB_UNUSED, nowKey, breath, BREATH_PH, sleepT, SNOTE_KEY, noteTimeAuto, setupMusicSleep,
  MUSIC_SERVER_KEY, DEFAULT_MUSIC_SERVER, PLAYLIST_KEY, LOCAL_AUDIO_DB, SRC_LABEL, searchTracks, fetchItunes, runSearch, loadReco, playTrackAt, playTrackNow, queueAdd, queueInsertNext, queueMove, queueRemoveAt, resolveTrackSource, parseLyricsPayload, importLocalFiles,
  queueApplyCloud, notesApplyCloud,
  sharePlaylistToTA, acceptSharedPlaylist
};
