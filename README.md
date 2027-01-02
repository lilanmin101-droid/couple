# 🏡 猫狗的四季小院

给异地情侣的一座手绘小院：一起看电影、一起听歌、一起玩经典小游戏，还有一只小猫和一只小狗替你们守着这个院子。

整座院子前端只有一个 `index.html`（HTML + CSS + JS 全部内联；两张水彩院子插画在 `assets/`，字体走 Google Fonts 的 Noto Serif SC / Noto Sans SC，加载不到时自动回退到系统中文字体）加一个可选的 Flask + SQLite 后端 `app.py`。**不联网也能打开直接玩**：没有后端时会自动切换到浏览器本地存储（localStorage）模式，并预置了一份温暖的示例数据。

---

## ✨ 小院里有什么

| 角落 | 内容 |
| --- | --- |
| **小院（首屏）** | **会呼吸的水彩手绘小院**：白天与夜晚两张原创水彩插画（`assets/yard-day-art.webp` / `yard-night-art.webp`，约 380 KB 一张）在 **晨曦 / 晴日 / 晚霞 / 星空夜灯 / 细雨** 五种光色之间切换，昼夜插画 0.7 秒平滑交叉淡入淡出。画面上叠着一层透明的 `<canvas>` 大气层：晴日有暖阳光尘、斜斜的光束和飘落花瓣；晚霞有橘子色暮光与浮尘；夜色里有会闪的星星、呼吸的串灯光晕和草里飞的萤火虫；细雨有斜斜的雨丝和落在石板路上的小涟漪；晨曦有玫瑰色晨雾。画面里的每样东西都是精准定位的可点热点：**露天放映幕布**（半透明放映光斑 + 跳动的小红点 + 当前片名）、**留声机**（放歌时飘出 ♪♫）、**玻璃情绪罐**（闪光 + 珠子数量角标）、**木信箱**（没写今日问答时珊瑚色未读小圆点）、**陪陪你**（点一下小猫小狗冒爱心 + 随机撒娇气泡）。右上角切换光色，右下角是「纸飞机」按钮。 |
| **折纸飞机 · 轻敲小纸条** | 小院右下角的「纸飞机」按钮：挑一句「刚想你了 / 记得喝口水呀 / 今晚一起看片吗 / 抱一下就好 / 晚安，好梦」或者自己写一句悄悄话，一架折纸飞机就会顺着弧线飞过小院天空（带小云团尾迹、到达涟漪与爱心），落地弹出「纸飞机飞到啦」提示。放飞的纸条会记在本地（`localStorage` 的 `yard.planes.v1`）。 |
| **玻璃情绪罐** | 点小院里的玻璃罐打开抽屉：挑一颗今天的心情珠子（开心 / 想你 / 元气 / 犯困 / 小委屈 / 平淡）再附一句悄悄话，投下后罐子角标 +1、冒出一串爱心，抽屉里能翻看最近的心情。没有打卡和连续天数压力。 |
| **草坪幕布 · 票根放映厅** | 今晚的电影票（片名、类型、片长、外部观看链接）、**3·2·1 同步开播倒计时**（双方看到同一个 mm:ss）、**飘屏弹幕**与快捷反应（哈哈 / 泪目 / 抱抱 / 好甜 / 吓死了）、**想看片单 + 随机抽片转盘**、**观影票根收藏墙**（1–5 颗心评分 + 一句话，两个人都给到 4 心以上会盖上「双箭头心动」印章）。 |
| **树下留声机** | 会转的黑胶唱片 + 会落针的唱臂；**5 首 Apple Music 30 秒试听**（Perfect / Fly Me to the Moon / Can't Help Falling In Love / City of Stars / A Thousand Years）；**离线 Web Audio 白噪音混音台**（细雨声、风吹树叶、夏夜虫鸣、黑胶底噪、壁炉劈啪，五路独立开关和音量）；**共同点歌留言墙**（点歌 + 「为什么想放给你听」+ 红心，两边都红心会触发双红心碰撞动画）。 |
| **庭院游戏屋** | 王者风段位系统：青铜萌爪 → 白银喵汪 → 黄金搭档 → 铂金拍档 → 钻石心动 → 星耀神仙 → 最强王者，配总胜场、连胜、小爪爪余额与进度条。四款即点即玩的小游戏：**经典五子棋**（15×15 暖木棋盘，联网回合对战 / 人机试玩 / 本地双人）、**黄金矿工 · 爪爪抢分赛**（60 秒 Canvas 甩钩挖金，大金块 / 钻石 / 石头 / 神秘袋 / TNT，共享抢分榜与 MVP 皇冠）、**你画我猜**（Canvas 画板：8 色、3 档笔刷、橡皮、撤销、清空，抽词作画后对方来猜）、**闪电记忆翻牌**（6 对图案，连击、计时、共享最快用时榜）。 |
| **赢家惩罚票根** | 游戏屋顶部有一颗虚线小票栏：可以随手「开张票根」，四款小游戏分出胜负时也会自动邀请赢家抽一张。票面是带齿孔边和「小院印章」的暖色票根，内置「欠一杯奶茶 / 明天早安语音 / 下次见面请吃烧烤 / 连夸对方三句 / 帮对方揉肩五分钟 / 今晚的碗我来洗 / 周末一起看一部老电影 / 给对方唱一首歌」八种，也可以自己写；盖章后收进「票根夹」（保存在 `localStorage` 的 `yard.forfeits.v1`），可逐张撕掉。 |
| **小院手账 · 每日一问** | **每日默契问答**：两人私下各写一个答案，**都写完才会一起翻开**（带翻牌 + 撒花 + 「默契揭晓」印章动画），没解锁前对方的答案只有模糊的锁条。内置 30 道温暖有趣的中文问题和往期默契存档；右侧可改双方昵称、在一起的日子、下次见面日期（首页会显示在一起天数与见面倒计时）。 |

底部悬浮的毛玻璃导航（小院 / 放映 / 留声 / 游戏 / 手账）适配手机 `safe-area-inset`，宽屏下会自动铺开成更舒展的双栏版面。

---

## 🚀 本地运行（Flask，两人共用一个院子）

需要 Python 3.9+。

```bash
cd couple-yard
python3 -m pip install flask      # 只需要 Flask，其余全是标准库
python3 app.py                    # 默认 http://127.0.0.1:5000/
```

打开 <http://localhost:5000/> 即可。

- 想用手机或同一局域网的电脑访问：`HOST=0.0.0.0 PORT=5000 python3 app.py`，然后访问 `http://<你的电脑 IP>:5000/`。
- 数据默认存在 `couple-yard/data/yard.db`（SQLite，首次启动自动建表并写入示例数据）；可用环境变量 `DATA_DIR=/your/path` 改位置。
- 想重置小院：删掉 `data/` 目录再启动即可重新生成示例数据。
- 谁先打开谁是「小猫」（A），第二位打开的是「小狗」（B），昵称在「信箱」里随时可改。

### 后端接口一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/` | 返回 `index.html` |
| GET | `/assets/<filename>` | 返回水彩院子插画（`yard-day-art.webp` / `yard-night-art.webp`，带缓存头） |
| GET | `/api/load` | 共享快照（确定性，不含实时时间）；未双方作答时不会下发对方答案 |
| GET | `/api/me` | 当前身份（A/B）、我今天是否已作答、我点过红心的歌 |
| POST | `/api/settings` `/api/mood` `/api/poke` `/api/question` | 门牌设置、投情绪珠子、戳一戳、写今日问答 |
| POST | `/api/movies` `/api/movies/tonight` `/api/movies/remove` | 片单增删、设为今晚 |
| POST | `/api/screening/sync` `/api/danmaku` | 同步开播时间、发弹幕 |
| POST | `/api/stubs` `/api/stubs/rate` | 生成票根、给票根评分 |
| POST | `/api/songs` `/api/songs/remove` `/api/songs/like` | 点歌、删歌、红心 |
| POST | `/api/gomoku/move` `/api/gomoku/reset` `/api/gomoku/solo` | 五子棋落子（服务端判胜负）/ 重开 / 人机战绩 |
| POST | `/api/score` | 上传矿工得分、记忆翻牌用时 |
| GET/POST | `/api/pictionary/current` `/start` `/draw` `/guess` `/reveal` `/api/pictionary/<id>` | 你画我猜：抽词（只有画手能看到词）、交画、猜词、公布答案、取图 |
| GET | `/preview/apple/us/<trackId>.m4a` | 把试听文件名 302 到 Apple 官方 CDN（不在本地存任何音频） |

页面用 `fetch("api/...")` 调接口，后端用 `POST` 写、`GET` 读；用户输入全部以 `textContent` 渲染，不用 `alert/confirm/prompt`。

---

## 🌐 不运行后端也能玩（静态页 / GitHub Pages）

`index.html` 可以直接双击打开，或者丢到任何静态托管（GitHub Pages、Netlify、Vercel、对象存储……）：

- 页面会先尝试 `fetch("api/load")`；拿不到后端时**静默切换为本地模式**（不会弹任何报错）；在 `*.github.io` 或 `/couple/` 子路径下则直接进入本地模式，不发探测请求。
- 本地模式下所有操作（投心情、问答、弹幕、片单、票根、点歌、四款游戏、你画我猜、纸飞机、赢家惩罚票根……）都完整可用，数据保存在浏览器 `localStorage`（键名 `yard.local.v2`；纸飞机与惩罚票根另存在 `yard.planes.v1` / `yard.forfeits.v1`）。
- 本地模式里「信箱 → 小院门牌 · 设置」底部有一个 **「切换到小狗 / 小猫视角」** 按钮：在同一个浏览器开两个标签页（各自选不同视角），就能体验「两个人」一起解锁每日问答、五子棋回合、你画我猜的完整互动；两个标签页之间会实时同步。
- 想清空本地数据：在浏览器控制台执行 `localStorage.removeItem('yard.local.v2')` 后刷新。

### 部署到 GitHub Pages

把本目录推送到 GitHub 仓库（例如 `main` 分支根目录），在仓库 Settings → Pages 里选择 `Deploy from a branch → main → / (root)` 即可（或用 API：`gh api -X POST repos/<owner>/couple/pages -f 'source[branch]=main' -f 'source[path]=/'`）。`app.py` 与 `README.md` 留在仓库里不影响 Pages 访问；托管在 `*.github.io` 时页面会直接进入本地模式，不发任何后端请求，图片从相对路径 `assets/*.webp` 加载。

开启后的访问地址是：`https://<你的 GitHub 用户名>.github.io/couple/`。

### 自托管后端（Flask + SQLite，如 Wispbyte 免费 Python 容器）

直接把仓库挂到一台 Python 主机上跑 `app.py`，页面会自动探测到 `/api/load` 并切到**后端模式**：两个人的数据不再只存各自浏览器，而是写进服务器上的 `data/yard.db`（可用 `DATA_DIR` 改位置），双端共享。

- 依赖只有 `flask>=3.0`（见 `requirements.txt`，Python 3.11+ 均可）。
- 端口与监听地址：依次读取 `PORT` → `SERVER_PORT`（Pterodactyl / Wispbyte 等容器自动注入）→ 默认 `5000`，默认监听 `0.0.0.0`（可用 `HOST` 显式指定；不要用容器注入的 `SERVER_IP` 作为绑定地址，那通常是不可绑定的内网地址）。
- 启动命令：`python app.py`（根目录的 `index.html`、`assets/`、`css/`、`js/` 都会由它一并托管）。
- 首次启动会自动建库、建表并写入种子数据；之后每次启动只做只读快路径，不会覆盖已有数据。
- 例：Wispbyte 的 Python 蛋（startup variables）里填 `GIT_ADDRESS=https://github.com/lilanmin101-droid/couple.git`、`BRANCH=main`、`PY_FILE=app.py`，`requirements.txt` 会被自动安装，`SERVER_PORT` 就是分配给你的端口。

---

## 📁 目录结构

```
couple-yard/
├── index.html              # 前端入口：小院 + 五页视图 + 全部 DOM 钩子
├── css/v12-core.css        # v12 唯一一份设计系统（暖白纸底 × Apple Music / Day One / Things 3 级克制）
├── js/                     # 模块化前端（main / core / yard / cinema / music / games / journal / sync / cloud …）
├── app.py                  # 可选后端：Flask + SQLite，也负责提供 / 与 /assets/*
├── assets/
│   ├── yard-day-art.webp   # 小院晴日水彩插画（1344×756，约 384 KB）
│   └── yard-night-art.webp # 小院夜色水彩插画（1152×864，约 381 KB）
├── README.md               # 本文件
└── data/                   # 运行后自动生成（yard.db），已加入 .gitignore
```

## 🎵 关于 Apple Music 试听

页面里的 5 首试听曲目（trackId：`1193701400` Perfect · `1440858129` Fly Me to the Moon · `388128266` Can't Help Falling In Love · `1440864172` City of Stars · `467980724` A Thousand Years）的 `trackId` 与 `trackViewUrl` 均来自 Apple 官方 iTunes Search API 核对，页面标注了「30 秒试听」、按 Apple 要求附上「在 Apple Music 听完整版」链接与 `Preview provided courtesy of iTunes` 署名。

- **Flask 模式**：`<audio src="preview/apple/us/{trackId}.m4a">` 由 `app.py` 302 重定向到 Apple 官方 CDN 播放，不落地保存音频。
- **本地模式 / GitHub Pages**：`<audio>` 直接使用 Apple 官方返回的预览地址播放。
- 播放器都是 `preload="none"`，点了播放才开始加载；如果网络或地区导致试听不可用，只会是播放器无声，其他功能不受影响。完整歌曲请点「在 Apple Music 听完整版」。

## 🧭 说明与边界

- 这是为两个人设计的小院：服务端用请求头 `X-User` 区分两台设备（同一个浏览器/设备会被视为同一个人），没有登录和密码；**不要把它当成私密聊天室**，放在公网时请只把地址告诉对方。
- 「同步开播」用的是双方设备各自的时钟，设备时间差几秒的话倒计时也会差几秒；弹幕与状态刷新在 Flask 模式下约 12 秒轮询一次，本地模式约 2.5 秒，也可以手动点一下刷新。
- 白噪音完全由浏览器 Web Audio 实时合成（首次需要点一下开关或拖一下音量才会出声，这是浏览器的自动播放策略）；旧浏览器不支持 `AudioContext` 时会温柔提示。
- 你画我猜的画作压缩为 JPEG 上传（服务端单张上限 150 KB，本地模式存 localStorage），每个院子只保留最近 6 轮。

---

## 🔗 v6 · 免服务器双端共享（信封链接 / 同频暗号 / 小院回忆备份）

GitHub Pages 上的小院是纯静态页面，v6 用三件不需要后端的事，让两个人真正“同一个院子”：

1. **塞进信封发给 TA（`#gift=…` 链接）**
   - 封蜡慢信卡上的「封好发给 TA」、刮刮乐上的「发给 TA 刮」、孔明灯与电影票上的「发给 TA 看」会把这一件礼物装进一条专属链接：`JSON → UTF-8 → CompressionStream('deflate-raw') → base64url`（浏览器不支持时自动回退无压缩 base64url），前缀 `z`/`r` 区分。
   - 对方打开链接会弹出「收到一份来自 TA 的信封」卡片；收下后存进 TA 自己浏览器里的对应列表（慢信 / 金箔心愿卡 / 夜空孔明灯 / 想看片单），并清掉 URL hash，刷新不会重复弹。
   - 收下的信只保存在对方设备里，不经过任何服务器；解码前先卡长度（token ≤ 12000 字符 / 解压后 ≤ 64KB），再做严格 schema 校验与纯文本渲染（防 XSS）。
2. **双人同频（`js/sync.js`）**
   - 小院画面底部中间的「同频」小胶囊（默认未连接灰粉小点，连上变暖红小圆点），点开进「小院门牌 · 设置」里的「双人同频」块。
   - **同机多标签**：`BroadcastChannel('couple-yard-sync')`，零外部依赖，开两个页面即秒同步——天气时辰、放映厅飘屏弹幕、5 键反应气泡、3·2·1 同步开播、纸飞机、孔明灯、盲选心动卡（A 选完立刻通知 B）。
   - **跨设备（可选）**：不加载任何第三方脚本/信令，手动交换压缩 SDP「同频暗号」（WebRTC DataChannel + 公共 STUN）。最终握手 5 秒连不上会温柔降级：「当前网络连不上实时通道，可以先用『信封链接』互发哦」，不阻塞页面、不刷报错。
   - 所有收到的远端消息都做 schema 校验、长度上限、2 秒 24 条频率限流与纯文本渲染。
3. **小院回忆备份**
   - 「小院门牌 · 设置」分三块：改门牌与称呼 / 双人同频 / 小院回忆备份。导出会下载一份 `小院回忆-时间.json`（门牌、慢信、刮刮乐、孔明灯、片单、票根、拍立得、小花、同频偏好…）；换手机、清浏览器后导入即可整座院子原样搬回来。不是小院格式的 `.json` 会被温和拒绝，不会动到现有数据。

---

## 🎬 v7 · 放映厅去内嵌化：「贴播放页链接 → 今晚共看卡片」+「送给 TA 听」

v6.1 曾把朋友的观影站用 `<iframe>` 直接塞进幕布，但第三方登录站点普遍禁 iframe（手机黑屏、跨站 Cookie 被踢回登录页）。v7 换成更省心的做法：

1. **不做任何第三方网页 iframe 硬嵌**
   - 常用片源（朋友的观影站 / 哔哩哔哩 / YouTube / 自定义片源）只保留「新标签打开」，不再出现「幕布打开」。
   - 真正能稳定播放的仍住进幕布：B站链接或裸 BV/av 号 → 官方播放器 iframe；YouTube → `youtube-nocookie.com` iframe；`.mp4/.webm` 直链与「放本地视频」→ `<video>`（并可「全屏幕布」）。
2. **今晚共看 · 直达片页卡片（`js/cinema.js`）**
   - 把 `godshan.cloud/play?…` 这类普通播放页链接贴进放映厅输入框（按钮「放进今晚共看」），不做 iframe，而是在幕布正中贴出一张奶油纸卡片（和纸胶带 + 胶片齿孔轴）：网站标签、域名、可点改的片名（自动从网址推断）、链接预览。
   - 三个按钮：**去打开这部片 ↗**（新标签，用你自己已登录的会员会话播）、**发给 TA 一起看**（`#gift=` 信封）、**移除**。
   - 卡片存在 `localStorage`（`yard.cinema.watch.v1`），刷新不丢；只接受 `http(s)://`（拒绝 `javascript:` / `data:` / `vbscript:` 与带空格的畸形链接），全部 `textContent` 渲染。
   - 开着同频时，一端贴链接，另一端幕布上立刻贴出同一张卡片（`BroadcastChannel` / 同频暗号 `t:'watch'`）。
   - 打开后用画中画/分屏放片，回到小院点 3·2·1 同步开播，弹幕与反应气泡照常飘。
3. **留声机「今晚队列 · 送给 TA 听」（`js/music.js`）**
   - 队列右上角「送给 TA 听」把当前正在播起、往后最多 8 首线上歌曲（mhub：platform + trackId + 歌名/歌手；iTunes：trackId + 试听地址）装进同一只 `#gift=` 信封；本地音频永不进信封（温柔跳过并提示）。
   - 对方打开收下，一键排进她的今晚队列。

---

## 🎵 v7.1 · 留声机四平台聚合搜索（Apple Music / 网易云 / B站 / YouTube 直接听整首）

1. **一个搜索框翻四个平台**（`js/music.js` + `css/views.css` + `index.html`）
   - 搜歌栏上方新增一行奶油风平台切换胶囊：**全部（默认）· Apple Music · 网易云 · B站 · YouTube**；390 宽一行刚好放全，更窄的屏幕可横向滑动。
   - 「全部」并发搜四家（`/api/v1/search?platform=…`，单平台 8 秒超时），互不拖累；按 `platform:id` 去重后轮转交错排列，第一屏就能看到四家结果；总数不足 3 条自动拿 iTunes 30 秒试听补齐；四家全挂/未连上才整体回退 iTunes。
   - 每条结果卡片带平台小徽章（`Apple` / `网易云` / `B站` / `YouTube`）和「完整版」标记；搜索元信息显示各家命中数量（如 `Apple 15 · 网易云 15 · B站 15 · YouTube 15`）。
   - 实测四家都能通过 `/api/v1/playbacks` 放出整首（270s 左右，带滚动歌词）；某平台播不出（400/500/超时）时只记该平台 10 分钟：自动换 iTunes 30 秒试听并诚实 toast，同时把该平台结果排到后面，不冷却整个 mhub、不影响其他平台。
   - 快速切换平台用请求世代号（`seq`）丢弃迟到的旧响应，不会串台。
   - 搜索结果封面统一走 mhub 封面代理（https + CORS），修掉网易云 http 封面在 https 线上被当混合内容拦掉的问题。
   - 今晚队列 / 「送给 TA 听」歌单信封 / 收件端 / 刷新持久化全程保留各自 `platform` + `trackId`，收件端点开就能放对应平台的整首。
2. **备用音源文档**：`docs/openmusic-worker.md` + `docs/openmusic-worker.js` —— 可自行部署到 Cloudflare Worker 免费版的 OpenMusic 只读中转（CORS、Range、`/health`，Cookie 只放 Secret），当前不接入主流程、不含任何真实密钥。

---

## ☁️ v8 · 云服务器后端部署（Wispbyte 免费 Python 容器）+ 双人身份与院名同步

1. **`app.py` 容器适配**：监听 `0.0.0.0`，端口依次读 `PORT` → `SERVER_PORT`（Pterodactyl / Wispbyte 自动注入）→ 默认 `5000`；`HOST` 可显式覆盖（不要用容器注入的 `SERVER_IP` 当绑定地址，那通常是不可绑定的内网 IP）。新增 `requirements.txt`（仅 `flask>=3.0,<4.0`）。
2. **每台设备一个身份（`X-User` 请求头）**：`js/core.js` 为每台设备在 `localStorage`（`yard.device.v1`）存一个稳定 ID，所有 `apiGet/apiPost` 都带上 `X-User`；后端 `slot_of()` 据此分配 A/B——第一台打开小院的设备是 A（小猫），第二台是 B（小狗），同一个浏览器多开标签页算同一个人。这样后端模式下两个人的每日问答互判、五子棋轮流落子、你画我猜画手/猜手才真正成立。
3. **院名也进后端**：`/api/settings` 新增 `yardTitle`（≤12 字，留空=默认「猫狗的四季小院」），`/api/load` 的 `settings.yardTitle` 返回它；后端模式下门牌改名后另一台设备刷新/轮询就会看到同一个名字（本地模式仍存 `localStorage`）。
4. **Wispbyte 部署备忘**：Startup 变量 `GIT_ADDRESS=https://github.com/lilanmin101-droid/couple.git`、`BRANCH=main`、`PY_FILE=app.py`、`REQUIREMENTS_FILE=requirements.txt`、Auto Update 开；每次启动会自动 `git pull` + `pip install --prefix .local -r requirements.txt` 后跑 `python app.py`。数据落在 `/home/container/data/yard.db`。免费机每 14 天需登录面板保活。

---

## ☁️ v9 · 全站数据真后端云同步（`shared_kv` · Flask + SQLite）

v9 把剩下所有原本只存在 `localStorage` 的核心情侣功能全部接上真后端：**任意一端改动，另一端打开页面 / 轻轮询（12 秒）或切回前台就自动同步**，不用再复制 `#gift=` 信封。GitHub Pages 静态模式（`/couple/` 路径，`S.local === true`）行为 100% 不变。

### 同步的 10 项（白名单，只放行这些 key）

| `shared_kv.k` | 对应本机存储 | 内容 | 上限 |
|---|---|---|---|
| `letters` | `yard.sealed.v1` | 封蜡慢信（含「已拆开」状态，B 拆开后 A 也看到已拆开） | 256 KB |
| `scratch_cards` | `yard.scratch.v1` | 刮刮乐金箔心愿卡（含 `revealed` 与自定义心愿） | 256 KB |
| `lanterns` | `yard.lanterns.v1` | 夜空孔明灯（存最近 40 盏，天空同时亮 8 盏） | 256 KB |
| `plant` | `yard.plant.v1` | 窗台小花成长状态与露珠 | 256 KB |
| `polaroids` | `yard.polaroids.v1` | 拍立得回忆墙（≤24 张，压缩图单张 ≤200KB 字符串） | **2.5 MB** |
| `blind_picks` | `yard.blind.v1` | 盲选心动卡（按 slot 私密合并，见下） | 256 KB |
| `watch_card` | `yard.cinema.watch.v1` | 放映厅「今晚共看」卡片（可设 `null` 清除） | 256 KB |
| `music_queue` | `yard.playlist.v1` | 留声机今晚队列（保留 `platform`/`trackId`） | 256 KB |
| `lyric_notes` | `yard.songnotes.v1` | 歌词时刻小纸条 | 256 KB |
| `paper_planes` | `yard.planes.v1` | 折纸飞机轻敲小纸条 | 256 KB |

### 后端接口（`app.py`）

- 新表：`shared_kv(k TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT DEFAULT '')`（10 行封顶，老库启动时自动补表）。`/api/load` 完全不动，保持轻量快响应。
- `GET /api/shared`：一次返回全部共享 key `{ok, items:{key:{value, updated_at, updated_by}}, meta:{...}, slot}`；`?meta=1` 只回极小的 `{key:{updated_at, updated_by}}` 清单；`?skip=polaroids` 可跳过大图。
- `GET /api/shared/<key>`：取单项（白名单外 `404`）。
- `PUT /api/shared/<key>`：白名单 + JSON 结构校验 + 大小限制（超限 `413`，413 错误统一 JSON）+ 原子 upsert（`BEGIN IMMEDIATE`；同值重复 PUT 不涨 `updated_at`，避免双端回声循环）。全局 `MAX_CONTENT_LENGTH = 4MB`。
- **`blind_picks` 私密合并**：客户端 PUT `{slot, round, phase, picks, rewarded}`；服务器把 A/B 两侧的选择分开存。揭晓前任何一端 GET 只拿得到**自己那一侧**的 picks；只剩一方没选完时也看不到对方半截选择；只有两边 8 张都选完 → `phase: reveal`，且回给两端的只保留**双方都点了「想」的配对**（没配上的选择连原始数据都不下发）。

### 前端（`js/cloud.js` + 各模块一行调用）

- `cloudReady()` 只在真后端探测成功（`S.local === false`）后为真；`cloudInit()` 打开页面即拉一次全量共享数据并静默刷新各模块。
- 各模块写入后调用 `cloudPush(key, value)`：**400ms 防抖** → `PUT /api/shared/<key>`；失败静默重试（网络抖动 3 秒后再试一次），413 给一句温和 toast（拍立得超 2.5MB 提示先撕几张）。
- 每 **12 秒**只拉 `?meta=1` 极小清单，哪个 key 的 `updated_at` 变了才 `GET` 那一条；`visibilitychange` 切回前台立刻拉一次；`online` 事件也会补拉。
- 收到远端更新时由各模块 hook **无感刷新**：不打断正在播放的音频（队列变化时保留在唱那首的指针）、正在编辑的片名输入框、正在刮金箔的手势（刮到一半顺延到下一轮）、已拆开在读的信；盲选有回执竞态保护（本地点得更快时不被旧回执回滚）。
- 门牌底部小胶囊在真后端模式下变成柔和绿点「**云端自动同步**」（aria/title：已连小院云端 · 双端自动同步）；设置弹层「双人同频」块里也显示「已连小院云端 · 双端自动同步」。静态模式仍是原来的「同频」胶囊。

### 测试脚本（`/workspace/v9_tests/`）

- `api_test.py`：白名单外 key 404、畸形 JSON 400、结构错误 400、>256KB / >2.5MB / >4MB 413、同值 PUT 幂等、`blind_picks` 隐私（未揭晓看不到对方、揭晓只回配对、旧 round 忽略）等。
- `dual_device.py`：独立 Context A/B 对真实 Flask + SQLite 的双端全项实测（慢信/孔明灯/共看/队列/小纸条/纸飞机/小花/拍立得/刮刮乐/盲选/413/12 秒自动轮询/0 报错）。
- `local_mode_check.py`：`/couple/` 静态路径零回归（仍走 `localStorage` 与本地模拟后端，不发 `/api/shared` 请求）。

---

## 🧹 v10 · 视觉大减法 + 删说明书废话 + 60fps 瘦身 + OpenMusic（QQ音乐）只读代理

1. **小院首页把水彩画让出来**
   - 画上不再压任何大胶囊：`放盏灯` / `纸飞机` / `云端自动同步（同频）` 移到插画下方，变成一条极轻的一行快捷工具栏；
   - 右上角 5 个天气按钮收成 **1 颗半透明小天气图标**（显示当前天气），点开才展开 5 选 1 浮动小条，选完自动收起；
   - 画上的白色药丸标签（`每日一问 / 留声机 / 情绪罐 / 陪陪你 / 放映片名`）全部去掉，只保留精致可点热区 + 小圆点微呼吸 + 必要小角标（情绪罐颗数、未读红点）；
   - 去掉说明行与大图钉胶带：**月相 + 在一起 / 下次见面 / 小爪爪** 合并成一条信息条（少一个白框），卡片只留 标题 + 极简状态 + 1 个主操作。
2. **删掉说明书废话（Show, don't tell）**
   - 五个页面顶部的长副标题、卡片里的操作手册式说明、各处「点「xx」就会…」提示全部删掉或压到一句 4–10 字；必要的报错 / 降级提示保留。
3. **60fps 瘦身**
   - `css/views.css` 清理 148 条死规则与未被引用的 @keyframes；除 `#dock` 外全部去掉 `backdrop-filter`；移除 `box-shadow / filter / width / height` 过渡动画；多余 `will-change` 收掉；
   - 切走视图时 Canvas 大气层 / 呼吸 rAF / 游戏循环立即休眠（`FX.setActive(false)`），只有 `yard` 视图在跑 rAF；
   - 实测：切 5 个 tab + 切昼夜天气 + 滚动各页 Long Task (>50ms) = 0，小院 61fps，320/390/1280 无横向溢出。
4. **OpenMusic（`qqovo.top`）只读音乐代理（`openmusic_proxy.py`）**
   - `app.py` 新增 `/api/openmusic/health` 与 `/api/openmusic/<path>`：只放行只读音乐接口（`meting` 搜歌/直链/歌词/封面、`media-proxy`、`qishui-source`、`music/hot|suggestions|sources|quality-capabilities|song-link|lyrics/translate|toplist/netease|netease/playlists/meta|search|kugou/search|song|albums/search`），其余账号/房间/管理/写接口一律 `403`；
   - 会话 Cookie 只从环境变量 **`OPENMUSIC_COOKIE`** 或服务器 `.env`（如 `/home/container/.env`、项目根 `.env`，Wispbyte 面板 Environment 页写入即可）读取；绝不写进代码/日志；不回传 `Set-Cookie`，丢弃浏览器带来的 Cookie；
   - 未配置 Cookie 或上游 401/403 → 返回 `{ok:false, reason:"need_cookie"}`（HTTP 200），前端静默降级，**不弹窗、不报错**；
   - 上游先试 `https://qqovo.top`，网络失败自动切 `https://music.qqovo.cn`；`type=url` 的 302 会转成 `{ok:true, url}` 直接交给播放器；音频/封面支持 `Range` 透传；
   - 留声机（`js/music.js`）在真后端模式且 `/api/openmusic/health` 说 ready 时，平台胶囊多出一个 **QQ音乐** 选项：「全部」会把 QQ音乐 结果与四平台轮转混排；单曲播放走 `meting type=url`，歌词走 `type=lrc`；一旦 Cookie 过期/失效，QQ音乐 胶囊自动消失并回退到 mhub / iTunes 30 秒试听；队列（`music_queue` 云端同步）也支持 `openmusic` 曲目。
   - 开启方式：在 Wispbyte 面板 **Configuration → Environment file（`/.env`）** 加一行 `OPENMUSIC_COOKIE=<你登录 OpenMusic 后浏览器请求头里的 Cookie 整串>`（或 Startup 变量），Restart 即可；拿 Cookie 的步骤见 `docs/openmusic-worker.md` 第 1 步。

---

## 📖 v11 · 去卡片化 · 绘本画册风（Storybook Editorial）

1. **画册纸底与统一配色**：全站换成温润宣纸 `#faf4eb`（两层纯 CSS 纸纹，不占资源）+ 浅墨 `#2f2124` / 灰棕 `#7a6668` / 莓红 `#b83c54` / 腮红 `#f5e5e1` / 细墨线 `rgba(88,52,56,.11)`；标题改用衬线（`Noto Serif SC / Songti SC / STSong / Kaiti SC / Georgia`），Google Fonts 改为异步加载，打不开也绝不阻塞首屏。
2. **首页「小院」去卡片化**：水彩主画改为顶部全幅出血（去掉圆角相框与投影），底部用柔雾渐变 + 一弯纸页弧边无缝融进纸底；左上角院名改成透明微光衬线字直接落在画的留白角（白天墨字+暖光晕、夜晚暖白微光字），右上角保留 1 颗半透明天气图标；画下是两条细墨线分割的轻盈状态带（`放盏灯 · 纸飞机 · ● 云端自动同步` / `残月 32% · 在一起 · 见面 · 小爪爪`），零白框。
3. **非对称绘本杂志排版**：今日默契问答 = 宣纸上的信笺引用区（左侧 2px 莓红竖线 + 衬线题面 + 轻描边按钮）；情绪玻璃罐 = 开放式双列，玻璃珠直接浮在淡腮红柔雾衬底上；今晚放映 = 带左右半圆撕孔凹口与虚线副券的实体「电影票根」+ 播放三角；窗台小花与其余四页全部脱下白盒子，改成细墨线 + 衬线标题。
4. **其余四页画册化**：放映厅（票根质感 + 柔雾幕布环 + 干净单行反应键，关灯看片深色主题保持完整）；留声（黑胶 + 柔雾唱片封套，歌词直排纸底 + 上下柔淡遮罩，列表行改细墨线）；游戏（5 个玩法改成 `01`–`05` 莫兰迪水彩海报小砖块，手机两列错落 / 桌面五张上下起伏）；手账（分类胶囊极简成下划线标签，封蜡信封 / 玫瑰金箔 / 拍立得直落纸底）。
5. **底部导航 `#dock` 重做**：极薄磨砂胶囊条（唯一保留的 `backdrop-filter`），选中态 = 莓红细线图标 + 底部 4px 小圆点 + 柔淡底晕，去掉笨重的大实心椭圆。
6. **不退化**：所有 v9/v10 功能、DOM id 与事件钩子、SQLite 云同步、`openmusic_proxy.py`、四平台真曲库、暗灯模式、刮刮乐、孔明灯、盲选隐私合并原样保留；`v9_tests/dual_device.py` 40/40、`v10_tests/final_check.py`（Long Task=0、fps≈60、320/390/1280 无溢出、0 报错）、`v71_tests/smoke.py` 四平台 60 首全部通过。


## 🎨 v12 · 高品位极简美学大重建（对标 Apple Music / Day One / Things 3）

1. **退役四层补丁，只留一份 `css/v12-core.css`**：旧 `tokens.css / layout.css / views.css / v11.css` 全部移除，从 reset 到组件到五个视图重写成一套干净的设计系统。色板：暖白纸底 `#FCFAF7`、次级表面 `#F4F0EA`、深炭墨 `#1C1917`、温润灰 `#78716C`、极细分割线 `rgba(28,25,23,.08)`，唯一主强调色豆沙玫瑰 `#C04A5E`（每屏 1 处，其余主按钮一律深炭墨，选中导航用豆沙红）。字体：正文无衬线 `Noto Sans SC`（15px / 1.65，字距 -0.02em 的利落标题），题面 / 片名 / 信件 / 歌词用 `Noto Serif SC` 衬线，Google Fonts 仍异步加载不阻塞首屏。空间：左右 20px，区块 28–40px 留白，8px 网格。
2. **首页「小院」一屏三件事**：顶栏一行（左：院名 + 一行 12px 副标题——填了纪念日/见面日就显示「在一起 第 N 天 · 见面 还有 N 天」，否则显示称呼；右：1 颗天气图标 + 极小绿点云同步）；一张 20px 圆角无遮挡的吉卜力水彩（隐形热点仍在原位，点画里的幕布 / 留声机 / 情绪罐 / 信箱 / 猫狗照常可用，画上不再有红点角标按钮）；画下 4 格极轻摘要（残月 % · 小爪爪 · 放盏灯 · 纸飞机）；今日一问（衬线题面 + 极轻「写一句 →」）；情绪罐 / 今晚放映两条 Things 3 式无框列表行；窗台小花收成同一套留白语言。
3. **放映厅**：干净的圆角深色幕布（16:10）+ 一行贴链接 / 放本地视频 + 弹幕输入 + 一排轻巧的文字快捷词与 5 个表情符号；电影票 / 同步开播 / 片单 / 转盘 / 票根墙统一成细线留白区块，关灯看片整页深色主题保留。
4. **留声机（Apple Music 级）**：居中正方形唱片封面（20px 圆角 + 柔阴影 + 封面取色光晕）+ 歌名 / 歌手 / 音源标签 + 极简播放条（玫红圆形播放键，去掉旧 SVG 唱针）+ 通透滚动歌词（上下柔淡遮罩、当前句加重）+ 搜歌 / 今晚队列 / 白噪音 / 助眠 / 留言墙分区。
5. **游戏屋**：段位 + 惩罚票根 + 2 列（末行通栏）极简入口（统一 1.7 线性图标 + 游戏名 + 2 字副标，圆角 16px 浅暖灰底，不花花绿绿）；五个游戏舞台（五子棋 / 黄金矿工 / 你画我猜 / 记忆翻牌 / 盲选心动卡）同步换上新皮肤。
6. **手账（Day One 级）**：极简文字 Tab（选中墨色下划线 + 小角标）+ 封蜡慢信卡片（衬线标题 + 火漆封印 + 拆开变信纸）+ 金箔刮刮乐 + 拍立得墙 + 默契问答 / 门牌 / 往期，零视觉噪音。
7. **底部 `#dock`**：贴底全宽 iOS 原生式毛玻璃白条（唯一 `backdrop-filter`），5 个统一线性图标 + 11px 小字，选中豆沙红，干脆利落。
8. **不退化**：全部 DOM id / 事件钩子、`js/cloud.js` 云同步、`openmusic_proxy.py`、四平台搜歌、`data/yard.db` 原样保留；`v12_tests/final_check.py`（Long Task=0、fps≈60、320/390/1280 无溢出、0 报错）、`v9_tests/dual_device.py` 40/40、`v71_tests/smoke.py` 四平台 60 首全绿。
