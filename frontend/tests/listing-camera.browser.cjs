const {test}=require('node:test');
const assert=require('node:assert/strict');
const {join}=require('node:path');
const {chromium}=require('playwright');

test('Marketplace camera opens on tap, cancel stays put, a single photo starts the listing at details',async t=>{
 const site=(await import('../server.mjs')).createServer();
 await new Promise(r=>site.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>site.close(r)));
 const origin='http://127.0.0.1:'+site.address().port;
 const browser=await chromium.launch({executablePath:process.env.FINDZIA_TEST_CHROME});
 t.after(()=>browser.close());
 const file=join(__dirname,'../source/hub-art/market-spot-3.webp');
 for(const locale of ['ar','en']){
  const page=await browser.newPage({locale,viewport:{width:locale==='ar'?355:390,height:740},isMobile:true,hasTouch:true});
  const errors=[],drafts=[];
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(lang=>{
   localStorage.setItem('findzia-lang',lang);
   localStorage.setItem('findzia_manual_market_v1','KW');
  },locale);
  await page.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin===origin)return route.continue();
   if(url.hostname!=='api.findzia.com')return route.abort();
   if(url.pathname==='/api/listings/product-draft')drafts.push(req.postDataJSON());
   return route.fulfill({json:{ok:true,country:'KW',items:[],rates:{USD:1},suggestion:{title:'Espresso machine',
    description:'Countertop coffee maker',keywords:'espresso',market_path:'kitchen.coffee.espresso'}}});
  });
  await page.goto(origin+'/');
  const open=async()=>{
   const [picker]=await Promise.all([page.waitForEvent('filechooser'),page.tap('.spot-cta')]);
   assert.equal(await picker.element().getAttribute('capture'),'environment');
   assert.equal(picker.isMultiple(),false);
   return picker;
  };
  await (await open()).setFiles([]);
  assert.equal(new URL(page.url()).pathname,'/');
  assert.equal(drafts.length,0);
  await (await open()).setFiles(file);
  await page.waitForSelector('#single-fields');
  await page.waitForFunction(()=>document.querySelector('[name=title]').value==='Espresso machine');
  assert.equal(await page.getAttribute('#compose','data-step'),'2');
  assert.equal(await page.isVisible('#photo-start'),false);
  assert.equal(await page.locator('.photo-tile').count(),1);
  assert.equal(drafts.length,1);
  assert.equal(drafts[0].language,locale);
  assert.match(drafts[0].photo,/^\/9j/);
  assert.equal(await page.inputValue('select[name=country]'),'KW');
  assert.match(await page.innerText('#listing-category'),locale==='ar'?/إسبريسو/:/Espresso/);
  await page.goBack();
  await page.waitForSelector('.spot-cta');
  const stored=()=>page.evaluate(()=>sessionStorage.getItem('findzia-listing-login-draft'));
  const old=await stored();
  const popup=page.waitForEvent('dialog');
  page.once('dialog',d=>d.dismiss());
  await (await open()).setFiles(file);
  await popup;
  assert.equal(await stored(),old);
  assert.equal(new URL(page.url()).pathname,'/');
  await page.evaluate(()=>sessionStorage.removeItem('findzia-listing-login-draft'));
  await page.click('#app-post');await page.click('#post-options .pick-product');
  await page.waitForSelector('#photo-start');
  assert.equal(await page.locator('.photo-hero').count(),0);
  const [album]=await Promise.all([page.waitForEvent('filechooser'),page.tap('.library-action')]);
  assert.equal(album.isMultiple(),true);
  await album.setFiles([file,join(__dirname,'../source/hub-art/market-spot-1.webp')]);
  await page.waitForSelector('#single-fields');
  assert.equal(await page.locator('.photo-tile').count(),2);
  assert.deepEqual(errors,[]);
  await page.close();
 }
});
