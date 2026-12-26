const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');

test('only ZIP import is offered when Instagram login is paused and old links return to the market',async t=>{
 const site=(await import('../server.mjs')).createServer({});
 await new Promise(r=>site.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>site.close(r)));
 const origin='http://127.0.0.1:'+site.address().port;
 for(const path of ['/','/marketplace','/sell','/listing/','/sell?kind=bulk']){
  const res=await fetch(origin+path);
  assert.equal(res.status,200);
  const body=await res.text();
  assert.doesNotMatch(body,/<a [^>]*(?:import=instagram|market-instagram)/);
  assert.match(body,/import=ig-zip/);
  assert.match(body,/importIgZipHint/);
  assert.match(body,/pick-bulk/);
 }
 for(const path of ['/preview/instagram','/sell?kind=bulk&import=instagram&from=market','/listing/?import=instagram','/instagram/callback?code=example']){
  const res=await fetch(origin+path,{redirect:'manual'});
  assert.equal(res.status,302);
  assert.equal(res.headers.get('location'),'/marketplace');
 }
});

test('guests can start a ZIP import from the marketplace without Instagram login',async t=>{
 const site=(await import('../server.mjs')).createServer({});
 await new Promise(r=>site.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>site.close(r)));
 const origin='http://127.0.0.1:'+site.address().port;
 const browser=await chromium.launch({executablePath:process.env.FINDZIA_TEST_CHROME});
 t.after(()=>browser.close());
 const page=await browser.newPage({locale:'ar',viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 page.setDefaultTimeout(5000);
 const direct=[];
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.pathname.includes('/bulk/instagram'))direct.push(url.pathname);
  return url.origin===origin?route.continue():route.abort();
 });
 await page.goto(origin+'/marketplace?lang=ar');
 await page.tap('#app-post');
 assert.match(await page.innerText('.pick-instagram'),/ZIP/);
 await page.tap('.pick-instagram');
 await page.waitForURL('**/sell?kind=bulk&import=ig-zip**');
 await page.waitForSelector('.ig-export-start');
 const heading=await page.locator('#form-title').boundingBox();
 const button=await page.locator('.ig-export-start').boundingBox();
 assert.ok(button.y-heading.y-heading.height>=16,'export button needs space below the heading');
 assert.equal(await page.isVisible('.ig-signin'),false);
 await page.tap('.ig-alternative summary');
 await page.waitForSelector('.ig-zip-login .ig-options');
 assert.deepEqual(direct,[]);
 await page.tap('.ig-exit');
 await page.waitForURL(origin+'/marketplace');
});

test('sellers can review, search, change and keep a complete Marketplace path',async t=>{
 const site=(await import('../server.mjs')).createServer({});
 await new Promise(r=>site.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>site.close(r)));
 const origin='http://127.0.0.1:'+site.address().port;
 const browser=await chromium.launch({executablePath:process.env.FINDZIA_TEST_CHROME});
 t.after(()=>browser.close());
 const id='b'.repeat(32),photo=readFileSync(join(__dirname,'../source/hub-art/market-spot-3.webp')).toString('base64');
 const suggestion={title:'Clear Textured Drinking Glass',description:'A clear drinking glass',keywords:'glass',market_path:'kitchen.drinkware.glasses'};
 for(const locale of ['ar','en']){
  const ar=locale==='ar',errors=[],width=ar?320:390;
  const page=await browser.newPage({locale,viewport:{width,height:760},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   sessionStorage.setItem('findzia-account-v1-session',JSON.stringify({access_token:'fixture',expires_at:Date.now()/1000+3600}));
  });
  let submission;
  const batch=[];
  await page.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin===origin)return route.continue();
   if(url.hostname!=='api.findzia.com')return route.abort();
   if(url.pathname==='/api/listings/bulk/submit'){
    batch.push(req.postDataJSON());
    return route.fulfill({json:{id:String(batch.length).repeat(32),state:'queued'}});
   }
   const data={
    '/api/geo':{ok:true,country:'KW'},'/api/account/config':{ok:true,providers:{}},'/api/account/me':{ok:true,member:{id:'fixture'}},
    '/api/listings/product-draft':{suggestion},
    ['/api/listings/'+id+'/edit']:{...suggestion,kind:'product',country:'KW',price:'2.000',allow_chat:true,photo,extra_photos:[],revision:'original'}
   };
   if(req.method()==='POST'&&[ '/api/listings','/api/listings/'+id+'/edit'].includes(url.pathname)){
    submission=req.postDataJSON();
    return route.fulfill({json:{id,state:'queued'}});
   }
   return route.fulfill({json:data[url.pathname]||{}});
  });
  await page.goto(origin+'/sell?kind=product');
  await page.setInputFiles('#take-photo',join(__dirname,'../source/hub-art/market-spot-3.webp'));
  const field=page.locator('#listing-category button');
  const expected=ar?'مطبخ ‹ أكواب ‹ كاسات':'Kitchen › Drinkware › Glasses';
  await page.locator('#listing-category button',{hasText:expected}).waitFor();
  await page.fill('[name=price]','2.000');
  await field.scrollIntoViewIfNeeded();
  if(process.env.FZ_CATEGORY_QA)await page.screenshot({path:process.env.FZ_CATEGORY_QA+locale+'.png',fullPage:true});
  await page.evaluate(()=>{
   document.body.style.paddingBottom='120vh';
   window.scrollBy(0,75);
  });
  const offset=await page.evaluate(()=>window.scrollY);
  assert.ok(offset>0);
  await field.click();
  const levels=page.locator('.category-levels select');
  assert.equal(await levels.count(),3);
  if(process.env.FZ_CATEGORY_QA)await page.screenshot({path:process.env.FZ_CATEGORY_QA+locale+'-picker.png'});
  assert.equal(await page.evaluate(()=>getComputedStyle(document.body).position),'fixed');
  const y=await field.evaluate(el=>el.getBoundingClientRect().top);
  await page.mouse.move(10,45);
  await page.mouse.wheel(0,300);
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  assert.equal(await field.evaluate(el=>el.getBoundingClientRect().top),y);
  const categoryPicker=await levels.nth(1).elementHandle();
  await levels.nth(1).selectOption('kitchen.tableware');
  assert.equal(await categoryPicker.evaluate(el=>el.isConnected&&el.value==='kitchen.tableware'),true);
  await levels.nth(1).selectOption('');
  assert.equal(await levels.count(),2);
  await levels.nth(1).selectOption('kitchen.tableware');
  assert.equal(await levels.nth(2).inputValue(),'');
  await levels.nth(2).selectOption('kitchen.tableware.cups');
  await page.click('.category-dialog .primary');
  await page.waitForFunction(()=>document.body.style.position!=='fixed');
  assert.equal(await page.evaluate(()=>window.scrollY),offset);
  await page.reload();
  await field.waitFor();
  assert.match(await field.innerText(),ar?/تقديم.*أكواب/:/Tableware.*Cups/);
  await field.click();
  await page.fill('.category-dialog input',ar?'glasses':'كاسات');
  await page.locator('.category-results button',{hasText:expected}).click();
  await page.click('.category-dialog .text-btn');
  assert.match(await field.innerText(),ar?/تقديم/:/Tableware/);
  assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
  await page.click('#step-next');await page.click('#step-next');
  await page.waitForSelector('#step-summary');
  assert.match(await page.innerText('#step-summary'),ar?/تقديم.*أكواب/:/Tableware.*Cups/);
  await page.check('#ad-form [name=consent]');
  await page.click('#submit-listing');
  await page.waitForSelector('#receipt');
  assert.equal(submission.market_path,'kitchen.tableware.cups');
  await page.goto(origin+'/sell?view=edit&id='+id);
  await field.waitFor();
  assert.equal(await field.innerText(),expected);
  await field.click();
  await levels.nth(0).selectOption('electronics');
  assert.equal(await levels.count(),2);
  await page.fill('.category-dialog input','Mugs');
  await page.locator('.category-results button',{hasText:ar?'أكواب قهوة':'Drinkware › Mugs'}).click();
  await page.click('.category-dialog .primary');
  await page.click('#step-next');await page.click('#step-next');
  await page.check('#ad-form [name=consent]');
  await page.click('#submit-listing');
  await page.waitForSelector('#receipt');
  assert.equal(submission.market_path,'kitchen.drinkware.mugs');
  assert.equal(submission.revision,'original');
  await page.goto(origin+'/sell?kind=bulk');
  await page.waitForFunction(()=>document.querySelector('select[name=country]').value==='KW');
  await page.click('#step-next');
  await page.setInputFiles('.batch-source input[type=file]',[1,3].map(n=>join(__dirname,'../source/hub-art/market-spot-'+n+'.webp')));
  await page.check('.batch .check input');
  await page.click('.batch > button.primary');
  const cards=page.locator('.batch-card');
  await cards.nth(1).waitFor();
  for(const card of await cards.all())await card.locator('.amount input').fill('2');
  await cards.first().locator('.category-trigger').click();
  await levels.nth(2).selectOption('kitchen.drinkware.bottles');
  await page.click('.category-dialog .primary');
  assert.equal(await cards.last().locator('.category-trigger').innerText(),expected);
  await page.click('#step-next');
  await page.check('#ad-form [name=consent]');
  await page.click('#submit-listing');
  await page.waitForFunction(()=>!document.querySelector('.batch-card'));
  assert.deepEqual(batch.map(row=>row.market_path).sort(),['kitchen.drinkware.bottles','kitchen.drinkware.glasses']);
  await page.goto(origin+'/sell');
  const direct=[];
  page.on('request',req=>{if(req.url().includes('/bulk/instagram'))direct.push(req.url());});
  await page.tap('#instagram-choice');
  await page.waitForURL('**/sell?kind=bulk&import=ig-zip**');
  assert.equal(new URL(page.url()).searchParams.get('import'),'ig-zip');
  assert.equal(await page.locator('#preview-lock').count(),0);
  await page.waitForSelector('.ig-export');
  assert.equal(await page.isVisible('.ig-open'),false);
  await page.tap('.ig-guide summary');
  await page.waitForSelector('.ig-open');
  await page.tap('.ig-guide summary');
  assert.equal(await page.locator('.ig-open').getAttribute('href'),'https://accountscenter.instagram.com/info_and_permissions/dyi/');
  assert.equal(await page.locator('.ig-panel input[accept="image/*"]:visible').count(),0);
  assert.deepEqual(direct,[]);
  const timing=page.locator('.batch-timing summary');
  assert.equal(await timing.isVisible(),false);
  assert.equal(await page.locator('.batch-tabs').isVisible(),false);
  assert.equal(await page.locator('.ig-panel button:visible').count(),0);
  const archive=require('node:child_process').execFileSync('python3',['-c',`
import io, sys, zipfile, json
data=io.BytesIO()
with zipfile.ZipFile(data,'w',zipfile.ZIP_DEFLATED) as z:
 for i,src in enumerate(sys.argv[1:]): z.write(src, ('media/posts/%d.webp' if i==0 else 'instagram-test/your_instagram_activity/media/posts/صورة-%d.webp')%i)
 posts=[dict(media=[dict(uri=('media/posts/%d.webp' if i==0 else 'media/posts/صورة-%d.webp')%i)],title=('اسم المنتج: كوب أزرق | الوصف: زجاج مقاوم للحرارة | السعر: ٤٫٥٠ د.ك' if i==0 else 'KD 4.50')) for i in range(2)]
 z.writestr('your_instagram_activity/content/posts_1.json',json.dumps(posts))
sys.stdout.buffer.write(data.getvalue())`,...[1,3].map(n=>join(__dirname,'../source/hub-art/market-spot-'+n+'.webp'))]);
  const upload=buffer=>page.setInputFiles('.ig-export input',{name:'instagram-2026-12-26-long-export-name.zip',mimeType:'application/zip',buffer});
  const panel=page.locator('.ig-file');
  await page.evaluate(()=>{
   const original=Blob.prototype.arrayBuffer;
   const blocked=new Promise(resolve=>window.releaseZip=()=>{Blob.prototype.arrayBuffer=original;resolve();});
   Blob.prototype.arrayBuffer=async function(){await blocked;return original.call(this);};
  });
  await upload(archive);
  await panel.waitFor();
  assert.match(await panel.innerText(),/long-export-name.zip/);
  assert.equal(await panel.locator('progress').getAttribute('value'),null);
  assert.ok(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth&&e.getBoundingClientRect().right<=innerWidth));
  assert.equal(await timing.isVisible(),false);
  await panel.locator('button:visible').tap();
  assert.equal(await panel.isVisible(),false);
  // Simulate a stalled read and trigger its idle timers without delaying the suite.
  await page.evaluate(()=>{
   const timer=window.setTimeout;
   window.zipTimers={};
   window.setTimeout=(fn,ms,...args)=>{
    if(ms===8000||ms===45000)window.zipTimers[ms]=fn;
    return timer(fn,ms,...args);
   };
   window.restoreTimers=()=>{window.setTimeout=timer;};
  });
  await upload(archive);
  await page.evaluate(()=>{window.restoreTimers();window.zipTimers[8000]();});
  assert.match(await panel.innerText(),/iCloud/);
  await page.evaluate(()=>window.zipTimers[45000]());
  assert.match(await panel.innerText(),ar?/توقفت القراءة/:/Reading timed out/);
  await page.evaluate(()=>window.releaseZip());
  await upload(Buffer.from('incomplete'));
  await page.waitForSelector('.ig-file-error');
  assert.match(await panel.innerText(),ar?/تعذّر فتح ملف/:/open the ZIP/);
  assert.equal(await page.locator('.ig-export').isVisible(),true);
  await upload(Buffer.from([80,75,5,6,...Array(18).fill(0)]));
  await page.waitForFunction(()=>/ما لقينا صور|No post photos/.test(document.querySelector('.ig-file-status').textContent));
  // Some exports store the post photos outside media/posts. Never infer
  // that every photo in the export belongs to a post.
  const fixture=files=>require('node:child_process').execFileSync('python3',['-c',`
import io, sys, zipfile, json
data=io.BytesIO()
with zipfile.ZipFile(data,'w',zipfile.ZIP_DEFLATED) as z:
 for path,value in json.loads(sys.argv[1]).items():
  if value is None: z.write(sys.argv[2],path)
  else: z.writestr(path,value)
sys.stdout.buffer.write(data.getvalue())`,JSON.stringify(files),join(__dirname,'../source/hub-art/market-spot-1.webp')]);
  for(const [files,expected] of [
   [{'media/posts/202601/1.mp4':'video'},ar?/فيديو/:/Found video/],
   [{'media/stories/private.webp':null,'messages/inbox/photos/1.webp':null,'media/other/unlinked.webp':null},ar?/عرض الصور/:/View photos/],
   [{'content/posts_1.json':'[{"uri":"media/posts/absent.jpg"}]'},ar?/الصور ناقصة/:/missing from/],
   [{'content/posts_1.html':'<img src="https://example.invalid/photo.jpg">'},/HTML/]
  ]){
   await upload(fixture(files));
   await page.waitForSelector('.ig-file-error');
   assert.match(await panel.innerText(),expected);
   assert.equal(await page.locator('.ig-tile').count(),0);
  }
  const drafts=[];
  page.on('request',req=>{if(req.url().includes('/product-draft'))drafts.push(req.url());});
  const chooseAgain=async()=>{
   await page.tap('.ig-more summary');
   await page.getByText(ar?'اختيار ملف آخر':'Choose another file',{exact:true}).tap();
   await page.waitForSelector('.ig-export');
  };
  const privateFiles={'messages/inbox/photos/1.webp':null,'media/profile/1.webp':null,'media/other/messages/2.webp':null};
  await upload(fixture(privateFiles));
  await page.waitForSelector('.ig-file-error');
  assert.equal(await page.isVisible('.ig-browse-zip'),false);
  const [picker]=await Promise.all([page.waitForEvent('filechooser'),page.tap('.ig-browse-album')]);
  await picker.setFiles(join(__dirname,'../source/hub-art/market-spot-1.webp'));
  await page.waitForSelector('.ig-tile[aria-pressed=false]');
  assert.equal(await page.isVisible('.ig-tools button'),false);
  await chooseAgain();
  await upload(fixture({...privateFiles,'media/other/202612/1.webp':null}));
  await page.waitForSelector('.ig-browse-zip');
  assert.equal(await page.innerText('#form-title'),ar?'صورة واحدة':'1 photo');
  assert.equal(await page.locator('#compose .primary:visible').count(),1);
  assert.equal(await page.isVisible('.ig-open'),false);
  assert.equal(await page.isVisible('.ig-file-meta'),false);
  assert.equal(await page.isVisible('.ig-export'),false);
  assert.equal(await page.isVisible('.ig-browse-album'),false);
  await page.tap('.ig-more summary');
  assert.equal(await page.isVisible('.ig-export'),true);
  assert.equal(await page.isVisible('.ig-browse-album'),true);
  await page.tap('.ig-more summary');
  assert.equal(await page.locator('.ig-tile').count(),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.tap('.ig-browse-zip');
  await page.waitForSelector('.ig-tile[aria-pressed=false]');
  assert.equal(await page.isVisible('.ig-tools button'),false);
  await page.tap('.ig-tile');
  assert.equal(await page.isChecked('.batch .check input'),false);
  assert.deepEqual(drafts,[]);
  await chooseAgain();
  for(const files of [
   {'your_instagram_activity/media/posts_1.html':'<img src="../../media/other/1.webp">','media/other/1.webp':null},
   {'Data/Instagram-test/MEDIA/OTHER/1.WEBP':null,'content/posts_1.json':'{"posts":[{"media":[{"uri":"./media/other/1.webp"}]}]}'},
   {'./content/posts/202612/1.webp':null}
  ]){
   await upload(fixture(files));
   await page.waitForSelector('.ig-tile');
   assert.equal(await page.locator('.ig-tile').count(),1);
   await chooseAgain();
  }
  await page.evaluate(()=>{
   const original=HTMLImageElement.prototype.decode;
   let n=0;
   const blocked=new Promise(resolve=>window.releasePreview=()=>{HTMLImageElement.prototype.decode=original;resolve();});
   HTMLImageElement.prototype.decode=async function(){if(++n===2)await blocked;return original.call(this);};
  });
  await upload(archive);
  await page.waitForSelector('.ig-file progress[value="1"][max="2"]');
  assert.equal(await page.locator('.ig-file-error').count(),0);
  await page.evaluate(()=>window.releasePreview());
  await page.waitForSelector('.ig-tile:nth-child(2)');
  assert.equal(await panel.isVisible(),false);
  assert.equal(await page.innerText('#form-title'),ar?'اختر صور المنتجات':'Select product photos');
  assert.equal(await page.locator('.ig-tile[aria-pressed=true]').count(),0);
  await page.tap('.ig-tile:first-child');
  assert.match(await timing.innerText(),ar?/٥ ثوان/:/5 seconds/);
  await timing.click();
  assert.match(await page.locator('.batch-timing small').innerText(),ar?/٤٥ ثانية/:/45 seconds/);
  await timing.click();
  await page.tap('.ig-tile:nth-child(2)');
  await page.tap('.batch > button.primary');
  assert.equal(await cards.count(),0);
  await page.check('.batch .check input');
  await page.click('.batch > button.primary');
  await cards.first().waitFor();
  assert.equal(await cards.count(),2);
  assert.equal(batch.length,2);
  for(const card of await cards.all())assert.equal(await card.locator('.amount input').inputValue(),'4.50');
  const imported=cards.first(),fallback=cards.last();
  assert.equal(await imported.locator('.batch-fields input').first().inputValue(),'كوب أزرق');
  assert.equal(await imported.locator('textarea').inputValue(),'زجاج مقاوم للحرارة');
  assert.ok(await imported.locator('textarea').isVisible());
  assert.equal(await fallback.locator('textarea').inputValue(),suggestion.description);
  assert.equal(await fallback.locator('.batch-fields input').first().inputValue(),suggestion.title);
  await imported.locator('textarea').fill('وصف معدّل');
  await imported.locator('.amount input').fill('6.25');
  await imported.locator('.batch-remove').tap();
  assert.equal(await cards.count(),1);
  await page.tap('.ig-removed button');
  assert.equal(await imported.locator('.amount input').inputValue(),'6.25');
  await imported.locator('.batch-remove').tap();
  await fallback.locator('.batch-remove').tap();
  await page.waitForSelector('.ig-empty');
  assert.equal(await page.isVisible('.ig-guide'),false);
  assert.equal(await page.isVisible('#step-next'),false);
  assert.equal(await page.isVisible('.ig-exit'),true);
  await page.tap('.ig-empty .secondary');
  assert.equal(await cards.count(),2);
  assert.equal(await imported.locator('textarea').inputValue(),'وصف معدّل');
  assert.equal(await imported.locator('.amount input').inputValue(),'6.25');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.tap('#step-next');
  await page.tap('#submit-listing');
  await page.waitForSelector('#consent-note');
  assert.equal(batch.length,2);
  await page.tap('#publish .check');
  assert.equal(await page.isChecked('#listing-consent'),true);
  assert.equal(await page.isVisible('#consent-note'),false);
  await page.tap('#listing-consent');
  assert.equal(await page.isChecked('#listing-consent'),false);
  await page.tap('#publish .check [data-t=termsLabel]');
  assert.equal(await page.isChecked('#listing-consent'),true);
  assert.equal(batch.length,2);
  await page.tap('#submit-listing');
  await page.waitForSelector('#receipt');
  assert.equal(batch.length,4);
  assert.ok(batch.every(ad=>ad.consent));
  const edited=batch.find(row=>row.title==='كوب أزرق');
  assert.equal(edited.description,'وصف معدّل');
  assert.equal(edited.price,'6.25');
  assert.ok(!('caption' in edited));
  assert.match(batch[2].ig_key,/^[a-f0-9]{64}$/);
  assert.equal(batch[2].market_path,'kitchen.drinkware.glasses');
  await page.goto(origin+'/sell?kind=bulk&import=ig-zip&lang='+locale);
  await page.waitForSelector('.ig-export');
  await upload(fixture({'media/other/202612/product.webp':null}));
  await page.tap('.ig-browse-zip');
  await page.tap('.ig-tile');
  const before=drafts.length;
  await page.check('.batch .check input');
  await page.click('.batch > button.primary');
  await cards.first().waitFor();
  assert.equal(await page.innerText('.review-count'),ar?'منتج واحد':'1 product');
  assert.equal(drafts.length,before+1);
  assert.equal(await cards.first().locator('.batch-fields input').first().inputValue(),suggestion.title);
  assert.equal(batch.length,4);
  assert.deepEqual(errors,[]);
  await page.close();
 }
});

test('guest signs in once through Instagram and returns to posts, or sees export when unavailable',async t=>{
 const site=(await import('../server.mjs')).createServer({FINDZIA_INSTAGRAM_IMPORT_ENABLED:'true'});
 await new Promise(r=>site.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>site.close(r)));
 const origin='http://127.0.0.1:'+site.address().port;
 const browser=await chromium.launch({executablePath:process.env.FINDZIA_TEST_CHROME});
 t.after(()=>browser.close());
 const state='Z'.repeat(43);
 for(const scenario of ['success','cancel','export','ig_profile','ig_permission','ig_media','resume','connected']){
  const page=await browser.newPage({locale:'ar',viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(5000);
  let binding,finishes=0,sends=0;
  if(scenario==='resume'||scenario==='connected')await page.addInitScript(()=>{
   sessionStorage.setItem('findzia-account-v1-session',JSON.stringify({access_token:'owner-fixture',expires_at:Date.now()/1000+3600}));
  });
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin===origin)return route.continue();
   if(u.hostname==='www.instagram.com')return route.fulfill({status:302,headers:{location:origin+'/instagram/callback?state='+state+(scenario==='cancel'?'&error=denied':'&code=fixture')}});
   if(u.hostname!=='api.findzia.com')return route.abort();
   if(u.pathname.startsWith('/api/listings/phone/')||u.pathname.endsWith('/instagram-preview')){
    sends++;return route.abort();
   }
   if(u.pathname==='/api/listings/bulk/instagram')return route.fulfill({json:{available:scenario==='connected'}});
   if(u.pathname==='/api/listings/bulk/import')return route.fulfill({json:{photo:readFileSync(join(__dirname,'../source/hub-art/market-spot-3.webp')).toString('base64')}});
   if(u.pathname==='/api/listings/product-draft'){
    assert.ok(!('caption' in req.postDataJSON()));
    assert.equal(req.postDataJSON().instagram_hint,'electronics.audio');
    return route.fulfill({json:{suggestion:{title:'سماعات رأس فوق الأذن',description:'AI description',market_path:'electronics.audio.over'}}});
   }
   if(u.pathname==='/api/listings/bulk/instagram-login'){
    assert.ok(!('preview_access' in req.postDataJSON()));
    const body=req.postDataJSON();
    if(body.action==='status')return route.fulfill({json:{available:scenario!=='export'}});
    if(body.action==='start'){
     binding=body.challenge;
     return route.fulfill({json:{state,url:'https://www.instagram.com/oauth/authorize?state='+state}});
    }
    finishes++;
    assert.equal(body.state,state);
    assert.equal(body.code,'fixture');
    assert.equal(require('node:crypto').createHash('sha256').update(body.verifier).digest('base64url'),binding);
    if(scenario.startsWith('ig_'))return route.fulfill({status:scenario==='ig_permission'?403:502,json:{detail:scenario}});
    return route.fulfill({json:{session:{member:{id:'fixture',provider:'instagram'},access_token:'session',expires_at:Date.now()/1000+3600},
     username:'shop',items:[{ig_key:'a'.repeat(64),caption:'لقيت السماعة اللي تبيها؟ عطني دقيقة قبل لا تطلبها 🎧\nالسعر ١٢٫٥٠٠ د.ك\n+965 5555 0000 https://example.com',image:'data:image/webp;base64,'+readFileSync(join(__dirname,'../source/hub-art/market-spot-3.webp')).toString('base64')}]}});
   }
   return route.fulfill({json:{ok:true,country:'KW',providers:{google:true,apple:true}}});
  });
  if(scenario==='success'){
   await page.goto(origin+'/marketplace');
   await page.waitForSelector('.market-instagram');
   await page.tap('#app-post');
   assert.equal(await page.getAttribute('.market-instagram','href'),await page.getAttribute('.pick-instagram','href'));
   await page.tap('.pick-instagram');
   await page.waitForURL('**/sell?kind=bulk&import=instagram**');
  }else await page.goto(origin+'/preview/instagram?from=market&lang=ar');
  assert.equal(new URL(page.url()).pathname,'/sell');
  assert.equal(new URL(page.url()).searchParams.get('import'),'instagram');
  assert.equal(await page.locator('#preview-lock').count(),0);
  if(scenario==='resume'||scenario==='connected'){
   if(scenario==='connected'){
    await page.waitForSelector('.ig-panel > button.primary');
    assert.equal(await page.isVisible('.ig-open'),false);
    assert.equal(await page.isVisible('.ig-exit'),true);
    await page.tap('.ig-panel .ig-alternative > summary');
   }
   await page.waitForSelector('.ig-open');
   assert.equal(sends,0);
   assert.equal(await page.locator('#preview-lock').count(),0);
   await page.close();
   continue;
  }
  if(scenario==='export'){
   await page.waitForSelector('.ig-export-start');
   assert.equal(await page.locator('.ig-signin').isVisible(),false);
   await page.tap('.ig-alternative summary');
   await page.waitForSelector('.ig-intro .fza-provider');
  }else{
   await page.waitForSelector('.ig-signin');
   assert.equal(await page.locator('.ig-intro .fza-provider').count(),0);
   await page.tap('.ig-signin');
   if(scenario==='success'){
    await page.waitForSelector('.ig-tile');
    assert.equal(finishes,1);
    assert.match(await page.locator('.ig-panel [role=status]').innerText(),/shop/);
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('fz-ig-return')),null);
    assert.ok(!page.url().includes('code='));
    assert.equal(new URL(page.url()).searchParams.get('import'),'instagram');
    await page.tap('.ig-tile');
    await page.check('.batch .check input');
    await page.click('.batch > button.primary');
    const card=page.locator('.batch-card');
    await card.waitFor();
    assert.equal(await card.locator('.batch-fields input').first().inputValue(),'سماعات رأس فوق الأذن');
    assert.equal(await card.locator('.amount input').inputValue(),'12.500');
    assert.equal(await card.locator('textarea').inputValue(),'لقيت السماعة اللي تبيها؟ عطني دقيقة قبل لا تطلبها 🎧');
    assert.equal(await card.locator('.category-trigger').innerText(),'إلكترونيات ‹ سماعات ‹ فوق الأذن');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await card.locator('.batch-remove').tap();
    await page.waitForSelector('.ig-empty');
    assert.equal(await page.isVisible('.ig-open'),false);
    await page.tap('.ig-empty .primary');
    await page.waitForSelector('.ig-tile[aria-pressed=false]');
    assert.equal(await page.isChecked('.batch .check input'),false);
    assert.equal(await page.isVisible('.ig-open'),false);
    assert.equal(finishes,1);
    await page.tap('.ig-tile');
    await page.check('.batch .check input');
    await page.click('.batch > button.primary');
    await card.locator('.batch-remove').tap();
    await page.tap('.ig-exit');
    await page.waitForURL(origin+'/marketplace');
   }else if(scenario.startsWith('ig_')){
    const expected={ig_profile:'قراءة بيانات الحساب',ig_permission:'إذن قراءة الحساب',ig_media:'تحميل المنشورات'};
    await page.waitForFunction(msg=>document.querySelector('.ig-login-note')?.innerText.includes(msg),expected[scenario]);
    assert.equal(finishes,1);
    assert.equal(await page.locator('.ig-tile').count(),0);
    assert.equal(await page.locator('.ig-signin').isEnabled(),true);
   }else{
    await page.waitForFunction(()=>document.querySelector('.ig-login-note')?.innerText.includes('ما اكتمل'));
    assert.equal(finishes,0);
   }
  }
  assert.equal(sends,0);
  assert.deepEqual(errors,[]);
  await page.close();
 }
});

test('social hooks never displace visual names or valid category suggestions',()=>{
 const categoryNodes=new Map(Object.entries({
  'electronics.audio':{label:'سماعات'},'electronics.audio.over':{label:'فوق الأذن'},
  'fashion.bag':{label:'حقائب'},'beauty.perfume':{label:'عطور'}
 }));
 const c={categoryNodes,sayFlow:ar=>ar};
 require('node:vm').runInNewContext(readFileSync(join(__dirname,'../source/listing-bulk.js'),'utf8'),c);
 const draft=(text,ai)=>{
  const post=c.instagramDraft(text,'KWD',()=>true);
  return c.instagramSuggestion(post,ai,c.instagramCategory(text));
 };
 const hook='لقيت السماعة اللي تبيها؟ عطني دقيقة';
 const fallback=draft(hook,null);
 assert.equal(fallback.title,'سماعات');
 assert.equal(fallback.path,'electronics.audio');
 assert.ok(fallback.fromText);
 assert.equal(draft('منو يعرف نجّار؟',null).title,'');
 assert.equal(draft('Looking for your next bag?',null).title,'حقائب');
 assert.equal(draft('عطر و حقيبة',null).path,'');
 assert.equal(draft('هديتك جاهزة',{title:'سماعات رأس فوق الأذن',market_path:'invented'}).path,'electronics.audio.over');
 assert.equal(draft('عطر',{title:'عطر ورد',market_path:'beauty.perfume'}).title,'عطر ورد');
 assert.equal(draft('iPhone 15 Pro',{title:'هاتف ذكي'}).title,'iPhone 15 Pro');
 assert.equal(draft(hook,{title:'لقيت السماعة اللي تبيها',market_path:'electronics.audio'}).title,'سماعات');
 assert.equal(draft(hook,{title:'هذه جملة إعلانية طويلة جدا لا تصلح عنوانا للمنتج'}).title,'سماعات');
});

test('caption suggestions leave ambiguous prices for review and keep valid listing text',()=>{
 const context={};
 require('node:vm').runInNewContext(readFileSync(join(__dirname,'../source/listing-bulk.js'),'utf8'),context);
 const draft=(text,currency='KWD')=>context.instagramDraft(text,currency,({value})=>Number(value)>0);
 for(const input of ['iPhone 15 Pro 256GB','١٠ دك أو ١٢ دك','10–15 KD','KD 5 / 10','Price: 50 USD','توصيل ٢ دك','1,200 د.ك','خصم ٣ دك','٥ دينار بحريني']){
  assert.equal(draft(input).price,'',input);
 }
 assert.equal(draft('AirPods Pro - KD 35').title,'AirPods Pro');
 assert.equal(draft('السعر: ۲۵').price,'25');
 assert.equal(draft('Price: $9.99','USD').price,'9.99');
 assert.equal(draft('سماعة ١٥دك').price,'15');
 assert.equal(draft('سماعة السعر: ١٠').price,'10');
 assert.equal(draft('حقيبة 0 KD').price,'');
 assert.equal(draft('10 KD أو 20 KD').title,'');
 assert.equal(draft('Item\nContact: test@example.org\n@shop').description,'Item');
 const long=draft('x'.repeat(299)+'🎁');
 assert.equal(long.description.length,299);
 assert.equal(long.shortened,true);
 assert.equal(draft('').price,'');
});
