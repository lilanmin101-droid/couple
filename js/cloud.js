/* ============================================================================
   cloud.js · v9 真后端云同步（Flask + SQLite · shared_kv）
   只在真后端模式（S.local === false）工作；GitHub Pages 静态模式完全不动。
   - cloudInit()        打开页面拉一次全量共享数据（静默无感刷新各模块）
   - cloudPush(key, v)  各模块本地写入后一行调用：400ms 防抖 → PUT /api/shared/<key>
   - 轻轮询            每 12 秒只拉一份极小的 meta（updated_at 清单），
                        哪个 key 变了才去 GET 那一条（拍立得几 MB 不会白拉）
   - 切回前台 visibilitychange 立刻拉一次；失败静默重试，不打扰用户
   - 不碰 /api/load，也不打断正在播放的音频 / 正在编辑的输入框（由各模块 hook 判断）
   ============================================================================ */
import { S, deviceUid, toast } from './core.js';

var KEYS = ['letters', 'scratch_cards', 'lanterns', 'plant', 'polaroids',
  'blind_picks', 'watch_card', 'music_queue', 'lyric_notes', 'paper_planes'];

var hooks = {};        /* key -> fn(value, meta) → false 表示「正在编辑/画到一半，稍后重试」 */
var known = {};        /* key -> { updated_at, updated_by } 最近一次对齐服务器的版本 */
var pending = {};      /* key -> { value } 等待推送的本地改动 */
var timers = {};       /* key -> debounce timer */
var inflight = {};     /* key -> true 推送中 */
var ready = false;
var booting = false;
var polling = false;
var pollTimer = 0;
var pushedCount = 0;
var appliedCount = 0;
var pollCount = 0;
var lastOkAt = 0;
var lastErr = '';
var POLL_MS = 12000;
var DEBOUNCE_MS = 400;

function nowMs(){ return Date.now(); }
function headers(json){
  var h = { 'Accept': 'application/json', 'X-User': deviceUid() };
  if(json) h['Content-Type'] = 'application/json';
  return h;
}
function applyRemote(key, value, meta){
  var fn = hooks[key];
  if(typeof fn !== 'function') return true;
  try {
    var ok = fn(value, meta || {});
    if(ok !== false){ appliedCount++; }
    return ok !== false;
  } catch(e){
    return true; /* 坏数据不重试到天荒地老，静默跳过 */
  }
}
function noteKnown(key, res){
  if(!res) return;
  known[key] = { updated_at: res.updated_at || 0, updated_by: res.updated_by || '' };
}

/* ============================================================
   Public: registry / status
   ============================================================ */
export function cloudRegister(key, fn){
  if(KEYS.indexOf(key) >= 0 && typeof fn === 'function') hooks[key] = fn;
}
export function cloudReady(){ return ready; }
export function cloudStatus(){
  var k = {};
  Object.keys(known).forEach(function(key){ k[key] = known[key]; });
  return {
    ready: ready, booting: booting, polling: polling,
    keys: KEYS.slice(), known: k, pushed: pushedCount, applied: appliedCount,
    polls: pollCount, lastOkAt: lastOkAt, lastErr: lastErr,
    pending: Object.keys(pending)
  };
}

/* ============================================================
   Push (debounced 400ms per key)
   ============================================================ */
export function cloudPush(key, value){
  if(S.local || KEYS.indexOf(key) < 0) return;
  pending[key] = { value: value, at: nowMs() };
  if(!ready) return; /* 首次拉取完成后再一起推，避免用本机种子盖掉云端 */
  schedule(key);
}
function schedule(key){
  if(timers[key]) clearTimeout(timers[key]);
  timers[key] = setTimeout(function(){ timers[key] = 0; flushKey(key); }, DEBOUNCE_MS);
}
function flushKey(key){
  var p = pending[key];
  if(!p) return;
  if(S.local || !ready) return;
  if(inflight[key]){ schedule(key); return; }
  inflight[key] = true;
  var body = (key === 'blind_picks') ? p.value : { value: p.value };
  fetch('api/shared/' + key, {
    method: 'PUT',
    headers: headers(true),
    body: JSON.stringify(body)
  }).then(function(r){
    return r.text().then(function(txt){
      var j = null;
      try { j = JSON.parse(txt); } catch(e){}
      if(!r.ok || !j || !j.ok){
        var err = new Error((j && j.error) || ('小院没有回应（' + r.status + '）'));
        err.code = r.status;
        throw err;
      }
      return j;
    });
  }).then(function(res){
    inflight[key] = false;
    if(pending[key] === p) delete pending[key];
    pushedCount++;
    lastOkAt = nowMs();
    lastErr = '';
    noteKnown(key, res);
    /* blind_picks 服务器按 slot 合并后回的是过滤后的最新值（可能已是 reveal）→ 立刻应用 */
    if(key === 'blind_picks' && res && res.value){
      var ok = applyRemote(key, res.value, { updated_at: res.updated_at, updated_by: res.updated_by || '', silent: false });
      if(!ok) known[key] = { updated_at: res.updated_at || 0, updated_by: res.updated_by || '' };
    }
  }).catch(function(err){
    inflight[key] = false;
    var code = err && err.code;
    var cur = pending[key];
    if(code === 413){
      if(cur === p) delete pending[key];
      if(key === 'polaroids') toast('拍立得回忆墙的照片加起来太大啦（云端上限 2.5MB），先撕掉几张旧照片再贴吧', 'warn');
      else toast((err && err.message) || '这一条内容有点大，云端装不下啦', 'warn');
      lastErr = '413 ' + key;
    } else if(code >= 400 && code < 500){
      if(cur === p) delete pending[key];
      lastErr = code + ' ' + key + ' ' + ((err && err.message) || '');
    } else {
      /* 网络抖动：静默重试，不打扰用户 */
      lastErr = 'net ' + key;
      setTimeout(function(){ if(pending[key] === p && !S.local && ready) schedule(key); }, 3000);
    }
  });
}

/* ============================================================
   Pull: initial full load + lightweight meta polling
   ============================================================ */
export function cloudInit(){
  if(S.local !== false || ready || booting) return;
  booting = true;
  fetch('api/shared', { headers: headers(false), cache: 'no-store' }).then(function(r){
    if(!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).then(function(j){
    booting = false;
    if(!j || !j.ok || !j.items) throw new Error('bad shared payload');
    ready = true;
    lastOkAt = nowMs();
    lastErr = '';
    Object.keys(j.items).forEach(function(key){
      if(KEYS.indexOf(key) < 0) return;
      var it = j.items[key];
      if(!it) return;
      var ok = applyRemote(key, it.value, { updated_at: it.updated_at, updated_by: it.updated_by || '', silent: true });
      if(ok) known[key] = { updated_at: it.updated_at, updated_by: it.updated_by || '' };
    });
    startLoops();
    /* 首次拉取前用户已经点过的改动：现在才推上去（本地优先） */
    Object.keys(pending).forEach(function(k){ schedule(k); });
    try { if(S.syncRefresh) S.syncRefresh(); } catch(e){}
  }).catch(function(){
    booting = false;
    setTimeout(function(){ if(!ready) cloudInit(); }, 5000);
  });
}

export function cloudPoll(){
  if(S.local || !ready || polling) return Promise.resolve(false);
  polling = true;
  return fetch('api/shared?meta=1', { headers: headers(false), cache: 'no-store' }).then(function(r){
    if(!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).then(function(j){
    if(!j || !j.ok || !j.meta) return false;
    pollCount++;
    lastOkAt = nowMs();
    lastErr = '';
    var tasks = [];
    Object.keys(j.meta).forEach(function(key){
      if(KEYS.indexOf(key) < 0) return;
      var m = j.meta[key] || {};
      var k = known[key];
      if(k && k.updated_at === m.updated_at) return;
      if(pending[key] || inflight[key]) return; /* 本机刚改还没推完，等推送结果 */
      tasks.push(pullOne(key));
    });
    return Promise.all(tasks).then(function(){ return true; });
  }).catch(function(e){
    lastErr = 'poll ' + ((e && e.message) || '');
    return false;
  }).then(function(res){
    polling = false;
    return res;
  });
}

function pullOne(key){
  return fetch('api/shared/' + key, { headers: headers(false), cache: 'no-store' }).then(function(r){
    if(!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).then(function(j){
    if(!j || !j.ok) return;
    if(pending[key] || inflight[key]) return;
    if(!j.present){
      known[key] = { updated_at: j.updated_at || 0, updated_by: '' };
      return;
    }
    var ok = applyRemote(key, j.value, { updated_at: j.updated_at, updated_by: j.updated_by || '', silent: false });
    if(ok) known[key] = { updated_at: j.updated_at || 0, updated_by: j.updated_by || '' };
  }).catch(function(){});
}

function startLoops(){
  if(pollTimer) return;
  pollTimer = setInterval(function(){
    if(S.local || document.hidden) return;
    cloudPoll();
  }, POLL_MS);
  document.addEventListener('visibilitychange', function(){
    if(document.hidden || S.local) return;
    cloudPoll();
  });
  window.addEventListener('online', function(){ if(!S.local) cloudPoll(); });
}

/* 调试/验收句柄（只读状态 + 手动触发一次拉取） */
export function setupCloudDebug(){
  window.__yardCloud = {
    status: cloudStatus,
    pull: cloudPoll,
    push: cloudPush,
    init: cloudInit
  };
}
