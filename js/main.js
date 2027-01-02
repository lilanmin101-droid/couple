/* ============================================================================
   main.js · 应用入口
   职责：启动 boot、五大视图路由 setView（切走即暂停后台动画）、全局重绘 renderAll、
        跨模块联动（露珠 +5、手账分类、盲选/刮刮乐）。
   ============================================================================ */
import {
  $, $$, S, closeSheet, defaultData, refresh, renderBrand, renderMoon, setupCoreV2
} from './core.js';
import {
  FX, layoutStage, openJarSheet, petPoke, renderHeroChips, renderJar, renderYardBoard,
  renderPlant, renderSpotExtras, setupScene, plantLoad,
  lanternsApplyCloud, plantApplyCloud, planeApplyCloud
} from './yard.js';
import {
  LB_applyLocalState, LB_get, LB_post, bootBackendExtras, probeBackend, startLocal
} from './local.js';
import {
  applyCinemaLights, flushDanmaku, pauseScreening, renderScreening, setupCinemaV2,
  setupScreening, tickSync, watchApplyCloud
} from './cinema.js';
import {
  pauseBreath, renderNowPlaying, renderSongNotes, renderSongs, resumeBreath,
  setupMusic, setupMusicSleep, queueApplyCloud, notesApplyCloud
} from './music.js';
import {
  closeGame, pauseGameLoops, renderForfeitCount, renderMemoryBoard, renderMinerBoard,
  renderPictionary, renderRank, resumeGameLoops, setupArcade, setupForfeit,
  syncGomokuFromState
} from './games.js';
import {
  applyJournalTab, journalTab, renderJournal, scratchOnShow, setupJournal,
  sealApplyCloud, scratchApplyCloud, polaApplyCloud
} from './journal.js';
import { blindLoad, renderBlind, blindApplyCloud } from './games-blind.js';
import { setupSync, syncUI } from './sync.js';
import { cloudRegister, cloudInit, setupCloudDebug } from './cloud.js';

/* ============================================================
   Navigation + global events
   ============================================================ */
function setView(name){
  if(!name) return;
  var known = ['yard', 'screening', 'music', 'arcade', 'mailbox'];
  if(known.indexOf(name) < 0) return;
  var prev = S.view;
  if(name !== 'screening' && S.cinemaLights){ S.cinemaLights = false; try { applyCinemaLights(); } catch(e){} }
  /* 切离旧视图：立刻暂停后台 rAF / 计时器 / 飘完的节点，绝不让五个页面一起烧 GPU */
  if(prev === 'yard' && name !== 'yard'){ try { FX.setActive(false); } catch(e){} }
  if(prev === 'screening' && name !== 'screening'){ try { pauseScreening(); } catch(e){} }
  if(prev === 'music' && name !== 'music'){ try { pauseBreath(); } catch(e){} }
  if(prev === 'arcade' && name !== 'arcade'){ try { pauseGameLoops(); } catch(e){} }
  S.view = name;
  $$('.view').forEach(function(v){
    var hide = (v.id !== 'view-' + name);
    if(v.hidden !== hide) v.hidden = hide;
  });
  $$('#dock button').forEach(function(b){
    if(b.getAttribute('data-nav') === name) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  try { window.scrollTo(0, 0); } catch(e){}
  if(name === 'yard'){ layoutStage(); FX.resize(); FX.setActive(!document.hidden); }
  else if(name === 'screening'){ setTimeout(function(){ try { flushDanmaku(); } catch(e){} }, 60); }
  else if(name === 'music'){ try { resumeBreath(); } catch(e){} }
  else if(name === 'arcade'){ try { resumeGameLoops(); } catch(e){} }
  else if(name === 'mailbox'){
    setTimeout(function(){
      try { if(journalTab === 'scratch' || journalTab === 'all') scratchOnShow(); } catch(e){}
    }, 40);
  }
}
function setupNav(){
  var dock = $('#dock');
  if(dock){
    dock.addEventListener('click', function(e){
      var b = e.target.closest ? e.target.closest('button[data-nav]') : null;
      if(b) setView(b.getAttribute('data-nav'));
    });
  }
  document.addEventListener('click', function(e){
    var go = e.target.closest ? e.target.closest('[data-go]') : null;
    if(go){ setView(go.getAttribute('data-go')); return; }
    var op = e.target.closest ? e.target.closest('[data-open]') : null;
    if(op){
      var what = op.getAttribute('data-open');
      if(what === 'jar') openJarSheet();
      else if(what === 'pets') petPoke('any');
    }
  });
  var wrap = $('#sheetWrap');
  if(wrap){
    wrap.addEventListener('click', function(e){ if(e.target === wrap) closeSheet(); });
  }
  document.addEventListener('keydown', function(e){
    if(e.key === 'Escape' && S.openSheetKind) closeSheet();
  });
}

/* ============================================================
   renderAll：全局重绘（只在数据真的变化时调用；切场景不会触发）
   ============================================================ */
function renderAll(){
  if(!S.data) return;
  renderBrand();
  renderHeroChips();
  renderJar();
  renderYardBoard();
  renderScreening();
  renderSongs();
  renderNowPlaying();
  renderRank();
  renderJournal();
  if(S.activeGame === 'gomoku') syncGomokuFromState();
  if(S.activeGame === 'pictionary') renderPictionary();
  if(S.activeGame === 'miner') renderMinerBoard();
  if(S.activeGame === 'memory') renderMemoryBoard();
  if(S.activeGame === 'blind'){ try { renderBlind(false); } catch(e){} }
  renderSpotExtras();
  renderForfeitCount();
  try { renderMoon(); } catch(e){}
  try { renderSongNotes(); } catch(e){}
  try { renderPlant(); } catch(e){}
}

/* ============================================================
   boot
   ============================================================ */
function boot(){
  var init0 = (window.initialData && window.initialData.settings) ? window.initialData : null;
  S.data = init0 || defaultData();
  /* 跨模块挂钩：避免循环依赖 */
  S.rerender = renderAll;
  S.setView = setView;
  S.closeGame = closeGame;
  S.localApi = { get: LB_get, post: LB_post };
  setupScene();          // 场景/热点/纸飞机/孔明灯
  setupNav();
  try { setupCoreV2(); } catch(e){}   // 门牌改名抽屉 + 月相抽屉
  setupScreening();
  try { setupCinemaV2(); } catch(e){} // 关灯看片 + 5 键反应
  setupMusic();
  try { setupMusicSleep(); } catch(e){} // 深呼吸 + 助眠定时 + 此刻小纸条
  setupArcade();
  try { setupForfeit(); } catch(e){}  // 赢家惩罚票根
  setupJournal();        // 手账分类胶囊 + 问答 + 慢信 + 刮刮乐 + 拍立得
  try { plantLoad(); } catch(e){}
  try { blindLoad(); } catch(e){}
  try { setupSync(); } catch(e){}   // v6 信封链接 + 双人同频 + 回忆备份
  /* v9 云端同步：把各模块的状态刷新钩子登记给 cloud.js（只在真后端模式生效） */
  cloudRegister('letters', sealApplyCloud);
  cloudRegister('scratch_cards', scratchApplyCloud);
  cloudRegister('polaroids', polaApplyCloud);
  cloudRegister('blind_picks', blindApplyCloud);
  cloudRegister('lanterns', lanternsApplyCloud);
  cloudRegister('plant', plantApplyCloud);
  cloudRegister('paper_planes', planeApplyCloud);
  cloudRegister('watch_card', watchApplyCloud);
  cloudRegister('music_queue', queueApplyCloud);
  cloudRegister('lyric_notes', notesApplyCloud);
  S.syncRefresh = syncUI;
  setupCloudDebug();
  S.playingSongId = null;
  renderAll();
  setInterval(tickSync, 250);
  tickSync();
  try { FX.setActive(S.view === 'yard'); } catch(e){}
  document.addEventListener('visibilitychange', function(){
    var vis = !document.hidden;
    if(S.view === 'yard'){ try { FX.setActive(vis); } catch(e){} }
    if(S.view === 'screening' && !vis){ try { pauseScreening(); } catch(e){} }
    if(S.view === 'music'){ try { if(vis) resumeBreath(); else pauseBreath(); } catch(e){} }
    if(S.view === 'arcade'){ try { if(vis) resumeGameLoops(); else pauseGameLoops(); } catch(e){} }
    if(document.hidden) return;
    if(S.local) LB_applyLocalState();
    else refresh();
  });
  setInterval(function(){
    if(S.local || document.hidden) return;
    refresh();
  }, 12000);
  /* 调试/自检句柄（只读状态与性能帧计数） */
  window.__yard = {
    v: 7,
    FX: FX,
    state: S,
    setView: setView,
    renderAll: renderAll,
    openTab: applyJournalTab
  };
  if(init0){
    S.local = false;
    bootBackendExtras();
    try { cloudInit(); } catch(e){}
  } else if(window.location.protocol === 'file:' || /github\.io$/i.test(window.location.hostname) || window.location.pathname.indexOf('/couple/') === 0){
    startLocal();
  } else {
    probeBackend();
  }
}
if(document.readyState === 'loading'){
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
