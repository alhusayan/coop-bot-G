const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');

test('sellers can review, search, change and keep a complete Marketplace path',async t=>{
 const site=(await import('../server.mjs')).createServer();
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
   if(url.pathname==='/api/listings/bulk/instagram-preview'){
    if(req.postDataJSON().preview_access!=='owner-fixture')return route.fulfill({status:403,json:{detail:'private_preview'}});
    return route.fulfill({json:{allowed:true}});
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
  await field.click();
  const levels=page.locator('.category-levels select');
  assert.equal(await levels.count(),3);
  if(process.env.FZ_CATEGORY_QA)await page.screenshot({path:process.env.FZ_CATEGORY_QA+locale+'-picker.png'});
  await levels.nth(1).selectOption('kitchen.tableware');
  assert.equal(await levels.nth(2).inputValue(),'');
  await levels.nth(2).selectOption('kitchen.tableware.cups');
  await page.click('.category-dialog .primary');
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
  assert.equal(await page.locator('#instagram-choice, .pick-instagram').count(),0);
  await page.goto(origin+'/sell?kind=bulk&import=instagram');
  assert.equal(new URL(page.url()).search,'');
  await page.goto(origin+'/preview/instagram');
  await page.waitForSelector('#preview-lock');
  assert.equal(await page.locator('.ig-panel').count(),0);
  await page.evaluate(()=>sessionStorage.setItem('fz-owner-preview','owner-fixture'));
  await page.reload();
  await page.waitForSelector('.ig-open');
  assert.equal(await page.locator('.ig-open').getAttribute('href'),'https://accountscenter.instagram.com/info_and_permissions/dyi/');
  assert.equal(await page.locator('.ig-panel input[accept="image/*"]').count(),0);
  const timing=page.locator('.batch-timing summary');
  assert.match(await timing.innerText(),ar?/٤ دقائق/:/4 minutes/);
  await timing.click();
  assert.match(await page.locator('.batch-timing small').innerText(),ar?/٤٥ ثانية/:/45 seconds/);
  await timing.click();
  assert.equal(await page.locator('.batch-tabs').isVisible(),false);
  assert.equal(await page.locator('.ig-panel button:visible').count(),0);
  const archive=require('node:child_process').execFileSync('python3',['-c',`
import io, sys, zipfile, json
data=io.BytesIO()
with zipfile.ZipFile(data,'w',zipfile.ZIP_DEFLATED) as z:
 for i,src in enumerate(sys.argv[1:]): z.write(src, 'media/posts/%d.webp'%i)
 posts=[dict(media=[dict(uri='media/posts/%d.webp'%i)],title=('اسم المنتج: كوب أزرق | الوصف: زجاج مقاوم للحرارة | السعر: ٤٫٥٠ د.ك' if i==0 else 'KD 4.50')) for i in range(2)]
 z.writestr('your_instagram_activity/content/posts_1.json',json.dumps(posts))
sys.stdout.buffer.write(data.getvalue())`,...[1,3].map(n=>join(__dirname,'../source/hub-art/market-spot-'+n+'.webp'))]);
  await page.setInputFiles('.ig-export input',{name:'instagram.zip',mimeType:'application/zip',buffer:archive});
  await page.waitForSelector('.ig-tile:nth-child(2)');
  assert.equal(await page.locator('.ig-tile[aria-pressed=true]').count(),0);
  await page.tap('.ig-tile:first-child');
  assert.match(await timing.innerText(),ar?/٥ ثوان/:/5 seconds/);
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
  assert.deepEqual(errors,[]);
  await page.close();
 }
});

test('guest signs in once through Instagram and returns to posts, or sees export when unavailable',async t=>{
 const site=(await import('../server.mjs')).createServer();
 await new Promise(r=>site.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>site.close(r)));
 const origin='http://127.0.0.1:'+site.address().port;
 const browser=await chromium.launch({executablePath:process.env.FINDZIA_TEST_CHROME});
 t.after(()=>browser.close());
 const state='Z'.repeat(43);
 for(const scenario of ['success','cancel','export','ig_profile','ig_permission','ig_media','limit','wait','resume','connected']){
  const page=await browser.newPage({locale:'ar',viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(5000);
  let binding,finishes=0,sends=0,deliveries=0;
  if(scenario==='wait')await page.clock.install();
  if(scenario==='resume'||scenario==='connected')await page.addInitScript(()=>{
   sessionStorage.setItem('findzia-account-v1-session',JSON.stringify({access_token:'owner-fixture',expires_at:Date.now()/1000+3600}));
  });
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.pathname==='/sms/delivery-v2.js')return route.fulfill({contentType:'application/javascript',body:`
    export async function sendFirebase(config,phone,language,active){
     if(config.projectId!=='findzia'||phone!=='+96550000001'||language!=='ar'||!active())throw Error('Invalid Firebase request');
     return {verification_id:'browser-session'};
    }`});
   if(u.origin===origin)return route.continue();
   if(u.hostname==='www.instagram.com')return route.fulfill({status:302,headers:{location:origin+'/instagram/callback?state='+state+(scenario==='cancel'?'&error=denied':'&code=fixture')}});
   if(u.hostname!=='api.findzia.com')return route.abort();
   if(u.pathname==='/api/listings/phone/login/request'){
    sends++;
    assert.equal(req.postDataJSON().sms_consent,'listing-firebase-vonage-login-v2');
    assert.equal(req.headers().authorization,undefined);
    if(scenario==='success')return route.fulfill({json:{provider:'firebase',challenge:'fixture',phone:'+96550000001',firebase:{projectId:'findzia'}}});
    if(scenario==='limit')return route.fulfill({status:429,json:{detail:'otp_limit',retry_after:75600}});
    if(scenario==='wait')return route.fulfill({status:429,json:{detail:'otp_wait',retry_after:45}});
    return route.fulfill({json:{challenge:'fixture'}});
   }
   if(u.pathname==='/api/listings/phone/login/delivery'){
    deliveries++;
    assert.equal(req.headers().authorization,undefined);
    assert.equal(req.postDataJSON().challenge,'fixture');
    assert.equal(req.postDataJSON().verification_id,'browser-session');
    return route.fulfill({json:{provider:'firebase',challenge:'fixture'}});
   }
   if(u.pathname==='/api/listings/phone/login/confirm'){
    assert.equal(req.postDataJSON().code,'123456');
    return route.fulfill({json:{verified:true,access_token:'owner-fixture'}});
   }
   if(u.pathname==='/api/listings/bulk/instagram-preview'){
    return route.fulfill({json:{allowed:req.postDataJSON().preview_access==='owner-fixture'}});
   }
   if(u.pathname==='/api/listings/bulk/instagram')return route.fulfill({json:{available:scenario==='connected'}});
   if(u.pathname==='/api/listings/bulk/import')return route.fulfill({json:{photo:readFileSync(join(__dirname,'../source/hub-art/market-spot-3.webp')).toString('base64')}});
   if(u.pathname==='/api/listings/product-draft'){
    assert.ok(!('caption' in req.postDataJSON()));
    assert.equal(req.postDataJSON().instagram_hint,'electronics.audio');
    return route.fulfill({json:{suggestion:{title:'سماعات رأس فوق الأذن',description:'AI description',market_path:'electronics.audio.over'}}});
   }
   if(u.pathname==='/api/listings/bulk/instagram-login'){
    assert.equal(req.postDataJSON().preview_access,'owner-fixture');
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
  await page.goto(origin+'/preview/instagram?from=market&lang=ar');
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
  await page.fill('#preview-lock input[type=tel]','50000001');
  const loading=page.locator('html[data-listing-start],html[data-fz-opening]');
  assert.equal(await loading.count(),0,'Waiting for the owner is not page loading');
  await page.click('#preview-lock .primary');
  if(scenario==='wait'){
   const button=page.locator('#preview-lock .primary');
   await page.locator('#preview-lock [role=status]',{hasText:'العدّاد'}).waitFor();
   assert.equal(await button.isDisabled(),true);
   await page.clock.fastForward(46000);
   assert.equal(await button.isEnabled(),true);
   assert.equal(await loading.count(),0);
   assert.equal(sends,1);
   await page.close();
   continue;
  }
  if(scenario==='limit'){
   await page.locator('#preview-lock [role=status]',{hasText:'وصلت حد الرسائل'}).waitFor();
   assert.match(await page.locator('#preview-lock [role=status]').innerText(),/[٠-٩0-9]+:[٠-٩0-9]+/);
   assert.equal(await loading.count(),0);
   assert.equal(await page.locator('#preview-lock [aria-busy=true]').count(),0);
   assert.equal(await page.locator('#preview-lock .primary').isDisabled(),true);
   await page.fill('#preview-lock input[type=tel]','50000002');
   assert.equal(await page.locator('#preview-lock .primary').isEnabled(),true);
   assert.equal(await page.locator('.ig-panel').count(),0);
   assert.equal(sends,1);
   await page.close();
   continue;
  }
  await page.fill('#preview-lock input[autocomplete=one-time-code]',scenario==='success'?'١٢٣٤٥٦':'123456');
  assert.equal(await loading.count(),0);
  assert.equal(deliveries,scenario==='success'?1:0);
  await page.click('#preview-lock .primary');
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
