"""Screenshots + interaction checks of the Fotos app on a simulated iPhone 15 Pro (Playwright WebKit).
Run via dev/run.sh. Expects a Nextcloud test instance at $NC_URL with user $NC_USER (password in /secrets/admin)."""
import sys, time, json, os
BASE = os.environ.get("NC_URL", "http://localhost:8085"); USER = os.environ.get("NC_USER", "testadmin")
from playwright.sync_api import sync_playwright
OUT = "/out"; CLEAN = bool(os.environ.get("CLEAN")); SAT, SAB = (0, 0) if CLEAN else (59, 34)
PW = open("/secrets/admin").read().strip()
steps = sys.argv[1:] or ["main"]
with sync_playwright() as p:
    dev = p.devices["iPhone 15 Pro"]
    b = p.webkit.launch()
    ctx = b.new_context(**dev, color_scheme="dark", locale="de-DE")
    pg = ctx.new_page()
    logs = []
    pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}"))
    pg.on("pageerror", lambda e: logs.append(f"PAGEERROR: {e}"))
    pg.on("response", lambda r: logs.append(f"error: HTTP {r.status} {r.request.method} {r.url[:150]}") if r.status >= 400 else None)
    pg.goto(BASE + "/login")
    pg.fill("#user", USER); pg.fill("#password", PW); pg.keyboard.press("Enter")
    pg.wait_for_load_state("networkidle")
    pg.evaluate(f"localStorage.setItem('fpTest','{SAT},{SAB}')"); 
    if os.environ.get("FP_LANG"): pg.evaluate(f"localStorage.setItem('fpLang','{os.environ['FP_LANG']}')")
    def overlay():
        pg.evaluate(f"""() => {{ if (document.getElementById('ovl')) return;
          const w=document.createElement('div');w.id='ovl';w.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:999999';
          w.innerHTML='<div style="position:absolute;left:0;right:0;top:0;height:{SAT}px;background:rgba(255,0,0,.18);border-bottom:1px solid red"></div><div style="position:absolute;left:50%;transform:translateX(-50%);top:11px;width:125px;height:37px;border-radius:20px;background:#000"></div><div style="position:absolute;left:0;right:0;bottom:0;height:{SAB}px;background:rgba(255,0,0,.18);border-top:1px solid red"></div><div style="position:absolute;left:50%;transform:translateX(-50%);bottom:8px;width:134px;height:5px;border-radius:3px;background:#fff"></div>';
          document.body.append(w); }}""")
    def shot(n):
        CLEAN or overlay(); pg.screenshot(path=f"{OUT}/{n}.png"); print("shot", n)
    def drag(x0, y0, x1, y1, steps=12, hold=0):
        pg.mouse.move(x0, y0); pg.mouse.down()
        if hold: time.sleep(hold)
        for i in range(1, steps + 1): pg.mouse.move(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); time.sleep(0.01)
        pg.mouse.up()
    pg.goto(BASE + "/index.php/apps/fotopwa/"); pg.wait_for_load_state("networkidle"); time.sleep(2)
    try:
     for s in steps:
         if s == "main": shot("f_main")
         elif s == "scroll":
             pg.evaluate("document.querySelector('.scroller').scrollTop=900"); time.sleep(1.2); shot("f_scroll")
             pg.evaluate("document.querySelector('.scroller').scrollTop=0"); time.sleep(.5)
         elif s == "viewer":
             pg.locator(".cell img.ld").nth(2).click(); time.sleep(1.5); shot("f_viewer")
             drag(330, 400, 40, 400); time.sleep(1); shot("f_viewer_next")
             pg.mouse.click(196, 420); time.sleep(.6); shot("f_viewer_nochrome"); pg.mouse.click(196, 420); time.sleep(.6)
             pg.locator(".v-bot button").nth(2).click(); time.sleep(1.2); print("info:", pg.evaluate("document.querySelector('.v-info').className + ' ' + document.querySelector('.v-info').innerText.slice(0,200)")); shot("f_viewer_info")
             pg.mouse.click(196, 150); time.sleep(.6)
             drag(196, 300, 196, 600); time.sleep(1); shot("f_viewer_closed")
         elif s == "video":
             pg.evaluate("""async()=>{const A=window.FotosApp;const tl=A.main;for(let i=0;i<tl.total;i++){const p=await tl.photoAt(i);if(p&&p.isvideo){A.openViewer(tl,p);return i}}}"""); time.sleep(2.5); shot("f_video")
             pg.keyboard.press("Escape"); time.sleep(.8)
         elif s == "select":
             c = pg.locator(".cell img.ld").nth(1).bounding_box()
             pg.mouse.move(c["x"] + 20, c["y"] + 20); pg.mouse.down(); time.sleep(.7)
             c2 = pg.locator(".cell img.ld").nth(3).bounding_box(); pg.mouse.move(c2["x"] + 20, c2["y"] + 20, steps=5); pg.mouse.up(); time.sleep(.6)
             shot("f_select")
             pg.locator(".topbar .iconbtn").last.click() if False else pg.evaluate("window.FotosApp.active().setSelecting(false)"); time.sleep(.4)
         elif s == "collections":
             pg.locator(".tab").nth(1).click(); time.sleep(2); shot("f_collections")
         elif s == "album":
             pg.locator(".album").first.click(); time.sleep(2); shot("f_album")
             pg.locator(".push .topbar .iconbtn").first.click(); time.sleep(.6)
         elif s == "search":
             pg.locator(".tab").nth(2).click(); time.sleep(1.2); shot("f_search")
             pg.locator(".searchbox input").fill("urla"); time.sleep(.6); shot("f_search_q")
             pg.locator(".searchbox input").fill(""); pg.locator(".tab").nth(0).click(); time.sleep(.5)
         elif s == "story":
             if pg.locator(".mem-card").count():
                 pg.locator(".mem-card").first.click(); time.sleep(1.5); shot("f_story"); pg.locator(".s-x").click(); time.sleep(.5)
             else: print("no memories")
         elif s == "pinch":
             pg.evaluate("window.FotosApp.main.zoomBy(-1)"); time.sleep(.8); shot("f_cols3"); pg.evaluate("window.FotosApp.main.zoomBy(1)"); time.sleep(.3)
         elif s == "light":
             pg.emulate_media(color_scheme="light"); time.sleep(.5); shot("f_light"); pg.emulate_media(color_scheme="dark")
         elif s == "trash":
             pg.locator(".tab").nth(1).click(); time.sleep(1.2)
             pg.locator(".qbtn", has_text="Papierkorb").first.click(); time.sleep(2); shot("f_trash")
             if pg.locator(".push .cell").count():
                 pg.locator(".push .cell").first.click(); time.sleep(.4); shot("f_trash_sel")
                 pg.locator(".push .selbar button").first.click(); time.sleep(2.5); shot("f_trash_restored")
             cells = pg.locator(".push .cell")
             if cells.count() >= 2:
                 b0 = cells.nth(0).bounding_box(); b1 = cells.nth(1).bounding_box()
                 pg.mouse.move(b0["x"] + 20, b0["y"] + 20); pg.mouse.down(); time.sleep(.6)
                 pg.mouse.move(b1["x"] + 20, b1["y"] + 20, steps=5); pg.mouse.up(); time.sleep(.4); shot("f_trash_drag")
                 print("TRASH DRAG selected", pg.locator(".push .cell.on").count())
                 pg.locator(".push .topbar .iconbtn").last.click(); time.sleep(.2); pg.locator(".push .topbar .iconbtn").last.click(); time.sleep(.2)
             if pg.locator(".push .cell").count():
                 n0 = pg.locator(".push .cell").count(); pg.locator(".push .cell").first.click(); time.sleep(.3)
                 pg.locator(".push .selbar button.danger").click(); time.sleep(.6); shot("f_trash_confirm")
                 pg.locator(".sheet .act.danger").click(); time.sleep(2.5); shot("f_trash_deleted")
                 print("TRASH DELETE", n0, "->", pg.locator(".push .cell").count())
             pg.locator(".push .topbar .iconbtn").first.click(); time.sleep(.6); pg.locator(".tab").nth(0).click(); time.sleep(.5)
         elif s == "albummenu":
             pg.locator(".tab").nth(1).click(); time.sleep(1.2); pg.locator(".album").first.click(); time.sleep(2)
             c = pg.locator(".push .cell img.ld").first.bounding_box()
             pg.mouse.move(c["x"] + 20, c["y"] + 20); pg.mouse.down(); time.sleep(.7); pg.mouse.up(); time.sleep(.5); shot("f_album_sel")
             pg.evaluate("window.FotosApp.active().setSelecting(false)"); time.sleep(.3)
             pg.locator(".push .topbar .iconbtn").last.click(); time.sleep(.6); shot("f_album_menu"); pg.locator(".sheet-bg").click(); time.sleep(.4)
             pg.locator(".push .topbar .iconbtn").first.click(); time.sleep(.6); pg.locator(".tab").nth(0).click(); time.sleep(.5)
         elif s == "english":
             pg.evaluate("localStorage.setItem('fpLang','en')"); pg.reload(); time.sleep(4); shot("f_en_main")
             pg.locator(".tab").nth(1).click(); time.sleep(1.2); shot("f_en_coll")
             pg.locator(".tab").nth(0).click(); time.sleep(.5); pg.locator(".avatar").click(); time.sleep(.6); shot("f_en_account"); pg.mouse.click(200, 100); time.sleep(.4)
             pg.evaluate("localStorage.removeItem('fpLang')"); pg.reload(); time.sleep(3)
         elif s == "people":
             pg.locator(".tab").nth(2).click(); time.sleep(2)
             pg.locator(".person").first.click(); time.sleep(2)
             pg.locator(".push .topbar .iconbtn").last.click(); time.sleep(.6); shot("f_person_menu")
             pg.locator(".sheet .act").first.click(); time.sleep(.6)
             pg.locator(".sheet input.txt").fill("Anna C"); shot("f_person_rename"); pg.locator(".sheet .act.primary").click(); time.sleep(2); shot("f_person_renamed")
             print("TITLE", pg.locator(".push .topbar h1").last.inner_text())
             pg.locator(".push .topbar .iconbtn").first.click(); time.sleep(.8)
             pg.locator(".searchbox input").fill("a"); pg.locator(".searchbox input").fill(""); time.sleep(1.5)
             pg.locator(".person").nth(1).click(); time.sleep(2)
             pg.locator(".push .topbar .iconbtn").last.click(); time.sleep(.6)
             pg.locator(".sheet .act").nth(1).click(); time.sleep(1.5); shot("f_person_merge")
             pg.locator(".sheet .pgrid .person").first.click(); time.sleep(.8); shot("f_person_merge_confirm")
             pg.locator(".sheet .act.primary").click(); time.sleep(4); shot("f_person_merged")
             print("TITLE", pg.locator(".push .topbar h1").last.inner_text(), pg.locator(".push .topbar .sub").last.inner_text())
         elif s == "lens":
             pg.locator(".tab").nth(2).click(); time.sleep(1.5)
             pg.locator(".searchbox input").fill("Frosch"); time.sleep(3); shot("f_lens")
             print("LENS cells", pg.locator(".lens-grid .cell img").count())
             pg.locator(".lens-grid .cell").first.click(); time.sleep(2.5); shot("f_lens_photo")
             print("LENS viewer open", pg.evaluate("FotosApp.viewer.open"))
             pg.locator(".v-top .iconbtn").first.click(); time.sleep(1); shot("f_lens_all")
             print("LENS view", pg.locator(".push .topbar .sub").last.inner_text())
             pg.locator(".push .topbar .iconbtn").first.click(); time.sleep(.6); pg.locator(".searchbox input").fill(""); pg.locator(".tab").nth(0).click(); time.sleep(.5)
         elif s == "map":
             pg.locator(".tab").nth(1).click(); time.sleep(1.2); pg.locator(".qbtn", has_text="Map").first.click() if pg.locator(".qbtn", has_text="Map").count() else pg.locator(".qbtn", has_text="Karte").first.click()
             time.sleep(5); shot("f_map")
             print("MAP markers", pg.locator(".mapc").count(), pg.locator(".map-area").inner_text())
             pg.locator(".map-area").click(); time.sleep(2.5); shot("f_map_area")
             print("MAP area", pg.locator(".push .topbar .sub").last.inner_text())
             pg.locator(".push .topbar .iconbtn").last.click(); time.sleep(.6)
             pg.locator(".map-back").click(); time.sleep(.6); pg.locator(".tab").nth(0).click(); time.sleep(.5)
         elif s == "editor":
             pg.locator(".cell img.ld").nth(3).click(); time.sleep(1.5)
             pg.locator(".v-top .iconbtn").last.click(); time.sleep(.6); shot("f_v_more")
             pg.locator(".sheet .act", has_text="Edit").first.click() if pg.locator(".sheet .act", has_text="Edit").count() else pg.locator(".sheet .act", has_text="Bearbeiten").first.click()
             time.sleep(2); shot("f_editor")
             pg.locator(".ed-tool").first.click(); time.sleep(.4)
             pg.locator(".ed-chip").nth(2).click(); time.sleep(.4); shot("f_editor_crop")
             pg.locator(".ed-tabs button").nth(1).click(); time.sleep(.6); pg.locator(".ed-filter").nth(5).click(); time.sleep(.4); shot("f_editor_filter")
             pg.locator(".ed-save").click(); time.sleep(.6); pg.locator(".sheet .act.primary").click(); time.sleep(5); shot("f_editor_saved")
         elif s == "links":
             pg.locator(".cell img.ld").nth(2).click(); time.sleep(1.5)
             pg.locator(".v-top .iconbtn").last.click(); time.sleep(.6)
             pg.locator(".sheet .act").nth(0).click(); time.sleep(2); shot("f_link_photo")
             print("LINK", pg.locator(".linkbox").inner_text())
             pg.mouse.click(200, 100); time.sleep(.5); pg.keyboard.press("Escape"); time.sleep(1)
             pg.locator(".tab").nth(1).click(); time.sleep(1.2); pg.locator(".album").first.click(); time.sleep(2)
             pg.locator(".push .topbar .iconbtn").last.click(); time.sleep(.6); shot("f_album_menu2")
             pg.locator(".sheet .act").nth(1).click(); time.sleep(2); shot("f_link_album")
             print("ALINK", pg.locator(".linkbox").inner_text())
             pg.mouse.click(200, 100); time.sleep(.5)
             pg.locator(".push .topbar .iconbtn").last.click(); time.sleep(.6); pg.locator(".sheet .act").nth(0).click(); time.sleep(2.5); shot("f_pick")
             cs = pg.locator(".push").last.locator(".cell img.ld"); cs.nth(1).click(); cs.nth(2).click(); time.sleep(.3); shot("f_pick_sel")
             print("PICK", pg.locator(".pickbtn").inner_text()); pg.locator(".pickbtn").click(); time.sleep(4); shot("f_pick_done")
             print("ALBUM", pg.locator(".push .topbar .sub").last.inner_text())
             pg.locator(".push .topbar .iconbtn").first.click(); time.sleep(.6); pg.locator(".tab").nth(0).click(); time.sleep(.5)
         elif s == "archive":
             n0 = pg.evaluate("window.FotosApp.main.total")
             pg.locator(".cell img.ld").nth(4).click(); time.sleep(1.5)
             pg.locator(".v-top .iconbtn").last.click(); time.sleep(.6)
             pg.locator(".sheet .act", has_text="Archiv").first.click(); time.sleep(3); shot("f_archived")
             print("ARCHIVE main", n0, "->", pg.evaluate("window.FotosApp.main.total"))
             pg.locator(".tab").nth(1).click(); time.sleep(1.2); pg.locator(".qbtn", has_text="Archiv").first.click(); time.sleep(2.5); shot("f_archive_view")
             print("ARCHIVE view", pg.locator(".push .topbar .sub").last.inner_text())
             pg.locator(".push .cell img.ld").first.click(); time.sleep(1.5); pg.locator(".v-top .iconbtn").last.click(); time.sleep(.6)
             pg.locator(".sheet .act", has_text="rchiv").first.click(); time.sleep(3)
             print("ARCHIVE view after", pg.locator(".push .topbar .sub").last.inner_text())
             pg.locator(".push .topbar .iconbtn").first.click(); time.sleep(.6); pg.locator(".tab").nth(0).click(); time.sleep(2)
             print("ARCHIVE main back", pg.evaluate("window.FotosApp.main.total"))
         elif s == "facerm":
             pg.locator(".tab").nth(2).click(); time.sleep(2); pg.locator(".person").first.click(); time.sleep(2.5)
             sub0 = pg.locator(".push .topbar .sub").last.inner_text()
             c = pg.locator(".push").last.locator(".cell img.ld").first.bounding_box(); pg.mouse.move(c["x"] + 20, c["y"] + 20); pg.mouse.down(); time.sleep(.7); pg.mouse.up(); time.sleep(.4)
             time.sleep(.3); shot("f_sel"); pg.locator(".selbar button", has_text="More").first.click(); time.sleep(.6); shot("f_sel_more")
             pg.locator(".sheet .act", has_text="“").first.click() if pg.locator(".sheet .act", has_text="“").count() else pg.locator(".sheet .act", has_text="„").first.click()
             time.sleep(3); print("FACE", sub0, "->", pg.locator(".push .topbar .sub").last.inner_text())
             pg.locator(".push .topbar .iconbtn").first.click(); time.sleep(.6); pg.locator(".tab").nth(0).click(); time.sleep(.5)
         elif s == "date":
             pg.locator(".cell img.ld").nth(5).click(); time.sleep(1.5)
             pg.locator(".v-top .iconbtn").last.click(); time.sleep(.6)
             pg.locator(".sheet .act", has_text="Change date").first.click()
             time.sleep(.6); shot("f_date")
             pg.locator(".sheet input").fill("2019-07-14T15:30"); pg.locator(".sheet .act.primary").click(); time.sleep(5); shot("f_date_done")
             print("DATE", pg.evaluate("(async()=>{const r=await fetch('/index.php/apps/memories/api/days',{headers:{'OCS-APIRequest':'true'}});const d=await r.json();return d.filter(x=>x.dayid===18091).map(x=>x.count)})()"))
         elif s == "similar":
             pg.locator(".cell img.ld").nth(6).click(); time.sleep(1.5)
             pg.locator(".v-top .iconbtn").last.click(); time.sleep(.6); shot("f_sim_menu")
             pg.locator(".sheet .act", has_text="Similar").first.click(); time.sleep(3); shot("f_sim")
             print("SIMILAR", pg.locator(".push .topbar .sub").last.inner_text())
             pg.locator(".push .topbar .iconbtn").first.click(); time.sleep(.6)
             pg.locator(".tab").nth(2).click(); time.sleep(1.5); shot("f_picsearch_box")
             with pg.expect_file_chooser() as fc:
                 pg.locator(".picsearch").click()
             fc.value.set_files("/t/query.jpg"); time.sleep(4); shot("f_picsearch")
             print("PICSEARCH", pg.locator(".push .topbar .sub").last.inner_text())
             pg.locator(".push .topbar .iconbtn").first.click(); time.sleep(.6); pg.locator(".tab").nth(0).click(); time.sleep(.5)
         elif s == "account":
             pg.locator(".avatar").click(); time.sleep(.6); shot("f_account"); pg.locator(".sheet-bg").click(); time.sleep(.4)
    finally:
     print("\n".join(l for l in logs if ("vend" in l or "error" in l.lower() or "PAGEERROR" in l) and "files:" not in l and "Failed to load resource" not in l)[:4000])
    b.close()
