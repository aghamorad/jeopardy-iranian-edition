/* Offline interaction test of the actual bundled game, in a fresh headless Chromium profile.
 * Run: node Tools/test_modal_navigation.mjs [path/to/Web/index.html]
 * CHROME_BIN may name a locally installed Chromium. No packages, live services or accounts. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
const source=process.argv[2]||fileURLToPath(new URL('../Web/index.html',import.meta.url));
const file=pathToFileURL(path.resolve(source)).href;
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'genius-ui-test-'));
const chrome=process.env.CHROME_BIN||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser=spawn(chrome,['--headless=new','--remote-debugging-pipe','--no-first-run','--disable-sync','--disable-extensions','--disable-component-update','--disable-background-networking','--disable-background-timer-throttling','--disable-renderer-backgrounding','--metrics-recording-only','--disable-default-apps','--mute-audio','--proxy-server=127.0.0.1:9','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe']});
let seq=0, buf=Buffer.alloc(0);const pending=new Map();let failures=0, passes=0;
browser.stdio[4].on('data',data=>{buf=Buffer.concat([buf,data]);let i;while((i=buf.indexOf(0))>=0){const msg=JSON.parse(buf.subarray(0,i));buf=buf.subarray(i+1);let f=pending.get(msg.id);if(f){pending.delete(msg.id);if(msg.error)f[1](Error(msg.error.message));else f[0](msg.result);}}});
const cdp=(method,params={},sessionId)=>new Promise((resolve,reject)=>{let id=++seq;const t=setTimeout(()=>{pending.delete(id);reject(Error('Timed out: '+method));},40000);pending.set(id,[v=>{clearTimeout(t);resolve(v)},e=>{clearTimeout(t);reject(e)}]);browser.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function check(label,pass,details=''){console.log((pass?'PASS ':'FAIL ')+label+(details?' '+JSON.stringify(details):''));if(pass)passes++;else failures++;}
async function test(lang,w,h,ss=''){
 const {targetId}=await cdp('Target.createTarget',{url:'about:blank'});const {sessionId}=await cdp('Target.attachToTarget',{targetId,flatten:true});
 const call=(op,p)=>cdp(op,p,sessionId);
 const js=async exp=>{let r=await call('Runtime.evaluate',{expression:exp,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 const click=async selector=>js(`(()=>{let e=document.querySelector(${JSON.stringify(selector)});if(!e)throw new Error('Missing '+${JSON.stringify(selector)});e.focus();e.click()})()`);
 const tap=async selector=>{
   const point=await js(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,hits:e.contains(document.elementFromPoint(x,y)),h:r.height}})()`);
   if(point.hits){await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:point.x,y:point.y}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await delay(60);}
   return point;
 };
 const key=async (key,modifiers=0)=>{const v={Escape:27,Tab:9,Enter:13,ArrowDown:40,ArrowRight:39}[key];for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key,code:key,text:type==='keyDown'&&key==='Enter'?'\r':undefined,windowsVirtualKeyCode:v,nativeVirtualKeyCode:v,modifiers});};
 const vis=()=>js("[...document.querySelectorAll('.overlay:not([hidden])')].map(e=>e.id).join(',')");
 const focus=()=>js("document.activeElement?.id || document.activeElement?.closest('.overlay')?.id || document.activeElement.tagName");
 const prefix=lang+' '+w+'×'+h+' ';
 await call('Network.enable');await call('Network.setBlockedURLs',{urls:['https://*','http://*','wss://*','ws://*']});await call('Page.enable');await call('Page.bringToFront');
 await call('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:"window.__mediaAttempts=0; HTMLMediaElement.prototype.play=function(){window.__mediaAttempts++;return Promise.reject(new Error('Silent test'));};for(const k of ['Audio','AudioContext','webkitAudioContext']){try{window[k]=class{constructor(){window.__mediaAttempts++;throw Error('No audio');}};}catch(e){}}"});
 await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
 await call('Page.navigate',{url:file});
 let loaded=false;for(let i=0;i<100;i++){if(await js("document.querySelector('#screen-front')?.classList.contains('is-active')")){loaded=true;break;}await delay(100);}
 if(!loaded)throw Error('Game did not boot');
 await click('#lang-'+lang);await click('#foot-main button');await click('#splash-enter');await delay(150);
 check(prefix+'entered actual lobby',await js("document.querySelector('#screen-lobby').classList.contains('is-active')"));
 await click('#open-settings');await delay(50);
 check(prefix+'named modal',await js("(()=>{const e=document.querySelector('#settings-panel');return e.getAttribute('role')==='dialog' && e.getAttribute('aria-modal')==='true' && Boolean(document.getElementById(e.getAttribute('aria-labelledby'))?.textContent.trim())})()"));
 check(prefix+'focus enters settings',await js("document.querySelector('#settings-panel').contains(document.activeElement)"),await focus());
 check(prefix+'background inactive',await js("document.querySelector('#screen-lobby').inert"));
 const stats=await js("(()=>{let c=document.querySelector('#settings-panel .overlay-card'),r=document.querySelector('#settings-panel .overlay-row');return {width:c.clientWidth,scrollWidth:c.scrollWidth,dir:getComputedStyle(r).flexDirection}})()");
 check(prefix+'settings fit width in reading order',stats.width+1>=stats.scrollWidth&&stats.dir==='column',stats);
 if(ss){fs.writeFileSync(ss,Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));}
 await js("document.querySelector('[data-close=\"settings-panel\"]').focus()");await key('Tab');
 check(prefix+'Tab stays in panel',await js("document.querySelector('#settings-panel').contains(document.activeElement)"),await focus());
 await js("document.querySelector('#settings-sprites button').focus()");await key('Tab',8);
 check(prefix+'Shift-Tab stays in panel',await js("document.querySelector('#settings-panel').contains(document.activeElement)"),await focus());
 const hit=await tap('#settings-update');
 check(prefix+'Version row accepts real touch in its visible bounds',hit.hits&&hit.h>=44&&(await vis()).includes('update-panel'),hit);
 if(!(await vis()).includes('update-panel'))await click('#settings-update');
 await delay(50);
 check(prefix+'only Updates is open',await vis()==='update-panel',await vis());
 await key('Escape');await delay(30);
 check(prefix+'Escape restores Settings, not background or Updates',await vis()==='settings-panel',await vis());
 check(prefix+'restores exact Version row',await focus()==='settings-update',await focus());
 // Recover baseline independently for next case; closing all panels is not a pass.
 for(let i=0;i<3 && await vis();i++)await key('Escape');await delay(30);
 check(prefix+'last close restores launcher',await focus()==='open-settings',await focus());
 for(const [opener,id] of [['open-howto','howto-panel'],['open-editions','editions-panel'],['open-reading','reading-panel']]){
   await click('#'+opener);await delay(16);
   check(prefix+id+' focus enters and dialog is named',await js(`(()=>{const e=document.getElementById('${id}');return e.contains(document.activeElement)&&Boolean(document.getElementById(e.getAttribute('aria-labelledby'))?.textContent.trim())})()`));
   await key('Escape');await delay(16);
   check(prefix+id+' close returns to launcher',await focus()===opener,await focus());
 }
 await click('#go-setup');await click('#opponents [data-opponents="human"]');await click('#start-game');
 for(let i=0;i<60 && !(await js("!document.querySelector('#board-clock').hidden && document.querySelector('#round-card').hidden"));i++)await delay(100);
 check(prefix+'real board opened',await js("document.querySelector('#screen-board').classList.contains('is-active')"));
 await js("document.querySelector('#board-menu').focus()");await key('Enter');await delay(40);
 check(prefix+'Enter on Menu opens menu, not a clue',await vis()==='match-menu',await vis());
 if(await vis()!=='match-menu'){
   // Red builds opened a clue instead. Resume from a fresh board for independent cases.
   await js("window.JeopardyBack()");await click('[data-menu="restart"]');
   for(let i=0;i<80 && !await js("!document.querySelector('#board-clock').hidden && document.querySelector('#round-card').hidden");i++)await delay(100);
   await js("document.querySelector('#board-menu').click()");
 }
 await key('Tab');await key('Tab');await key('Enter');await delay(20);
 check(prefix+'Tab → Settings activates the focused choice',await vis()==='settings-panel',await vis());
 if(await vis()!=='settings-panel'){
   if(!await vis())await js("document.querySelector('#board-menu').click()");
   await click('#match-menu [data-menu="settings"]');
 }
 await click('#settings-update');
 const back=await js("window.JeopardyBack()");check(prefix+'Android Back restores settings',back&&await vis()==='settings-panel',await vis());
 await js("window.JeopardyBack()");
 check(prefix+'returns to Match menu with Settings focused',await vis()==='match-menu' && await js("document.activeElement.dataset.menu === 'settings'"),await vis());
 for(let i=0;i<4 && await vis();i++)await js("window.JeopardyBack()");
 await js("document.querySelector('#board .tile[data-col=\"2\"][data-row=\"1\"]').focus()");
 check(prefix+'tile identifies category and value for speech',await js("(()=>{let e=document.activeElement;let c=document.querySelectorAll('#board .cat-head')[+e.dataset.col];let label=e.getAttribute('aria-label')||'';return label.includes(c.textContent)&&label.includes(e.textContent)})()"));
 const boardWas=await js("(()=>{window.__qaTile=document.querySelector('#board .tile');return document.querySelector('#board-clock .clock-num').textContent})()");
 await delay(1150);
 const beforeClock=await js("document.querySelector('#board-clock .clock-num').textContent");
 await key('ArrowDown');await delay(60);
 check(prefix+'arrow preserves the actual board nodes',await js("window.__qaTile.isConnected"));
 const afterClock=await js("document.querySelector('#board-clock .clock-num').textContent");
 const n=x=>Number(x.replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
 check(prefix+'arrow does not reset pick time',n(beforeClock)<n(boardWas)&&n(afterClock)<=n(beforeClock)&&n(afterClock)>0,{start:boardWas,before:beforeClock,after:afterClock});
 check(prefix+'moves from focused tile, preserving column',await js("document.activeElement.dataset.col==='2' && document.activeElement.dataset.row==='2'"));
 await key('ArrowRight');await delay(50);
 check(prefix+'Right moves physically right in this language',await js("(()=>{let f=document.activeElement,b=document.querySelector('#board .tile[data-col=\"2\"][data-row=\"2\"]');return f&&b&&f.getBoundingClientRect().left>b.getBoundingClientRect().left+1})()"));
 await js("document.querySelector('#board .tile[data-col=\"3\"][data-row=\"1\"]').focus()");
 const expected=await js("document.querySelectorAll('#board .cat-head')[3].textContent");await key('Enter');await delay(60);
 check(prefix+'Return opens focused category',await js("(()=>{const id=document.documentElement.dataset.screen;return (id==='clue'||id==='wager')&&document.querySelector('#'+id+'-category').textContent})()")===expected);
 if(w===1280){
   await call('Page.navigate',{url:file}); for(let i=0;i<100 && !await js("!!document.querySelector('#screen-front.is-active')");i++)await delay(100);
   await click('#foot-main button');await click('#splash-enter');
   await js(fs.readFileSync(new URL('./silent_fixture.js',import.meta.url),'utf8')+'; void 0');
   const receipt=await js("window.silentGameFixture()");check(prefix+'scored silent fixture',receipt.startsWith('PASS:'),receipt);
 }
 await cdp('Target.closeTarget',{targetId});
}
try{for(const [lang,w,h] of [['en',1280,800],['fa',375,667],['en',667,375],['fa',320,568]]){
 const out=process.env.GENIUS_UI_SCREENSHOTS;await test(lang,w,h,out?path.join(out,lang+'-'+w+'x'+h+'.png'):'');
}console.log(passes+' passed; '+failures+' failed.');if(failures)process.exitCode=1;}
catch(e){console.error(e);process.exitCode=2;}
finally{const exited=new Promise(r=>browser.once('exit',r));await cdp('Browser.close').catch(()=>{});await Promise.race([exited,delay(2500)]);if(browser.exitCode===null && browser.signalCode===null)browser.kill('SIGTERM');try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:3})}catch{}}
