/* ============================================================================
   journal.js · 小院手账
   职责：每日默契问答 + 往期默契 + 小院设置、封蜡慢信、刮刮乐金箔心愿卡、
        拍立得回忆墙（含导出 PNG）、手账分类胶囊（默认只渲染当前分类）。
   ============================================================================ */
import {
  $, $$, S, V3_POLA_KEY, V3_SCRATCH_KEY, apiPost, celebrate, clear, closeSheet, el,
  escHtml, icon, nick, openConfirm, openSheet, otherSlot, refresh, rerenderAll,
  sheetHeader, showSeal, toast, todayStr, v3Clean, v3CleanMulti, v3Download,
  v3FmtDate, v3FmtDay, v3Id, v3QuotaWarn, v3ReadJSON, v3Save, v3ValidDay, BOOT_AT
} from './core.js';
import { dewReward, renderYardBoard } from './yard.js';
import { LB_meData, LB_picCurrent, LB_setViewSlot, LB_viewSlot } from './local.js';
import { cloudPush } from './cloud.js';
/* ============================================================
   Mailbox: daily question + settings + history
   ============================================================ */
var lastRevealKey = '', lastRevealAt = 0;
function setupMailbox(){
  var form = $('#settingsForm');
  if(form){
    form.addEventListener('submit', function(e){
      e.preventDefault();
      var btn = form.querySelector('button[type=submit]');
      if(btn) btn.disabled = true;
      apiPost('api/settings', {
        nickA: ($('#stNickA') ? $('#stNickA').value : ''),
        nickB: ($('#stNickB') ? $('#stNickB').value : ''),
        anniversary: ($('#stAnniv') ? $('#stAnniv').value : ''),
        meetDate: ($('#stMeet') ? $('#stMeet').value : '')
      }).then(function(){ toast('门牌挂好啦', 'good'); return refresh(); }).catch(function(err){ toast(err.message || '没挂上', 'warn'); }).then(function(){ if(btn) btn.disabled = false; });
    });
  }
}
function renderMailbox(){
  var d = S.data;
  var q = d.question;
  var qd = $('#qDay');
  if(qd) qd.textContent = '第 ' + ((q.qid || 0) + 1) + ' 封 · ' + q.day;
  var qt = $('#qText');
  if(qt) qt.textContent = q.text;
  var body = $('#qBody');
  var me = S.me, other = otherSlot(me);
  var mine = S.myAnswer;
  if(mine === null || mine === undefined){
    try { var mm = LB_meData(); if(S.local) mine = mm.answer; } catch(e){}
  }
  if(body){
    clear(body);
    if(q.revealed){
      body.appendChild(el('div', { class:'sealed' }, [ icon('check'), '两只信封都打开啦' ]));
      var boxA = el('div', { class:'ans-box' + (me === 'a' ? ' mine' : ' theirs') }, [
        el('div', { class:'ans-who' }, [ icon('heart'), nick('a') ]),
        el('div', { class:'ans-text', text: (q.answers && q.answers.a) || '' })
      ]);
      var boxB = el('div', { class:'ans-box' + (me === 'b' ? ' mine' : ' theirs') }, [
        el('div', { class:'ans-who' }, [ icon('heart'), nick('b') ]),
        el('div', { class:'ans-text', text: (q.answers && q.answers.b) || '' })
      ]);
      var revealKey = q.day + '|' + ((q.answers && q.answers.a) || '') + '|' + ((q.answers && q.answers.b) || '');
      if(revealKey !== lastRevealKey){
        lastRevealKey = revealKey;
        var revealSilent = (Date.now() - BOOT_AT) < 3000;
        lastRevealAt = revealSilent ? 0 : Date.now();
        if(!revealSilent){
          setTimeout(celebrate, 160);
          setTimeout(function(){ showSeal('♥', '默契揭晓'); }, 260);
        }
      }
      // keep the spring-pop replay across the immediate re-render after submitting
      if(Date.now() - lastRevealAt < 900){
        boxA.classList.add('unlock-anim');
        boxB.classList.add('unlock-anim');
      }
      body.appendChild(boxA);
      body.appendChild(boxB);
    } else if(!mine){
      var ta = el('textarea', { id:'qAnswer', maxlength:'140', placeholder:'写下你的答案（TA 现在看不到哦）' });
      body.appendChild(ta);
      if(q.has[other]) body.appendChild(el('span', { class:'pill soft', text: nick(other) + ' 已经写好了，就差你啦' }));
      var btn = el('button', { type:'button', class:'btn', text:'封进信封 · +2 小爪爪' });
      btn.addEventListener('click', function(){
        var v = ta.value.trim();
        if(!v){ toast('先写一句再封进信封吧'); return; }
        btn.disabled = true;
        apiPost('api/question', { answer: v }).then(function(){
          S.myAnswer = v;
          toast('信封已经塞进信箱啦', 'good');
          return refresh();
        }).then(function(){ renderMailbox(); renderYardBoard(); }).catch(function(err){ toast(err.message || '没封上', 'warn'); btn.disabled = false; });
      });
      body.appendChild(btn);
    } else {
      body.appendChild(el('div', { class:'ans-box mine' }, [
        el('div', { class:'ans-who' }, [ icon('check'), '我写的（' + nick(me) + '）' ]),
        el('div', { class:'ans-text', text: mine })
      ]));
      if(q.has[other]){
        body.appendChild(el('div', { class:'ans-locked' }, [
          el('div', { class:'locked-lines' }, [ el('i'), el('i'), el('i') ]),
          el('b', { text: nick(other) + ' 的答案已经封好了' }),
          el('span', { text: '等你们两个人都写下，两只信封才会一起翻开' })
        ]));
      } else {
        body.appendChild(el('div', { class:'ans-locked' }, [
          el('div', { class:'locked-lines' }, [ el('i'), el('i'), el('i') ]),
          el('b', { text: '还差 ' + nick(other) + ' 的那一封' }),
          el('span', { text: '等 TA 也写下答案，就会一起翻开，还会有一个默契揭晓的小动画' })
        ]));
      }
      var editBtn = el('button', { type:'button', class:'btn tiny ghost', text:'重新写这一封' });
      editBtn.addEventListener('click', function(){
        clear(body);
        var ta2 = el('textarea', { id:'qAnswer', maxlength:'140' });
        ta2.value = mine;
        body.appendChild(ta2);
        var b2 = el('button', { type:'button', class:'btn', text:'更新信封' });
        b2.addEventListener('click', function(){
          var v2 = ta2.value.trim();
          if(!v2){ toast('写一点内容吧'); return; }
          b2.disabled = true;
          apiPost('api/question', { answer: v2 }).then(function(){
            S.myAnswer = v2;
            toast('信封更新好啦');
            return refresh();
          }).then(function(){ renderMailbox(); }).catch(function(err){ toast(err.message || '没更新成功', 'warn'); b2.disabled = false; });
        });
        body.appendChild(b2);
      });
      body.appendChild(editBtn);
    }
  }
  var st = d.settings;
  var na = $('#stNickA'), nb = $('#stNickB'), an = $('#stAnniv'), mt = $('#stMeet');
  if(na && document.activeElement !== na) na.value = st.nickA || '';
  if(nb && document.activeElement !== nb) nb.value = st.nickB || '';
  if(an && document.activeElement !== an) an.value = st.anniversary || '';
  if(mt && document.activeElement !== mt) mt.value = st.meetDate || '';
  var note = $('#identityNote');
  if(note){
    clear(note);
    var modeText = S.local
      ? '你现在是「' + nick(S.me) + '」· 当前是本地体验模式，数据存在这台设备的浏览器里，不联网也能玩。'
      : '你现在是「' + nick(S.me) + '」· 小院数据存在服务器上，两个人打开的是同一个院子。';
    note.appendChild(document.createTextNode(modeText + ' 昵称和日期随时可以在这里改。'));
    if(S.local){
      note.appendChild(document.createTextNode(' '));
      var sw = el('button', { type:'button', class:'btn tiny ghost', text:'切换到' + nick(other) + ' 视角' });
      sw.addEventListener('click', function(){
        LB_setViewSlot(otherSlot(S.me));
        S.me = LB_viewSlot();
        var meData = LB_meData();
        S.myAnswer = meData.answer;
        S.liked = meData.liked || [];
        S.pic = LB_picCurrent(S.me);
        rerenderAll();
        toast('现在你是 ' + nick(S.me) + ' 啦');
      });
      note.appendChild(sw);
    }
  }
  renderHistory();
}
function renderHistory(){
  var box = $('#historyList');
  if(!box) return;
  clear(box);
  var hist = S.data.history || [];
  if(!hist.length){
    box.appendChild(el('div', { class:'empty-note', text:'还没有往期默契，今天写下第一封吧。' }));
    return;
  }
  hist.forEach(function(h){
    box.appendChild(el('div', { class:'history-item' }, [
      el('div', { class:'soft tiny', text: h.day }),
      el('div', { class:'hq', text: h.text }),
      el('div', { class:'ha' }, [
        el('div', null, [ el('b', { text: nick('a') + '：' }), h.a ]),
        el('div', null, [ el('b', { text: nick('b') + '：' }), h.b ])
      ])
    ]));
  });
}

/* ---- wax-sealed open-when letters ---- */
var SEAL_KEY = 'yard.sealed.v1';
var WAX_WHENS = ['想我的时候', '睡不着的时候', '吵完架的时候', '熬夜赶工时', '下次见面那天'];
var sealUid = 0;
function seedSealed(){
  var t = Date.now();
  return [
    { id: 'seed-want', when: '想我的时候', by: 'a', t: t - 86400000,
      body: '如果此刻你在想我，那我也一定正在想你。\n\n抬头看看今晚的月亮——不管隔多远，我们看的是同一轮。\n\n深呼吸一下，我就在你心里呀。' },
    { id: 'seed-sleep', when: '睡不着的时候', by: 'b', t: t - 4 * 3600000,
      body: '睡不着也没关系，不用勉强自己。\n\n把被子裹紧一点，打开留声机里的雨声，我在这里轻轻拍你。\n\n晚安，明天见。' }
  ];
}
function loadSealed(){
  var raw = null;
  try { raw = localStorage.getItem(SEAL_KEY); } catch(e){ return seedSealed(); }
  if(raw === null){
    var seed = seedSealed();
    saveSealed(seed);
    return seed;
  }
  var a = null;
  try { a = JSON.parse(raw); } catch(e){ a = null; }
  if(!Array.isArray(a)){
    var seed2 = seedSealed();
    saveSealed(seed2);
    return seed2;
  }
  var out = [], seen = {};
  for(var i = 0; i < a.length && out.length < 40; i++){
    var it = a[i];
    if(!it || typeof it !== 'object' || Array.isArray(it)) continue;
    var body = (typeof it.body === 'string') ? it.body.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim() : '';
    if(!body) continue;
    var when = (typeof it.when === 'string' && it.when.trim()) ? it.when.trim().slice(0, 16) : '想我的时候';
    var by = (it.by === 'b') ? 'b' : 'a';
    var t = Number(it.t); if(!isFinite(t) || t <= 0) t = Date.now();
    var id = (typeof it.id === 'string' && it.id) ? it.id.slice(0, 40) : ('s' + Date.now() + '_' + i);
    if(seen[id]) continue;
    seen[id] = 1;
    out.push({ id: id, when: when, by: by, t: t, body: body.slice(0, 2000), opened: !!it.opened });
  }
  try { if(JSON.stringify(out) !== JSON.stringify(a)) saveSealed(out); } catch(e){}
  return out;
}
function saveSealed(a){
  try { localStorage.setItem(SEAL_KEY, JSON.stringify(a.slice(-40))); } catch(e){ try { v3QuotaWarn(); } catch(e2){} }
}
function fmtSealDate(t){
  if(!t) return '';
  var d = new Date(t);
  return (d.getMonth() + 1) + '月' + d.getDate() + '日';
}
function whenParts(w){
  w = String(w || '').trim();
  if(/的时候$/.test(w)) return { pre: '当你', core: w.slice(0, -3), suf: '的时候' };
  if(/时$/.test(w)) return { pre: '当你', core: w.slice(0, -1), suf: '时' };
  return { pre: '等到', core: w, suf: '' };
}
function whenHtml(w, tag){
  var p = whenParts(w), t = tag || 'em';
  return escHtml(p.pre) + '<' + t + '>' + escHtml(p.core) + '</' + t + '>' + escHtml(p.suf);
}
function waxSealSvg(){
  var id = 'ws' + (++sealUid);
  var n = 12, R = 23, r = 20.4, cx = 26, cy = 26;
  function pt(rad, ang){ return [cx + rad * Math.cos(ang), cy + rad * Math.sin(ang)]; }
  var start = pt(R, -Math.PI / 2);
  var d = 'M ' + start[0].toFixed(2) + ' ' + start[1].toFixed(2);
  for(var k = 0; k < n; k++){
    var a1 = -Math.PI / 2 + (k + 1) * 2 * Math.PI / n;
    var am = -Math.PI / 2 + (k + 0.5) * 2 * Math.PI / n;
    var p1 = pt(R, a1), cm = pt(r, am);
    d += ' Q ' + cm[0].toFixed(2) + ' ' + cm[1].toFixed(2) + ' ' + p1[0].toFixed(2) + ' ' + p1[1].toFixed(2);
  }
  d += ' Z';
  return '<svg viewBox="0 0 52 52">' +
    '<defs><radialGradient id="' + id + '" cx="36%" cy="30%" r="78%"><stop offset="0" stop-color="#F08A98"/><stop offset=".52" stop-color="#D65768"/><stop offset="1" stop-color="#9E2B44"/></radialGradient></defs>' +
    '<path d="' + d + '" fill="url(#' + id + ')"/>' +
    '<circle cx="26" cy="26" r="15.2" fill="none" stroke="rgba(255,232,220,.62)" stroke-width="1.1"/>' +
    '<circle cx="26" cy="26" r="12.4" fill="rgba(150,32,56,.32)"/>' +
    '<text x="26" y="27" text-anchor="middle" dominant-baseline="central" font-family="Noto Serif SC, Songti SC, serif" font-size="13.5" font-weight="700" fill="#FFF1E4">封</text>' +
    '<ellipse cx="18.5" cy="14.5" rx="6.4" ry="3.2" fill="rgba(255,255,255,.32)" transform="rotate(-28 18.5 14.5)"/>' +
  '</svg>';
}
function renderSealed(){
  var box = $('#waxGrid'); if(!box) return;
  clear(box);
  var list = loadSealed();
  if(!list.length){
    box.appendChild(el('div', { class: 'empty-note', style: 'grid-column:1/-1', text: '还没有封蜡慢信。写一封吧：把想说的话封进蜡里，等那个时刻到了再拆开。' }));
    return;
  }
  list.slice().sort(function(a, b){ return (b.t || 0) - (a.t || 0); }).forEach(function(item){
    var card = el('div', { class: 'wax-card' + (item.opened ? ' open' : ''), 'data-id': item.id });
    var env = el('button', { type: 'button', class: 'env', 'aria-expanded': item.opened ? 'true' : 'false', 'aria-label': '拆开慢信：当你' + item.when + '的时候再拆开' });
    env.innerHTML = '<span class="env-flap" aria-hidden="true"></span>' +
      '<span class="env-when">' + whenHtml(item.when, 'em') + '</span>' +
      '<span class="env-sub">封蜡慢信 · ' + escHtml(nick(item.by || 'a')) + ' 封好</span>' +
      '<span class="env-peek">点开蜡封，拆开这封信</span>' +
      '<span class="env-seal" aria-hidden="true">' + waxSealSvg() + '</span>';
    var letter = el('div', { class: 'env-letter', 'aria-hidden': item.opened ? 'false' : 'true' });
    letter.innerHTML = '<div class="letter-paper">' +
      '<div class="paper-when">' + whenHtml(item.when, 'b') + '，再拆开这封信</div>' +
      '<p class="paper-body">' + escHtml(item.body) + '</p>' +
      '<div class="paper-sign">—— ' + escHtml(nick(item.by || 'a')) + ' · ' + escHtml(fmtSealDate(item.t)) + '</div>' +
      '<div class="paper-acts">' +
        '<button type="button" class="btn tiny ghost" data-act="reseal">重新封好</button>' +
        '<button type="button" class="btn tiny ghost" data-act="delete">烧掉这封</button>' +
      '</div>' +
    '</div>';
    /* v9：拆开 / 重新封好的状态也存起来并同步云端（B 拆开后，A 那边也看到已拆开） */
    function setOpenedFlag(val){
      if(!!item.opened === !!val) return;
      item.opened = !!val;
      var arr = loadSealed();
      var hit = false;
      for(var k = 0; k < arr.length; k++){ if(arr[k].id === item.id){ arr[k].opened = !!val; hit = true; break; } }
      if(!hit) return;
      saveSealed(arr);
      try { cloudPush('letters', arr); } catch(e){}
    }
    env.addEventListener('click', function(){
      var open = !card.classList.contains('open');
      card.classList.toggle('open', open);
      env.setAttribute('aria-expanded', open ? 'true' : 'false');
      letter.setAttribute('aria-hidden', open ? 'false' : 'true');
      if(open) setOpenedFlag(true);
    });
    letter.addEventListener('click', function(e){
      var b = e.target.closest ? e.target.closest('button[data-act]') : null;
      if(!b) return;
      var act = b.getAttribute('data-act');
      if(act === 'reseal'){
        card.classList.remove('open');
        env.setAttribute('aria-expanded', 'false');
        letter.setAttribute('aria-hidden', 'true');
        setOpenedFlag(false);
        toast('重新封好蜡啦，等那个时刻再拆');
      } else if(act === 'delete'){
        openConfirm('把「' + item.when + '」这封慢信烧掉？', '蜡封和信纸都会从手账里消失，再也不能拆开了。', '烧掉', function(){
          var next = loadSealed().filter(function(x){ return x.id !== item.id; });
          saveSealed(next);
          try { cloudPush('letters', next); } catch(e){}
          renderSealed();
          toast('这封信化成了一缕烟');
        });
      }
    });
    /* v6：封好发给 TA · 把这一封慢信塞进信封链接 */
    var shareBtn = el('button', { type: 'button', class: 'btn tiny ghost wax-share', 'data-act': 'share', 'aria-label': '把「' + item.when + '」这封慢信封好发给 TA' }, [icon('link', 'sm'), '封好发给 TA']);
    shareBtn.addEventListener('click', function(){
      if(S.shareGift) S.shareGift('letter', { when: item.when, body: item.body, by: item.by || 'a' });
      else toast('信封还没准备好，稍后再试一次', 'warn');
    });
    var foot = el('div', { class: 'wax-foot' }, [shareBtn]);
    card.appendChild(env);
    card.appendChild(letter);
    card.appendChild(foot);
    box.appendChild(card);
  });
}
function openLetterComposer(){
  var picked = WAX_WHENS[0];
  var customMode = false;
  openSheet(function(root){
    root.appendChild(sheetHeader('写一封封蜡慢信'));
    root.appendChild(el('p', { class: 'soft tiny', style: 'margin-bottom:10px', text: '选一个「当你……的时候」：TA 会先看到蜡封，等那一刻真的来临时再拆开。' }));
    var chips = el('div', { class: 'wax-presets', role: 'group', 'aria-label': '拆信时刻' });
    var customIn = el('input', { type: 'text', maxlength: '14', placeholder: '或者写一个自己的时刻，比如：下雨的傍晚' });
    customIn.style.display = 'none';
    function paintChips(){
      clear(chips);
      WAX_WHENS.forEach(function(w){
        var b = el('button', { type: 'button', class: 'wax-chip' + (!customMode && w === picked ? ' on' : ''), text: w });
        b.addEventListener('click', function(){ picked = w; customMode = false; customIn.style.display = 'none'; paintChips(); });
        chips.appendChild(b);
      });
      var cb = el('button', { type: 'button', class: 'wax-chip' + (customMode ? ' on' : ''), text: '自定义…' });
      cb.addEventListener('click', function(){ customMode = true; customIn.style.display = ''; paintChips(); try { customIn.focus(); } catch(e){} });
      chips.appendChild(cb);
    }
    paintChips();
    root.appendChild(el('label', { class: 'f', text: '什么时候拆开' }));
    var gap = el('div', { style: 'height:6px' });
    root.appendChild(gap);
    root.appendChild(chips);
    root.appendChild(customIn);
    var ta = el('textarea', { maxlength: '300', placeholder: '写下想说的话。不用很长，像在被窝里小声说的那一种。' });
    var lab = el('label', { class: 'f', text: '信里写的话', style: 'margin-top:10px' });
    root.appendChild(lab);
    root.appendChild(ta);
    root.appendChild(el('p', { class: 'soft tiny', style: 'margin-top:6px', text: '落款会是「' + nick(S.me) + '」，封好后会出现在手账的封蜡慢信里。' }));
    var row = el('div', { class: 'row', style: 'margin-top:12px;justify-content:flex-end' }, [
      el('button', { type: 'button', class: 'btn ghost', text: '先不写了', onclick: closeSheet }),
      el('button', { type: 'button', class: 'btn', text: '滴蜡封好 · 交给时间' })
    ]);
    var saveBtn = row.lastElementChild;
    saveBtn.addEventListener('click', function(){
      var when = customMode ? customIn.value.trim() : picked;
      if(!when){ toast('先写一个什么时候拆开吧'); return; }
      var body = ta.value.trim();
      if(body.length < 2){ toast('信里还没写字呢'); return; }
      var arr = loadSealed();
      arr.push({ id: 's' + Date.now() + Math.floor(Math.random() * 1000), when: when.slice(0, 14), body: body.slice(0, 300), by: S.me, t: Date.now() });
      saveSealed(arr);
      try { cloudPush('letters', arr); } catch(e){}
      closeSheet();
      renderSealed();
      toast('滴蜡封好啦，等那个时刻再拆', 'good');
    });
    root.appendChild(row);
  }, { kind: 'letter' });
}
/* ============================================================================
   B) Scratch · date wish cards  ·  yard.scratch.v1
   ============================================================================ */
var SCRATCH_PRESETS = [
  ['各自煮一碗面，开着视频碰个杯', '异地今晚'],
  ['把歌单里第 7 首歌定为今天的主题曲，一起听完再挂', '异地今晚'],
  ['下次见面第一件事：不说话，抱满 60 秒', '下次见面'],
  ['各自拍一张此刻的窗外，交换成今天的明信片', '异地今晚'],
  ['挑一张旧照片，讲一个对方不知道的当时想法', '异地今晚'],
  ['一起挑一部没看过的电影，数到三同时按下播放', '异地今晚'],
  ['见面那天，去吃一家两个人从没去过的小店', '下次见面'],
  ['见面前一晚，各自写下三件明天最想一起做的事', '下次见面'],
  ['开着视频各做各的事，安安静静陪对方 20 分钟', '异地今晚'],
  ['下次见面时，把这条念给对方听，然后说一句「还好有你」', '下次见面']
];
var SCRATCH_CATS = ['异地今晚', '下次见面', '专属兑换券', '自定义惊喜'];
var scratch = null;
var scratchPaintedId = '';
var scratchStarted = false;
var scratchState = { drawing: false, revealed: false, lastX: 0, lastY: 0, ratio: 0, lastMeasure: 0 };

function scratchCardClean(o, forceId){
  if(!o || typeof o !== 'object' || Array.isArray(o)) return null;
  var text = v3CleanMulti(o.text, 80);
  if(!text) return null;
  var cat = SCRATCH_CATS.indexOf(o.cat) >= 0 ? o.cat : '自定义惊喜';
  var sign = v3Clean(o.sign, 12);
  var id = v3Clean(o.id, 40) || v3Id('sc');
  var at = Number(o.createdAt);
  if(!isFinite(at) || at < 0) at = Date.now();
  var by = (o.by === 'a' || o.by === 'b') ? o.by : '';
  return { id: id, text: text, cat: cat, sign: sign, preset: !!o.preset, by: by, createdAt: Math.floor(at), revealed: !!o.revealed };
}
function scratchSeed(){
  var now = Date.now();
  var cards = SCRATCH_PRESETS.map(function(p, i){
    return { id: 'sp' + i, text: p[0], cat: p[1], sign: '', preset: true, by: '', createdAt: now + i };
  });
  var first = cards.shift();
  return { v: 1, deck: cards, current: first, drawn: [] };
}
function scratchClean(raw){
  if(!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  var out = { v: 1, deck: [], current: null, drawn: [] };
  var seen = {};
  var cur = scratchCardClean(raw.current);
  if(cur){ out.current = cur; seen[cur.id] = 1; }
  if(Array.isArray(raw.deck)){
    for(var i = 0; i < raw.deck.length && out.deck.length < 80; i++){
      var c = scratchCardClean(raw.deck[i]);
      if(c && !seen[c.id]){ seen[c.id] = 1; c.revealed = false; out.deck.push(c); }
    }
  }
  if(Array.isArray(raw.drawn)){
    for(var k = raw.drawn.length - 1; k >= 0 && out.drawn.length < 80; k--){
      var d = raw.drawn[k];
      if(!d || typeof d !== 'object' || Array.isArray(d)) continue;
      var txt = v3CleanMulti(d.text, 80);
      if(!txt) continue;
      var at = Number(d.at); if(!isFinite(at) || at < 0) at = Date.now();
      out.drawn.unshift({
        id: v3Clean(d.id, 40) || v3Id('dr'),
        text: txt,
        cat: SCRATCH_CATS.indexOf(d.cat) >= 0 ? d.cat : '自定义惊喜',
        sign: v3Clean(d.sign, 12),
        at: Math.floor(at),
        date: v3ValidDay(d.date) ? d.date : todayStr()
      });
    }
  }
  return out;
}
function scratchLoad(){
  var r = v3ReadJSON(V3_SCRATCH_KEY);
  var clean = null;
  if(r.exists && !r.corrupt) clean = scratchClean(r.val);
  if(!clean || (!clean.current && !clean.deck.length && !clean.drawn.length)){
    scratch = scratchSeed();
    v3Save(V3_SCRATCH_KEY, scratch);
    return;
  }
  scratch = clean;
  try { if(JSON.stringify(r.val) !== JSON.stringify(clean)) v3Save(V3_SCRATCH_KEY, clean); } catch(e){}
}
function scratchPaintFoil(cv, W, H, dpr, w, h){
  cv.width = W; cv.height = H;
  var ctx = cv.getContext('2d'); if(!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, w, h);
  var g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#F8DEC4'); g.addColorStop(.2, '#EFC29E'); g.addColorStop(.4, '#F9E4CC'); g.addColorStop(.58, '#E0A888'); g.addColorStop(.78, '#F4CDAB'); g.addColorStop(1, '#D79B7F');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // brushed metallic streaks
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-0.42);
  var span = Math.sqrt(w * w + h * h);
  for(var i = 0; i < 90; i++){
    var y = (Math.random() * 2 - 1) * span * .55;
    var x0 = (Math.random() * 2 - 1) * span * .5;
    var len = 30 + Math.random() * span * .8;
    ctx.strokeStyle = Math.random() < .55
      ? 'rgba(255,248,238,' + (0.07 + Math.random() * .2).toFixed(3) + ')'
      : 'rgba(148,84,64,' + (0.04 + Math.random() * .1).toFixed(3) + ')';
    ctx.lineWidth = 0.6 + Math.random() * 2.4;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + len, y); ctx.stroke();
  }
  ctx.restore();
  // soft diagonal sheen band
  var sh = ctx.createLinearGradient(0, 0, w, h * .7);
  sh.addColorStop(0, 'rgba(255,255,255,0)');
  sh.addColorStop(.36, 'rgba(255,251,243,0)');
  sh.addColorStop(.47, 'rgba(255,252,246,.34)');
  sh.addColorStop(.52, 'rgba(255,254,250,.5)');
  sh.addColorStop(.58, 'rgba(255,251,243,.28)');
  sh.addColorStop(.7, 'rgba(255,255,255,0)');
  ctx.fillStyle = sh; ctx.fillRect(0, 0, w, h);
  // fine sparkle dust
  for(var k = 0; k < 60; k++){
    var px = Math.random() * w, py = Math.random() * h, r = .6 + Math.random() * 1.4;
    ctx.fillStyle = Math.random() < .5 ? 'rgba(255,250,240,.65)' : 'rgba(170,100,76,.28)';
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
  }
  // embossed frame
  ctx.strokeStyle = 'rgba(255,246,232,.72)'; ctx.lineWidth = 1.4;
  ctx.strokeRect(9, 9, w - 18, h - 18);
  ctx.strokeStyle = 'rgba(170,104,80,.28)'; ctx.lineWidth = 1;
  ctx.strokeRect(12, 12, w - 24, h - 24);
  // embossed heart watermark
  ctx.save();
  ctx.translate(w / 2, h / 2 - 2);
  ctx.globalAlpha = .15;
  ctx.strokeStyle = '#8A4A3C'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 10);
  ctx.bezierCurveTo(-26, -8, -14, -30, 0, -14);
  ctx.bezierCurveTo(14, -30, 26, -8, 0, 10);
  ctx.stroke();
  ctx.restore();
  // reset stroke state for scratch erasing
  ctx.globalAlpha = 1;
  scratchState.lastMeasure = 0;
  scratchState.ratio = 0;
  scratchPaintedId = (scratch && scratch.current) ? scratch.current.id : '';
  scratchStarted = false;
  var hint = $('#scratchHint'); if(hint) hint.classList.remove('hide');
  cv.classList.remove('fade-out');
  cv.style.pointerEvents = '';
}
function scratchEnsureCanvas(force){
  if(!scratch || !scratch.current || scratch.current.revealed) return;
  var cv = $('#scratchCanvas'), stage = $('#scratchStage');
  if(!cv || !stage) return;
  var rect = stage.getBoundingClientRect();
  if(rect.width < 4 || rect.height < 4) return;
  var dpr = Math.min(1.5, window.devicePixelRatio || 1);
  var W = Math.round(rect.width * dpr), H = Math.round(rect.height * dpr);
  if(W < 8 || H < 8) return;
  var need = force || scratchPaintedId !== scratch.current.id || cv.width !== W || cv.height !== H;
  if(!need) return;
  scratchPaintFoil(cv, W, H, dpr, rect.width, rect.height);
  scratchPaintedId = scratch.current.id;
}
function scratchOnShow(){
  if(!journalReady || !scratch) return;
  renderScratch();
  requestAnimationFrame(function(){ try { scratchEnsureCanvas(false); } catch(e){} });
}
function scratchEraseAt(x, y){
  var cv = $('#scratchCanvas'); if(!cv) return;
  var ctx = cv.getContext('2d'); if(!ctx) return;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = 'rgba(0,0,0,1)';
  ctx.beginPath(); ctx.arc(x, y, 17, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function scratchEraseLine(x0, y0, x1, y1){
  var cv = $('#scratchCanvas'); if(!cv) return;
  var ctx = cv.getContext('2d'); if(!ctx) return;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.strokeStyle = 'rgba(0,0,0,1)'; ctx.fillStyle = 'rgba(0,0,0,1)';
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = 34;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  var dx = x1 - x0, dy = y1 - y0, len = Math.sqrt(dx * dx + dy * dy) || 1;
  var nx = -dy / len, ny = dx / len;
  ctx.lineWidth = 20;
  ctx.beginPath(); ctx.moveTo(x0 + nx * 9, y0 + ny * 9); ctx.lineTo(x1 + nx * 9, y1 + ny * 9); ctx.stroke();
  ctx.beginPath(); ctx.arc(x1, y1, 17, 0, Math.PI * 2); ctx.fill();
  // organic rough foil edges: a few jittered dabs along the stroke
  for(var k = 0; k < 4; k++){
    var tt = Math.random();
    var jx = x0 + dx * tt + nx * (Math.random() * 36 - 18);
    var jy = y0 + dy * tt + ny * (Math.random() * 36 - 18);
    ctx.beginPath(); ctx.arc(jx, jy, 7 + Math.random() * 9, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
function scratchMeasure(){
  var cv = $('#scratchCanvas'); if(!cv) return 0;
  var W = cv.width, H = cv.height;
  if(W < 2 || H < 2) return 0;
  var ctx = cv.getContext('2d'); if(!ctx) return 0;
  var data;
  try { data = ctx.getImageData(0, 0, W, H).data; } catch(e){ return 0; }
  var dpr = Math.min(1.5, window.devicePixelRatio || 1);
  var step = Math.max(3, Math.round(6 * dpr));
  var total = 0, clearN = 0;
  for(var y = 1; y < H; y += step){
    for(var x = 1; x < W; x += step){
      total++;
      if(data[(y * W + x) * 4 + 3] < 40) clearN++;
    }
  }
  return total ? clearN / total : 0;
}
function scratchSpawnSparks(x, y, n){
  if(scratchState.revealed) return;
  var box = $('#scratchSparks'); if(!box) return;
  if(box.querySelectorAll('.scratch-spark').length > 34) return;
  n = n || 1;
  for(var i = 0; i < n; i++){
    var s = document.createElement('i');
    s.className = 'scratch-spark';
    var sz = 3 + Math.random() * 4;
    s.style.width = sz.toFixed(1) + 'px'; s.style.height = sz.toFixed(1) + 'px';
    s.style.left = (x - sz / 2 + (Math.random() * 22 - 11)).toFixed(1) + 'px';
    s.style.top = (y - sz / 2 + (Math.random() * 16 - 8)).toFixed(1) + 'px';
    s.style.setProperty('--dx', (Math.random() * 48 - 24).toFixed(0) + 'px');
    s.style.setProperty('--dy', (-10 - Math.random() * 30).toFixed(0) + 'px');
    s.style.setProperty('--rot', (Math.random() * 200 - 100).toFixed(0) + 'deg');
    box.appendChild(s);
    (function(nd){ setTimeout(function(){ if(nd.parentNode) nd.parentNode.removeChild(nd); }, 800); })(s);
  }
}
function scratchConfettiFx(){
  var box = $('#scratchSparks'); if(!box) return;
  var cols = ['#E6808F', '#F3C777', '#C98B62', '#F5A98F', '#E9B85F', '#D98DA4'];
  for(var i = 0; i < 20; i++){
    var s = document.createElement('i');
    s.className = 'scratch-confetti';
    s.style.left = (6 + Math.random() * 88).toFixed(1) + '%';
    s.style.background = cols[i % cols.length];
    s.style.setProperty('--spin', (Math.random() * 640 - 320).toFixed(0) + 'deg');
    s.style.animationDelay = (Math.random() * 0.25).toFixed(2) + 's';
    s.style.animationDuration = (1.1 + Math.random() * 0.7).toFixed(2) + 's';
    box.appendChild(s);
    (function(nd){ setTimeout(function(){ if(nd.parentNode) nd.parentNode.removeChild(nd); }, 2200); })(s);
  }
}
function scratchCheckReveal(force){
  if(!scratch || !scratch.current || scratchState.revealed) return;
  if(scratch.current.revealed) return;
  var now = Date.now();
  if(!force && now - scratchState.lastMeasure < 120) return;
  scratchState.lastMeasure = now;
  var ratio = 0;
  try { ratio = scratchMeasure(); } catch(e){ ratio = 0; }
  scratchState.ratio = ratio;
  if(ratio >= 0.58) scratchReveal();
}
function scratchReveal(){
  if(!scratch || !scratch.current || scratchState.revealed || scratch.current.revealed) return;
  scratchState.revealed = true;
  scratchState.drawing = false;
  var cur = scratch.current;
  cur = { id: cur.id, text: cur.text, cat: cur.cat, sign: cur.sign || '', preset: !!cur.preset, by: cur.by || '', createdAt: cur.createdAt, revealed: true };
  scratch.current = cur;
  var exists = false;
  for(var i = 0; i < scratch.drawn.length; i++){ if(scratch.drawn[i].id === cur.id){ exists = true; break; } }
  if(!exists){
    scratch.drawn.push({ id: cur.id, text: cur.text, cat: cur.cat, sign: cur.sign || '', at: Date.now(), date: todayStr() });
    if(scratch.drawn.length > 80) scratch.drawn = scratch.drawn.slice(-80);
  }
  v3Save(V3_SCRATCH_KEY, scratch);
  try { cloudPush('scratch_cards', scratch); } catch(e){}
  var cv = $('#scratchCanvas'); if(cv){ cv.classList.add('fade-out'); cv.style.pointerEvents = 'none'; }
  var stage = $('#scratchStage'); if(stage) stage.classList.add('revealed');
  var hint = $('#scratchHint'); if(hint) hint.classList.add('hide');
  scratchConfettiFx();
  try { celebrate(); } catch(e){}
  try { dewReward('刮开了一张心愿卡'); } catch(e){}
  toast('心愿刮出来啦 · 已收进心愿册', 'good');
  renderScratch();
}
function renderScratchDrawn(){
  if(!journalSectionOn('scratch')) return; /* 隐藏分类不挂 DOM，切回来再渲染 */
  var box = $('#scratchDrawn'); if(!box) return;
  clear(box);
  var list = (scratch.drawn || []).slice().sort(function(a, b){ return (b.at || 0) - (a.at || 0); });
  var cnt = $('#scratchDrawnCount');
  if(cnt) cnt.textContent = list.length ? ('共 ' + list.length + ' 张 · 慢慢兑现') : '还没有刮开的心愿';
  if(!list.length){
    box.appendChild(el('div', { class: 'empty-note', text: '还没有刮开的心愿卡。挑一张金箔，慢慢刮开它吧。' }));
    return;
  }
  list.forEach(function(item){
    var top = el('div', { class: 'scratch-rec-top' });
    top.appendChild(el('span', { class: 'v3-tag', text: item.cat || '自定义惊喜' }));
    top.appendChild(el('span', { class: 'scratch-rec-date', text: v3FmtDate(item.at) }));
    var del = el('button', { type: 'button', class: 'scratch-rec-del', 'aria-label': '把这张心愿从心愿册取走', 'data-del': item.id });
    del.appendChild(icon('x'));
    top.appendChild(del);
    var kids = [top, el('p', { class: 'scratch-rec-text', text: item.text })];
    if(item.sign) kids.push(el('span', { class: 'scratch-rec-sign', text: '—— ' + item.sign }));
    box.appendChild(el('div', { class: 'scratch-rec' }, kids));
  });
}
function renderScratch(){
  if(!scratch) return;
  var stage = $('#scratchStage'); if(!stage) return;
  var cur = scratch.current;
  var cv = $('#scratchCanvas'), hint = $('#scratchHint');
  var wishEl = $('#scratchWish'), catEl = $('#scratchCat'), signEl = $('#scratchSign');
  var emptyEl = $('#scratchEmpty');
  if(cur){
    stage.classList.remove('is-empty');
    if(emptyEl) emptyEl.hidden = true;
    if(wishEl) wishEl.textContent = cur.text;
    if(catEl) catEl.textContent = cur.cat;
    if(signEl) signEl.textContent = cur.sign ? ('—— ' + cur.sign) : '';
    stage.classList.toggle('revealed', !!cur.revealed);
    if(cur.revealed){
      scratchState.revealed = true;
      scratchState.drawing = false;
      if(cv){ cv.classList.add('fade-out'); cv.style.pointerEvents = 'none'; }
      if(hint) hint.classList.add('hide');
    } else {
      scratchState.revealed = false;
      if(cv){ cv.classList.remove('fade-out'); cv.style.pointerEvents = ''; }
      requestAnimationFrame(function(){ try { scratchEnsureCanvas(false); } catch(e){} });
    }
  } else {
    stage.classList.add('is-empty');
    stage.classList.remove('revealed');
    scratchState.revealed = true;
    scratchState.drawing = false;
    if(emptyEl) emptyEl.hidden = false;
    if(cv){ cv.classList.add('fade-out'); cv.style.pointerEvents = 'none'; }
    if(hint) hint.classList.add('hide');
  }
  renderScratchDrawn();
}
/* 供盲选心动卡等模块安全重置刮刮乐画布状态（ES Module 导入绑定只读，不能直接赋值） */
function scratchResetPaint(){
  scratchPaintedId = '';
  scratchStarted = false;
}
function scratchDrawNext(){
  if(!scratch) return;
  if(!scratch.deck.length){
    toast('金箔卡都抽完啦，偷偷塞一张自己的心愿吧');
    return;
  }
  var cur = scratch.current;
  if(cur && !cur.revealed) scratch.deck.push(cur);
  var idx = Math.floor(Math.random() * scratch.deck.length);
  if(idx >= scratch.deck.length) idx = 0;
  scratch.current = scratch.deck.splice(idx, 1)[0];
  scratchPaintedId = '';
  scratchStarted = false;
  scratchState.revealed = false;
  scratchState.drawing = false;
  v3Save(V3_SCRATCH_KEY, scratch);
  try { cloudPush('scratch_cards', scratch); } catch(e){}
  renderScratch();
  toast('换了一张金箔卡，慢慢刮吧');
}
function scratchAddCustom(text, cat, sign){
  if(!scratch) return false;
  var clean = v3CleanMulti(text, 80);
  if(!clean) return false;
  var card = {
    id: v3Id('sc'), text: clean,
    cat: SCRATCH_CATS.indexOf(cat) >= 0 ? cat : '自定义惊喜',
    sign: v3Clean(sign, 12), preset: false,
    by: (S && (S.me === 'b' || S.me === 'a')) ? S.me : 'a',
    createdAt: Date.now()
  };
  var cur = scratch.current;
  if(cur && !cur.revealed) scratch.deck.push(cur);
  scratch.current = card;
  scratchPaintedId = '';
  scratchStarted = false;
  scratchState.revealed = false;
  scratchState.drawing = false;
  v3Save(V3_SCRATCH_KEY, scratch);
  try { cloudPush('scratch_cards', scratch); } catch(e){}
  renderScratch();
  return true;
}
function openScratchAddSheet(){
  if(!scratch) return;
  var pickedCat = SCRATCH_CATS[0];
  openSheet(function(root){
    root.appendChild(sheetHeader('偷偷塞一张心愿卡'));
    root.appendChild(el('p', { class: 'v3-note', style: 'margin-bottom:10px', text: '写下一个想一起做的小心愿，封进金箔里；它会置顶在刮刮乐最上面，等着被亲手刮开。' }));
    var chips = el('div', { class: 'v3-chip-row', role: 'group', 'aria-label': '心愿分类' });
    SCRATCH_CATS.forEach(function(c){
      var b = el('button', { type: 'button', class: 'v3-chip' + (c === pickedCat ? ' on' : ''), text: c });
      b.addEventListener('click', function(){
        pickedCat = c;
        $$('.v3-chip', chips).forEach(function(x){ x.classList.toggle('on', x.textContent === c); });
      });
      chips.appendChild(b);
    });
    root.appendChild(chips);
    var ta = el('textarea', { maxlength: '80', placeholder: '比如：下次见面，一起去吃街角那家糖水铺', 'aria-label': '心愿内容' });
    ta.style.marginTop = '8px';
    root.appendChild(ta);
    var signIn = el('input', { type: 'text', maxlength: '12', placeholder: '落款（可选，比如：偷偷塞给你的人）', 'aria-label': '落款' });
    signIn.style.marginTop = '8px';
    root.appendChild(signIn);
    var row = el('div', { class: 'row', style: 'justify-content:flex-end;margin-top:12px;gap:8px' });
    row.appendChild(el('button', { type: 'button', class: 'btn ghost', text: '再想想', onclick: closeSheet }));
    var ok = el('button', { type: 'button', class: 'btn', text: '封进金箔里' });
    ok.addEventListener('click', function(){
      var text = ta.value.trim();
      if(!text){ toast('先写下一句心愿再封进金箔吧'); try { ta.focus(); } catch(e){} return; }
      var done = scratchAddCustom(text, pickedCat, signIn.value);
      if(!done){ toast('这张心愿没封进去，再写一次试试', 'warn'); return; }
      closeSheet();
      toast('心愿已经封进金箔里啦，刮开看看吧', 'good');
      setTimeout(function(){ try { var sec = $('#scratchSection'); if(sec) sec.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch(e){} }, 120);
    });
    row.appendChild(ok);
    root.appendChild(row);
  }, { kind: 'scratch-add' });
}
function setupScratch(){
  var cv = $('#scratchCanvas'); if(!cv) return;
  var drawing = false;
  function evPoint(e){
    var r = cv.getBoundingClientRect();
    var cx = 0, cy = 0;
    if(e.touches && e.touches.length){ cx = e.touches[0].clientX; cy = e.touches[0].clientY; }
    else if(e.changedTouches && e.changedTouches.length){ cx = e.changedTouches[0].clientX; cy = e.changedTouches[0].clientY; }
    else { cx = e.clientX; cy = e.clientY; }
    return { x: cx - r.left, y: cy - r.top };
  }
  function down(e){
    if(!scratch || !scratch.current || scratch.current.revealed || scratchState.revealed) return;
    if(e.type === 'pointerdown' && e.pointerType === 'mouse' && e.button !== 0) return;
    if(e.type === 'mousedown' && e.button !== 0) return;
    if(e.preventDefault) e.preventDefault();
    try { scratchEnsureCanvas(false); } catch(err){}
    var p = evPoint(e);
    if(!isFinite(p.x) || !isFinite(p.y)) return;
    drawing = true; scratchState.drawing = true;
    scratchState.lastX = p.x; scratchState.lastY = p.y;
    scratchEraseAt(p.x, p.y);
    scratchStarted = true;
    var hint = $('#scratchHint'); if(hint) hint.classList.add('hide');
    try { if(cv.setPointerCapture && e.pointerId !== undefined) cv.setPointerCapture(e.pointerId); } catch(err){}
    scratchSpawnSparks(p.x, p.y, 4);
    scratchCheckReveal(true);
  }
  /* pointermove 合并到每帧一次：高频触摸不堵塞主线程 */
  var pendingMove = null, moveRaf = 0;
  function processMove(){
    moveRaf = 0;
    if(!pendingMove || !drawing){ pendingMove = null; return; }
    var p = pendingMove; pendingMove = null;
    scratchEraseLine(scratchState.lastX, scratchState.lastY, p.x, p.y);
    scratchState.lastX = p.x; scratchState.lastY = p.y;
    scratchSpawnSparks(p.x, p.y, 1);
    scratchCheckReveal(false);
  }
  function move(e){
    if(!drawing) return;
    if(e.cancelable) e.preventDefault();
    var p = evPoint(e);
    if(!isFinite(p.x) || !isFinite(p.y)) return;
    pendingMove = p;
    if(!moveRaf) moveRaf = requestAnimationFrame(processMove);
  }
  function up(e){
    if(!drawing) return;
    if(pendingMove) processMove();
    if(moveRaf){ cancelAnimationFrame(moveRaf); moveRaf = 0; }
    drawing = false; scratchState.drawing = false;
    scratchCheckReveal(true);
  }
  if(window.PointerEvent){
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', up);
  } else {
    cv.addEventListener('mousedown', down);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    cv.addEventListener('touchstart', down, { passive: false });
    cv.addEventListener('touchmove', move, { passive: false });
    cv.addEventListener('touchend', up);
    cv.addEventListener('touchcancel', up);
  }
  window.addEventListener('resize', function(){
    try { if(S && S.view === 'mailbox' && scratch && scratch.current && !scratch.current.revealed) scratchEnsureCanvas(false); } catch(e){}
  });
}
/* ============================================================================
   C) Polaroid memory wall  ·  yard.polaroids.v1
   ============================================================================ */
var POLA_MAX_BYTES = 120 * 1024;
var polaroids = null;
var polaSig = '';
var polaDemoCache = {};

function polaDemoSvg(tone){
  tone = Math.max(0, Math.min(2, tone | 0));
  if(polaDemoCache[tone]) return polaDemoCache[tone];
  var defs = '', body = '';
  if(tone === 0){
    defs =
      '<linearGradient id="pdbg0" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE6C4"/><stop offset=".55" stop-color="#FBC9A4"/><stop offset="1" stop-color="#E9A184"/></linearGradient>' +
      '<radialGradient id="pdsun0" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFF9E8" stop-opacity=".98"/><stop offset=".55" stop-color="#FFE2A8" stop-opacity=".6"/><stop offset="1" stop-color="#FFE2A8" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="pdsill0" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F7E3C8"/><stop offset="1" stop-color="#D9AE86"/></linearGradient>';
    body =
      '<rect width="400" height="400" fill="url(#pdbg0)"/>' +
      '<circle cx="292" cy="94" r="130" fill="url(#pdsun0)"/>' +
      '<g opacity=".5" fill="#FFF3DC"><ellipse cx="86" cy="82" rx="46" ry="14"/><ellipse cx="116" cy="70" rx="30" ry="11"/></g>' +
      '<rect x="0" y="286" width="400" height="114" fill="url(#pdsill0)"/>' +
      '<rect x="0" y="286" width="400" height="6" fill="rgba(255,248,236,.7)"/>' +
      '<polygon points="120,0 210,0 320,286 190,286" fill="rgba(255,244,214,.26)"/>' +
      '<polygon points="240,0 300,0 400,240 400,286 350,286" fill="rgba(255,244,214,.18)"/>' +
      '<g><ellipse cx="150" cy="300" rx="38" ry="8" fill="rgba(120,70,50,.18)"/>' +
      '<path d="M122 258 h56 v30 q0 12 -12 12 h-32 q-12 0 -12 -12z" fill="#FFF9F2" stroke="#D9B7A4" stroke-width="2"/>' +
      '<path d="M124 262 h52 v9 q-26 7 -52 0z" fill="#E9B98C" opacity=".8"/>' +
      '<path d="M178 266 q18 2 16 14 q-2 11 -18 10" fill="none" stroke="#D9B7A4" stroke-width="4"/>' +
      '<path d="M140 240 q6 -14 0 -26 M156 240 q-6 -14 0 -26" fill="none" stroke="rgba(255,250,240,.7)" stroke-width="3" stroke-linecap="round"/></g>' +
      '<g><ellipse cx="252" cy="304" rx="34" ry="7" fill="rgba(120,70,50,.18)"/>' +
      '<path d="M228 266 h48 v26 q0 11 -11 11 h-26 q-11 0 -11 -11z" fill="#F7D7C2" stroke="#C9977E" stroke-width="2"/>' +
      '<path d="M274 272 q15 2 13 12 q-2 9 -15 8" fill="none" stroke="#C9977E" stroke-width="3.6"/></g>' +
      '<g><path d="M318 286 q-4 -34 8 -52" fill="none" stroke="#8DAE7C" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M322 246 q14 -12 24 -4 q-10 12 -24 4z" fill="#A9C793"/>' +
      '<path d="M318 258 q-14 -10 -22 -2 q10 10 22 2z" fill="#BBD4A4"/>' +
      '<path d="M304 286 h30 l-4 26 q-1 6 -7 6 h-8 q-6 0 -7 -6z" fill="#E7C0A4" stroke="#C9977E" stroke-width="2"/></g>' +
      '<g fill="rgba(255,250,235,.75)"><circle cx="170" cy="150" r="2.4"/><circle cx="212" cy="196" r="1.8"/><circle cx="140" cy="204" r="1.4"/><circle cx="252" cy="130" r="2"/><circle cx="96" cy="168" r="1.6"/></g>';
  } else if(tone === 1){
    defs =
      '<linearGradient id="pdbg1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F9D9C4"/><stop offset=".42" stop-color="#F6B79E"/><stop offset=".72" stop-color="#EFA98E"/><stop offset="1" stop-color="#C98A76"/></linearGradient>' +
      '<radialGradient id="pdsun1" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFF5DC"/><stop offset=".5" stop-color="#FFD9A0" stop-opacity=".85"/><stop offset="1" stop-color="#FFD9A0" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="pdc1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF4E6"/><stop offset="1" stop-color="#F3C4AC"/></linearGradient>' +
      '<linearGradient id="pdc2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FBD9C2"/><stop offset="1" stop-color="#E7A68E"/></linearGradient>';
    body =
      '<rect width="400" height="400" fill="url(#pdbg1)"/>' +
      '<circle cx="150" cy="212" r="128" fill="url(#pdsun1)"/>' +
      '<circle cx="150" cy="214" r="36" fill="#FFE9BE" opacity=".95"/>' +
      '<g opacity=".85"><path d="M20 150 q26 -46 82 -30 q22 -44 78 -22 q44 -22 70 16 q46 -4 62 34 q22 22 -4 40 H36 q-32 -12 -16 -38z" fill="url(#pdc1)"/></g>' +
      '<g opacity=".8"><path d="M-14 214 q34 -44 96 -26 q30 -30 76 -8 q40 -14 66 14 q44 0 70 34 H-14z" fill="url(#pdc2)"/></g>' +
      '<path d="M0 302 q70 -34 150 -10 q70 -16 130 6 q60 -8 120 14 V400 H0z" fill="#8E6E78" opacity=".72"/>' +
      '<path d="M0 330 q90 -24 170 -4 q70 -10 130 6 q60 -4 100 10 V400 H0z" fill="#6E5566" opacity=".8"/>' +
      '<g fill="none" stroke="#5D4658" stroke-width="2.4" stroke-linecap="round" opacity=".8"><path d="M236 118 q10 -10 20 0 q10 -10 20 0"/><path d="M290 144 q7 -7 14 0 q7 -7 14 0"/><path d="M198 146 q6 -6 12 0 q6 -6 12 0"/></g>' +
      '<g fill="rgba(255,246,226,.75)"><circle cx="72" cy="250" r="2.2"/><circle cx="118" cy="268" r="1.5"/><circle cx="318" cy="252" r="1.8"/><circle cx="356" cy="222" r="1.4"/></g>';
  } else {
    defs =
      '<linearGradient id="pdbg2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4A3F6B"/><stop offset=".48" stop-color="#7A5A7C"/><stop offset=".78" stop-color="#C98683"/><stop offset="1" stop-color="#E7AE8E"/></linearGradient>' +
      '<radialGradient id="pdlamp2" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFF3CC" stop-opacity=".98"/><stop offset=".34" stop-color="#FFD68E" stop-opacity=".62"/><stop offset="1" stop-color="#FFD68E" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="pdlampCore2" cx="50%" cy="45%" r="50%"><stop offset="0" stop-color="#FFFBEA"/><stop offset="1" stop-color="#FFD98F"/></radialGradient>';
    body =
      '<rect width="400" height="400" fill="url(#pdbg2)"/>' +
      '<g fill="rgba(255,246,224,.85)"><circle cx="52" cy="48" r="1.6"/><circle cx="126" cy="30" r="1.2"/><circle cx="214" cy="58" r="1.5"/><circle cx="312" cy="36" r="1.3"/><circle cx="362" cy="86" r="1.6"/><circle cx="88" cy="96" r="1.1"/></g>' +
      '<g fill="#33294A" opacity=".85"><path d="M0 300 q60 -44 130 -28 q20 -34 46 -6 q8 28 4 34z"/><path d="M238 300 q26 -52 78 -44 q44 -18 84 8 V300z"/></g>' +
      '<path d="M0 306 q100 -24 200 -6 q100 -20 200 6 V400 H0z" fill="#2E2742"/>' +
      '<path d="M120 400 L178 306 H236 L300 400 Z" fill="#5A4A63" opacity=".8"/>' +
      '<circle cx="258" cy="196" r="120" fill="url(#pdlamp2)"/>' +
      '<rect x="254" y="196" width="7" height="116" rx="3.5" fill="#2B2540"/>' +
      '<path d="M243 196 h30 l-7 -18 h-16z" fill="#2B2540"/>' +
      '<circle cx="258" cy="200" r="15" fill="url(#pdlampCore2)"/>' +
      '<ellipse cx="258" cy="312" rx="58" ry="12" fill="#F3C98F" opacity=".3"/>' +
      '<g fill="#FFE6A8"><circle cx="196" cy="284" r="2"/><circle cx="212" cy="250" r="1.4"/><circle cx="322" cy="272" r="1.8"/><circle cx="160" cy="322" r="1.6"/><circle cx="300" cy="330" r="1.4"/></g>';
  }
  var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><defs>' + defs + '</defs>' + body + '</svg>';
  var url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  polaDemoCache[tone] = url;
  return url;
}
function polaSanitizeItem(o){
  if(!o || typeof o !== 'object' || Array.isArray(o)) return null;
  var id = v3Clean(o.id, 40) || v3Id('po');
  var title = v3Clean(o.title, 30) || '我们的今天';
  var date = v3ValidDay(o.date) ? o.date : todayStr();
  var at = Number(o.at); if(!isFinite(at) || at < 0) at = Date.now();
  var demo = !!o.demo;
  var tone = parseInt(o.tone, 10); if(!isFinite(tone) || tone < 0 || tone > 2) tone = 0;
  var src = '';
  if(typeof o.src === 'string' && /^data:image\/(jpeg|jpg|png|webp);base64,/.test(o.src) && o.src.length <= 200000) src = o.src;
  if(!demo && !src) return null;
  return { id: id, title: title, date: date, at: Math.floor(at), demo: demo, tone: tone, src: src };
}
function polaSeed(){
  return { v: 1, list: [{ id: 'pola-demo-0', title: '窗台上的暖光', date: todayStr(), at: Date.now(), demo: true, tone: 0, src: '' }] };
}
function polaLoad(){
  var r = v3ReadJSON(V3_POLA_KEY);
  if(!r.exists || r.corrupt || !r.val || typeof r.val !== 'object' || Array.isArray(r.val) || !Array.isArray(r.val.list)){
    polaroids = polaSeed();
    v3Save(V3_POLA_KEY, polaroids);
    return;
  }
  var list = [], seen = {};
  for(var i = 0; i < r.val.list.length && list.length < 24; i++){
    var it = polaSanitizeItem(r.val.list[i]);
    if(it && !seen[it.id]){ seen[it.id] = 1; list.push(it); }
  }
  var clean = { v: 1, list: list };
  polaroids = clean;
  try { if(JSON.stringify(r.val) !== JSON.stringify(clean)) v3Save(V3_POLA_KEY, clean); } catch(e){}
}
function polaFind(id){
  if(!polaroids) return null;
  for(var i = 0; i < polaroids.list.length; i++){ if(polaroids.list[i].id === id) return polaroids.list[i]; }
  return null;
}
function renderPolaroids(){
  if(!polaroids) return;
  if(!journalSectionOn('polaroid')) return; /* 隐藏分类不挂 DOM，切回来再渲染 */
  var wall = $('#polaWall'); if(!wall) return;
  var sig = JSON.stringify(polaroids.list.map(function(p){ return [p.id, p.title, p.date, p.demo, p.tone, (p.src || '').length]; }));
  if(sig === polaSig) return;
  polaSig = sig;
  clear(wall);
  if(!polaroids.list.length){
    wall.appendChild(el('div', { class: 'empty-note', style: 'grid-column:1/-1', text: '回忆墙还空着。上传一张照片，或者先加一张暖光示例试试手感。' }));
    return;
  }
  polaroids.list.forEach(function(p, i){
    var imgSrc = p.demo ? polaDemoSvg(p.tone) : p.src;
    var fig = el('figure', { class: 'polaroid t' + (i % 4), 'data-id': p.id });
    fig.appendChild(el('span', { class: 'pola-tape', 'aria-hidden': 'true' }));
    if(p.demo) fig.appendChild(el('span', { class: 'pola-demo', text: '示例' }));
    var shot = el('button', { type: 'button', class: 'pola-shot', 'aria-label': '放大查看拍立得：' + p.title });
    var img = document.createElement('img');
    img.src = imgSrc; img.alt = p.title; img.draggable = false;
    shot.appendChild(img);
    shot.addEventListener('click', function(){ openPolaroidSheet(p.id); });
    fig.appendChild(shot);
    fig.appendChild(el('figcaption', null, [
      el('span', { class: 'pola-title', text: p.title }),
      el('span', { class: 'pola-date', text: v3FmtDay(p.date) })
    ]));
    wall.appendChild(fig);
  });
}
function roundedRectPath(ctx, x, y, w, h, r){
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function drawCoverSquare(ctx, img, x, y, size){
  var iw = img.naturalWidth || img.width || 400, ih = img.naturalHeight || img.height || 400;
  var s = Math.min(iw, ih);
  var sx = (iw - s) / 2, sy = (ih - s) / 2;
  try { ctx.drawImage(img, sx, sy, s, s, x, y, size, size); }
  catch(e){ ctx.fillStyle = '#EFE0D6'; ctx.fillRect(x, y, size, size); }
}
function polaroidDrawPNG(img, p){
  var W = 1080, H = 1350;
  var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  var ctx = cv.getContext('2d');
  // cream backdrop
  var bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#FBF3EC'); bg.addColorStop(.5, '#F8E9E2'); bg.addColorStop(1, '#F3DDD6');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  var glow = ctx.createRadialGradient(W * .84, H * .1, 10, W * .84, H * .1, W * .7);
  glow.addColorStop(0, 'rgba(255,214,170,.5)'); glow.addColorStop(1, 'rgba(255,214,170,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  // faint dots
  ctx.fillStyle = 'rgba(170,118,110,.08)';
  for(var gy = 12; gy < H; gy += 26){ for(var gx = 12; gx < W; gx += 26){ ctx.beginPath(); ctx.arc(gx, gy, 1.4, 0, Math.PI * 2); ctx.fill(); } }
  ctx.save();
  ctx.translate(W / 2, H / 2 + 10);
  ctx.rotate(-0.032);
  var cw = 820, ch = 1010;
  // card shadow
  ctx.shadowColor = 'rgba(110,60,74,.32)'; ctx.shadowBlur = 56; ctx.shadowOffsetY = 28;
  roundedRectPath(ctx, -cw / 2, -ch / 2, cw, ch, 10);
  ctx.fillStyle = '#FFFDFB'; ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  // photo
  var pad = 58, psize = cw - pad * 2, px = -cw / 2 + pad, py = -ch / 2 + pad;
  ctx.save();
  ctx.beginPath(); ctx.rect(px, py, psize, psize); ctx.clip();
  ctx.fillStyle = '#EFE0D6'; ctx.fillRect(px, py, psize, psize);
  drawCoverSquare(ctx, img, px, py, psize);
  // soft inner vignette on photo
  var vg = ctx.createRadialGradient(px + psize / 2, py + psize / 2, psize * .3, px + psize / 2, py + psize / 2, psize * .72);
  vg.addColorStop(0, 'rgba(60,30,30,0)'); vg.addColorStop(1, 'rgba(60,30,30,.16)');
  ctx.fillStyle = vg; ctx.fillRect(px, py, psize, psize);
  ctx.restore();
  // washi tape
  ctx.save();
  ctx.translate(0, -ch / 2 + 6);
  ctx.rotate(-0.05);
  var tw = 250, th = 62;
  roundedRectPath(ctx, -tw / 2, -th / 2, tw, th, 4);
  ctx.fillStyle = 'rgba(233,196,140,.86)'; ctx.fill();
  ctx.save();
  roundedRectPath(ctx, -tw / 2, -th / 2, tw, th, 4); ctx.clip();
  ctx.fillStyle = 'rgba(247,219,174,.75)';
  for(var s = -tw / 2; s < tw / 2; s += 44){ ctx.fillRect(s, -th / 2, 22, th); }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 2; ctx.setLineDash([8, 8]);
  ctx.beginPath(); ctx.moveTo(-tw / 2 + 4, -th / 2 + 3); ctx.lineTo(-tw / 2 + 4, th / 2 - 3); ctx.moveTo(tw / 2 - 4, -th / 2 + 3); ctx.lineTo(tw / 2 - 4, th / 2 - 3); ctx.stroke();
  ctx.restore();
  // caption
  var titleFont = 54;
  ctx.fillStyle = '#3A1E2B';
  ctx.font = '600 ' + titleFont + 'px "Noto Serif SC", "Songti SC", "PingFang SC", serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  var chars = Array.from(String(p.title || '我们的今天'));
  var maxW = cw - 150, lines = [], cur = '';
  for(var i = 0; i < chars.length; i++){
    var test = cur + chars[i];
    if(ctx.measureText(test).width > maxW && cur && lines.length < 1){ lines.push(cur); cur = chars[i]; }
    else cur = test;
  }
  if(cur) lines.push(cur);
  if(lines.length > 2){ lines = lines.slice(0, 2); }
  var ty = ch / 2 - 156;
  lines.forEach(function(ln, idx){ ctx.fillText(ln, 0, ty + idx * (titleFont + 14)); });
  // tiny heart sits between the title and the date, clear of glyphs
  var hx = 0;
  var hy = ty + (lines.length - 1) * (titleFont + 14) + titleFont / 2 + 30;
  var dateY = Math.min(ch / 2 - 36, hy + 50);
  ctx.fillStyle = 'rgba(201,63,89,.85)';
  ctx.beginPath();
  ctx.moveTo(hx, hy + 8);
  ctx.bezierCurveTo(hx - 14, hy - 4, hx - 8, hy - 16, hx, hy - 8);
  ctx.bezierCurveTo(hx + 8, hy - 16, hx + 14, hy - 4, hx, hy + 8);
  ctx.fill();
  ctx.fillStyle = '#8A6C66';
  ctx.font = '500 34px "Noto Serif SC", "Songti SC", "PingFang SC", serif';
  var dt = v3FmtDay(p.date) + ' · 小院手账';
  ctx.fillText(dt, 0, dateY);
  ctx.restore();
  return cv.toDataURL('image/png');
}
function polaroidExport(p, cb){
  var src = p.demo ? polaDemoSvg(p.tone) : p.src;
  var img = new Image();
  img.onload = function(){
    try { cb(polaroidDrawPNG(img, p)); } catch(e){ cb(null, e); }
  };
  img.onerror = function(){ cb(null, new Error('img load failed')); };
  img.src = src;
}
function openPolaroidSheet(id){
  var p = polaFind(id); if(!p) return;
  openSheet(function(root){
    root.appendChild(sheetHeader('拍立得 · ' + p.title));
    var box = el('div', { class: 'pola-lightbox' });
    var fig = el('figure', { class: 'polaroid' });
    fig.appendChild(el('span', { class: 'pola-tape', 'aria-hidden': 'true' }));
    var shot = el('div', { class: 'pola-shot' });
    var img = document.createElement('img'); img.src = p.demo ? polaDemoSvg(p.tone) : p.src; img.alt = p.title;
    shot.appendChild(img); fig.appendChild(shot);
    fig.appendChild(el('figcaption', null, [
      el('span', { class: 'pola-title', text: p.title }),
      el('span', { class: 'pola-date', text: v3FmtDay(p.date) })
    ]));
    box.appendChild(fig);
    var acts = el('div', { class: 'pola-acts' });
    var save = el('button', { type: 'button', class: 'btn', text: '保存拍立得 PNG' });
    save.addEventListener('click', function(){
      save.disabled = true;
      polaroidExport(p, function(url){
        save.disabled = false;
        if(!url){ toast('拍立得没导出成功，再试一次看看', 'warn'); return; }
        v3Download(url, '拍立得-' + (v3Clean(p.title, 12) || '小院') + '.png');
        toast('拍立得 PNG 已经存进相册啦', 'good');
      });
    });
    var del = el('button', { type: 'button', class: 'btn ghost', text: '撕掉这张' });
    del.addEventListener('click', function(){
      openConfirm('把这张拍立得撕下来？', '「' + v3Clean(p.title, 16) + '」会从回忆墙上消失。', '撕掉', function(){
        polaroids.list = polaroids.list.filter(function(x){ return x.id !== p.id; });
        v3Save(V3_POLA_KEY, polaroids);
        try { cloudPush('polaroids', polaroids); } catch(e){}
        polaSig = '';
        renderPolaroids();
        toast('拍立得取下来啦');
      });
    });
    acts.appendChild(save); acts.appendChild(del);
    box.appendChild(acts);
    root.appendChild(box);
  }, { kind: 'polaroid' });
}
function v3DataBytes(url){
  var i = url.indexOf(',');
  var b64 = i >= 0 ? url.slice(i + 1) : url;
  return Math.floor(b64.length * 3 / 4);
}
function polaCompress(img){
  var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  if(!w || !h) return null;
  var maxSide = 960;
  var scale = Math.min(1, maxSide / Math.max(w, h));
  var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
  var cv = document.createElement('canvas');
  var ctx = cv.getContext('2d');
  if(!ctx) return null;
  var qualities = [0.84, 0.74, 0.64, 0.55, 0.46, 0.38];
  var lastUrl = '', lastBytes = 0;
  for(var attempt = 0; attempt < 9; attempt++){
    cv.width = cw; cv.height = ch;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#FFFDFB'; ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, 0, 0, cw, ch);
    var q = qualities[Math.min(attempt, qualities.length - 1)];
    lastUrl = cv.toDataURL('image/jpeg', q);
    lastBytes = v3DataBytes(lastUrl);
    if(lastBytes <= POLA_MAX_BYTES) return { url: lastUrl, bytes: lastBytes };
    if(attempt >= 3){ cw = Math.max(140, Math.round(cw * 0.82)); ch = Math.max(140, Math.round(ch * 0.82)); }
  }
  return { url: lastUrl, bytes: lastBytes, over: true };
}
function openPolaroidCompose(dataUrl){
  openSheet(function(root){
    root.appendChild(sheetHeader('写一句这天的小标题'));
    var preview = el('div', { class: 'pola-compose-preview' });
    var fig = el('figure', { class: 'polaroid t0' });
    fig.appendChild(el('span', { class: 'pola-tape', 'aria-hidden': 'true' }));
    var shot = el('div', { class: 'pola-shot' });
    var im = document.createElement('img'); im.src = dataUrl; im.alt = '刚选好的照片';
    shot.appendChild(im); fig.appendChild(shot);
    fig.appendChild(el('figcaption', null, [
      el('span', { class: 'pola-title', text: '你们的拍立得' }),
      el('span', { class: 'pola-date', text: v3FmtDate(Date.now()) })
    ]));
    preview.appendChild(fig);
    root.appendChild(preview);
    var form = el('div', { class: 'v3-form' });
    var titleIn = el('input', { type: 'text', maxlength: '30', placeholder: '比如：第一次一起看海的那天' });
    var dateIn = el('input', { type: 'date' }); dateIn.value = todayStr();
    var lb1 = el('label', { class: 'v3-field' }, [el('span', { text: '一句标题' }), titleIn]);
    var lb2 = el('label', { class: 'v3-field' }, [el('span', { text: '日期' }), dateIn]);
    form.appendChild(lb1); form.appendChild(lb2);
    root.appendChild(form);
    var row = el('div', { class: 'row', style: 'justify-content:flex-end;gap:8px;margin-top:12px' });
    row.appendChild(el('button', { type: 'button', class: 'btn ghost', text: '不要了', onclick: closeSheet }));
    var ok = el('button', { type: 'button', class: 'btn', text: '贴上手账墙' });
    ok.addEventListener('click', function(){
      if(polaroids.list.length >= 24){ toast('回忆墙已经贴满 24 张啦，先撕掉几张再贴吧', 'warn'); return; }
      var item = {
        id: v3Id('po'), title: v3Clean(titleIn.value, 30) || '我们的今天',
        date: v3ValidDay(dateIn.value) ? dateIn.value : todayStr(),
        at: Date.now(), demo: false, tone: 0, src: dataUrl
      };
      polaroids.list.unshift(item);
      if(!v3Save(V3_POLA_KEY, polaroids)){ polaroids.list.shift(); polaSig = ''; renderPolaroids(); return; }
      try { cloudPush('polaroids', polaroids); } catch(e){}
      polaSig = '';
      closeSheet();
      renderPolaroids();
      toast('拍立得贴上手账墙啦', 'good');
      setTimeout(function(){ try { var sec = $('#polaroidSection'); if(sec) sec.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch(e){} }, 150);
    });
    row.appendChild(ok);
    root.appendChild(row);
  }, { kind: 'polaroid-compose' });
}
function polaHandleFile(f){
  if(!f) return;
  if(!f.size){ toast('这个文件是空的，换一张图片试试', 'warn'); return; }
  if(f.type && !/^image\//i.test(f.type)){ toast('这好像不是图片文件，换一张图片试试', 'warn'); return; }
  var reader = new FileReader();
  reader.onerror = function(){ toast('这张图片没读出来，再试一次看看', 'warn'); };
  reader.onload = function(){
    var img = new Image();
    img.onload = function(){
      try {
        var res = polaCompress(img);
        if(!res || !res.url){ toast('这张图片打不开，换一张试试', 'warn'); return; }
        if(res.over){ toast('这张图压到最小还是超过 120KB，换一张小一点的吧', 'warn'); return; }
        openPolaroidCompose(res.url);
      } catch(e){ toast('这张图片没处理成功，换一张试试', 'warn'); }
    };
    img.onerror = function(){ toast('这张图片打不开，可能不是真的图片哦', 'warn'); };
    img.src = String(reader.result || '');
  };
  try { reader.readAsDataURL(f); } catch(e){ toast('这张图片没读出来，再试一次看看', 'warn'); }
}
function setupPolaroids(){
  var file = $('#polaFile');
  var addBtn = $('#polaAddBtn');
  if(addBtn && file) addBtn.addEventListener('click', function(){ try { file.click(); } catch(e){} });
  if(file) file.addEventListener('change', function(){
    var f = file.files && file.files[0];
    file.value = '';
    if(!f) return;
    polaHandleFile(f);
  });
  var db = $('#polaDemoBtn');
  if(db) db.addEventListener('click', function(){
    if(!polaroids) return;
    if(polaroids.list.length >= 24){ toast('回忆墙贴满啦，先撕掉几张再贴新的吧', 'warn'); return; }
    var demoTitles = ['窗台上的暖光', '傍晚的橘子云', '路灯下的小路'];
    var used = polaroids.list.filter(function(p){ return p.demo; }).length;
    var tone = used % 3;
    var item = { id: v3Id('demo'), title: demoTitles[tone], date: todayStr(), at: Date.now(), demo: true, tone: tone, src: '' };
    polaroids.list.unshift(item);
    if(!v3Save(V3_POLA_KEY, polaroids)){ polaroids.list.shift(); polaSig = ''; renderPolaroids(); return; }
    try { cloudPush('polaroids', polaroids); } catch(e){}
    polaSig = '';
    renderPolaroids();
    toast('贴了一张暖光示例拍立得', 'good');
  });
}
/* ============================================================================
   E) 手账分类胶囊（减负）：全部概览 / 慢信 / 刮刮乐 / 拍立得 / 默契
   默认只渲染当前激活分类，隐藏分类不挂 DOM / Canvas，手账页不再一滑到底。
   ============================================================================ */
var journalReady = false;
var JOURNAL_TAB_KEY = 'yard.journal.tab';
var JOURNAL_TABS = ['all', 'letters', 'scratch', 'polaroid', 'qa'];
var journalTab = 'letters';

function journalSectionOn(name){
  return journalTab === 'all' || journalTab === name;
}
function applyJournalTab(name, opts){
  if(JOURNAL_TABS.indexOf(name) < 0) name = 'letters';
  journalTab = name;
  try { sessionStorage.setItem(JOURNAL_TAB_KEY, name); } catch(e){}
  var view = $('#view-mailbox');
  if(view){
    $$('#view-mailbox [data-jtab]', view).forEach(function(sec){
      var on = (name === 'all') || (sec.getAttribute('data-jtab') === name);
      if(sec.hidden === on) sec.hidden = !on; /* on=true → hidden=false */
    });
  }
  $$('#journalTabs .j-tab').forEach(function(b){
    var on = b.getAttribute('data-jtab-go') === name;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
    b.setAttribute('tabindex', on ? '0' : '-1');
  });
  if(!opts || !opts.silent){ renderJournal(); }
  if(name === 'scratch' || name === 'all'){
    requestAnimationFrame(function(){
      try { if(S.view === 'mailbox'){ scratchOnShow(); scratchEnsureCanvas(true); } } catch(e){}
    });
  }
}
function updateJournalBadges(){
  var sealedN = loadSealed().length;
  var drawnN = (scratch && scratch.drawn) ? scratch.drawn.length : 0;
  if(!polaroids) polaLoad();
  var polaN = (polaroids && polaroids.list) ? polaroids.list.length : 0;
  function badge(tab, txt){
    var b = document.querySelector('#journalTabs [data-jtab-badge="' + tab + '"]');
    if(!b) return;
    if(txt === '' || txt === 0 || txt === '0'){ b.textContent = ''; b.classList.remove('show'); }
    else { b.textContent = String(txt); b.classList.add('show'); }
  }
  badge('letters', sealedN);
  badge('scratch', drawnN);
  badge('polaroid', polaN);
  var q = S.data && S.data.question;
  var me = S.me || 'a';
  var answered = !!(q && (q.revealed || (q.has && q.has[me])));
  var dot = document.querySelector('#journalTabs .j-dot');
  if(dot) dot.classList.toggle('show', !answered);
  var bq = document.querySelector('#journalTabs [data-jtab-go="qa"]');
  if(bq) bq.setAttribute('aria-label', answered ? '默契' : '默契，今天的问题还没写');
}
function renderJournal(){
  if(!S.data) return;
  updateJournalBadges();
  if(journalSectionOn('qa')) renderMailbox();
  if(journalSectionOn('letters')) renderSealed();
  if(journalSectionOn('scratch')) renderScratch();
  if(journalSectionOn('polaroid')) renderPolaroids();
}
function setupJournalTabs(){
  try { var saved = sessionStorage.getItem(JOURNAL_TAB_KEY); if(saved && JOURNAL_TABS.indexOf(saved) >= 0) journalTab = saved; } catch(e){}
  var bar = $('#journalTabs');
  if(bar){
    bar.addEventListener('click', function(e){
      var b = e.target.closest ? e.target.closest('.j-tab') : null;
      if(!b) return;
      applyJournalTab(b.getAttribute('data-jtab-go'));
    });
    bar.addEventListener('keydown', function(e){
      if(e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      var cur = JOURNAL_TABS.indexOf(journalTab);
      var next = (cur + (e.key === 'ArrowRight' ? 1 : JOURNAL_TABS.length - 1)) % JOURNAL_TABS.length;
      applyJournalTab(JOURNAL_TABS[next]);
      var nb = bar.querySelector('[data-jtab-go="' + JOURNAL_TABS[next] + '"]');
      if(nb) try { nb.focus(); } catch(e2){}
    });
  }
  $$('#view-mailbox [data-jtab]').forEach(function(sec){
    var on = (journalTab === 'all') || (sec.getAttribute('data-jtab') === journalTab);
    sec.hidden = !on;
  });
  $$('#journalTabs .j-tab').forEach(function(b){
    var on = b.getAttribute('data-jtab-go') === journalTab;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
    b.setAttribute('tabindex', on ? '0' : '-1');
  });
}
function setupJournal(){
  setupMailbox();
  setupJournalTabs();
  var bnl = $('#btnNewLetter'); if(bnl) bnl.addEventListener('click', openLetterComposer);
  var sd = $('#scratchDrawBtn'); if(sd) sd.addEventListener('click', function(){ try { scratchDrawNext(); } catch(e){} });
  var sa = $('#scratchAddBtn'); if(sa) sa.addEventListener('click', function(){ try { openScratchAddSheet(); } catch(e){} });
  sealedLoadInit();
  scratchLoad();
  polaLoad();
  setupScratch();
  setupPolaroids();
  /* 已刮开的心愿册：删除某一张 */
  var drawn = $('#scratchDrawn');
  if(drawn) drawn.addEventListener('click', function(e){
    var b = e.target.closest ? e.target.closest('[data-del]') : null;
    if(!b) return;
    var id = b.getAttribute('data-del');
    var it = null;
    for(var i = 0; i < scratch.drawn.length; i++){ if(scratch.drawn[i].id === id){ it = scratch.drawn[i]; break; } }
    if(!it) return;
    openConfirm('把这张心愿从心愿册里取走？', '「' + v3Clean(it.text, 28) + '」会从已刮开的心愿册里消失。', '取走', function(){
      scratch.drawn = scratch.drawn.filter(function(x){ return x.id !== id; });
      v3Save(V3_SCRATCH_KEY, scratch);
      try { cloudPush('scratch_cards', scratch); } catch(e){}
      renderScratchDrawn();
      updateJournalBadges();
      toast('从心愿册里取走啦');
    });
  });
  journalReady = true;
}
function sealedLoadInit(){ try { loadSealed(); } catch(e){} }

/* ============================================================================
   v9 云端同步 hook：收到远端值 → 写本机存储 + 无感刷新
   返回 false 表示「现在不能动（比如正刮到一半），下一轮再试」
   ============================================================================ */
function sealApplyCloud(val, meta){
  if(!Array.isArray(val)) return true;
  var incoming = '';
  try { incoming = JSON.stringify(val.slice(-40)); } catch(e){ return true; }
  var prev = null;
  try { prev = localStorage.getItem(SEAL_KEY); } catch(e){}
  if(prev === incoming) return true;
  try { localStorage.setItem(SEAL_KEY, incoming); } catch(e){ return true; }
  try { if(journalSectionOn('letters') && !$('#waxGrid .wax-card.open')) renderSealed(); } catch(e){}
  try { updateJournalBadges(); } catch(e){}
  if(!meta.silent){
    var prevIds = {};
    try { var pa = prev ? JSON.parse(prev) : []; if(Array.isArray(pa)) pa.forEach(function(x){ if(x && x.id) prevIds[x.id] = 1; }); } catch(e){}
    var added = null;
    for(var i = val.length - 1; i >= 0; i--){ var it = val[i]; if(it && it.id && !prevIds[it.id]){ added = it; break; } }
    if(added){
      var who = (added.by === S.me) ? '' : nick(added.by || otherSlot(S.me || 'a'));
      toast((who ? who + ' ' : '') + '封好了一封新的封蜡慢信' + (added.when ? ' · 等你' + added.when : ''), 'good');
    }
  }
  return true;
}
function scratchApplyCloud(val, meta){
  if(scratchState.drawing) return false; /* 正在刮：下一轮再同步，绝不打断手势 */
  var clean = scratchClean(val);
  if(!clean) return true;
  var incoming = '', prev = '';
  try { incoming = JSON.stringify(clean); prev = JSON.stringify(scratch); } catch(e){ return true; }
  if(incoming === prev) return true;
  var prevCurId = (scratch && scratch.current) ? scratch.current.id : '';
  var prevRevealed = !!(scratch && scratch.current && scratch.current.revealed);
  var prevDrawn = (scratch && Array.isArray(scratch.drawn)) ? scratch.drawn.length : 0;
  scratch = clean;
  try { v3Save(V3_SCRATCH_KEY, scratch); } catch(e){}
  if(!scratch.current || scratch.current.id !== prevCurId || (!prevRevealed && scratch.current.revealed)){
    scratchPaintedId = '';
    scratchStarted = false;
    scratchState.revealed = false;
  }
  try { if(journalSectionOn('scratch')) renderScratch(); } catch(e){}
  try { updateJournalBadges(); } catch(e){}
  if(!meta.silent){
    if(scratch.current && scratch.current.revealed && prevCurId === scratch.current.id && !prevRevealed){
      toast('TA 刮开了这张心愿卡 · ' + scratch.current.text, 'good');
    } else if(scratch.current && scratch.current.id !== prevCurId){
      toast('刮刮乐里来了一张新的金箔心愿卡', 'good');
    } else if((scratch.drawn ? scratch.drawn.length : 0) > prevDrawn){
      toast('心愿册里多了一张刮开的心愿', 'good');
    }
  }
  return true;
}
function polaApplyCloud(val, meta){
  if(!val || typeof val !== 'object' || !Array.isArray(val.list)) return true;
  var list = [], seen = {};
  for(var i = 0; i < val.list.length && list.length < 24; i++){
    var it = polaSanitizeItem(val.list[i]);
    if(it && !seen[it.id]){ seen[it.id] = 1; list.push(it); }
  }
  var clean = { v: 1, list: list };
  var incoming = '', prev = '';
  try { incoming = JSON.stringify(clean); prev = JSON.stringify(polaroids); } catch(e){ return true; }
  if(incoming === prev) return true;
  var prevCount = (polaroids && polaroids.list) ? polaroids.list.length : 0;
  polaroids = clean;
  try { v3Save(V3_POLA_KEY, polaroids); } catch(e){}
  polaSig = '';
  try { if(journalSectionOn('polaroid')) renderPolaroids(); } catch(e){}
  try { updateJournalBadges(); } catch(e){}
  if(!meta.silent && list.length > prevCount) toast('回忆墙上新贴了一张拍立得', 'good');
  return true;
}


export {
  setupMailbox, renderMailbox, renderHistory, seedSealed, loadSealed, saveSealed, fmtSealDate, whenParts, whenHtml, waxSealSvg, renderSealed, openLetterComposer, scratchCardClean, scratchSeed, scratchClean, scratchLoad, scratchPaintFoil, scratchEnsureCanvas, scratchOnShow, scratchEraseAt, scratchEraseLine, scratchMeasure, scratchSpawnSparks, scratchConfettiFx, scratchCheckReveal, scratchReveal, renderScratchDrawn, renderScratch, scratchResetPaint, scratchDrawNext, scratchAddCustom, openScratchAddSheet, setupScratch, polaDemoSvg, polaSanitizeItem, polaSeed, polaLoad, polaFind, renderPolaroids, roundedRectPath, drawCoverSquare, polaroidDrawPNG, polaroidExport, openPolaroidSheet, v3DataBytes, polaCompress, openPolaroidCompose, polaHandleFile, setupPolaroids, journalSectionOn, applyJournalTab, updateJournalBadges, renderJournal, setupJournalTabs, setupJournal, sealedLoadInit, sealApplyCloud, scratchApplyCloud, polaApplyCloud, lastRevealKey, SEAL_KEY, WAX_WHENS, sealUid, SCRATCH_PRESETS, SCRATCH_CATS, scratch, scratchPaintedId, scratchStarted, scratchState, POLA_MAX_BYTES, polaroids, polaSig, polaDemoCache, JOURNAL_TAB_KEY, JOURNAL_TABS, journalTab
};
