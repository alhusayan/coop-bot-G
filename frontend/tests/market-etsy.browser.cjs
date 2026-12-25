const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

test('Etsy search handoff stays separate from live offers',async t=>{
 const site=(await import('../server.mjs')).createServer();
 await new Promise(r=>site.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>site.close(r)));
 const origin='http://127.0.0.1:'+site.address().port;
 const browser=await chromium.launch({executablePath:process.env.FINDZIA_TEST_CHROME});
 t.after(()=>browser.close());
 for(const locale of ['ar','en']){
  const page=await browser.newPage({locale,viewport:{width:locale==='ar'?355:390,height:740},isMobile:true,hasTouch:true});
  const errors=[];
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(lang=>{
   localStorage.setItem('findzia-lang',lang);
   localStorage.setItem('findzia_manual_market_v1','KW');
  },locale);
  const item={merchant:'Etsy',title:'Handmade mug',url:'https://www.etsy.com/listing/123',
   image:'https://image.example/mug.webp',scope:'global',price:'10.50',currency:'USD',source:'etsy'};
  let mode='empty';
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.pathname==='/mug.webp')return route.abort();
   if(url.origin===origin)return route.continue();
   if(url.hostname!=='api.findzia.com')return route.abort();
   const data={ok:true,country:'KW',items:[],rates:{USD:1}};
   if(url.pathname==='/api/listings/discover'&&url.searchParams.get('q')){
    if(mode!=='etsy')data.amazon_search={url:'https://www.amazon.com/s?k=mug',international:mode!=='bad'};
    if(mode==='feed')data.items.push(item);
    else data.etsy_search={url:mode!=='bad'?'https://www.etsy.com/search?q=mug':'https://www.etsy.com.invalid/search?q=mug'};
   }
   return route.fulfill({json:data});
  });
  await page.goto(origin+'/');
  await page.waitForSelector('.spot-cta');
  async function search(q){
   await page.fill('#market-query',q);
   await page.press('#market-query','Enter');
   await page.waitForSelector(mode==='etsy'?'.discover-etsy':'.discover-amazon');
  }
  await search('mug');
  const link=page.locator('.discover-etsy');
  assert.equal(await link.getAttribute('href'),'https://www.etsy.com/search?q=mug');
  assert.equal(await link.innerText(),'Etsy');
  assert.match(await link.getAttribute('aria-label'),locale==='ar'?/ابحث في/ : /Search/);
  const stores=page.locator('.market-search-stores a');
  assert.equal(await stores.count(),2);
  const amazon=stores.first();
  assert.equal(await amazon.innerText(),'Amazon.com');
  assert.equal(await amazon.getAttribute('href'),'https://www.amazon.com/s?k=mug');
  assert.equal(await page.locator('#market-shipping-note').count(),1);
  assert.match(await page.innerText('#market-shipping-note'),locale==='ar'?/الكويت/:/Kuwait/);
  for(const width of [320,355,430,1024]){
   await page.setViewportSize({width,height:740});
   const [a,b]=await Promise.all([amazon.boundingBox(),link.boundingBox()]);
   assert.ok(Math.abs(a.width-b.width)<1 && a.height>=44 && a.height===b.height && a.y===b.y);
   assert.equal(a.x>b.x,locale==='ar');
   assert.ok(Math.max(a.x+a.width,b.x+b.width)<=width);
  }
  assert.equal(await page.locator('.discover-cards a').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false);
  mode='feed';
  await search('handmade mug');
  await page.waitForSelector('.discover-cards a[href="https://www.etsy.com/listing/123"]');
  assert.equal(await link.count(),0);
  assert.match(await page.innerText('.discover-results'),/Etsy/);
  assert.equal(await page.locator('.discover-cards a[rel~=sponsored]').count(),0);
  mode='bad';
  await search('rings');
  await page.waitForSelector('.discover-cards a',{state:'detached'});
  assert.equal(await link.count(),0);
  assert.equal(await stores.count(),1);
  assert.equal(await page.locator('#market-shipping-note').count(),0);
  mode='etsy';
  await search('ceramics');
  assert.equal(await stores.count(),1);
  assert.equal(await link.innerText(),'Etsy');
  assert.equal(await page.locator('#market-shipping-note').count(),0);
  assert.deepEqual(errors,[]);
  await page.close();
 }
});
