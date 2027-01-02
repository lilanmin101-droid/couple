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
