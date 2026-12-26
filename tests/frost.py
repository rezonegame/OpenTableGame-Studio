"""Offline iteration journey. Optional argument: path to the single HTML."""
from pathlib import Path
import json,sys,uuid
from playwright.sync_api import sync_playwright,expect

root=Path(__file__).resolve().parents[1]
out=root/"output/playwright/frost"
out.mkdir(parents=True,exist_ok=True)
ident="霜轨救援-"+uuid.uuid4().hex[:8]
def check(p,tag,save=None,baseline=False):
    p.set_default_timeout(7000)
    errors=[]
    p.on("pageerror",lambda e:errors.append(str(e)))
    decisions=[]
    def decide(dialog):
        if decisions and dialog.type=="confirm":
            if not decisions.pop(0):
                dialog.dismiss()
                return
        dialog.accept()
    p.on("dialog",decide)
    def btn(t,scope=p):return scope.get_by_role("button",name=t,exact=True).first
    def hit(t,scope=p):
        b=btn(t,scope)
        b.tap() if tag=="phone" else b.click()
    def go(t):
        p.keyboard.press("Control+k")
        search=p.locator(".manager input[type=search]")
        search.fill(t)
        p.locator(".manager .cmd").first.click()
    def snap(t):p.screenshot(path=out/(tag+"-"+t+".png"))
    def export(t,name):
        path=out/(tag+"-"+name)
        if save:path=save(p,btn(t),path)
        else:
            with p.expect_download(timeout=25000) as dl:hit(t)
            dl.value.save_as(path)
        if name not in ("rules.pdf","report.md"):p.locator(".notice button").first.click(timeout=12000)
        if path.suffix==".pdf":
            import fitz
            with fitz.open(path) as f:
                assert len(f) and all(page.get_images() or page.get_drawings() for page in f)
                print(tag,name,len(f),"pages",flush=True)
        return path
    try:
        data=json.loads((root/"examples/frost-rail.json").read_bytes())
        data["title"]=ident
        p.locator(".intro input[type=file]").set_input_files(dict(name="frost.json",mimeType="application/json",buffer=json.dumps(data).encode()))
        hit("＋ 便签")
        title=p.get_by_label("便签标题",exact=True)
        title.fill("缺油还是缺牌？")
        title.press("Enter")
        body=p.get_by_label("便签正文",exact=True)
        body.fill("第 2 轮后，是否因手里没有救援列车而空过？")
        body.press("Control+Enter")
        if tag=="phone":hit("显示属性")
        p.get_by_label("试玩状态").select_option(label="待验证")
        if tag=="phone":hit("显示属性")
        snap("idea")
        go("机制编排")
        hit("对照开局方案")
        hit("对照试算 · 2 个方案")
        expect(p.locator(".audit .result")).to_have_count(2,timeout=20000)
        print(tag,p.locator(".audit .result").all_inner_texts().__str__()[:330],flush=True)
        snap("trial")
        hit("存入试玩记录")
        hit("关闭",p.locator("dialog.audit"))
        go("制作清单")
        for label,name,confirm in [("全部标记 PDF","tokens.pdf","确认标记已制齐"),("板块与版图 PDF","panel.pdf","确认板块与版图制齐"),("全部 PDF · 仅卡牌","cards.pdf","确认全部制作完成")]:
            export(label,name)
            if not baseline:
                decisions.append(False)
                hit(confirm)
                assert not decisions,"Expected a synchronous confirmation"
                expect(btn(confirm)).to_be_enabled()
                decisions.append(True)
            hit(confirm)
            assert not decisions
        snap("kit")
        if baseline:go("试玩记录")
        else:hit("前往试玩核对批次 →")
        p.locator(".issuePick").select_option(index=1)
        p.get_by_label("试玩目标").fill("验证空过")
        if baseline:
            p.get_by_label("试玩批次").select_option(index=1)
            p.get_by_text("配套批次",exact=True).first.click()
            for box in p.locator("main details input[type=checkbox]").all():box.check()
        else:
            expect(p.locator(".batchSummary")).to_contain_text("3 类")
            snap("batches")
        hit("开始计时")
        hit("新回合 0")
        hit("新回合 1")
        hit("资源不足 0")
        p.get_by_label("试玩笔记").fill("有燃料但没有列车，救援阶段被迫跳过。")
        hit("记录本轮")
        p.get_by_label("试玩笔记").fill("在列车牌上注明须持牌，另测保底救援。")
        snap("play")
        hit("结束并存档")
        snap("archive")
        if baseline:
            doc=json.loads(export("导出 JSON","baseline.json").read_bytes())
            print(tag,"pending note",doc.get("playDraft"),"linked",doc['plays'][0].get("issueTitle"),"batches",len(doc["sessions"][0]["batches"]),flush=True)
            return
        expect(p.get_by_label("试玩笔记")).to_have_value("")
        hit("需调整")
        hit("只看当前问题")
        expect(p.locator("main article")).to_have_count(2)
        record=p.locator("main article").first
        expect(record).to_contain_text("收尾笔记")
        hit("转化与预览",record)
        modal=p.locator("dialog.transfer[open]")
        hit("新增行动",modal)
        modal.get_by_label("行动名称").fill("徒步救援")
        modal.get_by_label("加入阶段").select_option(label="救援")
        for i,(name,n) in enumerate([("燃料","-1"),("声望","1")]):
            hit("＋ 资源变化",modal)
            row=modal.locator(".effect").nth(i)
            row.locator("select").select_option(label=name)
            row.get_by_label("变化",exact=True).fill(n)
        hit("对照试算 · 写入前后各 100 局",modal)
        modal.locator(".compare").wait_for(timeout=20000)
        # Profile comparisons use dispersed seeds since 1.5. Check that the
        # visible, deterministic A/B result is exactly the one retained.
        rates=modal.locator(".compare strong").inner_text().strip()
        assert rates=="31.1% → 28.0%",rates
        print(tag,"A/B",modal.locator(".compare").inner_text()[:190],flush=True)
        modal.locator(".compare").scroll_into_view_if_needed()
        modal.get_by_label("确认写入时将对照结果存入试玩记录").check()
        snap("change")
        hit("确认写入",modal)
        expect(p.locator(".seq input[aria-label=行动名称]").last).to_have_value("徒步救援")
        go("规则书")
        rules=p.get_by_label("规则正文",exact=True)
        rules.fill(rules.input_value()+"\n救援阶段可改为徒步救援，不出牌也不补牌，消耗 1 燃料得 1 声望。")
        export("规则 PDF","rules.pdf")
        go("试玩记录")
        hit("转化与预览",p.locator("main article").first)
        hit("更新牌文",modal)
        modal.get_by_label("目标卡牌").select_option(label="行动牌 · 救援列车")
        modal.get_by_label("写入内容").fill("救援阶段打出此牌，消耗 1 燃料得 3 声望。也可不出牌，按徒步规则结算。")
        hit("确认写入",modal)
        p.locator(".galleryPage").wait_for()
        go("制作清单")
        export("仅补打 6 张","reprint.pdf")
        decisions.append(True)
        hit("确认全部制作完成")
        assert not decisions
        hit("带入试玩 · 3 类配件")
        expect(p.locator(".batchSummary")).to_contain_text("6 件")
        p.get_by_label("试玩目标").fill("复测徒步救援")
        hit("开始计时")
        hit("新回合 0")
        hit("新回合 1")
        p.get_by_text("玩家计分",exact=True).click()
        hit("＋",p.locator(".playSession details").first)
        p.get_by_label("试玩笔记").fill("第二轮有燃料无列车，执行徒步救援得 1 分。")
        hit("结束并存档")
        expect(p.locator(".roundCompare")).to_contain_text("1 → 0")
        p.locator(".roundCompare").scroll_into_view_if_needed()
        snap("comparison")
        p.get_by_text("场次比较 · 2",exact=True).click()
        report=export("导出试玩复盘","report.md").read_text(encoding="utf8")
        assert "复测徒步救援" in report and "缺油还是缺牌" in report
        assert "得分 1 / 0 / 0 / 0" in report
        go("机制编排")
        hit("回合推演")
        hit("开始推演")
        p.locator(".round").first.wait_for()
        choices=[]
        for _ in range(45):
            if not p.locator(".turnBadge").count():break
            reveal=p.locator(".seq .round button").filter(has_text="查看手牌")
            if reveal.count():reveal.first.click()
            moves=p.locator("[data-guide=move]:enabled")
            if moves.count():
                choices.append(moves.first.locator("b").inner_text())
                moves.first.click()
            else:
                choices.append("跳过")
                hit("跳过")
        expect(p.locator(".turnBadge")).to_have_count(0)
        snap("played")
        print(tag,len(choices),choices.count("徒步救援"),p.locator(".seq .round").inner_text()[:100],flush=True)
        doc=json.loads(export("导出 JSON","final.json").read_bytes())
        assert len(doc["sequence"]["run"]["choices"])==len(choices)>0
        assert any(rates in v["text"] and v["issueId"]==doc["items"][-1]["id"] for v in doc["plays"])
        assert len(doc["runs"])==4 and doc["runs"][0]["rows"][0]["printed"]==6
        assert all(r["done"] for r in doc["runs"])
        assert len(doc["sessions"])==2 and len(doc["sessions"][0]["batches"])==3
        assert doc["plays"][0]["issueId"]==doc["items"][-1]["id"]
        assert doc["items"][-1]["issue"]=="需调整"
        print(tag,"PASS",len(doc["plays"]),"entries, 2 sessions, reprint 6",flush=True)
        assert not errors,errors
    except Exception as e:
        print(tag,str(e)[:280],errors,p.locator("body").inner_text()[:520],flush=True)
        snap("error")
        raise

if __name__=="__main__":
    html=Path(sys.argv[1]) if len(sys.argv)>1 else root/"portable/index.html"
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel="msedge",headless=True)
        p=b.new_page(offline=True,is_mobile=True,has_touch=True,viewport=dict(width=390,height=844))
        p.goto(html.resolve().as_uri())
        check(p,"phone",baseline="--baseline" in sys.argv)
        b.close()
