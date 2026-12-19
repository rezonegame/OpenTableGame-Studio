"""Offline large-design stress and first-run regression. Run from the repo root."""
import json,sys,time,statistics,uuid
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
out=root/"output/playwright/endurance"
out.mkdir(exist_ok=True,parents=True)
ident="群岛工坊-"+uuid.uuid4().hex[:8]

def sample(size=2000):
    d=json.loads((root/"examples/frost-rail.json").read_bytes())
    d.update(title=ident,tool=4)
    d["items"] += [dict(id=str(uuid.uuid4()),title="岛屿订单 %04d"%i,text="支付 {价格} 金币换取木材和石料。",kind="card",price=None,x=0,y=0,n=2,pile="岛屿") for i in range(1,size+1)]
    return d

def check(p,tag,baseline=False,iterations=24):
    errors=[]
    p.on("pageerror",lambda e:errors.append(str(e)))
    p.set_default_timeout(45000)
    def hit(t):p.get_by_role("button",name=t,exact=True).first.click()
    def go(t):
        p.keyboard.press("Control+k")
        p.locator(".manager input[type=search]").fill(t)
        p.locator(".manager .cmd").first.click()
    def rows():return p.locator("main button.row").count()
    try:
        d=sample()
        file=p.locator(".intro input[type=file]")
        data=dict(name="isles.json",mimeType="application/json",buffer=json.dumps(d,ensure_ascii=False).encode())
        file.wait_for(state="attached")
        start=time.perf_counter()
        file.set_input_files(data)
        pdf=p.locator('[data-guide="pdf"]')
        pdf.wait_for()
        p.evaluate("()=>document.body.offsetHeight")
        print(tag,"ready ms",round(1000*(time.perf_counter()-start)),"rows",rows(),"nodes",p.locator("*").count(),flush=True)
        if not baseline:
            assert rows()<=65
            search=p.get_by_label("搜索制作清单卡牌")
            search.fill("岛屿订单 2000")
            expect(p.locator("main button.row").filter(has_text="岛屿订单 2000")).to_have_count(1)
            expect(p.get_by_role("button",name="仅补打 4028 张",exact=True)).to_be_visible()
            search.fill("")
            hit("末页")
            expect(p.locator("main button.row").filter(has_text="岛屿订单 2000")).to_have_count(1)
        go("规则书")
        rules=p.get_by_label("规则正文",exact=True)
        if not baseline:
            p.get_by_label("搜索规则引用").fill("岛屿订单 2000")
            expect(p.get_by_label("插入数量").locator("option")).to_have_count(2)
            p.get_by_label("插入数量").select_option(index=1)
            expect(rules).to_have_value(d["rules"]+"[[数量:"+d["items"][-1]["id"]+"]]")
            p.get_by_label("搜索规则引用").fill("")
        text=rules.input_value()
        elapsed=[]
        for i in range(iterations):
            start=time.perf_counter()
            rules.fill(text+"\n轮次 "+str(i))
            p.keyboard.press("Control+s")
            expect(p.locator("header .status")).to_contain_text("已自动保存")
            elapsed.append(round(1000*(time.perf_counter()-start)))
        print(tag,"edit and ctrl+s ms",len(elapsed),statistics.median(elapsed),"max",max(elapsed),flush=True)
        if not baseline:
            hit("撤销")
            expect(rules).to_have_value(text+"\n轮次 "+str(iterations-2))
            hit("重做")
            expect(rules).to_have_value(text+"\n轮次 "+str(iterations-1))
        for i in range(3 if baseline else 12):
            go("制作清单")
            pdf.wait_for()
            go("规则书")
            expect(rules).to_have_value(text+"\n轮次 "+str(iterations-1))
        p.wait_for_timeout(700)
        print(tag,"switches ok",p.locator("*").count(),flush=True)
        assert not errors,errors
    except Exception:
        print(p.locator("body").inner_text()[:350],errors,flush=True)
        p.screenshot(path=out/(tag+"-error.png"))
        raise

if __name__=="__main__":
    html=Path(sys.argv[1]) if len(sys.argv)>1 else root/"portable/index.html"
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel="msedge",headless=True)
        p=b.new_page(offline=True,viewport=dict(width=1280,height=820))
        p.goto(html.resolve().as_uri())
        check(p,"html","--baseline" in sys.argv,300 if "--long" in sys.argv else 24)
        b.close()
