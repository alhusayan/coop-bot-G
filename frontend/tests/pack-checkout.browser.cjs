// Build first. The page, API fixtures and fake checkout run entirely locally.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const catalog=[['Starter',30,699],['Plus',80,1499],['Pro',180,2999]].map(([name,credits,amount_cents])=>({
  id:'space_'+name.toLowerCase(), name, credits, amount_cents, interval:'once'
}));
const paddle=`window.Paddle={
  Environment:{set(){}},
  Initialize({eventCallback}){this.emit=eventCallback},
  Checkout:{
    close(){},
    open({transactionId,settings}){
      const frame=document.createElement('iframe');frame.style.height='180px';
      document.querySelector('.'+settings.frameTarget).append(frame);
      window.showTotals=()=>Paddle.emit({name:'checkout.loaded',data:{transaction_id:transactionId,
        id:'local',currency_code:'USD',totals:{subtotal:14.99,tax:0,total:14.99}}});
    }
  }
}`;
test('mobile credit packs keep their selection until a single checkout is ready',async()=>{
 const {createServer}=await import('../server.mjs');
 const browser=await chromium.launch({executablePath:process.env.FINDZIA_TEST_CHROME,args:['--no-sandbox','--disable-gpu']});
 const site=createServer({FINDZIA_PAYMENT_PROVIDER:'paddle'});
 await new Promise(resolve=>site.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+site.address().port;
 try{
  for(const [lang,width,height,dark] of [['en',428,796,false],['ar',375,740,true],['en',320,600,false]]){
   const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,
    userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1',
    colorScheme:dark?'dark':'light',reducedMotion:dark?'reduce':'no-preference'});
   page.setDefaultTimeout(7000);
   const errors=[],checkouts=[],configUsers=[];
   page.on('pageerror',e=>errors.push(e.message));
   const snap=async state=>{if(process.env.PACK_SCREENSHOTS)await page.screenshot({path:process.env.PACK_SCREENSHOTS+'/'+lang+width+'-'+state+'.png'})};
   await page.addInitScript(({lang,dark})=>{
    localStorage.setItem('findzia-lang',lang);
    localStorage.setItem('findzia-appearance-v1',dark?'dark':'light');
   },{lang,dark});
   let mode='ok',catalogRequests=0;
   await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===origin)return route.continue();
    if(url.hostname==='cdn.paddle.com')return route.fulfill({contentType:'text/javascript',body:paddle});
    if(url.hostname!=='api.findzia.com')return route.abort();
    const data={ok:true};
    switch(url.pathname){
      case '/api/account/config':data.providers={google:true,apple:true};break;
      case '/api/account/me':
       await new Promise(r=>setTimeout(r,220));
       data.member={id:'test',provider:'google',name:'Shopper'};break;
      case '/api/geo':data.country='KW';break;
      case '/api/billing/config':
       if(++catalogRequests===1)return route.fulfill({status:502,json:{ok:false}});
       Object.assign(data,{prepaid_enabled:true,payment_provider:'paddle',plans:catalog});break;
      case '/api/billing/status':data.remaining=0;break;
      case '/api/billing/paddle/config':
       configUsers.push(req.headers().authorization);
       if(mode==='failed')return route.fulfill({status:503,json:{ok:false}});
       Object.assign(data,{paddle_environment:'live',paddle_client_token:'live_fixture',checkout_available:mode!=='blocked',checkout_plan_ids:catalog.map(x=>x.id)});break;
      case '/api/billing/paddle/checkout':
       checkouts.push(req.postDataJSON().plan_id);
       await new Promise(r=>setTimeout(r,220));
       data.transaction_id='local-fixture';break;
    }
    return route.fulfill({json:data});
   });
   try{
    await page.goto(origin+'/?project=shop',{waitUntil:'domcontentloaded'});
    await page.locator('iframe[name="findzia-project-shop"]').waitFor({state:'attached'});
    const shop=page.frame({name:'findzia-project-shop'});
    await shop.waitForFunction(()=>!!document.querySelector('.fz-home')?.fzBilling);
    const open=()=>shop.evaluate(()=>document.querySelector('.fz-home').fzAccount.open('plans'));
    const signIn=key=>page.evaluate(id=>sessionStorage.setItem('findzia-account-v1-session',JSON.stringify({access_token:id,expires_at:Date.now()/1000+3600})),key);
    const rows=shop.locator('.app-pack-row'),button=shop.locator('.app-pack-confirm');
    const selected=()=>shop.locator('.app-pack-row[aria-pressed=true]').innerText();
    await open();
    const retry=shop.locator('.fz-account[open] .fza-body button');
    await retry.waitFor();
    await retry.evaluate(b=>{b.click();b.click()});
    await rows.first().waitFor();
    assert.equal(catalogRequests,2);
    assert.match(await selected(),/Starter/);
    await rows.last().click();await button.click();
    await shop.locator('.fz-account[open][data-view="signin"]').waitFor();
    assert.deepEqual(checkouts,[]);
    // A guest's explicit selection is retained, but never bought on login.
    await signIn('initial');
    await shop.waitForFunction(()=>!!document.querySelector('.fz-home').fzAccount.member());
    await open();await rows.first().waitFor();
    assert.match(await selected(),/Pro/);
    assert.deepEqual(checkouts,[]);
    await rows.first().click();
    assert.match(await selected(),/Starter/);
    assert.equal(await button.isEnabled(),true);
    assert.match(await button.innerText(),/6\.99/);
    assert.equal(await rows.count(),3);
    await page.waitForTimeout(350);await snap('initial');
    assert.equal(await shop.locator('.fz-account').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    await rows.nth(1).click();
    await shop.evaluate(()=>document.querySelector('.fz-home').fzAccount.render());
    assert.match(await selected(),/Plus/);
    assert.deepEqual(checkouts,[]);
    assert.match(await button.innerText(),/14\.99/);
    await snap('selected');
    await button.evaluate(b=>{b.click();b.click()});
    await shop.locator('.app-pack-confirm[aria-busy=true]').waitFor();
    await page.waitForFunction(()=>!!window.showTotals);
    assert.deepEqual(configUsers,['Bearer initial']);
    assert.deepEqual(checkouts,['space_plus']);
    assert.match(await selected(),/Plus/);
    assert.equal(await button.getAttribute('aria-busy'),'true');
    assert.match(await button.innerText(),/14\.99/);
    assert.ok((await rows.evaluateAll(els=>els.every(el=>getComputedStyle(el).opacity==='1'))));
    await rows.last().evaluate(el=>el.click());
    assert.match(await selected(),/Plus/);
    assert.equal(await page.locator('dialog[data-paddle-wallet][open]').count(),0);
    await snap('preparing');
    await page.evaluate(()=>window.showTotals());
    const wallet=page.locator('dialog[data-paddle-wallet][data-checkout-state=ready]');
    await wallet.waitFor();
    assert.match(await wallet.innerText(),/80|٨٠/);
    await wallet.locator('.fzb-wallet-close').click();
    await page.locator('dialog[data-paddle-wallet]').waitFor({state:'detached'});
    await rows.first().waitFor();
    assert.match(await selected(),/Plus/);assert.equal(await button.isEnabled(),true);
    await shop.locator('.app-pack-help summary').click();
    assert.ok(await shop.locator('.app-pack-help p').first().isVisible());
    await snap('help');
    for(const state of ['blocked','failed']){
     mode=state;await signIn(state);
     await shop.waitForFunction(id=>{const a=document.querySelector('.fz-home').fzAccount;return a.session()?.access_token===id&&!!a.member()},state);
     await open();await button.click();
     await shop.locator('.fza-payment-message').waitFor();
     const msg=await shop.locator('.fza-payment-message').innerText();
     if(lang==='en')assert.match(msg,state==='blocked'?/not available for this account/i:/could not load/i);
     assert.deepEqual(checkouts,['space_plus']);
     assert.equal(await button.isEnabled(),true);
    }
    assert.deepEqual(errors,[]);
   }catch(e){console.log({width,errors,configUsers,checkouts,frames:page.frames().map(f=>f.name())});await snap('error');throw e}
   finally{await page.close()}
  }
 }finally{await browser.close();site.closeAllConnections();await new Promise(resolve=>site.close(resolve))}
});
