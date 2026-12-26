import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = file => readFileSync(new URL('../source/' + file, import.meta.url), 'utf8');
const page = read('buying-guide.html');

test('the guide uses direct product links, independent of search requests', () => {
  const products = [...page.matchAll(/<a href="(https:[^"]+)"([^>]*)>/g)];
  assert.deepEqual(products.map(([,url])=>new URL(url).pathname), [
    '/dp/B0BS1QCFHX/ref=nosim', '/dp/B09XS7JWHH/ref=nosim', '/dp/B000AJIF4E/ref=nosim'
  ]);
  for (const [,href,attrs] of products) {
    const url = new URL(href);
    assert.equal(url.origin, 'https://www.amazon.com');
    assert.equal(url.search, '?tag=findzia-20');
    assert.match(attrs, /rel="sponsored nofollow noopener"/);
  }
  assert.match(read('findzia-hub.html'), /id="classic-guide" href="\/guides"/);
  assert.doesNotMatch(read('app-discover.js'), /findzia-20/);
});

test('the affiliate notice precedes the first product and each link has both labels', () => {
  const notice = page.indexOf('As an Amazon Associate I earn from qualifying purchases.');
  assert.ok(notice >= 0 && notice < page.indexOf('<article>'));
  for (const article of page.split('<article>').slice(1)) {
    assert.match(article, /Paid link/);
    assert.match(article, /رابط عمولة/);
  }
});

test('the guide uses the storefront wordmark with a separately coloured dot', () => {
  const logo = read('findzia-hub.html').match(/<a id="home-link"[^>]*>(.*?)<\/a>/)[1];
  assert.ok(page.includes('>' + logo + '</a>'));
  const dot = read('findzia-hub.css').match(/\.brand-i:before\{[^}]+\}/)[0];
  assert.ok(page.includes(dot));
  assert.match(page, /\.wordmark\{font:400 /);
});
