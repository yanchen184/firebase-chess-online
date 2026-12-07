"""大廳帳號 round-trip：兩個大廳帳號（桌機 1280px、手機 390px）登入、驗票、下完一局、錯票拒絕、重放拒絕、登出。

只連本機：大廳（wrangler dev）、Firebase emulators（demo-chess-online）、西洋棋前端。
用法：python e2e/lobby_roundtrip.py <輸出目錄>
環境變數：CHESS_BASE_URL（預設 http://localhost:3456/firebase-chess-online/）、LOBBY_ORIGIN（預設 http://localhost:8797）
"""
import base64
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("CHESS_BASE_URL", "http://localhost:3456/firebase-chess-online/")
LOBBY = os.environ.get("LOBBY_ORIGIN", "http://localhost:8797")
FN = "http://127.0.0.1:5001/demo-chess-online/us-central1/lobbyLogin"
FS = "http://127.0.0.1:8080/v1/projects/demo-chess-online/databases/(default)/documents"
CHESS_URL = re.compile(r"#/chess/[A-Za-z0-9]+$")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e-output")
OUT.mkdir(parents=True, exist_ok=True)
STAMP = str(int(time.time()))
MING = {"name": "大廳棋士阿明", "email": f"ming-{STAMP}@example.test", "pw": "lobbypass123"}
HUA = {"name": "大廳棋士小華", "email": f"hua-{STAMP}@example.test", "pw": "lobbypass123"}
results = []
timings = {}


def check(name, fn):
    try:
        fn()
        results.append({"name": name, "ok": True})
        print("PASS", name, flush=True)
    except Exception as exc:  # noqa: BLE001
        results.append({"name": name, "ok": False, "error": str(exc).splitlines()[0]})
        print("FAIL", name, exc, flush=True)
        for label, pg in (("desk", globals().get("d")), ("phone", globals().get("m"))):
            if pg:
                pg.screenshot(path=str(OUT / f"fail-{label}.png"), full_page=True)
        raise


def shot(page, name):
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)


SQUARE_JS = """(pos) => {
  const labels = (k) => [...document.querySelectorAll(`.${k}-label`)].map((l) => l.textContent);
  return labels('rank').indexOf(pos[1]) * 8 + labels('file').indexOf(pos[0]);
}"""


def move(page, frm, to):
    for pos in (frm, to):
        page.locator(".chess-square").nth(page.evaluate(SQUARE_JS, pos)).click()


def moves_count(page, n):
    expect(page.locator(".notation-item")).to_have_count(n, timeout=10000)


def call_lobby_login(ticket):
    req = urllib.request.Request(FN, data=json.dumps({"data": {"ticket": ticket}}).encode(),
                                 headers={"content-type": "application/json"})
    try:
        return json.load(urllib.request.urlopen(req))
    except urllib.error.HTTPError as err:
        return json.load(err)


def fs_list(collection):
    req = urllib.request.Request(f"{FS}/{collection}?pageSize=100", headers={"Authorization": "Bearer owner"})
    return json.load(urllib.request.urlopen(req)).get("documents", [])


def tamper_sub(ticket, sub):
    head, body, sig = ticket.split(".")
    payload = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
    payload["sub"] = sub
    forged = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
    return f"{head}.{forged}.{sig}"


def capture_tickets(page, store):
    def on_request(request):
        if request.url.startswith(FN) and request.method == "POST":
            store.append({"ticket": json.loads(request.post_data)["data"]["ticket"], "t0": time.time()})

    def on_response(response):
        if response.url.startswith(FN) and store:
            store[-1]["ms"] = round((time.time() - store[-1]["t0"]) * 1000)
            store[-1]["status"] = response.status

    page.on("request", on_request)
    page.on("response", on_response)


def replace_chess_ticket(page, make_ticket):
    """把 SDK 對 /api/ticket?aud=chess 的回應換成 make_ticket(route) 回傳的票證。"""
    def handler(route):
        original = route.fetch()
        body = original.json()
        body["ticket"] = make_ticket(route)
        route.fulfill(response=original, json=body)

    page.route(f"{LOBBY}/api/ticket?aud=chess", handler)


with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome")
    desk = browser.new_context(viewport={"width": 1280, "height": 900})
    phone = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=3, is_mobile=True, has_touch=True)
    d = desk.new_page()
    m = phone.new_page()
    errors = []
    tickets = {"d": [], "m": []}
    for pg, who in ((d, "d"), (m, "m")):
        pg.on("pageerror", lambda e, who=who: errors.append(f"{who}: {e}"))
        capture_tickets(pg, tickets[who])
    codes = {}
    game = {}

    def lobby_register(page, user, prefix):
        page.goto(BASE)
        button = page.get_by_role("button", name="用遊戲王大廳帳號登入")
        expect(button).to_be_enabled(timeout=15000)
        shot(page, f"{prefix}-01-chess-login-not-signed-in")
        button.click()
        page.wait_for_url(re.compile(re.escape(LOBBY) + r"/login"), timeout=15000)
        page.locator("#tab-register").click()
        form = page.locator("#form-register")
        form.locator("input[name=name]").fill(user["name"])
        form.locator("input[name=email]").fill(user["email"])
        form.locator("input[name=password]").fill(user["pw"])
        shot(page, f"{prefix}-02-lobby-register")
        form.locator("button[type=submit]").click()
        page.wait_for_url(lambda url: "/login" not in url, timeout=15000)

    def lobby_enter(page, user, prefix, store):
        page.goto(BASE + "#/login")
        enter = page.get_by_role("button", name=f"以大廳帳號「{user['name']}」進入")
        expect(enter).to_be_visible(timeout=15000)
        shot(page, f"{prefix}-03-chess-login-signed-in")
        enter.click()
        expect(page.get_by_role("heading", name="我的對局")).to_be_visible(timeout=15000)
        assert store[-1]["status"] == 200, store[-1]
        code = page.get_by_test_id("player-code").inner_text()
        assert code.startswith("lobby-"), code
        shot(page, f"{prefix}-04-dashboard-player-code")
        return code

    def step_login_desk():
        lobby_register(d, MING, "d")
        codes["ming"] = lobby_enter(d, MING, "d", tickets["d"])
    check("桌機：未登入大廳 → 大廳註冊 → 回西洋棋按大廳帳號進入，lobbyLogin 驗票後進「我的對局」", step_login_desk)

    def step_login_phone():
        lobby_register(m, HUA, "m")
        codes["hua"] = lobby_enter(m, HUA, "m", tickets["m"])
        overflow = m.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        assert overflow <= 0, f"horizontal overflow {overflow}px"
    check("手機 390px：同流程登入第二個大廳帳號，無水平捲動", step_login_phone)

    def step_replay_direct():
        used = tickets["d"][0]["ticket"]
        body = call_lobby_login(used)
        assert body.get("error", {}).get("message") == "票證已使用過", body
    check("把已換過 token 的票證直接再送 lobbyLogin → 拒絕「票證已使用過」", step_replay_direct)

    def step_create():
        d.get_by_role("link", name="建立新對局").click()
        d.locator("input[placeholder*='玩家代碼']").fill(codes["hua"])
        shot(d, "d-05-invite-by-player-code")
        d.locator(".create-button").click()
        d.wait_for_url(CHESS_URL, timeout=15000)
        expect(d.get_by_text(f"等待 玩家代碼 {codes['hua']} 加入")).to_be_visible()
        game["url"] = d.url
        game["id"] = d.url.rsplit("/", 1)[1]
        shot(d, "d-06-waiting-for-player-code")
    check("阿明以小華的玩家代碼建局，等待畫面顯示代碼", step_create)

    def step_join():
        m.goto(BASE + "#/games")
        m.reload()
        expect(m.locator(f"a[href*='{game['id']}'], [data-game-id='{game['id']}']").first).to_be_visible(timeout=10000)
        shot(m, "m-05-dashboard-sees-invite")
        m.goto(game["url"])
        m.get_by_role("button", name="加入對局").click()
        expect(d.locator(".your-turn")).to_be_visible(timeout=10000)
        shot(m, "m-06-joined")
    check("小華的「我的對局」看到邀請，加入後白方阿明先走", step_join)

    def step_play():
        move(d, "f2", "f3"); moves_count(m, 1)
        move(m, "e7", "e5"); moves_count(d, 2)
        move(d, "g2", "g4"); moves_count(m, 3)
        move(m, "d8", "h4")
        for pg in (d, m):
            expect(pg.locator(".game-result")).to_contain_text("Checkmate", timeout=10000)
        expect(d.locator(".move-history")).to_contain_text("Qh4#")
        shot(d, "d-07-checkmate")
        shot(m, "m-07-checkmate")
        overflow = m.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        assert overflow <= 0, f"horizontal overflow {overflow}px"
    check("完整一局：f3 e5 g4 Qh4#，雙方同步 Checkmate，手機無水平捲動", step_play)

    def logout(page):
        page.get_by_role("button", name="Logout").click()
        expect(page.get_by_role("heading", name="Login")).to_be_visible(timeout=15000)

    def step_logout_desk_and_lobby_login():
        logout(d)
        button = d.get_by_role("button", name="用遊戲王大廳帳號登入")
        expect(button).to_be_visible(timeout=15000)
        shot(d, "d-08-after-logout")
        button.click()
        d.wait_for_url(re.compile(re.escape(LOBBY) + r"/login"), timeout=15000)
        form = d.locator("#form-login")
        form.locator("input[name=email]").fill(MING["email"])
        form.locator("input[name=password]").fill(MING["pw"])
        form.locator("button[type=submit]").click()
        d.wait_for_url(lambda url: "/login" not in url, timeout=15000)
    check("桌機登出後大廳 session 一併清除；以大廳登入表單重新登入", step_logout_desk_and_lobby_login)

    def step_wrong_tickets():
        cases = [
            ("aud-memory", "票證不是給這款遊戲的",
             lambda route: d.request.get(f"{LOBBY}/api/ticket?aud=memory", headers={"Origin": BASE.split("/firebase")[0]}).json()["ticket"]),
            ("tampered-sub", "票證簽章無效",
             lambda route: tamper_sub(route.fetch().json()["ticket"], codes["hua"].removeprefix("lobby-"))),
            ("replayed", "票證已使用過", lambda route: tickets["d"][0]["ticket"]),
        ]
        for idx, (name, message, make) in enumerate(cases, start=9):
            replace_chess_ticket(d, make)
            d.goto(BASE + "#/login")
            d.reload()
            d.get_by_role("button", name=f"以大廳帳號「{MING['name']}」進入").click()
            expect(d.get_by_role("alert")).to_contain_text(f"大廳帳號登入失敗：{message}", timeout=15000)
            assert d.url.endswith("#/login"), d.url
            shot(d, f"d-{idx:02d}-rejected-{name}")
            d.unroute(f"{LOBBY}/api/ticket?aud=chess")
    check("錯票：別款遊戲的票、竄改 sub、重放已用過的票都被拒，停在登入頁", step_wrong_tickets)

    def step_relogin_after_reject():
        d.goto(BASE + "#/login")
        d.reload()
        d.get_by_role("button", name=f"以大廳帳號「{MING['name']}」進入").click()
        expect(d.get_by_role("heading", name="我的對局")).to_be_visible(timeout=15000)
    check("拒絕後用大廳新發的票證可再登入", step_relogin_after_reject)

    def step_logout_phone():
        logout(m)
        expect(m.get_by_role("button", name="用遊戲王大廳帳號登入")).to_be_visible(timeout=15000)
        session = m.evaluate(f"fetch('{LOBBY}/api/session', {{ credentials: 'include' }}).then((r) => r.json())")
        assert session.get("user") is None, session
        shot(m, "m-08-after-logout")
    check("手機登出：回登入頁，大廳 /api/session 回 user null", step_logout_phone)

    def step_no_errors():
        assert not errors, errors
    check("頁面沒有未捕捉的 JS 錯誤", step_no_errors)
    browser.close()

timings["lobbyLoginMs"] = [t["ms"] for store in tickets.values() for t in store if "ms" in t]
summary = {
    "codes": codes,
    "gameId": game.get("id"),
    "results": results,
    "timings": timings,
    "lobbyTickets": len(fs_list("lobbyTickets")),
}
(OUT / "results.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(summary, ensure_ascii=False))
print(f"{sum(r['ok'] for r in results)}/{len(results)} passed")
