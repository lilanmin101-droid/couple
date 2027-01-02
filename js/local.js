/* ============================================================================
   local.js · 本地离线后端（GitHub Pages / 静态托管模式）
   用 localStorage 里的 yard.local.v2 模拟 Flask 的 api/* 接口，让两个人
   在同一台设备上也能完整体验；数据格式与后端快照保持 100% 一致。
   ============================================================================ */
import { MOODS, MOOD_NOTES, S, apiGet, otherSlot, pad2, todayStr, rerenderAll } from './core.js';
import { cloudInit } from './cloud.js';
/* ============================================================
   Local backend (standalone / GitHub Pages mode): localStorage
   ============================================================ */
var LB_KEY = 'yard.local.v2';
var LB_SLOT_KEY = 'yard.local.slot';
var LB_DB = null, LB_MEM_FALLBACK = null, LB_USE_MEM = false;
var QBANK = [
  '如果我们的故事拍成电影，你希望片名叫什么？',
  '你觉得我们之间最默契的瞬间是哪一个？',
  '这周有哪一个小瞬间让你想到了我？',
  '如果现在能立刻传送到我身边，你最想先做什么？',
  '我们下次见面，你最想一起吃什么？',
  '用一个词形容今天的心情，会是什么？',
  '你手机相册里最喜欢的一张我们的合照是怎样的？',
  '如果一起养一只宠物，它叫什么名字？',
  '你觉得我看你的时候，最先注意到的是什么？',
  '最近有没有哪首歌，一听就想起我？',
  '如果可以一起去任何一个地方旅行，明天就出发，去哪？',
  '你偷偷觉得我最可爱的小习惯是什么？',
  '我们第一次见面时，你的第一印象是什么？',
  '今晚的月亮，你想对它许什么愿？',
  '你最近学会的最想分享给我的一件小事是什么？',
  '如果给我们的未来小院添一样东西，你选什么？',
  '你觉得我笑起来最像什么季节？',
  '我们吵架后，你最希望我怎么哄你？',
  '有哪一句话，你一直想对我说但还没说出口？',
  '你觉得我们俩谁更粘人？证据呢？',
  '周末窝在一起的话，理想的一天是怎么过的？',
  '你最近一次偷偷想我，是在做什么的时候？',
  '如果送我一件不用花钱的礼物，你会送什么？',
  '你觉得十年后的我们，会在哪里、在做什么？',
  '我们之间最像哪一部电影或哪首歌？',
  '今天有没有什么想吐槽的，说给我听听？',
  '你最喜欢我身上的三个小地方？',
  '如果我们的四季小院有一扇门牌，上面写什么？',
  '下次视频通话，你想和我一起做什么？',
  '你觉得「想念」是什么味道的？'
];
var PIC_WORDS = ['小猫','小狗','月亮','烟花','火锅','奶茶','彩虹','雪人','秋千','风筝','玫瑰','蛋糕','星星','雨伞','冰淇淋','单车','电影票','行李箱','摩天轮','热气球','草莓','章鱼','企鹅','仙人掌','呼啦圈','爆米花','蒲公英','气球','帆船','路灯','围巾','长颈鹿'];
var SONGS_BANK = [
  { title:'Perfect', artist:'Ed Sheeran', trackId:'1193701400', viewUrl:'https://music.apple.com/us/album/perfect/1193701079?i=1193701400&uo=4', note:'第一次觉得「刚刚好」有了声音', preview:'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/c7/ba/bc/c7babc66-f598-aaa6-bcf6-307281795817/mzaf_16337361235117168274.plus.aac.p.m4a' },
  { title:'Fly Me to the Moon', artist:'Frank Sinatra', trackId:'1440858129', viewUrl:'https://music.apple.com/us/album/fly-me-to-the-moon-feat-count-basie-and-his-orchestra/1440858119?i=1440858129&uo=4', note:'留声机转起来，像一起去了一趟月球', preview:'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/88/30/08/8830086e-a020-d902-6c9f-90dfeec6e1d4/mzaf_14335189078733210073.plus.aac.p.m4a' },
  { title:"Can't Help Falling In Love", artist:'Elvis Presley', trackId:'388128266', viewUrl:'https://music.apple.com/us/album/cant-help-falling-in-love/388127843?i=388128266&uo=4', note:'老派情歌，适合靠着肩膀听', preview:'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/cd/8b/b0/cd8bb0f9-d255-c6b9-e55b-3403d135c638/mzaf_11483484905380371632.plus.aac.p.m4a' },
  { title:'City of Stars', artist:'Ryan Gosling & Emma Stone', trackId:'1440864172', viewUrl:'https://music.apple.com/us/album/city-of-stars/1440863506?i=1440864172&uo=4', note:'看完电影的那个晚上，一路哼回家', preview:'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/78/f3/e5/78f3e590-2f11-e9ea-91a6-ec8470533557/mzaf_17144556682320414093.plus.aac.p.m4a' },
  { title:'A Thousand Years', artist:'Christina Perri', trackId:'467980724', viewUrl:'https://music.apple.com/us/album/a-thousand-years/467980710?i=467980724&uo=4', note:'想和你把每一年都听一遍', preview:'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/8e/3a/e7/8e3ae749-5e13-a9ca-fef6-61d615bc3087/mzaf_5415208554281396500.plus.aac.p.m4a' }
];
var APPLE_PREVIEW = {};
SONGS_BANK.forEach(function(s){ APPLE_PREVIEW[s.trackId] = s.preview; });

function lbHash(s){ var h = 5381; for(var i = 0; i < s.length; i++){ h = ((h << 5) + h + s.charCodeAt(i)) & 0x7fffffff; } return h; }
function qIndexForDay(day){ return lbHash('yard:' + day) % QBANK.length; }
function LB_dayOffset(n){ var d = new Date(); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function LB_readRaw(){ if(LB_USE_MEM) return LB_MEM_FALLBACK; try { return localStorage.getItem(LB_KEY); } catch(e){ LB_USE_MEM = true; return LB_MEM_FALLBACK; } }
function LB_writeRaw(str){ if(LB_USE_MEM){ LB_MEM_FALLBACK = str; return; } try { localStorage.setItem(LB_KEY, str); } catch(e){ LB_USE_MEM = true; LB_MEM_FALLBACK = str; } }
function LB_save(){ try { LB_writeRaw(JSON.stringify(LB_DB)); } catch(e){} }
function LB_init(){
  var raw = LB_readRaw();
  var ok = false;
  if(raw){ try { LB_DB = JSON.parse(raw); if(LB_DB && LB_DB.v === 2) ok = true; } catch(e){ ok = false; } }
  if(!ok){ LB_DB = LB_seed(); LB_save(); }
}
function LB_reload(){
  if(LB_USE_MEM) return;
  var raw = LB_readRaw();
  if(!raw) return;
  try { var d = JSON.parse(raw); if(d && d.v === 2) LB_DB = d; } catch(e){}
}
function LB_viewSlot(){ var s = null; try { s = sessionStorage.getItem(LB_SLOT_KEY); } catch(e){} return s === 'b' ? 'b' : 'a'; }
function LB_setViewSlot(slot){ try { sessionStorage.setItem(LB_SLOT_KEY, slot); } catch(e){} }
function LB_seed(){
  var t = Date.now();
  var db = { v:2,
    settings: { nickA:'小猫', nickB:'小狗', anniversary:'', meetDate:'', tonight:1, syncTarget:0, syncBy:'', syncSeq:0 },
    stats: { a:{paws:12,wins:2,streak:1,best:2}, b:{paws:15,wins:3,streak:0,best:3} },
    moods: [], answers: {}, pokes: [], watchlist: [], stubs: [], danmaku: [], songs: [], likes: {},
    gomoku: null, scores: { miner:[], memory:[] }, pictionary: [],
    seq: { mood:1, poke:1, movie:1, danmaku:1, song:1, stub:1, score:1, pic:1 }
  };
  var beads = [
    ['b','想你','今天路过一家猫咖，隔着玻璃就开始想你',2,t-2*86400000+3600000],
    ['a','开心','食堂阿姨多给了我一勺肉',2,t-2*86400000+7200000],
    ['b','元气','把攒了一周的烦心事都清空啦',1,t-86400000+4000000],
    ['a','犯困','熬夜赶完的东西，眼皮打架中',1,t-86400000+9000000],
    ['b','想你','晚安，梦里见',1,t-86400000+15000000],
    ['a','平淡','普通但又有一点想你的一天',0,t-3600000*2],
    ['b','开心','和好朋友吃了顿好吃的',0,t-3600000]
  ];
  beads.forEach(function(b){ db.moods.push({ id: db.seq.mood++, by:b[0], mood:b[1], note:b[2], day: LB_dayOffset(b[3]), t:b[4] }); });
  db.pokes.push({ id: db.seq.poke++, by:'a', t: t - 5*3600000 }, { id: db.seq.poke++, by:'b', t: t - 4*3600000 }, { id: db.seq.poke++, by:'b', t: t - 600000 });
  [['怦然心动','爱情 / 成长',90,'https://movie.douban.com/subject/3319755/','第一次一起看的电影，必重温','a'],
   ['疯狂动物城','动画 / 冒险',109,'','想和你看朱迪和尼克的搭档感','b'],
   ['爱在黎明破晓前','爱情 / 文艺',101,'','适合深夜，适合我们','a'],
   ['海蒂和爷爷','治愈 / 家庭',111,'','看完心里像晒了太阳','b']].forEach(function(m){
    db.watchlist.push({ id: db.seq.movie++, title:m[0], genre:m[1], runtime:m[2], url:m[3], note:m[4], by:m[5], t: t - 5000000 });
  });
  [['a','开始了开始了！',t-7200000],['b','递爆米花 🍿',t-7190000],['a','这段好甜',t-7180000]].forEach(function(x){ db.danmaku.push({ id: db.seq.danmaku++, by:x[0], text:x[1], t:x[2] }); });
  db.stubs.push({ id: db.seq.stub++, title:'时空恋旅人', genre:'爱情 / 奇幻', runtime:123, ra:5, rb:5, nota:'看完想抱抱你', noteb:'想和你一起过每一个平凡的日子', t: t - 5*86400000 });
  SONGS_BANK.forEach(function(s, i){ db.songs.push({ id: db.seq.song++, title:s.title, artist:s.artist, note:s.note, by:'a', t: t - 8000000 + i, builtin:true, trackId:s.trackId, viewUrl:s.viewUrl }); });
  db.songs.push({ id: db.seq.song++, title:'遇见', artist:'孙燕姿', note:'第一次一起听的那首歌', by:'b', t: t - 1000000, builtin:false, trackId:'', viewUrl:'' });
  db.likes['1'] = ['b'];
  db.likes['4'] = ['a'];
  var board = [];
  for(var i = 0; i < 225; i++) board.push('0');
  [[7,7,'1'],[8,8,'2'],[7,8,'1'],[8,7,'2'],[6,8,'1']].forEach(function(m){ board[m[1] * 15 + m[0]] = m[2]; });
  db.gomoku = { board: board.join(''), turn:'b', status:'playing', winner:'', seq:5, last:[6,8], winLine:[], rounds:0 };
  [['miner','a',1250,'',t-3*86400000],['miner','b',1650,'',t-2*86400000],['miner','a',820,'',t-86400000],['memory','a',42300,'9 步',t-3*86400000],['memory','b',38900,'8 步',t-2*86400000]].forEach(function(x){
    db.scores[x[0]].push({ id: db.seq.score++, slot:x[1], score:x[2], detail:x[3], t:x[4] });
  });
  [[2,'大概是有一次同时说出同一句话的时候','你把我想说的下半句先说完了'],[3,'会叫《四季小院》吧','我希望叫《你和我还有猫狗》']].forEach(function(x){
    db.answers[LB_dayOffset(x[0])] = { a: x[1], b: x[2] };
  });
  return db;
}
function LB_latestPic(){ return LB_DB.pictionary.length ? LB_DB.pictionary[LB_DB.pictionary.length - 1] : null; }
function LB_picCurrent(slot){
  var r = LB_latestPic();
  if(!r) return null;
  var meta = { id:r.id, drawer:r.drawer, status:r.status, hasImage: !!r.img, tries:r.tries || 0, guessed: r.status === 'guessed', t:r.t, isDrawer: r.drawer === slot };
  if(r.drawer === slot) meta.word = r.word;
  if(r.status === 'guessed' || r.status === 'revealed'){ meta.word = r.word; meta.guess = r.guess || ''; meta.guesser = r.guesser || ''; }
  if(r.img) meta.imgUrl = r.img;
  return meta;
}
function LB_meData(){
  var slot = LB_viewSlot(), day = todayStr();
  var ans = (LB_DB.answers[day] || {})[slot] || null;
  var liked = [];
  Object.keys(LB_DB.likes).forEach(function(k){ if(LB_DB.likes[k].indexOf(slot) >= 0) liked.push(parseInt(k, 10)); });
  var mc = LB_DB.moods.filter(function(m){ return m.day === day && m.by === slot; }).length;
  return { ok:true, slot:slot, role:'local', day:day, answer:ans, liked:liked, moodCount: mc };
}
function LB_snapshot(){
  var db = LB_DB, day = todayStr();
  var qidx = qIndexForDay(day);
  var ans = db.answers[day] || {};
  var has = { a: !!ans.a, b: !!ans.b };
  var both = has.a && has.b;
  var histDays = [];
  Object.keys(db.answers).forEach(function(d){ if(d < day && db.answers[d].a && db.answers[d].b) histDays.push(d); });
  histDays.sort(function(a, b){ return a < b ? 1 : -1; });
  var history = histDays.slice(0, 4).map(function(d){
    return { day:d, text: QBANK[qIndexForDay(d)], a: db.answers[d].a, b: db.answers[d].b };
  });
  var moods = db.moods.slice(-140).map(function(m){ return { id:m.id, by:m.by, mood:m.mood, note:m.note, day:m.day, t:m.t }; });
  var watchlist = db.watchlist.map(function(m){ return { id:m.id, title:m.title, genre:m.genre, runtime:m.runtime, url:m.url, note:m.note, by:m.by, t:m.t }; });
  var stubs = db.stubs.slice().sort(function(a, b){ return b.t - a.t; }).slice(0, 30).map(function(r){
    return { id:r.id, title:r.title, genre:r.genre, runtime:r.runtime, ra:r.ra, rb:r.rb, nota:r.nota, noteb:r.noteb, t:r.t, double: (r.ra >= 4 && r.rb >= 4) };
  });
  var danmaku = db.danmaku.slice(-30).map(function(x){ return { id:x.id, by:x.by, text:x.text, t:x.t }; });
  var songs = db.songs.map(function(s){
    var likes = (db.likes[String(s.id)] || []).slice().sort();
    return { id:s.id, title:s.title, artist:s.artist, note:s.note, by:s.by, builtin:!!s.builtin, trackId:s.trackId || '', viewUrl:s.viewUrl || '', likes:likes, double: likes.length >= 2 };
  });
  var g = db.gomoku;
  var gomoku = { board: g.board, turn: g.turn, status: g.status, winner: g.winner || '', seq: g.seq || 0, last: g.last || null, winLine: g.winLine || [] };
  var pokes = db.pokes.slice(-200);
  var lastPoke = pokes.length ? pokes[pokes.length - 1] : null;
  var scores = { miner: db.scores.miner.slice().sort(function(a, b){ return b.score - a.score || a.t - b.t; }).slice(0, 8), memory: db.scores.memory.slice().sort(function(a, b){ return a.score - b.score || a.t - b.t; }).slice(0, 8) };
  var pic = null;
  var lr = LB_latestPic();
  if(lr){
    var rev = lr.status === 'guessed' || lr.status === 'revealed';
    pic = { id:lr.id, drawer:lr.drawer, status:lr.status, hasImage: !!lr.img, tries:lr.tries || 0, guessed: lr.status === 'guessed', word: rev ? lr.word : null, guess: rev ? (lr.guess || '') : null, guesser: rev ? (lr.guesser || null) : null, t: lr.t };
  }
  return {
    v: 1, day: day,
    settings: { nickA: db.settings.nickA || '小猫', nickB: db.settings.nickB || '小狗', anniversary: db.settings.anniversary || '', meetDate: db.settings.meetDate || '' },
    stats: { a: { paws: db.stats.a.paws, wins: db.stats.a.wins, streak: db.stats.a.streak, best: db.stats.a.best }, b: { paws: db.stats.b.paws, wins: db.stats.b.wins, streak: db.stats.b.streak, best: db.stats.b.best } },
    moods: moods,
    question: { day: day, qid: qidx, text: QBANK[qidx], has: has, revealed: both, answers: both ? { a: ans.a, b: ans.b } : {} },
    history: history,
    pokes: { count: pokes.length, last: lastPoke ? { by: lastPoke.by, t: lastPoke.t } : null },
    movies: { watchlist: watchlist, tonight: db.settings.tonight || 0, syncTarget: db.settings.syncTarget || 0, syncBy: db.settings.syncBy || '', syncSeq: db.settings.syncSeq || 0, danmaku: danmaku, stubs: stubs },
    music: { songs: songs },
    gomoku: gomoku,
    scores: scores,
    pictionary: pic
  };
}
function LB_get(path){
  try {
    if(path === 'api/load') return Promise.resolve(LB_snapshot());
    if(path === 'api/me') return Promise.resolve(LB_meData());
    if(path === 'api/pictionary/current') return Promise.resolve({ ok:true, round: LB_picCurrent(LB_viewSlot()) });
    return Promise.reject(new Error('local: unknown get ' + path));
  } catch(err){ return Promise.reject(err); }
}
function LB_winLine(b, x, y, v){
  var dirs = [[1,0],[0,1],[1,1],[1,-1]];
  for(var d = 0; d < 4; d++){
    var dx = dirs[d][0], dy = dirs[d][1];
    var line = [[x, y]];
    for(var s = 1; s >= -1; s -= 2){
      var nx = x + dx * s, ny = y + dy * s;
      while(nx >= 0 && nx < 15 && ny >= 0 && ny < 15 && b[ny * 15 + nx] === v){
        if(s === 1) line.push([nx, ny]); else line.unshift([nx, ny]);
        nx += dx * s; ny += dy * s;
      }
    }
    if(line.length >= 5) return line;
  }
  return null;
}
function LB_doPost(path, body){
  var db = LB_DB, slot = LB_viewSlot(), day = todayStr(), other = otherSlot(slot), t = Date.now();
  function bump(s, paws, win){
    var st = db.stats[s];
    st.paws = Math.max(0, st.paws + (paws || 0));
    if(win === true){ st.wins++; st.streak++; st.best = Math.max(st.best, st.streak); }
    else if(win === false){ st.streak = 0; }
    return st.paws;
  }
  function clean(v, limit){ return String(v === undefined || v === null ? '' : v).replace(/[\r\n]+/g, ' ').trim().slice(0, limit); }
  if(path === 'api/settings'){
    if(body.nickA !== undefined){ var na = clean(body.nickA, 10); if(!na) throw new Error('昵称不能为空哦'); db.settings.nickA = na; }
    if(body.nickB !== undefined){ var nb = clean(body.nickB, 10); if(!nb) throw new Error('昵称不能为空哦'); db.settings.nickB = nb; }
    if(body.anniversary !== undefined){ db.settings.anniversary = clean(body.anniversary, 10); }
    if(body.meetDate !== undefined){ db.settings.meetDate = clean(body.meetDate, 10); }
    return { ok:true };
  }
  if(path === 'api/mood'){
    var mood = clean(body.mood, 8);
    if(!MOODS[mood]) throw new Error('这颜色的小珠子还不存在');
    var note = clean(body.note, 80) || MOOD_NOTES[mood] || '';
    var id = db.seq.mood++;
    db.moods.push({ id:id, by:slot, mood:mood, note:note, day:day, t:t });
    if(db.moods.length > 200) db.moods = db.moods.slice(-200);
    return { ok:true, id:id, paws: bump(slot, 1) };
  }
  if(path === 'api/poke'){
    db.pokes.push({ id: db.seq.poke++, by: slot, t: t });
    if(db.pokes.length > 200) db.pokes = db.pokes.slice(-200);
    return { ok:true, count: db.pokes.length, paws: bump(slot, 1) };
  }
  if(path === 'api/question'){
    var answer = clean(body.answer, 140);
    if(!answer) throw new Error('先写一句再封进信封吧');
    if(!db.answers[day]) db.answers[day] = {};
    var existed = !!db.answers[day][slot];
    db.answers[day][slot] = answer;
    return { ok:true, paws: bump(slot, existed ? 0 : 2) };
  }
  if(path === 'api/movies'){
    var title = clean(body.title, 40);
    if(!title) throw new Error('电影得有个名字');
    var url = clean(body.url, 300);
    if(url && !/^https?:\/\//i.test(url)) throw new Error('链接要以 http:// 或 https:// 开头');
    var runtime = Math.max(0, Math.min(400, parseInt(body.runtime, 10) || 0));
    var mid = db.seq.movie++;
    db.watchlist.push({ id:mid, title:title, genre: clean(body.genre, 14) || '未分类', runtime:runtime, url:url, note: clean(body.note, 80), by:slot, t:t });
    if(!db.settings.tonight) db.settings.tonight = mid;
    return { ok:true, id:mid, paws: bump(slot, 1) };
  }
  if(path === 'api/movies/tonight'){
    var tid = parseInt(body.id, 10);
    if(!db.watchlist.some(function(m){ return m.id === tid; })) throw new Error('片单里没有这一部');
    db.settings.tonight = tid;
    return { ok:true };
  }
  if(path === 'api/movies/remove'){
    var rid = parseInt(body.id, 10);
    db.watchlist = db.watchlist.filter(function(m){ return m.id !== rid; });
    if(db.settings.tonight === rid) db.settings.tonight = db.watchlist.length ? db.watchlist[0].id : 0;
    return { ok:true };
  }
  if(path === 'api/screening/sync'){
    var lead = Math.max(0, Math.min(10, parseInt(body.lead, 10) || 0));
    db.settings.syncTarget = t + lead * 1000;
    db.settings.syncBy = slot;
    db.settings.syncSeq = (db.settings.syncSeq || 0) + 1;
    return { ok:true, syncTarget: db.settings.syncTarget, syncSeq: db.settings.syncSeq, lead: lead };
  }
  if(path === 'api/danmaku'){
    var text = clean(body.text, 24);
    if(!text) throw new Error('写点什么再发出去吧');
    var did = db.seq.danmaku++;
    db.danmaku.push({ id:did, by:slot, text:text, t:t });
    if(db.danmaku.length > 60) db.danmaku = db.danmaku.slice(-60);
    return { ok:true, id:did, paws: bump(slot, 1) };
  }
  if(path === 'api/stubs'){
    var stitle = clean(body.title, 40);
    var rating = parseInt(body.rating, 10) || 0;
    if(!stitle) throw new Error('票根上得写电影名');
    if(rating < 1 || rating > 5) throw new Error('先给这部电影打个分吧');
    var sid = db.seq.stub++;
    var note2 = clean(body.note, 80);
    db.stubs.push({ id:sid, title:stitle, genre: clean(body.genre, 14), runtime: Math.max(0, Math.min(400, parseInt(body.runtime, 10) || 0)), ra: slot === 'a' ? rating : 0, rb: slot === 'b' ? rating : 0, nota: slot === 'a' ? note2 : '', noteb: slot === 'b' ? note2 : '', t:t });
    db.settings.tonight = 0;
    bump(slot, 2);
    return { ok:true, id:sid };
  }
  if(path === 'api/stubs/rate'){
    var rsid = parseInt(body.id, 10);
    var rrating = parseInt(body.rating, 10) || 0;
    if(rrating < 1 || rrating > 5) throw new Error('评分要在 1 到 5 颗心之间');
    var st = null;
    db.stubs.forEach(function(x){ if(x.id === rsid) st = x; });
    if(!st) throw new Error('找不到这张票根');
    var first = false;
    var rnote = clean(body.note, 80);
    if(slot === 'a'){ first = !st.ra; st.ra = rrating; if(rnote) st.nota = rnote; }
    else { first = !st.rb; st.rb = rrating; if(rnote) st.noteb = rnote; }
    var pawsR = bump(slot, first ? 1 : 0);
    return { ok:true, double: (st.ra >= 4 && st.rb >= 4), paws: pawsR };
  }
  if(path === 'api/songs'){
    var sgt = clean(body.title, 40);
    if(!sgt) throw new Error('歌名不能是空白');
    var sgid = db.seq.song++;
    db.songs.push({ id:sgid, title:sgt, artist: clean(body.artist, 30) || '小院点歌', note: clean(body.note, 100), by:slot, t:t, builtin:false, trackId:'', viewUrl:'' });
    return { ok:true, id:sgid, paws: bump(slot, 1) };
  }
  if(path === 'api/songs/remove'){
    var sgid2 = parseInt(body.id, 10);
    var sg = null;
    db.songs.forEach(function(x){ if(x.id === sgid2) sg = x; });
    if(!sg) throw new Error('没有这首歌');
    if(sg.builtin) throw new Error('小院精选的试听曲目要留着哦');
    db.songs = db.songs.filter(function(x){ return x.id !== sgid2; });
    delete db.likes[String(sgid2)];
    return { ok:true };
  }
  if(path === 'api/songs/like'){
    var lid = parseInt(body.id, 10);
    if(!db.songs.some(function(x){ return x.id === lid; })) throw new Error('没有这首歌');
    var key = String(lid);
    var arr = db.likes[key] || [];
    var idx = arr.indexOf(slot);
    if(idx >= 0) arr.splice(idx, 1); else arr.push(slot);
    arr.sort();
    db.likes[key] = arr;
    return { ok:true, likes: arr, double: arr.length >= 2 };
  }
  if(path === 'api/gomoku/move'){
    var gx = parseInt(body.x, 10), gy = parseInt(body.y, 10);
    if(isNaN(gx) || isNaN(gy) || gx < 0 || gx > 14 || gy < 0 || gy > 14) throw new Error('落子位置不对');
    var g = db.gomoku;
    if(g.status !== 'playing') throw new Error('这一局已经结束啦，点「再来一局」');
    if(g.turn !== slot) throw new Error('还没轮到你哦，等 TA 落子');
    var b = g.board.split('');
    if(b[gy * 15 + gx] !== '0') throw new Error('这里已经有棋子啦');
    var v = slot === 'a' ? '1' : '2';
    b[gy * 15 + gx] = v;
    var line = LB_winLine(b, gx, gy, v);
    g.seq = (g.seq || 0) + 1;
    g.last = [gx, gy];
    if(line){
      g.status = 'won'; g.winner = slot; g.turn = slot; g.winLine = line;
      bump(slot, 5, true); bump(other, 0, false);
    } else if(b.indexOf('0') < 0){
      g.status = 'draw'; g.turn = slot; g.winLine = [];
      bump(slot, 0, false); bump(other, 0, false);
    } else {
      g.turn = other; g.winLine = [];
    }
    g.board = b.join('');
    return { ok:true, status: g.status, winner: g.winner || '', turn: g.turn };
  }
  if(path === 'api/gomoku/reset'){
    var rounds = (db.gomoku.rounds || 0) + 1;
    db.gomoku.rounds = rounds;
    var starter = (rounds % 2 === 0) ? 'a' : 'b';
    db.gomoku.board = (new Array(226)).join('0');
    db.gomoku.turn = starter; db.gomoku.status = 'playing'; db.gomoku.winner = ''; db.gomoku.winLine = []; db.gomoku.last = null; db.gomoku.seq = (db.gomoku.seq || 0) + 1;
    return { ok:true, turn: starter };
  }
  if(path === 'api/gomoku/solo'){
    var won = !!body.won;
    return { ok:true, paws: bump(slot, won ? 5 : 0, won) };
  }
  if(path === 'api/score'){
    var game = clean(body.game, 12);
    var sc = parseInt(body.score, 10) || 0;
    if(game !== 'miner' && game !== 'memory') throw new Error('未知的小游戏');
    var scid = db.seq.score++;
    db.scores[game].push({ id:scid, slot:slot, score:sc, detail: clean(body.detail, 20), t:t });
    var isBest = false;
    var mineScores = db.scores[game].filter(function(x){ return x.slot === slot; });
    if(game === 'miner'){
      var mx = 0; mineScores.forEach(function(x){ if(x.score > mx) mx = x.score; });
      isBest = sc >= mx;
    } else {
      var mnv = 1e9; mineScores.forEach(function(x){ if(x.score < mnv) mnv = x.score; });
      isBest = sc <= mnv;
    }
    var pawsS = bump(slot, game === 'miner' ? 2 : 3);
    return { ok:true, isBest: isBest, paws: pawsS };
  }
  if(path === 'api/pictionary/start'){
    var lastWord = db.pictionary.length ? db.pictionary[db.pictionary.length - 1].word : '';
    var choices = PIC_WORDS.filter(function(w){ return w !== lastWord; });
    var word = choices[Math.floor(Math.random() * choices.length)];
    var pid = db.seq.pic++;
    db.pictionary.push({ id:pid, drawer:slot, word:word, status:'drawing', guess:'', guesser:'', tries:0, t:t, img:'' });
    if(db.pictionary.length > 6) db.pictionary = db.pictionary.slice(-6);
    return { ok:true, id:pid, word:word };
  }
  if(path === 'api/pictionary/draw'){
    var dpid = parseInt(body.id, 10);
    var img = body.image || '';
    if(!img || img.indexOf('data:image/jpeg;base64,') !== 0) throw new Error('图片格式不对');
    if(img.length > 300000) throw new Error('图片太大啦，再压缩一点');
    var rnd = null;
    db.pictionary.forEach(function(x){ if(x.id === dpid) rnd = x; });
    if(!rnd) throw new Error('这幅画不见了');
    if(rnd.drawer !== slot) throw new Error('这是 TA 的画板哦');
    if(rnd.status !== 'drawing') throw new Error('这幅画已经送出去啦');
    rnd.img = img; rnd.status = 'ready';
    bump(slot, 1);
    return { ok:true };
  }
  if(path === 'api/pictionary/guess'){
    var gpid = parseInt(body.id, 10);
    var guess = clean(body.guess, 30);
    if(!guess) throw new Error('写一个答案吧');
    var rnd2 = null;
    db.pictionary.forEach(function(x){ if(x.id === gpid) rnd2 = x; });
    if(!rnd2 || rnd2.status !== 'ready') throw new Error('这幅画现在不能猜哦');
    if(rnd2.drawer === slot) throw new Error('你是画手，等 TA 来猜吧');
    var norm = function(s){ return String(s || '').replace(/[\s，。！？、,.!?~～]+/g, '').toLowerCase(); };
    if(norm(guess) === norm(rnd2.word)){
      rnd2.status = 'guessed'; rnd2.guess = guess; rnd2.guesser = slot;
      bump(slot, 5); bump(rnd2.drawer, 3);
      return { ok:true, correct:true, word: rnd2.word };
    }
    rnd2.tries = (rnd2.tries || 0) + 1;
    return { ok:true, correct:false, tries: rnd2.tries };
  }
  if(path === 'api/pictionary/reveal'){
    var rpid = parseInt(body.id, 10);
    var rnd3 = null;
    db.pictionary.forEach(function(x){ if(x.id === rpid) rnd3 = x; });
    if(!rnd3) throw new Error('这幅画不见了');
    if(rnd3.status === 'ready'){ rnd3.status = 'revealed'; rnd3.guesser = ''; }
    return { ok:true, word: rnd3.word };
  }
  throw new Error('local: unknown post ' + path);
}
function LB_post(path, body){
  try {
    var res = LB_doPost(path, body || {});
    LB_save();
    return Promise.resolve(res);
  } catch(err){
    return Promise.reject(err instanceof Error ? err : new Error('出错了'));
  }
}

/* ============================================================
   Boot
   ============================================================ */
function LB_applyLocalState(){
  var next = LB_snapshot();
  var changed = JSON.stringify(next) !== JSON.stringify(S.data);
  S.data = next;
  var me = LB_meData();
  S.myAnswer = me.answer;
  S.liked = me.liked || [];
  S.pic = LB_picCurrent(S.me);
  if(changed) rerenderAll();
}
function startLocal(){
  S.local = true;
  S.readonly = false;
  LB_init();
  S.me = LB_viewSlot();
  S.data = LB_snapshot();
  var me = LB_meData();
  S.myAnswer = me.answer;
  S.liked = me.liked || [];
  S.pic = LB_picCurrent(S.me);
  rerenderAll();
  if(!S.localHooked){
    S.localHooked = true;
    window.addEventListener('storage', function(e){
      if(e.key !== LB_KEY || !S.local) return;
      LB_reload();
      LB_applyLocalState();
    });
    setInterval(function(){
      if(S.local && !document.hidden){ LB_reload(); LB_applyLocalState(); }
    }, 2500);
  }
}
function bootBackendExtras(){
  /* 并行拿「我是谁」和「你画我猜当前一轮」，少串两次请求，云服务器慢的时候也能快点出来 */
  var pMe = apiGet('api/me').then(function(me){
    if(me && me.ok){ S.me = me.slot; S.role = me.role || ''; S.myAnswer = me.answer; S.liked = me.liked || []; }
  });
  var pPic = apiGet('api/pictionary/current').then(function(p){
    if(p && p.ok) S.pic = p.round;
  }).catch(function(){ return null; });
  return Promise.all([pMe, pPic]).then(function(){
    rerenderAll();
  }).catch(function(){ S.readonly = true; rerenderAll(); });
}
function probeBackend(){
  var settled = false;
  /* 云服务器（尤其 Wispbyte 免费机）一次 api/load 可能就要 1–2 秒，超时放宽到 6 秒，避免被误判成没有后端而静默降级到本机 localStorage */
  var timer = setTimeout(function(){
    if(settled) return;
    settled = true;
    startLocal();
  }, 6000);
  apiGet('api/load').then(function(d){
    if(settled) return;
    if(!d || !d.settings) throw new Error('no backend payload');
    settled = true;
    clearTimeout(timer);
    S.local = false;
    S.data = d;
    rerenderAll();
    /* v9：真后端模式立刻拉一次全量共享数据（慢信/刮刮乐/孔明灯/拍立得/盲选/共看/队列/小纸条/纸飞机） */
    try { cloudInit(); } catch(e){}
    return bootBackendExtras();
  }).catch(function(){
    if(settled) return;
    settled = true;
    clearTimeout(timer);
    startLocal();
  });
}

export {
  lbHash, qIndexForDay, LB_dayOffset, LB_readRaw, LB_writeRaw, LB_save, LB_init, LB_reload, LB_viewSlot, LB_setViewSlot, LB_seed, LB_latestPic, LB_picCurrent, LB_meData, LB_snapshot, LB_get, LB_winLine, LB_doPost, LB_post, LB_applyLocalState, startLocal, bootBackendExtras, probeBackend, LB_KEY, LB_SLOT_KEY, LB_DB, QBANK, PIC_WORDS, SONGS_BANK, APPLE_PREVIEW
};
