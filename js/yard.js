/* ============================================================================
   yard.js · 小院主画面
   职责：昼夜双图交叉淡入与场景切换（零 DOM 重建）、Canvas 大气层 FX
        （浮尘/花瓣/星空/萤火虫/雨丝/孔明灯，离开视图自动休眠）、热点与宠物、
        折纸飞机、情绪玻璃罐、小院门牌/近况、窗台小花、孔明灯夜空许愿。
   ============================================================================ */
import {
  $, $$, S, MOODS, MOOD_NOTES, apiPost, clear, closeSheet, daysBetween, el, fmtDay,
  mixOn, moodColor, nick, openSheet, otherSlot, pad2, parseDate, refresh, renderMoon,
  sheetHeader, spawnHearts, toast, todayStr, v3Clean, v3ReadJSON, v3Save, v3Slice, V3_PLANT_KEY,
  v3ValidDay, yardTitle
} from './core.js';
import { cloudPush } from './cloud.js';
/* ============================================================
   Scene: themes, svg building, hotspots, pets
   ============================================================ */
function sceneFromHour(){
  var now = new Date();
  var mins = now.getHours() * 60 + now.getMinutes();
  if(mins >= 330 && mins < 630) return 'dawn';
  if(mins >= 630 && mins < 990) return 'noon';
  if(mins >= 990 && mins < 1140) return 'sunset';
  return 'night';
}

/* ============================================================
   Living watercolor courtyard: art, hotspots, canvas atmosphere
   ============================================================ */
var ART = {
  day:   { w: 1344, h: 756, aspect: 1344 / 756 },
  night: { w: 1152, h: 864, aspect: 1152 / 864 }
};
var SPOTS = {
  day: {
    screen: { l: 19.4, t: 31.3, w: 22.1, h: 27.6 },
    vinyl:  { x: 86.3, y: 65.3 },
    jar:    { x: 93.4, y: 66.2 },
    mail:   { x: 9.9,  y: 62.6 },
    pets:   { x: 71.4, y: 67.2 }
  },
  night: {
    screen: { l: 62.6, t: 42.4, w: 14.3, h: 16.4 },
    vinyl:  { x: 56.6, y: 87.4 },
    jar:    { x: 63.8, y: 83.7 },
    mail:   { x: 84.0, y: 75.2 },
    pets:   { x: 29.0, y: 79.6 }
  }
};
var NIGHT_BULBS = [
  [2.5,26],[7.5,24.5],[12,22.5],[16.5,20],[21,18.5],[25.5,14.5],[29.5,17],[34,21],
  [44,21.5],[48,24.5],[52.5,26],[56.5,27.5],[60.5,29],[64.5,29.5],[68.5,29.5],[72.5,27.5],
  [77,26.5],[82,26.5],[87,26.5],[92,26.5],[97,25.5],
  [53,35.5],[57,36.5],[62,37],[66,37],[70.5,36.5],[73.5,35]
];
var RIPPLE_SPOTS = {
  day: [[28,70],[35,66],[41,71],[33,78],[40,84],[47,90],[55,88],[72,88],[80,82],[24,80],[64,72],[88,84]],
  night: [[42,62],[46,66],[50,69],[54,65],[58,68],[20,85],[35,88],[52,90],[68,92],[78,74],[84,70],[30,80]]
};
var SCENE_ICONS = { dawn: '#ic-sunrise', noon: '#ic-sun', sunset: '#ic-sunset', night: '#ic-moon', rain: '#ic-rain' };
function artKey(){ return S.scene === 'night' ? 'night' : 'day'; }
function stageEl(){ return $('#stage'); }

/* ---------------------------------------------------------------------------
   庭院 Canvas 大气层 + 夜空孔明灯
   - 只画会动的光：浮尘 / 花瓣 / 星空 / 串灯光晕 / 萤火虫 / 雨丝涟漪 / 孔明灯
   - 离开「小院」或页面不可见时 setActive(false) 立刻停 rAF，切回无缝续播
   - 发光用预渲染 sprite + drawImage，DPR 封顶 1.5，粒子克制，Android 满帧
   --------------------------------------------------------------------------- */
var LANTERN_SLOTS = [
  { x: .30, y: .42 }, { x: .46, y: .32 }, { x: .62, y: .40 }, { x: .78, y: .32 },
  { x: .88, y: .52 }, { x: .40, y: .54 }, { x: .68, y: .54 }, { x: .54, y: .46 }
];
var LANTERN_PALETTE = {
  warm:  { name: '暖杏', top: '#FFE4B8', mid: '#FFB878', bot: '#EE8650', glow: '255,192,116', flame: '#FFF7DC' },
  peach: { name: '桃粉', top: '#FFE1E5', mid: '#F8A9B9', bot: '#DF6B86', glow: '255,170,182', flame: '#FFF3EF' },
  moon:  { name: '月白', top: '#FFFEF4', mid: '#F5E8C6', bot: '#D6BC86', glow: '255,240,200', flame: '#FFFFFF' }
};

var FX = (function(){
  var cv = null, ctx = null, W = 0, H = 0, dpr = 1, started = false, raf = 0, active = false, frameN = 0;
  var mode = 'sunset', rain = false, art = 'day';
  var P = { motes: [], petals: [], stars: [], flies: [], dust: [], mist: [], drops: [], ripples: [] };
  var seed = 20270101, lastTs = 0, nextRipple = 0;
  var reduce = false;
  try { reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch(e){}
  var sprites = {};
  var lanterns = [], embers = [];

  function rnd(){ seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  function glowSprite(rgb){
    var key = 'g' + rgb;
    if(sprites[key]) return sprites[key];
    var c = document.createElement('canvas'); c.width = 64; c.height = 64;
    var x = c.getContext('2d');
    var g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(' + rgb + ',0.95)');
    g.addColorStop(0.28, 'rgba(' + rgb + ',0.46)');
    g.addColorStop(0.62, 'rgba(' + rgb + ',0.13)');
    g.addColorStop(1, 'rgba(' + rgb + ',0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    sprites[key] = c; return c;
  }
  function init(){
    seed = 20270101;
    var i;
    P.motes = []; P.petals = []; P.stars = []; P.flies = []; P.dust = []; P.mist = []; P.drops = []; P.ripples = [];
    for(i = 0; i < 22; i++) P.motes.push({ x: rnd(), y: rnd(), r: .8 + rnd()*1.9, vx: .008 + rnd()*.016, vy: -.006 + rnd()*.011, ph: rnd()*6.28, sp: .5 + rnd()*.9 });
    for(i = 0; i < 12; i++) P.petals.push({ x: rnd(), y: rnd(), s: 3 + rnd()*3.4, vx: .017 + rnd()*.022, vy: .010 + rnd()*.016, rot: rnd()*6.28, vr: (rnd() - .5) * 1.8, ph: rnd()*6.28, c: rnd() < .5 ? '255,203,220' : '255,236,240' });
    for(i = 0; i < 64; i++) P.stars.push({ x: .05 + rnd()*.93, y: .012 + rnd()*.37, r: .5 + rnd()*1.25, ph: rnd()*6.28, sp: .5 + rnd()*1.7, big: rnd() < .1 });
    for(i = 0; i < 20; i++) P.flies.push({ x: .04 + rnd()*.92, y: .34 + rnd()*.58, r: 1.25 + rnd()*1.6, ph: rnd()*6.28, sp: .5 + rnd()*.8, ax: .025 + rnd()*.05, ay: .02 + rnd()*.04, cx: rnd()*6.28, cy: rnd()*6.28 });
    for(i = 0; i < 18; i++) P.dust.push({ x: rnd(), y: .14 + rnd()*.84, r: .8 + rnd()*1.6, vx: .006 + rnd()*.012, vy: -.004 - rnd()*.009, ph: rnd()*6.28, sp: .4 + rnd()*.7 });
    for(i = 0; i < 14; i++) P.mist.push({ x: rnd(), y: .2 + rnd()*.8, r: .05 + rnd()*.075, vy: .010 + rnd()*.014, ph: rnd()*6.28, sp: .25 + rnd()*.35 });
    for(i = 0; i < 96; i++) P.drops.push({ x: rnd()*1.35 - .05, y: rnd(), len: 13 + rnd()*20, v: .85 + rnd()*.75, a: .34 + rnd()*.34, ph: rnd() });
  }
  init();
  function resize(){
    cv = cv || $('#fxCanvas');
    if(!cv) return;
    var stage = stageEl(); if(!stage) return;
    var w = stage.clientWidth, h = stage.clientHeight;
    if(!w || !h) return;
    /* 移动端 DPR 封顶 1.5：清晰度足够，GPU 填充率直接省一半 */
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var bw = Math.round(w * dpr), bh = Math.round(h * dpr);
    if(W !== w || H !== h || cv.width !== bw || cv.height !== bh){
      W = w; H = h;
      cv.width = bw; cv.height = bh;
      ctx = cv.getContext('2d');
      if(ctx){ ctx.setTransform(dpr, 0, 0, dpr, 0, 0); if(started) frame(lastTs || 16); }
    }
    if(!ctx){ ctx = cv.getContext('2d'); if(ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
  }
  function scaleK(w){ return Math.max(.68, Math.min(1.7, w / 820)); }

  function drawNoonSun(t, w, h){
    var br = .5 + .5 * Math.sin(t * .55);
    var g = ctx.createRadialGradient(w * .14, h * .03, 0, w * .14, h * .03, w * .68);
    g.addColorStop(0, 'rgba(255,240,196,' + (.22 + br * .10).toFixed(3) + ')');
    g.addColorStop(.5, 'rgba(255,238,196,' + (.07 + br * .04).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(255,238,196,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for(var k = 0; k < 3; k++){
      var a = .62 + Math.sin(t * .3 + k * 1.3) * .1 + k * .15;
      ctx.save(); ctx.translate(w * .08, -h * .15); ctx.rotate(a);
      var lg = ctx.createLinearGradient(0, 0, 0, h * 1.25);
      lg.addColorStop(0, 'rgba(255,236,188,' + (.11 + .035 * Math.sin(t * .4 + k)).toFixed(3) + ')');
      lg.addColorStop(1, 'rgba(255,236,188,0)');
      ctx.fillStyle = lg; ctx.fillRect(0, 0, w * (.09 + k * .055), h * 1.25);
      ctx.restore();
    }
    ctx.restore();
  }
  function drawMotes(t, dt, w, h){
    var k = scaleK(w);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for(var i = 0; i < P.motes.length; i++){
      var p = P.motes[i];
      p.x += p.vx * dt; p.y += p.vy * dt;
      if(p.x > 1.06) p.x = -.06; if(p.y < -.06) p.y = 1.06; if(p.y > 1.06) p.y = -.06;
      var x = (p.x + Math.sin(t * p.sp + p.ph) * .012) * w;
      var y = (p.y + Math.cos(t * p.sp * .8 + p.ph) * .01) * h;
      var a = .22 + .34 * (.5 + .5 * Math.sin(t * p.sp * 1.4 + p.ph));
      ctx.fillStyle = 'rgba(255,240,198,' + a.toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(x, y, p.r * k, 0, 6.283); ctx.fill();
    }
    ctx.restore();
  }
  function drawPetals(t, dt, w, h, amt){
    var k = scaleK(w);
    var n = Math.round(P.petals.length * amt);
    for(var i = 0; i < n; i++){
      var p = P.petals[i];
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if(p.x > 1.07){ p.x = -.07; }
      if(p.y > 1.07){ p.y = -.06; p.x = rnd() * .95; }
      var x = (p.x + Math.sin(t * .8 + p.ph) * .018) * w;
      var y = (p.y + Math.sin(t * 1.1 + p.ph) * .007) * h;
      ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot);
      ctx.fillStyle = 'rgba(' + p.c + ',0.78)';
      ctx.beginPath(); ctx.ellipse(0, 0, p.s * k, p.s * .55 * k, 0, 0, 6.283); ctx.fill();
      ctx.restore();
    }
  }
  function drawDust(t, dt, w, h, rgb){
    var k = scaleK(w);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for(var i = 0; i < P.dust.length; i++){
      var p = P.dust[i];
      p.x += p.vx * dt; p.y += p.vy * dt;
      if(p.x > 1.05) p.x = -.05; if(p.y < -.05) p.y = 1.05;
      var x = (p.x + Math.sin(t * p.sp + p.ph) * .014) * w;
      var y = p.y * h;
      var a = .2 + .38 * (.5 + .5 * Math.sin(t * p.sp * 1.3 + p.ph));
      ctx.fillStyle = 'rgba(' + rgb + ',' + a.toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(x, y, p.r * .9 * k, 0, 6.283); ctx.fill();
    }
    ctx.restore();
  }
  function drawSunsetWash(t, w, h){
    var br = .5 + .5 * Math.sin(t * .4);
    var g = ctx.createLinearGradient(0, h * .28, 0, h);
    g.addColorStop(0, 'rgba(255,186,110,0)');
    g.addColorStop(1, 'rgba(255,168,92,' + (.15 + br * .05).toFixed(3) + ')');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    var g2 = ctx.createRadialGradient(w * .78, h * .16, 0, w * .78, h * .16, w * .58);
    g2.addColorStop(0, 'rgba(255,212,140,' + (.19 + br * .06).toFixed(3) + ')');
    g2.addColorStop(1, 'rgba(255,212,140,0)');
    ctx.fillStyle = g2; ctx.fillRect(0, 0, w, h);
  }
  function drawDawnMist(t, dt, w, h){
    var g = ctx.createLinearGradient(0, 0, 0, h * .62);
    g.addColorStop(0, 'rgba(238,200,228,.20)');
    g.addColorStop(1, 'rgba(238,200,228,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for(var i = 0; i < P.mist.length; i++){
      var p = P.mist[i];
      p.y -= p.vy * dt;
      if(p.y < -.18){ p.y = 1.16; p.x = rnd(); }
      var x = (p.x + Math.sin(t * .2 + p.ph) * .03) * w;
      var y = p.y * h;
      var r = p.r * w * (.85 + .15 * Math.sin(t * .5 + p.ph));
      var fade = Math.max(0, Math.min(1, p.y * 1.6));
      var gr = ctx.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,240,246,' + (.16 * fade).toFixed(3) + ')');
      gr.addColorStop(1, 'rgba(255,240,246,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
    }
    drawDust(t, dt, w, h, '255,238,246');
  }
  function drawNightSky(t, w, h){
    var k = scaleK(w);
    // moon halo（sprite）
    var br = .5 + .5 * Math.sin(t * .7);
    var halo = w * .44;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .22 + br * .08;
    ctx.drawImage(glowSprite('255,246,208'), w * .695 - halo / 2, h * .088 - halo / 2, halo, halo);
    ctx.restore();
    // stars
    for(var i = 0; i < P.stars.length; i++){
      var s = P.stars[i];
      var a = .32 + .68 * (.5 + .5 * Math.sin(t * s.sp + s.ph));
      var x = s.x * w, y = s.y * h;
      ctx.fillStyle = 'rgba(255,248,225,' + (a * .92).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(x, y, s.r * k, 0, 6.283); ctx.fill();
      if(s.big){
        var L = 5 * k * (.65 + a * .7);
        ctx.save(); ctx.globalAlpha = a * .85; ctx.strokeStyle = 'rgba(255,246,220,.9)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x - L, y); ctx.lineTo(x + L, y); ctx.moveTo(x, y - L); ctx.lineTo(x, y + L); ctx.stroke();
        ctx.restore();
      }
    }
    // warm halos on the painted string lights（sprite，不再每帧建渐变）
    var bulb = glowSprite('255,224,150');
    var r = Math.max(22, h * .115);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for(var b = 0; b < NIGHT_BULBS.length; b++){
      var bx = NIGHT_BULBS[b][0] / 100 * w, by = NIGHT_BULBS[b][1] / 100 * h;
      var bb = .55 + .45 * Math.sin(t * 1.1 + b * .9);
      ctx.globalAlpha = .42 + bb * .2;
      ctx.drawImage(bulb, bx - r / 2, by - r / 2, r, r);
    }
    // fireflies
    var flySpr = glowSprite('255,238,170');
    for(var f = 0; f < P.flies.length; f++){
      var fl = P.flies[f];
      var fx = (fl.x + Math.sin(t * fl.sp * .5 + fl.cx) * fl.ax) * w;
      var fy = (fl.y + Math.cos(t * fl.sp * .42 + fl.cy) * fl.ay) * h;
      var pulse = Math.pow(.5 + .5 * Math.sin(t * fl.sp * 1.7 + fl.ph), 2.2);
      var fr = fl.r * k * (.85 + pulse * .5);
      var fsz = fr * 11;
      ctx.globalAlpha = .42 + pulse * .52;
      ctx.drawImage(flySpr, fx - fsz / 2, fy - fsz / 2, fsz, fsz);
      ctx.globalAlpha = .42 + pulse * .52;
      ctx.fillStyle = 'rgba(255,252,220,1)';
      ctx.beginPath(); ctx.arc(fx, fy, Math.max(1, fr * .72), 0, 6.283); ctx.fill();
    }
    ctx.restore();
  }
  function drawRain(t, dt, w, h){
    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(148,172,194,.24)');
    g.addColorStop(.6, 'rgba(160,182,202,.10)');
    g.addColorStop(1, 'rgba(140,164,186,.20)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    var k = Math.max(.78, h / 480);
    ctx.save(); ctx.strokeStyle = 'rgba(238,247,255,.82)'; ctx.lineCap = 'round';
    for(var i = 0; i < P.drops.length; i++){
      var d = P.drops[i];
      d.y += d.v * dt * 1.6; d.x -= d.v * dt * .30;
      if(d.y > 1.09){ d.y = -.09; d.x = rnd() * 1.36 - .05; }
      var x = d.x * w, y = d.y * h, len = d.len * k;
      ctx.globalAlpha = d.a * (.72 + .28 * Math.sin(t * 3 + d.ph));
      ctx.lineWidth = 1.45 * k;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - len * .3, y - len); ctx.stroke();
    }
    ctx.restore();
    if(t > nextRipple){
      nextRipple = t + .30 + rnd() * .28;
      var arr = RIPPLE_SPOTS[art] || RIPPLE_SPOTS.day;
      var s = arr[Math.floor(rnd() * arr.length)];
      P.ripples.push({ x: s[0] / 100 + (rnd() - .5) * .04, y: s[1] / 100 + (rnd() - .5) * .03, age: 0, dur: 1.25 + rnd() * .5 });
      if(P.ripples.length > 24) P.ripples.shift();
    }
    for(var rr = P.ripples.length - 1; rr >= 0; rr--){
      var rp = P.ripples[rr];
      rp.age += dt;
      var u = rp.age / rp.dur;
      if(u >= 1){ P.ripples.splice(rr, 1); continue; }
      var rx = (7 + u * 26) * Math.max(.78, w / 820), ry = rx * .36;
      ctx.save(); ctx.globalAlpha = (1 - u) * .85; ctx.strokeStyle = 'rgba(244,249,255,.98)'; ctx.lineWidth = 1.9;
      ctx.beginPath(); ctx.ellipse(rp.x * w, rp.y * h, rx, ry, 0, 0, 6.283); ctx.stroke(); ctx.restore();
    }
  }

  /* ---- 孔明灯 ---- */
  function lanternPath(c, w, h){
    var hw = w / 2, hh = h / 2;
    c.beginPath();
    c.moveTo(-hw * .62, -hh * .78);
    c.quadraticCurveTo(0, -hh * 1.04, hw * .62, -hh * .78);
    c.quadraticCurveTo(hw * 1.12, -hh * .1, hw * .92, hh * .36);
    c.quadraticCurveTo(hw * .72, hh * .95, 0, hh);
    c.quadraticCurveTo(-hw * .72, hh * .95, -hw * .92, hh * .36);
    c.quadraticCurveTo(-hw * 1.12, -hh * .1, -hw * .62, -hh * .78);
    c.closePath();
  }
  function drawLanterns(t, dt, w, h){
    var k = Math.max(.88, Math.min(1.45, w / 460));
    if(embers.length){
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for(var e = embers.length - 1; e >= 0; e--){
        var em = embers[e];
        em.age += dt;
        var u = em.age / em.dur;
        if(u >= 1){ embers.splice(e, 1); continue; }
        em.x += em.vx * dt; em.y += em.vy * dt;
        ctx.globalAlpha = (1 - u) * em.a;
        ctx.fillStyle = em.col;
        ctx.beginPath(); ctx.arc(em.x * w, em.y * h, Math.max(.6, em.r * (1 - u * .5) * k), 0, 6.283); ctx.fill();
      }
      ctx.restore();
    }
    for(var i = 0; i < lanterns.length; i++){
      var L = lanterns[i];
      var target = LANTERN_SLOTS[L.slot % LANTERN_SLOTS.length];
      var x, y, alpha = 1;
      if(L.phase === 'rise'){
        var u2 = (t - L.t0) / L.riseDur;
        if(u2 >= 1){ L.phase = 'float'; u2 = 1; }
        if(u2 < 0) u2 = 0;
        var ease = 1 - Math.pow(1 - u2, 2.6);
        x = L.fromX + (target.x - L.fromX) * ease + Math.sin(t * 1.3 + L.ph) * .02 * ease;
        y = 1.08 + (target.y - 1.08) * ease + Math.sin(t * 2.2 + L.ph) * .012 * ease;
        if(t - L.lastEmber > .09){
          L.lastEmber = t;
          if(embers.length < 44){
            embers.push({
              x: x + (Math.random() - .5) * .035, y: y + .055,
              vx: (Math.random() - .5) * .05, vy: -.02 - Math.random() * .035,
              r: 1.3 + Math.random() * 1.7, age: 0, dur: .65 + Math.random() * .7,
              a: .5 + Math.random() * .4, col: Math.random() < .5 ? '#FFE3A6' : '#FFC37A'
            });
          }
        }
      } else {
        x = target.x + Math.sin(t * .22 + L.ph) * .028;
        y = target.y + Math.sin(t * .38 + L.ph * 1.7) * .016;
        if(L.appear !== undefined && L.appear < 1){ L.appear = Math.min(1, L.appear + dt * 1.4); alpha = L.appear; }
      }
      L.rx = x; L.ry = y;
      var pal = LANTERN_PALETTE[L.color] || LANTERN_PALETTE.warm;
      var size = (L.phase === 'rise' ? 25 : 23) * k;
      var sway = Math.sin(t * .85 + L.ph) * (L.phase === 'rise' ? .10 : .05);
      var px = x * w, py = y * h;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      var pulse = .82 + .18 * Math.sin(t * 2.1 + L.ph);
      var gs = Math.min(size * 6.4, w * .34);
      ctx.globalAlpha = (L.phase === 'rise' ? .62 : .5) * pulse * alpha;
      ctx.drawImage(glowSprite(pal.glow), px - gs / 2, py - gs / 2, gs, gs);
      ctx.restore();

      ctx.save();
      ctx.translate(px, py); ctx.rotate(sway);
      ctx.globalAlpha = alpha * (L.phase === 'rise' ? .98 : .95);
      var lw = size * 1.04, lh = size * 1.36;
      var g = ctx.createLinearGradient(0, -lh * .55, 0, lh * .55);
      g.addColorStop(0, pal.top); g.addColorStop(.52, pal.mid); g.addColorStop(1, pal.bot);
      ctx.fillStyle = g;
      lanternPath(ctx, lw, lh);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.30)';
      ctx.beginPath(); ctx.ellipse(-lw * .2, -lh * .08, lw * .13, lh * .26, -.2, 0, 6.283); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      var fg = ctx.createRadialGradient(0, lh * .16, 0, 0, lh * .16, lw * .62);
      fg.addColorStop(0, pal.flame); fg.addColorStop(.45, 'rgba(255,244,206,.5)'); fg.addColorStop(1, 'rgba(255,230,170,0)');
      ctx.fillStyle = fg;
      ctx.beginPath(); ctx.ellipse(0, lh * .16, lw * .5, lh * .4, 0, 0, 6.283); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = 'rgba(150,74,48,.42)'; ctx.lineWidth = Math.max(1, size * .07);
      ctx.beginPath(); ctx.moveTo(-lw * .30, -lh * .46); ctx.quadraticCurveTo(0, -lh * .54, lw * .30, -lh * .46); ctx.stroke();
      ctx.fillStyle = 'rgba(255,238,196,.85)';
      ctx.beginPath(); ctx.ellipse(0, lh * .5, lw * .2, lh * .05, 0, 0, 6.283); ctx.fill();
      ctx.restore();
    }
  }

  function frame(ts){
    if(!ctx || !W || !H) return;
    frameN++;
    var t = ts / 1000;
    var dt = Math.min(.05, lastTs ? (t - lastTs) : .016);
    if(dt < 0) dt = .016;
    lastTs = t;
    var w = W, h = H;
    ctx.clearRect(0, 0, w, h);
    if(mode === 'night'){
      drawNightSky(t, w, h);
    } else if(mode === 'sunset'){
      drawSunsetWash(t, w, h);
      drawDust(t, dt, w, h, '255,214,164');
      drawPetals(t, dt, w, h, .5);
    } else if(mode === 'dawn'){
      drawDawnMist(t, dt, w, h);
    } else {
      drawNoonSun(t, w, h);
      drawMotes(t, dt, w, h);
      drawPetals(t, dt, w, h, 1);
    }
    if(lanterns.length || embers.length) drawLanterns(t, dt, w, h);
    if(rain) drawRain(t, dt, w, h);
  }
  function tick(ts){
    raf = 0;
    if(!active) return;
    frame(ts);
    if(active && !raf) raf = requestAnimationFrame(tick);
  }
  function schedule(){
    if(raf || !active || reduce || !ctx || !W || !H) return;
    raf = requestAnimationFrame(tick);
  }
  function start(){
    if(!started){ started = true; resize(); }
    if(reduce){ if(ctx && W && H) frame(lastTs || 16); return; }
    schedule();
  }
  function setActive(on){
    active = !!on && !(document.hidden);
    if(active){ start(); }
    else if(raf){ cancelAnimationFrame(raf); raf = 0; }
  }
  function setScene(m, r, a){
    mode = m || 'noon'; rain = !!r; art = a || (mode === 'night' ? 'night' : 'day');
    if(!started){ start(); return; }
    resize();
    if(reduce){ if(ctx && W && H) frame(lastTs || 16); }
    else schedule();
  }
  function setLanterns(list){
    lanterns = [];
    var recent = (Array.isArray(list) ? list : []).slice(-8);
    recent.forEach(function(it, i){
      lanterns.push({ id: it.id, text: it.text, color: it.color, t: it.t, slot: i % LANTERN_SLOTS.length, phase: 'float', ph: (i * 1.7) % 6.28, lastEmber: 0, appear: 1 });
    });
  }
  function launchLantern(item){
    var used = {}, i;
    for(i = 0; i < lanterns.length; i++) used[lanterns[i].slot] = 1;
    var slot = -1;
    for(i = 0; i < LANTERN_SLOTS.length; i++){ if(!used[i]){ slot = i; break; } }
    if(slot < 0) slot = lanterns.length % LANTERN_SLOTS.length;
    while(lanterns.length >= 8){
      var drop = -1;
      for(i = 0; i < lanterns.length; i++){ if(lanterns[i].phase !== 'rise'){ drop = i; break; } }
      if(drop < 0) drop = 0;
      lanterns.splice(drop, 1);
    }
    var now = (window.performance && performance.now) ? performance.now() / 1000 : Date.now() / 1000;
    var L = { id: item.id, text: item.text, color: item.color, t: item.t, slot: slot, phase: 'rise',
      fromX: .34 + Math.random() * .32, t0: now, riseDur: 6.0 + Math.random() * .9,
      ph: Math.random() * 6.28, lastEmber: 0, rx: .5, ry: 1.08 };
    lanterns.push(L);
    if(reduce){ L.phase = 'float'; if(ctx && W && H) frame(lastTs || 16); }
    else schedule();
    return L;
  }
  function removeLantern(id){
    lanterns = lanterns.filter(function(L){ return L.id !== id; });
    if(reduce && ctx && W && H) frame(lastTs || 16);
  }
  function hitLantern(cssX, cssY){
    if(!ctx || !W || !H) return null;
    var k = Math.max(.88, Math.min(1.45, W / 460));
    var best = null, bestD = 1e9;
    for(var i = lanterns.length - 1; i >= 0; i--){
      var L = lanterns[i];
      if(L.rx === undefined) continue;
      var dx = cssX - L.rx * W, dy = cssY - L.ry * H;
      var d = Math.sqrt(dx * dx + dy * dy);
      var hit = Math.max(28, 40 * k);
      if(d <= hit && d < bestD){ best = L; bestD = d; }
    }
    return best;
  }
  return {
    start: start,
    resize: resize,
    setActive: setActive,
    setScene: setScene,
    mode: function(){ return mode; },
    frames: function(){ return frameN; },
    isActive: function(){ return active; },
    setLanterns: setLanterns,
    launchLantern: launchLantern,
    removeLantern: removeLantern,
    hitLantern: hitLantern,
    lanternsInfo: function(){ return lanterns.map(function(L){ return { id: L.id, phase: L.phase, rx: L.rx, ry: L.ry, slot: L.slot }; }); }
  };
})();

function applyScene(){
  var root = document.documentElement;
  /* 切场景 = 零 DOM 重建：只改属性 / class / 一行文案，绝不 innerHTML 重建庭院与卡片 */
  if(root.getAttribute('data-scene') !== S.scene) root.setAttribute('data-scene', S.scene);
  var rainAttr = S.rain ? '1' : '0';
  if(root.getAttribute('data-rain') !== rainAttr) root.setAttribute('data-rain', rainAttr);
  var meta = document.querySelector('meta[name=theme-color]');
  if(meta && meta.getAttribute('content') !== '#FBF6F0') meta.setAttribute('content', '#FBF6F0');
  $$('#sceneSwitch button').forEach(function(b){
    var k = b.getAttribute('data-scene');
    var on = (k === 'rain') ? S.rain : (k === S.scene);
    var v = on ? 'true' : 'false';
    if(b.getAttribute('aria-pressed') !== v) b.setAttribute('aria-pressed', v);
  });
  var stage = stageEl();
  if(!stage) return;
  var ak = artKey();
  if(stage.getAttribute('data-mode') !== S.scene) stage.setAttribute('data-mode', S.scene);
  /* 双图常驻叠层：底层白天图永远 opacity:1 兜底，只让顶层夜景图 opacity 0↔1 交叉淡入（380ms） */
  var nightL = $('#artNight');
  if(nightL){
    var showNight = (ak === 'night');
    if(nightL.classList.contains('show') !== showNight) nightL.classList.toggle('show', showNight);
  }
  var spots = $('#spots');
  var pendingArt = stage._wantArt || stage.getAttribute('data-art') || 'day';
  if(pendingArt !== ak){
    /* 热点绝无双影乱飞：先 95ms 淡出旧坐标 → 瞬时换坐标（无过渡）→ 180ms 柔和淡入 */
    stage._wantArt = ak;
    if(spots) spots.classList.add('switching');
    clearTimeout(applyScene._swap);
    applyScene._swap = setTimeout(function(){
      if(stage._wantArt !== ak) return;
      stage.setAttribute('data-art', ak);
      if(spots){ void spots.offsetWidth; spots.classList.remove('switching'); }
    }, 95);
  }
  if(spots && !spots.classList.contains('on')) spots.classList.add('on');
  var nowIc = $('#sceneNowIcon');
  if(nowIc){
    var wantIc = SCENE_ICONS[S.rain ? 'rain' : S.scene] || '#ic-sun';
    if(nowIc.getAttribute('href') !== wantIc) nowIc.setAttribute('href', wantIc);
  }
  layoutStage();
  FX.setScene(S.scene, S.rain, ak);
  try { renderMoon(); } catch(e){}
  try { updatePlantWeather(); } catch(e){}
}
function layoutStage(){
  var fit = $('#stageFit'), stage = $('#stage');
  if(!fit || !stage) return;
  var avail = fit.clientWidth;
  if(!avail) return;
  var a = ART[artKey()];
  var vh = window.innerHeight || 800;
  /* v12：干净圆角水彩主画——手机铺满画册宽度，宽屏限高居中，保证首屏能看到画下的数据摘要与今日一问 */
  var maxH = Math.min(vh * 0.50, 430);
  var w = Math.min(avail, maxH * a.aspect);
  var h = w / a.aspect;
  w = Math.round(w); h = Math.round(h);
  if(stage._w === w && stage._h === h) return;
  stage._w = w; stage._h = h;
  /* 瞬时定尺寸（不做 width/height 过渡动画，避免每帧重排整页） */
  stage.style.width = w + 'px';
  stage.style.height = h + 'px';
}
function onStageResize(){ FX.resize(); }
function setupScene(){
  S.autoScene = sceneFromHour();
  var ov = null, rn = null;
  try { ov = sessionStorage.getItem('yard.scene'); rn = sessionStorage.getItem('yard.rain'); } catch(e) {}
  S.scene = (ov === 'dawn' || ov === 'noon' || ov === 'sunset' || ov === 'night') ? ov : S.autoScene;
  S.rain = (rn === '1');
  var sw = $('#sceneSwitch');
  var dock = $('#sceneDock'), tg = $('#sceneToggle');
  function setSceneOpen(open){
    if(!dock || !tg) return;
    dock.classList.toggle('open', !!open);
    tg.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  if(tg){
    tg.addEventListener('click', function(e){
      e.stopPropagation();
      setSceneOpen(!dock.classList.contains('open'));
    });
  }
  document.addEventListener('click', function(e){
    if(!dock || !dock.classList.contains('open')) return;
    if(e.target && e.target.closest && e.target.closest('#sceneDock')) return;
    setSceneOpen(false);
  });
  if(sw){
    sw.addEventListener('click', function(e){
      var b = e.target.closest ? e.target.closest('button') : null;
      if(!b) return;
      setSceneOpen(false);
      var k = b.getAttribute('data-scene');
      if(k === 'rain'){
        S.rain = !S.rain;
        try { sessionStorage.setItem('yard.rain', S.rain ? '1' : '0'); } catch(e2){}
      } else {
        var curOv = null;
        try { curOv = sessionStorage.getItem('yard.scene'); } catch(e3){}
        if(k === S.scene && curOv){
          try { sessionStorage.removeItem('yard.scene'); } catch(e4){}
          S.scene = S.autoScene;
        } else {
          S.scene = k;
          try { sessionStorage.setItem('yard.scene', k); } catch(e5){}
        }
      }
      applyScene();
      /* v6 同频：把院子里的天气/时辰也同步给另一头的 TA */
      if(S.syncSend) S.syncSend('scene', { scene: S.scene, rain: S.rain });
    });
  }
  applyScene();
  window.addEventListener('resize', layoutStage);
  if(window.ResizeObserver){
    try { new ResizeObserver(onStageResize).observe($('#stage')); } catch(e6){}
    try { new ResizeObserver(layoutStage).observe($('#stageFit')); } catch(e7){}
  }
  setupPlane();
  setupLantern();
  setupPlant();
}

function sceneToPx(px, py){
  var stage = stageEl();
  if(!stage) return { x: 0, y: 0 };
  return { x: px / 100 * stage.clientWidth, y: py / 100 * stage.clientHeight };
}
var PET_LINES = {
  cat: ['喵～想你了', '呼噜呼噜…摸摸头', '今天也有好好想你哦', '喵！被你发现啦', '尾巴都翘起来啦'],
  dog: ['汪！抱抱！', '尾巴摇成小风扇啦', '想你想你想你', '嘿嘿，再摸一下嘛', '汪～今天也要开心']
};
var petBubbleTimer = null;
function petPoke(kind, target){
  if(kind !== 'cat' && kind !== 'dog') kind = (Math.random() < 0.5 ? 'cat' : 'dog');
  var ak = artKey();
  var p = SPOTS[ak].pets;
  var px = sceneToPx(p.x, p.y - 4);
  var stage = stageEl();
  var bubble = $('#petBubble');
  if(bubble && stage){
    var lines = PET_LINES[kind] || PET_LINES.cat;
    bubble.textContent = lines[Math.floor(Math.random() * lines.length)];
    bubble.style.left = p.x.toFixed(2) + '%';
    bubble.style.top = Math.max(30, px.y).toFixed(0) + 'px';
    bubble.classList.add('show');
    clearTimeout(petBubbleTimer);
    petBubbleTimer = setTimeout(function(){ bubble.classList.remove('show'); }, 2000);
  }
  $$('.spot-pets').forEach(function(n){
    n.classList.remove('hop'); void n.offsetWidth; n.classList.add('hop');
    setTimeout(function(){ n.classList.remove('hop'); }, 700);
  });
  spawnHearts(px.x, px.y, 6);
  apiPost('api/poke', {}).then(function(){ refresh(); }).catch(function(){});
}
function syncStageMusic(){
  var stage = stageEl(); if(!stage) return;
  var on = !!S.audioPlaying;
  if(!on){
    try { for(var k in mixOn){ if(mixOn[k]){ on = true; break; } } } catch(e){}
  }
  stage.classList.toggle('music-on', on);
}
function renderSpotExtras(){
  var d = S.data;
  if(!d) return;
  var mv = null;
  (d.movies.watchlist || []).forEach(function(m){ if(m.id === d.movies.tonight) mv = m; });
  var txt = mv ? mv.title : '露天放映';
  $$('.proj-text').forEach(function(t){ t.textContent = txt; });
  var q = d.question || {};
  var mine = (S.me === 'a') ? !!(q.has && q.has.a) : !!(q.has && q.has.b);
  var other = (S.me === 'a') ? !!(q.has && q.has.b) : !!(q.has && q.has.a);
  var unread = !q.revealed && (!mine || other);
  $$('.spot-mail').forEach(function(s){ s.classList.toggle('has-unread', unread); });
  syncStageMusic();
}

/* ============================================================
   Paper plane knock: send a tiny whisper across the sky
   ============================================================ */
var PLANE_LINES = ['刚想你了', '记得喝口水呀', '今晚一起看片吗', '抱一下就好', '晚安，好梦'];
var PLANE_KEY = 'yard.planes.v1';
function loadPlanes(){
  try { var a = JSON.parse(localStorage.getItem(PLANE_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch(e){ return []; }
}
function savePlane(text){
  try {
    var arr = loadPlanes();
    arr.push({ text: text, t: Date.now() });
    var keep = arr.slice(-30);
    localStorage.setItem(PLANE_KEY, JSON.stringify(keep));
    try { cloudPush('paper_planes', keep); } catch(e){}
  } catch(e){}
}
function launchPlane(text, opts){
  var stage = stageEl(), layer = $('#planeLayer');
  if(!stage || !layer) return;
  var remote = !!(opts && opts.remote);
  text = String(text || '').trim().slice(0, 24) || '刚想你了';
  /* v6 同频：纸飞机起飞时告诉另一头的 TA（远端飞来的不再重复转发） */
  if(!remote && S.syncSend) S.syncSend('plane', { text: text });
  var w = stage.clientWidth, h = stage.clientHeight;
  if(!w || !h) return;
  var node = document.createElement('div');
  node.className = 'paper-plane';
  node.innerHTML = '<svg viewBox="0 0 56 36" aria-hidden="true"><path d="M3 17 L53 3 L37 33 L27 21 Z" fill="#FFFDF9" stroke="#D65768" stroke-width="2" stroke-linejoin="round"/><path d="M27 21 L53 3 L26 17 Z" fill="#FBE0E4" stroke="#D65768" stroke-width="1.4" stroke-linejoin="round"/><path d="M27 21 L26 17 L53 3" fill="none" stroke="#D65768" stroke-width="1.1" opacity=".6"/></svg>';
  layer.appendChild(node);
  var start = { x: -w * 0.06, y: h * 0.88 };
  var ctrl  = { x: w * 0.42, y: -h * 0.18 };
  var end   = { x: w * 0.92, y: h * 0.14 };
  var dur = (opts && opts.dur) || 2300, t0 = 0, lastPuff = 0, arrived = false;
  function pt(u){
    var v = 1 - u;
    return { x: v * v * start.x + 2 * v * u * ctrl.x + u * u * end.x, y: v * v * start.y + 2 * v * u * ctrl.y + u * u * end.y };
  }
  function step(ts){
    if(!t0) t0 = ts;
    var p = Math.min(1, (ts - t0) / dur);
    var e = p;
    var pos = pt(e), nxt = pt(Math.min(1, e + 0.03));
    var ang = Math.atan2(nxt.y - pos.y, nxt.x - pos.x) * 180 / Math.PI;
    node.style.transform = 'translate(' + (pos.x - 26).toFixed(1) + 'px,' + (pos.y - 18).toFixed(1) + 'px) rotate(' + ang.toFixed(1) + 'deg)';
    if(p - lastPuff > 0.055 || lastPuff === 0){
      lastPuff = p;
      var puff = document.createElement('span');
      puff.className = 'plane-puff';
      puff.style.left = pos.x.toFixed(1) + 'px';
      puff.style.top = (pos.y + 8).toFixed(1) + 'px';
      layer.appendChild(puff);
      (function(n){ setTimeout(function(){ if(n.parentNode) n.parentNode.removeChild(n); }, 1050); })(puff);
    }
    if(p >= 1 && !arrived){
      arrived = true;
      var rip = document.createElement('span');
      rip.className = 'plane-ripple';
      rip.style.left = end.x.toFixed(1) + 'px';
      rip.style.top = (end.y + 14).toFixed(1) + 'px';
      rip.style.width = '38px'; rip.style.height = '38px';
      layer.appendChild(rip);
      setTimeout(function(){ if(rip.parentNode) rip.parentNode.removeChild(rip); }, 1000);
      spawnHearts(end.x, end.y + 8, 6);
      if(node.parentNode) node.parentNode.removeChild(node);
      if(remote){
        toast('接到 ' + nick(otherSlot(S.me)) + ' 的纸飞机 · ' + text + ' ♥', 'good');
      } else {
        toast('纸飞机飞到啦 · ' + text + ' ♥', 'good');
        savePlane(text);
      }
      return;
    }
    if(p < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}
function openPlaneSheet(){
  openSheet(function(root){
    clear(root);
    root.appendChild(sheetHeader('折纸飞机'));
    var grid = el('div', { class:'plane-presets' });
    PLANE_LINES.forEach(function(line){
      var b = el('button', { type:'button', class:'plane-chip', text: line });
      b.addEventListener('click', function(){ closeSheet(); launchPlane(line); });
      grid.appendChild(b);
    });
    root.appendChild(grid);
    var form = el('div', { class:'plane-form' });
    var inp = el('input', { type:'text', id:'planeInput', maxlength:'24', placeholder:'自己写一句悄悄话…', autocomplete:'off' });
    var btn = el('button', { type:'button', class:'btn', text:'放飞' });
    function go(){
      var v = inp.value.trim();
      if(!v){ toast('先写一句想说的话吧'); try { inp.focus(); } catch(e){} return; }
      closeSheet(); launchPlane(v);
    }
    btn.addEventListener('click', go);
    inp.addEventListener('keydown', function(e){ if(e.key === 'Enter'){ e.preventDefault(); go(); } });
    form.appendChild(inp); form.appendChild(btn);
    root.appendChild(form);
    var sent = loadPlanes();
    root.appendChild(el('p', { class:'soft tiny', style:'text-align:center;margin-top:12px', text: sent.length ? ('已经放飞过 ' + sent.length + ' 架纸飞机，最近一句：「' + sent[sent.length - 1].text + '」') : '还没有放过纸飞机' }));
  }, { kind: 'plane' });
}
function setupPlane(){
  var b = $('#planeBtn');
  if(b) b.addEventListener('click', openPlaneSheet);
}

/* ============================================================
   Jar beads
   ============================================================ */
function beadPositions(n, cols, x0, dx, y0, dy, seed){
  var out = [];
  var sd = seed || 3;
  function rnd(){ sd = (sd * 9301 + 49297) % 233280; return sd / 233280; }
  for(var i = 0; i < n; i++){
    var row = Math.floor(i / cols), col = i % cols;
    var offx = (row % 2) ? dx * 0.45 : 0;
    var x = x0 + col * dx + offx + (rnd() - 0.5) * 1.2;
    var y = y0 - row * dy - rnd() * 1.2;
    out.push({ x: x, y: y, r: rnd() < 0.25 ? 3.9 : 3.3 });
  }
  return out;
}
function renderJar(){
  var moods = (S.data && S.data.moods) ? S.data.moods : [];
  var n = moods.length;
  $$('.jar-count').forEach(function(b){
    b.textContent = String(n);
    b.classList.toggle('show', n > 0);
  });
  if(S.jarDropFx){
    var sp = SPOTS[artKey()].jar;
    var p = sceneToPx(sp.x, sp.y);
    spawnHearts(p.x, p.y, 5);
    $$('.spot-jar').forEach(function(s){
      s.classList.remove('drop'); void s.offsetWidth; s.classList.add('drop');
    });
  }
}
function jarSvgString(W, H){
  var moods = (S.data && S.data.moods) ? S.data.moods.slice(-64) : [];
  var parts = [];
  parts.push('<svg' + (S.jarDropFx ? ' class="jar-pop"' : '') + ' viewBox="0 0 120 160" width="' + W + '" height="' + H + '" aria-hidden="true">');
  parts.push('<defs><clipPath id="jarClipBig"><path d="M36 26 H84 V42 Q106 54 106 86 V120 Q106 142 88 142 H32 Q14 142 14 120 V86 Q14 54 36 42 Z"/></clipPath></defs>');
  parts.push('<path d="M36 26 H84 V42 Q106 54 106 86 V120 Q106 142 88 142 H32 Q14 142 14 120 V86 Q14 54 36 42 Z" fill="rgba(255,255,255,.35)" stroke="#5b4132" stroke-width="3" stroke-linejoin="round"/>');
  parts.push('<g clip-path="url(#jarClipBig)">');
  var pos = beadPositions(moods.length, 8, 23, 9.6, 135, 9.2, 5);
  for(var i = 0; i < moods.length; i++){
    var c = moodColor(moods[i].mood), p = pos[i];
    var isNew = S.jarDropFx && i === moods.length - 1;
    parts.push('<circle' + (isNew ? ' class="jar-new"' : '') + ' cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + (p.r + 1.2).toFixed(1) + '" fill="' + c + '" stroke="rgba(70,45,25,.35)" stroke-width="1"/>');
    parts.push('<circle cx="' + (p.x - 1.4).toFixed(1) + '" cy="' + (p.y - 1.4).toFixed(1) + '" r="1.6" fill="#fff" opacity=".55"/>');
  }
  parts.push('</g>');
  parts.push('<path d="M27 78 q6 -14 6 -28" fill="none" stroke="#fff" stroke-width="4.5" opacity=".6" stroke-linecap="round"/>');
  parts.push('<rect x="32" y="12" width="56" height="14" rx="6" fill="#d9a25e" stroke="#5b4132" stroke-width="3"/>');
  parts.push('<circle cx="60" cy="8" r="5" fill="#e07a5f" stroke="#5b4132" stroke-width="2.4"/>');
  parts.push('</svg>');
  return parts.join('');
}
var jarPick = '开心';
var jarNoteDraft = '';
function openJarSheet(){
  openSheet(function(root){ renderJarSheet(root); }, { kind: 'jar' });
}
function renderJarSheet(root){
  clear(root);
  root.appendChild(sheetHeader('玻璃情绪罐'));
  var wrap = el('div', { class: 'jar-sheet-visual' });
  wrap.innerHTML = jarSvgString(170, 226);
  root.appendChild(wrap);
  var total = S.data.moods.length;
  root.appendChild(el('p', { class: 'soft tiny', style: 'text-align:center;margin-bottom:10px', text: '罐子里已经攒了 ' + total + ' 颗心情珠子' }));
  var grid = el('div', { class: 'mood-grid' });
  Object.keys(MOODS).forEach(function(name){
    var b = el('button', {
      type: 'button',
      class: 'mood-opt' + (jarPick === name ? ' on' : ''),
      'aria-pressed': jarPick === name ? 'true' : 'false',
      onclick: function(){ jarPick = name; renderJarSheet(root); }
    }, [ el('i', { style: 'background:' + MOODS[name] }), el('span', { text: name }) ]);
    grid.appendChild(b);
  });
  root.appendChild(grid);
  var noteInput = el('input', {
    type: 'text', id: 'jarNote', maxlength: '80',
    placeholder: MOOD_NOTES[jarPick] || '一句悄悄话（可不填）',
    style: 'margin-top:10px',
    oninput: function(){ jarNoteDraft = noteInput.value; }
  });
  noteInput.value = jarNoteDraft;
  root.appendChild(noteInput);
  var sendBtn = el('button', { type: 'button', class: 'btn wide', style: 'margin-top:10px' }, '放进罐子 · +1 小爪爪');
  sendBtn.addEventListener('click', function(){ submitMood(noteInput.value, sendBtn); });
  root.appendChild(sendBtn);
  root.appendChild(el('div', { class: 'divider' }));
  root.appendChild(el('h3', { style: 'font-size:16px;margin-bottom:8px', text: '罐子里的最近心情' }));
  var recent = S.data.moods.slice(-16).reverse();
  if(!recent.length){
    root.appendChild(el('div', { class: 'empty-note', text: '罐子还是空的，投下第一颗吧' }));
  } else {
    var listWrap = el('div', { class: 'bead-list' });
    recent.forEach(function(m){
      listWrap.appendChild(el('div', { class: 'bead-item' }, [
        el('i', { style: 'background:' + moodColor(m.mood) }),
        el('div', { style: 'min-width:0' }, [
          el('b', { text: nick(m.by) + ' · ' + m.mood }),
          el('p', { text: m.note || '' }),
          el('div', { class: 'bead-meta', text: fmtDay(m.day) })
        ])
      ]));
    });
    root.appendChild(listWrap);
  }
}
function submitMood(note, btn){
  if(btn) btn.disabled = true;
  var picked = jarPick;
  apiPost('api/mood', { mood: picked, note: note }).then(function(){
    jarNoteDraft = '';
    S.jarDropFx = true;
    toast('咕咚！一颗「' + picked + '」落进罐子  +1 小爪爪', 'good');
    return refresh().then(function(){
      if(S.openSheetKind === 'jar') renderJarSheet($('#sheet'));
      setTimeout(function(){ S.jarDropFx = false; }, 1000);
    });
  }).catch(function(err){
    toast(err.message || '没投进去，再试一次', 'warn');
    if(btn) btn.disabled = false;
  });
}

/* ============================================================
   Yard rendering
   ============================================================ */
function renderHeroChips(){
  var st = S.data.settings;
  var vT = $('#chipTogetherVal');
  if(vT){
    var anniv = parseDate(st.anniversary);
    var txt = '—';
    if(anniv){
      var today = parseDate(S.data.day) || new Date();
      var days = daysBetween(anniv, today);
      txt = days >= 0 ? ('第 ' + (days + 1) + ' 天') : ('从 ' + (st.anniversary || '').slice(5) + ' 起');
    }
    if(vT.textContent !== txt) vT.textContent = txt;
  }
  var vM = $('#chipMeetVal');
  if(vM){
    var meet = parseDate(st.meetDate);
    var txt2 = '—';
    if(meet){
      var today2 = parseDate(S.data.day) || new Date();
      var diff = daysBetween(today2, meet);
      if(diff > 0) txt2 = '还有 ' + diff + ' 天';
      else if(diff === 0) txt2 = '就是今天';
      else txt2 = '见面快乐 ♥';
    }
    if(vM.textContent !== txt2) vM.textContent = txt2;
  }
  var vP = $('#chipPawsVal');
  if(vP){
    var totalPaws = (S.data.stats.a.paws || 0) + (S.data.stats.b.paws || 0);
    if(vP.textContent !== String(totalPaws)) vP.textContent = String(totalPaws);
  }
  /* 顶栏副标题：填了纪念日/见面日就显示「在一起 · 见面」那行小字，否则显示院子的称呼 */
  var hf = $('#heroFoot'), bs = $('#brandSub');
  if(hf && bs){
    var anyDate = !!(parseDate(st.anniversary) || parseDate(st.meetDate));
    if(hf.hidden === anyDate) hf.hidden = !anyDate;
    if(bs.hidden !== anyDate) bs.hidden = anyDate;
  }
}
function renderYardBoard(){
  var d = S.data;
  var qT = $('#yardQText');
  if(qT) qT.textContent = d.question.text || '';
  var qs = $('#yardQState');
  if(qs){
    var hasA = !!d.question.has.a, hasB = !!d.question.has.b;
    var qTxt;
    if(d.question.revealed) qTxt = '已一起翻开 ♥';
    else if(hasA && hasB) qTxt = '都写好啦 · 去翻开';
    else {
      var mine = (S.me === 'a') ? hasA : hasB;
      var theirs = (S.me === 'a') ? hasB : hasA;
      qTxt = (mine ? '我已写下' : '我还没写') + ' · ' + (theirs ? (nick(otherSlot(S.me)) + '已写好') : ('等' + nick(otherSlot(S.me))));
    }
    if(qs.textContent !== qTxt) qs.textContent = qTxt;
  }
  var mm = $('#yardMoodMini');
  if(mm){
    clear(mm);
    var todays = d.moods.filter(function(m){ return m.day === d.day; });
    var list = (todays.length ? todays : d.moods.slice(-6)).slice(-12);
    list.forEach(function(m){
      var i = document.createElement('i');
      i.style.background = moodColor(m.mood);
      i.title = m.mood;
      mm.appendChild(i);
    });
    var myToday = d.moods.some(function(m){ return m.day === d.day && m.by === S.me; });
    var otherToday = d.moods.some(function(m){ return m.day === d.day && m.by !== S.me; });
    var line = '还没投';
    if(myToday && otherToday) line = '今天都投了';
    else if(myToday) line = '等 TA 的一颗';
    else if(otherToday) line = '轮到你了';
    var ml = $('#yardMoodLine');
    if(ml) ml.textContent = line + ' · 共 ' + d.moods.length + ' 颗';
  }
  var yt = $('#yardTonight');
  if(yt){
    clear(yt);
    var mv = null;
    d.movies.watchlist.forEach(function(m){ if(m.id === d.movies.tonight) mv = m; });
    if(mv){
      yt.appendChild(el('b', { text: mv.title }));
      var meta = [];
      if(mv.genre) meta.push(mv.genre);
      if(mv.runtime) meta.push(mv.runtime + ' 分钟');
      yt.appendChild(el('span', { class: 'soft', text: meta.join(' · ') || '今晚就它了' }));
    } else {
      yt.appendChild(el('b', { text: '今晚还没选片' }));
    }
  }
}

/* ============================================================================
   A) Windowsill flower  ·  yard.plant.v1
   ============================================================================ */
var PLANT_THRESHOLDS = [0, 20, 45, 80, 120, 170, 230];
var PLANT_STAGES = [
  { name: '种子', diary: '种子悄悄醒了', line: '它正藏在软软的土里，等第一口甜甜的水。' },
  { name: '破土小芽', diary: '顶开泥土，冒出一点点小芽', line: '嫩嫩的小芽探出头，好奇地看这个世界。' },
  { name: '两片嫩叶', diary: '舒展开两片嫩叶', line: '两片小叶子舒展开来，风一吹就轻轻点头。' },
  { name: '抽茎绿枝', diary: '抽出了细细的绿枝', line: '细枝一节一节往上长，像在数着见面的日子。' },
  { name: '粉白花苞', diary: '枝头鼓起了粉白花苞', line: '花苞鼓鼓的，里面好像藏着一句悄悄话。' },
  { name: '初绽小花', diary: '第一朵小花悄悄开了', line: '第一朵小花开了，粉白粉白的，像你的笑。' },
  { name: '繁花满盆', diary: '繁花满盆，开成一小片花海', line: '满盆都开成了小花海，谢谢你们一起把它养大。' }
];
var PLANT_WHISPERS = [
  '今天的风很软，它说想听你讲一件小事。',
  '叶子轻轻晃了晃，像在说：我也想你。',
  '它把最饱满的一颗露珠留给你啦。',
  '嘘——它正在偷偷练习开花。',
  '它说：你们上次浇水的时候，它做了一个甜甜的梦。',
  '花盆里的土松松软软的，像晒过太阳的被子。'
];
var plantState = null;
var plantStageShown = -1;
var plantWhisperIdx = 0;
var plantBubbleTimer = 0;

function plantStageOf(dew){
  var s = 0;
  for(var i = 0; i < PLANT_THRESHOLDS.length; i++){ if(dew >= PLANT_THRESHOLDS[i]) s = i; }
  return s;
}
function plantSanitize(raw){
  var o = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  var dew = Math.floor(Number(o.dew));
  if(!isFinite(dew) || dew < 0) dew = 0;
  if(dew > 99999) dew = 99999;
  var wt = Math.floor(Number(o.waterTotal));
  if(!isFinite(wt) || wt < 0) wt = 0;
  if(wt > 99999) wt = 99999;
  var last = v3ValidDay(o.lastWaterDay) ? o.lastWaterDay : '';
  var today = todayStr();
  var created = v3ValidDay(o.created) ? o.created : today;
  if(created > today) created = today;
  var diary = [];
  if(Array.isArray(o.diary)){
    for(var i = 0; i < o.diary.length && diary.length < 40; i++){
      var d = o.diary[i];
      if(!d || typeof d !== 'object' || Array.isArray(d)) continue;
      var day = v3Clean(d.day, 16), txt = v3Clean(d.text, 60);
      if(!day || !txt) continue;
      diary.push({ day: day, text: txt });
    }
  }
  if(!diary.length) diary.push({ day: '第 1 天', text: PLANT_STAGES[plantStageOf(dew)].diary });
  return { v: 1, dew: dew, waterTotal: wt, lastWaterDay: last, created: created, diary: diary };
}
function plantLoad(){
  var r = v3ReadJSON(V3_PLANT_KEY);
  if(!r.exists || r.corrupt || !r.val || typeof r.val !== 'object' || Array.isArray(r.val)){
    plantState = plantSanitize({ created: todayStr(), diary: [] });
    v3Save(V3_PLANT_KEY, plantState);
    return;
  }
  var clean = plantSanitize(r.val);
  plantState = clean;
  try { if(JSON.stringify(r.val) !== JSON.stringify(clean)) v3Save(V3_PLANT_KEY, clean); } catch(e){}
}
function plantDayNo(){
  var c = parseDate(plantState && plantState.created), t = parseDate(todayStr());
  if(!c || !t) return 1;
  var n = daysBetween(c, t) + 1;
  return n > 0 ? n : 1;
}
function plantAddDiary(stageIdx){
  if(!plantState) return;
  var day = '第 ' + plantDayNo() + ' 天';
  var txt = PLANT_STAGES[stageIdx].diary;
  var d = plantState.diary;
  for(var i = 0; i < d.length; i++){ if(d[i].day === day && d[i].text === txt) return; }
  d.push({ day: day, text: txt });
  if(d.length > 40) plantState.diary = d.slice(-40);
}

/* ---- hand-drawn watercolor SVG pieces (viewBox 0 0 220 220) ---- */
function plLeafSvg(x, y, ang, s, grad, cls){
  return '<g transform="translate(' + x + ' ' + y + ') rotate(' + ang + ') scale(' + s + ')">' +
    '<g class="leaf ' + (cls || '') + '">' +
      '<path d="M0 0 C13 -19 38 -21 52 -5 C37 9 13 8 0 0 Z" fill="url(#' + grad + ')"/>' +
      '<path d="M5 -1 C19 -7 34 -9 46 -5" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="1.7" stroke-linecap="round"/>' +
      '<path d="M4 -1 C18 1 32 1 44 -4" fill="none" stroke="rgba(70,120,60,.25)" stroke-width="1.1" stroke-linecap="round"/>' +
    '</g>' +
  '</g>';
}
function plBudSvg(x, y, ang, s){
  return '<g transform="translate(' + x + ' ' + y + ') rotate(' + ang + ') scale(' + s + ')">' +
    '<path d="M0 0 C-4 3 -8 2 -11 -2 C-9 -6 -5 -5 0 0 Z" fill="url(#plLeafA)"/>' +
    '<path d="M0 0 C4 3 8 2 11 -2 C9 -6 5 -5 0 0 Z" fill="url(#plLeafB)"/>' +
    '<path d="M0 1 C-9 -3 -12 -16 0 -30 C12 -16 9 -3 0 1 Z" fill="url(#plBud)"/>' +
    '<path d="M-1 -2 C-4 -8 -4 -14 -1 -22" fill="none" stroke="rgba(255,255,255,.6)" stroke-width="1.6" stroke-linecap="round"/>' +
  '</g>';
}
function plFlowerSvg(x, y, s, rot, grad){
  var petals = '';
  for(var i = 0; i < 6; i++){
    var a = (rot || 0) + i * 60;
    petals += '<path d="M0 0 C-9 -8 -10 -22 0 -32 C10 -22 9 -8 0 0 Z" fill="url(#' + (grad || 'plPetal') + ')" transform="rotate(' + a + ')" opacity=".96"/>' +
      '<path d="M0 -5 L0 -25" stroke="rgba(226,140,158,.35)" stroke-width="1" transform="rotate(' + a + ')"/>';
  }
  var dots = '';
  for(var k = 0; k < 6; k++){
    var aa = k * Math.PI / 3 + 0.4;
    dots += '<circle cx="' + (Math.cos(aa) * 4.5).toFixed(2) + '" cy="' + (Math.sin(aa) * 4.5).toFixed(2) + '" r="1.05" fill="#D99A3E"/>';
  }
  return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')">' + petals +
    '<circle r="7.2" fill="url(#plCore)"/>' + dots +
    '<circle cx="-2.2" cy="-2.4" r="1.6" fill="rgba(255,255,255,.55)"/></g>';
}
function plDewSvg(x, y, s){
  s = s || 1;
  return '<g class="dew" transform="translate(' + x + ' ' + y + ') scale(' + s + ')">' +
    '<ellipse rx="3.4" ry="4.4" fill="url(#plDew)"/>' +
    '<circle cx="-1" cy="-1.5" r="1.05" fill="#fff" opacity=".9"/></g>';
}
function plSparkSvg(x, y, s, col){
  s = s || 1;
  return '<path d="M' + x + ' ' + (y - 5 * s).toFixed(1) + ' L' + (x + 1.4 * s).toFixed(1) + ' ' + (y - 1.4 * s).toFixed(1) + ' L' + (x + 5 * s).toFixed(1) + ' ' + y + ' L' + (x + 1.4 * s).toFixed(1) + ' ' + (y + 1.4 * s).toFixed(1) + ' L' + x + ' ' + (y + 5 * s).toFixed(1) + ' L' + (x - 1.4 * s).toFixed(1) + ' ' + (y + 1.4 * s).toFixed(1) + ' L' + (x - 5 * s).toFixed(1) + ' ' + y + ' L' + (x - 1.4 * s).toFixed(1) + ' ' + (y - 1.4 * s).toFixed(1) + ' Z" fill="' + (col || '#F6D488') + '" opacity=".9"/>';
}
function plantSvg(stage){
  stage = Math.max(0, Math.min(6, stage | 0));
  var defs = '<defs>' +
    '<radialGradient id="plPotG" cx="36%" cy="20%" r="88%"><stop offset="0" stop-color="#F1B792"/><stop offset=".55" stop-color="#D78E69"/><stop offset="1" stop-color="#B26A4B"/></radialGradient>' +
    '<linearGradient id="plPotRim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F4C09E"/><stop offset="1" stop-color="#CC8260"/></linearGradient>' +
    '<linearGradient id="plSoil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8B624C"/><stop offset="1" stop-color="#5E3F30"/></linearGradient>' +
    '<linearGradient id="plLeafA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#C4E3A6"/><stop offset=".55" stop-color="#8DC078"/><stop offset="1" stop-color="#629A56"/></linearGradient>' +
    '<linearGradient id="plLeafB" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D6EDB9"/><stop offset=".6" stop-color="#9CCD85"/><stop offset="1" stop-color="#6DA35D"/></linearGradient>' +
    '<linearGradient id="plStem" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#6D9959"/><stop offset="1" stop-color="#9CC682"/></linearGradient>' +
    '<radialGradient id="plPetal" cx="50%" cy="36%" r="72%"><stop offset="0" stop-color="#FFFDFA"/><stop offset=".5" stop-color="#FCE0E4"/><stop offset="1" stop-color="#F2B0BE"/></radialGradient>' +
    '<radialGradient id="plPetal2" cx="50%" cy="36%" r="72%"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".5" stop-color="#FFEAE2"/><stop offset="1" stop-color="#F6B9C0"/></radialGradient>' +
    '<radialGradient id="plBud" cx="42%" cy="26%" r="84%"><stop offset="0" stop-color="#FFF7F3"/><stop offset=".55" stop-color="#F9CCD3"/><stop offset="1" stop-color="#E68FA2"/></radialGradient>' +
    '<radialGradient id="plCore" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="#FFE8A8"/><stop offset=".6" stop-color="#F4C466"/><stop offset="1" stop-color="#D99A3E"/></radialGradient>' +
    '<radialGradient id="plDew" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".45" stop-color="#DFF3F4"/><stop offset="1" stop-color="#9CC8D4"/></radialGradient>' +
  '</defs>';
  var pot =
    '<ellipse cx="110" cy="209" rx="60" ry="6.5" fill="rgba(150,90,80,.16)"/>' +
    '<path d="M74 163 H146 L139 202 Q138 208 131 208 H89 Q82 208 81 202 Z" fill="url(#plPotG)"/>' +
    '<path d="M75.6 170 H144.4 L143.4 177 H76.6 Z" fill="rgba(255,240,225,.16)"/>' +
    '<ellipse cx="89" cy="186" rx="6.5" ry="15" fill="rgba(255,244,232,.30)" transform="rotate(-6 89 186)"/>' +
    '<path d="M110 180.5 c-4 0 -7.2 3 -7.2 6.5 0 4 4.9 7.3 7.2 8.8 2.3 -1.5 7.2 -4.8 7.2 -8.8 0 -3.5 -3.2 -6.5 -7.2 -6.5z" fill="#FFF3E6" opacity=".88"/>' +
    '<path d="M101.5 199 q8.5 3.6 17 0" stroke="#FFF3E6" stroke-width="1.5" fill="none" opacity=".72" stroke-linecap="round"/>' +
    '<rect x="64" y="149" width="92" height="17" rx="8.5" fill="url(#plPotRim)"/>' +
    '<rect x="67" y="150.4" width="86" height="5" rx="2.5" fill="rgba(255,247,236,.5)"/>' +
    '<ellipse cx="110" cy="152" rx="39" ry="7.2" fill="url(#plSoil)"/>' +
    '<ellipse cx="110" cy="150.8" rx="34" ry="5.4" fill="#7A5240"/>' +
    '<circle cx="96" cy="151" r="1.2" fill="rgba(255,220,190,.22)"/><circle cx="122" cy="149.4" r="1.5" fill="rgba(255,220,190,.18)"/><circle cx="108" cy="148.4" r="1" fill="rgba(255,220,190,.2)"/>';

  var inner = '';
  if(stage === 0){
    inner =
      '<ellipse cx="110" cy="146.6" rx="8" ry="5.2" fill="#B98A5C" transform="rotate(-16 110 146.6)"/>' +
      '<ellipse cx="107.4" cy="145.2" rx="3.1" ry="1.6" fill="rgba(255,240,220,.62)" transform="rotate(-16 107.4 145.2)"/>' +
      '<path d="M95 150.5 q6 -3.4 11 -.4" stroke="#4F3427" stroke-width="1.3" fill="none" stroke-linecap="round" opacity=".55"/>' +
      plSparkSvg(129, 137, .8, '#F2C777') + plSparkSvg(92, 134, .6, '#F6D488') + plSparkSvg(135, 150, .45, '#F6D488');
  } else if(stage === 1){
    inner =
      '<path d="M110 150 C110 144 111 138 110 132" stroke="url(#plStem)" stroke-width="3.4" fill="none" stroke-linecap="round"/>' +
      plLeafSvg(110, 133, 198, .42, 'plLeafA', 'leaf-a') +
      plLeafSvg(110, 133, -18, .42, 'plLeafB', 'leaf-b') +
      '<circle cx="110" cy="131" r="2" fill="#B5D69B"/>';
  } else if(stage === 2){
    inner =
      '<path d="M110 150 C108.6 137 111.4 124 110 110" stroke="url(#plStem)" stroke-width="3.8" fill="none" stroke-linecap="round"/>' +
      plLeafSvg(110, 128, 197, .72, 'plLeafA', 'leaf-a') +
      plLeafSvg(110, 120, -19, .72, 'plLeafB', 'leaf-b') +
      '<path d="M110 110 C110 106 109.4 103.6 110 101" stroke="url(#plStem)" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
      '<circle cx="110" cy="100" r="2.4" fill="#A9D28E"/>' +
      plDewSvg(96, 121, .8);
  } else if(stage === 3){
    inner =
      '<path d="M110 150 C107.6 132 112.4 108 110 82" stroke="url(#plStem)" stroke-width="4" fill="none" stroke-linecap="round"/>' +
      '<path d="M110 106 C117 101 124 97 131 94" stroke="url(#plStem)" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
      plLeafSvg(110, 136, 196, .78, 'plLeafA', 'leaf-a') +
      plLeafSvg(110, 127, -20, .8, 'plLeafB', 'leaf-b') +
      plLeafSvg(110, 112, 203, .66, 'plLeafB', 'leaf-b') +
      plLeafSvg(110, 98, -28, .6, 'plLeafA', 'leaf-a') +
      plLeafSvg(128, 96, -44, .52, 'plLeafA', 'leaf-a') +
      plLeafSvg(110, 83, 218, .46, 'plLeafA', 'leaf-a') +
      plLeafSvg(110, 83, -38, .46, 'plLeafB', 'leaf-b') +
      plDewSvg(96, 130, .85);
  } else if(stage === 4){
    inner =
      '<path d="M110 150 C107.6 130 112.4 104 110 80" stroke="url(#plStem)" stroke-width="4" fill="none" stroke-linecap="round"/>' +
      '<path d="M110 104 C102 100 97 96 93 92" stroke="url(#plStem)" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
      '<path d="M110 108 C117 103 124 98 130 95" stroke="url(#plStem)" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
      plLeafSvg(110, 138, 196, .8, 'plLeafA', 'leaf-a') +
      plLeafSvg(110, 128, -20, .82, 'plLeafB', 'leaf-b') +
      plLeafSvg(110, 114, 204, .68, 'plLeafB', 'leaf-b') +
      plLeafSvg(110, 100, -30, .6, 'plLeafA', 'leaf-a') +
      plLeafSvg(127, 97, -46, .54, 'plLeafA', 'leaf-a') +
      plLeafSvg(95, 94, 224, .5, 'plLeafB', 'leaf-b') +
      plLeafSvg(110, 84, 220, .44, 'plLeafA', 'leaf-a') +
      plLeafSvg(110, 84, -40, .44, 'plLeafB', 'leaf-b') +
      plBudSvg(110, 80, 0, .95) + plBudSvg(131, 94, 40, .72) + plBudSvg(92, 91, -38, .68) +
      plDewSvg(95, 131, .9) + plSparkSvg(150, 66, .7, '#F2C777');
  } else if(stage === 5){
    inner =
      '<path d="M110 150 C107.6 130 112.4 102 110 82" stroke="url(#plStem)" stroke-width="4.2" fill="none" stroke-linecap="round"/>' +
      '<path d="M110 108 C102 103 96 99 91 94" stroke="url(#plStem)" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
      '<path d="M110 110 C118 104 125 99 131 96" stroke="url(#plStem)" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
      plLeafSvg(110, 140, 194, .82, 'plLeafA', 'leaf-a') +
      plLeafSvg(110, 130, -22, .84, 'plLeafB', 'leaf-b') +
      plLeafSvg(110, 116, 205, .7, 'plLeafB', 'leaf-b') +
      plLeafSvg(110, 101, -32, .62, 'plLeafA', 'leaf-a') +
      plLeafSvg(126, 99, -48, .56, 'plLeafA', 'leaf-a') +
      plLeafSvg(96, 96, 226, .52, 'plLeafB', 'leaf-b') +
      plLeafSvg(110, 86, 222, .46, 'plLeafA', 'leaf-a') +
      plLeafSvg(110, 86, -42, .46, 'plLeafB', 'leaf-b') +
      plFlowerSvg(110, 82, 1.0, 8, 'plPetal') +
      plBudSvg(131, 96, 42, .78) + plBudSvg(91, 94, -40, .7) +
      plDewSvg(95, 132, .9) + plSparkSvg(152, 62, .8, '#F2C777') + plSparkSvg(76, 78, .55, '#F6D488');
  } else {
    inner =
      '<path d="M110 150 C107.6 130 112.4 102 110 84" stroke="url(#plStem)" stroke-width="4.4" fill="none" stroke-linecap="round"/>' +
      '<path d="M110 108 C102 103 96 100 91 97" stroke="url(#plStem)" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
      '<path d="M110 110 C118 104 125 100 131 98" stroke="url(#plStem)" stroke-width="2.8" fill="none" stroke-linecap="round"/>' +
      '<path d="M110 123 C117 122 125 123 130 126" stroke="url(#plStem)" stroke-width="2.2" fill="none" stroke-linecap="round"/>' +
      '<path d="M110 127 C104 128 98 130 94 133" stroke="url(#plStem)" stroke-width="2.2" fill="none" stroke-linecap="round"/>' +
      plLeafSvg(110, 140, 194, .84, 'plLeafA', 'leaf-a') +
      plLeafSvg(110, 131, -22, .86, 'plLeafB', 'leaf-b') +
      plLeafSvg(110, 118, 206, .72, 'plLeafB', 'leaf-b') +
      plLeafSvg(110, 103, -32, .64, 'plLeafA', 'leaf-a') +
      plLeafSvg(125, 101, -48, .58, 'plLeafA', 'leaf-a') +
      plLeafSvg(97, 99, 228, .56, 'plLeafB', 'leaf-b') +
      plLeafSvg(110, 88, 224, .48, 'plLeafA', 'leaf-a') +
      plLeafSvg(110, 88, -42, .48, 'plLeafB', 'leaf-b') +
      plFlowerSvg(110, 84, 1.08, 6, 'plPetal') +
      plFlowerSvg(131, 98, .82, 24, 'plPetal2') +
      plFlowerSvg(91, 97, .84, 40, 'plPetal2') +
      plFlowerSvg(130, 126, .58, 30, 'plPetal2') +
      plFlowerSvg(94, 133, .54, 12, 'plPetal') +
      plBudSvg(120, 78, 32, .5) +
      plDewSvg(95, 133, .9) +
      plSparkSvg(154, 60, .85, '#F2C777') + plSparkSvg(72, 76, .6, '#F6D488') + plSparkSvg(158, 122, .55, '#F6D488');
  }
  return '<svg class="plant-svg" viewBox="0 0 220 220" role="img" aria-label="窗台上的小花，现在是' + PLANT_STAGES[stage].name + '">' +
    defs + pot + '<g class="plant-sway">' + inner + '</g></svg>';
}

function updatePlantWeather(){
  var card = $('#plantCard'); if(!card) return;
  var w = (typeof S !== 'undefined' && S && S.rain) ? 'rain' : ((typeof S !== 'undefined' && S && S.scene) || 'noon');
  if(card.getAttribute('data-weather') !== w) card.setAttribute('data-weather', w);
}
function plantDropFx(){
  var box = $('#plantDrops'); if(!box) return;
  clear(box);
  for(var i = 0; i < 6; i++){
    var d = document.createElement('i');
    d.className = 'plant-drop';
    d.style.left = (18 + Math.random() * 62).toFixed(0) + '%';
    var sz = 0.75 + Math.random() * 0.55;
    d.style.width = (9 * sz).toFixed(1) + 'px';
    d.style.height = (13 * sz).toFixed(1) + 'px';
    d.style.animationDelay = (i * 0.07 + Math.random() * 0.08).toFixed(2) + 's';
    box.appendChild(d);
  }
  setTimeout(function(){ if(box){ clear(box); } }, 1500);
}
function plantStageUpFx(){
  var art = $('#plantArt'); if(!art) return;
  art.classList.remove('stage-up');
  void art.offsetWidth;
  art.classList.add('stage-up');
  setTimeout(function(){ art.classList.remove('stage-up'); }, 950);
}
function plantWhisper(){
  var b = $('#plantBubble'); if(!b) return;
  var line = PLANT_WHISPERS[plantWhisperIdx % PLANT_WHISPERS.length];
  plantWhisperIdx++;
  b.textContent = '小花说：' + line;
  b.classList.remove('show');
  void b.offsetWidth;
  b.classList.add('show');
  if(plantBubbleTimer) clearTimeout(plantBubbleTimer);
  plantBubbleTimer = setTimeout(function(){ b.classList.remove('show'); }, 4200);
}
function plantWater(){
  if(!plantState) return;
  var today = todayStr();
  if(plantState.lastWaterDay === today){ plantWhisper(); return; }
  var before = plantStageOf(plantState.dew);
  plantState.lastWaterDay = today;
  plantState.waterTotal = Math.min(99999, (plantState.waterTotal || 0) + 1);
  plantState.dew = Math.min(99999, Math.max(0, plantState.dew || 0) + 10);
  var after = plantStageOf(plantState.dew);
  if(after > before) plantAddDiary(after);
  v3Save(V3_PLANT_KEY, plantState);
  try { cloudPush('plant', plantState); } catch(e){}
  plantDropFx();
  renderPlant();
  if(after > before){
    plantStageUpFx();
    toast('窗台小花长大了：' + PLANT_STAGES[after].name, 'good');
  } else {
    toast('小花喝饱水啦 · 露珠 +10', 'good');
  }
}
function dewReward(what){
  if(!plantState) return;
  var before = plantStageOf(plantState.dew);
  plantState.dew = Math.min(99999, Math.max(0, plantState.dew || 0) + 5);
  var after = plantStageOf(plantState.dew);
  if(after > before) plantAddDiary(after);
  v3Save(V3_PLANT_KEY, plantState);
  try { cloudPush('plant', plantState); } catch(e){}
  renderPlant();
  try { toast('窗台小花 +5 露珠 · ' + (what || '谢谢你们陪它'), 'good'); } catch(e){}
  if(after > before){
    plantStageUpFx();
    setTimeout(function(){ try { toast('窗台小花长大了：' + PLANT_STAGES[after].name, 'good'); } catch(e){} }, 420);
  }
}
function renderPlant(){
  if(!plantState) return;
  var card = $('#plantCard'); if(!card) return;
  updatePlantWeather();
  var stage = plantStageOf(plantState.dew);
  var nameEl = $('#plantStageName'); if(nameEl) nameEl.textContent = PLANT_STAGES[stage].name;
  var dewEl = $('#plantDew'); if(dewEl){ var b = dewEl.querySelector('b'); if(b) b.textContent = String(plantState.dew); }
  var lineEl = $('#plantLine'); if(lineEl) lineEl.textContent = PLANT_STAGES[stage].line;
  var lo = PLANT_THRESHOLDS[stage], hi = PLANT_THRESHOLDS[stage + 1];
  var pct = (hi === undefined) ? 100 : Math.max(0, Math.min(100, Math.round((plantState.dew - lo) / (hi - lo) * 100)));
  var bar = $('#plantBar'); if(bar) bar.style.transform = 'scaleX(' + (pct / 100) + ')';
  var wrap = $('#plantBarWrap'); if(wrap) wrap.setAttribute('aria-valuenow', String(pct));
  var lbl = $('#plantBarLabel');
  if(lbl) lbl.textContent = (hi === undefined) ? '满盆繁花啦' : ('再攒 ' + Math.max(0, hi - plantState.dew) + ' 露珠就长成「' + PLANT_STAGES[stage + 1].name + '」');
  var pc = $('#plantPct'); if(pc) pc.textContent = pct + '%';
  var btn = $('#plantWaterBtn');
  if(btn){
    var done = (plantState.lastWaterDay === todayStr());
    if(btn._done !== done){
      btn._done = done;
      btn.classList.toggle('done', done);
      btn.innerHTML = done
        ? '<svg class="ic" aria-hidden="true" style="width:16px;height:16px"><use href="#ic-check"></use></svg>今天喝饱啦'
        : '浇一次水 <span>+10 露珠</span>';
    }
  }
  var dl = $('#plantDiary');
  if(dl){
    var dsig = JSON.stringify(plantState.diary.slice(-4)) + '|' + plantState.diary.length;
    if(dl._sig !== dsig){
      dl._sig = dsig;
      clear(dl);
      var entries = plantState.diary.slice(-4);
      entries.forEach(function(en){
        var row = el('div', { class: 'plant-diary-item' });
        row.appendChild(el('i'));
        row.appendChild(el('b', { text: en.day }));
        row.appendChild(document.createTextNode('· ' + en.text));
        dl.appendChild(row);
      });
      if(plantState.diary.length > 4){
        dl.appendChild(el('div', { class: 'plant-diary-more', text: '更早还有 ' + (plantState.diary.length - 4) + ' 条' }));
      }
    }
  }
  if(plantStageShown !== stage){
    var host = $('#plantSvgHost');
    if(host){ host.innerHTML = plantSvg(stage); }
    plantStageShown = stage;
  }
}
/* ============================================================================
   F) 孔明灯 · 夜空许愿（yard.lanterns.v1）—— 融入庭院主画面，不新增页面
   ============================================================================ */
var LANTERN_KEY = 'yard.lanterns.v1';
var LANTERN_TEXT_MAX = 60;
var LANTERN_STORE_MAX = 40;
var lanternLaunchAt = 0;

function lanternCleanText(v){
  if(v === null || v === undefined) return '';
  var s = String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ');
  s = s.replace(/[\s\u00A0]+/g, ' ').trim();
  if(s.length > LANTERN_TEXT_MAX) s = v3Slice(s, LANTERN_TEXT_MAX);
  return s;
}
function lanternDayOf(t){
  var d = new Date(typeof t === 'number' ? t : Date.parse(t));
  if(isNaN(d.getTime())) return '';
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function lanternSanitizeItem(o, i){
  if(!o || typeof o !== 'object' || Array.isArray(o)) return null;
  var text = lanternCleanText(o.text);
  if(!text) return null;
  var color = (o.color === 'peach' || o.color === 'moon' || o.color === 'warm') ? o.color : 'warm';
  var t = Number(o.t);
  if(!isFinite(t) || t <= 0 || t > Date.now() + 86400000) t = Date.now();
  var id = (typeof o.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(o.id)) ? o.id : ('l' + Math.floor(t).toString(36) + '_' + i);
  return { id: id, text: text, color: color, t: t };
}
function loadLanterns(){
  var r = v3ReadJSON(LANTERN_KEY);
  if(!r.exists) return [];
  if(r.corrupt || !Array.isArray(r.val)){
    /* 投毒自愈：畸形 JSON / 错类型 → 归零重写为 [] */
    saveLanterns([]);
    return [];
  }
  var out = [], seen = {};
  for(var i = 0; i < r.val.length && out.length < LANTERN_STORE_MAX; i++){
    var it = lanternSanitizeItem(r.val[i], i);
    if(!it || seen[it.id]) continue;
    seen[it.id] = 1;
    out.push(it);
  }
  try { if(JSON.stringify(out) !== JSON.stringify(r.val)) saveLanterns(out); } catch(e){}
  return out;
}
function saveLanterns(list){
  var keep = list.slice(-LANTERN_STORE_MAX);
  var ok = v3Save(LANTERN_KEY, keep);
  try { cloudPush('lanterns', keep); } catch(e){}
  return ok;
}
function renderLanternCount(){
  var n = loadLanterns().length;
  var elC = $('#lanternCount');
  if(elC) elC.textContent = n > 0 ? String(n) : '';
  var btn = $('#lanternBtn');
  if(btn) btn.setAttribute('aria-label', n > 0 ? ('放一盏孔明灯，夜空里已有 ' + n + ' 盏心愿') : '放一盏孔明灯，写下今晚的心愿');
}
/* 八音盒五声音阶：温柔轻盈的叮咚（Web Audio，无外部音频；被静音/策略拦截时零报错） */
function playLanternChime(){
  try {
    var AC = window.AudioContext || window.webkitAudioContext;
    if(!AC) return;
    var ctx = new AC();
    if(ctx.state === 'suspended' && ctx.resume){ try { ctx.resume(); } catch(eR){} }
    var notes = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.5];
    var t0 = ctx.currentTime + 0.02;
    notes.forEach(function(freq, i){
      var osc = ctx.createOscillator();
      var osc2 = ctx.createOscillator();
      var g = ctx.createGain();
      var g2 = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = freq;
      osc2.type = 'triangle'; osc2.frequency.value = freq * 2.002;
      g2.gain.value = 0.10;
      var st = t0 + i * 0.115;
      g.gain.setValueAtTime(0.0001, st);
      g.gain.exponentialRampToValueAtTime(0.20 - i * 0.022, st + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.85 + i * 0.05);
      osc.connect(g); osc2.connect(g2); g2.connect(g); g.connect(ctx.destination);
      osc.start(st); osc2.start(st);
      osc.stop(st + 1.0 + i * 0.05); osc2.stop(st + 1.0 + i * 0.05);
    });
    setTimeout(function(){ try { ctx.close(); } catch(eC){} }, 2300);
  } catch(e){ /* 静音或被策略拦截：不影响放飞 */ }
}
function launchLantern(text, color){
  var clean = lanternCleanText(text);
  if(!clean){ toast('先写一句今晚的心愿吧'); return null; }
  var now = Date.now();
  if(now - lanternLaunchAt < 700) return null; /* 连点防抖，不叠爆 */
  lanternLaunchAt = now;
  var list = loadLanterns();
  var wasEmpty = list.length === 0;
  var today = todayStr();
  var firstToday = !list.some(function(l){ return lanternDayOf(l.t) === today; });
  var item = {
    id: 'l' + now.toString(36) + Math.floor(Math.random() * 1679616).toString(36),
    text: clean,
    color: (color === 'peach' || color === 'moon') ? color : 'warm',
    t: now
  };
  list.push(item);
  saveLanterns(list);
  FX.launchLantern(item);
  renderLanternCount();
  playLanternChime();
  /* v6 同频：让另一头的夜空也飘起同一盏灯 */
  if(S.syncSend) S.syncSend('lantern', { text: item.text, color: item.color });
  if(wasEmpty || firstToday){
    setTimeout(function(){ try { dewReward('今晚放了一盏孔明灯'); } catch(e){} }, 1100);
  }
  return item;
}
function openLanternSheet(){
  var pickedColor = 'warm';
  openSheet(function(root){
    root.appendChild(sheetHeader('放一盏孔明灯'));
    var ta = el('textarea', { maxlength: String(LANTERN_TEXT_MAX), placeholder:'比如：想和你一起看月亮', style:'min-height:92px;font-family:var(--font-display);font-size:15px;line-height:1.75;margin-top:10px' });
    root.appendChild(ta);
    var counter = el('div', { class:'lantern-counter', text:'0 / ' + LANTERN_TEXT_MAX });
    root.appendChild(counter);
    ta.addEventListener('input', function(){
      if(ta.value.length > LANTERN_TEXT_MAX) ta.value = ta.value.slice(0, LANTERN_TEXT_MAX);
      counter.textContent = ta.value.length + ' / ' + LANTERN_TEXT_MAX;
    });
    root.appendChild(el('div', { class:'lantern-color-label', text:'挑一盏灯色' }));
    var sw = el('div', { class:'lantern-colors', role:'group', 'aria-label':'孔明灯颜色' });
    var colorBtns = [];
    [['warm', '暖杏'], ['peach', '桃粉'], ['moon', '月白']].forEach(function(c){
      var b = el('button', { type:'button', class:'lantern-color', 'data-color': c[0], 'aria-pressed': c[0] === pickedColor ? 'true' : 'false' }, [
        el('i', { class: 'lantern-swatch sw-' + c[0] }),
        el('span', { text: c[1] })
      ]);
      b.addEventListener('click', function(){
        pickedColor = c[0];
        colorBtns.forEach(function(x){ x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      });
      if(c[0] === pickedColor) b.classList.add('on');
      colorBtns.push(b);
      sw.appendChild(b);
    });
    root.appendChild(sw);
    var fireBtn = el('button', { type:'button', class:'btn wide', style:'margin-top:14px', text:'点燃放飞' });
    fireBtn.addEventListener('click', function(){
      if(fireBtn.disabled) return;
      var item = launchLantern(ta.value, pickedColor);
      if(!item) return;
      fireBtn.disabled = true;
      closeSheet();
      toast('孔明灯升起来啦', 'good');
    });
    root.appendChild(fireBtn);
    /* v6：点燃后顺便塞进信封，发给另一头的 TA 看 */
    var shareAfter = el('button', { type:'button', class:'btn ghost wide', style:'margin-top:8px', text:'点燃 · 发给 TA 看' });
    shareAfter.addEventListener('click', function(){
      if(shareAfter.disabled) return;
      var item = launchLantern(ta.value, pickedColor);
      if(!item) return;
      shareAfter.disabled = true;
      closeSheet();
      toast('孔明灯升起来啦', 'good');
      if(S.shareGift) S.shareGift('lantern', { text: item.text, color: item.color });
    });
    root.appendChild(shareAfter);
    root.appendChild(el('p', { class:'soft tiny', style:'margin-top:8px;text-align:center', text:'点灯笼可回看心愿' }));
  }, { kind: 'lantern' });
}
function openLanternWish(l){
  var item = null;
  loadLanterns().forEach(function(x){ if(x.id === l.id) item = x; });
  if(!item) item = { id: l.id, text: l.text, color: l.color, t: l.t };
  var pal = LANTERN_PALETTE[item.color] || LANTERN_PALETTE.warm;
  var d = new Date(item.t);
  var dstr = (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  openSheet(function(root){
    root.appendChild(sheetHeader('夜空里的小灯笼'));
    var tag = el('div', { class:'lantern-tag' });
    var ico = el('span', { class:'lantern-tag-icon sw-' + item.color });
    ico.innerHTML = '<svg viewBox="0 0 40 56" aria-hidden="true"><path d="M13 7c0-2.4 3-4.2 7-4.2s7 1.8 7 4.2" fill="none" stroke="rgba(150,74,48,.45)" stroke-width="1.6" stroke-linecap="round"/><path d="M11 8C8.6 17 7.2 24 9.4 32.4 10.3 36 15.2 38.6 20 38.6s9.7-2.6 10.6-6.2C32.8 24 31.4 17 29 8c-1.6-2.4-5.2-3.6-9-3.6S12.6 5.6 11 8z" fill="currentColor" opacity=".92"/><ellipse cx="20" cy="27" rx="6" ry="8" fill="rgba(255,247,220,.75)"/><ellipse cx="20" cy="39" rx="4.6" ry="1.4" fill="rgba(255,238,196,.9)"/></svg>';
    var txt = el('p', { class:'lantern-tag-text' });
    txt.textContent = item.text;
    var meta = el('div', { class:'lantern-tag-meta', text: (pal.name || '暖杏') + ' · ' + dstr });
    tag.appendChild(ico);
    tag.appendChild(el('div', { class:'lantern-tag-body' }, [txt, meta]));
    root.appendChild(tag);
    root.appendChild(el('p', { class:'soft tiny', style:'text-align:center;margin-top:10px', text:'心愿被好好收着' }));
    var row = el('div', { class:'row', style:'margin-top:14px;justify-content:center' }, []);
    var closeB = el('button', { type:'button', class:'btn ghost', text:'收好', onclick: closeSheet });
    var delB = el('button', { type:'button', class:'btn', text:'收回这盏灯' });
    delB.addEventListener('click', function(){
      var list = loadLanterns().filter(function(x){ return x.id !== item.id; });
      saveLanterns(list);
      FX.removeLantern(item.id);
      renderLanternCount();
      closeSheet();
      toast('灯笼飘远了，心愿收好啦');
    });
    var shareB = el('button', { type: 'button', class: 'btn ghost', text: '发给 TA 看' });
    shareB.addEventListener('click', function(){
      if(S.shareGift) S.shareGift('lantern', { text: item.text, color: item.color });
      else toast('信封还没准备好，稍后再试一次', 'warn');
    });
    row.appendChild(closeB);
    row.appendChild(shareB);
    row.appendChild(delB);
    root.appendChild(row);
  }, { kind: 'lantern-wish' });
}
function setupLantern(){
  var btn = $('#lanternBtn');
  if(btn) btn.addEventListener('click', openLanternSheet);
  FX.setLanterns(loadLanterns());
  renderLanternCount();
  var stage = stageEl();
  if(stage){
    stage.addEventListener('click', function(e){
      if(e.target.closest && e.target.closest('button')) return; /* 热点 / 门牌 / 场景按钮各有自己的事 */
      var r = stage.getBoundingClientRect();
      var hit = FX.hitLantern(e.clientX - r.left, e.clientY - r.top);
      if(hit) openLanternWish(hit);
    });
  }
}


/* 绑窗台小花：点「浇一次水」+10 露珠 */
function setupPlant(){
  var card = $('#plantCard');
  if(card) card.addEventListener('click', function(e){
    var b = e.target.closest ? e.target.closest('[data-act="water"]') : null;
    if(!b) return;
    try { plantWater(); } catch(err){}
  });
}

/* ============================================================================
   v9 云端同步 hook：收到远端值 → 写本机存储 + 无感刷新
   ============================================================================ */
function lanternsApplyCloud(val, meta){
  if(!Array.isArray(val)) return true;
  var list = [], seen = {}, i;
  for(i = 0; i < val.length && list.length < LANTERN_STORE_MAX; i++){
    var it = lanternSanitizeItem(val[i], i);
    if(it && !seen[it.id]){ seen[it.id] = 1; list.push(it); }
  }
  var prev = [];
  try { var praw = localStorage.getItem(LANTERN_KEY); var pj = praw ? JSON.parse(praw) : []; if(Array.isArray(pj)) prev = pj; } catch(e){ prev = []; }
  var incoming = '', prevStr = '';
  try { incoming = JSON.stringify(list); prevStr = JSON.stringify(prev); } catch(e){ return true; }
  if(incoming === prevStr) return true;
  try { v3Save(LANTERN_KEY, list); } catch(e){}
  try { FX.setLanterns(list); } catch(e){}
  try { renderLanternCount(); } catch(e){}
  if(!meta.silent){
    var seenIds = {};
    prev.forEach(function(x){ seenIds[x.id] = 1; });
    var added = null;
    for(var k = list.length - 1; k >= 0; k--){ if(!seenIds[list[k].id]){ added = list[k]; break; } }
    if(added && meta.updated_by && meta.updated_by !== S.me){
      try { toast(nick(meta.updated_by) + ' 在夜空里放了一盏孔明灯 · ' + added.text, 'good'); } catch(e){}
      try { playLanternChime(); } catch(e){}
    }
  }
  return true;
}
function plantApplyCloud(val, meta){
  if(!val || typeof val !== 'object' || Array.isArray(val)) return true;
  var clean = plantSanitize(val);
  var incoming = '', prev = '';
  try { incoming = JSON.stringify(clean); prev = JSON.stringify(plantState); } catch(e){ return true; }
  if(incoming === prev) return true;
  var beforeDew = (plantState && isFinite(plantState.dew)) ? plantState.dew : 0;
  var beforeStage = plantStageOf(beforeDew);
  plantState = clean;
  try { v3Save(V3_PLANT_KEY, plantState); } catch(e){}
  try { renderPlant(); } catch(e){}
  var afterStage = plantStageOf(plantState.dew);
  if(!meta.silent && afterStage > beforeStage){
    try { toast('窗台小花被 TA 浇到啦，长成了：' + PLANT_STAGES[afterStage].name, 'good'); } catch(e){}
  }
  return true;
}
function planeApplyCloud(val, meta){
  if(!Array.isArray(val)) return true;
  var clean = [], i;
  for(i = 0; i < val.length && clean.length < 30; i++){
    var it = val[i];
    if(!it || typeof it !== 'object' || Array.isArray(it)) continue;
    var text = v3Slice(String(it.text || '').trim(), 24);
    if(!text) continue;
    var t = Number(it.t);
    if(!isFinite(t) || t <= 0) t = Date.now();
    clean.push({ text: text, t: Math.floor(t) });
  }
  var prev = loadPlanes();
  function sig(a){ return a.map(function(x){ return x.t + '|' + x.text; }).join('\n'); }
  if(sig(prev) === sig(clean)) return true;
  var seen = {};
  prev.forEach(function(x){ seen[x.t + '|' + x.text] = 1; });
  var fresh = clean.filter(function(x){ return !seen[x.t + '|' + x.text]; });
  try { localStorage.setItem(PLANE_KEY, JSON.stringify(clean.slice(-30))); } catch(e){}
  if(!meta.silent){
    fresh.slice(-3).forEach(function(x){
      if(S.view === 'yard'){ try { launchPlane(x.text, { remote: true }); } catch(e){} }
      else toast('接到一封纸飞机 · ' + x.text + ' ♥', 'good');
    });
  }
  return true;
}

export {
  sceneFromHour, artKey, stageEl, applyScene, layoutStage, onStageResize, setupScene, sceneToPx, petPoke, syncStageMusic, renderSpotExtras, loadPlanes, savePlane, launchPlane, openPlaneSheet, setupPlane, beadPositions, renderJar, jarSvgString, openJarSheet, renderJarSheet, submitMood, renderHeroChips, renderYardBoard, plantStageOf, plantSanitize, plantLoad, plantDayNo, plantAddDiary, plLeafSvg, plBudSvg, plFlowerSvg, plDewSvg, plSparkSvg, plantSvg, updatePlantWeather, plantDropFx, plantStageUpFx, plantWhisper, plantWater, dewReward, renderPlant, lanternCleanText, lanternDayOf, lanternSanitizeItem, loadLanterns, saveLanterns, renderLanternCount, playLanternChime, launchLantern, openLanternSheet, openLanternWish, setupLantern, lanternsApplyCloud, plantApplyCloud, planeApplyCloud, ART, SPOTS, NIGHT_BULBS, RIPPLE_SPOTS, LANTERN_SLOTS, LANTERN_PALETTE, FX, PET_LINES, petBubbleTimer, PLANE_LINES, PLANE_KEY, jarPick, jarNoteDraft, PLANT_THRESHOLDS, PLANT_STAGES, PLANT_WHISPERS, plantState, plantStageShown, plantWhisperIdx, plantBubbleTimer, LANTERN_KEY, LANTERN_TEXT_MAX, LANTERN_STORE_MAX, lanternLaunchAt
};
