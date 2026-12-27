'use strict';
// Load only the generated offline DOM fixture; no real app assets/audio.
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
(async()=>{
 const fixture=fs.readFileSync(process.argv[2],'utf8');
 assert.ok(fixture.includes('id="proof"') && fixture.includes('default-src'));
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--disable-background-networking','--disable-sync','--mute-audio','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND']});
 try{
  const c=await browser.newContext({serviceWorkers:'block'});const page=await c.newPage();let blocked=0;const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await c.route('**/*',r=>{if(r.request().url()==='http://synthetic-game.invalid/')return r.fulfill({contentType:'text/html; charset=utf-8',body:fixture}); blocked++;return r.abort()});
  await page.goto('http://synthetic-game.invalid/');
  await page.waitForFunction(()=>document.querySelector('#proof')?.textContent?.startsWith('{'));
  assert.deepEqual(errors,[]);assert.equal(blocked,0,'unexpected network');
  process.stdout.write(await page.content());
  await page.close();await c.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
