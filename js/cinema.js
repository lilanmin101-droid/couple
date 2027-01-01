/* ============================================================================
   cinema.js · 草坪幕布放映厅
   职责：飘屏弹幕、今晚电影票、3-2-1 同步开播倒计时、想看片单、抽片转盘、
        观影票根墙与盖章评分、关灯看片模式、5 键一键反应气泡。
   ============================================================================ */
import {
  $, $$, S, REACTIONS, SVGNS, apiPost, celebrate, clear, closeSheet, dualHearts, el,
  escHtml, fmtClock, icon, nick, openConfirm, openSheet, pad2, refresh, relTime,
  sheetHeader, svgEl, toast
} from './core.js';
import { dewReward } from './yard.js';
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
    spawnDanmaku({ id: res.id || ('tmp' + Date.now()), by: S.me, text: text });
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
  }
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
  /* 离开放映厅：清掉飘完/飘到一半的弹幕、反应气泡与倒计时节点，绝不让它们在后臺继续动画烧 GPU */
  var layer = $('#dmLayer'); if(layer) clear(layer);
  var bl = $('#burstLayer'); if(bl) clear(bl);
  var cf = $('#countFx'); if(cf){ cf.classList.remove('show'); clear(cf); }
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
  REACT_BURSTS.forEach(function(b){
    var btn = el('button', { type: 'button', class: 'burst-btn', 'aria-label': '发射反应：' + b.t });
    btn.appendChild(el('span', { class: 'be', text: b.e }));
    btn.appendChild(el('span', { text: b.t }));
    btn.addEventListener('click', function(){
      btn.classList.remove('tap'); void btn.offsetWidth; btn.classList.add('tap');
      setTimeout(function(){ btn.classList.remove('tap'); }, 240);
      fireBurst(b);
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

export {
  setupScreening, emitDanmaku, spawnDanmaku, flushDanmaku, sendDanmaku, renderScreening, findTonightMovie, renderTonightTicket, renderWatchList, setTonight, removeMovie, openStubSheet, heartsEl, renderStubs, rateStub, setupCountFx, startSync, runCountdown, tickSync, pauseScreening, updateSyncClock, wheelItems, ptOnWheel, renderWheel, spinWheel, applyCinemaLights, toggleCinemaLights, setupBurstBar, fireBurst, stubPick, countFxEl, WHEEL_COLORS, CINEMA_LIGHTS_KEY, REACT_BURSTS, setupCinemaV2
};
