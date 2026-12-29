const {test}=require('node:test'), a=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs');
const s=f=>fs.readFileSync(__dirname+'/../'+f,'utf8'), repo='https://github.com/aghamorad/jeopardy-iranian-edition/releases/', scope='https://example.test/g/';
const pages=v=>({version:v,tag:'v'+v,releaseUrl:repo+'tag/v'+v});
function updater(feed,api){
 const calls=[], effects=[], timers=new Map();let tid=0, cfg={scope,update:async()=>effects.push('own.update')};
 const w={setTimeout(fn,ms){timers.set(++tid,fn);return tid},clearTimeout(i){timers.delete(i)},AbortController, URL,Promise,console:{warn(){},error(){}}, document:{baseURI:scope+'index.html'},navigator:{serviceWorker:{getRegistration:async()=>cfg,getRegistrations:async()=>[cfg,{scope:scope+'other/',update:async()=>effects.push('other.update')}] }}, location:{href:scope+'index.html',reload(){effects.push('reload')}}, caches:{keys:async()=>['foreign'],delete:async k=>effects.push('delete.'+k)},fetch:async(url,opts)=>{calls.push({url,opts});let d=url.startsWith('https://api.github.com/')?api:feed;if(d===undefined || d instanceof Error)throw d||Error('offline');return {ok:true,json:async()=>d}},open:(url)=>effects.push(url)}; w.window=w; vm.runInNewContext(s('Web/update.js'),w); return {w,calls,effects,timers,setReg(x){cfg=x}};
}
test('exact stable release discovery works and fallback clears old state',async()=>{const r=updater(pages('99.1.1'));a.equal(await r.w.Update.check(),'stale');a.equal(r.w.Update.latest(),'99.1.1');r.w.fetch=async()=>{throw Error('offline')};a.equal(await r.w.Update.check(),'unknown');a.equal(r.w.Update.latest(),null);});
test('do not offer preview, malformed or conflicting release metadata',async()=>{for(const d of [{...pages('99.0.0-beta.1')},{...pages('99.0.0'),tag:'v88.0.0'},{...pages('99.0.0'),releaseUrl:'https://example.test/other'}]) {const r=updater(d,{tag_name:'v99.0.0',prerelease:true,html_url:repo+'tag/v99.0.0'});a.equal(await r.w.Update.check(),'unknown')}});
test('strict stable API primary, bounded requests and no credential/referrer',async()=>{const r=updater(Error('unavailable'),{tag_name:'v99.0.1',html_url:repo+'tag/v99.0.1',prerelease:false,draft:false});a.equal(await r.w.Update.check(),'stale');for(const {opts} of r.calls){a.equal(opts.credentials,'omit');a.equal(opts.referrerPolicy,'no-referrer');a.equal(opts.redirect,'error');a.ok(opts.signal)}});
test('timer also bounds parsing a stalled GitHub API response',async()=>{const r=updater(); await Promise.resolve(); let n=0;r.w.fetch=async()=> (++n===1?{ok:true,json:()=>new Promise(()=>{})}:{ok:true,json:async()=>pages('99.0.0')});const p=r.w.Update.check();await new Promise(setImmediate); [...r.timers.values()].forEach(f=>f()); const result=await Promise.race([p,new Promise(res=>setTimeout(()=>res('hung'),70))]);a.equal(result,'stale')});
test('without an offered release, no native action or browser reload',async()=>{const r=updater();r.w.webkit={messageHandlers:{updater:{postMessage:()=>r.effects.push('install')}}};r.w.Update.install(); await new Promise(setImmediate);a.deepEqual(r.effects,[])});
test('PWA action updates only this registration and never clears unrelated caches',async()=>{const r=updater(pages('99.1.1'));await r.w.Update.check();await r.w.Update.install();await new Promise(setImmediate);a.deepEqual(r.effects,['own.update','reload'])});
test('unsuccessful local worker update keeps existing window and offline copy',async()=>{const r=updater(pages('99.1.1'));r.setReg({scope,update:async()=>{throw Error('offline')}});await r.w.Update.check();await r.w.Update.install();await new Promise(setImmediate);a.deepEqual(r.effects,[]);a.equal(r.w.Update.state(),'stale')});
function worker(){const events={},deletions=[],effects=[], self={location:new URL(scope+'sw.js?v=2.2.0'),registration:{scope},clients:{claim:async()=>{},matchAll:async()=>[{url:scope+'play',navigate:async()=>effects.push('navigate'),postMessage:()=>{}}]},skipWaiting:async()=>effects.push('activate'),addEventListener:(k,fn)=>events[k]=fn};const w={URL,self,fetch:()=>Promise.reject(Error('offline')),caches:{open:async()=>({}),keys:async()=>['foreign-cache','jeopardy-foreign-project'],delete:async n=>deletions.push(n)}};vm.runInNewContext(s('Web/sw.js'),w);return {events,effects,deletions,w}}
test('worker activation never clears sibling caches or navigates a running match',async()=>{const r=worker();let p;r.events.activate({waitUntil:x=>p=x});await p;a.deepEqual(r.deletions,[]);a.deepEqual(r.effects,[])});
test('offline install cannot promote an empty or partial new shell',async()=>{const r=worker();let p;r.events.install({waitUntil:x=>p=x});await a.rejects(p);a.deepEqual(r.effects,[])});
test('worker ignores version feed, sibling app resources and requests outside its scope',()=>{const r=worker();for(const url of [scope+'version.json','https://example.test/other/info','https://other.invalid/img']){let hit=false;r.events.fetch({request:{url,method:'GET'},respondWith(p){hit=true;p.catch(()=>{})}});a.equal(hit,false)}});
test('complete production HTML precaches core scripts and styles before activation',async()=>{
 const r=worker(), saved=new Set();let fail=null;const html=s('Web/index.html');
 r.w.fetch=async x=>({ok:x!==fail,status:x===fail?503:200,type:'basic',text:async()=>x.endsWith('index.html')?html:''});
 r.w.caches.open=async()=>({put:async k=>saved.add(k)});
 let p;r.events.install({waitUntil:x=>p=x});await p;a.ok([...saved].some(x=>x.startsWith(scope+'app.js?')));a.ok([...saved].some(x=>x.startsWith(scope+'styles.css?')));a.deepEqual(r.effects,['activate']);
 fail=[...saved].find(x=>x.startsWith(scope+'app.js?'));r.events.install({waitUntil:x=>p=x});await a.rejects(p);a.deepEqual(r.effects,['activate']);
});
test('native Apple gets only the checked version and Android opens its exact official tag',async()=>{
 const r=updater(pages('99.1.1'));r.w.webkit={messageHandlers:{updater:{postMessage:v=>r.effects.push(v)}}};await r.w.Update.check();await r.w.Update.install();a.deepEqual(r.effects,['99.1.1']);
 const d=updater(pages('99.1.1'));d.w.location.hostname='appassets.androidplatform.net';d.w.location.assign=x=>d.effects.push(x);await d.w.Update.check();await d.w.Update.install();a.deepEqual(d.effects,[repo+'tag/v99.1.1']);
});

test('live stable GitHub release wins over stale valid Pages feed',async()=>{const r=updater(pages('2.1.0'),{tag_name:'v99.2.1',html_url:repo+'tag/v99.2.1',prerelease:false,draft:false});a.equal(await r.w.Update.check(),'stale');a.equal(r.w.Update.latest(),'99.2.1');a.equal(r.calls.length,1);a.match(r.calls[0].url,/api\.github\.com/);});
test('valid Pages is fallback only if API unavailable',async()=>{const r=updater(pages('99.0.3'),Error('offline'));a.equal(await r.w.Update.check(),'stale');a.equal(r.w.Update.latest(),'99.0.3');a.equal(r.calls.length,2);});
test('invalid authoritative API metadata must not offer Pages release',async()=>{const r=updater(pages('99.0.3'),{tag_name:'v99.0.4',html_url:repo+'tag/v99.0.4',prerelease:true,draft:false});a.equal(await r.w.Update.check(),'unknown');a.equal(r.calls.length,1);});
test('release carries approved audio cache but does not migrate old font binaries',()=>{
 const r=worker();
 a.equal(r.w.isReusableMedia(scope+'assets/audio/correct.m4a'),true);
 for(const name of ['IRANSansWeb-Regular.ttf','old.woff2','old.otf','old.eot']){
   a.equal(r.w.isReusableMedia(scope+'assets/fonts/'+name+'?v=old'),false);
 }
 a.equal(r.w.isReusableMedia(scope+'app.js'),false);
});
