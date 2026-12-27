/* For isolated test browsing contexts only; do not load this file in the game. */
(() => {
  const ui = s => document.querySelector(s);
  function assert(v,name){if(!v)throw Error(name);}
  const wait = async (probe,ms=26000) => {
    let end=Date.now()+ms;while(Date.now()<end){if(probe())return;await new Promise(r=>setTimeout(r,80));} throw Error('Timed out: '+probe);
  };
  window.silentGameFixture = async function() {
    const all=getEditions(), expected={general:6051,'iran-in-world-politics':693,qajars:512,pahlavis:512};
    for(const id of Object.keys(expected)){const ed=all.find(x=>x.id===id);assert(ed&&ed.banks.en.length===expected[id]&&ed.banks.fa.length===expected[id],id);}
    assert(!document.querySelector('[data-sound], [data-voice]') && Sound.isEnabled()===false,'false audio toggle');
    Sound.setEnabled(true); assert(!Sound.isEnabled()&&!Sound.canSetVolume(),'audio wrongly enabled'); let callbacks=0;
    Sound.voice('test-fixture',1,()=>callbacks++);assert(callbacks===1,'silent callback');
    const make=lang=>Array.from({length:6},(_,c)=>[200,400,600,800,1000].map((value,i)=>({
      id:'fixture-'+c+'-'+i,round:'single',category:'QA '+c,value,
      clue:lang==='fa'?'نمونهٔ آزمایشی؟':'Synthetic test question?',answer:'Indigo',options:['Indigo','Red','Orange','White'],
      correct:0,aliases:[],book:'Synthetic book',page:1,explanation:'Synthetic explanation.'}))).flat();
    const main=all.find(x=>x.id==='general');
    main.banks={en:make('en'),fa:make('fa')};
    ui('#go-setup').click();ui('#opponents [data-opponents="human"]').click();ui('#start-game').click();
    await wait(()=>ui('#board .tile')&&ui('#round-card').hidden&&!ui('#board-clock').hidden);
    assert(document.querySelectorAll('#board .tile').length===30,'board');
    ui('#board .tile[data-col="0"][data-row="0"]').click();
    if(window.__testTimers){ // Off-screen WKWebView throttles even test timers: drive the registered game-clock callbacks.
      assert(ui('#screen-clue.is-active'),'tile did not enter clue');
      assert(!document.querySelector('.overlay:not([hidden])'),'match paused in an overlay');
      for(let i=0;i<16&&!ui('#clue-actions .buzz-row.is-live');i++){for(const cb of [...window.__testTimers.values()])cb();}
    }
    await wait(()=>ui('#clue-actions .buzz-row.is-live .buzz-btn'));ui('#clue-actions .buzz-btn').click();
    await wait(()=>ui('#clue-actions .option')); const opts=[...document.querySelectorAll('#clue-actions .option')];
    assert(opts.length===4,'choices');const good=opts.find(b=>b.textContent.includes('Indigo'));assert(good,'answer absent');good.click();
    await wait(()=>!ui('#clue-verdict').hidden);
    assert(ui('#clue-verdict').textContent.includes('Indigo'),'no successful answer reveal');
    assert(/[1۱][0۰]/.test(ui('#podiums-clue .pscore').textContent),'score not awarded');
    assert(window.__mediaAttempts===0,'media API called: '+window.__mediaAttempts);
    const media=performance.getEntriesByType('resource').filter(r=>/\.(?:mp3|wav|m4a|ogg|mp4|ttf)(?:[?#]|$)/i.test(r.name));assert(!media.length,'media/font requests');
    return 'PASS: four bilingual editions, silent API, 30 tiles, buzzer, answer, verdict, positive score, zero media requests';
  };
})();
