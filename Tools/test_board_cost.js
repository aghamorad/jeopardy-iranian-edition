/* Offline synthetic board gate. No course files, browser, network, storage or audio.
   node Tools/test_board_cost.js [--bench]; GENIUS_BOARD_APP may point to a comparison revision. */
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {createHash} = require('node:crypto'), {performance} = require('node:perf_hooks');
const src = fs.readFileSync(process.env.GENIUS_BOARD_APP || path.join(__dirname, '../Web/app.js'), 'utf8');
function section(first, last) {
  const a = src.indexOf(first), b = src.indexOf(last, a);
  assert.ok(a >= 0 && b > a, 'board source boundaries');
  return src.slice(a, b);
}
// Run the shipped board, option formatter and shuffle in isolation.
const makeEngine = new Function('CLUES','S','Math',
  section('var SINGLE_VALUES', '/* The engine caps') +
  section('function shuffle(arr)', '// ── Audio') +
  section('function buildBoard(round)', '// ── Podiums') + '\nreturn {deal:buildBoard, reset(bank, rng) { CLUES=bank; Math=rng; S.usedCategories=Object.create(null); }};');
function random(seed) {
  const math = Object.create(Math);
  math.random = () => (seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296;
  return math;
}
const rounds = ['single','double'], opts = {
  en:['yellow (ochre)','blue','red','green'], fa:['آبی','زرد','سبز','قرمز']
};
function fixture(lang, categories, copies) {
  const bank = [], names = Array.from({length:categories}, (_,i) =>
    ['constructor','__proto__','9','3'][i] || (lang === 'fa' ? 'گروه ' : 'Group ') + i);
  for (let k=0;k<copies;k++) for (let v=0;v<5;v++) for (let i=0;i<categories;i++) for (const [r,round] of rounds.entries()) {
    // An incomplete category can never appear, even if a string equals the last numeric rung.
    const value=(r+1)*(v+1)*200;
    bank.push({id:[lang,r,i,v,k].join('/'),category:names[i],round,
      value:i === categories-1 && v===4 ? String(value) : value,
      options:opts[lang],correct:(i+k+v)%4});
  }
  return bank;
}
const engine=makeEngine([],{},Math);
function match(bank, seed) {
  engine.reset(bank,random(seed));
  return rounds.map(round=>engine.deal(round));
}
function digest(x){return createHash('sha256').update(JSON.stringify(x)).digest('hex');}
if (!process.argv.includes('--bench')) {
  for (const lang of ['en','fa']) {
    const bank=fixture(lang,19,7), games=[0,1,7,0xffffffff].map(seed=>match(bank,seed));
    for (const [single,doub] of games) {
      assert.equal(new Set([...single,...doub].map(col=>col.category)).size,12);
      for (const [r,round] of [single,doub].entries()) {
        assert.equal(round.length,6);
        const daily=round.flatMap(c=>c.cells.map((cell,i)=>cell.dailyDouble?i:0)).filter(Boolean);
        assert.equal(daily.length,1);
        for (const col of round) for (const [i,cell] of col.cells.entries()) {
          const key=bank.find(c=>c.id === cell.clue.id);
          assert.equal(cell.clue.options[cell.clue.correct],key.options[key.correct]);
          assert.equal(cell.value,[[10,25,50,100,200],[20,50,100,150,200]][r][i]);
        }
      }
    }
    const hashes = {en:'c9314dd64f2d22bab3c7f33f2d24f22af647b94db2c86c50d17c5cc3599f1704',fa:'0179f2eb1c3bed1da687356b4ce232d3dce80546bd8d6f7dbf92e55e9b2301b9'};
    assert.equal(digest(games),hashes[lang],lang+' seeded gameplay drift');
  }
  // A draw at the extreme upper edge must reach the final alternative on
  // every rung. Alter one bank in place, then swap to a different language.
  for (const lang of ['en','fa']) {
    const bank=fixture(lang,19,30), fixed=Object.create(Math);
    fixed.random=()=>1-Number.EPSILON;
    for (let pass=0; pass<2; pass++) {
      if (pass) for (const clue of bank) clue.id+='-edited';
      engine.reset(bank,fixed);
      for (const round of rounds) for (const col of engine.deal(round)) {
        for (const {clue} of col.cells) {
          assert.ok(clue.id.startsWith(lang+'/'));
          assert.ok(clue.id.endsWith(pass ? '/29-edited' : '/29'));
        }
      }
    }
  }
  console.log('Board gate passed: seeded bilingual deals, strict rungs, option keys, scoring values and Daily Double.');
} else {
  const banks = ['en','fa'].map(lang=>fixture(lang,160,50)); // 80,000 clues per language
  for (let n=0;n<6;n++) match(banks[n%2],n);
  if (global.gc) global.gc();
  const pre=process.memoryUsage(), cpu=process.cpuUsage(), t=performance.now();
  let stamp=0;
  for(let n=0;n<60;n++){
    const boards=match(banks[n%2],n);
    stamp+=boards[0][0].cells[0].clue.id.length+boards[1][0].cells[0].clue.id.length;
  }
  const elapsedMs=performance.now()-t, used=process.cpuUsage(cpu);
  if (global.gc) global.gc();
  console.log(JSON.stringify({banks:2,cluesPerLanguage:banks[0].length,matches:60,stamp,elapsedMs,
    cpuMs:(used.user+used.system)/1000,peakRssKiB:process.resourceUsage().maxRSS,
    rssBefore:pre.rss,rssAfter:process.memoryUsage().rss,heapAfter:process.memoryUsage().heapUsed}));
}
