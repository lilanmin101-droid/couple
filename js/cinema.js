/* ============================================================================
   cinema.js · 草坪幕布放映厅
   职责：飘屏弹幕、今晚电影票、3-2-1 同步开播倒计时、想看片单、抽片转盘、
        观影票根墙与盖章评分、关灯看片模式、5 键一键反应气泡。
   ============================================================================ */
import {
  $, $$, S, REACTIONS, SVGNS, apiPost, celebrate, clear, closeSheet, dualHearts, el,
  escHtml, fmtClock, icon, nick, openConfirm, openSheet, pad2, refresh, relTime,
  safeStorage, sheetHeader, svgEl, toast
} from './core.js';
import { dewReward } from './yard.js';
import { cloudPush } from './cloud.js';
/* ============================================================
   Screening: danmaku, tonight ticket, sync, watchlist, wheel, stubs
   ============================================================ */
function setupScreening(){
  var rr = $('#reactRow');
  if(rr){
    REACTIONS.forEach(function(txt){
      var b = el('button', { type:'button', class:'react-btn', text: txt });
      b.addEventListener('click', function(){ sendDanmaku(txt); });
      rr.appendChild(b);
    });
  }
  var form = $('#dmForm');
  if(form){
    form.addEventListener('submit', function(e){
      e.preventDefault();
      var inp = $('#dmInput');
      if(!inp) return;
      var v = inp.value.trim();
      if(!v){ toast('写点什么再飘上去吧'); return; }
      sendDanmaku(v).then(function(ok){ if(ok) inp.value = ''; });
    });
  }
  var b1 = $('#btnSync321');
  if(b1) b1.addEventListener('click', function(){ startSync(3); });
  var b2 = $('#btnSyncNow');
  if(b2) b2.addEventListener('click', function(){ startSync(0); });
  var mf = $('#movieForm');
  if(mf){
    mf.addEventListener('submit', function(e){
      e.preventDefault();
      var titleEl = $('#mvTitle');
      var title = titleEl ? titleEl.value.trim() : '';
      if(!title){ toast('先写个电影名吧'); return; }
      var payload = {
        title: title,
        genre: ($('#mvGenre') ? $('#mvGenre').value.trim() : ''),
        runtime: ($('#mvRuntime') ? $('#mvRuntime').value : ''),
        url: ($('#mvUrl') ? $('#mvUrl').value.trim() : ''),
        note: ($('#mvNote') ? $('#mvNote').value.trim() : '')
      };
      var btn = mf.querySelector('button[type=submit]');
      if(btn) btn.disabled = true;
      apiPost('api/movies', payload).then(function(){
        toast('已经夹进片单啦  +1 小爪爪', 'good');
        ['mvTitle','mvGenre','mvRuntime','mvUrl','mvNote'].forEach(function(id){ var x = $('#' + id); if(x) x.value = ''; });
        return refresh();
      }).catch(function(err){ toast(err.message || '没加上', 'warn'); }).then(function(){ if(btn) btn.disabled = false; });
    });
  }
  var ws = $('#wheelSpin');
  if(ws) ws.addEventListener('click', spinWheel);
  setupCountFx();
  try { setupCinemaV5(); } catch(e){}
}

function emitDanmaku(dm){
  var layer = $('#dmLayer');
  if(!layer) return;
  var stage = $('#dmStage');
  var w = stage ? stage.clientWidth : 600;
  var span = document.createElement('span');
  span.className = 'dm';
  span.textContent = (dm.by === S.me ? '我' : nick(dm.by)) + '：' + dm.text;
  var lane = (S.dmLane || 0) % 5;
  S.dmLane = (S.dmLane || 0) + 1;
  span.style.top = (22 + lane * 15) + '%';
  span.style.setProperty('--w', (w + 90) + 'px');
  var dur = 7.5 + Math.random() * 3.5 + String(dm.text).length * 0.12;
  span.style.setProperty('--dur', dur.toFixed(1) + 's');
  span.style.color = (dm.by === S.me) ? '#ffe7ae' : '#ffffff';
  layer.appendChild(span);
  var empty = $('#dmEmpty');
  if(empty) empty.style.display = 'none';
  setTimeout(function(){ if(span.parentNode) span.parentNode.removeChild(span); }, (dur + 0.6) * 1000);
}
function spawnDanmaku(dm){
  if(!dm) return;
  if(S.dmSeen[dm.id]) return;
  S.dmSeen[dm.id] = true;
  emitDanmaku(dm);
}
function flushDanmaku(){
  var list = (S.data && S.data.movies && S.data.movies.danmaku) || [];
  var empty = $('#dmEmpty');
  if(empty) empty.style.display = list.length ? 'none' : '';
  if(!S.dmInit){
    S.dmInit = true;
    list.slice(-5).forEach(function(dm, i){
      if(S.dmSeen[dm.id]) return;
      S.dmSeen[dm.id] = true;
      setTimeout(function(){ emitDanmaku(dm); }, i * 900 + 500);
    });
    return;
  }
  list.forEach(function(dm){ spawnDanmaku(dm); });
}
function sendDanmaku(text){
  text = String(text || '').trim().slice(0, 24);
  if(!text) return Promise.resolve(false);
  return apiPost('api/danmaku', { text: text }).then(function(res){
    var did = res.id || ('tmp' + Date.now());
    spawnDanmaku({ id: did, by: S.me, text: text });
    /* v6 同频：把这条弹幕（带着同一个 id，防止同机标签重复飘）送给另一头的 TA */
    if(S.syncSend) S.syncSend('dm', { dmId: did, text: text });
    return refresh().then(function(){ return true; });
  }).catch(function(err){
    toast(err.message || '弹幕没飘出去', 'warn');
    return false;
  });
}

function renderScreening(){
  renderTonightTicket();
  renderWatchList();
  renderWheel();
  renderStubs();
  if(S.view === 'screening') flushDanmaku();
  updateSyncClock();
}
/* 绑定关灯看片、5 键反应气泡；读取上次的关灯状态 */
function setupCinemaV2(){
  var bl = $('#btnLights'); if(bl) bl.addEventListener('click', toggleCinemaLights);
  try { S.cinemaLights = sessionStorage.getItem(CINEMA_LIGHTS_KEY) === '1'; } catch(e){}
  applyCinemaLights();
  setupBurstBar();
}
function findTonightMovie(){
  var d = S.data, mv = null;
  d.movies.watchlist.forEach(function(m){ if(m.id === d.movies.tonight) mv = m; });
  return mv;
}
function renderTonightTicket(){
  var box = $('#tonightTicket');
  if(!box) return;
  clear(box);
  var d = S.data;
  var mv = findTonightMovie();
  if(!mv){
    box.appendChild(el('div', { class:'empty-note', text:'今晚还没选片。在下面的片单里点「设为今晚」，或者让转盘替你们决定。' }));
    return;
  }
  var tags = el('div', { class:'ticket-tags' }, [
    mv.genre ? el('span', { class:'pill soft', text: mv.genre }) : null,
    mv.runtime ? el('span', { class:'pill', text: mv.runtime + ' 分钟' }) : null,
    el('span', { class:'pill', text: '双人票 · 2 位' })
  ]);
  var main = el('div', { class:'ticket-main' }, [
    el('h4', { text: mv.title }),
    tags,
    mv.note ? el('p', { class:'ticket-note', text: '“' + mv.note + '”' }) : null,
    el('p', { class:'soft tiny', text: '由 ' + nick(mv.by) + ' 选进片单' })
  ]);
  var stub = el('div', { class:'ticket-stub' }, [
    icon('film'),
    el('b', { text: 'No.' + pad2(mv.id || 1) }),
    el('span', { text: '小院放映厅' })
  ]);
  box.appendChild(el('div', { class:'ticket' }, [main, stub]));
  var acts = el('div', { class:'ticket-acts' });
  if(mv.url && /^https?:\/\//i.test(mv.url)){
    acts.appendChild(el('a', { class:'btn small ghost', href: mv.url, target:'_blank', rel:'noopener', text:'打开观看链接 ↗' }));
    var embTry = null;
    try { embTry = parseEmbedTarget(mv.url); } catch(e){ embTry = null; }
    if(embTry && embTry.type && !embTry.error){
      var tryPage = embTry.type === 'page';
      var bEmb = el('button', { type:'button', class:'btn small ghost', text: tryPage ? '贴成今晚共看' : '在幕布上放' });
      bEmb.addEventListener('click', function(){
        var d = parseEmbedTarget(mv.url);
        if(d && !d.error){
          if(d.type === 'page') setWatchCard({ url: d.url, title: mv.title || d.title || '', site: d.site || '' });
          else enterEmbed(d);
          try { var st0 = $('#dmStage'); if(st0 && st0.scrollIntoView) st0.scrollIntoView({ behavior:'smooth', block:'nearest' }); } catch(e){}
        } else {
          toast((d && d.error) || '这条链接没法放进幕布', 'warn');
        }
      });
      acts.appendChild(bEmb);
    }
  }
  var bShare = el('button', { type:'button', class:'btn small ghost', text:'发给 TA 看' });
  bShare.addEventListener('click', function(){
    if(S.shareGift) S.shareGift('movie', { title: mv.title, genre: mv.genre || '', runtime: mv.runtime || 0, url: mv.url || '', note: mv.note || '' });
    else toast('信封还没准备好，稍后再试一次', 'warn');
  });
  acts.appendChild(bShare);
  var bWatched = el('button', { type:'button', class:'btn small pink', text:'看完啦 · 盖一张票根章' });
  bWatched.addEventListener('click', function(){ openStubSheet(mv); });
  acts.appendChild(bWatched);
  box.appendChild(acts);
}
function renderWatchList(){
  var box = $('#watchList');
  if(!box) return;
  clear(box);
  var d = S.data;
  if(!d.movies.watchlist.length){
    box.appendChild(el('div', { class:'empty-note', text:'片单还是空的，把你们想一起看的电影加进来吧。' }));
    return;
  }
  d.movies.watchlist.forEach(function(m){
    var isTonight = (m.id === d.movies.tonight);
    var ico = el('div', { class:'watch-ico' }, icon('film'));
    var metaBits = [];
    if(m.genre) metaBits.push(m.genre);
    if(m.runtime) metaBits.push(m.runtime + ' 分钟');
    metaBits.push(nick(m.by) + ' 选的');
    var main = el('div', { class:'watch-main' }, [
      el('b', { text: m.title }),
      el('div', { class:'soft', text: metaBits.join(' · ') }),
      m.note ? el('div', { class:'soft tiny', text: '“' + m.note + '”' }) : null
    ]);
    var acts = el('div', { class:'watch-acts' });
    if(isTonight){
      acts.appendChild(el('span', { class:'pill accent', text:'今晚放映' }));
    } else {
      var bT = el('button', { type:'button', class:'btn tiny ghost', text:'设为今晚', 'aria-label': '把 ' + m.title + ' 设为今晚放映' });
      bT.addEventListener('click', function(){ setTonight(m.id); });
      acts.appendChild(bT);
    }
    var bR = el('button', { type:'button', class:'btn tiny ghost', text:'盖票根章' });
    bR.addEventListener('click', function(){ openStubSheet(m); });
    acts.appendChild(bR);
    var bS = el('button', { type:'button', class:'btn tiny ghost', 'aria-label': '把 ' + m.title + ' 发给 TA 看', title:'发给 TA 看' }, icon('link','sm'));
    bS.addEventListener('click', function(){
      if(S.shareGift) S.shareGift('movie', { title: m.title, genre: m.genre || '', runtime: m.runtime || 0, url: m.url || '', note: m.note || '' });
      else toast('信封还没准备好，稍后再试一次', 'warn');
    });
    acts.appendChild(bS);
    var bX = el('button', { type:'button', class:'btn tiny ghost', 'aria-label': '从片单移除 ' + m.title }, icon('trash','sm'));
    bX.addEventListener('click', function(){ removeMovie(m); });
    acts.appendChild(bX);
    box.appendChild(el('div', { class:'watch-item' + (isTonight ? ' tonight' : '') }, [ico, main, acts]));
  });
}
function setTonight(id){
  apiPost('api/movies/tonight', { id: id }).then(function(){
    toast('今晚就放这一部啦');
    return refresh();
  }).catch(function(err){ toast(err.message || '没换成', 'warn'); });
}
function removeMovie(m){
  openConfirm('从片单里拿走这一部？', '「' + m.title + '」会从想看片单里消失。', '拿走', function(){
    apiPost('api/movies/remove', { id: m.id }).then(function(){ toast('已经从片单里拿走啦'); return refresh(); }).catch(function(err){ toast(err.message || '没拿掉', 'warn'); });
  });
}

var stubPick = 5;
function openStubSheet(mv){
  stubPick = 5;
  var noteDraft = '';
  openSheet(function(root){
    function paint(){
      clear(root);
      root.appendChild(sheetHeader('给《' + mv.title + '》盖票根章'));
      root.appendChild(el('p', { class:'soft', text:'看完啦？给这部电影打个分，写一句小感想，钉在票根墙上。', style:'margin-bottom:10px' }));
      var stars = el('div', { class:'star-pick' });
      for(var i = 1; i <= 5; i++){
        (function(i){
          var b = el('button', { type:'button', class: i <= stubPick ? 'on' : '', 'aria-label': '给 ' + i + ' 颗心' }, icon('heart'));
          b.addEventListener('click', function(){ stubPick = i; paint(); });
          stars.appendChild(b);
        })(i);
      }
      root.appendChild(stars);
      var noteIn = el('input', { type:'text', maxlength:'80', placeholder:'一句小感想（可选）', style:'margin:12px 0' });
      noteIn.value = noteDraft;
      noteIn.addEventListener('input', function(){ noteDraft = noteIn.value; });
      root.appendChild(noteIn);
      var btn = el('button', { type:'button', class:'btn wide', text:'盖下票根章 · +2 小爪爪' });
      btn.addEventListener('click', function(){
        btn.disabled = true;
        apiPost('api/stubs', { title: mv.title, genre: mv.genre || '', runtime: mv.runtime || 0, rating: stubPick, note: noteDraft.trim() }).then(function(){
          closeSheet();
          toast('啪！票根盖好章啦', 'good');
          celebrate();
          try { dewReward('看完了电影票根'); } catch(e){}
          return refresh();
        }).catch(function(err){ toast(err.message || '章没盖上', 'warn'); btn.disabled = false; });
      });
      root.appendChild(btn);
    }
    paint();
  }, { kind:'stub' });
}
function heartsEl(n){
  var wrap = el('span', { class:'hearts' });
  for(var i = 1; i <= 5; i++){
    wrap.appendChild(icon('heart', i <= (n || 0) ? 'on' : ''));
  }
  return wrap;
}
function renderStubs(){
  var box = $('#stubWall');
  if(!box) return;
  clear(box);
  var d = S.data;
  if(!d.movies.stubs.length){
    box.appendChild(el('div', { class:'empty-note', text:'还没有票根，看完第一部电影就来盖第一张章吧。' }));
    return;
  }
  d.movies.stubs.forEach(function(st){
    var meta = el('div', { class:'stub-meta' }, [
      st.genre ? el('span', { text: st.genre }) : null,
      st.runtime ? el('span', { text: '· ' + st.runtime + ' 分钟' }) : null,
      el('span', { text: '· ' + relTime(st.t) })
    ]);
    var notes = el('div', { class:'stub-notes' }, [
      (st.ra || st.nota) ? el('div', null, [ el('b', { text: nick('a') + '：' }), heartsEl(st.ra), st.nota ? el('span', { text: ' “' + st.nota + '”' }) : null ]) : null,
      (st.rb || st.noteb) ? el('div', null, [ el('b', { text: nick('b') + '：' }), heartsEl(st.rb), st.noteb ? el('span', { text: ' “' + st.noteb + '”' }) : null ]) : null
    ]);
    var myR = (S.me === 'a') ? (st.ra || 0) : (st.rb || 0);
    var btnRow = el('div', { class:'stub-rate' });
    btnRow.appendChild(el('span', { class:'soft', text: myR ? '我的心动：' : '也来打个分：' }));
    for(var i = 1; i <= 5; i++){
      (function(i){
        var b = el('button', { type:'button', class:'heart-btn' + (i <= myR ? ' on' : ''), 'aria-label': '给这张票根 ' + i + ' 颗心' }, icon('heart'));
        b.addEventListener('click', function(){ rateStub(st, i); });
        btnRow.appendChild(b);
      })(i);
    }
    var card = el('div', { class:'stub' + (st.double ? ' double' : '') }, [
      el('h4', { text: st.title }), meta, notes, btnRow
    ]);
    if(st.double) card.appendChild(el('span', { class:'stub-seal' }, [icon('heart'), '双箭头心动']));
    box.appendChild(card);
  });
}
function rateStub(st, rating){
  apiPost('api/stubs/rate', { id: st.id, rating: rating, note: '' }).then(function(res){
    if(res.double){
      dualHearts('双箭头心动！你们都喜欢这一部');
      celebrate();
    } else {
      toast('心意已经钉在票根上啦');
    }
    return refresh();
  }).catch(function(err){ toast(err.message || '没记上', 'warn'); });
}

/* ---- sync start ---- */
var countFxEl = null;
function setupCountFx(){
  if(countFxEl) return;
  countFxEl = el('div', { id:'countFx', 'aria-hidden':'true' });
  document.body.appendChild(countFxEl);
}
function startSync(lead){
  apiPost('api/screening/sync', { lead: lead }).then(function(res){
    runCountdown(res.syncTarget, res.lead);
    /* v6 同频：3·2·1 倒计时一起数 */
    if(S.syncSend) S.syncSend('sync', { target: res.syncTarget, lead: res.lead });
    return refresh();
  }).catch(function(err){ toast(err.message || '没约成', 'warn'); });
}
function runCountdown(target, lead){
  if(!countFxEl) setupCountFx();
  if(!countFxEl) return;
  clear(countFxEl);
  countFxEl.classList.add('show');
  var num = el('div', { class:'count-num', id:'countNum', text: String(Math.max(1, lead)) });
  var ring = el('div', { class:'count-ring' }, [num, el('div', { class:'count-cap', text:'握住播放键，一起数' })]);
  countFxEl.appendChild(ring);
  function step(){
    var remain = Math.ceil((target - Date.now()) / 1000);
    if(remain > 0){
      var n = document.getElementById('countNum');
      if(n && n.textContent !== String(remain)){
        n.textContent = String(remain);
        n.classList.remove('pop');
        void n.offsetWidth;
        n.classList.add('pop');
      }
      setTimeout(step, 100);
    } else {
      clear(countFxEl);
      countFxEl.appendChild(el('div', { class:'count-go', text:'开播啦！一起按下播放键 ▶' }));
      setTimeout(function(){ countFxEl.classList.remove('show'); clear(countFxEl); }, 1400);
      updateSyncClock();
    }
  }
  step();
}
function tickSync(){
  if(S.view !== 'screening') return; /* 不在放映厅就不必每 250ms 写时钟 */
  updateSyncClock();
}
function pauseScreening(){
  /* v6.1：离开放映厅先把全屏幕布收回来，别让 fixed 幕布盖住别的场景 */
  try { if(screenFull) exitScreenFull(true); } catch(e){}
  /* 离开放映厅：清掉飘完/飘到一半的弹幕、反应气泡与倒计时节点，绝不让它们在后臺继续动画烧 GPU */
  var layer = $('#dmLayer'); if(layer) clear(layer);
  var bl = $('#burstLayer'); if(bl) clear(bl);
  var cf = $('#countFx'); if(cf){ cf.classList.remove('show'); clear(cf); }
  /* 幕布里正在放视频时离开页面：本地视频先暂停；YouTube 内嵌用官方 postMessage 暂停 */
  try {
    var ev = document.querySelector('#screenEmbed video');
    if(ev) ev.pause();
  } catch(e){}
  try {
    var fr = document.querySelector('#screenEmbed iframe');
    if(fr && /youtube(-nocookie)?\.com\/embed\//.test(fr.src)){
      fr.contentWindow.postMessage(JSON.stringify({ event:'command', func:'pauseVideo', args:[] }), '*');
    }
  } catch(e){}
}
function updateSyncClock(){
  var clock = $('#syncClock'), sub = $('#syncSub');
  if(!clock) return;
  var d = S.data;
  if(!d) return;
  var target = d.movies.syncTarget || 0;
  var now = Date.now();
  if(!target){
    clock.textContent = '--:--';
    if(sub) sub.textContent = '还没有约好时间 · 点下面的按钮约一个同步开播';
    return;
  }
  var diff = target - now;
  function setTxt(node, txt){ if(node && node.textContent !== txt) node.textContent = txt; }
  if(diff > 500){
    setTxt(clock, fmtClock(Math.ceil(diff / 1000)));
    if(sub) setTxt(sub, (d.movies.syncBy ? nick(d.movies.syncBy) + ' 发起了同步，' : '') + '准备开播！');
    return;
  }
  var elapsed = Math.floor((now - target) / 1000);
  if(elapsed < 6 * 3600){
    setTxt(clock, fmtClock(elapsed));
    if(sub) setTxt(sub, '一起放映中 · 已经开场 ' + fmtClock(elapsed));
  } else {
    setTxt(clock, '--:--');
    if(sub) setTxt(sub, '上一场已经散场啦，想再看一遍就再约一次');
  }
}

/* ---- wheel ---- */
var WHEEL_COLORS = ['#e98a6b', '#f3bd6a', '#8fbf8a', '#7fb3d9', '#b294d8', '#e79bb2'];
function wheelItems(){ return S.data.movies.watchlist.slice(0, 10); }
function ptOnWheel(a, rr){
  var rad = a * Math.PI / 180;
  return [110 + rr * Math.sin(rad), 110 - rr * Math.cos(rad)];
}
function renderWheel(){
  var svg = $('#wheelSvg'), res = $('#wheelResult');
  if(!svg) return;
  clear(svg);
  var items = wheelItems();
  var cx = 110, cy = 110, r = 100;
  svg.style.transform = 'rotate(' + S.wheelRot + 'deg)';
  if(!items.length){
    svg.appendChild(svgEl('circle', { cx:cx, cy:cy, r:r, fill:'var(--surf-2)', stroke:'var(--bd)', 'stroke-width':2 }));
    if(res) res.textContent = '片单里还没有电影可以抽';
    return;
  }
  var n = items.length, seg = 360 / n;
  var maxChars = n <= 6 ? 7 : 5;
  items.forEach(function(m, i){
    var a0 = i * seg, a1 = (i + 1) * seg;
    var p0 = ptOnWheel(a0, r), p1 = ptOnWheel(a1, r);
    var large = seg > 180 ? 1 : 0;
    var path = 'M ' + cx + ' ' + cy + ' L ' + p0[0].toFixed(1) + ' ' + p0[1].toFixed(1) + ' A ' + r + ' ' + r + ' 0 ' + large + ' 1 ' + p1[0].toFixed(1) + ' ' + p1[1].toFixed(1) + ' Z';
    svg.appendChild(svgEl('path', { d: path, fill: WHEEL_COLORS[i % WHEEL_COLORS.length], stroke:'rgba(255,250,240,.85)', 'stroke-width':1.5 }));
    if(n <= 8){
      var mid = (a0 + a1) / 2;
      var lp = ptOnWheel(mid, r * 0.64);
      var rot = mid;
      if(mid > 90 && mid < 270) rot = mid + 180;
      var label = document.createElementNS(SVGNS, 'text');
      label.setAttribute('x', lp[0].toFixed(1));
      label.setAttribute('y', lp[1].toFixed(1));
      label.setAttribute('fill', '#fffdf6');
      label.setAttribute('font-size', n > 5 ? '9.5' : '11.5');
      label.setAttribute('font-weight', '700');
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('dominant-baseline', 'central');
      label.setAttribute('transform', 'rotate(' + rot.toFixed(1) + ' ' + lp[0].toFixed(1) + ' ' + lp[1].toFixed(1) + ')');
      label.textContent = m.title.length > maxChars ? (m.title.slice(0, maxChars) + '…') : m.title;
      svg.appendChild(label);
    }
  });
  svg.appendChild(svgEl('circle', { cx:cx, cy:cy, r:r, fill:'none', stroke:'rgba(90,60,35,.35)', 'stroke-width':2.5 }));
  if(res){
    var picked = null;
    if(S.wheelPicked){ items.forEach(function(m){ if(m.id === S.wheelPicked) picked = m; }); }
    if(picked){
      clear(res);
      res.appendChild(document.createTextNode('今晚就它了：《' + picked.title + '》 '));
      var setBtn = el('button', { type:'button', class:'btn tiny', text:'设为今晚' });
      setBtn.addEventListener('click', function(){ setTonight(picked.id); });
      res.appendChild(setBtn);
    } else {
      S.wheelPicked = null;
      res.textContent = '点「转一下」，让小院替你们抽一部今晚的电影';
    }
  }
}
function spinWheel(){
  var items = wheelItems();
  if(!items.length){ toast('先往片单里加几部电影吧'); return; }
  var btn = $('#wheelSpin');
  if(btn) btn.disabled = true;
  var res = $('#wheelResult');
  var n = items.length, seg = 360 / n;
  var idx = Math.floor(Math.random() * n);
  var center = (idx + 0.5) * seg;
  var current = S.wheelRot % 360;
  var need = ((360 - center) - current) % 360;
  if(need < 0) need += 360;
  S.wheelRot = S.wheelRot + 360 * 4 + need;
  var svg = $('#wheelSvg');
  if(svg) svg.style.transform = 'rotate(' + S.wheelRot + 'deg)';
  if(res) res.textContent = '转盘在转…';
  setTimeout(function(){
    var m = items[idx];
    S.wheelPicked = m.id;
    renderWheel();
    toast('转盘选出了《' + m.title + '》');
    if(btn) btn.disabled = false;
  }, 4300);
}
/* ---- cinema lights-off + instant reaction bursts ---- */
var CINEMA_LIGHTS_KEY = 'yard.cinema.lights';
function applyCinemaLights(){
  var on = !!S.cinemaLights;
  var root = document.documentElement;
  if(on) root.setAttribute('data-cinema', 'off'); else root.removeAttribute('data-cinema');
  var v = $('#view-screening'); if(v) v.classList.toggle('lights-off', on);
  var btn = $('#btnLights');
  if(btn){
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    var lb = $('#btnLightsLabel'); if(lb) lb.textContent = on ? '开灯' : '关灯看片';
  }
  try { sessionStorage.setItem(CINEMA_LIGHTS_KEY, on ? '1' : '0'); } catch(e){}
}
function toggleCinemaLights(){ S.cinemaLights = !S.cinemaLights; applyCinemaLights(); }
var REACT_BURSTS = [
  { e: '😭', t: '好哭' }, { e: '😂', t: '笑死' }, { e: '❤️', t: '心动' }, { e: '😱', t: '吓一跳' }, { e: '🍿', t: '炫爆米花' }
];
function setupBurstBar(){
  var bar = $('#burstBar'); if(!bar) return;
  clear(bar);
  REACT_BURSTS.forEach(function(b, idx){
    var btn = el('button', { type: 'button', class: 'burst-btn', 'aria-label': '发射反应：' + b.t });
    btn.appendChild(el('span', { class: 'be', text: b.e }));
    btn.appendChild(el('span', { text: b.t }));
    btn.addEventListener('click', function(){
      btn.classList.remove('tap'); void btn.offsetWidth; btn.classList.add('tap');
      setTimeout(function(){ btn.classList.remove('tap'); }, 240);
      fireBurst(b);
      /* v6 同频：同一颗反应气泡也在 TA 的幕布上升起 */
      if(S.syncSend) S.syncSend('burst', { i: idx });
    });
    bar.appendChild(btn);
  });
}
function fireBurst(b){
  var layer = $('#burstLayer'); if(!layer) return;
  var stage = $('#dmStage');
  var H = stage ? stage.clientHeight : 180;
  var n = 8;
  for(var i = 0; i < n; i++){
    var span = document.createElement('span');
    span.className = 'burst-pop';
    var dur = 2.1 + Math.random() * 1.1;
    var leftPct = i < 2 ? (26 + Math.random() * 46) : (8 + Math.random() * 82);
    span.style.left = leftPct.toFixed(1) + '%';
    span.style.setProperty('--sz', (i === 0 ? 34 : (18 + Math.random() * 14)).toFixed(0) + 'px');
    span.style.setProperty('--dur', dur.toFixed(2) + 's');
    span.style.setProperty('--delay', (i * 0.055).toFixed(2) + 's');
    span.style.setProperty('--dx', (Math.random() * 46 - 23).toFixed(0) + 'px');
    span.style.setProperty('--rot', (Math.random() * 26 - 13).toFixed(0) + 'deg');
    span.style.setProperty('--rise', (H + 46 + Math.random() * 40).toFixed(0) + 'px');
    if(i < 2) span.innerHTML = '<span>' + b.e + '</span><span class="bl">' + escHtml(b.t) + '</span>';
    else span.textContent = b.e;
    layer.appendChild(span);
    (function(node, ms){ setTimeout(function(){ if(node.parentNode) node.parentNode.removeChild(node); }, ms); })(span, (dur + 0.4) * 1000);
  }
  if(stage){
    stage.classList.add('burst-glow');
    setTimeout(function(){ stage.classList.remove('burst-glow'); }, 420);
  }
  var empty = $('#dmEmpty'); if(empty) empty.style.display = 'none';
}

/* ============================================================
   v5 · 常用片源快捷入口 + 幕布真实内嵌（B站 / YouTube / 本地与直链视频）
   ============================================================ */
var CINEMA_SRC_KEY = 'yard.cinemaSources.v1';
var CINEMA_PRESET_SOURCES = [
  { id:'godshan', name:'朋友的观影站', note:'自备登录', url:'https://www.godshan.cloud/', ico:'友' },
  { id:'bilibili', name:'哔哩哔哩', note:'弹幕老地方', url:'https://www.bilibili.com/', ico:'B' },
  { id:'youtube', name:'YouTube', note:'海外片源', url:'https://www.youtube.com/', ico:'▶' }
];
var EMBED_VIDEO_MAX = 500 * 1024 * 1024;
function cClean(v, max){
  if(v === null || v === undefined) return '';
  var s = String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim();
  if(max && s.length > max) s = s.slice(0, max);
  return s;
}
function cSafeHttpUrl(s, max){
  s = String(s === null || s === undefined ? '' : s).trim();
  if(!s || s.length > (max || 300)) return '';
  if(!/^https?:\/\//i.test(s)) return '';
  if(/[\u0000-\u001F\u007F\s]/.test(s)) return '';
  try {
    var u = new URL(s);
    if(u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.href;
  } catch(e){ return ''; }
}
function cHostOf(u){ try { return new URL(u).hostname.replace(/^www\./, ''); } catch(e){ return ''; } }
var customSources = [];
function loadCustomSources(){
  var out = [];
  var r = null;
  try { r = safeStorage.getJSON(CINEMA_SRC_KEY, []); } catch(e){ r = null; }
  if(!r || !r.ok || !Array.isArray(r.val)) return out;
  r.val.slice(0, 12).forEach(function(x, i){
    if(!x || typeof x !== 'object') return;
    var url = cSafeHttpUrl(x.url, 300);
    if(!url) return;
    var name = cClean(x.name, 12) || cHostOf(url) || '常用片源';
    out.push({ id: cClean(x.id, 24) || ('c' + i), name: name, note: cClean(x.note, 16) || cHostOf(url), url: url, ico: name.slice(0, 1), custom: true });
  });
  return out;
}
function saveCustomSources(list){
  try {
    return safeStorage.setJSON(CINEMA_SRC_KEY, list.map(function(x){ return { id:x.id, name:x.name, note:x.note, url:x.url }; }));
  } catch(e){ return false; }
}
function allSources(){ return CINEMA_PRESET_SOURCES.concat(customSources); }
function renderSources(){
  var box = $('#cinemaSources');
  if(!box) return;
  clear(box);
  allSources().forEach(function(s){
    var a = el('a', { class:'src-pill', href: s.url, target:'_blank', rel:'noopener noreferrer', title: s.name + ' · ' + s.url, 'aria-label': '打开片源：' + s.name + '（新标签）' }, [
      el('span', { class:'src-ico', text: s.ico || s.name.slice(0, 1) }),
      el('span', { class:'src-tx' }, [
        el('b', { text: s.name }),
        el('small', { text: s.note || cHostOf(s.url) })
      ])
    ]);
    /* 主卡片统一新标签打开；自定义片源的删除按钮叠在主卡片右上角 */
    var main = el('span', { class:'src-main' }, [a]);
    if(s.custom){
      var del = el('button', { type:'button', class:'src-del', 'aria-label': '移除片源 ' + s.name, text:'×' });
      del.addEventListener('click', function(){ removeCustomSource(s.id); });
      main.appendChild(del);
    }
    box.appendChild(el('span', { class:'src-item' }, [main]));
  });
  var add = el('button', { type:'button', class:'src-add', id:'btnAddSource' }, [
    icon('plus', 'sm'), el('span', { text:'添加片源' })
  ]);
  add.addEventListener('click', openAddSourceSheet);
  box.appendChild(add);
}
function removeCustomSource(id){
  var target = null;
  customSources.forEach(function(x){ if(x.id === id) target = x; });
  if(!target) return;
  openConfirm('移除这个片源？', '「' + target.name + '」会从常用片源里拿掉（只是删掉快捷入口，不影响那个网站）。', '移除', function(){
    customSources = customSources.filter(function(x){ return x.id !== id; });
    if(!saveCustomSources(customSources)) toast('没存下来，稍后再试试', 'warn');
    renderSources();
    toast('片源移除了');
  });
}
function openAddSourceSheet(){
  openSheet(function(root){
    root.appendChild(sheetHeader('添加常用片源'));
    root.appendChild(el('p', { class:'soft', style:'margin-bottom:10px', text:'把你们常看的站点收进小院，点一下就在新标签打开。链接只接受 http:// 或 https:// 开头。' }));
    var form = el('form', { class:'src-add-form', autocomplete:'off' });
    var nameLab = el('label', { class:'f' }, ['片源名字']);
    var nameIn = el('input', { type:'text', maxlength:'12', placeholder:'比如：朋友的观影站' });
    nameLab.appendChild(nameIn);
    var urlLab = el('label', { class:'f' }, ['网址']);
    var urlIn = el('input', { type:'url', maxlength:'300', placeholder:'https://…' });
    urlLab.appendChild(urlIn);
    form.appendChild(nameLab);
    form.appendChild(urlLab);
    var row = el('div', { class:'row', style:'justify-content:flex-end;margin-top:4px' });
    var saveBtn = el('button', { type:'submit', class:'btn small', text:'收进常用片源' });
    row.appendChild(saveBtn);
    form.appendChild(row);
    form.addEventListener('submit', function(e){
      e.preventDefault();
      if(customSources.length >= 10){ toast('常用片源最多放 10 个，先删掉一个再加吧', 'warn'); return; }
      var url = cSafeHttpUrl(urlIn.value, 300);
      if(!url){ toast('网址要以 http:// 或 https:// 开头，javascript: 这类链接可不行', 'warn'); return; }
      var host = cHostOf(url);
      var name = cClean(nameIn.value, 12) || host || '常用片源';
      var dupe = customSources.some(function(x){ return x.url === url; });
      if(dupe){ toast('这个片源已经在常用里啦'); return; }
      customSources.push({ id: 'c' + Date.now().toString(36) + Math.floor(Math.random() * 100), name: name, note: host, url: url, custom: true });
      if(!saveCustomSources(customSources)) toast('没存下来，稍后再试试', 'warn');
      renderSources();
      closeSheet();
      toast('「' + name + '」收进常用片源啦', 'good');
    });
    root.appendChild(form);
    setTimeout(function(){ try { nameIn.focus(); } catch(e){} }, 120);
  }, { kind:'cinema-source' });
}

function ytEmbed(id){ return 'https://www.youtube-nocookie.com/embed/' + id + '?rel=0&playsinline=1&enablejsapi=1'; }
/* 把网址里的站点认成一句人话：常用片源里存过名字就用名字（如 godshan.cloud → 朋友的观影站），否则就用域名 */
function siteLabelFor(host){
  var hs = String(host || '').toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  if(!hs) return '';
  var found = '';
  allSources().forEach(function(s){ if(found) return; if(cHostOf(s.url) === hs) found = s.name; });
  return cClean(found, 16) || hs;
}
/* 尽量从播放页网址里认一个片名：?title=/name= 优先，其次路径尾段（play / watch 这种通用词不算） */
function titleFromUrl(u){
  try {
    var keys = ['title', 'name', 'movie', 'film', 'vname', 'song'];
    for(var i = 0; i < keys.length; i++){
      var v = u.searchParams.get(keys[i]);
      if(v){ v = cClean(v, 40); if(v) return v; }
    }
    var segs = u.pathname.split('/').filter(Boolean);
    var last = segs.length ? segs[segs.length - 1] : '';
    try { last = decodeURIComponent(last); } catch(e){}
    last = last.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_+]+/g, ' ').trim();
    if(last && last.length >= 2 && !/^\d+$/.test(last) && !/^(play|player|watch|video|v|movie|film|movie\d*|index|detail|view|live|page)$/i.test(last)){
      return cClean(last, 40);
    }
  } catch(e){}
  return '';
}
function parseEmbedTarget(input){
  var raw = String(input || '').trim();
  if(!raw || raw.length > 400) return { error:'链接太长或者空着，贴一条播放页 / B站 / YouTube 地址试试' };
  if(/[\u0000-\u001F\u007F]/.test(raw)) return { error:'链接里有些奇怪的字符，检查一下再贴' };
  if(/\s/.test(raw)) return { error:'链接里不能带空格，贴一条完整的 http(s) 网址试试' };
  /* v7：除了 http / https，其它协议一律拒：javascript: / data: / vbscript: / file: / blob: 等 */
  var schemeM = /^([a-z][a-z0-9+.\-]*):/i.exec(raw);
  if(schemeM && !/^https?$/i.test(schemeM[1])) return { error:'只收 http:// 或 https:// 开头的网址，这种链接不安全，不能放进幕布' };
  /* 1) 裸 BV 号 / 裸 av 号 */
  var bareBv = /^(BV[0-9A-Za-z]{10})$/.exec(raw);
  if(bareBv){
    return { type:'bili', url:'https://player.bilibili.com/player.html?bvid=' + bareBv[1] + '&autoplay=0&danmaku=0&high_quality=1', title:'B站视频 ' + bareBv[1], key: bareBv[1] };
  }
  var bareAv = /^av(\d{1,12})$/i.exec(raw);
  if(bareAv){
    return { type:'bili', url:'https://player.bilibili.com/player.html?aid=' + bareAv[1] + '&autoplay=0&danmaku=0', title:'B站视频 av' + bareAv[1], key: 'av' + bareAv[1] };
  }
  var direct = cSafeHttpUrl(raw, 400);
  if(direct){
    try {
      var u = new URL(direct);
      var host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
      /* 2) B站链接：带 BV 号或 av 号走官方播放器 */
      if(host === 'bilibili.com' || /\.bilibili\.com$/.test(host)){
        var bv = /(BV[0-9A-Za-z]{10})/.exec(raw);
        if(bv) return { type:'bili', url:'https://player.bilibili.com/player.html?bvid=' + bv[1] + '&autoplay=0&danmaku=0&high_quality=1', title:'B站视频 ' + bv[1], key: bv[1] };
        var avM = /\/video\/av(\d{1,12})/i.exec(u.pathname);
        if(avM) return { type:'bili', url:'https://player.bilibili.com/player.html?aid=' + avM[1] + '&autoplay=0&danmaku=0', title:'B站视频 av' + avM[1], key: 'av' + avM[1] };
        return { error:'这条 B站链接里没找到 BV 号，复制视频页地址或直接贴 BV 号试试' };
      }
      /* 3) YouTube 链接 → 无 Cookie 播放器 */
      if(host === 'youtu.be'){
        var id1 = u.pathname.slice(1).split('/')[0];
        if(/^[A-Za-z0-9_-]{11}$/.test(id1)) return { type:'youtube', url: ytEmbed(id1), title:'YouTube 视频', key: id1 };
      }
      if(host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com'){
        var v = u.searchParams.get('v');
        if(v && /^[A-Za-z0-9_-]{11}$/.test(v)) return { type:'youtube', url: ytEmbed(v), title:'YouTube 视频', key: v };
        var mm = /^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})/.exec(u.pathname);
        if(mm) return { type:'youtube', url: ytEmbed(mm[1]), title:'YouTube 视频', key: mm[1] };
        return { error:'这个 YouTube 链接里没找到视频编号，点进视频页复制完整网址再贴过来' };
      }
      /* 4) 视频直链 → <video> */
      if(/\.(mp4|webm)$/i.test(u.pathname)){
        var fname = u.pathname.split('/').filter(Boolean).pop() || '直链视频';
        return { type:'video', url: u.href, title: fname, key: u.href };
      }
      if(host === 'b23.tv' || host === 'bili2233.cn') return { error:'B站短链接没法直接放进幕布，点进视频页复制带 BV 号的完整网址再贴过来' };
      /* 5) v7：其余合法 http(s) 播放页 → 不做 iframe 内嵌，生成一张「今晚共看」卡片（新标签用自己登录好的会员播） */
      if(!u.hostname || (u.hostname.indexOf('.') === -1 && u.hostname !== 'localhost')){
        return { error:'这个网址看起来不太完整，检查一下域名再贴' };
      }
      var site = siteLabelFor(host);
      return { type:'page', url: u.href, title: titleFromUrl(u), site: site, host: host || u.hostname, key: u.href };
    } catch(e){ return { error:'这条链接看起来不太对，再检查一下' }; }
  }
  if(/\.(mp4|webm)(\?.*)?$/i.test(raw)) return { error:'直链要以 http:// 或 https:// 开头' };
  if(/^b23\.tv\//i.test(raw)) return { error:'B站短链接没法直接放进幕布，点进视频页复制带 BV 号的完整网址再贴过来' };
  if(/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(raw)) return { error:'网址要带上 http:// 或 https:// 开头，比如 https://' + raw };
  return { error:'没认出这条链接：可以贴朋友的观影站等播放页、B站（带 BV 号）/ YouTube 网址，或者 .mp4 / .webm 直链' };
}
var embedState = { active:false, type:'', url:'', objUrl:'', title:'', openUrl:'' };
var screenFull = false;
function setScreenBadge(txt){
  var b = $('#screenBadgeText');
  if(b) b.textContent = txt;
}
function clearEmbedHost(){
  var host = $('#screenEmbed');
  if(host){
    var v = host.querySelector('video');
    if(v){ try { v.pause(); } catch(e){} try { v.removeAttribute('src'); v.load(); } catch(e){} }
    clear(host);
  }
}

/* ============================================================
   v7 · 「今晚共看 · 直达片页」卡片
   贴一条朋友的观影站等普通播放页 → 不做任何 iframe 硬嵌，
   而在幕布正中贴出一张温润的纸张卡片：新标签用自己登录好的会员去播，
   再用画中画/分屏回到小院 3-2-1 同步开播。存 localStorage，刷新不丢。
   ============================================================ */
var WATCH_KEY = 'yard.cinema.watch.v1';
var watchState = null;
var watchEditing = false;

function watchUrlText(url){
  try {
    var u = new URL(url);
    var tail = (u.pathname + u.search).replace(/\/$/, '');
    return u.host + tail;
  } catch(e){ return String(url || '').replace(/^https?:\/\//i, ''); }
}
function cleanWatchData(o){
  if(!o || typeof o !== 'object') return null;
  var url = cSafeHttpUrl(o.url, 400);
  if(!url) return null;
  var u;
  try { u = new URL(url); } catch(e){ return null; }
  if(u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  var rawHost = String(u.hostname || '').toLowerCase();
  if(!rawHost || (rawHost.indexOf('.') === -1 && rawHost !== 'localhost')) return null;
  var host = rawHost.replace(/^www\./, '').replace(/^m\./, '');
  var site = cClean(o.site, 16) || siteLabelFor(host);
  var title = cClean(o.title, 40);
  var t = Number(o.t);
  if(!isFinite(t) || t <= 0) t = Date.now();
  return { url: url, host: host, site: site, title: title, t: t };
}
function loadWatch(){
  var r = null;
  try { r = safeStorage.getJSON(WATCH_KEY, null); } catch(e){ r = null; }
  if(!r || !r.ok || !r.val || typeof r.val !== 'object') return null;
  return cleanWatchData(r.val);
}
function persistWatch(){
  try {
    if(watchState) safeStorage.setJSON(WATCH_KEY, watchState);
    else safeStorage.remove(WATCH_KEY);
  } catch(e){}
}
function saveWatch(){
  persistWatch();
  try { cloudPush('watch_card', watchState); } catch(e){}
}
function renderWatchCard(){
  var box = $('#watchCard');
  var cloth = $('#dmStage');
  if(!box || !cloth) return;
  clear(box);
  var show = !!(watchState && !embedState.active);
  cloth.classList.toggle('has-watch', show);
  box.hidden = !show;
  if(!show){
    if(!embedState.active) setScreenBadge('草坪幕布 · 飘屏弹幕');
    return;
  }
  setScreenBadge('今晚共看 · 直达片页');
  var w = watchState;
  var wrap = el('div', { class:'wc-wrap' });
  wrap.appendChild(el('span', { class:'wc-tape', 'aria-hidden':'true' }));
  var art = el('article', { class:'wc', 'aria-label':'今晚共看卡片' });
  art.appendChild(el('i', { class:'wc-perf', 'aria-hidden':'true' }));
  var body = el('div', { class:'wc-body' });

  /* 第一行：网站标签 + 域名 */
  body.appendChild(el('div', { class:'wc-top' }, [
    el('span', { class:'wc-site' }, [ icon('film', 'sm'), el('b', { text: w.site || w.host }) ]),
    el('span', { class:'wc-host', text: w.host })
  ]));

  /* 片名：自动从网址里认，认不出就留一个温柔的占位；点一下就能改 */
  if(watchEditing){
    var inp = el('input', { type:'text', class:'wc-title-in', maxlength:'40', placeholder:'写个片名，比如：千与千寻', 'aria-label':'给这部片起个片名', autocomplete:'off' });
    inp.value = w.title || '';
    var editDone = false;
    var finishEdit = function(save){
      if(editDone) return;
      editDone = true;
      watchEditing = false;
      if(save && watchState){
        var v = cClean(inp.value, 40);
        if(v !== (watchState.title || '')){
          watchState.title = v;
          watchState.t = Date.now();
          saveWatch();
          if(S.syncSend) S.syncSend('watch', { url: watchState.url, title: watchState.title || '', site: watchState.site || '' });
          toast(v ? '片名改好啦' : '片名先空着，想好了再点一下改');
        }
      }
      renderWatchCard();
    };
    inp.addEventListener('keydown', function(e){
      if(e.key === 'Enter'){ e.preventDefault(); finishEdit(true); }
      else if(e.key === 'Escape' || e.key === 'Esc'){ e.preventDefault(); e.stopPropagation(); finishEdit(false); }
    });
    inp.addEventListener('blur', function(){ finishEdit(true); });
    body.appendChild(inp);
    setTimeout(function(){ try { inp.focus(); var n = inp.value.length; inp.setSelectionRange(n, n); } catch(e){} }, 40);
  } else {
    var tbtn = el('button', { type:'button', class:'wc-title' + (w.title ? '' : ' is-empty'), 'aria-label': w.title ? ('改片名：' + w.title) : '给这部片写个片名', title:'点一下改片名' }, [
      el('span', { class:'wc-title-tx', text: w.title || '点这里写个片名' }),
      icon('edit', 'sm')
    ]);
    tbtn.addEventListener('click', function(){ watchEditing = true; renderWatchCard(); });
    body.appendChild(tbtn);
  }

  /* 贴上的链接预览（点它也能直接新标签打开） */
  body.appendChild(el('a', { class:'wc-url', href: w.url, target:'_blank', rel:'noopener noreferrer', title: w.url, 'aria-label':'打开播放页：' + w.url }, [
    icon('link', 'sm'),
    el('span', { class:'wc-url-tx', text: watchUrlText(w.url) })
  ]));

  /* 三个大按钮：去打开这部片 ↗ / 发给 TA 一起看 / 移除 */
  var go = el('a', { class:'wc-btn go', href: w.url, target:'_blank', rel:'noopener noreferrer' }, [
    el('span', { text:'去打开这部片' }),
    el('span', { class:'wc-arrow', 'aria-hidden':'true', text:'↗' })
  ]);
  var sh = el('button', { type:'button', class:'wc-btn share', 'aria-label':'把这张今晚共看卡片发给 TA' }, [ icon('send', 'sm'), el('span', { text:'发给 TA 一起看' }) ]);
  sh.addEventListener('click', function(){
    if(S.shareGift) S.shareGift('watch', { url: watchState.url, title: watchState.title || '', site: watchState.site || watchState.host || '' });
    else toast('信封还没准备好，稍后再试一次', 'warn');
  });
  var rm = el('button', { type:'button', class:'wc-btn rm', 'aria-label':'移除今晚共看卡片' }, [ icon('x', 'sm'), el('span', { text:'移除' }) ]);
  rm.addEventListener('click', function(){ clearWatch(false); });
  body.appendChild(el('div', { class:'wc-acts' }, [go, sh, rm]));

  body.appendChild(el('p', { class:'wc-hint' }, [
    '打开后用画中画/分屏放片，回到这里点 ',
    el('span', { class:'wc-nw', text:'3-2-1 同步开播' }),
    ' · 弹幕和反应气泡照常飘'
  ]));

  art.appendChild(body);
  wrap.appendChild(art);
  box.appendChild(wrap);
}
function clearWatch(silent){
  watchState = null;
  watchEditing = false;
  saveWatch();
  renderWatchCard();
  if(!silent) toast('今晚共看的卡片收起来啦');
}
/* 本机贴链接 / 今晚电影票「贴成今晚共看」都走这里：校验 → 存 → 画 → 同频广播 */
function setWatchCard(data, opts){
  var w = cleanWatchData(data);
  if(!w) return false;
  if(embedState.active) exitEmbed(true);
  watchState = w;
  watchEditing = false;
  saveWatch();
  renderWatchCard();
  if(!(opts && opts.noBroadcast) && S.syncSend){
    S.syncSend('watch', { url: w.url, title: w.title || '', site: w.site || '' });
  }
  if(!(opts && opts.silent)) toast('「' + (w.site || w.host) + '」贴成今晚共看卡片啦', 'good');
  return true;
}
/* 同频另一端贴了链接 / 信封里收下同一张卡片（不回头广播） */
function applyWatchFromSync(raw){
  if(!raw || typeof raw !== 'object') return null;
  var w = cleanWatchData({ url: raw.url, title: raw.title, site: raw.site, t: Date.now() });
  if(!w) return null;
  if(embedState.active) exitEmbed(true);
  watchState = w;
  watchEditing = false;
  saveWatch();
  renderWatchCard();
  return w;
}
/* v9 云端同步 hook：收到远端值 → 存本机 + 重画卡片（正在改片名时先不抢输入框） */
function watchApplyCloud(val, meta){
  if(watchEditing) return false;
  var w = val ? cleanWatchData(val) : null;
  var incoming = '', prev = '';
  try { incoming = JSON.stringify(w || null); prev = JSON.stringify(watchState || null); } catch(e){ return true; }
  if(incoming === prev) return true;
  if(embedState.active && w){ try { exitEmbed(true); } catch(e){} }
  watchState = w;
  watchEditing = false;
  persistWatch();
  renderWatchCard();
  if(!meta.silent){
    if(w){
      var from = (meta.updated_by && meta.updated_by !== S.me) ? nick(meta.updated_by) : '';
      toast((from ? from + ' ' : 'TA ') + (S.view === 'screening' ? '贴了一部今晚共看 · 点开就能一起看' : '贴了一部今晚共看，去放映厅看看'), 'good');
    } else {
      toast('今晚共看的卡片被 TA 收起来啦');
    }
  }
  return true;
}
/* v6.1：全屏幕布（CSS 铺满视口，ESC 或再点退出；弹幕层与 5 键反应气泡依旧浮在上面） */
function enterScreenFull(){
  var cloth = $('#dmStage');
  if(!cloth) return;
  screenFull = true;
  document.documentElement.classList.add('screen-full');
  cloth.classList.add('is-full');
  var fb = $('#embedFull');
  if(fb){ fb.setAttribute('aria-pressed', 'true'); fb.textContent = '退出全屏'; }
  var bar = $('#burstBar'); if(bar) bar.classList.add('full-float');
}
function exitScreenFull(silent){
  if(!screenFull) return;
  screenFull = false;
  document.documentElement.classList.remove('screen-full');
  var cloth = $('#dmStage'); if(cloth) cloth.classList.remove('is-full');
  var fb = $('#embedFull');
  if(fb){ fb.setAttribute('aria-pressed', 'false'); fb.textContent = '全屏幕布'; }
  var bar = $('#burstBar'); if(bar) bar.classList.remove('full-float');
  if(!silent) toast('回到小院幕布啦');
}
function toggleScreenFull(){
  if(screenFull) exitScreenFull(false);
  else enterScreenFull();
}
function exitEmbed(silent){
  try { exitScreenFull(true); } catch(e){}
  clearEmbedHost();
  if(embedState.objUrl){ try { URL.revokeObjectURL(embedState.objUrl); } catch(e){} }
  embedState = { active:false, type:'', url:'', objUrl:'', title:'', openUrl:'' };
  var cloth = $('#dmStage'); if(cloth) cloth.classList.remove('has-embed');
  var host = $('#screenEmbed'); if(host) host.hidden = true;
  var tools = $('#embedTools'); if(tools) tools.hidden = true;
  var ot = $('#embedOpenTab'); if(ot){ ot.hidden = true; ot.removeAttribute('href'); }
  var ex = $('#embedExit'); if(ex) ex.hidden = true;
  var empty = $('#dmEmpty'); if(empty) empty.style.display = '';
  renderWatchCard();   /* 有今晚共看卡片就重新贴回幕布；没有就恢复默认角标 */
  if(!silent) toast('回到弹幕幕布啦');
}
function enterEmbed(desc){
  var host = $('#screenEmbed');
  if(!host || !desc || !desc.type) return;
  /* v7 防呆：普通网页播放页一律不做 iframe 硬嵌，只生成今晚共看卡片 */
  if(desc.type === 'page'){ setWatchCard({ url: desc.url, title: desc.title, site: desc.site }); return; }
  exitEmbed(true);
  var openUrl = '';
  if(desc.type === 'video' && /^https?:\/\//i.test(desc.url || '')) openUrl = desc.url;
  embedState = { active:true, type:desc.type, url:desc.url, objUrl:desc.objUrl || '', title:desc.title || '', openUrl: openUrl };
  var cloth = $('#dmStage');
  if(cloth) cloth.classList.add('has-embed');
  host.hidden = false;
  if(desc.type === 'bili' || desc.type === 'youtube'){
    /* allow 里已经写了 fullscreen，不再重复写 allowfullscreen，避免 Chromium 控制台 warning */
    var f = el('iframe', {
      src: desc.url,
      title: desc.type === 'bili' ? 'B站视频播放器' : 'YouTube 视频播放器',
      allow:'autoplay; fullscreen; picture-in-picture; encrypted-media; clipboard-write',
      frameborder:'0', scrolling:'no', loading:'eager'
    });
    host.appendChild(f);
  } else if(desc.type === 'video'){
    var v = el('video', { id:'embedVideo', controls:true, playsinline:true, preload:'metadata', src:desc.url, 'aria-label': desc.title || '幕布视频' });
    v.addEventListener('error', function(){
      if(embedState.active && embedState.url === desc.url) toast('这个视频放不出来，可能链接失效或格式不支持，换个链接试试', 'warn');
    });
    host.appendChild(v);
    try {
      var p = v.play();
      if(p && p.catch) p.catch(function(){});
    } catch(e){}
  }
  var tools = $('#embedTools'); if(tools) tools.hidden = false;
  var ex = $('#embedExit'); if(ex) ex.hidden = false;
  var ot = $('#embedOpenTab');
  if(ot){
    if(openUrl){ ot.href = openUrl; ot.hidden = false; }
    else { ot.removeAttribute('href'); ot.hidden = true; }
  }
  var empty = $('#dmEmpty'); if(empty) empty.style.display = 'none';
  setScreenBadge('幕布放映中 · 弹幕照常飘');
  renderWatchCard();   /* 内嵌播放期间先收起共看卡片，退出后自动贴回来 */
  toast('幕布放起来啦，弹幕和反应气泡照常飘');
}
function startEmbedFromInput(raw){
  var desc = parseEmbedTarget(raw);
  if(!desc || desc.error){ toast((desc && desc.error) || '没认出这条链接', 'warn'); return false; }
  if(desc.type === 'page'){
    var ok = setWatchCard({ url: desc.url, title: desc.title, site: desc.site });
    if(ok){
      try { var st = $('#dmStage'); if(st && st.scrollIntoView) st.scrollIntoView({ behavior:'smooth', block:'nearest' }); } catch(e){}
    }
    return ok;
  }
  enterEmbed(desc);
  return true;
}
function handleLocalVideoPick(file){
  if(!file) return;
  var name = cClean(file.name, 120) || '本地视频';
  var extM = name.match(/\.([a-z0-9]+)$/i);
  var ext = extM ? extM[1].toLowerCase() : '';
  var okExt = (ext === 'mp4' || ext === 'webm');
  var okMime = (file.type === 'video/mp4' || file.type === 'video/webm');
  if(!okExt && !okMime){ toast('暂不支持这个视频格式，mp4 / webm 最稳', 'warn'); return; }
  if(!file.size){ toast('这个视频文件好像是空的', 'warn'); return; }
  if(file.size > EMBED_VIDEO_MAX){ toast('这个视频超过 500MB 啦，换个小一点的本地文件吧', 'warn'); return; }
  var url;
  try { url = URL.createObjectURL(file); } catch(e){ toast('这个视频没能打开，再试一次', 'warn'); return; }
  enterEmbed({ type:'video', url: url, objUrl: url, title: name });
}
function setupCinemaV5(){
  customSources = loadCustomSources();
  renderSources();
  watchState = loadWatch();
  renderWatchCard();
  var form = $('#embedForm');
  var inp = $('#embedInput');
  if(form && inp){
    form.addEventListener('submit', function(e){
      e.preventDefault();
      var ok = startEmbedFromInput(inp.value);
      if(ok) inp.value = '';
    });
  }
  var ex = $('#embedExit');
  if(ex) ex.addEventListener('click', function(){ exitEmbed(false); });
  var full = $('#embedFull');
  if(full) full.addEventListener('click', function(){ toggleScreenFull(); });
  document.addEventListener('keydown', function(e){
    if((e.key === 'Escape' || e.key === 'Esc') && screenFull){ exitScreenFull(false); }
  });
  var fb = $('#embedFileBtn'), fi = $('#embedFile');
  if(fb && fi) fb.addEventListener('click', function(){ try { fi.click(); } catch(e){} });
  if(fi) fi.addEventListener('change', function(){
    var f = fi.files && fi.files[0];
    handleLocalVideoPick(f);
    try { fi.value = ''; } catch(e){}
  });
  window.__yardCinema = {
    parseEmbedTarget: parseEmbedTarget,
    enterEmbed: enterEmbed,
    exitEmbed: exitEmbed,
    embedState: function(){ return embedState; },
    allSources: allSources,
    customSources: function(){ return customSources; },
    renderSources: renderSources,
    handleLocalVideoPick: handleLocalVideoPick,
    startEmbedFromInput: startEmbedFromInput,
    toggleScreenFull: toggleScreenFull,
    isFull: function(){ return screenFull; },
    watchState: function(){ return watchState; },
    loadWatch: loadWatch,
    setWatchCard: setWatchCard,
    clearWatch: clearWatch,
    applyWatchFromSync: applyWatchFromSync,
    renderWatchCard: renderWatchCard
  };
}

export {
  setupScreening, emitDanmaku, spawnDanmaku, flushDanmaku, sendDanmaku, renderScreening, findTonightMovie, renderTonightTicket, renderWatchList, setTonight, removeMovie, openStubSheet, heartsEl, renderStubs, rateStub, setupCountFx, startSync, runCountdown, tickSync, pauseScreening, updateSyncClock, wheelItems, ptOnWheel, renderWheel, spinWheel, applyCinemaLights, toggleCinemaLights, setupBurstBar, fireBurst, stubPick, countFxEl, WHEEL_COLORS, CINEMA_LIGHTS_KEY, REACT_BURSTS, setupCinemaV2, CINEMA_SRC_KEY, CINEMA_PRESET_SOURCES, parseEmbedTarget, enterEmbed, exitEmbed, renderSources, setupCinemaV5, toggleScreenFull, enterScreenFull, exitScreenFull,
  WATCH_KEY, setWatchCard, clearWatch, applyWatchFromSync, renderWatchCard, watchApplyCloud
};
