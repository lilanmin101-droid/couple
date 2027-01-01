/* ============================================================================
   music.js · 树下留声机 & 助眠小屋
   职责：Apple Music 30 秒试听、离线白噪音混音台（雨/风/虫鸣/黑胶/壁炉）、
        共同点歌留言墙、此刻小纸条、4-4-4 同频深呼吸、助眠定时淡出。
   ============================================================================ */
import {
  $, $$, S, apiPost, celebrate, clear, dualHearts, el, icon, mixOn, nick,
  openConfirm, pad2, refresh, showSeal, toast, v3QuotaWarn
} from './core.js';
import { APPLE_PREVIEW } from './local.js';
import { syncStageMusic } from './yard.js';
/* ============================================================
   Music: ambient mixer + Apple previews + song wall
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

var nowKey = '';
function currentSong(){
  var list = (S.data && S.data.music && S.data.music.songs) || [];
  var s = null;
  list.forEach(function(x){ if(x.id === S.playingSongId) s = x; });
  if(!s && list.length) s = list[0];
  return s;
}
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
  var prev = $('#btnPrev'), next = $('#btnNext');
  if(prev) prev.addEventListener('click', function(){ stepSong(-1); });
  if(next) next.addEventListener('click', function(){ stepSong(1); });
}
function updateVinylVisual(){
  var v = $('#vinyl'), arm = $('#tonearm');
  if(v){ if(S.audioPlaying) v.classList.add('playing'); else v.classList.remove('playing'); }
  if(arm){ if(S.audioPlaying) arm.classList.add('on'); else arm.classList.remove('on'); }
  try { syncStageMusic(); } catch(e){}
}
function renderNowPlaying(){
  var titleEl = $('#nowTitle'), artistEl = $('#nowArtist'), appleEl = $('#nowApple');
  if(!titleEl || !appleEl) return;
  var s = currentSong();
  var key = s ? [s.id, s.title, s.artist, s.trackId, s.viewUrl].join('|') : 'none';
  if(key === nowKey) return;
  nowKey = key;
  S.audioPlaying = false;
  updateVinylVisual();
  clear(appleEl);
  S.audioEl = null;
  if(!s){
    titleEl.textContent = '—';
    if(artistEl) artistEl.textContent = '';
    appleEl.appendChild(el('p', { class:'soft', text:'留言墙还是空的，点一首歌放上来吧' }));
    try { syncNoteTimeField(); } catch(e){}
    return;
  }
  titleEl.textContent = s.title;
  if(artistEl) artistEl.textContent = s.artist + (s.builtin ? '' : ' · 来自留言墙');
  if(s.builtin && s.trackId){
    appleEl.appendChild(el('span', { class:'preview-tag', text:'30 秒试听' }));
    var audioSrc = 'preview/apple/us/' + s.trackId + '.m4a';
    if(S.local && APPLE_PREVIEW[s.trackId]) audioSrc = APPLE_PREVIEW[s.trackId];
    var audio = el('audio', { controls: true, preload: 'none', src: audioSrc });
    S.audioEl = audio;
    audio.addEventListener('play', function(){ S.audioPlaying = true; updateVinylVisual(); });
    audio.addEventListener('pause', function(){ S.audioPlaying = false; updateVinylVisual(); });
    audio.addEventListener('ended', function(){ S.audioPlaying = false; updateVinylVisual(); });
    audio.addEventListener('timeupdate', function(){
      try {
        if(!S.audioEl) return;
        var elT = $('#noteTime');
        if(elT && noteTimeAuto && document.activeElement !== elT && !S.audioEl.paused){
          elT.value = fmtTs(S.audioEl.currentTime);
        }
      } catch(e){}
    });
    appleEl.appendChild(audio);
    appleEl.appendChild(el('a', { href: s.viewUrl, target:'_blank', rel:'noopener', text:'在 Apple Music 听完整版' }));
    appleEl.appendChild(el('small', { text:'Preview provided courtesy of iTunes' }));
  } else {
    appleEl.appendChild(el('p', { class:'soft tiny', style:'text-align:center', text:'这是从留言墙点的歌，小院没有它的试听片段；去你们的音乐 App 里搜来一起听吧 ♪' }));
  }
  try { syncNoteTimeField(); } catch(e){}
}
function stepSong(dir){
  var list = S.data.music.songs;
  if(!list.length) return;
  var cur = currentSong();
  var idx = 0;
  list.forEach(function(x, i){ if(cur && x.id === cur.id) idx = i; });
  var nidx = (idx + dir + list.length) % list.length;
  S.playingSongId = list[nidx].id;
  nowKey = '';
  noteTimeAuto = true;
  var nt0 = $('#noteTime'); if(nt0) nt0.value = '';
  renderNowPlaying();
  renderSongs();
  renderSongNotes();
}
function renderSongs(){
  var box = $('#songList');
  if(!box) return;
  clear(box);
  var list = (S.data && S.data.music && S.data.music.songs) || [];
  if(!list.length){
    box.appendChild(el('div', { class:'empty-note', text:'还没有歌，先放一首歌上来吧。' }));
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
    playBtn.addEventListener('click', function(){ S.playingSongId = s.id; nowKey = ''; noteTimeAuto = true; var nt1 = $('#noteTime'); if(nt1) nt1.value = ''; renderNowPlaying(); renderSongs(); renderSongNotes(); });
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
  var line = $('#breathLine'); if(line) line.innerHTML = '跟着光圈：<b>吸气 4s · 屏住 4s · 呼气 4s</b>，一轮 12 秒。';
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
  var line = $('#breathLine'); if(line) line.textContent = msg || '跟着光圈慢慢吸气、屏住、呼气，把肩膀放下来。';
}

/* ---- sleep timer: gentle fade of ambient noise + preview at zero ---- */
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
    if(note) note.textContent = '到点后雨声和试听会慢慢淡出、停下来。中途可以随时换时间或点「不定时」取消。';
  } else if(sleepT.fading){
    clock.textContent = '00:00';
    clock.classList.add('on');
    if(state) state.textContent = '晚安';
    if(note) note.textContent = '夜深了，声音已经轻轻收起。晚安，好梦。';
  } else {
    clock.textContent = '--:--';
    clock.classList.remove('on');
    if(state) state.textContent = '不定时';
    if(note) note.textContent = '选一个时间，到点后雨声和试听会慢慢淡出、停下来。';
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
  var audio = S.audioEl;
  if(audio && !audio.paused){
    had = true;
    var v0 = audio.volume || 1, steps = 42, i = 0;
    sleepT.fadeId = setInterval(function(){
      i++;
      try { audio.volume = Math.max(0, v0 * (1 - i / steps)); } catch(e){}
      if(i >= steps){
        clearInterval(sleepT.fadeId); sleepT.fadeId = 0;
        try { audio.pause(); audio.volume = 1; } catch(e){}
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
    box.appendChild(el('span', { class: 'note-empty', text: s ? ('《' + s.title + '》还没有小纸条，听到想记住的那一秒就钉一张吧。') : '放一首歌，再记下此刻。' }));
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
  if(sec === null) sec = S.audioEl ? Math.floor(S.audioEl.currentTime || 0) : 0;
  var arr = loadSongNotes();
  arr.push({ id: 'n' + Date.now() + Math.floor(Math.random() * 1000), songId: s.id, songTitle: s.title, time: fmtTs(sec), sec: sec, text: text.slice(0, 40), t: Date.now() });
  saveSongNotes(arr);
  if(textEl) textEl.value = '';
  if(timeEl) timeEl.value = '';
  noteTimeAuto = true;
  renderSongNotes();
  toast('小纸条钉在唱片旁啦');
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
  mixVol, buildBuffers, ensureAudio, startMix, applyMixGains, toggleMix, stopAllMix, updateMixToggles, setupMixer, currentSong, setupMusic, updateVinylVisual, renderNowPlaying, stepSong, renderSongs, likeSong, breathNow, breathEase, breathFrame, pauseBreath, resumeBreath, startBreath, stopBreath, fmtSleep, updateSleepUI, setSleepTimer, sleepAsleep, loadSongNotes, saveSongNotes, parseTs, fmtTs, syncNoteTimeField, renderSongNotes, submitSongNote, AudioCtor, actx, mixVols, MIX_MAX, MIX_DEFS, MIX_SUB_UNUSED, nowKey, breath, BREATH_PH, sleepT, SNOTE_KEY, noteTimeAuto, setupMusicSleep
};
