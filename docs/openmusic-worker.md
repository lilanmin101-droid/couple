# OpenMusic 中转 Worker（Cloudflare 免费版）· 留声机备用音源

> **零密钥、零硬编码**：这个 Worker 不在代码里写任何 Cookie、密码或 Token；你自己的 OpenMusic 会话 Cookie 只放在 Cloudflare 的 **Secret 环境变量 `OPENMUSIC_COOKIE`** 里。
>
> **它现在不接入 v7.1 的搜索逻辑**：小院留声机默认走 `music.op.wiki` 四平台（Apple Music / 网易云 / B站 / YouTube），完全不需要这个 Worker。它是给以后想听 QQ 音乐 / 更多音源时，由**你自己**动手部署的只读中转，绝不在页面上加任何「去 OpenMusic 跳转」按钮。

- 配套文件：同目录 [`openmusic-worker.js`](./openmusic-worker.js)（与下面代码块一字不差，可直接复制整段粘贴到 Cloudflare Worker）
- 仅允许来源：`https://lilanmin101-droid.github.io`（可用 `ALLOWED_ORIGIN` 追加，英文逗号分隔）
- 仅转发到：`https://music.qqovo.cn` / `https://qqovo.top`（可用 `OPENMUSIC_UPSTREAM` 二选一）
- 仅放行只读音乐接口：`/api/meting`（搜索 search / 播放 url / 歌词 lrc / 封面 pic）、`/api/music/hot`、`/api/music/suggestions`、`/api/music/toplist/netease`、`/api/music/netease/playlists/meta|search`、`/api/music/sources`、`/api/music/quality-capabilities`、`/api/music/kugou/search|song`、`/api/music/albums/search`、`/api/media-proxy`、`/api/qishui-source`、`POST /api/music/song-link`、`POST /api/music/lyrics/translate`、`/api/health`；账号、房间、聊天、管理后台等路径一律 `403 path_not_allowed`。

---

## 一、可直接粘贴的 `openmusic-worker.js`

```js
/**
 * openmusic-worker.js · OpenMusic 只读中转（Cloudflare Worker 免费版）
 * ---------------------------------------------------------------------------
 * 作用：让小院留声机从 https://lilanmin101-droid.github.io 直连你**自己的**
 *      OpenMusic 会话（music.qqovo.cn / qqovo.top），只做只读音乐接口转发：
 *        · /api/meting（搜索 search / 播放 url / 歌词 lrc / 封面 pic）
 *        · /api/music/hot · suggestions · sources · quality-capabilities
 *        · /api/music/toplist/netease · netease/playlists/meta|search
 *        · /api/music/kugou/search|song · albums/search
 *        · /api/media-proxy · /api/qishui-source
 *        · POST /api/music/song-link · /api/music/lyrics/translate
 *        · /api/health
 *      其余账号、房间、聊天、管理后台等路径一律拒绝（403）。
 *
 * 密钥与隐私：
 *      · 不在代码里写死任何 Cookie / 密码 / Token。
 *      · 你的会话 Cookie 只放在 Worker 的 Secret 环境变量 OPENMUSIC_COOKIE 里。
 *      · 不把上游的 Set-Cookie 回传给浏览器，不记录 Cookie 日志。
 *
 * 可选环境变量（Settings → Variables and Secrets）：
 *      · OPENMUSIC_COOKIE   【必填 · Secret】你自己登录 OpenMusic 后浏览器里的
 *                            Cookie 请求头整串（含 openmusic_account_session 等）。
 *      · ALLOWED_ORIGIN     【可选 · Text】允许跨域的来源，多个用英文逗号分隔；
 *                            不填默认就是 https://lilanmin101-droid.github.io
 *      · OPENMUSIC_UPSTREAM 【可选 · Text】上游地址：https://music.qqovo.cn（默认）
 *                            或 https://qqovo.top
 *      · OPENMUSIC_HEALTH_PROBE 【可选 · Text】设为 0 时 /health 不去探测上游
 *
 * 部署步骤见同目录 openmusic-worker.md。
 */

const DEFAULT_ALLOWED_ORIGIN = 'https://lilanmin101-droid.github.io';
const DEFAULT_UPSTREAMS = ['https://music.qqovo.cn', 'https://qqovo.top'];
const ALLOWED_UPSTREAM_HOSTS = new Set(['music.qqovo.cn', 'qqovo.top']);
const EXPOSE_HEADERS = [
  'Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges',
  'Content-Disposition', 'ETag', 'Cache-Control', 'Last-Modified'
].join(', ');

/* 只读 GET 路径白名单（逐条锚定，不做前缀放行） */
const ALLOW_GET = [
  /^\/api\/health$/,
  /^\/api\/meting$/,
  /^\/api\/media-proxy$/,
  /^\/api\/qishui-source$/,
  /^\/api\/music\/(?:hot|suggestions|sources|quality-capabilities|song-link|lyrics\/translate)$/,
  /^\/api\/music\/toplist\/netease$/,
  /^\/api\/music\/netease\/playlists\/(?:meta|search)$/,
  /^\/api\/music\/kugou\/(?:search|song)$/,
  /^\/api\/music\/albums\/search$/
];
/* 只放行两个只读 POST（解析歌曲链接 / 歌词翻译），其余 POST 一律拒绝 */
const ALLOW_POST = [
  /^\/api\/music\/song-link$/,
  /^\/api\/music\/lyrics\/translate$/
];

function allowedOrigins(env) {
  const extra = String((env && env.ALLOWED_ORIGIN) || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter((s) => s === '*' || /^https?:\/\/[^\s/]+$/i.test(s));
  const list = [DEFAULT_ALLOWED_ORIGIN];
  extra.forEach((o) => { if (!list.includes(o)) list.push(o); });
  return list;
}

function upstreams(env) {
  const custom = String((env && env.OPENMUSIC_UPSTREAM) || '').trim().replace(/\/+$/, '');
  const list = [];
  if (custom) {
    try {
      const u = new URL(custom);
      if (u.protocol === 'https:' && ALLOWED_UPSTREAM_HOSTS.has(u.hostname.toLowerCase()) && u.pathname === '/') {
        list.push(u.origin);
      }
    } catch (e) { /* 忽略畸形值，回退默认 */ }
  }
  if (!list.length) DEFAULT_UPSTREAMS.forEach((x) => list.push(x));
  return list;
}

function corsHeaders(origin, allowAny) {
  const h = new Headers();
  h.set('Access-Control-Allow-Origin', allowAny ? '*' : origin);
  h.set('Access-Control-Expose-Headers', EXPOSE_HEADERS);
  h.set('Vary', 'Origin');
  return h;
}

function jsonResponse(data, status, cors) {
  const h = new Headers(cors || {});
  h.set('Content-Type', 'application/json; charset=utf-8');
  h.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(data, null, 2), { status: status || 200, headers: h });
}

function isAllowedPath(method, pathname) {
  if (!pathname || pathname.includes('..') || pathname.includes('//') || pathname.includes('\\')) return false;
  if (method === 'GET' || method === 'HEAD') return ALLOW_GET.some((re) => re.test(pathname));
  if (method === 'POST') return ALLOW_POST.some((re) => re.test(pathname));
  return false;
}

function cleanCookie(raw) {
  return String(raw || '').replace(/[\r\n]/g, '').trim();
}

async function probeUpstream(base, cookie) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const headers = new Headers({ Accept: 'application/json' });
    if (cookie) headers.set('Cookie', cookie);
    const res = await fetch(base + '/api/health', { method: 'GET', headers, signal: ctrl.signal });
    let body = null;
    try { body = await res.json(); } catch (e) { body = null; }
    return { base, reachable: true, status: res.status, ok: res.ok, upstream: body && typeof body === 'object' ? body : null };
  } catch (e) {
    return { base, reachable: false, status: 0, ok: false, error: String((e && e.message) || e) };
  } finally {
    clearTimeout(timer);
  }
}

async function proxyTo(base, url, request, env, cors) {
  const target = new URL(url.pathname + url.search, base);
  const cookie = cleanCookie(env.OPENMUSIC_COOKIE);
  const headers = new Headers();

  /* 只带必要的请求头，绝不把浏览器的 Cookie / Authorization 转给上游 */
  const PASS = ['accept', 'accept-language', 'content-type', 'range', 'if-range', 'if-none-match', 'if-modified-since', 'user-agent'];
  PASS.forEach((name) => {
    const v = request.headers.get(name);
    if (v) headers.set(name, v);
  });
  if (!headers.has('user-agent')) headers.set('User-Agent', 'Mozilla/5.0 (compatible; YardOpenMusicRelay/1.0)');
  headers.set('Cookie', cookie);
  headers.set('Referer', base + '/');
  headers.set('Origin', base);

  let body;
  if (request.method === 'POST') {
    const buf = await request.arrayBuffer();
    if (buf.byteLength > 256 * 1024) return jsonResponse({ ok: false, error: 'body_too_large' }, 413, cors);
    body = buf;
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  let upstream;
  try {
    upstream = await fetch(target.toString(), {
      method: request.method,
      headers,
      body,
      redirect: 'follow',
      signal: ctrl.signal
    });
  } finally {
    clearTimeout(timer);
  }

  const out = new Headers();
  const KEEP = [
    'content-type', 'content-length', 'content-range', 'accept-ranges',
    'content-disposition', 'etag', 'last-modified', 'content-encoding'
  ];
  KEEP.forEach((name) => {
    const v = upstream.headers.get(name);
    if (v) out.set(name, v);
  });
  if (!out.has('cache-control')) out.set('cache-control', 'no-store');
  /* 响应侧 CORS：浏览器可读、支持 Range 拖动播放 */
  out.set('Access-Control-Allow-Origin', cors.get('Access-Control-Allow-Origin'));
  out.set('Access-Control-Expose-Headers', EXPOSE_HEADERS);
  out.set('Vary', 'Origin');
  /* 注意：不回传 Set-Cookie，避免会话凭证落进浏览器或日志 */

  return new Response(request.method === 'HEAD' ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: out
  });
}

export default {
  async fetch(request, env) {
    env = env || {};
    const url = new URL(request.url);
    const origin = (request.headers.get('Origin') || '').trim();
    const allowed = allowedOrigins(env);
    const allowAny = allowed.includes('*');
    const originOk = !origin || allowAny || allowed.includes(origin);
    const responseOrigin = allowAny ? '*' : (originOk && origin ? origin : allowed[0]);
    const cors = corsHeaders(responseOrigin, allowAny);

    /* 1) 连通性自检：GET /health（可选 probe=1 深度探测上游） */
    if (url.pathname === '/health' && (request.method === 'GET' || request.method === 'HEAD')) {
      const cookie = cleanCookie(env.OPENMUSIC_COOKIE);
      const ups = upstreams(env);
      const payload = {
        ok: true,
        service: 'openmusic-cors-worker',
        cookieConfigured: Boolean(cookie),
        allowedOrigins: allowed,
        upstreams: ups,
        time: new Date().toISOString()
      };
      if (!originOk) return jsonResponse({ ok: false, error: 'origin_not_allowed', origin }, 403, {});
      const doProbe = (url.searchParams.get('probe') === '1') && String(env.OPENMUSIC_HEALTH_PROBE || '') !== '0';
      if (doProbe) payload.upstream = await probeUpstream(ups[0], cookie);
      return jsonResponse(payload, 200, cors);
    }

    /* 2) CORS 预检 */
    if (request.method === 'OPTIONS') {
      if (!originOk) return jsonResponse({ ok: false, error: 'origin_not_allowed', origin }, 403, {});
      const pre = new Headers(cors);
      pre.set('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS');
      pre.set('Access-Control-Allow-Headers', request.headers.get('Access-Control-Request-Headers') || 'Content-Type, Range, Accept');
      pre.set('Access-Control-Max-Age', '86400');
      return new Response(null, { status: 204, headers: pre });
    }

    /* 3) 来源校验 */
    if (!originOk) {
      return jsonResponse({ ok: false, error: 'origin_not_allowed', origin }, 403, {});
    }

    /* 4) 只读路径白名单 */
    if (!isAllowedPath(request.method, url.pathname)) {
      return jsonResponse({ ok: false, error: 'path_not_allowed', method: request.method, path: url.pathname }, 403, cors);
    }

    /* 5) 必须已配置自己的 Cookie Secret */
    if (!cleanCookie(env.OPENMUSIC_COOKIE)) {
      return jsonResponse({
        ok: false,
        error: 'missing_secret',
        hint: '请在 Cloudflare Worker 的 Settings → Variables and Secrets 添加 Secret：OPENMUSIC_COOKIE（你自己登录 OpenMusic 后的 Cookie 请求头整串）'
      }, 500, cors);
    }

    /* 6) 依次尝试上游（默认先 music.qqovo.cn，再 qqovo.top） */
    const ups = upstreams(env);
    let lastErr = '';
    for (const base of ups) {
      try {
        return await proxyTo(base, url, request, env, cors);
      } catch (e) {
        lastErr = String((e && e.message) || e);
        if (/abort/i.test(lastErr)) lastErr = 'upstream_timeout';
      }
    }
    return jsonResponse({ ok: false, error: 'upstream_unreachable', detail: lastErr, tried: ups }, 502, cors);
  }
};
```

---

## 二、3 分钟中文部署步骤

**准备**：一个免费 Cloudflare 账号；以及你在浏览器里已登录的自己的 OpenMusic（`https://music.qqovo.cn` 或 `https://qqovo.top`）会话。

1. **取得你自己的 Cookie（只复制进 Cloudflare Secret，别发人、别进仓库）**
   - 浏览器打开你平时用的 OpenMusic 站点并登录，进任意房间、随手搜一次歌；
   - 按 `F12` → `Network（网络）` → 点任意一条 `/api/meting?...` 或 `/api/music/...` 请求 → 右侧 `Request Headers（请求标头）` → 复制 **`Cookie:` 后面整串**（通常含 `openmusic_account_session=...`、身份 uid/token 等）。
2. **创建 Worker**：打开 [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages** → **Create** → **Create Worker** → 名字随意（例如 `openmusic-relay`）→ **Deploy**。
3. **粘贴代码**：点 **Edit code（编辑代码）** → 全选删除 → 粘贴上面整段 `openmusic-worker.js` → **Deploy**。
4. **加 Secret**：回到这个 Worker → **Settings** → **Variables and Secrets** → **Add** → 类型选 **Secret**，变量名填 `OPENMUSIC_COOKIE`，值粘贴第 1 步的 Cookie 整串 → **Deploy / Save**。
   - 可选 Text 变量：`ALLOWED_ORIGIN`（追加允许来源，逗号分隔）、`OPENMUSIC_UPSTREAM`（`https://qqovo.top` 可切上游）、`OPENMUSIC_HEALTH_PROBE=0`（关闭 `/health` 的上游探测）。
5. **验证连通性**：浏览器打开
   - `https://openmusic-relay.<你的子域>.workers.dev/health` → 看到 `"ok": true` 且 `"cookieConfigured": true`；
   - `https://openmusic-relay.<你的子域>.workers.dev/health?probe=1` → 多出 `upstream.reachable: true`；
   - 试搜一首：`https://openmusic-relay.<你的子域>.workers.dev/api/meting?server=netease&type=search&id=晴天`（把中文换成 URL 编码也行）；
   - 试播整首：用搜索结果里的歌曲 id 访问 `.../api/meting?server=netease&type=url&id=<歌曲id>`（返回音频流，支持 `Range` 拖动）。
6. **拿到地址**：`https://<Worker 名>.<你的子域>.workers.dev` 就是中转地址。以后要接进留声机时，让它作为音源 base URL 去请求 `/api/meting?...` 即可；**现阶段不用改小院任何设置**。

---

## 三、它做了什么 / 不做什么

- ✅ 正确处理 `OPTIONS` 预检，回 `Access-Control-Allow-Origin`（回显允许的来源）、`Access-Control-Expose-Headers: Content-Type, Content-Length, Content-Range, Accept-Ranges, Content-Disposition, ETag, Cache-Control, Last-Modified`，`Range`/`If-Range` 原样透传、`206 Partial Content` 透传（可拖动进度条听整首）。
- ✅ 用 Worker Secret `OPENMUSIC_COOKIE` 注入你自己的会话 Cookie；**浏览器发来的 Cookie / Authorization 一概丢弃**，不会把你的登录态转给上游。
- ✅ 不回传上游的 `Set-Cookie`，不打印 Cookie 日志。
- ✅ 上游先试 `https://music.qqovo.cn`，网络报错/超时（25 秒）自动切 `https://qqovo.top`；`OPENMUSIC_UPSTREAM` 只接受这两个域名，写别的会回退默认。
- ❌ 不提供账号登录、房间、聊天、上传、管理后台等任何写路径（`403 path_not_allowed`）。
- ❌ 不在前端或仓库存 Cookie；页面代码不需要也不应该出现任何密码。

---

## 四、安全提醒

- `OPENMUSIC_COOKIE` 相当于你的个人登录凭证：只放进 Cloudflare Secret，别写进文件、截图或聊天。
- 怀疑泄露时：在 OpenMusic 里退出登录（旧会话即失效），重新登录后按第 1 步再复制新 Cookie，回 Cloudflare 更新 Secret 即可。
- Cloudflare Workers 免费版每天 10 万次请求、无需信用卡；`*.workers.dev` 在部分网络下可能不稳定，属正常现象。
- 上游若回 `401 {"code":"ACCOUNT_AUTH_REQUIRED","error":"请先登录账户"}`，通常只是 Cookie 过期或复制时漏了身份 Cookie：重新登录、整串复制并更新 Secret。

## 五、常见返回码排查

| 返回 | 含义 | 处理 |
|---|---|---|
| `200`（`/health`） | Worker 正常 | `cookieConfigured` 须为 `true` |
| `403 origin_not_allowed` | 页面来源不在白名单 | 确认从 `https://lilanmin101-droid.github.io` 调，或加 `ALLOWED_ORIGIN` |
| `403 path_not_allowed` | 路径不在只读白名单 | 只支持 `/api/meting` 等上面列出的只读路径 |
| `500 missing_secret` | 没配 `OPENMUSIC_COOKIE` | 按步骤 4 添加 Secret 后重新 Deploy |
| `502 upstream_unreachable` | 两个上游都连不上/超时 | 稍后重试，或看 `/health?probe=1` |
| 上游 `401 ACCOUNT_AUTH_REQUIRED` | Cookie 过期/不完整 | 重新获取并更新 `OPENMUSIC_COOKIE` |

---

## 六、本地自检记录（2026-01-02）

- 在 Chromium 里以 ES Module 导入 `docs/openmusic-worker.js` 并模拟 25 条请求：CORS 预检、来源拦截、白名单（放行只读 / 拒绝 `/api/rooms`、`/api/account/*`、`/api/chat/*`、后台、路径穿越）、Secret 注入且不透传浏览器 Cookie、Range 透传、`Set-Cookie` 剥离、上游故障回退 `qqovo.top`、未配 Secret 报错、`/health?probe=1` 全部通过（25/25）。
- 真实上游需要你自己的 Cookie Secret 才能联调；本仓库不包含任何真实 Cookie。
