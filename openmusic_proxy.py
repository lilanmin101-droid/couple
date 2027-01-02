# -*- coding: utf-8 -*-
"""OpenMusic (qqovo.top) 只读音乐代理 · v10

- 会话 Cookie 只从环境变量 / 服务器 .env 的 OPENMUSIC_COOKIE 读取，绝不写进代码或日志。
- 只放行只读音乐接口白名单（搜歌 / 热歌 / 歌词 / 歌曲直链 / 封面 / 媒体代理等），
  账号、房间、聊天、管理后台等路径一律 403。
- 不回传上游 Set-Cookie；浏览器带来的 Cookie 一律丢弃。
- 未配置 Cookie 或上游 401/403 → JSON {ok:false, reason:"need_cookie"}（HTTP 200，前端静默降级）。
"""
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request

UPSTREAMS = ["https://qqovo.top", "https://music.qqovo.cn"]
ENV_NAME = "OPENMUSIC_COOKIE"
BODY_LIMIT = 256 * 1024
TIMEOUT = 12

# 只读 GET 路径（相对于 /api/，逐条锚定，不做前缀放行）
ALLOW_GET = [
    re.compile(r"^health$"),
    re.compile(r"^meting$"),
    re.compile(r"^media-proxy$"),
    re.compile(r"^qishui-source$"),
    re.compile(r"^music/(?:hot|suggestions|sources|quality-capabilities|song-link|lyrics/translate)$"),
    re.compile(r"^music/toplist/netease$"),
    re.compile(r"^music/netease/playlists/(?:meta|search)$"),
    re.compile(r"^music/kugou/(?:search|song)$"),
    re.compile(r"^music/albums/search$"),
]
# 只放行两个只读 POST（解析歌曲链接 / 歌词翻译）
ALLOW_POST = [
    re.compile(r"^music/song-link$"),
    re.compile(r"^music/lyrics/translate$"),
]
KEEP_RESP_HEADERS = (
    "content-type", "content-length", "content-range", "accept-ranges",
    "content-disposition", "cache-control", "last-modified", "etag",
)

_cookie_cache = {"key": None, "val": "", "at": 0}
_health_cache = {"at": 0, "val": None}


# ---------------------------------------------------------------------------
# 会话 Cookie：环境变量优先，其次服务器 .env（Wispbyte 面板的 Environment file）
# ---------------------------------------------------------------------------
def _env_candidates():
    here = os.path.dirname(os.path.abspath(__file__))
    data_dir = os.environ.get("DATA_DIR") or os.path.join(here, "data")
    return [
        os.environ.get("OPENMUSIC_ENV_FILE") or "",
        os.path.join(here, ".env"),
        os.path.join(os.path.dirname(data_dir), ".env"),
        "/home/container/.env",
        os.path.join(os.getcwd(), ".env"),
    ]


def _read_dotenv(path):
    try:
        with open(path, "r", encoding="utf-8", errors="ignore") as f:
            for line in f:
                s = line.strip()
                if not s or s.startswith("#") or s.startswith("export "):
                    continue
                name, sep, val = s.partition("=")
                if sep and name.strip() == ENV_NAME:
                    val = val.strip()
                    if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
                        val = val[1:-1]
                    return val
    except Exception:
        return ""
    return ""


def om_cookie():
    raw = os.environ.get(ENV_NAME) or ""
    if raw.strip():
        return re.sub(r"[\r\n]+", "", raw).strip()
    now = time.time()
    key = None
    try:
        key = "|".join("%s:%s" % (p, os.path.getmtime(p)) for p in _env_candidates() if p and os.path.isfile(p))
    except Exception:
        key = None
    if key is not None and key == _cookie_cache["key"] and now - _cookie_cache["at"] < 5:
        return _cookie_cache["val"]
    val = ""
    for p in _env_candidates():
        if p and os.path.isfile(p):
            val = _read_dotenv(p)
            if val:
                break
    val = re.sub(r"[\r\n]+", "", val).strip()
    _cookie_cache.update({"key": key, "val": val, "at": now})
    return val


# ---------------------------------------------------------------------------
# 请求上游
# ---------------------------------------------------------------------------
class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


_opener = urllib.request.build_opener(_NoRedirect)


def _path_allowed(method, rest):
    if not rest or ".." in rest or "//" in rest or "\\" in rest:
        return False
    if method in ("GET", "HEAD"):
        return any(r.match(rest) for r in ALLOW_GET)
    if method == "POST":
        return any(r.match(rest) for r in ALLOW_POST)
    return False


def _open(rest, method, body, cookie, extra_headers):
    """返回 (base, response|None, err_code, err_detail)；遇到 3xx 时返回 HTTPError 交给调用方。"""
    last_err = "upstream_unreachable"
    for base in UPSTREAMS:
        target = base + "/api/" + rest
        if extra_headers.get("_qs"):
            target += "?" + extra_headers["_qs"]
        headers = {
            "Accept": extra_headers.get("accept") or "application/json",
            "User-Agent": "Mozilla/5.0 (compatible; YardMusicRelay/1.0)",
            "Cookie": cookie,
            "Referer": base + "/",
            "Origin": base,
        }
        for k in ("content-type", "range", "if-range", "accept-language"):
            if extra_headers.get(k):
                headers[k] = extra_headers[k]
        req = urllib.request.Request(target, data=body if method == "POST" else None, headers=headers, method=method)
        try:
            return base, _opener.open(req, timeout=TIMEOUT), 0, ""
        except urllib.error.HTTPError as e:
            if e.code in (301, 302, 303, 307, 308):
                return base, e, 0, ""
            if e.code in (401, 403):
                return base, e, e.code, "need_cookie"
            return base, e, e.code, "http_%d" % e.code
        except Exception as e:
            last_err = "net:%s" % str(e)[:80]
            continue
    return "", None, 0, last_err


def _probe_ready(cookie):
    """带 Cookie 探测一下上游是否认可（结果缓存 90 秒）。"""
    now = time.time()
    if _health_cache["val"] is not None and now - _health_cache["at"] < 90:
        return _health_cache["val"]
    qs = urllib.parse.urlencode({"server": "tencent", "type": "search", "id": "晴天"})
    base, resp, code, detail = _open("meting", "GET", None, cookie, {"_qs": qs})
    val = {"ready": False, "reason": "upstream_unreachable", "upstream": base}
    if resp is not None and code == 0:
        try:
            raw = resp.read(4096)
            val = {"ready": True, "reason": "", "upstream": base}
            if raw.lstrip().startswith(b"{"):
                try:
                    j = json.loads(raw.decode("utf-8", "ignore"))
                except Exception:
                    j = None
                if isinstance(j, dict) and j.get("code") == "ACCOUNT_AUTH_REQUIRED":
                    val = {"ready": False, "reason": "need_cookie", "upstream": base}
        except Exception:
            pass
    elif code in (401, 403):
        val = {"ready": False, "reason": "need_cookie", "upstream": base}
    _health_cache.update({"at": now, "val": val})
    return val


def _json_body(data):
    return json.dumps(data, ensure_ascii=False)


# ---------------------------------------------------------------------------
# Flask 路由注册
# ---------------------------------------------------------------------------
def register_openmusic(app):
    from flask import Response, jsonify, request

    def _json_resp(data, status=200):
        r = Response(_json_body(data), status=status, mimetype="application/json; charset=utf-8")
        r.headers["Cache-Control"] = "no-store"
        return r

    @app.route("/api/openmusic/health", methods=["GET"])
    def api_openmusic_health():
        cookie = om_cookie()
        if not cookie:
            return _json_resp({"ok": True, "configured": False, "ready": False, "reason": "need_cookie"})
        probe = _probe_ready(cookie)
        return _json_resp({
            "ok": True, "configured": True, "ready": bool(probe.get("ready")),
            "reason": probe.get("reason") or "",
        })

    @app.route("/api/openmusic/<path:rest>", methods=["GET", "HEAD", "POST", "OPTIONS"])
    def api_openmusic_proxy(rest):
        if request.method == "OPTIONS":
            return Response("", status=204)
        rest = (rest or "").strip("/")
        if not _path_allowed(request.method, rest):
            return _json_resp({"ok": False, "reason": "path_not_allowed"}, 403)
        cookie = om_cookie()
        if not cookie:
            return _json_resp({"ok": False, "reason": "need_cookie"})

        method = "GET" if request.method == "HEAD" else request.method
        body = None
        if method == "POST":
            body = request.get_data(cache=False)
            if len(body) > BODY_LIMIT:
                return _json_resp({"ok": False, "reason": "body_too_large"}, 413)
        extra = {"_qs": request.query_string.decode("utf-8", "ignore")}
        for k in ("accept", "content-type", "range", "if-range", "accept-language"):
            v = request.headers.get(k)
            if v:
                extra[k] = v

        base, resp, code, detail = _open(rest, method, body, cookie, extra)
        if resp is None:
            return _json_resp({"ok": False, "reason": "upstream_unreachable", "detail": detail})

        # 3xx：把上游跳转地址交给前端（type=url 走到这里就是一个可播放的音频直链）
        if code == 0 and getattr(resp, "status", 200) in (301, 302, 303, 307, 308):
            loc = resp.headers.get("Location") or resp.headers.get("location") or ""
            try:
                resp.close()
            except Exception:
                pass
            if loc:
                return _json_resp({"ok": True, "url": loc})
            return _json_resp({"ok": False, "reason": "empty_redirect"})

        if code in (401, 403):
            try:
                resp.close()
            except Exception:
                pass
            return _json_resp({"ok": False, "reason": "need_cookie"})

        if code != 0:
            # 其它上游错误：把上游 JSON 尽量透传（便于前端识别），否则给简洁错误
            try:
                raw = resp.read(8192)
            except Exception:
                raw = b""
            try:
                resp.close()
            except Exception:
                pass
            try:
                j = json.loads(raw.decode("utf-8", "ignore"))
                if isinstance(j, dict) and j.get("code") == "ACCOUNT_AUTH_REQUIRED":
                    return _json_resp({"ok": False, "reason": "need_cookie"})
                if isinstance(j, dict):
                    j.setdefault("ok", False)
                    return _json_resp(j, 200)
            except Exception:
                pass
            return _json_resp({"ok": False, "reason": "upstream_error", "status": code})

        status = getattr(resp, "status", 200)
        ctype = resp.headers.get("Content-Type") or "application/octet-stream"

        # type=url 的 JSON / 纯文本结果直接透传（前端会解析出 url）
        if rest == "meting":
            q = urllib.parse.parse_qs(request.query_string.decode("utf-8", "ignore"))
            t = (q.get("type") or [""])[0]
            if t == "url":
                try:
                    raw = resp.read(16384)
                finally:
                    try:
                        resp.close()
                    except Exception:
                        pass
                txt = raw.decode("utf-8", "ignore").strip()
                if txt.startswith("{"):
                    try:
                        j = json.loads(txt)
                        if isinstance(j, dict) and j.get("code") == "ACCOUNT_AUTH_REQUIRED":
                            return _json_resp({"ok": False, "reason": "need_cookie"})
                    except Exception:
                        pass
                r = Response(raw, status=200, mimetype=ctype.split(";")[0] or "text/plain")
                r.headers["Cache-Control"] = "no-store"
                return r

        def gen():
            try:
                while True:
                    chunk = resp.read(64 * 1024)
                    if not chunk:
                        break
                    yield chunk
            finally:
                try:
                    resp.close()
                except Exception:
                    pass

        out = Response(gen(), status=status, mimetype=ctype.split(";")[0] or "application/octet-stream")
        for k in KEEP_RESP_HEADERS:
            v = resp.headers.get(k)
            if v:
                out.headers[k] = v
        if "content-type" in resp.headers:
            out.headers["Content-Type"] = resp.headers["Content-Type"]
        if "cache-control" not in resp.headers:
            out.headers["Cache-Control"] = "no-store"
        # 注意：不回传 Set-Cookie
        out.headers.pop("Set-Cookie", None)
        return out
