/* ============================================================================
   sync.js · v6 免服务器双端共享（信封链接 + 双人同频暗号 + 小院回忆备份）
   职责：
   A) 信封链接：把单件礼物（慢信 / 刮刮乐 / 孔明灯 / 电影票）用
      CompressionStream('deflate-raw') + base64url 编进 #gift=…（不支持压缩时
      自动回退 UTF-8 base64url），对方打开即弹「收到一份来自 TA 的信封」。
   B) 双人同频：同机多标签 BroadcastChannel('couple-yard-sync') 秒同步 +
      跨设备手动交换 SDP「同频暗号」（WebRTC DataChannel，零第三方脚本/信令）。
   C) 门牌弹层附加两块：双人同频状态/暗号、小院回忆备份（导出 / 导入 JSON）。
   安全：所有远端消息与信封都做 schema 校验 + 长度上限 + 频率限流 + 纯文本防 XSS。
   ============================================================================ */
import {
  $, $$, S, el, icon, openSheet, closeSheet, sheetHeader, toast, nick, otherSlot,
  v3Clean, v3CleanMulti, v3Id, v3Download, apiPost, refresh, rerenderAll,
  renderBrand, yardTitle, addSettingsExtra, pad2, openSettingsSheet
} from './core.js';
import {
  loadSealed, saveSealed, renderSealed, scratchAddCustom, scratchLoad, renderScratch,
  updateJournalBadges, applyJournalTab, waxSealSvg, whenHtml, scratch, SCRATCH_CATS,
  polaLoad, renderPolaroids
} from './journal.js';
import {
  applyScene, FX, loadLanterns, saveLanterns, renderLanternCount, playLanternChime,
  launchPlane, plantLoad
} from './yard.js';
import { blindLoad, renderBlind } from './games-blind.js';
import { LB_reload, LB_applyLocalState } from './local.js';
import { spawnDanmaku, fireBurst, REACT_BURSTS, runCountdown, applyWatchFromSync } from './cinema.js';
import { acceptSharedPlaylist } from './music.js';
import { cloudReady } from './cloud.js';

/* ============================================================
   0) 通用小工具
   ============================================================ */
var SELF_ID = 't' + Date.now().toString(36) + Math.floor(Math.random() * 1679616).toString(36);
var msgSeq = 0;
function setTxt(node, txt){
  if(node && node.textContent !== txt) node.textContent = txt;
}
function copyText(txt){
  txt = String(txt || '');
  if(navigator.clipboard && navigator.clipboard.writeText){
    return navigator.clipboard.writeText(txt).then(function(){ return true; }, function(){ return legacyCopy(txt); });
  }
  return Promise.resolve(legacyCopy(txt));
}
function legacyCopy(txt){
  try {
    var ta = document.createElement('textarea');
    ta.value = txt;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    try { ta.focus(); ta.select(); } catch(e){}
    var ok = false;
    try { ok = document.execCommand('copy'); } catch(e){ ok = false; }
    if(ta.parentNode) ta.parentNode.removeChild(ta);
    return !!ok;
  } catch(e){ return false; }
}

/* ============================================================
   1) 信封链接 · 编解码与校验
   ============================================================ */
var GIFT_MAX_TOKEN = 12000;        /* 链接里 token 的字符上限（超长直接拒绝，不尝试解压） */
var GIFT_MAX_JSON = 64 * 1024;     /* 解压后 JSON 字节上限，防压缩炸弹 */
var GIFT_LABEL = { letter: '封蜡慢信', scratch: '刮刮乐心愿卡', lantern: '夜空孔明灯', movie: '今晚的电影票', watch: '今晚共看', playlist: '今晚歌单' };
/* 信封里的链接只收干净的 http(s)：无空白/控制字符、带域名（localhost 也放行） */
function giftHttpUrl(v, max){
  if(!isStr(v)) return '';
  var s = v.trim();
  if(!s || s.length > (max || 400)) return '';
  if(!/^https?:\/\//i.test(s)) return '';
  if(/[\u0000-\u001F\u007F\s]/.test(s)) return '';
  try {
    var u = new URL(s);
    if(u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    var h = String(u.hostname || '').toLowerCase();
    if(!h || (h.indexOf('.') === -1 && h !== 'localhost')) return '';
    return u.href;
  } catch(e){ return ''; }
}

function bytesToB64u(u8){
  var s = '', CH = 0x8000;
  for(var i = 0; i < u8.length; i += CH){
    s += String.fromCharCode.apply(null, u8.subarray(i, Math.min(u8.length, i + CH)));
  }
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function b64uToBytes(str){
  if(!str || !/^[A-Za-z0-9_-]+$/.test(str)) throw new Error('bad b64u');
  var b = str.replace(/-/g, '+').replace(/_/g, '/');
  while(b.length % 4) b += '=';
  var bin = atob(b);
  var out = new Uint8Array(bin.length);
  for(var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function hasStreams(){
  return typeof CompressionStream === 'function' && typeof DecompressionStream === 'function' &&
         typeof Blob === 'function' && typeof Response === 'function' && typeof TextEncoder === 'function';
}
function deflateRaw(u8){
  var cs = new CompressionStream('deflate-raw');
  var stream = new Blob([u8]).stream().pipeThrough(cs);
  return new Response(stream).arrayBuffer().then(function(buf){ return new Uint8Array(buf); });
}
async function inflateRaw(u8, maxBytes){
  var ds = new DecompressionStream('deflate-raw');
  var stream = new Blob([u8]).stream().pipeThrough(ds);
  var reader = stream.getReader();
  var chunks = [], total = 0;
  try {
    while(true){
      var r = await reader.read();
      if(r.done) break;
      total += r.value.length;
      if(total > maxBytes){ try { reader.cancel(); } catch(e){} throw new Error('too big'); }
      chunks.push(r.value);
    }
  } finally { try { reader.releaseLock(); } catch(e){} }
  var out = new Uint8Array(total), off = 0;
  for(var i = 0; i < chunks.length; i++){ out.set(chunks[i], off); off += chunks[i].length; }
  return out;
}
/* token = 'z' + base64url(deflate-raw(json)) 或 'r' + base64url(json) */
async function packToken(obj){
  var json = JSON.stringify(obj);
  var bytes = new TextEncoder().encode(json);
  if(hasStreams()){
    try {
      var z = await deflateRaw(bytes);
      if(z.length > 0) return 'z' + bytesToB64u(z);
    } catch(e){ /* 不支持 deflate-raw 的浏览器自动回退无压缩 */ }
  }
  return 'r' + bytesToB64u(bytes);
}
async function unpackToken(token, maxBytes, maxToken){
  if(typeof token !== 'string') throw new Error('bad token');
  maxToken = maxToken || GIFT_MAX_TOKEN;
  if(token.length < 2 || token.length > maxToken) throw new Error('bad token length');
  var mode = token.charAt(0);
  var raw = b64uToBytes(token.slice(1));
  if(raw.length > maxBytes) throw new Error('too big');
  if(mode === 'z'){
    if(!hasStreams()) throw new Error('no streams');
    raw = await inflateRaw(raw, maxBytes);
  } else if(mode !== 'r'){
    throw new Error('bad token mode');
  }
  var text = new TextDecoder('utf-8', { fatal: true }).decode(raw);
  return JSON.parse(text);
}

/* 严格 schema 校验 + 长度上限 + 纯文本清洗（任何多余字段一律丢掉） */
function isStr(v){ return typeof v === 'string'; }
function validateGift(o){
  if(!o || typeof o !== 'object' || Array.isArray(o)) return null;
  if(o.v !== 1) return null;
  var k = o.k;
  if(!GIFT_LABEL[k]) return null;
  var d = o.d;
  if(!d || typeof d !== 'object' || Array.isArray(d)) return null;
  var from = isStr(o.n) ? v3Clean(o.n, 12) : '';
  var by = (d.by === 'b') ? 'b' : 'a';
  if(k === 'letter'){
    if(!isStr(d.when) || !isStr(d.body)) return null;
    var when = v3Clean(d.when, 14);
    var body = v3CleanMulti(d.body, 300);
    if(!when || !body) return null;
    return { kind: k, from: from, data: { when: when, body: body, by: by } };
  }
  if(k === 'scratch'){
    if(!isStr(d.text)) return null;
    var text = v3CleanMulti(d.text, 80);
    if(!text) return null;
    var cat = SCRATCH_CATS.indexOf(d.cat) >= 0 ? d.cat : '自定义惊喜';
    var sign = isStr(d.sign) ? v3Clean(d.sign, 12) : '';
    return { kind: k, from: from, data: { text: text, cat: cat, sign: sign, by: by } };
  }
  if(k === 'lantern'){
    if(!isStr(d.text)) return null;
    var lt = v3Clean(d.text, 60);
    if(!lt) return null;
    var color = (d.color === 'peach' || d.color === 'moon') ? d.color : 'warm';
    return { kind: k, from: from, data: { text: lt, color: color, by: by } };
  }
  if(k === 'watch'){
    /* v7：今晚共看卡片（普通播放页，不做 iframe 硬嵌） */
    var wurl = giftHttpUrl(d.url, 400);
    if(!wurl) return null;
    var wtitle = isStr(d.title) ? v3Clean(d.title, 40) : '';
    var wsite = isStr(d.site) ? v3Clean(d.site, 16) : '';
    return { kind: k, from: from, data: { url: wurl, title: wtitle, site: wsite, by: by } };
  }
  if(k === 'playlist'){
    /* v7：今晚歌单（只装线上曲目：mhub 整首 / iTunes 试听，绝不装本地音频） */
    if(!Array.isArray(d.items)) return null;
    var items = [];
    for(var pi = 0; pi < d.items.length && items.length < 8; pi++){
      var it = d.items[pi];
      if(!it || typeof it !== 'object' || Array.isArray(it)) continue;
      if(!isStr(it.t)) continue;
      var ttl = v3Clean(it.t, 80);
      if(!ttl) continue;
      var src = (it.s === 'mhub' || it.s === 'itunes') ? it.s : '';
      if(!src) continue;
      var tid = isStr(it.id) ? String(it.id).trim() : '';
      if(!/^[A-Za-z0-9_-]{1,40}$/.test(tid)) continue;
      var plat = isStr(it.p) ? String(it.p).trim() : '';
      if(!/^[a-z0-9_-]{2,20}$/i.test(plat)) plat = (src === 'itunes' ? 'itunes' : 'applemusic');
      var art = isStr(it.a) ? v3Clean(it.a, 60) : '';
      var cov = isStr(it.c) ? giftHttpUrl(it.c, 400) : '';
      var q = isStr(it.q) ? v3Clean(it.q, 120) : '';
      var pv = '';
      if(src === 'itunes'){
        pv = isStr(it.pv) ? giftHttpUrl(it.pv, 500) : '';
        if(!pv) continue;
        plat = 'itunes';
      }
      var dur = parseInt(it.d, 10);
      if(!isFinite(dur) || dur < 0) dur = 0;
      if(dur > 3600) dur = 3600;
      items.push({ t: ttl, s: src, p: plat, id: tid, a: art, c: cov, q: q, pv: pv, d: dur });
    }
    if(!items.length) return null;
    return { kind: k, from: from, data: { items: items, by: by } };
  }
  /* movie */
  if(!isStr(d.title)) return null;
  var title = v3Clean(d.title, 40);
  if(!title) return null;
  var genre = isStr(d.genre) ? v3Clean(d.genre, 14) : '';
  var runtime = parseInt(d.runtime, 10);
  if(!isFinite(runtime) || runtime < 0) runtime = 0;
  if(runtime > 400) runtime = 400;
  var url = isStr(d.url) ? v3Clean(d.url, 300) : '';
  if(url && !/^https?:\/\//i.test(url)) url = '';
  var note = isStr(d.note) ? v3Clean(d.note, 80) : '';
  return { kind: k, from: from, data: { title: title, genre: genre, runtime: runtime, url: url, note: note, by: by } };
}

function clearGiftHash(){
  try { history.replaceState(null, '', location.pathname + location.search); }
  catch(e){ try { location.hash = ''; } catch(e2){} }
}

var giftBusy = false;
function checkGiftHash(){
  var h = '';
  try { h = String(location.hash || ''); } catch(e){ return; }
  if(h.indexOf('#gift=') !== 0) return;
  if(giftBusy) return;
  giftBusy = true;
  var token = h.slice(6);
  try { token = decodeURIComponent(token); } catch(e){}
  unpackToken(token, GIFT_MAX_JSON, GIFT_MAX_TOKEN).then(function(obj){
    giftBusy = false;
    var g = validateGift(obj);
    if(!g) throw new Error('bad gift schema');
    openGiftSheet(g);
  }).catch(function(){
    giftBusy = false;
    clearGiftHash();
    toast('这封信封好像有点破损，没能打开', 'warn');
  });
}

/* ---- 信封弹层（所有用户内容一律 textContent 纯文本渲染） ---- */
function giftPreview(g){
  var d = g.data;
  var card = el('div', { class: 'gift-card gift-' + g.kind });
  var kindIco = g.kind === 'movie' ? 'film' : (g.kind === 'lantern' ? 'lantern' : (g.kind === 'scratch' ? 'star' : (g.kind === 'watch' ? 'film' : (g.kind === 'playlist' ? 'note' : 'mail'))));
  card.appendChild(el('div', { class: 'gift-from' }, [
    el('span', { class: 'gift-kind' }, [icon(kindIco, 'sm'), GIFT_LABEL[g.kind]]),
    el('small', { text: (g.from || 'TA') + ' 寄来' })
  ]));
  if(g.kind === 'letter'){
    card.appendChild(el('div', { class: 'gift-when', html: whenHtml(d.when, 'b') }));
    card.appendChild(el('p', { class: 'gift-body', text: d.body }));
    card.appendChild(el('div', { class: 'gift-sign', text: '—— ' + (g.from || nick(d.by)) + ' 封好' }));
  } else if(g.kind === 'scratch'){
    var foil = el('div', { class: 'gift-foil' });
    foil.appendChild(el('span', { class: 'gift-foil-tag', text: d.cat }));
    foil.appendChild(el('p', { class: 'gift-foil-text', text: d.text }));
    if(d.sign) foil.appendChild(el('span', { class: 'gift-foil-sign', text: '—— ' + d.sign }));
    card.appendChild(foil);
    card.appendChild(el('p', { class: 'gift-meta', text: '收下后它会变成一张全新的金箔卡，等你亲手刮开。' }));
  } else if(g.kind === 'lantern'){
    var lwrap = el('div', { class: 'gift-lantern' });
    var lic = el('span', { class: 'gift-lantern-ico sw-' + d.color });
    lic.appendChild(icon('lantern'));
    lwrap.appendChild(lic);
    lwrap.appendChild(el('p', { class: 'gift-body', text: d.text }));
    card.appendChild(lwrap);
    card.appendChild(el('p', { class: 'gift-meta', text: '收下后这盏灯会飘进你今晚的夜空里。' }));
  } else if(g.kind === 'watch'){
    var wbox = el('div', { class:'gift-watch' });
    wbox.appendChild(el('span', { class:'gift-watch-site', text: d.site || '播放页' }));
    wbox.appendChild(el('h4', { text: d.title || '今晚共看 · 直达片页' }));
    wbox.appendChild(el('p', { class:'gift-watch-url', text: d.url.replace(/^https?:\/\//i, '') }));
    card.appendChild(wbox);
    card.appendChild(el('p', { class:'gift-meta', text: '收下后会在你的草坪幕布上贴出同一张今晚共看卡片，点一下「去打开这部片」就用你自己登录好的会员去播。' }));
  } else if(g.kind === 'playlist'){
    var pl = el('div', { class:'gift-playlist' });
    d.items.forEach(function(it, idx){
      var thumb = null;
      if(it.c){
        thumb = el('img', { class:'gift-pl-cover', src: it.c, alt:'', loading:'lazy', decoding:'async' });
        thumb.addEventListener('error', function(){ if(thumb.parentNode){ var fb = el('span', { class:'gift-pl-ic' }, icon('note','sm')); thumb.parentNode.replaceChild(fb, thumb); } });
      } else {
        thumb = el('span', { class:'gift-pl-ic' }, icon('note','sm'));
      }
      pl.appendChild(el('div', { class:'gift-pl-row' }, [
        el('span', { class:'gift-pl-no', text: String(idx + 1) }),
        thumb,
        el('span', { class:'gift-pl-tx' }, [
          el('b', { text: it.t }),
          el('small', { text: (it.a || '未知歌手') + (it.s === 'itunes' ? ' · iTunes 30s 试听' : ' · mhub 整首') })
        ])
      ]));
    });
    card.appendChild(pl);
    card.appendChild(el('p', { class:'gift-meta', text: '收下后这几首歌会排着队进你的今晚队列，一首都不丢。' }));
  } else {
    var tk = el('div', { class: 'gift-ticket' });
    tk.appendChild(el('h4', { text: d.title }));
    var tags = el('div', { class: 'gift-tags' });
    if(d.genre) tags.appendChild(el('span', { class: 'pill soft', text: d.genre }));
    if(d.runtime) tags.appendChild(el('span', { class: 'pill', text: d.runtime + ' 分钟' }));
    tags.appendChild(el('span', { class: 'pill', text: '双人票 · 2 位' }));
    tk.appendChild(tags);
    if(d.note) tk.appendChild(el('p', { class: 'gift-ticket-note', text: '“' + d.note + '”' }));
    card.appendChild(tk);
    card.appendChild(el('p', { class: 'gift-meta', text: '收下后会夹进你的想看片单里。' }));
  }
  return card;
}

function acceptGift(g){
  var d = g.data;
  try {
    if(g.kind === 'letter'){
      var arr = loadSealed();
      arr.push({ id: v3Id('s'), when: d.when, by: d.by, t: Date.now(), body: d.body });
      saveSealed(arr);
      renderSealed();
      try { updateJournalBadges(); } catch(e){}
      return Promise.resolve();
    }
    if(g.kind === 'scratch'){
      var ok = scratchAddCustom(d.text, d.cat, d.sign);
      if(!ok) return Promise.reject(new Error('scratch failed'));
      try { updateJournalBadges(); } catch(e){}
      return Promise.resolve();
    }
    if(g.kind === 'lantern'){
      var list = loadLanterns();
      var item = { id: v3Id('l'), text: d.text, color: d.color, t: Date.now() };
      list.push(item);
      saveLanterns(list);
      try { FX.launchLantern(item); } catch(e){}
      try { renderLanternCount(); } catch(e){}
      try { playLanternChime(); } catch(e){}
      return Promise.resolve();
    }
    if(g.kind === 'movie'){
      return apiPost('api/movies', { title: d.title, genre: d.genre, runtime: d.runtime, url: d.url, note: d.note }).then(function(){
        return refresh();
      });
    }
    if(g.kind === 'watch'){
      var wgot = applyWatchFromSync({ url: d.url, title: d.title, site: d.site });
      if(!wgot) return Promise.reject(new Error('watch failed'));
      return Promise.resolve('收下啦 · 今晚共看卡片已经贴在你的幕布上');
    }
    if(g.kind === 'playlist'){
      var got = acceptSharedPlaylist(d.items);
      if(!got) return Promise.reject(new Error('playlist failed'));
      return Promise.resolve('收下啦 · ' + got + ' 首歌排进了你的今晚队列');
    }
    return Promise.reject(new Error('unknown gift'));
  } catch(err){ return Promise.reject(err); }
}

function goToGiftLanding(kind){
  try {
    if(kind === 'letter' || kind === 'scratch'){
      if(S.setView) S.setView('mailbox');
      applyJournalTab(kind === 'letter' ? 'letters' : 'scratch');
      setTimeout(function(){
        var sec = $(kind === 'letter' ? '#waxSection' : '#scratchSection');
        if(sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 220);
    } else if(kind === 'movie'){
      if(S.setView) S.setView('screening');
    } else if(kind === 'watch'){
      if(S.setView) S.setView('screening');
      setTimeout(function(){
        var st = $('#dmStage');
        if(st && st.scrollIntoView) st.scrollIntoView({ behavior:'smooth', block:'center' });
      }, 220);
    } else if(kind === 'playlist'){
      if(S.setView) S.setView('music');
      setTimeout(function(){
        var qc = $('#queueCard');
        if(qc && qc.scrollIntoView) qc.scrollIntoView({ behavior:'smooth', block:'center' });
      }, 220);
    } else if(kind === 'lantern'){
      if(S.setView) S.setView('yard');
    }
  } catch(e){}
}

function openGiftSheet(g){
  openSheet(function(root){
    root.appendChild(sheetHeader('一只寄给你的信封'));
    var hero = el('div', { class: 'gift-hero' });
    var seal = el('div', { class: 'gift-seal', html: waxSealSvg() });
    hero.appendChild(seal);
    hero.appendChild(el('h4', { id: 'giftTitle', text: '收到一份来自 TA 的信封' }));
    hero.appendChild(el('p', { class: 'soft tiny', text: (g.from ? '「' + g.from + '」' : 'TA') + ' 把一份' + GIFT_LABEL[g.kind] + '塞进了信封，寄给了你。' }));
    root.appendChild(hero);
    root.appendChild(giftPreview(g));
    var acts = el('div', { class: 'gift-acts' });
    var noBtn = el('button', { type: 'button', class: 'btn ghost', id: 'giftDecline', text: '先不收' });
    noBtn.addEventListener('click', function(){
      closeSheet();
      clearGiftHash();
      toast('好的，这份信封先放回抽屉里啦');
    });
    var yesBtn = el('button', { type: 'button', class: 'btn', id: 'giftAccept', text: '收下 ♥' });
    yesBtn.addEventListener('click', function(){
      if(yesBtn.disabled) return;
      yesBtn.disabled = true;
      acceptGift(g).then(function(msg){
        closeSheet();
        clearGiftHash();
        toast(msg || '收下啦，已经放进你的小院', 'good');
        goToGiftLanding(g.kind);
      }).catch(function(){
        yesBtn.disabled = false;
        toast('这封信封没放进小院，稍后再试一次', 'warn');
      });
    });
    acts.appendChild(noBtn);
    acts.appendChild(yesBtn);
    root.appendChild(acts);
    root.appendChild(el('p', { class: 'soft tiny', style: 'margin-top:8px;text-align:center;line-height:1.55', text: '收下后只存在你的浏览器里，不会上传到任何地方。' }));
  }, { kind: 'gift' });
}

/* ---- 发出礼物：生成 #gift= 链接 + 复制弹层 ---- */
function shareGift(kind, data){
  if(!S.data) return Promise.resolve('');
  var payload = { v: 1, k: kind, n: nick(S.me || 'a'), d: data || {} };
  return packToken(payload).then(function(token){
    var base = String(location.href || '').split('#')[0];
    return base + '#gift=' + token;
  }).then(function(link){
    var peek = '';
    if(kind === 'playlist' && data && Array.isArray(data.items)){
      peek = data.items.slice(0, 3).map(function(x){ return '《' + x.t + '》'; }).join(' ');
      if(data.items.length > 3) peek += ' 等 ' + data.items.length + ' 首';
    } else if(kind === 'watch' && data){
      peek = (data.site ? data.site + ' · ' : '') + (data.title || '今晚共看 · 直达片页');
    }
    openShareSheet(kind, link, peek);
    copyText(link).then(function(ok){
      if(ok) toast('信封链接已经复制好啦，直接发给 TA 吧', 'good');
    });
    return link;
  }).catch(function(){
    toast('信封没能封好，再试一次吧', 'warn');
    return '';
  });
}

var SHARE_TIP = {
  watch: 'TA 点开收下后，幕布上会贴出同一张今晚共看卡片，点一下就能打开同一部片。',
  playlist: 'TA 点开收下后，这几首线上歌曲会排进她的今晚队列（本地音频带不进信封）。'
};
function openShareSheet(kind, link, peek){
  openSheet(function(root){
    root.appendChild(sheetHeader('封好一份' + (GIFT_LABEL[kind] || '心意')));
    if(peek){
      root.appendChild(el('div', { class:'share-peek' }, [
        icon(kind === 'playlist' ? 'note' : 'film', 'sm'),
        el('span', { text: peek })
      ]));
    }
    root.appendChild(el('p', { class: 'soft tiny share-note', style: 'margin-bottom:10px', text: '这是一只不用服务器的信封：链接本身就装着这份心意，TA 在手机或电脑上打开，就能收到。' + (SHARE_TIP[kind] ? (' ' + SHARE_TIP[kind]) : '') }));
    var row = el('div', { class: 'share-link-row' });
    var inp = el('input', { type: 'text', id: 'giftLinkInput', readonly: 'readonly', 'aria-label': '信封链接' });
    inp.value = link;
    inp.addEventListener('focus', function(){ try { inp.select(); } catch(e){} });
    var cp = el('button', { type: 'button', class: 'btn', id: 'giftLinkCopy', text: '复制链接' });
    cp.addEventListener('click', function(){
      copyText(link).then(function(ok){
        if(ok) toast('信封链接复制好啦，发给 TA 吧', 'good');
        else { try { inp.focus(); inp.select(); } catch(e){} toast('没自动复制上，长按上面的链接手动复制吧', 'warn'); }
      });
    });
    row.appendChild(inp);
    row.appendChild(cp);
    root.appendChild(row);
    root.appendChild(el('p', { class: 'soft tiny share-note', text: '小提醒：链接很长是正常的，它把整封信都装进去了；发的时候别被聊天软件截断哦。' }));
  }, { kind: 'share' });
}

/* ============================================================
   2) 双人同频 · BroadcastChannel（同机多标签）+ WebRTC 手动 SDP 暗号
   ============================================================ */
var SYNC_KEY = 'yard.sync.on';
var CH_NAME = 'couple-yard-sync';
var syncOn = false;
var ch = null;
var bcPeers = {};
var rateLog = [];
var seenMsg = {}, seenOrder = [];

function postCh(m){ if(ch){ try { ch.postMessage(m); } catch(e){} } }
function enableChannel(){
  if(ch || typeof BroadcastChannel === 'undefined') return;
  try {
    ch = new BroadcastChannel(CH_NAME);
    ch.onmessage = function(ev){ handleRemote(ev.data, 'bc'); };
    postCh({ v: 1, t: 'hello', src: SELF_ID });
  } catch(e){ ch = null; }
}
function closeChannel(){
  if(ch){ try { ch.close(); } catch(e){} }
  ch = null;
  bcPeers = {};
}
function setSyncEnabled(on){
  on = !!on;
  if(on === syncOn && (on ? !!ch : !rtc.connected)) { syncUI(); return; }
  syncOn = on;
  try { if(on) localStorage.setItem(SYNC_KEY, '1'); else localStorage.removeItem(SYNC_KEY); } catch(e){}
  if(on){
    enableChannel();
    postCh({ v: 1, t: 'hello', src: SELF_ID });
    toast('同频打开啦 · 另一页小院会跟着一起同步', 'good');
  } else {
    closeChannel();
    rtcClose(true);
  }
  syncUI();
}

function syncSend(type, payload){
  if(!S.data) return;
  var dcOpen = !!(rtc.dc && rtc.dc.readyState === 'open');
  if(!syncOn && !dcOpen) return;
  var m = { v: 1, t: type, src: SELF_ID, id: SELF_ID + '-' + (++msgSeq), ts: Date.now() };
  if(payload){ for(var k in payload){ if(Object.prototype.hasOwnProperty.call(payload, k)) m[k] = payload[k]; } }
  var str = '';
  try { str = JSON.stringify(m); } catch(e){ return; }
  if(str.length > 4000) return;
  if(ch){ try { ch.postMessage(m); } catch(e){} }
  if(dcOpen){ try { rtc.dc.send(str); } catch(e){} }
}

function handleRemote(raw, transport){
  if(!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
  if(raw.v !== 1 || typeof raw.t !== 'string') return;
  if(raw.src && raw.src === SELF_ID) return;
  var t = raw.t;
  if(t === 'hello' || t === 'hi'){
    if(typeof raw.src === 'string' && raw.src.length <= 40){
      bcPeers[raw.src] = Date.now();
      if(t === 'hello' && transport === 'bc') postCh({ v: 1, t: 'hi', src: SELF_ID });
    }
    syncUI();
    return;
  }
  var now = Date.now();
  /* 频率限流：2 秒内最多 24 条，防刷屏 */
  while(rateLog.length && now - rateLog[0] > 2000) rateLog.shift();
  if(rateLog.length >= 24) return;
  rateLog.push(now);
  /* 消息去重（同机 BC + 跨设备 WebRTC 可能各送一份） */
  var mid = (typeof raw.id === 'string' && raw.id.length <= 80) ? raw.id : '';
  if(mid){
    if(seenMsg[mid]) return;
    seenMsg[mid] = 1; seenOrder.push(mid);
    if(seenOrder.length > 160){ var old = seenOrder.shift(); delete seenMsg[old]; }
  }
  var other = otherSlot(S.me || 'a');
  if(t === 'scene'){
    var sc = raw.scene;
    if(['dawn', 'noon', 'sunset', 'night'].indexOf(sc) < 0) return;
    S.scene = sc;
    S.rain = !!raw.rain;
    try { sessionStorage.setItem('yard.scene', sc); sessionStorage.setItem('yard.rain', S.rain ? '1' : '0'); } catch(e){}
    try { applyScene(); } catch(e){}
    return;
  }
  if(t === 'dm'){
    var dtext = v3Clean(raw.text, 24);
    if(!dtext) return;
    if(S.view !== 'screening') return;
    var dmid = (typeof raw.dmId === 'number' || typeof raw.dmId === 'string') ? raw.dmId : ('r' + now + Math.floor(Math.random() * 1000));
    try { spawnDanmaku({ id: dmid, by: other, text: dtext }); } catch(e){}
    return;
  }
  if(t === 'burst'){
    var bi = parseInt(raw.i, 10);
    if(!(bi >= 0 && bi < REACT_BURSTS.length)) return;
    if(S.view !== 'screening') return;
    try { fireBurst(REACT_BURSTS[bi]); } catch(e){}
    return;
  }
  if(t === 'sync'){
    var target = Number(raw.target);
    if(!isFinite(target) || target < now - 120000 || target > now + 120000) return;
    if(S._syncRemoteAt === target) return;
    S._syncRemoteAt = target;
    try { LB_reload(); } catch(e){}
    try {
      if(S.data && S.data.movies){
        S.data.movies.syncTarget = target;
        S.data.movies.syncBy = other;
        S.data.movies.syncSeq = (S.data.movies.syncSeq || 0) + 1;
      }
    } catch(e){}
    var remain = Math.max(1, Math.ceil((target - now) / 1000));
    if(remain > 10) remain = 10;
    try { runCountdown(target, remain); } catch(e){}
    try { refresh(); } catch(e){}
    toast(nick(other) + ' 发起了' + (remain > 1 ? ' 3·2·1 ' : '') + '同步开播', 'good');
    return;
  }
  if(t === 'plane'){
    var ptext = v3Clean(raw.text, 24);
    if(!ptext) return;
    if(S.view === 'yard'){
      try { launchPlane(ptext, { remote: true }); } catch(e){}
    } else {
      toast('接到 ' + nick(other) + ' 的纸飞机 · ' + ptext + ' ♥', 'good');
    }
    return;
  }
  if(t === 'lantern'){
    var ltext = v3Clean(raw.text, 60);
    if(!ltext) return;
    var lcolor = (raw.color === 'peach' || raw.color === 'moon') ? raw.color : 'warm';
    var list = loadLanterns();
    var item = null;
    for(var li = 0; li < list.length; li++){
      if(list[li].text === ltext && list[li].color === lcolor && Math.abs((list[li].t || 0) - now) < 8000){ item = list[li]; break; }
    }
    if(!item){
      item = { id: v3Id('l'), text: ltext, color: lcolor, t: now };
      list.push(item);
      saveLanterns(list);
    }
    try { FX.launchLantern(item); } catch(e){}
    try { renderLanternCount(); } catch(e){}
    try { playLanternChime(); } catch(e){}
    toast(nick(other) + ' 在夜空里放了一盏孔明灯', 'good');
    return;
  }
  if(t === 'watch'){
    /* v7 同频：TA 一贴播放页链接，你屏幕的幕布上也立刻贴出同一张「今晚共看」卡片 */
    var wgot = null;
    try { wgot = applyWatchFromSync({ url: raw.url, title: raw.title, site: raw.site }); } catch(e){ wgot = null; }
    if(!wgot) return;
    toast(nick(other) + (S.view === 'screening' ? ' 贴了一部今晚共看 · 点开就能一起看' : ' 贴了一部今晚共看，去放映厅看看'), 'good');
    return;
  }
  if(t === 'blind'){
    var phase = raw.phase;
    if(['a', 'handoff', 'b', 'reveal'].indexOf(phase) < 0) return;
    try { blindLoad(); } catch(e){}
    if($('#blindWrap')){ try { renderBlind(true); } catch(e){} }
    if(phase === 'handoff') toast(nick(other) + ' 选好了心动卡，轮到你盲选啦', 'good');
    else if(phase === 'reveal') toast('心动卡揭晓啦，快去看看你们的共同心动', 'good');
    return;
  }
}

/* ---- 跨设备 WebRTC（手动交换 SDP 暗号，零第三方信令） ---- */
var rtc = { pc: null, dc: null, stage: '', role: '', connected: false, timer: 0 };
var RTC_CONFIG = { iceServers: [
  { urls: 'stun:stun.qq.com:3478' },
  { urls: 'stun:stun.miwifi.com:3478' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' }
] };
var RTC_TIMEOUT_MS = 5000;      /* 贴完最后一段暗号后，5 秒内没连上就优雅降级 */
var RTC_GATHER_WAIT = 2200;     /* 等 ICE 候选最多 2.2 秒，绝不卡住页面 */
var RTC_MAX_TOKEN = 40000;
var RTC_MAX_JSON = 96 * 1024;
var RTC_FAIL_TEXT = '当前网络连不上实时通道，可以先用『信封链接』互发哦';

function rtcSupported(){ return typeof RTCPeerConnection !== 'undefined'; }
function rtcClearTimer(){ if(rtc.timer){ clearTimeout(rtc.timer); rtc.timer = 0; } }
function rtcStartTimer(ms){
  rtcClearTimer();
  rtc.timer = setTimeout(function(){
    rtc.timer = 0;
    if(!rtc.connected) rtcFail();
  }, ms);
}
function rtcFail(){
  if(rtc.connected) return;
  rtcClose(true);
  setSyncNote(RTC_FAIL_TEXT, 'warn');
}
function rtcClose(keepUI){
  rtcClearTimer();
  var pc = rtc.pc, dc = rtc.dc;
  rtc.pc = null; rtc.dc = null; rtc.connected = false; rtc.stage = '';
  try { if(dc) dc.close(); } catch(e){}
  try { if(pc) pc.close(); } catch(e){}
  if(!keepUI){ var w = $('#syncWork'); if(w) w.hidden = true; }
  syncUI();
}
function rtcNewPc(){
  var pc = new RTCPeerConnection(RTC_CONFIG);
  pc.onconnectionstatechange = function(){
    if(rtc.pc !== pc) return;
    var st = pc.connectionState;
    if(st === 'connected'){ rtcOnConnected(); }
    else if(st === 'failed' || st === 'closed'){ if(!rtc.connected) rtcFail(); }
  };
  return pc;
}
function wireDataChannel(dc){
  rtc.dc = dc;
  dc.onopen = function(){ rtcOnConnected(); };
  dc.onclose = function(){
    if(rtc.connected){
      rtc.connected = false;
      syncUI();
      toast('和 TA 的实时通道断开了，可以重新对一次暗号');
    }
  };
  dc.onmessage = function(ev){
    var m = null;
    try { m = JSON.parse(String(ev.data || '')); } catch(e){ return; }
    handleRemote(m, 'rtc');
  };
  dc.onerror = function(){};
}
function waitIce(pc){
  return new Promise(function(resolve){
    if(pc.iceGatheringState === 'complete'){ resolve(); return; }
    var done = false;
    function finish(){
      if(done) return;
      done = true;
      try { pc.removeEventListener('icegatheringstatechange', onChange); } catch(e){}
      resolve();
    }
    function onChange(){ if(pc.iceGatheringState === 'complete') finish(); }
    try { pc.addEventListener('icegatheringstatechange', onChange); } catch(e){}
    setTimeout(finish, RTC_GATHER_WAIT);
  });
}
function rtcOnConnected(){
  if(rtc.connected) return;
  rtc.connected = true; rtc.stage = 'connected';
  rtcClearTimer();
  try { if(rtc.dc && rtc.dc.readyState === 'open') rtc.dc.send(JSON.stringify({ v: 1, t: 'hello', src: SELF_ID, id: SELF_ID + '-h' })); } catch(e){}
  syncUI();
  var w = $('#syncWork'); if(w) w.hidden = false;
  var hang = $('#btnSyncHangup'); if(hang) hang.hidden = false;
  setSyncNote('已经和 TA 连上实时通道啦，关掉这个弹层也会继续保持同频。', 'good');
  toast('和 TA 同频连上啦 · 现在隔着远也实时同步', 'good');
}
function syncShowWork(stage, token){
  var w = $('#syncWork'); if(w) w.hidden = false;
  var out = $('#syncOut'), outRow = $('#syncOutRow'), inBox = $('#syncInBox');
  var s1 = $('#syncStep1'), s2 = $('#syncStep2'), go = $('#btnSyncGo'), hang = $('#btnSyncHangup');
  if(stage === 'offer-wait-answer'){
    if(out){ out.style.display = ''; out.value = token || ''; }
    if(outRow) outRow.hidden = false;
    if(inBox) inBox.hidden = false;
    if(s1) s1.innerHTML = '<b>第 1 步</b> · 把下面这段暗号发给 TA';
    if(s2) s2.innerHTML = '<b>第 2 步</b> · 把 TA 回你的暗号贴在这里';
    if(go){ go.textContent = '完成连接'; go.hidden = false; }
    if(hang) hang.hidden = true;
    var tin = $('#syncIn'); if(tin) tin.value = '';
  } else if(stage === 'join-ask-offer'){
    if(out){ out.style.display = 'none'; out.value = ''; }
    if(outRow) outRow.hidden = true;
    if(inBox) inBox.hidden = false;
    if(s1) s1.innerHTML = '<b>第 1 步</b> · 把 TA 发来的暗号贴在这里';
    if(s2) s2.textContent = '贴好后点下面的按钮，生成回信暗号。';
    if(go){ go.textContent = '生成回信暗号'; go.hidden = false; }
    if(hang) hang.hidden = true;
    var tin2 = $('#syncIn'); if(tin2){ tin2.value = ''; try { tin2.focus(); } catch(e){} }
  } else if(stage === 'join-answer-ready'){
    if(out){ out.style.display = ''; out.value = token || ''; }
    if(outRow) outRow.hidden = false;
    if(inBox) inBox.hidden = true;
    if(s1) s1.innerHTML = '<b>回信暗号已生成</b> · 把下面这段发回给 TA';
    if(hang) hang.hidden = false;
  } else if(stage === 'connecting'){
    if(outRow) outRow.hidden = true;
    if(inBox) inBox.hidden = true;
    if(go) go.hidden = true;
    if(hang) hang.hidden = false;
  }
  setTimeout(function(){
    try { if(w && !w.hidden && w.scrollIntoView) w.scrollIntoView({ block: 'nearest' }); } catch(e){}
  }, 70);
}
function setSyncNote(txt, cls){
  var note = $('#syncNote');
  if(!note) return;
  note.className = 'sync-note' + (cls ? (' ' + cls) : '');
  note.textContent = txt || '';
}

async function rtcMakeOffer(){
  if(!rtcSupported()){ setSyncNote('这台设备的浏览器不支持跨设备同频，可以先用「信封链接」互发哦', 'warn'); return; }
  rtcClose(true);
  setSyncNote('正在生成暗号，请稍等几秒…');
  var pc = rtcNewPc();
  rtc.pc = pc; rtc.role = 'offer'; rtc.stage = 'offer-making';
  try {
    wireDataChannel(pc.createDataChannel('yard-sync'));
    var offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitIce(pc);
    if(rtc.pc !== pc) return;
    var token = await packToken({ v: 1, k: 'rtc-offer', sdp: pc.localDescription.sdp });
    if(rtc.pc !== pc) return;
    rtc.stage = 'offer-wait-answer';
    syncShowWork('offer-wait-answer', token);
    setSyncNote('把上面的暗号发给 TA；TA 回你一段暗号后，贴到下面点「完成连接」。');
  } catch(e){
    if(rtc.pc === pc) rtcClose(true);
    setSyncNote('暗号没能生成，再试一次吧', 'warn');
  }
}
function rtcJoinWithOffer(){
  if(!rtcSupported()){ setSyncNote('这台设备的浏览器不支持跨设备同频，可以先用「信封链接」互发哦', 'warn'); return; }
  rtcClose(true);
  rtc.stage = 'join-ask-offer';
  syncShowWork('join-ask-offer');
  setSyncNote('把 TA 发来的那一段暗号贴进去，再点「生成回信暗号」。');
}
async function rtcHandlePaste(){
  if(rtc.stage === 'offer-wait-answer'){
    var inp = $('#syncIn');
    var code = inp ? String(inp.value || '').trim().replace(/\s+/g, '') : '';
    if(!code){ setSyncNote('先把 TA 回的暗号贴进来吧', 'warn'); return; }
    setSyncNote('正在解读 TA 的暗号…');
    var obj = null;
    try { obj = await unpackToken(code, RTC_MAX_JSON, RTC_MAX_TOKEN); } catch(e){ obj = null; }
    if(!obj || obj.v !== 1 || obj.k !== 'rtc-answer' || typeof obj.sdp !== 'string' || obj.sdp.length < 20 || obj.sdp.length > 60000){
      setSyncNote('这段暗号好像不完整，或者不是回信暗号，检查一下再贴一次吧', 'warn');
      return;
    }
    var pc = rtc.pc;
    if(!pc){ setSyncNote('暗号过期了，点「生成暗号」重新来一次吧', 'warn'); return; }
    try { await pc.setRemoteDescription({ type: 'answer', sdp: obj.sdp }); }
    catch(e){ setSyncNote('这段暗号没能对上，再检查一下有没有贴错', 'warn'); return; }
    if(rtc.pc !== pc) return;
    rtc.stage = 'connecting';
    syncShowWork('connecting');
    setSyncNote('正在尝试连上 TA…');
    rtcStartTimer(RTC_TIMEOUT_MS);
    return;
  }
  if(rtc.stage === 'join-ask-offer'){
    var inp2 = $('#syncIn');
    var code2 = inp2 ? String(inp2.value || '').trim().replace(/\s+/g, '') : '';
    if(!code2){ setSyncNote('先把 TA 发来的暗号贴进来吧', 'warn'); return; }
    setSyncNote('正在解读暗号…');
    var obj2 = null;
    try { obj2 = await unpackToken(code2, RTC_MAX_JSON, RTC_MAX_TOKEN); } catch(e){ obj2 = null; }
    if(!obj2 || obj2.v !== 1 || obj2.k !== 'rtc-offer' || typeof obj2.sdp !== 'string' || obj2.sdp.length < 20 || obj2.sdp.length > 60000){
      setSyncNote('这段暗号好像不完整，或者不是发起暗号，检查一下再贴一次吧', 'warn');
      return;
    }
    setSyncNote('正在生成回信暗号，请稍等几秒…');
    try {
      var pc2 = rtcNewPc();
      rtc.pc = pc2; rtc.role = 'answer'; rtc.stage = 'answer-making';
      pc2.ondatachannel = function(ev){ wireDataChannel(ev.channel); };
      await pc2.setRemoteDescription({ type: 'offer', sdp: obj2.sdp });
      var ans = await pc2.createAnswer();
      await pc2.setLocalDescription(ans);
      await waitIce(pc2);
      if(rtc.pc !== pc2) return;
      var token = await packToken({ v: 1, k: 'rtc-answer', sdp: pc2.localDescription.sdp });
      if(rtc.pc !== pc2) return;
      rtc.stage = 'join-answer-ready';
      syncShowWork('join-answer-ready', token);
      setSyncNote('把上面的回信暗号发回给 TA；TA 贴上后就会自动连上。', '');
      rtcStartTimer(60000);
    } catch(e){
      if(rtc.pc === pc2) rtcClose(true);
      setSyncNote('回信暗号没能生成，再试一次吧', 'warn');
    }
    return;
  }
}

/* ============================================================
   3) 小院回忆备份（导出 / 导入 .json）
   ============================================================ */
var BACKUP_APP = 'couple-yard-backup';
var BACKUP_VERSION = 6;
var BACKUP_MAX = 8 * 1024 * 1024;
var BACKUP_KEYS = [
  { k: 'yard.local.v2', json: true },
  { k: 'yard.title.v1', json: false },
  { k: 'yard.sealed.v1', json: true },
  { k: 'yard.scratch.v1', json: true },
  { k: 'yard.polaroids.v1', json: true },
  { k: 'yard.blind.v1', json: true },
  { k: 'yard.plant.v1', json: true },
  { k: 'yard.lanterns.v1', json: true },
  { k: 'yard.planes.v1', json: true },
  { k: 'yard.cinemaSources.v1', json: true },
  { k: 'yard.sync.on', json: false }
];
var BACKUP_KEY_JSON = {};
BACKUP_KEYS.forEach(function(it){ BACKUP_KEY_JSON[it.k] = it.json; });

function exportBackup(){
  var data = {};
  for(var i = 0; i < BACKUP_KEYS.length; i++){
    var key = BACKUP_KEYS[i].k;
    try { var v = localStorage.getItem(key); if(typeof v === 'string') data[key] = v; } catch(e){}
  }
  var obj = { app: BACKUP_APP, v: BACKUP_VERSION, exportedAt: new Date().toISOString(), title: yardTitle(), data: data };
  var json = '';
  try { json = JSON.stringify(obj); } catch(e){ toast('打包的时候出了一点问题，再试一次吧', 'warn'); return; }
  var d = new Date();
  var stamp = '' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes());
  var name = '小院回忆-' + stamp + '.json';
  try {
    var blob = new Blob([json], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    v3Download(url, name);
    setTimeout(function(){ try { URL.revokeObjectURL(url); } catch(e){} }, 5000);
  } catch(e){ toast('打包的时候出了一点问题，再试一次吧', 'warn'); return; }
  var note = $('#backupNote');
  if(note) note.textContent = '已经装好一份：' + name + '（约 ' + Math.max(1, Math.round(json.length / 1024)) + ' KB）';
  toast('小院回忆已经打包好啦，收好这份 .json', 'good');
}

function validateBackup(o){
  if(!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false };
  if(o.app !== BACKUP_APP) return { ok: false };
  var d = o.data;
  if(!d || typeof d !== 'object' || Array.isArray(d)) return { ok: false };
  var out = {}, total = 0, keys = 0;
  for(var i = 0; i < BACKUP_KEYS.length; i++){
    var k = BACKUP_KEYS[i].k;
    if(!Object.prototype.hasOwnProperty.call(d, k)) continue;
    var v = d[k];
    if(typeof v !== 'string') return { ok: false };
    total += v.length;
    if(total > BACKUP_MAX) return { ok: false };
    if(BACKUP_KEY_JSON[k] && v.length > 0){
      try { JSON.parse(v); } catch(e){ return { ok: false }; }
    }
    out[k] = v;
    keys++;
  }
  if(!keys || !out['yard.local.v2']) return { ok: false };
  var db = null;
  try { db = JSON.parse(out['yard.local.v2']); } catch(e){ return { ok: false }; }
  if(!db || typeof db !== 'object' || Array.isArray(db) || db.v !== 2 || !db.settings || typeof db.settings !== 'object') return { ok: false };
  return { ok: true, data: out };
}

function applyBackup(data){
  return new Promise(function(resolve){
    var setN = 0;
    for(var k in data){
      if(!Object.prototype.hasOwnProperty.call(data, k)) continue;
      if(!Object.prototype.hasOwnProperty.call(BACKUP_KEY_JSON, k)) continue;
      try { localStorage.setItem(k, data[k]); setN++; } catch(e){}
    }
    try { LB_reload(); } catch(e){}
    try { LB_applyLocalState(); } catch(e){}
    try { scratchLoad(); } catch(e){}
    try { loadSealed(); } catch(e){}
    try { polaLoad(); } catch(e){}
    try { blindLoad(); } catch(e){}
    try { plantLoad(); } catch(e){}
    try { FX.setLanterns(loadLanterns()); renderLanternCount(); } catch(e){}
    try { renderBrand(); } catch(e){}
    try { rerenderAll(); } catch(e){}
    try { renderScratch(); } catch(e){}
    try { renderPolaroids(); } catch(e){}
    try { renderBlind(true); } catch(e){}
    /* 备份里可能带着「同频开着」的偏好，这里按当前状态重新对齐 */
    try {
      var want = localStorage.getItem(SYNC_KEY) === '1';
      if(want !== syncOn){
        syncOn = want;
        if(want){ enableChannel(); postCh({ v: 1, t: 'hello', src: SELF_ID }); }
        else { closeChannel(); rtcClose(true); }
        syncUI();
      }
    } catch(e){}
    resolve(setN);
  });
}

function importBackupText(text){
  var obj = null;
  try { obj = JSON.parse(String(text || '')); } catch(e){ obj = null; }
  var res = validateBackup(obj);
  if(!res.ok){
    toast('这份备份好像不是小院的回忆，没有动你的小院', 'warn');
    return Promise.resolve(false);
  }
  return applyBackup(res.data).then(function(){
    toast('整个小院的回忆都搬回来啦', 'good');
    var note = $('#backupNote');
    if(note) note.textContent = '已经恢复好啦：门牌、慢信、刮刮乐、孔明灯、片单和票根都回来了。';
    return true;
  }, function(){
    toast('备份恢复时遇到一点问题，小院还在', 'warn');
    return false;
  });
}

function importBackupFile(file){
  if(!file) return;
  try { if(file.size > BACKUP_MAX){ toast('这份备份有点太大了，不太像小院的回忆', 'warn'); return; } } catch(e){}
  var reader = new FileReader();
  reader.onerror = function(){ toast('备份文件没能读出来，再试一次吧', 'warn'); };
  reader.onload = function(){ importBackupText(String(reader.result || '')); };
  try { reader.readAsText(file); } catch(e){ toast('备份文件没能读出来，再试一次吧', 'warn'); }
}

/* ============================================================
   4) 门牌弹层里的两块：双人同频 / 小院回忆备份
   ============================================================ */
function syncStatusInfo(){
  if(cloudReady()){
    return {
      code: 'cloud', on: true, live: false, pill: '云端自动同步',
      block: '已连小院云端 · 双端自动同步',
      hint: '两边的封蜡慢信、刮刮乐、孔明灯、窗台小花、拍立得、盲选心动卡、今晚共看、留声机队列、歌词小纸条和纸飞机都会自动同步，不用再发信封链接。',
      aria: '已连小院云端 · 双端自动同步'
    };
  }
  if(rtc.connected){
    return {
      code: 'rtc', on: true, live: true, pill: '同频中',
      block: '双人同频中 · 已和 TA 连上',
      hint: '换天气、弹幕、反应气泡、3·2·1 开播、纸飞机、孔明灯和盲选都会实时出现在 TA 那边。',
      aria: '双人同频：已和 TA 连上'
    };
  }
  if(syncOn){
    var now = Date.now(), peerN = 0;
    for(var k in bcPeers){
      if(now - bcPeers[k] < 30000) peerN++;
      else delete bcPeers[k];
    }
    return {
      code: 'bc', on: true, live: peerN > 0, pill: '同频中',
      block: peerN ? '同机同频 · TA 就在这台设备的另一个页面里' : '同机同频 · 等 TA 打开小院',
      hint: peerN ? '现在换天气、发弹幕、放纸飞机、放孔明灯……另一个页面会立刻跟上。' : '在同一台设备再开一个页面打开小院，就会自动实时同步；隔着远也能用下面的「同频暗号」连。',
      aria: '双人同频：' + (peerN ? '同机已连上' : '同机等待中')
    };
  }
  return {
    code: 'off', on: false, live: false, pill: '同频',
    block: '未同频',
    hint: '打开后，同一台设备的两个页面、或对好暗号的两台设备会实时同步。',
    aria: '双人同频：未连接'
  };
}

function syncUI(){
  var st = syncStatusInfo();
  var pill = $('#syncPill'), pillTx = $('#syncPillText');
  if(pill){
    pill.classList.toggle('on', st.on);
    pill.classList.toggle('live', st.live);
    pill.classList.toggle('cloud', st.code === 'cloud');
    pill.setAttribute('aria-pressed', st.on ? 'true' : 'false');
    pill.setAttribute('aria-label', st.aria);
    pill.setAttribute('title', st.aria);
  }
  if(pillTx) setTxt(pillTx, st.pill);
  var box = $('#syncState');
  if(box){
    box.classList.toggle('on', st.on);
    box.classList.toggle('live', st.live);
    box.classList.toggle('cloud', st.code === 'cloud');
  }
  setTxt($('#syncStateText'), st.block);
  setTxt($('#syncStateHint'), st.hint);
  var tg = $('#btnSyncToggle');
  if(tg) setTxt(tg, syncOn ? '暂停同频' : '开启同频');
}

function buildSyncBlock(){
  var sec = el('section', { class: 'set-block', id: 'syncBlock' });
  sec.appendChild(el('div', { class: 'set-block-head' }, [
    el('span', { class: 'set-block-ico' }, icon('link', 'sm')),
    el('h4', { text: '双人同频' })
  ]));
  sec.appendChild(el('div', { class: 'sync-state', id: 'syncState' }, [
    el('i', { class: 'sync-dot', 'aria-hidden': 'true' }),
    el('b', { id: 'syncStateText', text: '未同频' }),
    el('span', { class: 'soft', id: 'syncStateHint', text: '' })
  ]));
  var acts = el('div', { class: 'sync-acts' });
  var toggle = el('button', { type: 'button', class: 'btn small', id: 'btnSyncToggle', text: '开启同频' });
  toggle.addEventListener('click', function(){ setSyncEnabled(!syncOn); });
  acts.appendChild(toggle);
  sec.appendChild(acts);
  sec.appendChild(el('p', { class: 'soft tiny', style: 'margin-top:8px;line-height:1.6', text: '同频打开后：院子的天气时辰、放映厅弹幕和反应气泡、3·2·1 同步开播、纸飞机、孔明灯、盲选心动卡都会实时出现在 TA 那边。' }));

  var code = el('div', { class: 'sync-code' });
  code.appendChild(el('div', { class: 'sync-code-title' }, [icon('send', 'sm'), el('span', { text: '跨设备 · 同频暗号（可选）' })]));
  code.appendChild(el('p', { class: 'soft tiny', style: 'margin-bottom:8px;line-height:1.6', text: '隔着远也能实时同频：一人生成暗号发给对方，对方回一段暗号，再贴回来就连上了。不经过任何第三方服务器。' }));
  var cActs = el('div', { class: 'sync-acts' });
  var btnOffer = el('button', { type: 'button', class: 'btn small ghost', id: 'btnSyncOffer', text: '生成暗号' });
  btnOffer.addEventListener('click', function(){ rtcMakeOffer(); });
  var btnJoin = el('button', { type: 'button', class: 'btn small ghost', id: 'btnSyncJoin', text: '我有 TA 的暗号' });
  btnJoin.addEventListener('click', function(){ rtcJoinWithOffer(); });
  cActs.appendChild(btnOffer);
  cActs.appendChild(btnJoin);
  code.appendChild(cActs);

  var work = el('div', { class: 'sync-work', id: 'syncWork', hidden: true });
  work.appendChild(el('div', { class: 'sync-step', id: 'syncStep1' }));
  work.appendChild(el('textarea', { id: 'syncOut', readonly: 'readonly', 'aria-label': '同频暗号', placeholder: '暗号会出现在这里' }));
  var outRow = el('div', { class: 'sync-acts', id: 'syncOutRow' });
  var copyBtn = el('button', { type: 'button', class: 'btn tiny ghost', id: 'btnSyncCopy', text: '复制暗号' });
  copyBtn.addEventListener('click', function(){
    var ta = $('#syncOut');
    if(!ta || !ta.value) return;
    copyText(ta.value).then(function(ok){
      toast(ok ? '暗号复制好啦，发给 TA 吧' : '没自动复制上，长按上面的暗号手动复制吧', ok ? 'good' : 'warn');
    });
  });
  outRow.appendChild(copyBtn);
  work.appendChild(outRow);

  var inBox = el('div', { id: 'syncInBox' });
  inBox.appendChild(el('div', { class: 'sync-step', id: 'syncStep2' }));
  inBox.appendChild(el('textarea', { id: 'syncIn', 'aria-label': '贴上 TA 的暗号', placeholder: '把 TA 发来的暗号贴在这里' }));
  var inActs = el('div', { class: 'sync-acts' });
  var goBtn = el('button', { type: 'button', class: 'btn small', id: 'btnSyncGo', text: '继续' });
  goBtn.addEventListener('click', function(){ rtcHandlePaste(); });
  var hangBtn = el('button', { type: 'button', class: 'btn small ghost', id: 'btnSyncHangup', text: '断开连接', hidden: true });
  hangBtn.addEventListener('click', function(){ rtcClose(false); setSyncNote('已经断开跨设备同频啦', ''); });
  inActs.appendChild(goBtn);
  inActs.appendChild(hangBtn);
  inBox.appendChild(inActs);
  work.appendChild(inBox);
  code.appendChild(work);

  code.appendChild(el('p', { class: 'sync-note', id: 'syncNote' }));
  sec.appendChild(code);
  return sec;
}

function buildBackupBlock(){
  var sec = el('section', { class: 'set-block', id: 'backupBlock' });
  sec.appendChild(el('div', { class: 'set-block-head' }, [
    el('span', { class: 'set-block-ico' }, icon('mail', 'sm')),
    el('h4', { text: '小院回忆备份' })
  ]));
  sec.appendChild(el('p', { class: 'soft tiny set-block-sub', text: '换手机、清浏览器之前，把整座小院打包带走：门牌、慢信、刮刮乐、孔明灯、片单、票根、拍立得和窗台小花都在一个 .json 里。' }));
  var row = el('div', { class: 'sync-acts' });
  var exp = el('button', { type: 'button', class: 'btn small', id: 'btnBackupExport', text: '导出小院回忆' });
  exp.addEventListener('click', exportBackup);
  var imp = el('button', { type: 'button', class: 'btn small ghost', id: 'btnBackupImport', text: '导入备份' });
  var fileIn = el('input', { type: 'file', id: 'backupFile', class: 'local-file', accept: 'application/json,.json', 'aria-label': '选择小院回忆备份文件', tabindex: '-1' });
  imp.addEventListener('click', function(){ try { fileIn.click(); } catch(e){} });
  fileIn.addEventListener('change', function(){
    var f = fileIn.files && fileIn.files[0];
    if(f) importBackupFile(f);
    try { fileIn.value = ''; } catch(e){}
  });
  row.appendChild(exp);
  row.appendChild(imp);
  row.appendChild(fileIn);
  sec.appendChild(row);
  sec.appendChild(el('p', { class: 'soft tiny', id: 'backupNote', style: 'margin-top:8px;line-height:1.6', text: '导入只会读小院自己的备份文件；其他 .json 会被温和拒绝，不会动到你现在的小院。' }));
  return sec;
}

function buildSettingsExtras(root){
  root.appendChild(buildSyncBlock());
  root.appendChild(buildBackupBlock());
  syncUI();
  if(rtc.stage && rtc.pc && !rtc.connected){
    /* 弹层重新打开时，如果跨设备还在等暗号，把提示也带回来 */
    if(rtc.stage === 'join-ask-offer') syncShowWork('join-ask-offer');
    else if(rtc.stage === 'connecting'){ syncShowWork('connecting'); setSyncNote('正在尝试连上 TA…'); }
    else setSyncNote('跨设备同频还在进行中…', '');
  } else if(rtc.connected){
    var w = $('#syncWork'); if(w) w.hidden = false;
    setSyncNote('已经和 TA 连上实时通道啦，关掉这个弹层也会继续保持同频。', 'good');
  }
}

/* ============================================================
   5) 启动与事件绑定
   ============================================================ */
function bindSyncPill(){
  var pill = $('#syncPill');
  if(!pill) return;
  pill.addEventListener('click', function(){
    try { openSettingsSheet(); } catch(e){}
    setTimeout(function(){
      try {
        var box = $('#syncBlock');
        if(box && box.scrollIntoView) box.scrollIntoView({ block: 'start' });
      } catch(e){}
    }, 160);
  });
}
function bindScratchShare(){
  var sb = $('#scratchShareBtn');
  if(!sb) return;
  sb.addEventListener('click', function(){
    if(!scratch || !scratch.current){ toast('金箔卡还没准备好，稍后再试一次', 'warn'); return; }
    var cur = scratch.current;
    if(S.shareGift) S.shareGift('scratch', { text: cur.text, cat: cur.cat, sign: cur.sign || '', by: cur.by || S.me });
  });
}
function wireStorageSync(){
  window.addEventListener('storage', function(e){
    if(!e || e.key !== SYNC_KEY) return;
    var want = (e.newValue === '1');
    if(want === syncOn) return;
    syncOn = want;
    if(want){ enableChannel(); postCh({ v: 1, t: 'hello', src: SELF_ID }); }
    else { closeChannel(); rtcClose(true); }
    syncUI();
  });
}

function setupSync(){
  if(S._syncReady) return;
  S._syncReady = true;
  S.shareGift = shareGift;
  S.syncSend = syncSend;
  addSettingsExtra(buildSettingsExtras);
  bindSyncPill();
  bindScratchShare();
  wireStorageSync();
  try {
    if(localStorage.getItem(SYNC_KEY) === '1'){ syncOn = true; enableChannel(); }
  } catch(e){}
  setInterval(function(){ if(syncOn) syncUI(); }, 3000);
  window.addEventListener('hashchange', function(){ checkGiftHash(); });
  setTimeout(checkGiftHash, 80);
  syncUI();
  /* 只读/调试句柄：给自测与验收用 */
  window.__yardSync = {
    status: function(){
      return {
        on: syncOn, rtc: rtc.connected, stage: rtc.stage, bcPeers: Object.keys(bcPeers).length, ch: !!ch,
        pc: rtc.pc ? rtc.pc.connectionState : '', ice: rtc.pc ? rtc.pc.iceConnectionState : '', sig: rtc.pc ? rtc.pc.signalingState : '',
        dc: rtc.dc ? rtc.dc.readyState : ''
      };
    },
    gift: { encode: packToken, decode: unpackToken, validate: validateGift },
    shareGift: shareGift,
    exportBackup: exportBackup,
    importBackupText: importBackupText,
    setSync: setSyncEnabled
  };
}

export {
  setupSync, shareGift, syncSend, setSyncEnabled, exportBackup, importBackupText,
  packToken, unpackToken, validateGift, checkGiftHash, syncUI, clearGiftHash
};
