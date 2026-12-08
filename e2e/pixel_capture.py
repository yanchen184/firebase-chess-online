"""pixel-match 截圖：兩個大廳帳號在桌機 1440x900 與手機 390x844 各截「進入（我的對局）」「對局中」「結算」viewport 圖。

用法：python e2e/pixel_capture.py <輸出目錄>
環境變數：
  CHESS_BASE_URL  西洋棋網址（預設 https://chess.yanchen.app/）
  LOBBY_ORIGIN    大廳網址（預設 https://game.yanchen.app）
  E2E_MING_EMAIL/PASSWORD、E2E_HUA_EMAIL/PASSWORD  兩個既有大廳帳號（必填）
  LOCAL_BUILD     設成 build 目錄時，網頁靜態檔改由本機 build 提供，/api 與 /media 仍走 CHESS_BASE_URL
  PIXEL_STAGES    設成 entry 時只截進入畫面並印出主要區塊的位置與尺寸（px），沒有收到邀請時由第二個帳號建一局邀請第一個帳號
截圖會遮蓋暱稱、玩家代碼與 email 欄位。
"""
import mimetypes
import os
import re
import sys
import time
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("CHESS_BASE_URL", "https://chess.yanchen.app/")
LOBBY = os.environ.get("LOBBY_ORIGIN", "https://game.yanchen.app").rstrip("/")
LOCAL_BUILD = os.environ.get("LOCAL_BUILD")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "pixel-output")
OUT.mkdir(parents=True, exist_ok=True)
CHESS_URL = re.compile(r"#/chess/[A-Za-z0-9_-]+$")
MASK = "#7a6a5a"
SQUARE_JS = """(pos) => {
  const labels = (k) => [...document.querySelectorAll(`.${k}-label`)].map((l) => l.textContent);
  return labels('rank').indexOf(pos[1]) * 8 + labels('file').indexOf(pos[0]);
}"""
PRIVATE = ["nav li span", "[data-testid=player-code]", ".player-name", ".game-header h2",
           ".current-turn", "[data-testid=game-card] h3", ".chat-message .sender", "input[type=email]"]


def account(key):
    return {"email": os.environ[f"E2E_{key}_EMAIL"], "password": os.environ[f"E2E_{key}_PASSWORD"]}


def serve_local(route):
    path = urlparse(route.request.url).path
    if path.startswith("/api") or path.startswith("/media"):
        return route.continue_()
    file = Path(LOCAL_BUILD) / path.lstrip("/")
    if not file.is_file():
        file = Path(LOCAL_BUILD) / "index.html"
    route.fulfill(status=200, body=file.read_bytes(),
                  content_type=mimetypes.guess_type(str(file))[0] or "application/octet-stream")


def shot(page, name):
    time.sleep(0.8)
    page.screenshot(path=str(OUT / f"{name}.png"), mask=[page.locator(s) for s in PRIVATE], mask_color=MASK)
    print("shot", name, flush=True)


ENTRY_BOXES = {"nav": "header", "h1": "h1", "create": "a[href='#/games/new']", "code-card": "section[aria-label=我的玩家代碼]",
               "section-h2": "main section:not([aria-label]) h2", "card": "[data-testid=game-card]",
               "card-btn": "[data-testid=game-card] a", "badge": "[data-testid=game-card] span.rounded-full"}


def print_boxes(page, label):
    for name, sel in ENTRY_BOXES.items():
        box = page.locator(sel).first.bounding_box()
        print(label, name, box and {k: round(v) for k, v in box.items()})


def login(page, user):
    page.goto(BASE)
    page.get_by_role("button", name="用遊戲王大廳帳號登入").click()
    page.wait_for_url(re.compile(re.escape(LOBBY) + r"/login"), timeout=20000)
    form = page.locator("#form-login")
    form.locator("input[name=email]").fill(user["email"])
    form.locator("input[name=password]").fill(user["password"])
    form.locator("button[type=submit]").click()
    page.wait_for_url(lambda url: "/login" not in url, timeout=20000)
    expect(page.get_by_role("heading", name="我的對局")).to_be_visible(timeout=20000)
    return page.get_by_test_id("player-code").inner_text()


def move(page, frm, to):
    for pos in (frm, to):
        page.locator(".chess-square").nth(page.evaluate(SQUARE_JS, pos)).click()


def wait_moves(page, n):
    expect(page.locator(".notation-item")).to_have_count(n, timeout=15000)


with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome")
    desk_ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    phone_ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    if LOCAL_BUILD:
        host = urlparse(BASE).netloc
        for ctx in (desk_ctx, phone_ctx):
            ctx.route(re.compile(rf"https://{re.escape(host)}/.*"), serve_local)
    d, m = desk_ctx.new_page(), phone_ctx.new_page()
    errors = []
    for label, pg in (("desk", d), ("phone", m)):
        pg.on("pageerror", lambda e, label=label: errors.append(f"{label}: {e}"))

    ming_code = login(d, account("MING"))
    hua_code = login(m, account("HUA"))
    if os.environ.get("PIXEL_STAGES") == "entry" and not d.get_by_role("link", name="查看並加入").count():
        m.get_by_role("link", name="建立新對局").click()
        m.get_by_label("對手玩家代碼").fill(ming_code)
        m.locator(".create-button").click()
        m.wait_for_url(CHESS_URL, timeout=20000)
        m.goto(BASE)
        expect(d.get_by_role("link", name="查看並加入")).to_be_visible(timeout=20000)
    shot(d, "desk-1-entry")
    shot(m, "phone-1-entry")
    if os.environ.get("PIXEL_STAGES") == "entry":
        print_boxes(d, "desk")
        print_boxes(m, "phone")
        print("code length", len(hua_code))
        print("errors", errors)
        browser.close()
        sys.exit(0)

    d.get_by_role("link", name="建立新對局").click()
    d.get_by_label("對手玩家代碼").fill(hua_code)
    d.locator(".create-button").click()
    d.wait_for_url(CHESS_URL, timeout=20000)
    game_url = d.url
    m.goto(game_url)
    m.get_by_role("button", name="加入對局").click()
    expect(d.locator(".your-turn")).to_be_visible(timeout=15000)

    plies = [("e2", "e4"), ("e7", "e5"), ("f1", "c4"), ("b8", "c6"), ("d1", "h5")]
    for i, (frm, to) in enumerate(plies):
        mover, other = (d, m) if i % 2 == 0 else (m, d)
        move(mover, frm, to)
        wait_moves(other, i + 1)
    wait_moves(d, len(plies))
    shot(d, "desk-2-playing")
    shot(m, "phone-2-playing")
    m.evaluate("window.scrollTo(0, 0)")

    move(m, "g8", "f6"); wait_moves(d, 6)
    move(d, "h5", "f7")
    expect(d.locator(".result-panel")).to_be_visible(timeout=15000)
    expect(m.locator(".result-panel")).to_be_visible(timeout=15000)
    shot(d, "desk-3-result")
    m.locator(".result-panel").scroll_into_view_if_needed()
    shot(m, "phone-3-result")
    m.evaluate("window.scrollTo(0, 0)")
    shot(m, "phone-3-result-top")

    for label, pg in (("desk", d), ("phone", m)):
        overflow = pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        print(label, "overflow", overflow)
    print("errors", errors)
    browser.close()
