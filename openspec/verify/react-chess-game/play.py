"""用法：python play.py <build 目錄> <截圖目錄>。在本機 Chrome 操作修復後的畫面，不連任何後端。"""
import functools
import http.server
import pathlib
import sys
import threading
import time

from playwright.sync_api import sync_playwright

build, shots = sys.argv[1], pathlib.Path(sys.argv[2])
shots.mkdir(parents=True, exist_ok=True)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=build))
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}/"
results = []


def check(case, name, current, correct, actual):
    results.append(actual == current)
    print(f"{case}｜{name}｜實測 {actual}｜正確 {correct}｜"
          f"{'行為正確' if actual == correct else '缺口'}｜{'與規格一致' if actual == current else '與規格不符'}", flush=True)


def square(page, name):
    return page.locator(".square").nth((8 - int(name[1])) * 8 + "abcdefgh".index(name[0]))


def move(page, *moves):
    for text in moves:
        square(page, text[:2]).click()
        square(page, text[2:]).click()


def status(page):
    return page.locator(".game-status h2").inner_text()


def count(page):
    return page.locator(".moves-list li").count()


def wait_count(page, number, seconds):
    start = time.time()
    while count(page) < number and time.time() - start < seconds:
        page.wait_for_timeout(50)
    return round(time.time() - start, 1)


with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome")

    def fresh(mode=None):
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        page.errors = []
        page.on("pageerror", lambda error: page.errors.append(str(error)))
        page.goto(url)
        page.locator(".square").first.wait_for()
        if mode:
            page.select_option("select", mode)
        return page

    page = fresh()
    page.screenshot(path=shots / "start.png", full_page=True)
    move(page, "e2e4")
    check("RC-P1", "雙人模式走 e4 後輪到黑方", "黑方的回合", "黑方的回合", status(page))
    page.wait_for_timeout(800)
    check("RC-P2", "走棋音效播放失敗", True, False, any("source" in error for error in page.errors))

    page = fresh()
    move(page, "f2f3", "e7e5", "g2g4", "d8h4")
    check("RC-P3", "愚人將死後宣告黑方獲勝", "將死! 黑方獲勝!", "將死! 黑方獲勝!", status(page))

    page = fresh()
    move(page, "e2e4", "f7f6", "d1h5")
    square(page, "g7").click()
    stuck = page.locator(".valid-move").count() == 0
    move(page, "g7g6")
    check("RC-P4", "被將軍後無法走合法的 g6 解將", True, False, stuck and count(page) == 3)
    page.screenshot(path=shots / "check-stuck.png", full_page=True)

    page = fresh()
    move(page, "a2a4", "b7b5", "a4b5", "a7a6", "b5a6", "h7h6", "a6a7", "h6h5", "a7b8")
    check("RC-P5", "升變時自動變后，不能選", "♕", "可選后、車、象、馬", square(page, "b8").inner_text().strip())

    page = fresh()
    move(page, "e2e4", "a7a6", "e4e5", "d7d5")
    square(page, "e5").click()
    before = page.locator(".valid-move").count()
    square(page, "e5").click()
    move(page, "h2h3")
    page.click("text=撤銷上一步")
    square(page, "e5").click()
    check("RC-P6", "撤銷前後 e5 兵的可走格數（含過路兵）", "2→1", "2→2", f"{before}→{page.locator('.valid-move').count()}")

    for mode, label in (("computer-easy", "簡單"), ("computer-medium", "中等"), ("computer-hard", "困難")):
        page = fresh(mode)
        move(page, "e2e4")
        seconds = wait_count(page, 2, 120)
        check("RC-P7", f"電腦（{label}）會回應 e4", True, True, count(page) == 2)
        print(f"  回應時間 {seconds} 秒")

    page = fresh("computer-easy")
    for turn, text in enumerate(("e2e4", "d1h5", "h5f7"), start=1):
        move(page, text)
        if "被將軍" in status(page):
            break
        wait_count(page, turn * 2, 30)
    moves = count(page)
    page.wait_for_timeout(5000)
    check("RC-P8", "電腦被將軍後 5 秒內沒有走棋", True, False, "黑方被將軍" in status(page) and count(page) == moves)
    record = page.locator(".moves-list li").first.inner_text()
    check("RC-P10", "後來出現將軍時，第一步的記錄被標成將軍", "1. e2e4+", "1. e2e4", record)
    page.screenshot(path=shots / "ai-stuck.png", full_page=True)

    page = fresh()
    move(page, "e2e4")
    page.reload()
    page.locator(".square").first.wait_for()
    check("RC-P9", "重新整理後從新局開始", True, True, count(page) == 0)
    browser.close()

sys.exit(0 if all(results) else 1)
