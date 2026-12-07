"""兩個瀏覽器在 emulator 上從註冊下到將死，再玩一局 1A2B，並截圖。

用法：python e2e/two_player_match.py <輸出目錄>
"""
import json
import os
import re
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

CHESS_URL = re.compile(r"#/chess/[A-Za-z0-9]+$")
NUMBER_URL = re.compile(r"#/1a2b/[A-Za-z0-9]+$")
BASE = os.environ.get("CHESS_BASE_URL", "http://localhost:3456/firebase-chess-online/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e-output")
OUT.mkdir(parents=True, exist_ok=True)
STAMP = str(int(time.time()))
ALICE = {"email": f"alice{STAMP}@e2e.test", "name": "小白", "pw": "secret123"}
BOB = {"email": f"bob{STAMP}@e2e.test", "name": "小黑", "pw": "secret123"}
results = []
consoles = []


def check(name, fn):
    try:
        fn()
        results.append((name, True, ""))
        print("PASS", name, flush=True)
    except Exception as exc:  # noqa: BLE001
        results.append((name, False, str(exc).splitlines()[0]))
        print("FAIL", name, exc, flush=True)
        for label in ("a", "b"):
            pg = globals().get(label)
            if pg:
                pg.screenshot(path=str(OUT / f"fail-{label}.png"), full_page=True)
                print("URL", label, pg.url, flush=True)
        print("CONSOLE", consoles[-15:], flush=True)
        raise


def shot(page, name):
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)


SQUARE_JS = """(pos) => {
  const labels = (k) => [...document.querySelectorAll(`.${k}-label`)].map((l) => l.textContent);
  return labels('rank').indexOf(pos[1]) * 8 + labels('file').indexOf(pos[0]);
}"""


def square(page, pos):
    return page.locator(".chess-square").nth(page.evaluate(SQUARE_JS, pos))


def move(page, frm, to):
    square(page, frm).click()
    square(page, to).click()


def register(page, user):
    page.fill("#email", user["email"])
    page.fill("#username", user["name"])
    page.fill("#password", user["pw"])
    page.fill("#confirmPassword", user["pw"])
    page.get_by_role("button", name="Register").click()


def moves_count(page, n):
    expect(page.locator(".notation-item")).to_have_count(n, timeout=10000)


with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome")
    desk = browser.new_context(viewport={"width": 1280, "height": 900})
    phone = browser.new_context(**p.devices["iPhone 13"])
    a = desk.new_page()
    b = phone.new_page()
    errors = []
    consoles = []
    for pg0, who0 in ((a, "A"), (b, "B")):
        pg0.on("console", lambda m, who=who0: consoles.append(f"{who} {m.type}: {m.text[:200]}"))
    for pg, who in ((a, "A"), (b, "B")):
        pg.on("pageerror", lambda e, who=who: errors.append(f"{who}: {e}"))

    def step_entry():
        a.goto(BASE)
        expect(a.get_by_role("heading", name="Login")).to_be_visible(timeout=15000)
        assert a.url.endswith("#/login"), a.url
        shot(a, "01-entry-login")
    check("入口不空白，未登入轉到 #/login", step_entry)

    def step_register_a():
        a.get_by_role("main").get_by_role("link", name="Register").click()
        register(a, ALICE)
        expect(a.get_by_role("heading", name="我的對局")).to_be_visible(timeout=15000)
    check("A 註冊後進入儀表板", step_register_a)

    game_url = {}

    def step_create():
        a.get_by_role("link", name="建立新對局").click()
        a.fill("input[type=email]", BOB["email"])
        a.locator(".create-button").click()
        a.wait_for_url(CHESS_URL, timeout=15000)
        expect(a.get_by_text(f"等待 {BOB['email']} 加入")).to_be_visible()
        game_url["url"] = a.url
        shot(a, "02-created-waiting")
    check("A 建局後進入等待畫面", step_create)

    def step_invitee():
        b.goto(game_url["url"])
        expect(b.get_by_role("heading", name="Login")).to_be_visible(timeout=15000)
        b.get_by_role("main").get_by_role("link", name="Register").click()
        register(b, BOB)
        b.wait_for_url(CHESS_URL, timeout=15000)
        assert b.url == game_url["url"], b.url
        expect(b.get_by_role("button", name="加入對局")).to_be_visible(timeout=10000)
        shot(b, "03-mobile-invite-join")
    check("B 用對局連結註冊後回到同一局並看到加入按鈕", step_invitee)

    def step_invitee_identity():
        expect(b.locator(".black-player")).to_contain_text("(你，受邀尚未加入)")
        time.sleep(1)
        for pg in (a, b):
            expect(pg.locator(".spectators-header")).to_contain_text("觀眾 (0)")
        shot(b, "03b-mobile-invitee-identity")
    check("B 加入前標示為受邀者，不列入觀眾", step_invitee_identity)

    def step_join():
        b.get_by_role("button", name="加入對局").click()
        expect(a.locator(".current-turn")).to_contain_text("的回合", timeout=10000)
        expect(a.locator(".your-turn")).to_be_visible()
    check("B 加入後雙方開始，白方先走", step_join)

    def step_illegal():
        move(b, "e7", "e5")
        move(a, "e2", "e5")
        time.sleep(1)
        moves_count(a, 0)
        expect(a.locator(".action-error")).to_have_count(0)
    check("沒輪到的一方與不合法棋步不會寫入", step_illegal)

    def step_moves():
        move(a, "f2", "f3"); moves_count(b, 1)
        move(b, "e7", "e5"); moves_count(a, 2)
        move(a, "g2", "g4"); moves_count(b, 3)
    check("雙方輪流走棋並即時同步", step_moves)

    def step_reconnect():
        b.reload()
        b.wait_for_url(CHESS_URL)
        moves_count(b, 3)
        expect(b.locator(".your-turn")).to_be_visible()
        assert "♙" in square(b, "g4").inner_text()
        shot(b, "04-mobile-after-reload")
    check("B 重新整理後回到同一局，局面與回合正確", step_reconnect)

    def overlaps(r1, r2):
        return not (r1["x"] + r1["width"] <= r2["x"] or r2["x"] + r2["width"] <= r1["x"]
                    or r1["y"] + r1["height"] <= r2["y"] or r2["y"] + r2["height"] <= r1["y"])

    def step_mobile_chat():
        button = b.locator(".toggle-chat-button")
        expect(button).to_be_visible()
        board = b.locator(".chess-board").bounding_box()
        assert not overlaps(button.bounding_box(), board), "chat button overlaps board"
        assert b.locator(".game-header").evaluate("(h, btn) => h.contains(btn)", button.element_handle())
        button.click()
        chat = b.locator(".right-column.show")
        expect(chat).to_be_visible()
        chat_box = chat.bounding_box()
        board = b.locator(".chess-board").bounding_box()
        assert chat_box["y"] >= board["y"] + board["height"], f"chat {chat_box} board {board}"
        shot(b, "04b-mobile-chat-below-board")
        button.click()
        expect(b.locator(".right-column")).to_be_hidden()
    check("手機聊天鈕在標題列不遮棋盤，聊天區開在棋盤下方", step_mobile_chat)

    def step_mate():
        move(b, "d8", "h4")
        for pg in (a, b):
            expect(pg.locator(".game-result")).to_contain_text("Checkmate", timeout=10000)
        expect(a.locator(".move-history")).to_contain_text("Qh4#")
        shot(a, "05-desktop-checkmate")
        shot(b, "06-mobile-checkmate")
        b.set_viewport_size({"width": 390, "height": 844})
        overflow = b.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        assert overflow <= 0, f"horizontal overflow {overflow}px"
    check("將死後雙方看到結果，棋譜記 Qh4#，手機無水平捲動", step_mate)

    number_game = {}

    def secret_of(game_id):
        req = urllib.request.Request(
            f"http://127.0.0.1:8080/v1/projects/demo-chess-online/databases/(default)/documents/gameSecrets/{game_id}",
            headers={"Authorization": "Bearer owner"},
        )
        return json.load(urllib.request.urlopen(req))["fields"]["secretNumber"]["stringValue"]

    def step_number_create():
        b.set_viewport_size({"width": 375, "height": 812})
        a.goto(BASE + "#/games")
        a.get_by_role("link", name="建立新對局").click()
        a.locator(".game-type-card", has_text="1A2B").click()
        a.fill("input[type=email]", BOB["email"])
        a.locator(".create-button").click()
        a.wait_for_url(NUMBER_URL, timeout=15000)
        expect(a.get_by_text(f"等待 {BOB['email']} 加入，可把本頁網址傳給對方")).to_be_visible()
        number_game["url"] = a.url
        number_game["id"] = a.url.rsplit("/", 1)[1]
        b.goto(number_game["url"])
        b.get_by_role("button", name="加入對局").click()
        expect(b.locator(".your-turn")).to_be_visible(timeout=10000)
        expect(a.get_by_text("等待 小黑 猜測")).to_be_visible(timeout=10000)
        expect(a.get_by_label("猜測數字")).to_be_disabled()
        for page in (a, b):
            expect(page.get_by_role("heading", name="觀眾 (0)")).to_be_visible()
        shot(b, "07-mobile-1a2b-your-turn")
    check("1A2B：A 建局等待、B 從 1A2B 頁加入，A 輸入框停用並顯示等待文字，雙方不算觀眾", step_number_create)

    def step_number_guess():
        b.get_by_label("猜測數字").fill("0123")
        expect(b.get_by_role("button", name="提交")).to_be_enabled()
        b.get_by_role("button", name="提交").click()
        expect(a.locator(".guesses-table tbody tr")).to_have_count(1, timeout=10000)
        expect(a.get_by_label("猜測數字")).to_be_enabled()
        expect(b.get_by_text("等待 小白 猜測")).to_be_visible()
        overflow = b.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        assert overflow <= 0, f"horizontal overflow {overflow}px"
        shot(b, "08-mobile-1a2b-after-guess")
    check("1A2B：B 猜測經 Cloud Function 寫入並同步，375px 無水平捲動", step_number_guess)

    def step_number_win():
        a.get_by_label("猜測數字").fill(secret_of(number_game["id"]))
        a.get_by_role("button", name="提交").click()
        expect(a.get_by_text("恭喜！你猜出了正確的數字！")).to_be_visible(timeout=10000)
        expect(b.get_by_text("小白 先猜出答案，你輸了")).to_be_visible(timeout=10000)
        expect(b.locator(".secret-number span")).to_have_text(secret_of(number_game["id"]))
        overflow = b.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        assert overflow <= 0, f"horizontal overflow {overflow}px"
        shot(a, "09-desktop-1a2b-win")
        shot(b, "10-mobile-1a2b-lose")
    check("1A2B：A 猜中後雙方看到各自的結果與答案", step_number_win)
    def step_no_errors():
        assert not errors, errors
    check("兩個頁面沒有未捕捉的 JS 錯誤", step_no_errors)

    game_id = game_url["url"].rsplit("/", 1)[1]
    browser.close()

req = urllib.request.Request(
    f"http://127.0.0.1:8080/v1/projects/demo-chess-online/databases/(default)/documents/games/{game_id}",
    headers={"Authorization": "Bearer owner"},
)
doc = json.load(urllib.request.urlopen(req))
(OUT / "game.json").write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")
(OUT / "results.json").write_text(json.dumps({"gameId": game_id, "results": results}, ensure_ascii=False, indent=2), encoding="utf-8")
print("GAME", game_id)
