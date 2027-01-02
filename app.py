# -*- coding: utf-8 -*-
"""猫狗的四季小院 · backend
Flask + SQLite (stdlib only). Everything that has to last lives in DATA_DIR/yard.db.
GET /api/load is a deterministic snapshot of the shared yard (no clock in the answer).
"""
import os
import re
import json
import time
import random
import base64
import hashlib
import sqlite3
from datetime import datetime, timezone, timedelta

from flask import Flask, jsonify, request, Response, abort, redirect, g, send_from_directory

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
INDEX_PATH = os.path.join(BASE_DIR, "index.html")
DATA_DIR = os.environ.get("DATA_DIR") or os.path.join(BASE_DIR, "data")
DB_PATH = os.path.join(DATA_DIR, "yard.db")
TZ = timezone(timedelta(hours=8))

app = Flask(__name__)
try:
    app.json.ensure_ascii = False
except Exception:  # older Flask
    app.config["JSON_AS_ASCII"] = False

# ----------------------------------------------------------------------------
# Static banks
# ----------------------------------------------------------------------------
MOODS = {
    "开心": "#f6c453",
    "想你": "#f28ba8",
    "元气": "#7fd1a6",
    "犯困": "#b9a8e8",
    "小委屈": "#8cc4e8",
    "平淡": "#d9cdb8",
}
MOOD_NOTES = {
    "开心": "今天的开心，分你一半",
    "想你": "忽然很想你，就投一颗",
    "元气": "满格元气，冲呀",
    "犯困": "眼皮打架，准备躺平",
    "小委屈": "有一点点小委屈，想要抱抱",
    "平淡": "平平淡淡也很好",
}

QUESTIONS = [
    "如果我们的故事拍成电影，你希望片名叫什么？",
    "你觉得我们之间最默契的瞬间是哪一个？",
    "这周有哪一个小瞬间让你想到了我？",
    "如果现在能立刻传送到我身边，你最想先做什么？",
    "我们下次见面，你最想一起吃什么？",
    "用一个词形容今天的心情，会是什么？",
    "你手机相册里最喜欢的一张我们的合照是怎样的？",
    "如果一起养一只宠物，它叫什么名字？",
    "你觉得我看你的时候，最先注意到的是什么？",
    "最近有没有哪首歌，一听就想起我？",
    "如果可以一起去任何一个地方旅行，明天就出发，去哪？",
    "你偷偷觉得我最可爱的小习惯是什么？",
    "我们第一次见面时，你的第一印象是什么？",
    "今晚的月亮，你想对它许什么愿？",
    "你最近学会的最想分享给我的一件小事是什么？",
    "如果给我们的未来小院添一样东西，你选什么？",
    "你觉得我笑起来最像什么季节？",
    "我们吵架后，你最希望我怎么哄你？",
    "有哪一句话，你一直想对我说但还没说出口？",
    "你觉得我们俩谁更粘人？证据呢？",
    "周末窝在一起的话，理想的一天是怎么过的？",
    "你最近一次偷偷想我，是在做什么的时候？",
    "如果送我一件不用花钱的礼物，你会送什么？",
    "你觉得十年后的我们，会在哪里、在做什么？",
    "我们之间最像哪一部电影或哪首歌？",
    "今天有没有什么想吐槽的，说给我听听？",
    "你最喜欢我身上的三个小地方？",
    "如果我们的四季小院有一扇门牌，上面写什么？",
    "下次视频通话，你想和我一起做什么？",
    "你觉得「想念」是什么味道的？",
]

PICTIONARY_WORDS = [
    "小猫", "小狗", "月亮", "烟花", "火锅", "奶茶", "彩虹", "雪人", "秋千", "风筝",
    "玫瑰", "蛋糕", "星星", "雨伞", "冰淇淋", "单车", "电影票", "行李箱", "摩天轮", "热气球",
    "草莓", "章鱼", "企鹅", "仙人掌", "呼啦圈", "爆米花", "蒲公英", "气球", "帆船", "路灯",
    "围巾", "长颈鹿",
]

BUILTIN_SONGS = [
    {
        "title": "Perfect", "artist": "Ed Sheeran", "track_id": "1193701400",
        "view_url": "https://music.apple.com/us/album/perfect/1193701079?i=1193701400&uo=4",
        "note": "第一次觉得「刚刚好」有了声音",
    },
    {
        "title": "Fly Me to the Moon", "artist": "Frank Sinatra", "track_id": "1440858129",
        "view_url": "https://music.apple.com/us/album/fly-me-to-the-moon-feat-count-basie-and-his-orchestra/1440858119?i=1440858129&uo=4",
        "note": "留声机转起来，像一起去了一趟月球",
    },
    {
        "title": "Can't Help Falling In Love", "artist": "Elvis Presley", "track_id": "388128266",
        "view_url": "https://music.apple.com/us/album/cant-help-falling-in-love/388127843?i=388128266&uo=4",
        "note": "老派情歌，适合靠着肩膀听",
    },
    {
        "title": "City of Stars", "artist": "Ryan Gosling & Emma Stone", "track_id": "1440864172",
        "view_url": "https://music.apple.com/us/album/city-of-stars/1440863506?i=1440864172&uo=4",
        "note": "看完电影的那个晚上，一路哼回家",
    },
    {
        "title": "A Thousand Years", "artist": "Christina Perri", "track_id": "467980724",
        "view_url": "https://music.apple.com/us/album/a-thousand-years/467980710?i=467980724&uo=4",
        "note": "想和你把每一年都听一遍",
    },
]

# ----------------------------------------------------------------------------
# DB
# ----------------------------------------------------------------------------

def now_ms():
    return int(time.time() * 1000)


def day_key(dt=None):
    dt = dt or datetime.now(TZ)
    return dt.strftime("%Y-%m-%d")


def day_offset(n):
    return day_key(datetime.now(TZ) - timedelta(days=n))


def question_for_day(day):
    idx = int(hashlib.md5(("yard:" + day).encode("utf-8")).hexdigest(), 16) % len(QUESTIONS)
    return idx, QUESTIONS[idx]


def db():
    """One SQLite connection per request; closed by teardown even on errors."""
    if "db" not in g:
        try:
            os.makedirs(DATA_DIR, exist_ok=True)
        except Exception:
            pass
        conn = sqlite3.connect(DB_PATH, timeout=10)
        conn.row_factory = sqlite3.Row
        g.db = conn
    return g.db


@app.teardown_appcontext
def _close_db(exc):
    conn = g.pop("db", None)
    if conn is not None:
        try:
            conn.close()
        except Exception:
            pass


SCHEMA = """
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS users(uid TEXT PRIMARY KEY, slot TEXT, seen_at INTEGER);
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS stats(slot TEXT PRIMARY KEY, paws INTEGER DEFAULT 0, wins INTEGER DEFAULT 0, streak INTEGER DEFAULT 0, best_streak INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS moods(id INTEGER PRIMARY KEY AUTOINCREMENT, slot TEXT, mood TEXT, note TEXT, day TEXT, t INTEGER);
CREATE TABLE IF NOT EXISTS answers(day TEXT, slot TEXT, qid INTEGER, ans TEXT, t INTEGER, PRIMARY KEY(day, slot));
CREATE TABLE IF NOT EXISTS pokes(id INTEGER PRIMARY KEY AUTOINCREMENT, slot TEXT, kind TEXT, t INTEGER);
CREATE TABLE IF NOT EXISTS watchlist(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, genre TEXT, runtime INTEGER, url TEXT, note TEXT, slot TEXT, t INTEGER);
CREATE TABLE IF NOT EXISTS stubs(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, genre TEXT, runtime INTEGER, ra INTEGER DEFAULT 0, rb INTEGER DEFAULT 0, nota TEXT DEFAULT '', noteb TEXT DEFAULT '', t INTEGER);
CREATE TABLE IF NOT EXISTS danmaku(id INTEGER PRIMARY KEY AUTOINCREMENT, slot TEXT, text TEXT, t INTEGER);
CREATE TABLE IF NOT EXISTS songs(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, artist TEXT, note TEXT, slot TEXT, t INTEGER, builtin INTEGER DEFAULT 0, track_id TEXT DEFAULT '', view_url TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS song_likes(song_id INTEGER, slot TEXT, PRIMARY KEY(song_id, slot));
CREATE TABLE IF NOT EXISTS gomoku(id INTEGER PRIMARY KEY CHECK(id=1), board TEXT, turn TEXT, status TEXT, winner TEXT, seq INTEGER, lastx INTEGER, lasty INTEGER, win TEXT);
CREATE TABLE IF NOT EXISTS scores(id INTEGER PRIMARY KEY AUTOINCREMENT, game TEXT, slot TEXT, score INTEGER, detail TEXT DEFAULT '', t INTEGER);
CREATE TABLE IF NOT EXISTS pictionary(id INTEGER PRIMARY KEY AUTOINCREMENT, drawer TEXT, word TEXT, status TEXT, guess TEXT DEFAULT '', guesser TEXT DEFAULT '', tries INTEGER DEFAULT 0, t INTEGER, img_type TEXT DEFAULT '', img BLOB);
"""


def ensure_db(conn):
    """Read-only fast path: only creates tables / seeds on the very first run."""
    try:
        row = conn.execute("SELECT v FROM meta WHERE k='seeded'").fetchone()
    except sqlite3.OperationalError:
        row = None
    if row:
        return
    conn.executescript(SCHEMA)
    row = conn.execute("SELECT v FROM meta WHERE k='seeded'").fetchone()
    if row:
        return
    seed(conn)


def seed(conn):
    t = now_ms()
    try:
        conn.execute("PRAGMA journal_mode=WAL")
    except Exception:
        pass
    defaults = {
        "nickA": "小猫", "nickB": "小狗", "anniversary": "", "meetDate": "",
        "tonight": "", "syncTarget": "0", "syncBy": "", "syncSeq": "0",
    }
    for k, v in defaults.items():
        conn.execute("INSERT OR REPLACE INTO settings(k, v) VALUES(?, ?)", (k, v))
    conn.execute("INSERT OR REPLACE INTO stats(slot, paws, wins, streak, best_streak) VALUES('a', 12, 2, 1, 2)")
    conn.execute("INSERT OR REPLACE INTO stats(slot, paws, wins, streak, best_streak) VALUES('b', 15, 3, 0, 3)")

    # mood beads, last three days
    beads = [
        ("b", "想你", "今天路过一家猫咖，隔着玻璃就开始想你", 2, t - 2 * 86400000 + 3600000),
        ("a", "开心", "食堂阿姨多给了我一勺肉", 2, t - 2 * 86400000 + 7200000),
        ("b", "元气", "把攒了一周的烦心事都清空啦", 1, t - 86400000 + 4000000),
        ("a", "犯困", "熬夜赶完的东西，眼皮打架中", 1, t - 86400000 + 9000000),
        ("b", "想你", "晚安，梦里见", 1, t - 86400000 + 15000000),
        ("a", "平淡", "普通但又有一点想你的一天", 0, t - 3600000 * 2),
        ("b", "开心", "和好朋友吃了顿好吃的", 0, t - 3600000),
    ]
    for slot, mood, note, off, tt in beads:
        conn.execute("INSERT INTO moods(slot, mood, note, day, t) VALUES(?,?,?,?,?)", (slot, mood, note, day_offset(off), tt))

    # pokes
    conn.execute("INSERT INTO pokes(slot, kind, t) VALUES('a', 'poke', ?)", (t - 5 * 3600000,))
    conn.execute("INSERT INTO pokes(slot, kind, t) VALUES('b', 'poke', ?)", (t - 4 * 3600000,))
    conn.execute("INSERT INTO pokes(slot, kind, t) VALUES('b', 'poke', ?)", (t - 600000,))

    # watchlist
    movies = [
        ("怦然心动", "爱情 / 成长", 90, "https://movie.douban.com/subject/3319755/", "第一次一起看的电影，必重温", "a"),
        ("疯狂动物城", "动画 / 冒险", 109, "", "想和你看朱迪和尼克的搭档感", "b"),
        ("爱在黎明破晓前", "爱情 / 文艺", 101, "", "适合深夜，适合我们", "a"),
        ("海蒂和爷爷", "治愈 / 家庭", 111, "", "看完心里像晒了太阳", "b"),
    ]
    for title, genre, runtime, url, note, slot in movies:
        conn.execute("INSERT INTO watchlist(title, genre, runtime, url, note, slot, t) VALUES(?,?,?,?,?,?,?)", (title, genre, runtime, url, note, slot, t - 5000000))
    first_movie = conn.execute("SELECT id FROM watchlist ORDER BY id LIMIT 1").fetchone()["id"]
    conn.execute("UPDATE settings SET v=? WHERE k='tonight'", (str(first_movie),))

    # seeded danmaku
    for slot, text, tt in [("a", "开始了开始了！", t - 7200000), ("b", "递爆米花 🍿", t - 7190000), ("a", "这段好甜", t - 7180000)]:
        conn.execute("INSERT INTO danmaku(slot, text, t) VALUES(?,?,?)", (slot, text, tt))

    # one watched stub with a double-heart
    conn.execute(
        "INSERT INTO stubs(title, genre, runtime, ra, rb, nota, noteb, t) VALUES(?,?,?,?,?,?,?,?)",
        ("时空恋旅人", "爱情 / 奇幻", 123, 5, 5, "看完想抱抱你", "想和你一起过每一个平凡的日子", t - 5 * 86400000),
    )

    # songs
    for s in BUILTIN_SONGS:
        conn.execute(
            "INSERT INTO songs(title, artist, note, slot, t, builtin, track_id, view_url) VALUES(?,?,?,?,?,1,?,?)",
            (s["title"], s["artist"], s["note"], "a", t - 8000000, s["track_id"], s["view_url"]),
        )
    conn.execute(
        "INSERT INTO songs(title, artist, note, slot, t, builtin, track_id, view_url) VALUES(?,?,?,?,?,0,'','')",
        ("遇见", "孙燕姿", "第一次一起听的那首歌", "b", t - 1000000),
    )
    song_rows = {r["title"]: r["id"] for r in conn.execute("SELECT id, title FROM songs")}
    conn.execute("INSERT OR IGNORE INTO song_likes(song_id, slot) VALUES(?, 'b')", (song_rows["Perfect"],))
    conn.execute("INSERT OR IGNORE INTO song_likes(song_id, slot) VALUES(?, 'a')", (song_rows["City of Stars"],))

    # gomoku: a tiny game already in progress
    board = [["0"] * 15 for _ in range(15)]
    for (x, y), v in [((7, 7), "1"), ((8, 8), "2"), ((7, 8), "1"), ((8, 7), "2"), ((6, 8), "1")]:
        board[y][x] = v
    flat = "".join("".join(row) for row in board)
    conn.execute("INSERT OR REPLACE INTO gomoku(id, board, turn, status, winner, seq, lastx, lasty, win) VALUES(1, ?, 'b', 'playing', '', 5, 6, 8, '')", (flat,))

    # scores
    for game, slot, score, detail, tt in [
        ("miner", "a", 1250, "", t - 3 * 86400000),
        ("miner", "b", 1650, "", t - 2 * 86400000),
        ("miner", "a", 820, "", t - 86400000),
        ("memory", "a", 42300, "9 步", t - 3 * 86400000),
        ("memory", "b", 38900, "8 步", t - 2 * 86400000),
    ]:
        conn.execute("INSERT INTO scores(game, slot, score, detail, t) VALUES(?,?,?,?,?)", (game, slot, score, detail, tt))

    # past unlocked answers (two days ago and three days ago)
    for off, ans_a, ans_b in [
        (2, "大概是有一次同时说出同一句话的时候", "你把我想说的下半句先说完了"),
        (3, "会叫《四季小院》吧", "我希望叫《你和我还有猫狗》"),
    ]:
        day = day_offset(off)
        qid, _ = question_for_day(day)
        tt = t - off * 86400000
        conn.execute("INSERT OR REPLACE INTO answers(day, slot, qid, ans, t) VALUES(?,?,?,?,?)", (day, "a", qid, ans_a, tt))
        conn.execute("INSERT OR REPLACE INTO answers(day, slot, qid, ans, t) VALUES(?,?,?,?,?)", (day, "b", qid, ans_b, tt + 60000))

    conn.execute("INSERT INTO meta(k, v) VALUES('seeded', ?)", (str(t),))
    conn.execute("INSERT INTO meta(k, v) VALUES('gomoku_rounds', '0')")
    conn.commit()


# ----------------------------------------------------------------------------
# Helpers
# ----------------------------------------------------------------------------

def get_setting(conn, k, default=""):
    row = conn.execute("SELECT v FROM settings WHERE k=?", (k,)).fetchone()
    return row["v"] if row else default


def set_setting(conn, k, v):
    conn.execute("INSERT OR REPLACE INTO settings(k, v) VALUES(?, ?)", (k, str(v)))


def slot_of(conn):
    uid = (request.headers.get("X-User") or "owner").strip() or "owner"
    row = conn.execute("SELECT slot FROM users WHERE uid=?", (uid,)).fetchone()
    if row:
        return row["slot"]
    used = {r["slot"] for r in conn.execute("SELECT slot FROM users")}
    slot = "a" if "a" not in used else "b"
    conn.execute("INSERT OR IGNORE INTO users(uid, slot, seen_at) VALUES(?,?,?)", (uid, slot, now_ms()))
    return slot


def other(slot):
    return "b" if slot == "a" else "a"


def bump_stats(conn, slot, paws=0, win=None):
    row = conn.execute("SELECT * FROM stats WHERE slot=?", (slot,)).fetchone()
    paws0, wins, streak, best = row["paws"], row["wins"], row["streak"], row["best_streak"]
    paws0 = max(0, paws0 + paws)
    if win is True:
        wins += 1
        streak += 1
        best = max(best, streak)
    elif win is False:
        streak = 0
    conn.execute("UPDATE stats SET paws=?, wins=?, streak=?, best_streak=? WHERE slot=?", (paws0, wins, streak, best, slot))
    return paws0


def parse_win(conn, raw):
    if not raw:
        return []
    try:
        return json.loads(raw)
    except Exception:
        return []


def gomoku_state(conn):
    r = conn.execute("SELECT * FROM gomoku WHERE id=1").fetchone()
    return {
        "board": r["board"],
        "turn": r["turn"],
        "status": r["status"],
        "winner": r["winner"] or "",
        "seq": r["seq"],
        "last": [r["lastx"], r["lasty"]] if r["lastx"] is not None and r["lastx"] >= 0 else None,
        "winLine": parse_win(conn, r["win"]),
    }


def snapshot():
    conn = db()
    ensure_db(conn)
    day = day_key()
    qid, qtext = question_for_day(day)

    ans_rows = conn.execute("SELECT slot, ans FROM answers WHERE day=?", (day,)).fetchall()
    ans = {r["slot"]: r["ans"] for r in ans_rows}
    both = ("a" in ans) and ("b" in ans)
    question = {
        "day": day,
        "qid": qid,
        "text": qtext,
        "has": {"a": "a" in ans, "b": "b" in ans},
        "revealed": both,
        "answers": ans if both else {},
    }

    history = []
    past_days = conn.execute(
        "SELECT day FROM answers WHERE day < ? GROUP BY day HAVING COUNT(DISTINCT slot) >= 2 ORDER BY day DESC LIMIT 4",
        (day,),
    ).fetchall()
    for pr in past_days:
        d = pr["day"]
        rows = conn.execute("SELECT slot, ans FROM answers WHERE day=?", (d,)).fetchall()
        am = {r["slot"]: r["ans"] for r in rows}
        if "a" in am and "b" in am:
            _, text = question_for_day(d)
            history.append({"day": d, "text": text, "a": am["a"], "b": am["b"]})

    mood_rows = conn.execute("SELECT * FROM moods ORDER BY id DESC LIMIT 140").fetchall()
    moods = [{"id": r["id"], "by": r["slot"], "mood": r["mood"], "note": r["note"], "day": r["day"], "t": r["t"]} for r in reversed(mood_rows)]

    poke = conn.execute("SELECT COUNT(*) AS c FROM pokes").fetchone()["c"]
    last_poke = conn.execute("SELECT slot, t FROM pokes ORDER BY id DESC LIMIT 1").fetchone()

    watch = [{"id": r["id"], "title": r["title"], "genre": r["genre"], "runtime": r["runtime"], "url": r["url"], "note": r["note"], "by": r["slot"], "t": r["t"]}
             for r in conn.execute("SELECT * FROM watchlist ORDER BY id ASC").fetchall()]
    stubs = []
    for r in conn.execute("SELECT id, title, genre, runtime, ra, rb, nota, noteb, t FROM stubs ORDER BY t DESC LIMIT 30").fetchall():
        stubs.append({
            "id": r["id"], "title": r["title"], "genre": r["genre"], "runtime": r["runtime"],
            "ra": r["ra"], "rb": r["rb"], "nota": r["nota"], "noteb": r["noteb"], "t": r["t"],
            "double": r["ra"] >= 4 and r["rb"] >= 4,
        })
    danmaku = [{"id": r["id"], "by": r["slot"], "text": r["text"], "t": r["t"]}
               for r in conn.execute("SELECT * FROM danmaku ORDER BY id DESC LIMIT 30").fetchall()][::-1]

    try:
        tonight = int(get_setting(conn, "tonight", "0") or 0)
    except Exception:
        tonight = 0
    if tonight and not any(m["id"] == tonight for m in watch):
        tonight = 0

    songs = []
    for r in conn.execute("SELECT * FROM songs ORDER BY id ASC").fetchall():
        likes = [x["slot"] for x in conn.execute("SELECT slot FROM song_likes WHERE song_id=? ORDER BY slot", (r["id"],)).fetchall()]
        songs.append({
            "id": r["id"], "title": r["title"], "artist": r["artist"], "note": r["note"], "by": r["slot"],
            "builtin": bool(r["builtin"]), "trackId": r["track_id"] or "", "viewUrl": r["view_url"] or "",
            "likes": likes, "double": len(likes) >= 2,
        })

    scores = {"miner": [], "memory": []}
    for r in conn.execute("SELECT slot, score, detail, t FROM scores WHERE game='miner' ORDER BY score DESC, t ASC LIMIT 8").fetchall():
        scores["miner"].append({"slot": r["slot"], "score": r["score"], "detail": r["detail"], "t": r["t"]})
    for r in conn.execute("SELECT slot, score, detail, t FROM scores WHERE game='memory' ORDER BY score ASC, t ASC LIMIT 8").fetchall():
        scores["memory"].append({"slot": r["slot"], "score": r["score"], "detail": r["detail"], "t": r["t"]})

    stats = {}
    for s in ("a", "b"):
        r = conn.execute("SELECT * FROM stats WHERE slot=?", (s,)).fetchone()
        stats[s] = {"paws": r["paws"], "wins": r["wins"], "streak": r["streak"], "best": r["best_streak"]}

    pic = None
    pr = conn.execute("SELECT id, drawer, word, status, guess, guesser, tries, t, img IS NOT NULL AS has_img FROM pictionary ORDER BY id DESC LIMIT 1").fetchone()
    if pr:
        revealed = pr["status"] in ("guessed", "revealed")
        pic = {
            "id": pr["id"], "drawer": pr["drawer"], "status": pr["status"],
            "hasImage": bool(pr["has_img"]), "tries": pr["tries"],
            "guessed": pr["status"] == "guessed",
            "word": pr["word"] if revealed else None,
            "guess": pr["guess"] if revealed else None,
            "guesser": pr["guesser"] if revealed else None,
            "t": pr["t"],
        }

    resp = {
        "v": 1,
        "day": day,
        "settings": {
            "nickA": get_setting(conn, "nickA", "小猫"),
            "nickB": get_setting(conn, "nickB", "小狗"),
            "anniversary": get_setting(conn, "anniversary", ""),
            "meetDate": get_setting(conn, "meetDate", ""),
            "yardTitle": get_setting(conn, "yardTitle", ""),
        },
        "stats": stats,
        "moods": moods,
        "question": question,
        "history": history,
        "pokes": {"count": poke, "last": {"by": last_poke["slot"], "t": last_poke["t"]} if last_poke else None},
        "movies": {
            "watchlist": watch,
            "tonight": tonight,
            "syncTarget": int(get_setting(conn, "syncTarget", "0") or 0),
            "syncBy": get_setting(conn, "syncBy", ""),
            "syncSeq": int(get_setting(conn, "syncSeq", "0") or 0),
            "danmaku": danmaku,
            "stubs": stubs,
        },
        "music": {"songs": songs},
        "gomoku": gomoku_state(conn),
        "scores": scores,
        "pictionary": pic,
    }
    conn.close()
    return resp


def body_json():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def clean(s, limit):
    if s is None:
        return ""
    s = str(s).replace("\r", " ").replace("\n", " ").strip()
    return s[:limit]


def fail(msg, code=400):
    return jsonify(ok=False, error=msg), code


DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def valid_date(s):
    if not s:
        return True
    if not DATE_RE.match(s):
        return False
    try:
        y, m, d = [int(x) for x in s.split("-")]
        datetime(y, m, d)
        return 1900 <= y <= 2200
    except Exception:
        return False


# ----------------------------------------------------------------------------
# Routes: reads
# ----------------------------------------------------------------------------

@app.get("/")
def page_index():
    """Serve the standalone single-file page."""
    try:
        with open(INDEX_PATH, "r", encoding="utf-8") as fh:
            html = fh.read()
    except OSError:
        return Response("index.html not found next to app.py", status=500, mimetype="text/plain; charset=utf-8")
    resp = Response(html, mimetype="text/html")
    resp.headers["Cache-Control"] = "no-cache"
    return resp


@app.get("/favicon.ico")
def favicon():
    return Response(status=204)


ASSETS_DIR = os.path.join(BASE_DIR, "assets")
CSS_DIR = os.path.join(BASE_DIR, "css")
JS_DIR = os.path.join(BASE_DIR, "js")


def _safe_subdir(base_dir, filename):
    """Resolve a file inside base_dir, rejecting traversal / absolute paths."""
    if not filename or "\x00" in filename or "\\" in filename:
        return None
    if filename.startswith("/") or filename.startswith("\\"):
        return None
    norm = os.path.normpath(filename)
    if norm in (".", "..") or norm.startswith(".." + os.sep) or norm == ".." or os.path.isabs(norm):
        return None
    base_abs = os.path.abspath(base_dir)
    full = os.path.abspath(os.path.join(base_abs, norm))
    if not (full == base_abs or full.startswith(base_abs + os.sep)):
        return None
    if not os.path.isfile(full):
        return None
    return full


@app.get("/assets/<path:filename>")
def assets_file(filename):
    """Serve the watercolor courtyard illustrations (day / night webp)."""
    full = _safe_subdir(ASSETS_DIR, filename)
    if not full:
        abort(404)
    try:
        resp = send_from_directory(ASSETS_DIR, os.path.relpath(full, ASSETS_DIR))
    except Exception:
        abort(404)
    if filename.lower().endswith(".webp"):
        resp.headers["Content-Type"] = "image/webp"
    resp.headers["Cache-Control"] = "public, max-age=86400"
    return resp


@app.get("/css/<path:filename>")
def css_file(filename):
    """Serve modular CSS (tokens / layout / views); blocks directory traversal."""
    full = _safe_subdir(CSS_DIR, filename)
    if not full:
        abort(404)
    try:
        resp = send_from_directory(CSS_DIR, os.path.relpath(full, CSS_DIR))
    except Exception:
        abort(404)
    resp.headers["Content-Type"] = "text/css; charset=utf-8"
    resp.headers["Cache-Control"] = "no-cache"
    return resp


@app.get("/js/<path:filename>")
def js_file(filename):
    """Serve native ES modules; blocks directory traversal, correct JS MIME."""
    full = _safe_subdir(JS_DIR, filename)
    if not full:
        abort(404)
    try:
        resp = send_from_directory(JS_DIR, os.path.relpath(full, JS_DIR))
    except Exception:
        abort(404)
    resp.headers["Content-Type"] = "text/javascript; charset=utf-8"
    resp.headers["Cache-Control"] = "no-cache"
    return resp


# Apple 30-second preview clips (track ids verified via the iTunes search API).
# The page names the clip as /preview/apple/us/<trackId>.m4a; here we simply
# redirect that name to Apple's own CDN, so nothing is stored in this folder.
APPLE_PREVIEWS = {
    "1193701400": "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/c7/ba/bc/c7babc66-f598-aaa6-bcf6-307281795817/mzaf_16337361235117168274.plus.aac.p.m4a",
    "1440858129": "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/88/30/08/8830086e-a020-d902-6c9f-90dfeec6e1d4/mzaf_14335189078733210073.plus.aac.p.m4a",
    "388128266": "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/cd/8b/b0/cd8bb0f9-d255-c6b9-e55b-3403d135c638/mzaf_11483484905380371632.plus.aac.p.m4a",
    "1440864172": "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/78/f3/e5/78f3e590-2f11-e9ea-91a6-ec8470533557/mzaf_17144556682320414093.plus.aac.p.m4a",
    "467980724": "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/8e/3a/e7/8e3ae749-5e13-a9ca-fef6-61d615bc3087/mzaf_5415208554281396500.plus.aac.p.m4a",
}


@app.get("/preview/apple/us/<track>.m4a")
def apple_preview(track):
    url = APPLE_PREVIEWS.get(track)
    if not url:
        abort(404)
    return redirect(url, code=302)


@app.get("/api/load")
def api_load():
    return jsonify(snapshot())


@app.get("/api/me")
def api_me():
    conn = db()
    ensure_db(conn)
    slot = slot_of(conn)
    conn.commit()
    day = day_key()
    row = conn.execute("SELECT ans FROM answers WHERE day=? AND slot=?", (day, slot)).fetchone()
    likes = [r["song_id"] for r in conn.execute("SELECT song_id FROM song_likes WHERE slot=?", (slot,)).fetchall()]
    today_moods = conn.execute("SELECT COUNT(*) AS c FROM moods WHERE day=? AND slot=?", (day, slot)).fetchone()["c"]
    role = request.headers.get("X-User-Role", "") or ""
    conn.close()
    return jsonify(ok=True, slot=slot, role=role, day=day, answer=row["ans"] if row else None, liked=likes, moodCount=today_moods)


@app.get("/api/gomoku")
def api_gomoku_get():
    conn = db()
    ensure_db(conn)
    st = gomoku_state(conn)
    conn.close()
    return jsonify(ok=True, gomoku=st)


# ----------------------------------------------------------------------------
# Routes: writes
# ----------------------------------------------------------------------------

@app.post("/api/settings")
def api_settings():
    data = body_json()
    conn = db()
    ensure_db(conn)
    for key, limit in (("nickA", 10), ("nickB", 10)):
        if key in data:
            val = clean(data.get(key), limit)
            if not val:
                return fail("昵称不能为空哦")
            set_setting(conn, key, val)
    for key, label in (("anniversary", "纪念日"), ("meetDate", "见面日期")):
        if key in data:
            val = clean(data.get(key), 10)
            if not valid_date(val):
                return fail(label + "格式要像 2024-05-20 这样")
            set_setting(conn, key, val)
    if "yardTitle" in data:
        # 小院门牌名字（留空 = 用默认「猫狗的四季小院」），两个人共享同一个名字
        val = clean(data.get("yardTitle"), 12)
        if val == "猫狗的四季小院":
            val = ""
        set_setting(conn, "yardTitle", val)
    conn.commit()
    conn.close()
    return jsonify(ok=True)


@app.post("/api/mood")
def api_mood():
    data = body_json()
    mood = clean(data.get("mood"), 8)
    note = clean(data.get("note"), 80)
    if mood not in MOODS:
        return fail("这颜色的小珠子还不存在")
    if not note:
        note = MOOD_NOTES.get(mood, "")
    conn = db()
    ensure_db(conn)
    slot = slot_of(conn)
    day = day_key()
    cur = conn.execute("INSERT INTO moods(slot, mood, note, day, t) VALUES(?,?,?,?,?)", (slot, mood, note, day, now_ms()))
    paws = bump_stats(conn, slot, paws=1)
    conn.commit()
    conn.close()
    return jsonify(ok=True, id=cur.lastrowid, paws=paws)


@app.post("/api/poke")
def api_poke():
    conn = db()
    ensure_db(conn)
    slot = slot_of(conn)
    conn.execute("INSERT INTO pokes(slot, kind, t) VALUES(?, 'poke', ?)", (slot, now_ms()))
    paws = bump_stats(conn, slot, paws=1)
    count = conn.execute("SELECT COUNT(*) AS c FROM pokes").fetchone()["c"]
    conn.commit()
    conn.close()
    return jsonify(ok=True, count=count, paws=paws)


@app.post("/api/question")
def api_question():
    data = body_json()
    answer = clean(data.get("answer"), 140)
    if len(answer) < 1:
        return fail("先写一句再封进信封吧")
    conn = db()
    ensure_db(conn)
    slot = slot_of(conn)
    day = day_key()
    qid, _ = question_for_day(day)
    existed = conn.execute("SELECT 1 FROM answers WHERE day=? AND slot=?", (day, slot)).fetchone()
    conn.execute("INSERT OR REPLACE INTO answers(day, slot, qid, ans, t) VALUES(?,?,?,?,?)", (day, slot, qid, answer, now_ms()))
    paws = bump_stats(conn, slot, paws=0 if existed else 2)
    conn.commit()
    conn.close()
    return jsonify(ok=True, paws=paws)


@app.post("/api/movies")
def api_movies():
    data = body_json()
    title = clean(data.get("title"), 40)
    genre = clean(data.get("genre"), 14) or "未分类"
    note = clean(data.get("note"), 80)
    url = clean(data.get("url"), 300)
    try:
        runtime = int(data.get("runtime") or 0)
    except Exception:
        runtime = 0
    runtime = max(0, min(400, runtime))
    if not title:
        return fail("电影得有个名字")
    if url and not (url.startswith("http://") or url.startswith("https://")):
        return fail("链接要以 http:// 或 https:// 开头")
    conn = db()
    ensure_db(conn)
    slot = slot_of(conn)
    cur = conn.execute(
        "INSERT INTO watchlist(title, genre, runtime, url, note, slot, t) VALUES(?,?,?,?,?,?,?)",
        (title, genre, runtime, url, note, slot, now_ms()),
    )
    paws = bump_stats(conn, slot, paws=1)
    if not get_setting(conn, "tonight", ""):
        set_setting(conn, "tonight", str(cur.lastrowid))
    conn.commit()
    conn.close()
    return jsonify(ok=True, id=cur.lastrowid, paws=paws)


@app.post("/api/movies/tonight")
def api_movies_tonight():
    data = body_json()
    try:
        mid = int(data.get("id"))
    except Exception:
        return fail("没有这部电影")
    conn = db()
    ensure_db(conn)
    row = conn.execute("SELECT id FROM watchlist WHERE id=?", (mid,)).fetchone()
    if not row:
        return fail("片单里没有这一部")
    set_setting(conn, "tonight", str(mid))
    conn.commit()
    conn.close()
    return jsonify(ok=True)


@app.post("/api/movies/remove")
def api_movies_remove():
    data = body_json()
    try:
        mid = int(data.get("id"))
    except Exception:
        return fail("没有这部电影")
    conn = db()
    ensure_db(conn)
    conn.execute("DELETE FROM watchlist WHERE id=?", (mid,))
    if get_setting(conn, "tonight", "") == str(mid):
        nxt = conn.execute("SELECT id FROM watchlist ORDER BY id LIMIT 1").fetchone()
        set_setting(conn, "tonight", str(nxt["id"]) if nxt else "")
    conn.commit()
    conn.close()
    return jsonify(ok=True)


@app.post("/api/screening/sync")
def api_sync():
    data = body_json()
    try:
        lead = int(data.get("lead", 3))
    except Exception:
        lead = 3
    lead = max(0, min(10, lead))
    conn = db()
    ensure_db(conn)
    slot = slot_of(conn)
    target = now_ms() + lead * 1000
    seq = int(get_setting(conn, "syncSeq", "0") or 0) + 1
    set_setting(conn, "syncTarget", str(target))
    set_setting(conn, "syncBy", slot)
    set_setting(conn, "syncSeq", str(seq))
    conn.commit()
    conn.close()
    return jsonify(ok=True, syncTarget=target, syncSeq=seq, lead=lead)


@app.post("/api/danmaku")
def api_danmaku():
    data = body_json()
    text = clean(data.get("text"), 24)
    if not text:
        return fail("写点什么再发出去吧")
    conn = db()
    ensure_db(conn)
    slot = slot_of(conn)
    cur = conn.execute("INSERT INTO danmaku(slot, text, t) VALUES(?,?,?)", (slot, text, now_ms()))
    conn.execute("DELETE FROM danmaku WHERE id NOT IN (SELECT id FROM danmaku ORDER BY id DESC LIMIT 60)")
    paws = bump_stats(conn, slot, paws=1)
    conn.commit()
    conn.close()
    return jsonify(ok=True, id=cur.lastrowid, paws=paws)


@app.post("/api/stubs")
def api_stubs():
    data = body_json()
    title = clean(data.get("title"), 40)
    genre = clean(data.get("genre"), 14)
    note = clean(data.get("note"), 80)
    try:
        runtime = max(0, min(400, int(data.get("runtime") or 0)))
    except Exception:
        runtime = 0
    try:
        rating = int(data.get("rating"))
    except Exception:
        rating = 0
    if not title:
        return fail("票根上得写电影名")
    if rating < 1 or rating > 5:
        return fail("先给这部电影打个分吧")
    conn = db()
    ensure_db(conn)
    slot = slot_of(conn)
    ra, rb, nota, noteb = (rating, 0, note, "") if slot == "a" else (0, rating, "", note)
    cur = conn.execute(
        "INSERT INTO stubs(title, genre, runtime, ra, rb, nota, noteb, t) VALUES(?,?,?,?,?,?,?,?)",
        (title, genre, runtime, ra, rb, nota, noteb, now_ms()),
    )
    bump_stats(conn, slot, paws=2)
    set_setting(conn, "tonight", "")
    conn.commit()
    conn.close()
    return jsonify(ok=True, id=cur.lastrowid)


@app.post("/api/stubs/rate")
def api_stubs_rate():
    data = body_json()
    try:
        sid = int(data.get("id"))
        rating = int(data.get("rating"))
    except Exception:
        return fail("评分没收到")
    if rating < 1 or rating > 5:
        return fail("评分要在 1 到 5 颗心之间")
    note = clean(data.get("note"), 80)
    conn = db()
    ensure_db(conn)
    slot = slot_of(conn)
    row = conn.execute("SELECT * FROM stubs WHERE id=?", (sid,)).fetchone()
    if not row:
        return fail("找不到这张票根", 404)
    first = False
    if slot == "a":
        first = (row["ra"] or 0) == 0
        conn.execute("UPDATE stubs SET ra=?, nota=? WHERE id=?", (rating, note or row["nota"], sid))
        ra, rb = rating, row["rb"] or 0
    else:
        first = (row["rb"] or 0) == 0
        conn.execute("UPDATE stubs SET rb=?, noteb=? WHERE id=?", (rating, note or row["noteb"], sid))
        ra, rb = row["ra"] or 0, rating
    paws = bump_stats(conn, slot, paws=1 if first else 0)
    conn.commit()
    conn.close()
    return jsonify(ok=True, double=(ra >= 4 and rb >= 4), paws=paws)


@app.post("/api/songs")
def api_songs():
    data = body_json()
    title = clean(data.get("title"), 40)
    artist = clean(data.get("artist"), 30) or "小院点歌"
    note = clean(data.get("note"), 100)
    if not title:
        return fail("歌名不能是空白")
    conn = db()
    ensure_db(conn)
    slot = slot_of(conn)
    cur = conn.execute(
        "INSERT INTO songs(title, artist, note, slot, t, builtin, track_id, view_url) VALUES(?,?,?,?,?,0,'','')",
        (title, artist, note, slot, now_ms()),
    )
    paws = bump_stats(conn, slot, paws=1)
    conn.commit()
    conn.close()
    return jsonify(ok=True, id=cur.lastrowid, paws=paws)


@app.post("/api/songs/remove")
def api_songs_remove():
    data = body_json()
    try:
        sid = int(data.get("id"))
    except Exception:
        return fail("没有这首歌")
    conn = db()
    ensure_db(conn)
    row = conn.execute("SELECT builtin FROM songs WHERE id=?", (sid,)).fetchone()
    if not row:
        return fail("没有这首歌", 404)
    if row["builtin"]:
        return fail("小院精选的试听曲目要留着哦")
    conn.execute("DELETE FROM songs WHERE id=?", (sid,))
    conn.execute("DELETE FROM song_likes WHERE song_id=?", (sid,))
    conn.commit()
    conn.close()
    return jsonify(ok=True)


@app.post("/api/songs/like")
def api_songs_like():
    data = body_json()
    try:
        sid = int(data.get("id"))
    except Exception:
        return fail("没有这首歌")
    conn = db()
    ensure_db(conn)
    slot = slot_of(conn)
    row = conn.execute("SELECT id FROM songs WHERE id=?", (sid,)).fetchone()
    if not row:
        return fail("没有这首歌", 404)
    had = conn.execute("SELECT 1 FROM song_likes WHERE song_id=? AND slot=?", (sid, slot)).fetchone()
    if had:
        conn.execute("DELETE FROM song_likes WHERE song_id=? AND slot=?", (sid, slot))
    else:
        conn.execute("INSERT OR IGNORE INTO song_likes(song_id, slot) VALUES(?,?)", (sid, slot))
    likes = [r["slot"] for r in conn.execute("SELECT slot FROM song_likes WHERE song_id=? ORDER BY slot", (sid,)).fetchall()]
    conn.commit()
    conn.close()
    return jsonify(ok=True, likes=likes, double=len(likes) >= 2)


# ---- Gomoku ----------------------------------------------------------------

def check_win(b, x, y, v):
    for dx, dy in ((1, 0), (0, 1), (1, 1), (1, -1)):
        line = [(x, y)]
        for s in (1, -1):
            nx, ny = x + dx * s, y + dy * s
            while 0 <= nx < 15 and 0 <= ny < 15 and b[ny][nx] == v:
                line.append([nx, ny])
                nx += dx * s
                ny += dy * s
        if len(line) >= 5:
            return line
    return None


@app.post("/api/gomoku/move")
def api_gomoku_move():
    data = body_json()
    try:
        x, y = int(data.get("x")), int(data.get("y"))
    except Exception:
        return fail("落子位置不对")
    if not (0 <= x < 15 and 0 <= y < 15):
        return fail("落子位置出界啦")
    conn = db()
    ensure_db(conn)
    slot = slot_of(conn)
    g = conn.execute("SELECT * FROM gomoku WHERE id=1").fetchone()
    if g["status"] != "playing":
        return fail("这一局已经结束啦，点「再来一局」")
    if g["turn"] != slot:
        return fail("还没轮到你哦，等 TA 落子")
    flat = g["board"]
    if flat[y * 15 + x] != "0":
        return fail("这里已经有棋子啦")
    b = [[int(flat[yy * 15 + xx]) for xx in range(15)] for yy in range(15)]
    v = 1 if slot == "a" else 2
    b[y][x] = v
    line = check_win(b, x, y, v)
    new_flat = "".join("".join(str(c) for c in row) for row in b)
    status, winner, turn, win_json = "playing", "", other(slot), ""
    if line:
        status, winner, turn = "won", slot, slot
        win_json = json.dumps(line)
        bump_stats(conn, slot, paws=5, win=True)
        bump_stats(conn, other(slot), paws=0, win=False)
    elif "0" not in new_flat:
        status, turn = "draw", slot
        bump_stats(conn, slot, paws=0, win=False)
        bump_stats(conn, other(slot), paws=0, win=False)
    conn.execute(
        "UPDATE gomoku SET board=?, turn=?, status=?, winner=?, seq=seq+1, lastx=?, lasty=?, win=? WHERE id=1",
        (new_flat, turn, status, winner, x, y, win_json),
    )
    conn.commit()
    conn.close()
    return jsonify(ok=True, status=status, winner=winner, turn=turn)


@app.post("/api/gomoku/reset")
def api_gomoku_reset():
    conn = db()
    ensure_db(conn)
    slot_of(conn)
    rounds = int((conn.execute("SELECT v FROM meta WHERE k='gomoku_rounds'").fetchone() or {"v": "0"})["v"] or 0) + 1
    conn.execute("INSERT OR REPLACE INTO meta(k, v) VALUES('gomoku_rounds', ?)", (str(rounds),))
    starter = "a" if rounds % 2 == 0 else "b"
    conn.execute(
        "UPDATE gomoku SET board=?, turn=?, status='playing', winner='', seq=seq+1, lastx=-1, lasty=-1, win='' WHERE id=1",
        ("0" * 225, starter),
    )
    conn.commit()
    conn.close()
    return jsonify(ok=True, turn=starter)


@app.post("/api/gomoku/solo")
def api_gomoku_solo():
    data = body_json()
    won = bool(data.get("won"))
    conn = db()
    ensure_db(conn)
    slot = slot_of(conn)
    paws = bump_stats(conn, slot, paws=5 if won else 0, win=won)
    conn.commit()
    conn.close()
    return jsonify(ok=True, paws=paws)


# ---- Scores ----------------------------------------------------------------

@app.post("/api/score")
def api_score():
    data = body_json()
    game = clean(data.get("game"), 12)
    if game not in ("miner", "memory"):
        return fail("未知的小游戏")
    try:
        score = int(data.get("score"))
    except Exception:
        return fail("成绩没收到")
    detail = clean(data.get("detail"), 20)
    if game == "miner":
        if not (0 <= score <= 99999):
            return fail("分数超出范围")
    else:
        if not (500 <= score <= 3600000):
            return fail("时间超出范围")
    conn = db()
    ensure_db(conn)
    slot = slot_of(conn)
    conn.execute("INSERT INTO scores(game, slot, score, detail, t) VALUES(?,?,?,?,?)", (game, slot, score, detail, now_ms()))
    paws = bump_stats(conn, slot, paws=2 if game == "miner" else 3)
    if game == "miner":
        best = conn.execute("SELECT MAX(score) AS m FROM scores WHERE game='miner' AND slot=?", (slot,)).fetchone()["m"]
        is_best = score >= (best or 0)
    else:
        best = conn.execute("SELECT MIN(score) AS m FROM scores WHERE game='memory' AND slot=?", (slot,)).fetchone()["m"]
        is_best = score <= (best or 10 ** 9)
    conn.commit()
    conn.close()
    return jsonify(ok=True, isBest=is_best, paws=paws)


# ---- Pictionary ------------------------------------------------------------

def pic_meta(conn, slot=None):
    pr = conn.execute("SELECT id, drawer, word, status, guess, guesser, tries, t, img IS NOT NULL AS has_img, img_type FROM pictionary ORDER BY id DESC LIMIT 1").fetchone()
    if not pr:
        return None
    meta = {
        "id": pr["id"], "drawer": pr["drawer"], "status": pr["status"], "hasImage": bool(pr["has_img"]),
        "tries": pr["tries"], "guessed": pr["status"] == "guessed", "t": pr["t"],
        "isDrawer": (slot is not None and slot == pr["drawer"]),
    }
    if slot is not None and slot == pr["drawer"]:
        meta["word"] = pr["word"]
    if pr["status"] in ("guessed", "revealed"):
        meta["word"] = pr["word"]
        meta["guess"] = pr["guess"]
        meta["guesser"] = pr["guesser"]
    return meta


@app.get("/api/pictionary/current")
def api_pictionary_current():
    conn = db()
    ensure_db(conn)
    slot = slot_of(conn)
    conn.commit()
    meta = pic_meta(conn, slot)
    conn.close()
    return jsonify(ok=True, round=meta)


@app.post("/api/pictionary/start")
def api_pictionary_start():
    conn = db()
    ensure_db(conn)
    slot = slot_of(conn)
    last = conn.execute("SELECT word FROM pictionary ORDER BY id DESC LIMIT 1").fetchone()
    choices = [w for w in PICTIONARY_WORDS if not last or w != last["word"]]
    word = random.choice(choices)
    cur = conn.execute(
        "INSERT INTO pictionary(drawer, word, status, guess, guesser, tries, t, img_type, img) VALUES(?,?,'drawing','','',0,?,'',NULL)",
        (slot, word, now_ms()),
    )
    conn.execute("DELETE FROM pictionary WHERE id NOT IN (SELECT id FROM pictionary ORDER BY id DESC LIMIT 6)")
    conn.commit()
    conn.close()
    return jsonify(ok=True, id=cur.lastrowid, word=word)


@app.post("/api/pictionary/draw")
def api_pictionary_draw():
    data = body_json()
    try:
        pid = int(data.get("id"))
    except Exception:
        return fail("画布编号不对")
    img = data.get("image") or ""
    if not isinstance(img, str) or not img.startswith("data:image/jpeg;base64,"):
        return fail("图片格式不对")
    b64 = img.split(",", 1)[1]
    try:
        raw = base64.b64decode(b64, validate=True)
    except Exception:
        return fail("图片编码坏了")
    if len(raw) > 150000:
        return fail("图片太大啦，再压缩一点", 413)
    conn = db()
    ensure_db(conn)
    slot = slot_of(conn)
    row = conn.execute("SELECT * FROM pictionary WHERE id=?", (pid,)).fetchone()
    if not row:
        return fail("这幅画不见了", 404)
    if row["drawer"] != slot:
        return fail("这是 TA 的画板哦")
    if row["status"] != "drawing":
        return fail("这幅画已经送出去啦")
    conn.execute("UPDATE pictionary SET img=?, img_type='image/jpeg', status='ready' WHERE id=?", (raw, pid))
    bump_stats(conn, slot, paws=1)
    conn.commit()
    conn.close()
    return jsonify(ok=True)


def norm_guess(s):
    s = re.sub(r"[\s，。！？、,.!?~～]+", "", str(s or "")).lower()
    return s


@app.post("/api/pictionary/guess")
def api_pictionary_guess():
    data = body_json()
    try:
        pid = int(data.get("id"))
    except Exception:
        return fail("画布编号不对")
    guess = clean(data.get("guess"), 30)
    if not guess:
        return fail("写一个答案吧")
    conn = db()
    ensure_db(conn)
    slot = slot_of(conn)
    row = conn.execute("SELECT * FROM pictionary WHERE id=?", (pid,)).fetchone()
    if not row or row["status"] != "ready":
        return fail("这幅画现在不能猜哦")
    if row["drawer"] == slot:
        return fail("你是画手，等 TA 来猜吧")
    if norm_guess(guess) == norm_guess(row["word"]):
        conn.execute("UPDATE pictionary SET status='guessed', guess=?, guesser=? WHERE id=?", (guess, slot, pid))
        bump_stats(conn, slot, paws=5)
        bump_stats(conn, row["drawer"], paws=3)
        conn.commit()
        conn.close()
        return jsonify(ok=True, correct=True, word=row["word"])
    tries = (row["tries"] or 0) + 1
    conn.execute("UPDATE pictionary SET tries=? WHERE id=?", (tries, pid))
    conn.commit()
    conn.close()
    return jsonify(ok=True, correct=False, tries=tries)


@app.post("/api/pictionary/reveal")
def api_pictionary_reveal():
    data = body_json()
    try:
        pid = int(data.get("id"))
    except Exception:
        return fail("画布编号不对")
    conn = db()
    ensure_db(conn)
    slot_of(conn)
    row = conn.execute("SELECT * FROM pictionary WHERE id=?", (pid,)).fetchone()
    if not row:
        return fail("这幅画不见了", 404)
    if row["status"] == "ready":
        conn.execute("UPDATE pictionary SET status='revealed', guesser='' WHERE id=?", (pid,))
        conn.commit()
        conn.close()
        return jsonify(ok=True, word=row["word"])
    conn.close()
    return jsonify(ok=True, word=row["word"])


@app.get("/api/pictionary/<int:pid>")
def api_pictionary_img(pid):
    conn = db()
    ensure_db(conn)
    row = conn.execute("SELECT img, img_type FROM pictionary WHERE id=?", (pid,)).fetchone()
    conn.close()
    if not row or not row["img"]:
        return fail("没有图片", 404)
    resp = Response(row["img"], mimetype=row["img_type"] or "image/jpeg")
    resp.headers["Cache-Control"] = "no-store, max-age=0"
    return resp


if __name__ == "__main__":
    # 云容器（Pterodactyl / Wispbyte 等）会注入 SERVER_PORT / PORT，并要求监听 0.0.0.0
    # 注意：不要用 SERVER_IP 当绑定地址——那通常是容器内网 IP（如 10.x），绑定会报 Cannot assign requested address
    host = os.environ.get("HOST") or "0.0.0.0"
    raw_port = os.environ.get("PORT") or os.environ.get("SERVER_PORT") or "5000"
    try:
        port = int(raw_port)
    except ValueError:
        port = 5000
    print("\n  猫狗的四季小院 已启动")
    print("  监听地址: %s:%d" % (host, port))
    if host in ("0.0.0.0", "127.0.0.1"):
        print("  本机浏览器访问: http://localhost:%d/" % port)
    print("  数据目录: %s\n" % DATA_DIR)
    app.run(host=host, port=port, debug=False, threaded=True)
