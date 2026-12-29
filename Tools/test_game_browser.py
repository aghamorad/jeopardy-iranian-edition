#!/usr/bin/env python3
"""Real browser DOM checks of synthetic round transitions; no network, accounts, bank or media."""
import html, json, os, re, shutil, subprocess, tempfile
from pathlib import Path
web = Path(os.environ.get("GENIUS_TEST_WEB", Path(__file__).resolve().parents[1] / "Web"))
chrome = next((p for p in (os.getenv("CHROME_BIN"), shutil.which("chromium"),shutil.which("google-chrome"),
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome") if p and Path(p).is_file()),None)
if not chrome: raise SystemExit("BLOCKED: set CHROME_BIN to an installed Chromium/Chrome. No browser downloaded.")
# Replace boot only: the exported actions and DOM render functions themselves run unmodified.
app=(web/"app.js").read_text()
boot="if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);\nelse boot();"
if app.count(boot)!=1: raise SystemExit("Unexpected boot boundary; no test ran.")
app=app.replace(boot, """window.g={S,Online,finishFinal,onlineSnapshot,remoteRender};
Sound.sfx=Sound.cut=Sound.hostLine=function(){};""")
clue={"id":"local-dom-document","clue":"Which colour?", "category":"Fixture", "answer":"Indigo",
      "options":["Ochre","Indigo","Teal","Umber"],"correct":1, "round":"final","value":10,"book":"Synthetic book"}
scripts=[f"window.CLUES=window.CLUES_FA=[{json.dumps(clue)}];"]+[(web/f).read_text() for f in ("i18n.js","editions.js","answers.js")]+[app]
scripts.append("""
const checks={};
try {
 const {S,Online,finishFinal,onlineSnapshot,remoteRender}=g;
 Object.assign(S,{screen:'clue',phase:'answering',mode:'final',players:[{name:'One',color:'red',score:40},{name:'Two',color:'blue',score:-10}],
  finalQueue:[1],holder:0,buzzed:0,clue:{...CLUES[0]},finalAnswers:[{player:0,wager:10},{player:1,wager:20}]});
 finishFinal({correct:true,mark:1,said:'typed secret'});
 const verdict=document.querySelector('#clue-verdict'), early=onlineSnapshot();
 checks.sealed=!verdict.querySelector('.answer')&&!document.querySelector('.option.is-right')&&!verdict.textContent.includes('typed secret')&&early.correct==null&&S.players[0].score===40;
 Object.assign(S,{phase:'answering',finalQueue:[],holder:1,buzzed:1});S.clue.value=20;
 finishFinal({correct:false,timedOut:true,mark:-1});
 checks.reveal=verdict.querySelector('.answer')?.textContent.includes('Indigo')&&S.players[0].score===50&&S.players[1].score===-30;
 Object.assign(S,{phase:'answering',screen:'clue',mode:'board',answerMode:'write',buzzed:1,onlineVerdict:null});
 Online.me=1;Online.snap=onlineSnapshot();remoteRender();
 const old=document.querySelector('#remote-write');
 old.value='نمونه';old.dispatchEvent(new Event('input',{bubbles:true}));old.focus();old.setSelectionRange(1,3);
 Online.snap=onlineSnapshot();remoteRender();
 const fresh=document.querySelector('#remote-write');
 checks.caret=(fresh===old&&document.activeElement===old&&fresh.selectionStart===1&&fresh.selectionEnd===3&&fresh.value==='نمونه');
 S.clue={...S.clue,id:'new-clue',clue:'Different question'};Online.snap=onlineSnapshot();remoteRender();
 checks.newTurn=document.querySelector('#remote-write')!==old&&document.querySelector('#remote-write').value==='';
} catch(e) { checks.exception=String(e); }
document.getElementById('proof').textContent=JSON.stringify(checks);
""")
markup='<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'"><body><div id="clue-verdict"></div><div id="clue-actions"><button class="option">Ochre</button><button class="option">Indigo</button><input class="write-input" value="typed secret"></div><div id="remote-body"></div><pre id="proof"></pre>'
markup+=''.join('<script>'+s.replace('</script','<\\/script')+'</script>' for s in scripts)
with tempfile.TemporaryDirectory(prefix="genius-game-dom-") as temp:
    root=Path(temp); fixture=root/'fixture.html';fixture.write_text(markup)
    if os.environ.get("GENIUS_DOM_PLAYWRIGHT") == "1":
        # Same generated fixture and strict receipt checks; test-only alternate
        # transport when Chromium's dump-dom process teardown fails on macOS.
        cp=subprocess.run(["node", str(Path(__file__).resolve().parent/"lean-fixtures"/"synthetic-dom-playwright.cjs"),str(fixture)],
                          capture_output=True,timeout=45,check=True)
    else:
        cp=subprocess.run([chrome,'--headless=new','--disable-gpu','--disable-background-networking','--disable-sync','--no-default-browser-check','--no-first-run',
           '--host-resolver-rules=MAP * ~NOTFOUND','--proxy-server=http://127.0.0.1:9','--user-data-dir='+str(root/'profile'),'--dump-dom',fixture.as_uri()],
           capture_output=True,timeout=45,check=True)
    tag=re.search(r'<pre id="proof">(.*?)</pre>',cp.stdout.decode(),re.S)
    if not tag or not tag.group(1):raise SystemExit("FAIL: no browser receipt")
    out=json.loads(html.unescape(tag.group(1)));print(json.dumps(out,ensure_ascii=False,sort_keys=True))
    raise SystemExit(0 if len(out)==4 and all(v is True for v in out.values()) else 1)
