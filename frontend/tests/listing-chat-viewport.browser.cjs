const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

test('mobile chat follows the keyboard, keeps a second draft and only scrolls the log',async t=>{
 const {createServer}=await import('../server.mjs');
 const site=createServer();
 await new Promise(resolve=>site.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>site.close(resolve)));
 const origin='http://127.0.0.1:'+site.address().port;
 const browser=await chromium.launch({executablePath:process.env.FINDZIA_TEST_CHROME});
 t.after(()=>browser.close());
 for(const lang of ['ar','en']){
  const page=await browser.newPage({locale:lang,viewport:{width:390,height:760},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(3500);
  const errors=[],items=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  const id='c'.repeat(32),thread='b'.repeat(32),ad={id,active:true,title:'Starlink Standard Actuated Dish Satellite',price:100,currency:'KWD'};
  let release,fail=false;
  let gate=new Promise(resolve=>{release=resolve});
  await page.addInitScript(language=>{
   localStorage.setItem('findzia-lang',language);
   sessionStorage.setItem('findzia-account-v1-session',JSON.stringify({access_token:'fixture',expires_at:Date.now()/1000+3600}));
   const screen=Object.assign(new EventTarget(),{scale:1,height:760,offsetTop:0});
   Object.defineProperty(window,'visualViewport',{value:screen});
  },lang);
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin===origin)return route.continue();
   if(url.hostname!=='api.findzia.com')return route.abort();
   if(url.pathname==='/api/account/me')return route.fulfill({json:{member:{id:'fixture'}}});
   if(url.pathname.endsWith('/chat/history')){
    const after=Number(url.searchParams.get('after'));
    return route.fulfill({json:{ad,thread:items.length?thread:'',writable:true,items:items.filter(item=>item.id>after)}});
   }
   if(url.pathname.endsWith('/chat/action')){
    const data=route.request().postDataJSON();
    if(data.action==='send'){
     requests.push(data);await gate;
     if(fail)return route.fulfill({status:503,json:{}});
     items.push({body:data.body,id:items.length+1,mine:true,created:1700000000});
    }
    return route.fulfill({json:{thread}});
   }
   return route.fulfill({json:{}});
  });
  const input=page.locator('.chat-compose textarea'),send=page.locator('.chat-compose button'),list=page.locator('.room .chat-list');
  const session=await page.context().newCDPSession(page);
  async function swipe(y,delta){
   const touch=(type,offset)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:178,y:y+offset}]});
   await touch('touchStart',0);
   for(let i=1;i<=8;i++)await touch('touchMove',delta*i/8);
   await page.waitForTimeout(200); // Lift after the drag stops, without a fling.
   await touch('touchEnd',0);
  }
  const fit=async(height,top)=>page.evaluate(([h,y])=>{
   const vv=window.visualViewport;
   if(vv.height!==h){vv.height=h;vv.dispatchEvent(new Event('resize'))}
   vv.offsetTop=y;vv.dispatchEvent(new Event('scroll'));
   return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))));
  },[height,top]);
  async function check(top,height){
   const metrics=await page.evaluate(()=>{
    const bounds=selector=>document.querySelector(selector).getBoundingClientRect();
    return {top:bounds('.chat-heading').top,bottom:bounds('.chat-compose').bottom,height:bounds('.room .chat-list').height,
     focused:document.activeElement.matches('.chat-compose textarea'),scroll:window.scrollY};
   });
   assert.equal(metrics.focused,true);
   assert.equal(metrics.scroll,0);
   assert.ok(Math.abs(metrics.top-top)<3,JSON.stringify(metrics));
   assert.ok(Math.abs(metrics.bottom-top-height)<14,JSON.stringify(metrics));
   assert.ok(metrics.height>=height-160,JSON.stringify(metrics));
  }
  await page.goto(origin+'/sell?view=messages&listing='+id);
  await page.locator('.chat-quick button').first().tap();
  await fit(380,0);await check(0,380);
  await fit(380,224);await check(224,380);
  await page.evaluate(()=>window.scrollTo(0,300));await check(224,380);
  await swipe(450,-90);await check(224,380);
  const first=await input.inputValue();assert.ok(first);
  await send.tap();
  await page.waitForSelector('.chat-compose [aria-busy=true]');
  await check(224,380);
  await input.fill('next draft');release();
  await list.locator('.bubble').first().waitFor();
  assert.equal(requests.length,1);
  assert.equal(requests[0].body,first);
  assert.equal(await input.inputValue(),'next draft');
  await check(224,380);
  await input.evaluate(el=>el.blur());await fit(760,0);
  await input.tap();await fit(354,321);await check(321,354);
  fail=true;
  await input.press('Enter');
  await page.locator('.chat-notice').waitFor();
  assert.equal(await input.inputValue(),'next draft');
  await check(321,354);
  fail=false;
  for(let i=2;i<=30;i++)items.push({id:i,body:'Message '+i,mine:true,created:1700000000+i});
  await send.tap();
  await list.locator('.bubble').nth(30).waitFor();
  assert.equal(requests[1].nonce,requests[2].nonce);
  const gap=()=>list.evaluate(el=>el.scrollHeight-el.scrollTop-el.clientHeight);
  await fit(340,345);assert.ok(await gap()<2);
  await input.fill('one\ntwo\nthree\nfour');
  await fit(320,345);assert.ok(await gap()<2);
  await swipe(430,82);
  await page.waitForFunction(()=>{
   const log=document.querySelector('.room .chat-list');
   return log.scrollTop+log.clientHeight<log.scrollHeight-32;
  });
  await check(345,320);
  await list.evaluate(el=>{el.scrollTop=160});
  await page.waitForFunction(()=>document.querySelector('.chat-list').scrollTop===160);
  await fit(320,240);await fit(410,150);
  assert.equal(await list.evaluate(el=>el.scrollTop),160);
  items.push({id:32,body:'New message',mine:true,created:1700000100});
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await list.locator('.bubble').nth(31).waitFor();
  assert.equal(await list.evaluate(el=>el.scrollTop),160);
  fail=true;gate=new Promise(resolve=>{release=resolve});
  await input.fill('unsent draft');await send.tap();
  await page.waitForSelector('.chat-compose [aria-busy=true]');
  await input.fill('new text');release();
  const recover=page.locator('.chat-recover');
  await recover.waitFor();
  assert.equal(await input.inputValue(),'new text');
  await recover.tap();
  assert.equal(await input.inputValue(),'unsent draft');
  assert.match(await recover.innerText(),/new text/);
  await input.evaluate(el=>el.blur());await fit(760,0);
  assert.ok(await page.locator('.listing-header').isVisible());
  assert.deepEqual(errors,[]);
  await page.close();
 }
});
