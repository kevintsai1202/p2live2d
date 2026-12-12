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
        # 確認窄螢幕仍可開啟主站與問卷，不會覆蓋目前的角色。
        assert page.locator('#sam').is_hidden()
        assert page.locator('html').get_attribute('data-theme')=='dark'
        page.click('#theme')
        page.reload()
        assert page.locator('html').get_attribute('data-theme')=='light'
        page.click('#theme')
        for width in (320,360,768,1280):
            page.set_viewport_size({"width":width,"height":800})
            for href in ("https://aicut.mov/", "https://aicut.mov/survey/", "https://github.com/kevintsai1202/p2live2d"):
                link=page.locator(f'header a[href="{href}"]')
                assert link.is_visible() and link.get_attribute("target")=="_blank"
                link.click(trial=True)
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        assert page.is_disabled("#save")
        page.set_input_files("#file", pic)
        page.wait_for_selector("canvas")
        page.evaluate("instance.ready")
        assert page.locator('#sam').is_hidden()
        page.click('#theme')
        assert page.locator('#view canvas').count()==1
        page.click('#theme')
        print(page.inner_text("#status"))
        assert "無法啟動" not in page.inner_text("#status")
        # 固定姿勢時移動游標不得覆寫方向，恢復追蹤後再測手動校正。
        page.locator('#dirs button').nth(5).click()
        page.mouse.move(5,300)
        page.wait_for_function("instance.state.head[0]>.85")
        page.click('#resume')
        page.click('#hairPanel summary')
        page.check('#paint')
        page.select_option('#brush','pivot')
        page.locator('#view canvas').click(position={'x':200,'y':300})
        pivot=page.evaluate('instance.cfg.pivotY')
        page.select_option('#brush','add')
        page.locator('#view canvas').click(position={'x':60,'y':60})
        mask=page.evaluate('instance.cfg.hair')
        page.uncheck('#paint')
        page.locator('#physics input').nth(2).fill('43')
        page.locator("#lips").evaluate("el=>el.parentElement.open=true")
        page.locator("#lips input").nth(1).fill("24")
        # 測試清底預覽不會隨播放或匯出殘留。
        page.locator('[data-key=clean]').fill('112')
        page.check('#cleanPreview')
        page.click('#fine summary')
        page.select_option('#part',index=2)
        page.locator('[data-key=angle]').fill('-9')
        page.locator('#orientation').evaluate('el=>el.parentElement.open=true')
        page.locator('[data-key=guard]').fill('85')
        page.locator('[data-key=maxAngle]').fill('21')
        page.click('#fine summary')
        page.click('[data-name="A"]')
        assert not page.is_checked('#cleanPreview')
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
        assert page.evaluate("actor.cfg.guard===85 && actor.cfg.maxAngle===21")
        assert page.evaluate("actor.cfg.mouth.angle===-9 && actor.cfg.mouth.clean===112")
        assert page.evaluate("actor.cfg.pivotY")==pivot
        assert page.evaluate("actor.cfg.hair")==mask
        assert page.evaluate("actor.cfg.swing===43")
        # 在匯出檔逐像素檢查下巴正下方，避免只測到離頸部太遠的肩膀。
        page.evaluate("""Object.assign(actor.cfg,{turn:100,wind:0,blink:0,gaze:0,breath:0,follow:false});
           window.neckSample=()=>{
            const [l,r]=actor.cfg.eyes,d=r.x-l.x;
            return actor.canvas.getContext('2d').getImageData(Math.round((l.x+r.x)*.75-.45*d),
              Math.ceil(actor.cfg.chin*1.5),Math.round(.9*d),Math.round(.45*d)).data;
           };
           new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{window.neutral=neckSample();actor.look(1,.7);resolve()})))""")
        page.wait_for_function("actor.state.head[0]>.95")
        assert page.evaluate("neckSample().every((v,i)=>v===neutral[i])")
        page.evaluate("actor.look(1,0)")
        page.wait_for_function("actor.state.head[0]>.5")
        # 關閉頭部位移、風、呼吸與眼動，只留下由方向切換觸發的髮絲慣性。
        page.evaluate("""Object.assign(actor.cfg,{yaw:0,tilt:0,pitch:0,wind:0,gaze:0,breath:0,blink:0,follow:false});
          actor.look(1,0);window.pixels=()=>actor.canvas.getContext('2d').getImageData(0,0,768,768).data;true""")
        page.wait_for_function("Math.abs(actor.state.hair[2]-1)<.002 && actor.state.head[0]>.999")
        page.evaluate("window.rest=pixels();actor.look(-1,0)")
        page.wait_for_function("actor.state.head[0]<0 && actor.state.hair[2]>.1")
        page.evaluate("""window.delta=()=>pixels().reduce((n,v,i)=>n+(Math.abs(v-rest[i])>12),0);true""")
        moved=page.evaluate('delta()')
        page.wait_for_function("Math.abs(actor.state.hair[2]+1)<.002 && actor.state.head[0]<-.999")
        page.wait_for_timeout(500)
        settled=page.evaluate('delta()')
        print('髮絲通道變化量',moved,'回穩後',settled)
        assert moved>50 and settled<moved*.1
        page.evaluate("actor.destroy()")
        assert page.locator("canvas").count()==0 and not errors, errors
        browser.close()


if __name__ == "__main__":
    verify(Path(sys.argv[1]).resolve())
