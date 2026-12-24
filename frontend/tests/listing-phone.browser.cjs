const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {chromium} = require('playwright');

const read = file => readFileSync(join(__dirname, '../source', file), 'utf8');
const html = read('findzia-listings.html').replaceAll(/__ASSET_([\w.-]+)__/g, '/$1').replace('__ACCOUNT__', '/findzia-account.js');
const js = ['app-idle.js','listing-dates.js','findzia-listings.js','listing-chat.js','listing-bulk.js'].map(read).join('\n')
  .replace('/* FINDZIA_MARKETS */ {}', read('findzia-markets.json'));
const css = ['findzia-palette.css','findzia-listings.css','listing-chat.css','listing-picker.css'].map(read).join('\n');

test('guest sellers verify in place and can return with a fresh SMS code', async t => {
  const browser = await chromium.launch({executablePath: process.env.FINDZIA_TEST_CHROME});
  t.after(() => browser.close());
  const page = await browser.newPage({isMobile:true, viewport:{width:390,height:844}, locale:'ar-KW'});
  page.setDefaultTimeout(5000);
  const errors = [], calls = [];
  page.on('pageerror', e => errors.push(e.message));
  const member = {id:'fixture',provider:'phone',name:'',email:'',phone:'+96560000002'};
  const base = 'https://findzia.com/sell?';
  await page.route('**/*', route => {
    const req = route.request(), path = new URL(req.url()).pathname;
    if(path==='/sell')return route.fulfill({contentType:'text/html',body:html});
    if(path==='/findzia-listings.css')return route.fulfill({contentType:'text/css',body:css});
    if(path==='/findzia-listings.js')return route.fulfill({contentType:'application/javascript',body:js});
    if(['/findzia-boot.js','/findzia-account.js'].includes(path))
      return route.fulfill({contentType:'application/javascript',body:read(path.slice(1))});
    if(!path.startsWith('/api/'))return route.abort();
    calls.push({path,data:req.postDataJSON(),auth:req.headers().authorization});
    const responses = {
      '/api/geo':{ok:true,country:'KW'},
      '/api/account/config':{ok:true,providers:{google:true,apple:true}},
      '/api/account/me':{ok:true,member},
      '/api/listings/mine':{items:[]},
      '/api/listings/phone/login/request':{verified:false,challenge:'fixture',retry_after:60},
      '/api/listings/phone/login/confirm':{verified:true,member,access_token:'fixture',expires_at:Date.now()/1000+600},
      '/api/listings/phone/request':{verified:true},
      '/api/listings':{state:'queued',id:'1'.repeat(32),is_new:true}
    };
    return route.fulfill({json:responses[path]||{},headers:{'access-control-allow-origin':'*'}});
  });
  async function verify(){
    await page.waitForFunction(()=>document.querySelector('select[name=country]').value==='KW');
    await page.fill('[name=phone]','٦٠٠٠٠٠٠٢');
    await page.click('#request-code');
    await page.fill('#phone-code','١٢٣٤٥٦');
    await page.waitForFunction(()=>document.getElementById('listing-app').fzAccount?.member()?.provider==='phone');
    assert.equal(await page.locator('dialog[open]').count(),0);
  }
  await page.goto(base+'kind=service');
  await page.waitForSelector('#service-fields');
  assert.equal(await page.locator('#photo-start, #photo-field, #step-back').filter({visible:true}).count(),0);
  assert.equal(await page.locator('#step-track i:visible').count(),3);
  assert.ok(await page.isVisible('#change-kind'));
  await page.fill('[name=title]','صيانة');
  await page.fill('[name=description]','صيانة أجهزة منزلية');
  await page.fill('[name=area]','السالمية');
  await page.click('#step-next');
  await page.click('#step-back');
  await page.waitForSelector('#service-fields');
  assert.equal(await page.locator('#step-track i.done').count(),1);
  assert.equal(await page.inputValue('[name=description]'),'صيانة أجهزة منزلية');
  await page.click('#step-next');
  await page.check('#listing-channels [name=whatsapp]');
  await verify();
  await page.waitForSelector('#step-summary');
  assert.equal(await page.locator('#step-track i.done').count(),3);
  assert.ok(!calls.some(c=>c.path.endsWith('/service-draft')));
  assert.equal(calls.find(c=>c.path.endsWith('/login/request')).data.sms_consent,'listing-firebase-vonage-login-v2');
  assert.equal(calls.find(c=>c.path.endsWith('/login/request')).data.phone,'60000002');
  assert.ok(!calls.some(c=>c.path==='/api/listings'));
  await page.check('[name=consent]');
  await page.click('#submit-listing');
  await page.waitForSelector('#receipt');
  assert.equal(calls.find(c=>c.path==='/api/listings').data.photo,'');
  assert.equal(calls.find(c=>c.path==='/api/listings').auth,'Bearer fixture');
  await page.goto(base+'view=mine');
  await page.waitForFunction(()=>document.getElementById('listing-app').fzAccount?.member());
  await page.waitForSelector('#manage-message');
  assert.ok(calls.some(c=>c.path.endsWith('/mine')&&c.auth==='Bearer fixture'));
  await page.goto(base+'kind=bulk');
  await page.check('#listing-channels [name=whatsapp]');
  await page.waitForFunction(()=>document.querySelector('[name=phone]').value==='+96560000002');
  await page.click('#request-code');
  await page.waitForSelector('#compose[data-step="2"]');
  assert.equal(calls.find(c=>c.path.endsWith('/phone/request')).auth,'Bearer fixture');
  for(const [query,selector] of [['view=mine','#manage'],['kind=bulk','#compose[data-step="2"]'],['view=messages','#messages']]){
    await page.evaluate(()=>sessionStorage.clear());
    await page.goto(base+query);
    if(query==='view=messages')await page.click('.inbox-login summary');
    if(query==='kind=bulk')await page.check('#listing-channels [name=whatsapp]');
    await verify();
    await page.waitForSelector(selector);
  }
  assert.ok(!calls.some(c=>c.path.includes('/auth/start')));
  assert.deepEqual(errors,[]);
});
