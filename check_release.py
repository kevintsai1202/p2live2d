"""以使用者自備的圖片檢查離線版與匯出檔，需安裝 playwright 和 Chrome。"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright


def verify(pic):
    """禁止網路要求，逐步驗證上傳、設定、下載、獨立掛載與銷毀。"""
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(offline=True)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto((Path(__file__).resolve().parent/"output/Studio.html").as_uri())
        assert page.is_disabled("#save")
        page.set_input_files("#file", pic)
        page.wait_for_selector("canvas")
        page.evaluate("instance.ready")
        print(page.inner_text("#status"))
        assert "無法啟動" not in page.inner_text("#status")
        page.locator("#lips").evaluate("el=>el.parentElement.open=true")
        page.locator("#lips input").nth(1).fill("24")
        page.click('[data-name="A"]')
        page.wait_for_function("instance.state.height>.5")
        with page.expect_download() as download:
            page.click("#save")
        script = download.value.path().read_text(encoding="utf8")
        assert "InferenceSession" not in script
        page.goto("about:blank")
        page.set_content('<div id="guide"></div>')
        page.add_script_tag(content=script)
        page.evaluate("window.actor=TalkingAvatar.mount('#guide');actor.ready")
        assert page.evaluate("actor.cfg.teeth===24")
        page.evaluate("actor.look(1,0)")
        page.wait_for_function("actor.state.head[0]>.5")
        page.evaluate("actor.destroy()")
        assert page.locator("canvas").count()==0 and not errors, errors
        browser.close()


if __name__ == "__main__":
    verify(Path(sys.argv[1]).resolve())
