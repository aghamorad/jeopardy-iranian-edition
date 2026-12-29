// Offline DOM regression, not a full-game or asset benchmark. Requires local Playwright + Chromium.
// node Tools/test_ui_menu_budget.mjs ; UI_BASE_REV=<sha> measures old code without the new budget.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const req=createRequire(import.meta.url), {chromium}=req(process.env.PLAYWRIGHT_PATH || 'playwright');
const root=fileURLToPath(new URL('../',import.meta.url)), rev=process.env.UI_BASE_REV;
function read(name) {
  if(!rev && fs.existsSync(root+name)) return fs.readFileSync(root+name,'utf8');
  return execFileSync('git',['show',(rev || 'HEAD')+':'+name],{cwd:root,encoding:'utf8',maxBuffer:8000000});
}
// Only these UI functions reach the browser. No game questions, reading, network or audio modules.
function fn(source, name, indent='') {
  const start=source.indexOf('\n'+indent+'function '+name+'('); assert.ok(start>=0,name);
  const a=source.slice(start+1).split('\n'); if(a[0].endsWith('}')) return a[0];
  const end=a.indexOf(indent+'}');assert.ok(end>0,name); return a.slice(0,end+1).join('\n');
}
const app=read('Web/app.js'), index=read('Web/index.html');
const ui='el make fmt presentPanel dismissPanel firstLive renderBoard tile initBoardChrome openSettings openMenu closeMenu menuButtons paintMenu paintStage markBoardCursor moveCursor focusables walkFocus initKeyboard'.split(' ').map(n=>fn(app,n)).join('\n');
const padModule=app.slice(app.indexOf('var Pads = (function'));
const padFns='now down direction openOverlay nodes paint shift step'.split(' ').map(n=>fn(padModule,n,'  ')).join('\n');
const panels=index.slice(index.indexOf('<div id="match-menu"'),index.indexOf('<div id="update-panel"'));
const html='<!doctype html><meta charset=utf-8><title>Offline UI test</title><div id="app"><section id="screen-board" class="screen is-active"><button data-open-menu>Menu</button><div class="board-wrap"><div id="board"></div></div></section><aside hidden id="fixture"></aside>'+panels+'</div>';
const code=ui+'\n'+fn(read('Web/i18n.js'),'apply','  ')+'\n'+`
var Sound={sfx(){}}, panelStack=[], panelBackground=[], S={cursor:{col:0,row:0},board:[],phase:'idle',screen:'board',voice:false,sprites:true,answerMode:'choice'};
var metrics={scans:0, stageWrites:0,paintCalls:0},bank=Array.from({length:12000},(_,i)=>({en:'Sample '+i,fa:'نمونه '+i})), calls=[];
var T=k=>k.startsWith('settings.keyboardBody') ? '<kbd>'+document.documentElement.lang+' '+k+'</kbd>' : k, num=String;
var applyI18n=apply, pickingHere=()=>true, onlineSync=()=>{}, renderPodiums=()=>{}, startBoardClock=()=>{}, armBotPick=()=>{}, openClue=(c,r)=>calls.push([c,r]);
var orig=Document.prototype.querySelectorAll;
Document.prototype.querySelectorAll=function(s){if(/^\\[data-(i18n|num)/.test(s)) metrics.scans++;return orig.call(this,s);};
var set=Element.prototype.setAttribute;
Element.prototype.setAttribute=function(k,v){if(k==='aria-checked' && this.parentElement && /^settings-(sprites|voice)$/.test(this.parentElement.id))metrics.stageWrites++;return set.call(this,k,v);};
var origPaint=paintMenu;paintMenu=function(){metrics.paintCalls++;origPaint();};
function bootUI(lang){
 document.documentElement.lang=lang;document.documentElement.dir=lang==='fa'?'rtl':'ltr';
 // Fixed-size translation surface akin to the shipped chrome; large bank is synthetic JS only.
 fixture.innerHTML=Array.from({length:110},(_,i)=>'<span data-i18n="fixture.'+i+'"></span>').join('')+'<i data-num>1</i>';
 S.board=Array.from({length:6},(_,c)=>({category:bank[c][lang],cells:Array.from({length:5},(_,r)=>({value:(r+1)*100,solved:c===1&&r===0}))}));
 apply(document);paintStage();renderBoard();initBoardChrome();initKeyboard();
 document.querySelector('[data-close="settings-panel"]').addEventListener('click',()=>dismissPanel(el('settings-panel')));
}
function check(v,m){if(!v)throw Error(m);}
function exercise(count){
 var key=k=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));
 var menu=el('match-menu'),settings=el('settings-panel'),opener=document.querySelector('[data-open-menu]'), buttons=[...menuButtons()];
 var board=el('board'), tile0=board.querySelector('.tile'), start=performance.now(), score=S.board[0].cells[0].value;
 check(board.querySelectorAll('.tile').length===30 && buttons.length===4,'choices');
 metrics={scans:0,stageWrites:0,paintCalls:0};
 for(var i=0;i<count;i++){
   S.answerMode=i%2?'write':'choice'; opener.click();
   check(document.activeElement===buttons[0]&&panelStack.length===1&&el('screen-board').inert,'open');
   key('ArrowDown');check(document.activeElement===buttons[1] && buttons[1].classList.contains('is-on'),'restart focus');
   key('ArrowDown');check(document.activeElement===buttons[2] && buttons[2].classList.contains('is-on'),'settings focus');
   key('Enter');check(menu.hidden && !settings.hidden && panelStack.length===2,'nested settings');
   var hint=settings.querySelector('[data-i18n-html^="settings.keyboardBody"]');
   var k=i%2?'settings.keyboardBodyWrite':'settings.keyboardBody';check(hint.innerHTML===T(k),'localized '+k);
   key('Escape');check(document.activeElement===buttons[2]&&!menu.hidden,'restore settings opener');
   key('ArrowDown');check(document.activeElement===buttons[3] && buttons[3].classList.contains('is-on'),'all choices');
   key('ArrowDown');check(document.activeElement===buttons[0],'wrap');
   key('Enter');check(document.activeElement===opener && !panelStack.length && !el('screen-board').inert,'restore board');
   tile0.focus();key(document.dir==='rtl'?'ArrowLeft':'ArrowRight');check(S.cursor.col===2 && document.activeElement.dataset.col==='2','skip solved and focus');
   document.activeElement.click();check(calls.at(-1)[0]===2,'tile click');
 }
 check(board.firstElementChild && tile0.isConnected && S.board[0].cells[0].value===score,'stable board');
 return {...metrics,ms:performance.now()-start,choices:buttons.map(b=>b.dataset.menu),bank:bank.length,tiles:board.querySelectorAll('.tile').length};
}
`;
// Production controller step with an invented neutral pad. The freshly queried button
// ring must reflect control visibility/disabled state even between adjacent presses.
const padTest=`(() => {
 var A=0,B=1,X=2,START=9,DUP=12,DDOWN=13,DLEFT=14,DRIGHT=15,DEAD=.55,FIRST_REPEAT=380,REPEAT_RATE=130;
 var OVERLAYS=['match-menu','settings-panel'], held={}, repeat={}, focus={};
 ${padFns}
 var origNodes=nodes,counts={frames:0,walks:0,rects:0},pad={buttons:Array(16).fill(0),axes:[0,0,0,0]};
 nodes=function(s,r){counts.walks++;return origNodes(s,r);};
 var native=Element.prototype.getClientRects;
 Element.prototype.getClientRects=function(){if(this.closest('#match-menu'))counts.rects++; return native.call(this);};
 window.padIdle=ms=>new Promise((resolve,reject)=>{var t=performance.now();
  var timeout=setTimeout(()=>reject(Error('controller frame sampling timed out')),ms+4000);function frame(){
    try{counts.frames++;step(0,pad);if(performance.now()-t<ms)requestAnimationFrame(frame);else {clearTimeout(timeout);resolve({...counts});}}
    catch(e){clearTimeout(timeout);reject(e);}
  }requestAnimationFrame(frame);});
 window.checkPadActions=()=>{
  var menu=el('match-menu'), btns=[...menuButtons()], selected=[];
  function selectedClick(e){var b=e.target.closest('button');if(b){selected.push(b.dataset.menu);e.preventDefault();e.stopImmediatePropagation();}}
  menu.addEventListener('click',selectedClick,true);
  function press(...indices){for(var i of indices)pad.buttons[i]=1;step(0,pad);pad.buttons.fill(0);step(0,pad);}
  press(A); press(DDOWN,A); press(DDOWN,A); press(DDOWN,A);
  check(selected.join(',')==='resume,restart,settings,lobby','all controller choices, direction + A');
  btns[1].disabled=true;btns[2].hidden=true;press(DDOWN,A);
  check(selected.at(-1)==='resume','freshly filtered ring');
  btns[1].disabled=false;btns[2].hidden=false;press(DDOWN,A);check(selected.at(-1)==='restart','restored choice');
  // A held direction repeats after its configured delay, and not before it.
  var was=focus[menu.id];pad.buttons[DDOWN]=1;step(0,pad);var once=focus[menu.id];step(0,pad);
  check(once!==was && focus[menu.id]===once,'no immediate double move');
  repeat[0].at=now()-1;step(0,pad);check(focus[menu.id]!==once,'held repeat');
  pad.buttons.fill(0);step(0,pad);
  menu.removeEventListener('click',selectedClick,true);
  return selected;
 };
})()`;
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--disable-background-networking','--disable-sync','--mute-audio','--disable-extensions','--host-resolver-rules=MAP * ~NOTFOUND','--proxy-server=127.0.0.1:9']});
const bcdp=await browser.newBrowserCDPSession(); const processInfo=async()=>(await bcdp.send('SystemInfo.getProcessInfo')).processInfo.filter(p=>p.type.toLowerCase()==='renderer');
function mem(pid){
 const rss=+execFileSync('ps',['-o','rss=','-p',String(pid)],{encoding:'utf8'}).trim()*1024;
 if(process.platform!=='darwin')return {rss};
 const f=execFileSync('footprint',['--noCategories','-f','bytes','-p',String(pid)],{encoding:'utf8'});
 return {rss,footprint:+f.match(/phys_footprint:\s*(\d+) B/)[1]};
}
try {
 const ctx=await browser.newContext({serviceWorkers:'block'});let blocked=0;
 await ctx.route('**/*',r=>{if(r.request().url()==='http://ui-test.invalid/') return r.fulfill({contentType:'text/html; charset=utf-8',body:html});blocked++;return r.abort();});
 const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 const samples=[];
 for(const lang of ['en','fa','en','fa']){
   await page.goto('http://ui-test.invalid/');await page.addScriptTag({content:code});
   await page.evaluate(lang=>bootUI(lang),lang);
   samples.push({lang,...await page.evaluate(()=>exercise(30))});
 }
 const beforePid=await processInfo();await page.evaluate(()=>{let end=performance.now()+120;while(performance.now()<end){}});
 const afterPid=await processInfo();const pid=afterPid.map(p=>({id:p.id,delta:p.cpuTime-(beforePid.find(q=>q.id===p.id)?.cpuTime||0)})).sort((a,b)=>b.delta-a.delta)[0];assert.ok(pid.delta>0.04,'target renderer identification');
 const session=await ctx.newCDPSession(page);await session.send('Performance.enable');
 async function stats(){const m=(await session.send('Performance.getMetrics')).metrics;return {heap:m.find(x=>x.name==='JSHeapUsedSize').value, ...mem(pid.id)};}
 const afterCycles=await stats();const a=await processInfo(), ti=performance.now();await new Promise(r=>setTimeout(r,5100));const b=await processInfo(), end=performance.now();
 const idleCpu=(b.find(q=>q.id===pid.id).cpuTime-a.find(q=>q.id===pid.id).cpuTime);
 const afterIdle=await stats();
 // Trusted keyboard events exercise browser focus/default activation, not only DOM dispatch.
 await page.keyboard.press('Escape');await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');
 await page.keyboard.press('Enter');assert.equal(await page.locator('#settings-panel').isVisible(),true);
 await page.keyboard.press('Escape');assert.equal(await page.locator('[data-menu="settings"]').evaluate(n=>n===document.activeElement),true);
 await page.keyboard.press('Escape');await page.locator('[data-open-menu]').click();
 await page.addScriptTag({content:padTest});
 const pa=await processInfo(),padStart=performance.now();
 const controllerIdle=await page.evaluate(()=>padIdle(5100));
 const pb=await processInfo();controllerIdle.seconds=(performance.now()-padStart)/1000;
 controllerIdle.cpuSeconds=pb.find(q=>q.id===pid.id).cpuTime-pa.find(q=>q.id===pid.id).cpuTime;
 controllerIdle.after=await stats();controllerIdle.choices=await page.evaluate(()=>checkPadActions());
 await page.close();await ctx.close();await new Promise(r=>setTimeout(r,750));const closedGone=!(await processInfo()).some(q=>q.id===pid.id);
 console.log(JSON.stringify({version:rev||'candidate',samples,afterCycles,afterIdle,controllerIdle,idleSeconds:(end-ti)/1000,idleCpuSeconds:idleCpu,closedGone,blocked,errors},null,2));
 assert.deepEqual(errors,[]);assert.ok(closedGone,'renderer released on context close');assert.ok(!blocked,'no requests outside fixture');
 assert.ok(controllerIdle.frames>10,'animation frames sampled');if(!rev){assert.equal(controllerIdle.walks,0);assert.equal(controllerIdle.rects,0);}
 if(!rev)for(const s of samples){assert.equal(s.scans,0);assert.equal(s.stageWrites,0);assert.equal(s.paintCalls,150);}
} finally {await browser.close();}
