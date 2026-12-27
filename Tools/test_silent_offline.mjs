/* Offline interaction test of the actual bundled game, in a fresh headless Chromium profile.
 * Run: node Tools/test_modal_navigation.mjs [path/to/Web/index.html]
 * CHROME_BIN may name a locally installed Chromium. No packages, live services or accounts. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import http from 'node:http';
const source=process.argv[2]||fileURLToPath(new URL('../Web/index.html',import.meta.url));
const root=path.dirname(path.resolve(source));
const requests=[],bad=[];
const ct={'.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.jpg':'image/jpeg', '.png':'image/png','.svg':'image/svg+xml','.json':'application/json','.txt':'text/plain'};
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1'); const n=decodeURIComponent(u.pathname);const f=path.resolve(root,'.'+(n==='/'?'/index.html':n));
 if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){bad.push(n);res.writeHead(404);res.end();return;}
 requests.push(n);res.writeHead(200,{'Content-Type':ct[path.extname(f)],'Cache-Control':'no-store'});fs.createReadStream(f).pipe(res);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port+'/';

const profile=fs.mkdtempSync(path.join(os.tmpdir(),'genius-ui-test-'));
const chrome=process.env.CHROME_BIN||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser=spawn(chrome,['--headless=new','--remote-debugging-pipe','--no-first-run','--disable-sync','--disable-extensions','--disable-component-update','--disable-background-networking','--disable-background-timer-throttling','--disable-renderer-backgrounding','--metrics-recording-only','--disable-default-apps','--mute-audio','--proxy-server=127.0.0.1:9','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe']});
let seq=0, buf=Buffer.alloc(0);const pending=new Map();let failures=0, passes=0;
browser.stdio[4].on('data',data=>{buf=Buffer.concat([buf,data]);let i;while((i=buf.indexOf(0))>=0){const msg=JSON.parse(buf.subarray(0,i));buf=buf.subarray(i+1);let f=pending.get(msg.id);if(f){pending.delete(msg.id);if(msg.error)f[1](Error(msg.error.message));else f[0](msg.result);}}});
const cdp=(method,params={},sessionId)=>new Promise((resolve,reject)=>{let id=++seq;const t=setTimeout(()=>{pending.delete(id);reject(Error('Timed out: '+method));},40000);pending.set(id,[v=>{clearTimeout(t);resolve(v)},e=>{clearTimeout(t);reject(e)}]);browser.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function check(label,pass,details=''){console.log((pass?'PASS ':'FAIL ')+label+(details?' '+JSON.stringify(details):''));if(pass)passes++;else failures++;}

const wait=async(f,n=200)=>{for(let i=0;i<n;i++){try{if(await f())return;}catch{}await delay(100);}throw Error('assertion timed out')};
try {
 const {targetId}=await cdp('Target.createTarget',{url:'about:blank'});const {sessionId}=await cdp('Target.attachToTarget',{targetId,flatten:true});
 const call=(op,p)=>cdp(op,p,sessionId);const js=async expression=>{let r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||'script failed');return r.result.value;};
 await call('Page.enable');await call('Network.enable');await call('Network.setBlockedURLs',{urls:['https://*','wss://*','ws://*']});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:"window.__mediaAttempts=0; HTMLMediaElement.prototype.play=()=>{window.__mediaAttempts++;return Promise.reject(Error('No playback'));};"});
 await call('Page.navigate',{url:base});
 await wait(()=>js("document.querySelector('#screen-front.is-active') && !!navigator.serviceWorker.controller"));
 check('actual worker claimed loopback page',true);
 check('all core script dependencies returned success',bad.length===0,bad);
 check('no discarded music/font requests',!requests.some(n=>/\.(?:m4a|mp3|wav|ttf)$/i.test(n)));
 const items=await js("(async()=>{let ks=(await caches.keys()).filter(k=>k.startsWith('genius-silent-preview:'));if(ks.length!==1)throw Error('wrong cache namespace');return (await(await caches.open(ks[0])).keys()).map(q=>new URL(q.url).pathname);})()");
 check('offline worker cached index, runtime and all 6 course locale banks',items.includes('/index.html')&&items.includes('/app.js')&&items.filter(n=>/courses\/[^/]+\/data\/bank-(?:en|fa)\.js$/.test(n)).length===6);
 await js("caches.open('genius-offline:legacy-test-marker').then(c=>c.put('untouched',new Response('old'))).then(()=>true)");
 // Take down the loopback server, not just the page's network channel: the worker cannot possibly fetch an origin response.
 await new Promise(r=>{server.close(r);server.closeAllConnections();}); await call('Page.navigate',{url:base+'?ed=qajars'});
 await wait(()=>js("document.querySelector('#screen-splash.is-active') && getEdition()==='qajars'"));
 const res=await js("document.querySelector('#splash-enter').click();document.querySelector('#go-setup').click();document.querySelector('#start-game').click();Boolean(document.querySelector('#screen-board.is-active')&&document.querySelectorAll('#board .tile').length===30)");
 check('a cold course navigation and full 30-tile board work after server shutdown',res);
 check('old preference/cache namespace remains intact',await js("caches.open('genius-offline:legacy-test-marker').then(c=>c.match('untouched')).then(r=>r.text()).then(s=>s==='old')"));
 check('zero playback attempts',await js("window.__mediaAttempts===0"));
 console.log(passes+' passed; '+failures+' failed.');if(failures)process.exitCode=1;
}catch(e){console.error(e);process.exitCode=1;}
finally{
 server.closeAllConnections();server.close();
 const exited=new Promise(r=>browser.once('exit',r));
 await cdp('Browser.close').catch(()=>{});await Promise.race([exited,delay(2500)]);
 if(browser.exitCode===null&&browser.signalCode===null)browser.kill('SIGTERM');
 if(browser.exitCode!==null||browser.signalCode!==null)try{fs.rmSync(profile,{recursive:true,force:true});}catch{}
}
