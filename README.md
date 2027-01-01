# 猫狗小院

给异地情侣的一座小院：一起看电影、一起听歌、一起玩经典小游戏，还有一张清晨与入夜的小院胶片照片，替你们守着这个院子。

整座院子只有一个 `index.html`（HTML + CSS + JS 全部内联，字体全部走系统字体）加两张实拍风主视觉（`assets/hero-day.jpg` / `assets/hero-night.jpg`）和一个可选的 Flask + SQLite 后端 `app.py`。**不联网也能打开直接玩**：没有后端时会自动切换到浏览器本地存储（localStorage）模式，并预置了一份温暖的示例数据。

界面走「电影胶片 × 极简杂志」的编辑风：纸白 / 墨黑两套配色、发丝级 1px 分隔线、宋体大标题 + 无衬线正文 + 等宽数字（tabular-nums）、克制的陶土红 / 钨丝琥珀单强调色、6–10px 的直角圆角、1.5px 细线图标，没有卡通插画与 emoji 堆叠。

---

## 小院里有什么

| 角落 | 内容 |
| --- | --- |
| **小院（首屏）** | 整幅电影胶片主视觉：`assets/hero-day.jpg`（清晨木廊里晒太阳的橘猫与柴犬）与 `assets/hero-night.jpg`（入夜灯火下依偎打盹）**按本地时间自动切换**（06:00–18:30 为昼，其余为夜），右上角「昼 / 夜」小开关可手动预览。照片底部只有一层极轻的渐变压暗，托着白色宋体大标题（在一起第几天 / 下次见面倒计时 / 双方昵称）与一枚细线按钮「想你了 · 轻敲一下」（+1 小爪爪）。下方是发丝线分隔的**编辑索引**：01 今日问答（两人都写下才一起翻开，带翻牌与「默契揭晓」印章）、02 此刻心情（可横滑的色点矩阵，每个色点带日期与一句便签，点开即可投一颗新心情）、03 今晚的去处（放映厅 / 唱片台 / 游乐场 的动态摘要直跳）、04 往期默契。顶部细线齿轮打开右侧**设置抽屉**：双方昵称、在一起的日子、下次见面日期，本地模式下还有「切换视角」。 |
| **放映厅** | 深色电影幕布 + 克制的半透明**飘屏弹幕**与传输线式快捷反应（哈哈 / 感动 / 抱抱 / 吓人 / 收藏）；等宽 `00:00:00` 的 **3·2·1 同步开播倒计时**；极简**今晚的电影票**（虚线撕口票根、片长 / 类型 / 双人票、外部观看链接、`看完啦 · 盖一张票根章`）；发丝下划线标签切换**片单 / 票根墙**；**随机抽片转盘**；票根墙支持 1–5 颗心评分，两个人都给到 4 心以上会盖上「双箭头心动」印章并触发双红心动画。 |
| **唱片台** | 哑光黑唱片封套 + CSS 同心纹**旋转黑胶**（播放时转动）；曲目表（等宽序号、歌手、`30 秒试听`、播放 / 红心、Apple Music 链接，附 `Preview provided courtesy of iTunes` 署名）；**Braun / Teenage Engineering 风白噪音混音台**（雨声、风声、虫鸣、黑胶底噪、壁炉五路细线推子，完全由 Web Audio 离线合成）；**点歌留言**（点歌 + 「为什么想放给你听」+ 红心，两边都红心触发双红心碰撞）。 |
| **游乐场** | 王者风段位条：青铜萌爪 → 白银喵汪 → 黄金搭档 → 铂金拍档 → 钻石心动 → 星耀神仙 → 最强王者（总胜场、当前连胜、小爪爪、升级进度）。2×2 编辑式游戏索引：**五子棋**（15×15 暖木棋盘，联网回合 / 人机试玩 / 本地双人，服务端判胜负）、**黄金矿工**（60 秒 Canvas 甩钩，深灰矿洞与哑光金块 / 钻石 / 石头 / 神秘袋 / TNT，共享抢分榜与 MVP）、**你画我猜**（Canvas 画板：8 个低饱和色点、3 档笔刷、橡皮、撤销、清空，抽词作画后对方来猜）、**记忆翻牌**（6 对线性图案，3D 翻牌、连击计时、共享最快用时榜）。 |
| **今日问答（原信箱）** | 直接长在小院索引第一格：两个人在各自设备上私下各写一个答案，**都写完才会一起翻开**，已解锁前对方答案显示为锁条；内置 30 道温暖有趣的中文问题与往期默契存档。 |

底部是 4 项极窄毛玻璃导航（小院 / 放映 / 唱片 / 游乐），带 `safe-area-inset-bottom`，选中态是细小的陶土色刻度线而不是厚重色块。

---

## 本地运行（Flask，两人共用一个院子）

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
- 谁先打开谁是「小猫」（A），第二位打开的是「小狗」（B），昵称在右上角「设置」抽屉里随时可改。

### 后端接口一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/` | 返回 `index.html` |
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

## 不运行后端也能玩（静态页 / GitHub Pages）

`index.html` 可以直接双击打开，或者丢到任何静态托管（GitHub Pages、Netlify、Vercel、对象存储……）；`assets/` 目录记得一起带上：

- 页面会先尝试 `fetch("api/load")`；拿不到后端时**静默切换为本地模式**（不会弹任何报错）。
- 本地模式下所有操作（投心情、问答、弹幕、片单、票根、点歌、四款游戏、你画我猜……）都完整可用，数据保存在浏览器 `localStorage`（键名 `yard.local.v2`）。
- 本地模式里右上角「设置」抽屉底部有一个 **「切换到小狗 / 小猫视角」** 按钮：在同一个浏览器开两个标签页（各自选不同视角），就能体验「两个人」一起解锁每日问答、五子棋回合、你画我猜的完整互动；两个标签页之间会实时同步。
- 想清空本地数据：在浏览器控制台执行 `localStorage.removeItem('yard.local.v2')` 后刷新。

### 部署到 GitHub Pages

把本目录 `couple-yard/` 推到 GitHub 仓库（例如 `main` 分支根目录），在仓库 Settings → Pages 里选择 `Deploy from a branch → main → / (root)` 即可（或用 API：`gh api -X POST repos/<owner>/couple-yard/pages -F source[branch]=main -F source[path]=/`）。`app.py` 与 `README.md` 留在仓库里不影响 Pages 访问，`index.html` 会自动走本地模式。

开启后的访问地址是：`https://<你的 GitHub 用户名>.github.io/couple-yard/`。

---

## 目录结构

```
couple-yard/
├── index.html          # 单文件前端：全部样式 / 交互 / 本地模式后端（localStorage）
├── app.py              # 可选后端：Flask + SQLite，也负责在 / 提供 index.html
├── README.md           # 本文件
├── assets/
│   ├── hero-day.jpg    # 清晨主视觉（1248×832，网页 JPEG q84）
│   ├── hero-night.jpg  # 入夜主视觉（1248×832，网页 JPEG q84）
│   └── *.png           # 原图备份，已加入 .gitignore 不随仓库提交
└── data/               # 运行后自动生成（yard.db），已加入 .gitignore
```

## 关于 Apple Music 试听

页面里的 5 首试听曲目（trackId：`1193701400` Perfect · `1440858129` Fly Me to the Moon · `388128266` Can't Help Falling In Love · `1440864172` City of Stars · `467980724` A Thousand Years）的 `trackId` 与 `trackViewUrl` 均来自 Apple 官方 iTunes Search API 核对，页面标注了「30 秒试听」、按 Apple 要求附上「在 Apple Music 听完整版」链接与 `Preview provided courtesy of iTunes` 署名。

- **Flask 模式**：`<audio src="preview/apple/us/{trackId}.m4a">` 由 `app.py` 302 重定向到 Apple 官方 CDN 播放，不落地保存音频。
- **本地模式 / GitHub Pages**：`<audio>` 直接使用 Apple 官方返回的预览地址播放。
- 播放器都是 `preload="none"`，点了播放才开始加载；如果网络或地区导致试听不可用，只会是播放器无声，其他功能不受影响。完整歌曲请点「在 Apple Music 听完整版」。

## 说明与边界

- 这是为两个人设计的小院：服务端用请求头 `X-User` 区分两台设备（同一个浏览器/设备会被视为同一个人），没有登录和密码；**不要把它当成私密聊天室**，放在公网时请只把地址告诉对方。
- 「同步开播」用的是双方设备各自的时钟，设备时间差几秒的话倒计时也会差几秒；弹幕与状态刷新在 Flask 模式下约 12 秒轮询一次，本地模式约 2.5 秒，也可以手动点一下刷新。
- 白噪音完全由浏览器 Web Audio 实时合成（首次需要点一下开关或拖一下音量才会出声，这是浏览器的自动播放策略）；旧浏览器不支持 `AudioContext` 时会温柔提示。
- 你画我猜的画作压缩为 JPEG 上传（服务端单张上限 150 KB，本地模式存 localStorage），每个院子只保留最近 6 轮。
- 头像 / 卡片里的用户输入全部走 `textContent`，不拼接 HTML；`innerHTML` 只用于页面自己生成的静态 SVG 图标。
