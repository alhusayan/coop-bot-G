const {test} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');

test('service review feedback refers to the work on both the receipt and My listings', async t => {
  const {createServer} = await import('../server.mjs');
  const site = createServer();
  await new Promise(resolve => site.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => site.close(resolve)));
  const origin = 'http://127.0.0.1:' + site.address().port;
  const browser = await chromium.launch({executablePath: process.env.FINDZIA_TEST_CHROME});
  t.after(() => browser.close());
  const service = {id: 'a'.repeat(32), kind: 'service', title: 'معلم سيراميك', state: 'rejected', reason: 'misleading'};
  const product = {...service, id: 'b'.repeat(32), kind: 'product', title: 'Tile'};
  for (const language of ['ar', 'en']) {
    const page = await browser.newPage({locale: language, viewport: {width: 375, height: 740}});
    await page.addInitScript(lang => {
      localStorage.setItem('findzia-lang', lang);
      sessionStorage.setItem('findzia-account-v1-session', JSON.stringify({access_token: 'fixture', expires_at: Date.now()/1000 + 3600}));
    }, language);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.hostname !== 'api.findzia.com') return route.abort();
      const responses = {
        '/api/account/me': {member: {id: 'fixture'}},
        ['/api/listings/' + service.id + '/status']: service,
        '/api/listings/mine': {items: [service, product]},
      };
      return route.fulfill({json: responses[url.pathname] || {}});
    });
    const price = language === 'ar' ? /السعر/ : /price/i;
    const work = language === 'ar' ? /العمل/ : /work/i;
    await page.goto(origin + '/sell?id=' + service.id);
    const detail = page.locator('#receipt-detail');
    await detail.waitFor();
    const feedback = await detail.innerText();
    assert.match(feedback, work);
    assert.doesNotMatch(feedback, price);
    assert.ok(await page.locator('#receipt-actions').getByRole('button',{name:language==='ar'?'معاينة الإعلان':'Preview listing'}).isVisible());
    await page.locator('#receipt-actions a[href*="view=mine"]').click();
    const rows = page.locator('.mine-row');
    assert.match(await rows.filter({hasText: service.title}).innerText(), work);
    assert.doesNotMatch(await rows.filter({hasText: service.title}).innerText(), price);
    assert.match(await rows.filter({hasText: product.title}).innerText(), price);
    await page.close();
  }
});

test('owners preview unpublished ads privately and open the matching live Marketplace listing',async t=>{
  const {createServer}=await import('../server.mjs');
  const site=createServer();
  await new Promise(resolve=>site.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>site.close(resolve)));
  const origin='http://127.0.0.1:'+site.address().port;
  const browser=await chromium.launch({executablePath:process.env.FINDZIA_TEST_CHROME});
  t.after(()=>browser.close());
  const id='c'.repeat(32), path='/api/listings/'+id;
  const ad={id,kind:'product',title:'Coffee maker',price:'12',currency:'KWD',country:'KW',description:'Espresso',area:'Salmiya'};
  for(const language of ['en','ar']){
    const page=await browser.newPage({locale:language,viewport:{width:390,height:740}});
    page.setDefaultTimeout(4000);
    const errors=[],privateRequests=[],publicRequests=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(lang=>{
      localStorage.setItem('findzia-lang',lang);
      sessionStorage.setItem('findzia-account-v1-session',JSON.stringify({access_token:'fixture',expires_at:Date.now()/1000+3600}));
    },language);
    let state='changes';
    const photos=await page.evaluate(()=>['red','blue'].map(color=>{
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
      ctx.fillStyle=color;ctx.fillRect(0,0,300,150);
      return canvas.toDataURL('image/jpeg').split(',')[1];
    }));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin)return route.continue();
      if(url.hostname!=='api.findzia.com')return route.abort();
      const record={id,state,reason:state==='changes'?'privacy':'',title:ad.title};
      if(url.pathname===path+'/edit')privateRequests.push(route.request().headers().authorization);
      if(url.pathname===path||url.pathname===path+'/photo')publicRequests.push(url.pathname);
      const data={
        '/api/account/me':{member:{id:'fixture'}},
        [path+'/status']:record,
        [path+'/edit']:{...ad,phone:'private-number',photo:state==='queued'?photos[0]:'',extra_photos:state==='queued'?[photos[1]]:[]},
        [path]:{...ad,allow_chat:true},
        '/api/listings/mine':{items:[record]}
      };
      return route.fulfill({json:data[url.pathname]||{}});
    });
    const label=language==='ar'?'معاينة الإعلان':'Preview listing';
    for(const query of ['id='+id,'view=mine']){
      await page.goto(origin+'/sell?'+query);
      const preview=page.getByRole('button',{name:label});
      await preview.waitFor();
      await page.evaluate(()=>{document.body.style.paddingBottom='150vh';window.scrollTo(0,80);});
      await preview.scrollIntoViewIfNeeded();
      const offset=await page.evaluate(()=>window.scrollY);
      await preview.click();
      const dialog=page.locator('#fz-offer-preview');
      await dialog.locator('.op-title').waitFor();
      assert.equal(await dialog.locator('.op-title').innerText(),ad.title);
      assert.equal(await dialog.locator('.op-description').innerText(),ad.description);
      assert.equal(await dialog.locator('.op-save,.op-contact,.op-report,a').count(),0);
      assert.ok(!(await dialog.innerText()).includes('private-number'));
      assert.equal(await dialog.locator('.op-thumb').count(),state==='queued'?2:0);
      assert.equal(await page.evaluate(()=>getComputedStyle(document.body).position),'fixed');
      assert.match(await dialog.locator('.op-footer').innerText(),state==='changes'
        ? /Remove personal information|احذف البيانات الخاصة/ : /Only you can see|هذه المعاينة لك/);
      await dialog.locator('.op-x').click();
      await page.waitForFunction(()=>document.body.style.position!=='fixed');
      assert.equal(await page.evaluate(()=>window.scrollY),offset);
      assert.ok(await preview.isVisible());
      state='queued';
    }
    assert.deepEqual(publicRequests,[]);
    assert.deepEqual(privateRequests,['Bearer fixture','Bearer fixture']);
    await page.goto(origin+'/sell?id='+id);
    await page.getByRole('button',{name:label}).waitFor();
    state='approved';
    const live=page.getByRole('link',{name:language==='ar'?'شاهد إعلانك في السوق':'View in Marketplace'});
    await live.waitFor({timeout:7000});
    assert.equal(await page.getByRole('button',{name:label}).count(),0);
    assert.ok((await live.getAttribute('href')).includes('id='+id));
    await live.click();
    await page.locator('#fz-offer-preview .op-title').waitFor();
    assert.deepEqual(publicRequests,[path]);
    assert.equal(privateRequests.length,2);
    assert.deepEqual(errors,[]);
    await page.close();
  }
});
