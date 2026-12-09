"""兩個大廳帳號（桌機 1440px、手機 390px）登入西洋棋、互邀、下到將死、看終局面板、再來一局（交換執子）、
回對局列表與回大廳，並檢查錯票被拒、登出。

用法：python e2e/lobby_match.py <輸出目錄>
環境變數：
  CHESS_BASE_URL  西洋棋網址（預設 http://localhost:8788/）
  LOBBY_ORIGIN    大廳網址（預設 http://localhost:8799）
  LOBBY_PASSWORD  測試帳號密碼（預設 lobbypass123）
  E2E_MING_EMAIL、E2E_HUA_EMAIL  兩個都有設時改用這兩個既有大廳帳號登入，不註冊
  E2E_MING_PASSWORD、E2E_HUA_PASSWORD  各帳號自己的密碼（未設時用 LOBBY_PASSWORD）
  E2E_MING_NAME、E2E_HUA_NAME  各帳號在大廳的暱稱（未設時用「棋士阿明」「棋士小華」）
沒設既有帳號時，腳本會在大廳註冊兩個 e2e-*@example.test 帳號。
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

BASE = os.environ.get("CHESS_BASE_URL", "http://localhost:8788/")
LOBBY = os.environ.get("LOBBY_ORIGIN", "http://localhost:8799").rstrip("/")
PASSWORD = os.environ.get("LOBBY_PASSWORD", "lobbypass123")
API = BASE.rstrip("/") + "/api"
CHESS_URL = re.compile(r"#/chess/[A-Za-z0-9_-]+$")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e-output")
OUT.mkdir(parents=True, exist_ok=True)
STAMP = str(int(time.time()))
EXISTING = bool(os.environ.get("E2E_MING_EMAIL") and os.environ.get("E2E_HUA_EMAIL"))
def account(key, default_name):
    return {
        "name": os.environ.get(f"E2E_{key}_NAME") or default_name,
        "email": os.environ.get(f"E2E_{key}_EMAIL") or f"e2e-{key.lower()}-{STAMP}@example.test",
        "password": os.environ.get(f"E2E_{key}_PASSWORD") or PASSWORD,
    }


MING = account("MING", "棋士阿明")
HUA = account("HUA", "棋士小華")
results = []
pages = {}


def check(name, fn):
    try:
        fn()
        results.append({"name": name, "ok": True})
        print("PASS", name, flush=True)
    except Exception as exc:  # noqa: BLE001
        results.append({"name": name, "ok": False, "error": str(exc).splitlines()[0]})
        print("FAIL", name, exc, flush=True)
        for label, pg in pages.items():
            pg.screenshot(path=str(OUT / f"fail-{label}.png"), full_page=True)
        raise


def shot(page, name):
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)


def no_overflow(page):
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 0, f"horizontal overflow {overflow}px"


SQUARE_JS = """(pos) => {
  const labels = (k) => [...document.querySelectorAll(`.${k}-label`)].map((l) => l.textContent);
  return labels('rank').indexOf(pos[1]) * 8 + labels('file').indexOf(pos[0]);
}"""


def move(page, frm, to):
    for pos in (frm, to):
        page.locator(".chess-square").nth(page.evaluate(SQUARE_JS, pos)).click()


def moves_count(page, n):
    expect(page.locator(".notation-item")).to_have_count(n, timeout=15000)


def post_session(ticket):
    req = urllib.request.Request(f"{API}/session", method="POST", data=b"{}",
                                 headers={"Authorization": f"Bearer {ticket}", "content-type": "application/json",
                                          "User-Agent": "chess-e2e/1.0"})
    try:
        with urllib.request.urlopen(req) as res:
            return res.status, json.load(res)
    except urllib.error.HTTPError as err:
        return err.code, json.load(err)


def tamper_sub(ticket, sub):
    head, body, sig = ticket.split(".")
    payload = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
    payload["sub"] = sub
    forged = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
    return f"{head}.{forged}.{sig}"


def capture_tickets(page, store):
    def on_request(request):
        if request.url == f"{API}/session" and request.method == "POST":
            store.append(request.headers["authorization"].removeprefix("Bearer "))

    page.on("request", on_request)


def lobby_ticket(page, audience):
    res = page.request.get(f"{LOBBY}/api/ticket?aud={audience}", headers={"Origin": LOBBY})
    assert res.ok, res.text()
    return res.json()["ticket"]


with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome")
    desk = browser.new_context(viewport={"width": 1440, "height": 900})
    phone = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=3,
                                is_mobile=True, has_touch=True)
    d = pages["desk"] = desk.new_page()
    m = pages["phone"] = phone.new_page()
    errors = []
    tickets = {"desk": [], "phone": []}
    for label, pg in pages.items():
        pg.on("pageerror", lambda e, label=label: errors.append(f"{label}: {e}"))
        capture_tickets(pg, tickets[label])
    codes = {}
    game = {}

    def lobby_login(page, user, prefix, store):
        page.goto(BASE)
        expect(page.get_by_role("heading", name="登入西洋棋對戰")).to_be_visible(timeout=20000)
        assert page.url.endswith("#/login"), page.url
        shot(page, f"{prefix}-01-chess-login")
        page.get_by_role("button", name="用遊戲王大廳帳號登入").click()
        page.wait_for_url(re.compile(re.escape(LOBBY) + r"/login"), timeout=20000)
        if EXISTING:
            form = page.locator("#form-login")
        else:
            page.locator("#tab-register").click()
            form = page.locator("#form-register")
            form.locator("input[name=name]").fill(user["name"])
        if EXISTING:
            # 既有帳號的 email 不進截圖，先截空白表單再填
            shot(page, f"{prefix}-02-lobby-login")
        form.locator("input[name=email]").fill(user["email"])
        form.locator("input[name=password]").fill(user["password"])
        if not EXISTING:
            shot(page, f"{prefix}-02-lobby-register")
        form.locator("button[type=submit]").click()
        page.wait_for_url(lambda url: "/login" not in url, timeout=20000)
        if BASE.startswith("https://"):
            assert page.url.startswith(BASE), page.url
        else:
            # 大廳登入後只導回 https 的遊戲網址，本機 http 由腳本開回西洋棋
            page.goto(BASE)
        expect(page.get_by_role("heading", name="我的對局")).to_be_visible(timeout=20000)
        expect(page.locator("nav").get_by_text(user["name"])).to_be_visible()
        assert len(store) == 1, store
        code = page.get_by_test_id("player-code").inner_text()
        assert re.fullmatch(r"[0-9a-f-]{36}", code), code
        shot(page, f"{prefix}-03-dashboard")
        return code

    def step_login_desk():
        codes["ming"] = lobby_login(d, MING, "desk", tickets["desk"])
    check("桌機 1440：西洋棋 → 大廳登入或註冊 → 自動回西洋棋並換到 session，顯示暱稱與玩家代碼", step_login_desk)

    def step_login_phone():
        codes["hua"] = lobby_login(m, HUA, "phone", tickets["phone"])
        no_overflow(m)
    check("手機 390：第二個大廳帳號同流程登入，無水平捲動", step_login_phone)

    def step_replay():
        status, body = post_session(tickets["desk"][0])
        assert (status, body.get("error")) == (401, "票證已使用過"), (status, body)
    check("已換過 session 的票證再送 /api/session → 401 票證已使用過", step_replay)

    def step_wrong_audience():
        status, body = post_session(lobby_ticket(d, "memory"))
        assert (status, body.get("error")) == (401, "票證不是給這款遊戲的"), (status, body)
    check("別款遊戲（aud=memory）的票證 → 401 票證不是給這款遊戲的", step_wrong_audience)

    def step_tampered():
        forged = tamper_sub(lobby_ticket(d, "chess"), codes["hua"])
        status, body = post_session(forged)
        assert (status, body.get("error")) == (401, "票證簽章無效"), (status, body)
    check("竄改 sub 的票證 → 401 票證簽章無效", step_tampered)

    def step_create():
        d.get_by_role("link", name="建立新對局").click()
        d.get_by_label("對手玩家代碼").fill(codes["hua"])
        d.locator(".create-button").click()
        d.wait_for_url(CHESS_URL, timeout=20000)
        expect(d.locator(".game-header h2")).to_contain_text(HUA["name"])
        expect(d.get_by_text(codes["hua"])).to_have_count(0)
        game["url"] = d.url
        game["id"] = d.url.rsplit("/", 1)[1]
        shot(d, "desk-04-waiting")
    check("阿明用小華的玩家代碼建局，等待畫面顯示小華的大廳暱稱、不顯示代碼", step_create)

    def step_join():
        m.goto(BASE + "#/games")
        expect(m.locator(f"a[href*='{game['id']}']").first).to_be_visible(timeout=15000)
        shot(m, "phone-04-dashboard-invite")
        m.goto(game["url"])
        m.get_by_role("button", name="加入對局").click()
        expect(d.locator(".your-turn")).to_be_visible(timeout=15000)
        shot(m, "phone-05-joined")
    check("小華在「我的對局」看到邀請，加入後白方阿明先走", step_join)

    def step_play():
        move(m, "e7", "e5")
        time.sleep(1)
        moves_count(d, 0)
        move(d, "f2", "f3"); moves_count(m, 1)
        move(m, "e7", "e5"); moves_count(d, 2)
        move(d, "g2", "g4"); moves_count(m, 3)
        move(m, "d8", "h4")
        expect(d.locator(".result-panel")).to_be_visible(timeout=15000)
        expect(m.locator(".result-panel")).to_be_visible(timeout=15000)
        expect(d.locator(".move-history")).to_contain_text("Qh4#")
        shot(d, "desk-05-checkmate-1440")
        shot(m, "phone-06-checkmate-390")
        no_overflow(m)
    check("沒輪到的一方走不動；f3 e5 g4 Qh4# 雙方同步出現終局面板，手機無水平捲動", step_play)

    def min_tap(page, selector):
        for box in [page.locator(selector).nth(i).bounding_box() for i in range(page.locator(selector).count())]:
            assert box and box["height"] >= 44, f"{selector} height {box}"

    def step_result():
        for pg, title, tone in ((d, "你輸了", "result-loss"), (m, "你贏了", "result-win")):
            panel = pg.locator(".result-panel")
            expect(panel).to_have_class(re.compile(tone))
            expect(panel.locator(".result-title")).to_have_text(title)
            expect(panel.locator(".result-reason")).to_have_text("將死・黑方勝")
            expect(panel.get_by_role("button", name="再來一局（交換執子）")).to_be_enabled()
            expect(panel.get_by_role("button", name="回對局列表")).to_be_visible()
            assert panel.get_by_role("link", name="回遊戲王大廳").get_attribute("href").rstrip("/") == LOBBY
            for sel in (".result-primary", ".result-secondary", ".result-link"):
                min_tap(pg, sel)
        expect(d.locator(".game-result")).to_have_count(0)
        m.locator(".result-panel").scroll_into_view_if_needed()
        shot(d, "desk-06-result-1440")
        shot(m, "phone-07-result-390")
    check("終局面板：輸方「你輸了」、贏方「你贏了」、原因「將死・黑方勝」，三個按鈕高度都 ≥44px", step_result)

    def step_reload():
        m.reload()
        expect(m.locator(".result-panel .result-title")).to_have_text("你贏了", timeout=20000)
        moves_count(m, 4)
    check("手機重新整理後仍是同一局的終局面板", step_reload)

    def step_rematch():
        m.get_by_role("button", name="再來一局（交換執子）").click()
        m.wait_for_url(lambda url: CHESS_URL.search(url) and game["id"] not in url, timeout=20000)
        game["rematchUrl"] = m.url
        game["rematchId"] = m.url.rsplit("/", 1)[1]
        expect(m.locator(".your-turn")).to_be_visible(timeout=15000)
        shot(m, "phone-08-rematch-white-390")
        go = d.get_by_role("button", name="前往再戰對局")
        expect(go).to_be_visible(timeout=15000)
        shot(d, "desk-07-rematch-offer-1440")
        go.click()
        d.wait_for_url(re.compile(re.escape(game["rematchId"]) + "$"), timeout=20000)
        move(m, "e2", "e4")
        moves_count(d, 1)
        expect(d.locator(".your-turn")).to_be_visible(timeout=15000)
        shot(d, "desk-08-rematch-black-1440")
    check("小華按「再來一局」→ 新局小華執白先走；阿明看到「前往再戰對局」進入同一局，e4 雙方同步", step_rematch)

    def step_resign():
        d.locator(".resign-button").click()
        expect(d.locator(".result-panel .result-title")).to_have_text("你輸了", timeout=15000)
        expect(m.locator(".result-panel .result-title")).to_have_text("你贏了", timeout=15000)
        expect(m.locator(".result-panel .result-reason")).to_have_text("投降・白方勝")
    check("再戰局阿明投降：雙方面板同步，原因「投降・白方勝」", step_resign)

    def step_back():
        d.locator(".game-header").get_by_role("button", name="回對局列表").click()
        expect(d.get_by_role("heading", name="我的對局")).to_be_visible(timeout=15000)
        shot(d, "desk-09-back-to-list-1440")
        m.get_by_role("link", name="回遊戲王大廳").click()
        m.wait_for_url(lambda url: url.startswith(LOBBY), timeout=20000)
        shot(m, "phone-09-lobby-390")
        m.goto(BASE + "#/games")
        expect(m.get_by_role("heading", name="我的對局")).to_be_visible(timeout=20000)
    check("回對局列表回到「我的對局」；回遊戲王大廳連到大廳，再回西洋棋仍是登入狀態", step_back)

    def logout(page, prefix):
        page.get_by_role("button", name="登出").click()
        expect(page.get_by_role("heading", name="登入西洋棋對戰")).to_be_visible(timeout=20000)
        session = page.evaluate(f"fetch('{LOBBY}/api/session', {{ credentials: 'include' }}).then((r) => r.json())")
        assert session.get("user") is None, session
        token = page.evaluate("localStorage.getItem('chess.sessionToken')")
        assert token is None, token
        shot(page, f"{prefix}-10-logged-out")

    def step_logout():
        logout(d, "desk")
        logout(m, "phone")
    check("雙方登出：回登入頁、大廳 session 清掉、本機 token 清掉", step_logout)

    def step_no_errors():
        assert not errors, errors
    check("頁面沒有未捕捉的 JS 錯誤", step_no_errors)
    browser.close()

summary = {"codes": codes, "gameId": game.get("id"), "rematchId": game.get("rematchId"), "results": results}
(OUT / "results.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(summary, ensure_ascii=False))
print(f"{sum(r['ok'] for r in results)}/{len(results)} passed")
