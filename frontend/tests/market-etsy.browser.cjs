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
    data.amazon_search={url:'https://www.amazon.com/s?k=mug',international:true};
    if(mode==='feed')data.items.push(item);
    else data.etsy_search={url:mode==='empty'?'https://www.etsy.com/search?q=mug':'https://www.etsy.com.invalid/search?q=mug'};
   }
   return route.fulfill({json:data});
  });
  await page.goto(origin+'/');
  await page.waitForSelector('.spot-cta');
  async function search(q){
   await page.fill('#market-query',q);
   await page.press('#market-query','Enter');
   await page.waitForSelector('.discover-amazon');
  }
  await search('mug');
  const link=page.locator('.discover-etsy');
  assert.equal(await link.getAttribute('href'),'https://www.etsy.com/search?q=mug');
  assert.match(await link.innerText(),locale==='ar'?/ابحث في/ : /Search/);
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
  assert.deepEqual(errors,[]);
  await page.close();
 }
});
