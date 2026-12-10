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
    await page.locator('#receipt-actions a[href*="view=mine"]').click();
    const rows = page.locator('.mine-row');
    assert.match(await rows.filter({hasText: service.title}).innerText(), work);
    assert.doesNotMatch(await rows.filter({hasText: service.title}).innerText(), price);
    assert.match(await rows.filter({hasText: product.title}).innerText(), price);
    await page.close();
  }
});
