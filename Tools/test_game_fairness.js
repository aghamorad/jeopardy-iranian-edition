/* Offline behavioural gates for the shipped engine. No real bank, room, storage, audio or timers. */
'use strict';
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict'), { test } = require('node:test');
const web = process.env.GENIUS_TEST_WEB || path.join(__dirname, '../Web');
const clue = { id:'fixture', category:'Fixture', round:'final', clue:'What colour?', answer:'Indigo',
  options:['Ochre','Indigo','Umber','Teal'], correct:1, explanation:'Synthetic explanation', book:'Synthetic book' };
function node() {
  const tokens = new Set(), children = [];
  return { children, style:{setProperty(){}}, textContent:'', className:'',
    classList:{add(...ks){ks.forEach(k=>tokens.add(k));}, contains(k){return tokens.has(k);}, toggle(){}},
    set innerHTML(val){children.length=0; this.textContent='';}, appendChild(n){children.push(n);return n;},
    querySelector(){return null;}, querySelectorAll(){return [];}, setAttribute(){}, addEventListener(){}, blur(){} };
}
function world({lang='en',query='',saved='general',categories}={}) {
  const storage=new Map([['genius.silent-preview.lang',lang],['genius.silent-preview.edition',saved]]), listeners={}, ids={}, sounds=[];
  const opts=clue.options.map(node), field=node(), actions=node();
  actions.querySelectorAll=q=>q==='.option'?opts:[]; actions.querySelector=q=>q==='.write-input'?field:null;
  ids['clue-actions']=actions;
  const document={readyState:'loading',documentElement:node(),body:node(),createElement:node,createTextNode:text=>({textContent:text}),getElementById:id=>ids[id]||(ids[id]=node()),querySelectorAll:()=>[],
    addEventListener(k,f){(listeners[k]||=[]).push(f);},dispatchEvent(e){for(const f of listeners[e.type]||[]) f(e);return !e.defaultPrevented;}};
  class Event {constructor(type,o={}){Object.assign(this,o,{type});}preventDefault(){if(this.cancelable)this.defaultPrevented=true;}}
  const bank=categories ? categories.flatMap((category,c)=>[200,400,600,800,1000].map((value,i)=>({...clue,id:c+'-'+i,round:'single',value,category}))) : [clue];
  const ctx={document,CustomEvent:Event, URLSearchParams, location:{search:query}, localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
    console,navigator:{},Audio:class{},performance:{now:()=>0},requestAnimationFrame(){},setTimeout(){return 1;},clearTimeout(){},setInterval(){return 1;},clearInterval(){},
    addEventListener(){},CLUES:bank,CLUES_FA:bank.map(c=>({...c,clue:'پرسش'})),sounds};
  ctx.window=ctx;
  vm.createContext(ctx);
  function script(f){return fs.readFileSync(path.join(web,f),'utf8');}
  for(const f of ['i18n.js','editions.js','answers.js'])vm.runInContext(script(f),ctx,{filename:f});
  ctx.registerEdition({id:'lab',name:{en:'Lab',fa:'درس'},banks:{en:[{...clue,id:'course-en'}],fa:[{...clue,id:'course-fa'}]}});
  vm.runInContext(script('app.js').replace(/\}\)\(\);\s*$/,`
// Isolate these lifecycle/UI boundaries; real game transitions, snapshots,
// score arithmetic, edition/locale resolution and verdict DOM still run.
stopClueClock = stopBoardClock = renderPodiums = function(){}; renderOnlineRoster = remoteRender = renderRounds = renderBoard = showRoundCard = function(){};
show = function(screen){ S.screen=screen; }; Sound.sfx=function(x){sounds.push(x);}; Sound.cut=Sound.music=function(){};
Sound.hostLine=function(x){sounds.push(x);};
window.g={S,Online,writeField,finishFinal,onlineSnapshot,hostMessage,guestMessage,onlineLeave,startMatch,buildBoard};
})();`),ctx,{filename:'app.js'});
  return {ctx,g:ctx.g,storage,opts,ids,field,sounds};
}
function finalState(w){
  const {S}=w.g; Object.assign(S,{screen:'clue',mode:'final',phase:'answering',holder:0,buzzed:0,finalQueue:[1],
    players:[{name:'One',score:40},{name:'Two',score:-10}],finalAnswers:[{player:0,wager:10},{player:1,wager:20}],clue:{...clue,value:10}});
}
function text(n){return [n.textContent||'',...(n.children||[]).map(text)].join(' ');}
for (const variant of ['correct','wrong','timeout']){
 test('Final seals '+variant+' until the other seat has answered',()=>{
   const w=world();finalState(w);w.field.value='Secret draft';const {g}=w;
   const result={correct:variant==='correct',timedOut:variant==='timeout',mark:variant==='correct'?1:0,said:'Secret draft'};
   g.finishFinal(result);const snap=g.onlineSnapshot();
   assert.equal(snap.correct,null,'index sent before all answers');assert.equal(g.S.players[0].score,40,'public podium gives away ruling');
   assert.ok(w.opts.every(b=>!b.classList.contains('is-right')&&!b.classList.contains('is-wrong')));
   assert.ok(!text(w.ids['clue-verdict']).includes('Secret draft'));assert.notEqual(w.field.value,'Secret draft');
   assert.ok(!w.sounds.some(s=>['right','wrong','timeout','correct','incorrect'].includes(s)));
   assert.ok(!/correct|incorrect|time.s up/i.test(text(w.ids['clue-verdict'])));
   g.finishFinal(result); // duplicate completion must do nothing
   Object.assign(g.S,{phase:'answering',holder:1,buzzed:1,finalQueue:[]});g.S.clue.value=20;
   g.finishFinal({correct:false,timedOut:true,mark:-1});g.finishFinal({correct:false,timedOut:true,mark:-1});
   assert.deepEqual(Array.from(g.S.players,p=>p.score),[variant==='correct'?50:30,-30]);
   assert.equal(g.onlineSnapshot().correct,1);assert.ok(text(w.ids['clue-verdict']).includes('Indigo'));
 });
}
test('An early verdict does not paint or speak the right answer on the shared display',()=>{
 const w=world();finalState(w);w.g.finishFinal({correct:true,mark:1});
 assert.ok(!w.opts.some(o=>o.classList.contains('is-right')||o.classList.contains('is-on')));
 assert.ok(!w.sounds.includes('correct'));assert.equal(w.g.S.players[0].score,40);
});
test('Write-in guests receive no list of choices or stale previous verdict',()=>{
 const w=world();finalState(w);Object.assign(w.g.S,{answerMode:'write'});const snap=w.g.onlineSnapshot();
 assert.equal(snap.options,null);assert.equal(snap.correct,null);
});
test('Choice mode may send public options but only reveals the terminal result',()=>{
 const w=world();finalState(w);const s=w.g.onlineSnapshot();assert.deepEqual(Array.from(s.options),clue.options);assert.equal(s.correct,null);
});
test('Guest room language survives snapshots but never overwrites the local preference',()=>{
 const w=world();const {g,ctx}=w;ctx.setLang('en');g.Online.role='guest';
 const snap={lang:'fa',screen:'board',started:false,players:[],roster:[]};
 g.guestMessage({t:'state',seat:1,snap});assert.equal(ctx.getLang(),'fa');assert.equal(w.storage.get('genius.silent-preview.lang'),'en');
 g.onlineLeave();assert.equal(ctx.getLang(),'en');assert.equal(w.storage.get('genius.silent-preview.lang'),'en');
});
test('A remote zero wager remains zero on a second state update',()=>{
 const {g}=world();const snap={lang:'en',screen:'wager',started:false,players:[],roster:[]};
 const msg={t:'state',seat:1,snap,wager:{amount:100,max:200,step:10}};g.guestMessage(msg);assert.equal(g.Online.bet,100);
 g.Online.bet=0;g.guestMessage(msg);assert.equal(g.Online.bet,0);
});
test('A gap in online seats cannot drop the still-connected guest from the game',()=>{
 const {g}=world(),{S,Online}=g;Online.role='host';Online.order=[{peerId:'fixture-peer',seat:2,name:'Third seat'}];S.playerCount=1;
 g.startMatch();assert.equal(S.players.length,3);assert.equal(S.players[2].name,'Third seat');assert.equal(S.players[1].bot,true);
});
test('Invalid deep link never switches away from a legitimate saved course',()=>{
 const {ctx}=world({query:'?ed=general.invalid',saved:'lab'});assert.equal(ctx.getEdition(),'lab');
});
test('Reserved object member names remain valid, independent category labels',()=>{
 const categories=['constructor','toString','Fixtures A','Fixtures B','Fixtures C','Fixtures D'];
 const {g}=world({categories});const b=g.buildBoard('single');assert.equal(b.length,6);assert.deepEqual(Array.from(b,c=>c.category).sort(),categories.sort());
});
test('Fractional board positions are ignored, never partially applied',()=>{
 const {g}=world();g.Online.order=[{peerId:'fixture-peer',seat:1}];
 Object.assign(g.S,{screen:'board',phase:'idle',chooser:1,players:[{},{}],board:[{cells:[{solved:false},{solved:false}]},{cells:[]}],cursor:{col:0,row:0}});
 g.hostMessage('fixture-peer',{t:'pick',col:0,row:0.5});assert.equal(g.S.cursor.row,0);
});
test('Unsubmitted Final write-ins stay masked on the shared display while others wait',()=>{
 const w=world();finalState(w);
 const first=w.g.writeField(false,true).children[0];assert.equal(first.type,'password');
 assert.equal(w.g.writeField(true,true).children[0].type,'password'); // bot animation too
 w.g.S.finalQueue=[];assert.equal(w.g.writeField(false,true).children[0].type,'text');
 assert.equal(w.g.writeField(false,false).children[0].type,'text');
});
test('A previous clue verdict must not appear over the next wager or board',()=>{
 const w=world();finalState(w);w.g.S.screen='wager';w.g.S.onlineVerdict={answer:'old answer'};
 assert.equal(w.g.onlineSnapshot().verdict,null);
});
