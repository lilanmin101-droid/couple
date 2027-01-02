/* ============================================================================
   games-blind.js · 盲选心动卡（游戏屋第 5 张卡）
   职责：两人各自盲选只留共同心动的选项、交接、揭晓与「塞进刮刮乐」。
   ============================================================================ */
import {
  $, S, V3_BLIND_KEY, V3_SCRATCH_KEY, clear, el, icon, nick, toast, v3Clean,
  v3CleanMulti, v3Id, v3ReadJSON, v3Save
} from './core.js';
import { dewReward } from './yard.js';
import {
  renderScratch, scratch, scratchState, scratchResetPaint, applyJournalTab
} from './journal.js';
import { cloudPush, cloudReady } from './cloud.js';
/* ============================================================================
   D) Blind match wishes  ·  yard.blind.v1
   ============================================================================ */
var BLIND_CARDS = [
  { title: '今晚', o1: '看老电影', o2: '听歌聊天', tag: '异地今晚' },
  { title: '下次见面', o1: '逛夜市', o2: '宅家做饭', tag: '下次见面' },
  { title: '周末早晨', o1: '睡到自然醒', o2: '早起看日出', tag: '下次见面' },
  { title: '纪念礼物', o1: '手写信', o2: '拍立得相册', tag: '下次见面' },
  { title: '下雨的傍晚', o1: '窝在沙发看剧', o2: '撑着伞去散步', tag: '异地今晚' },
  { title: '想吃的那一顿', o1: '热腾腾的火锅', o2: '街角那家小面馆', tag: '下次见面' },
  { title: '想去的远方', o1: '海边吹风', o2: '山里看星星', tag: '下次见面' },
  { title: '睡前十分钟', o1: '说说今天的小事', o2: '安静听同一首歌', tag: '异地今晚' }
];
var blind = null;
var blindSig = '';

function blindCleanPicks(o){
  var out = {};
  if(!o || typeof o !== 'object' || Array.isArray(o)) return out;
  for(var i = 0; i < BLIND_CARDS.length; i++){
    var v = o[String(i)];
    if(v === 'want' || v === 'skip') out[String(i)] = v;
  }
  return out;
}
function blindCount(p){
  var n = 0;
  for(var i = 0; i < BLIND_CARDS.length; i++){ if(p[String(i)]) n++; }
  return n;
}
function blindFirstOpen(p){
  for(var i = 0; i < BLIND_CARDS.length; i++){ if(!p[String(i)]) return i; }
  return -1;
}
function blindMatchesOf(st){
  var out = [];
  for(var i = 0; i < BLIND_CARDS.length; i++){
    if(st.picksA[String(i)] === 'want' && st.picksB[String(i)] === 'want') out.push(i);
  }
  return out;
}
function blindFresh(round){
  return { v: 1, round: round || 1, phase: 'a', picksA: {}, picksB: {}, rewarded: false };
}
function cloudMode(){ try { return cloudReady(); } catch(e){ return false; } }
function blindOwnSlot(){ return (S && S.me === 'b') ? 'b' : 'a'; }
function blindClean(raw){
  if(!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  var phase = ['a', 'handoff', 'b', 'reveal'].indexOf(raw.phase) >= 0 ? raw.phase : 'a';
  var round = Math.floor(Number(raw.round));
  if(!isFinite(round) || round < 1) round = 1;
  if(round > 9999) round = 9999;
  var picksA = blindCleanPicks(raw.picksA), picksB = blindCleanPicks(raw.picksB);
  var total = BLIND_CARDS.length;
  var cloud = cloudMode();
  if(phase === 'a'){ picksB = {}; }
  else if(phase === 'handoff'){ if(!cloud && blindCount(picksA) < total){ phase = 'a'; } picksB = {}; }
  else if(phase === 'b'){ if(!cloud && blindCount(picksA) < total){ phase = 'a'; picksB = {}; } }
  else if(phase === 'reveal'){
    if(!cloud && blindCount(picksA) < total){ phase = 'a'; picksB = {}; }
    else if(!cloud && blindCount(picksB) < total){ phase = 'b'; }
  }
  var rewarded = (phase === 'reveal') ? !!raw.rewarded : false;
  return { v: 1, round: round, phase: phase, picksA: picksA, picksB: picksB, rewarded: rewarded };
}
function blindLoad(){
  var r = v3ReadJSON(V3_BLIND_KEY);
  if(!r.exists || r.corrupt || !r.val || typeof r.val !== 'object' || Array.isArray(r.val)){
    blind = blindFresh(1);
    v3Save(V3_BLIND_KEY, blind);
    return;
  }
  var clean = blindClean(r.val) || blindFresh(1);
  blind = clean;
  try { if(JSON.stringify(r.val) !== JSON.stringify(clean)) v3Save(V3_BLIND_KEY, clean); } catch(e){}
}
function blindPushCloud(){
  if(!blind) return;
  var slot = blindOwnSlot();
  var total = BLIND_CARDS.length;
  var picks = slot === 'b' ? blind.picksB : blind.picksA;
  var complete = blindCount(picks) >= total;
  var payload = { slot: slot, round: blind.round, phase: blind.phase, rewarded: !!blind.rewarded };
  if(blind.phase === 'reveal'){
    /* 已经是揭晓态：本地只存着「共同心动」（服务器过滤后的），只同步 rewarded 标记，
       绝不拿过滤后的 picks 去盖服务器上的完整选择 */
    payload.phase = 'reveal';
    payload.rewarded = true;
  } else {
    if(slot === 'a' && complete) payload.phase = 'handoff';
    if(slot === 'b' && complete) payload.phase = 'reveal';
    payload.picks = picks;
  }
  try { cloudPush('blind_picks', payload); } catch(e){}
}
function blindSave(){
  if(blind) v3Save(V3_BLIND_KEY, blind);
  blindPushCloud();
}
function blindBuild(body){
  clear(body);
  var root = el('div', { class: 'blind-wrap', id: 'blindWrap' });
  body.appendChild(root);
  blindSig = '';
  renderBlind(true);
}
function cleanupBlind(){ /* blind has no timers; state lives in localStorage */ }
function blindSendToScratch(indices){
  if(!scratch || !indices || !indices.length) return 0;
  var cards = [];
  indices.forEach(function(idx){
    var c = BLIND_CARDS[idx]; if(!c) return;
    var text = v3CleanMulti(c.title + '：' + c.o1 + ' / ' + c.o2, 80);
    if(!text) return;
    cards.push({ id: v3Id('bm'), text: text, cat: '自定义惊喜', sign: v3Clean('盲选心动 · 第' + blind.round + '轮', 12), preset: false, by: (S && (S.me === 'b' || S.me === 'a')) ? S.me : 'a', createdAt: Date.now() + cards.length });
  });
  if(!cards.length) return 0;
  var cur = scratch.current;
  if(cur && !cur.revealed) scratch.deck.unshift(cur);
  scratch.current = cards[0];
  for(var i = cards.length - 1; i >= 1; i--) scratch.deck.unshift(cards[i]);
  scratchResetPaint();
  scratchState.revealed = false;
  scratchState.drawing = false;
  v3Save(V3_SCRATCH_KEY, scratch);
  try { cloudPush('scratch_cards', scratch); } catch(e){}
  renderScratch();
  return cards.length;
}
function blindRevealEl(){
  var total = BLIND_CARDS.length;
  var matched = blindMatchesOf(blind);
  var wrap = el('div', { class: 'blind-reveal' });
  var head = el('div', { class: 'blind-reveal-head' });
  var rib = el('div', { class: 'blind-ribbon' });
  rib.appendChild(icon('star'));
  rib.appendChild(document.createTextNode('共同心动 · ' + matched.length + ' 张'));
  head.appendChild(rib);
  var h4 = el('h4');
  if(matched.length === total) h4.textContent = '八张全中，你们也太同频了吧！';
  else if(matched.length > 0) h4.textContent = '原来你们同时心动了 ' + matched.length + ' 张';
  else h4.textContent = '这一轮，你们把心动藏得有点深';
  head.appendChild(h4);
  var pTxt;
  if(matched.length === 0) pTxt = '没对上的心愿已经悄悄收好了，一点都不尴尬。再开一轮，说不定下一张就撞个满怀。';
  else if(matched.length === total) pTxt = '每一张都是两个人都点了「想」的，挑几张塞进刮刮乐，慢慢兑现吧。';
  else pTxt = '只留下两个人都点了「想」的；没对上的已经悄悄藏起来，谁也不会知道。';
  head.appendChild(el('p', { text: pTxt }));
  wrap.appendChild(head);

  if(!matched.length){
    var none = el('div', { class: 'blind-none' });
    none.appendChild(el('b', { text: '没关系，这才是盲选呀' }));
    none.appendChild(el('span', { text: '下一轮凭第一感觉再点一次，总会有一张是你们都想要的。' }));
    wrap.appendChild(none);
  } else {
    var grid = el('div', { class: 'blind-matches' });
    matched.forEach(function(idx){
      var card = BLIND_CARDS[idx];
      var m = el('div', { class: 'blind-match', 'data-idx': String(idx) });
      var mt = el('div', { class: 'blind-match-top' });
      mt.appendChild(el('span', { class: 'blind-match-title', text: card.title }));
      mt.appendChild(el('span', { class: 'v3-tag', text: card.tag || '共同心动' }));
      m.appendChild(mt);
      var op = el('div', { class: 'blind-match-opts' });
      op.appendChild(el('span', { text: card.o1 }));
      op.appendChild(document.createTextNode(' 或 '));
      op.appendChild(el('span', { text: card.o2 }));
      m.appendChild(op);
      var foot = el('div', { class: 'blind-match-foot' });
      var one = el('button', { type: 'button', class: 'btn ghost', text: '把这张塞进刮刮乐' });
      one.addEventListener('click', function(){
        if(!blind || blind.phase !== 'reveal') return;
        var n = blindSendToScratch([idx]);
        if(n){ one.disabled = true; one.textContent = '已塞进刮刮乐 ♥'; toast('这张共同心愿已经封进金箔卡里啦', 'good'); }
      });
      foot.appendChild(one);
      m.appendChild(foot);
      grid.appendChild(m);
    });
    wrap.appendChild(grid);
  }

  var actions = el('div', { class: 'blind-actions' });
  var again = el('button', { type: 'button', class: 'btn ghost', id: 'blindAgain', text: '再开一轮' });
  again.addEventListener('click', function(){
    if(!blind) return;
    blind = blindFresh((blind.round || 1) + 1);
    blindSave(); blindSig = '';
    renderBlind(true);
    if(S.syncSend) S.syncSend('blind', { phase: blind.phase, round: blind.round });
    toast('新的一轮开始啦，上一轮的选择都清空咯');
  });
  actions.appendChild(again);
  if(matched.length){
    var toScratch = el('button', { type: 'button', class: 'btn', id: 'blindToScratch', text: '把共同心愿都塞进刮刮乐' });
    toScratch.addEventListener('click', function(){
      if(!blind || blind.phase !== 'reveal') return;
      if(toScratch.disabled) return;
      var n = blindSendToScratch(matched);
      if(!n) return;
      toScratch.disabled = true;
      toScratch.textContent = '已经塞进刮刮乐啦 ♥';
      toast('+' + n + ' 张共同心愿已经封进金箔卡里啦', 'good');
      try { if(S.closeGame) S.closeGame(); } catch(e){}
      try { if(S.setView) S.setView('mailbox'); } catch(e){}
      try { applyJournalTab('scratch'); } catch(e){}
      setTimeout(function(){ try { var sec = $('#scratchSection'); if(sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch(e){} }, 240);
    });
    actions.appendChild(toScratch);
  }
  wrap.appendChild(actions);
  return wrap;
}
function blindWaitEl(kind, text){
  var box = el('div', { class: 'blind-handoff blind-wait', 'data-wait': kind });
  var ico = el('div', { class: 'bh-ico' }); ico.appendChild(icon(kind === 'reveal' ? 'heart' : 'clock'));
  box.appendChild(ico);
  box.appendChild(el('h4', { text: kind === 'reveal' ? '正在揭晓' : '等一等对方' }));
  box.appendChild(el('p', { text: text }));
  if(kind !== 'reveal') box.appendChild(el('small', { text: '不用刷新：这边会自己同步，另一头选完就出现在你眼前。' }));
  return box;
}
function renderBlind(force){
  var root = $('#blindWrap'); if(!root || !blind) return;
  var total = BLIND_CARDS.length;
  var cloud = cloudMode();
  var mySlot = blindOwnSlot();
  var sig = [blind.phase, blind.round, blindCount(blind.picksA), blindCount(blind.picksB), nick('a'), nick('b'), blind.rewarded ? 1 : 0, cloud ? mySlot : ''].join('|');
  if(!force && sig === blindSig) return;
  blindSig = sig;
  clear(root);

  if(blind.phase === 'reveal'){
    root.appendChild(blindRevealEl());
    if(!blind.rewarded){
      blind.rewarded = true;
      blindSave();
      try { dewReward('盲选完一轮心动卡'); } catch(e){}
    }
    return;
  }

  /* v9 云端模式：两台设备各选各的，只在自己的回合显示选择卡 */
  if(cloud){
    if(blind.phase === 'a' && mySlot === 'b'){
      root.appendChild(blindWaitEl('wait', '等 ' + nick('a') + ' 悄悄选完这一轮的心动卡，就轮到你啦。'));
      return;
    }
    if(blind.phase === 'handoff' && mySlot === 'a'){
      root.appendChild(blindWaitEl('wait', '你选好啦，8 张心愿都藏得好好的。等 ' + nick('b') + ' 盲选完，就会一起揭晓共同心动。'));
      return;
    }
    if(blind.phase === 'b' && mySlot === 'a'){
      root.appendChild(blindWaitEl('wait', nick('b') + ' 正在私密盲选，选完就会一起揭晓共同心动。'));
      return;
    }
    if(blind.phase === 'b' && mySlot === 'b' && blindCount(blind.picksB) >= total){
      root.appendChild(blindWaitEl('reveal', '8 张都选好啦，正在揭晓你们两个人都点了「想」的心愿…'));
      return;
    }
  }

  var slot = blind.phase === 'b' ? 'b' : 'a';
  var picks = slot === 'b' ? blind.picksB : blind.picksA;
  var answered = blindCount(picks);

  var top = el('div', { class: 'blind-top' });
  top.appendChild(el('span', { class: 'blind-round', text: '第 ' + blind.round + ' 轮' }));
  top.appendChild(el('span', { class: 'blind-prog', text: '已选 ' + answered + ' / ' + total }));
  root.appendChild(top);
  var bar = el('div', { class: 'blind-bar' });
  var fill = el('i'); fill.style.transform = 'scaleX(' + (answered / total) + ')';
  bar.appendChild(fill); root.appendChild(bar);

  if(blind.phase === 'handoff'){
    var whoA = nick('a'), whoB = nick('b');
    var hand = el('div', { class: 'blind-handoff' });
    var ico = el('div', { class: 'bh-ico' }); ico.appendChild(icon('lock')); hand.appendChild(ico);
    hand.appendChild(el('h4', { text: cloud ? '轮到你盲选啦' : '请交给对方盲选' }));
    hand.appendChild(el('p', { text: cloud
      ? (whoA + ' 已经悄悄选完啦，8 张心愿都藏得好好的，一点都没露出来。现在轮到你（' + whoB + '）凭第一感觉点「想 / 跳过」。')
      : (whoA + ' 已经悄悄选完啦，8 张心愿都藏得好好的，一点都没露出来。现在把屏幕交给 ' + whoB + '，轮到 ' + whoB + ' 凭第一感觉点「想 / 跳过」。') }));
    var startBtn = el('button', { type: 'button', class: 'btn', id: 'blindStartB', text: '我是 ' + whoB + '，开始盲选' });
    startBtn.addEventListener('click', function(){
      if(!blind || blind.phase !== 'handoff') return;
      blind.phase = 'b'; blind.picksB = {}; blindSave();
      blindSig = '';
      renderBlind(true);
      if(S.syncSend) S.syncSend('blind', { phase: blind.phase, round: blind.round });
    });
    hand.appendChild(startBtn);
    hand.appendChild(el('small', { text: '两个人都选完，才会揭晓你们都点了「想」的心愿。' }));
    root.appendChild(hand);
    return;
  }

  var idx = blindFirstOpen(picks);
  if(idx < 0){
    if(cloud){
      /* 云端模式：不本地抢跑 reveal（另一头还没合进来），推给服务器由它合并后回传匹配结果 */
      blindPushCloud();
      clear(root);
      root.appendChild(blindWaitEl('reveal', '8 张都选好啦，正在揭晓你们两个人都点了「想」的心愿…'));
      return;
    }
    blind.phase = (slot === 'a') ? 'handoff' : 'reveal';
    blindSave(); blindSig = '';
    renderBlind(true);
    return;
  }
  var who = nick(slot);
  root.appendChild(el('div', { class: 'blind-who' }, [
    el('span', { text: '轮到' }),
    el('b', { text: who }),
    el('span', { text: '私密选择' })
  ]));
  root.appendChild(el('div', { class: 'blind-privacy' }, [icon('lock'), el('span', { text: '你的选择不会显示给对方，放心点。' })]));

  var card = BLIND_CARDS[idx];
  var cardEl = el('div', { class: 'blind-card', 'data-idx': String(idx) });
  var cardTop = el('div', { class: 'blind-card-top' });
  cardTop.appendChild(el('span', { class: 'blind-no', text: '第 ' + (idx + 1) + ' / ' + total + ' 张' }));
  cardTop.appendChild(el('span', { class: 'v3-tag', text: card.tag || '心动二选一' }));
  cardEl.appendChild(cardTop);
  cardEl.appendChild(el('h4', { class: 'blind-q', text: card.title }));
  var opts = el('div', { class: 'blind-opts' });
  opts.appendChild(el('span', { class: 'blind-opt', text: card.o1 }));
  opts.appendChild(el('span', { class: 'blind-or', text: '或' }));
  opts.appendChild(el('span', { class: 'blind-opt', text: card.o2 }));
  cardEl.appendChild(opts);
  cardEl.appendChild(el('p', { class: 'blind-tip', text: '这张心愿，你想不想和 TA 一起完成？' }));
  var acts = el('div', { class: 'blind-acts' });
  var skip = el('button', { type: 'button', class: 'btn ghost blind-skip', 'data-act': 'skip', 'data-idx': String(idx), text: '跳过' });
  var want = el('button', { type: 'button', class: 'btn blind-want', 'data-act': 'want', 'data-idx': String(idx), text: '想 ♥' });
  acts.appendChild(skip); acts.appendChild(want);
  cardEl.appendChild(acts);
  root.appendChild(cardEl);
  var pick = function(val){
    if(!blind || blind.phase !== slot) return;
    var key = String(idx);
    var src = slot === 'b' ? blind.picksB : blind.picksA;
    if(src[key]) return;
    src[key] = val;
    if(blindCount(src) >= total){
      /* 云端 B 选完时先不抢跑 reveal，等服务器合并后回传匹配结果 */
      if(!(cloudMode() && slot === 'b')) blind.phase = (slot === 'a') ? 'handoff' : 'reveal';
    }
    blindSave();
    blindSig = '';
    renderBlind(true);
    /* v6 同频：A 选完时立刻通知另一头的 B 接力 */
    if(S.syncSend) S.syncSend('blind', { phase: blind.phase, round: blind.round });
  };
  want.addEventListener('click', function(){ pick('want'); });
  skip.addEventListener('click', function(){ pick('skip'); });
}
/* ============================================================================
   v9 云端同步 hook：收到服务器按 slot 合并/过滤后的值
   ============================================================================ */
function blindApplyCloud(val, meta){
  var clean = blindClean(val);
  if(!clean) return true;
  /* 防止竞态回滚：同一轮里还没揭晓时，如果本地自己的选择比服务器回执更新（点得更快、推送还在路上），
     就别让旧回执把本地已经点过的选择退回去；下一次防抖推送会把新的选择带给服务器 */
  if(blind && clean.phase !== 'reveal' && clean.round === blind.round && blind.phase !== 'reveal'){
    var my = blindOwnSlot();
    var localPicks = my === 'b' ? blind.picksB : blind.picksA;
    var inPicks = my === 'b' ? clean.picksB : clean.picksA;
    if(blindCount(localPicks) > blindCount(inPicks)) return true;
  }
  var incoming = '', prev = '';
  try { incoming = JSON.stringify(clean); prev = JSON.stringify(blind); } catch(e){ return true; }
  if(incoming === prev) return true;
  var prevPhase = blind ? blind.phase : '';
  var prevRound = blind ? (blind.round || 0) : 0;
  blind = clean;
  try { v3Save(V3_BLIND_KEY, blind); } catch(e){}
  blindSig = '';
  if($('#blindWrap')){ try { renderBlind(true); } catch(e){} }
  if(!meta.silent){
    var me = blindOwnSlot();
    if(blind.phase === 'reveal' && (prevPhase !== 'reveal' || prevRound !== blind.round)){
      var m = blindMatchesOf(blind).length;
      toast(m ? ('心动卡揭晓啦 · 你们同时心动了 ' + m + ' 张') : '心动卡这一轮揭晓啦，快去看看', 'good');
    } else if(blind.phase === 'handoff' && me === 'b' && prevPhase !== 'handoff'){
      toast(nick('a') + ' 选好了心动卡，轮到你盲选啦', 'good');
    } else if(blind.phase === 'b' && me === 'a' && prevPhase === 'handoff'){
      toast(nick('b') + ' 开始盲选心动卡啦', 'good');
    } else if(blind.phase === 'a' && blind.round > prevRound){
      toast('新的一轮心动卡开始啦，' + nick('a') + ' 先选', 'good');
    }
  }
  return true;
}

function artBlind(){
  return '<svg viewBox="0 0 64 64" class="g-art" aria-hidden="true"><defs><linearGradient id="gArtBlind" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe6dc"/><stop offset="1" stop-color="#f6b8a8"/></linearGradient><linearGradient id="gArtBlindFoil" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F8DDB8"/><stop offset=".5" stop-color="#E7B48C"/><stop offset="1" stop-color="#F3CBA4"/></linearGradient></defs><rect x="2" y="2" width="60" height="60" rx="17" fill="url(#gArtBlind)"/><g transform="rotate(-10 26 34)"><rect x="11" y="17" width="27" height="36" rx="6" fill="#fffaf4" stroke="#d9a39b" stroke-width="1.5"/><circle cx="24.5" cy="31" r="6.5" fill="#f6c9cf"/><path d="M24.5 36.5c-2.8-3.9-8-1.2-8 2.6 0 3.5 8 6.8 8 6.8s8-3.3 8-6.8c0-3.8-5.2-6.5-8-2.6z" fill="#D65768" opacity=".9"/></g><g transform="rotate(8 40 32)"><rect x="27" y="13" width="27" height="36" rx="6" fill="url(#gArtBlindFoil)" stroke="#c99068" stroke-width="1.5"/><rect x="30.5" y="16.5" width="20" height="29" rx="4" fill="none" stroke="rgba(255,248,236,.75)" stroke-width="1.1"/><text x="40.5" y="35.5" text-anchor="middle" dominant-baseline="central" font-family="Noto Serif SC,serif" font-size="17" font-weight="700" fill="#8A4A3C">?</text></g><path d="M47 8 l1.3 2.6 2.8 .5 -2 1.9 .4 2.8 -2.5 -1.4 -2.5 1.4 .4 -2.8 -2 -1.9 2.8 -.5z" fill="#fff8ea" opacity=".95"/></svg>';
}

export {
  blindCleanPicks, blindCount, blindFirstOpen, blindMatchesOf, blindFresh, blindClean, blindLoad, blindSave, blindBuild, cleanupBlind, blindSendToScratch, blindRevealEl, renderBlind, blindApplyCloud, artBlind, BLIND_CARDS, blind, blindSig
};
