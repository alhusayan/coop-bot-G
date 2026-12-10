/* Run after the frontend build. OAuth and all billing/search responses are local fixtures. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

test('a funded account replaces an exhausted guest in an already open mobile search',async()=>{
 const {createServer}=await import('../server.mjs');
 const site=createServer();
 await new Promise(resolve=>site.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+site.address().port;
 const browser=await chromium.launch({executablePath:process.env.FINDZIA_TEST_CHROME,args:['--no-sandbox']});
 let releaseGuest;
 try{
  const page=await browser.newPage({viewport:{width:375,height:740},isMobile:true,hasTouch:true});
  const charges=[],member={id:'member-fixture',name:'Test shopper',provider:'google'};
  let holdGuest=false,sawGuest;
  const delayed=new Promise(resolve=>{sawGuest=resolve;});
  const release=new Promise(resolve=>{releaseGuest=resolve;});
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin===origin)return route.continue();
   if(url.hostname!=='api.findzia.com')return route.abort();
   const access=route.request().headers().authorization;
   let data={ok:true};
   switch(url.pathname){
    case '/api/account/config': data.providers={google:true,apple:true};break;
    case '/api/account/auth/exchange': Object.assign(data,{access_token:'funded-fixture',expires_at:Date.now()/1000+3600,member});break;
    case '/api/account/me': data.member=member;break;
    case '/api/billing/guest': Object.assign(data,{guest_token:'guest-fixture',remaining:0});break;
    case '/api/billing/status':
     if(access==='Bearer guest-fixture'&&holdGuest){sawGuest();await release;}
     data.remaining=access==='Bearer funded-fixture'?12:0;break;
    case '/api/search/stream': case '/api/search':
     charges.push(access);break;
    case '/api/geo': data.country='KW';break;
    case '/api/billing/config': data.plans=[];break;
   }
   return route.fulfill({json:data});
  });
  await page.goto(origin+'/?project=shop');
  await page.locator('#header-query:enabled').waitFor();
  const shop=page.frame({name:'findzia-project-shop'});
  await shop.waitForFunction(()=>!!document.querySelector('.fz-home')?.fzBilling);
  const dialog=shop.locator('dialog.fz-account');
  await page.locator('#header-query').fill('running shoes');
  await page.locator('#header-query').press('Enter');
  await shop.locator('dialog[open][data-view="creditLimit"]').waitFor();
  await page.locator('#header-search').waitFor({state:'hidden'});
  assert.equal(await dialog.getByRole('button',{name:'Sign in',exact:true}).count(),1);
  assert.equal(await dialog.getByRole('button',{name:'View plans',exact:true}).count(),1);
  assert.equal(await shop.locator('.fzb-credit-pack-list').count(),0);
  assert.deepEqual(charges,[]);

  holdGuest=true;
  await shop.evaluate(()=>{void document.querySelector('.fz-home').fzBilling.refresh(true);});
  await delayed;
  // A second same-tab document completes the normal callback, as when signing in
  // through My account. The already mounted Shop receives a real storage event.
  await page.evaluate(()=>{
   sessionStorage.setItem('findzia-account-v1-login',JSON.stringify({flow:'fixture',verifier:'test',at:Date.now()}));
   const callback=document.createElement('iframe');callback.hidden=true;callback.src='/search?hub=1&hubProject=account&account=1#findzia-login=test&flow=fixture';document.body.append(callback);
  });
  await shop.waitForFunction(()=>document.querySelector('.fz-home')?.fzBilling.status()?.remaining===12);
  await dialog.waitFor({state:'hidden'});
  releaseGuest();
  const preflight=await shop.evaluate(async()=>{
   const root=document.querySelector('.fz-home');
   await root.fzBilling.refresh(true);
   return root.fzBilling.beforeSearch({kind:'text'});
  });
  assert.equal(preflight,true);
  await page.locator('#header-search').waitFor({state:'visible'});
  assert.deepEqual(charges,[],'restoring a balance must not submit the search');
  const paidRequest=page.waitForRequest(req=>['/api/search','/api/search/stream'].includes(new URL(req.url()).pathname));
  await page.locator('#header-query').fill('running shoes');
  await page.locator('#header-query').press('Enter');
  assert.equal((await paidRequest).headers().authorization,'Bearer funded-fixture');
 }finally{
  releaseGuest?.();await browser.close();await new Promise(resolve=>site.close(resolve));
 }
});
