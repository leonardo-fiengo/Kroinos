"""Synthetic local-only rich-editor test. No production service or data."""
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import tempfile
import time
import urllib.request
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        return sock.getsockname()[1]

def select_text(locator, value):
    locator.evaluate("""(node, value) => {
        let w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), n;
        while (n=w.nextNode()) {
            const start=n.textContent.indexOf(value);
            if(start<0)continue;
            const r=document.createRange(); r.setStart(n,start);r.setEnd(n,start+value.length);
            node.focus();const sel=getSelection();sel.removeAllRanges();sel.addRange(r);return;
        }
        throw new Error('Text not found '+value+' in '+node.innerHTML);
    }""",value)

def saved_runs(page,index=1):
    page.get_by_role("button",name="Salva bozza",exact=True).click()
    page.wait_for_timeout(200)
    draft=page.evaluate("JSON.parse(localStorage.getItem('kroinos-article-draft-new'))")
    return draft["blocks"][index]["runs"]

def main():
    port=free_port();base=f"http://127.0.0.1:{port}"; secret=secrets.token_hex(32)
    env={k:v for k,v in os.environ.items() if not k.startswith(("KROINOS_","UPSTASH_","BREVO_","VERCEL","RENDER","ADMIN_"))}
    env.update(NODE_ENV="development",NEXT_TELEMETRY_DISABLED="1",NEXT_PUBLIC_SITE_URL=base,ADMIN_ACCESS_KEY=secrets.token_hex(24),ADMIN_SESSION_SECRET=secret)
    with tempfile.TemporaryDirectory() as tmp:
        log=Path(tmp)/"next.log"
        with log.open("w") as stream:
            server=subprocess.Popen(["node","node_modules/next/dist/bin/next","dev","--webpack","--hostname","127.0.0.1","--port",str(port)],cwd=ROOT,env=env,stdout=stream,stderr=subprocess.STDOUT)
        original=(ROOT/"content/articles.json").read_bytes()
        try:
            for i in range(150):
                if server.poll() is not None: raise RuntimeError(log.read_text())
                try:
                    urllib.request.urlopen(base+"/article",timeout=2).close();break
                except Exception:time.sleep(.4)
            else:raise RuntimeError("Next server did not start: "+log.read_text())
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=os.environ.get("KROINOS_SMOKE_BROWSER","/tmp/chromium"),headless=True,args=["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"])
                ctx=browser.new_context(viewport={"width":1440,"height":1000},device_scale_factor=1)
                payload=str(int(time.time())+3600)+"."+secrets.token_hex(16)
                sig=hmac.new(secret.encode(),("kroinos-admin-session-v2."+payload).encode(),hashlib.sha256).hexdigest()
                ctx.add_cookies([{"name":"kroinos_admin_session","value":payload+"."+sig,"url":base}])
                page=ctx.new_page()
                page.goto(base+"/article",wait_until="networkidle")
                page.get_by_role("button",name="Nuovo articolo",exact=True).click()
                page.get_by_role("textbox",name="Titolo dell’articolo").fill("Appunti di degustazione")
                page.get_by_role("textbox",name="Introduzione dell’articolo").fill("Una prova locale del nuovo manoscritto.")
                paragraph=page.get_by_role("textbox",name="Testo del paragrafo")
                paragraph.fill("Prima alpha dopo")
                select_text(paragraph,"alpha")
                page.get_by_role("button",name="Grassetto",exact=True).click()
                print("BOLD DOM",paragraph.inner_html())
                runs=saved_runs(page)
                assert runs==[{"text":"Prima "},{"text":"alpha","bold":True},{"text":" dopo"}],runs
                select_text(paragraph,"alpha")
                page.get_by_role("combobox",name="Carattere",exact=True).select_option("arial")
                select_text(paragraph,"alpha")
                page.get_by_role("combobox",name="Dimensione carattere").select_option("24")
                print("FONT DOM",paragraph.inner_html())
                runs=saved_runs(page)
                assert runs==[{"text":"Prima "},{"text":"alpha","bold":True,"font":"arial","size":24},{"text":" dopo"}],runs
                select_text(paragraph,"alpha")
                paragraph.press("Control+i")
                runs=saved_runs(page)
                assert runs[1]["italic"] and runs[1]["bold"] and runs[1]["font"]=="arial",runs
                # Undo and redo must change only the latest formatting operation.
                paragraph.press("Control+z")
                undone=saved_runs(page)
                assert undone[1]["bold"] and undone[1]["size"]==24 and not undone[1].get("italic"),undone
                paragraph.press("Control+Shift+z")
                restored=saved_runs(page)
                assert restored==runs,restored
                select_text(paragraph,"alpha")
                paragraph.evaluate("(node)=>node.scrollIntoView({block:'center'})")
                page.wait_for_timeout(150)
                page.screenshot(path=os.environ.get("KROINOS_EDITOR_SCREENSHOT",str(ROOT/"rich-editor-preview.png")))
                # On a narrow viewport controls wrap, remain visible, and work.
                page.set_viewport_size({"width":390,"height":844})
                paragraph.evaluate("(node)=>node.scrollIntoView({block:'center'})")
                toolbar=page.get_by_role("toolbar",name="Formattazione del testo")
                assert toolbar.evaluate("e=>e.getBoundingClientRect().right<=window.innerWidth"),toolbar.bounding_box()
                select_text(paragraph,"alpha")
                page.screenshot(path=str(ROOT/"rich-editor-mobile-preview.png"))
                page.set_viewport_size({"width":1440,"height":1000})
                page.get_by_role("button",name="Anteprima",exact=True).click()
                preview=page.locator(".studio-public-preview")
                assert preview.locator("span").filter(has_text="alpha").last.evaluate("e=>e.style.fontSize")=="24px"
                page.get_by_role("button",name="Torna all’editor").click()
                paragraph=page.get_by_role("textbox",name="Testo del paragrafo")
                assert "alpha" in paragraph.inner_text()
                page.reload(wait_until="networkidle")
                page.get_by_role("button",name="Riprendi bozza",exact=True).first.click()
                paragraph=page.get_by_role("textbox",name="Testo del paragrafo")
                assert paragraph.locator("span").filter(has_text="alpha").evaluate("e=>e.style.fontSize")=="24px"
                # Test heading styles and local draft reload.
                paragraph.click()
                page.get_by_role("combobox",name="Stile paragrafo").select_option("h1")
                page.get_by_role("textbox",name="Testo del titolo").last.wait_for()
                heading=page.get_by_role("textbox",name="Testo del titolo").last
                assert "alpha" in heading.inner_text()
                heading.click();page.get_by_role("combobox",name="Stile paragrafo").select_option("paragraph")
                paragraph=page.get_by_role("textbox",name="Testo del paragrafo")
                paragraph.fill("Linea 1")
                paragraph.press("End");paragraph.press("Enter");paragraph.press("Enter");paragraph.press_sequentially("Linea 3")
                lines=saved_runs(page)
                assert "".join(r["text"] for r in lines)=="Linea 1\n\nLinea 3",lines
                # Untrusted pasted markup must enter as plain text and never execute.
                paragraph.press("End")
                paragraph.evaluate("""node=>{
                    const data=new DataTransfer();
                    data.setData("text/html",'<img src=x onerror=alert(1)>');
                    data.setData("text/plain"," SAFE");
                    node.dispatchEvent(new ClipboardEvent("paste",{bubbles:true,cancelable:true,clipboardData:data}));
                }""")
                assert paragraph.locator("img").count()==0
                assert paragraph.inner_text().endswith(" SAFE"),paragraph.inner_html()
                # Local fixture only, exercises validated store and public render; restored below.
                draft=page.evaluate("JSON.parse(localStorage.getItem('kroinos-article-draft-new'))")
                draft.update(slug="rich-editor-synthetic-test",image="/images/grandi-langhe.png",imageAlt="Synthetic fixture")
                draft["blocks"][1].update(text="Prima alpha dopo",runs=runs)
                response=ctx.request.post(base+"/api/admin/articles",data=draft)
                assert response.status==201,response.text()
                result=response.json()
                assert result["storage"]=="local"
                assert result["article"]["blocks"][1]["runs"]==runs
                page.goto(base+"/article/rich-editor-synthetic-test",wait_until="networkidle")
                rendered=page.locator("[data-kroinos-article-body] span").filter(has_text="alpha")
                assert rendered.count()==1
                assert rendered.evaluate("e=>e.style.fontSize")== "24px"
                assert rendered.evaluate("e=>e.style.fontWeight")=="700"
                print("PASS selection formatting, font/size, keyboard, preview, draft reload, heading styles, undo/redo, mobile, newlines, paste sanitation and local store/public rendering")
                browser.close()
        finally:
            server.terminate()
            try:server.wait(timeout=10)
            except subprocess.TimeoutExpired:server.kill()
            (ROOT/"content/articles.json").write_bytes(original)
            if server.returncode not in (0,-15):print(log.read_text()[-3000:])

if __name__=="__main__":main()
