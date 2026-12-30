const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');

test('Marketplace resumes only products opened in a preview, with no search or outbound click',async t=>{
 const site=(await import('../server.mjs')).createServer();
 await new Promise(r=>site.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>site.close(r)));
 const origin='http://127.0.0.1:'+site.address().port;
 const browser=await chromium.launch({executablePath:process.env.FINDZIA_TEST_CHROME});
 t.after(()=>browser.close());
 for(const lang of ['ar','en']){
  const page=await browser.newPage({locale:lang,viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[],visits=[],batches=[];
  let queries=0;
  page.setDefaultTimeout(4000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('popup',p=>visits.push(p.url()));
  await page.addInitScript(language=>{
   if(!localStorage.getItem('findzia-lang'))localStorage.setItem('findzia-lang',language);
   localStorage.setItem('findzia_manual_market_v1','KW');
  },lang);
  const title=lang==='ar'?'سماعات لاسلكية':'Wireless headphones';
  const items=Array.from({length:8},(_,i)=>({
   partner_id:i===0?'sponsored-item':undefined,title:title+' '+i,merchant:'Studio',url:'https://shop.example/p/'+i,
   image:'https://images.example/'+i+'.webp',currency:'KWD',price:12+i,scope:'global'
  }));
  const ad={id:'c'.repeat(32),kind:'product',title:lang==='ar'?'فنجان قهوة':'Coffee cup',has_photo:true,
   country:'kw',currency:'KWD',price:4,description:'Ceramic',phone:'00000000'};
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.origin===origin)return route.continue();
   if(u.hostname==='shop.example')visits.push(u.href);
   if(u.hostname==='images.example'||u.pathname.endsWith('/photo')){
    return route.fulfill({path:path.join(__dirname,'../source/hub-art/airpods.webp')});
   }
   if(u.hostname!=='api.findzia.com')return route.abort();
   if(u.pathname==='/api/listings/discover/titles'){
    const body=route.request().postDataJSON();
    batches.push(body);
    return route.fulfill({json:{titles:body.titles.map(t=>t.replace('Wireless headphones','سماعات لاسلكية'))}});
   }
   const data={ok:true,country:'KW',items:[],rates:{KWD:1}};
   if(u.pathname==='/api/listings/discover'&&u.searchParams.get('q')){queries++;data.items=items}
   if(u.pathname==='/api/listings/browse'&&u.searchParams.get('q'))data.items=[ad];
   if(u.pathname==='/api/listings/'+ad.id)return route.fulfill({json:ad});
   return route.fulfill({json:data});
  });
  await page.goto(origin+'/');
  const recent=page.locator('.recent-product');
  const dialog=page.locator('#fz-offer-preview');
  const close=async()=>{await dialog.locator('.op-x').click();await dialog.waitFor({state:'detached'})};
  await page.locator('.market-tile').first().click();
  await page.locator('.discover-reset').click();
  await page.locator('.market-welcome').waitFor();
  assert.equal(await recent.count(),0);
  await page.fill('#market-query',title);
  await page.press('#market-query','Enter');
  const open=async i=>{
   await page.locator('.market-offer a[href="'+items[i].url+'"]').click();
   assert.equal(await dialog.locator('.op-title').innerText(),items[i].title);
   assert.equal(await dialog.locator('.op-go[rel~=sponsored]').count(),i===0?1:0);
   assert.equal(/commission|عمولة/.test(await dialog.locator('.op-note').innerText()),i===0);
   assert.doesNotMatch(await page.locator('.discover-results').textContent(),/commission|عمولة/);
   await close();
  };
  await open(0);await open(1);await open(0);
  await page.locator('.discover-reset').click();
  assert.deepEqual(await recent.locator('.recent-name').allTextContents(),[items[0].title,items[1].title]);
  const picks=page.locator('.pick-product');
  assert.equal(await picks.count(),6);
  assert.doesNotMatch(await page.locator('.market-welcome').textContent(),/commission|عمولة/);
  const picked=await picks.evaluateAll(nodes=>nodes.map(n=>n.productURL));
  assert.ok(picked.every(url=>url!==items[0].url&&url!==items[1].url));
  assert.equal(await recent.first().locator('img').getAttribute('src'),items[0].image);
  assert.ok(await recent.first().locator('.recent-price').innerText());
  const previous=queries;
  await recent.nth(1).tap();
  assert.equal(await dialog.locator('.op-go').getAttribute('href'),items[1].url);
  assert.equal(await dialog.locator('.op-title').innerText(),items[1].title);
  await dialog.locator('.op-save').tap();
  await dialog.locator('.op-x').tap();
  await dialog.waitFor({state:'detached'});
  // Do not force a focus ring onto a replacement card after a touch on iOS.
  assert.equal(await page.locator('.recent-product:focus').count(),0);
  await recent.nth(1).press('Enter');
  await dialog.locator('.op-title').waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'detached'});
  assert.equal(await page.locator('.recent-product:focus-visible .recent-name').innerText(),items[0].title);
  await recent.nth(1).click();
  await close();
  assert.equal(await page.locator('.recent-product:focus').count(),0);
  assert.equal(await recent.first().locator('.recent-name').innerText(),items[1].title);
  assert.equal(previous,queries);
  await page.reload();
  await recent.first().waitFor();
  assert.equal(await recent.count(),2);
  if(lang==='en'){
   const switchTo=async language=>{
    await page.evaluate(v=>localStorage.setItem('findzia-lang',v),language);
    await page.reload();await recent.first().waitFor();
   };
   await switchTo('ar');
   await recent.first().getByText('سماعات لاسلكية 1',{exact:true}).waitFor();
   assert.deepEqual(batches,[{lang:'ar',titles:[items[1].title,items[0].title]}]);
   await recent.first().tap();
   assert.equal(await dialog.locator('.op-title').innerText(),'سماعات لاسلكية 1');
   assert.equal(await dialog.locator('.op-go').getAttribute('href'),items[1].url);
   await close();await switchTo('en');
   assert.equal(await recent.first().locator('.recent-name').innerText(),items[1].title);
   assert.equal(batches.length,1);
   assert.equal(previous,queries);
  }
  const expectFit=async count=>{
   const sizes=await page.locator('.market-recent .recent-strip').evaluate(strip=>[
    strip.clientWidth,strip.scrollWidth,...Array.from(strip.children,el=>el.getBoundingClientRect().width)
   ]);
   assert.equal(sizes[0],sizes[1]);
   assert.equal(sizes.length,count+2);
   for(const width of sizes.slice(2))assert.ok(Math.abs(width*count+10*(count-1)-sizes[0])<2);
  };
  await expectFit(2);
  const firstPick=await picks.first().evaluate(n=>n.productURL);
  await picks.first().tap();
  assert.equal(await dialog.locator('.op-go').getAttribute('href'),firstPick);
  await close();
  await expectFit(3);
  assert.equal(await recent.first().evaluate(n=>n.productURL),firstPick);
  assert.equal(await picks.count(),5);
  assert.equal(previous,queries);
  await page.fill('#market-query','coffee');
  await page.press('#market-query','Enter');
  for(let i=2;i<8;i++)await open(i);
  await page.locator('a[href*="'+ad.id+'"]').first().click();
  await dialog.locator('.op-title').waitFor();
  await close();
  await page.locator('.discover-reset').click();
  assert.equal(await recent.count(),6);
  assert.equal(await recent.first().locator('.recent-name').innerText(),ad.title);
  assert.equal(await recent.last().locator('.recent-name').innerText(),items[3].title);
  await recent.first().click();
  assert.equal(await dialog.locator('.op-title').innerText(),ad.title);
  await close();
  assert.equal(await page.locator('.recent-product:focus').count(),0);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('findzia-recent-offers-v1:KW').includes('00000000')),false);
  assert.equal(await page.evaluate(()=>window.FindziaBookmarks.recent('SA').length),0);
  for(const width of [320,390,428,1024]){
   await page.setViewportSize({width,height:820});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   const [a,b]=await Promise.all([recent.first().boundingBox(),recent.nth(1).boundingBox()]);
   assert.equal(a.x>b.x,lang==='ar');
   assert.ok(a.width<=width/3&&a.height<185);
  }
  await page.locator('.recent-clear').tap();
  assert.equal(await page.locator('.market-shuffle:focus').count(),0);
  assert.equal(await recent.count(),0);
  await page.reload();
  await page.locator('.market-welcome').waitFor();
  assert.equal(await recent.count(),0);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('findzia-saved-products-v1')).length),1);
  // Search tiles in the shopping surface also open the same preview.
  const tile=async suffix=>{
   await page.evaluate(s=>{
    const a=document.createElement('a');a.className='fz-tile';a.href='https://smart.example/item?utm_source='+s;
    a.innerHTML='<span class="fz-tile-title">Desk clock</span><span class="fz-tile-price">9 KWD</span>';
    document.body.append(a);a.click();a.remove();
   },suffix);
   await dialog.locator('.op-title').waitFor();
   await close();
  };
  await tile('first');await tile('again');
  await expectFit(1);
  assert.equal(await recent.count(),1);
  await recent.first().click();
  assert.equal(await dialog.locator('.op-go').getAttribute('href'),'https://smart.example/item?utm_source=again');
  await close();
  await page.evaluate(()=>{
   document.dispatchEvent(new Event('fz:history-cleared'));
   localStorage.setItem('findzia-account-v1-preferences',JSON.stringify({history:false}));
  });
  await tile('private');
  assert.equal(await recent.count(),0);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('findzia-recent-offers-v1:KW')),null);
  assert.deepEqual(errors,[]);
  assert.deepEqual(visits,[]);
  await page.close();
 }
});
