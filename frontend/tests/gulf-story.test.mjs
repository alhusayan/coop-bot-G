import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server.mjs';

let server, origin, now;
before(async () => {
  server = createServer({}, () => now);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
});
after(() => new Promise(resolve => server.close(resolve)));
const url = '/sell?kind=product';
const ig = {referer:'https://l.instagram.com/'};
const request = (path, headers = {}, method = 'GET') =>
  fetch(origin + path, {headers, method, redirect:'manual', signal:AbortSignal.timeout(3000)});

test('Gulf boost lands on home and keeps attribution without changing internal listing navigation', async () => {
  now = Date.parse('2026-12-20T19:30:00+03:00');
  for (const [path,headers,expected] of [
    [url,ig,'/'],
    [url,{'user-agent':'Mozilla/5.0 Instagram 366.0'},'/'],
    [url+'&fbclid=sample',{},'/?fbclid=sample'],
    [url+'&utm_source=ig&utm_medium=paid&utm_id=120262076940450059&utm_content=120262076945370059',
      {},'/?utm_source=ig&utm_medium=paid&utm_id=120262076940450059&utm_content=120262076945370059'],
    [url+'&utm_campaign=findzia_sellers_gcc',{},'/?utm_campaign=findzia_sellers_gcc']
  ]) {
    const r=await request(path,headers);
    assert.equal(r.status,302);
    assert.equal(r.headers.get('location'),expected);
    assert.match(r.headers.get('cache-control'),/no-store/);
    assert.equal((await request(expected,headers)).status,200);
  }
  assert.equal((await request(url,ig,'HEAD')).status,302);
  assert.equal((await request(url,ig,'POST')).status,405);
  for (const [path, headers] of [
    [url,{}], [url,{'user-agent':'Instagram',referer:'https://findzia.com/'}],
    [url,{'user-agent':'Instagram','sec-fetch-site':'same-origin'}],
    [url,{referer:'https://fakeinstagram.com/'}], [url,{referer:'https://facebook.com/'}],
    [url+'&utm_campaign=other',ig], [url+'&utm_source=google',ig],
    [url+'&utm_content=120262076945370060',ig], [url+'&view=mine',ig], [url+'&id=receipt',ig],
    [url+'&kind=bulk',ig], [url+'&next=https://example.org',ig], [url+'&code=sample',ig],
    ['/sell',ig], ['/sell?kind=bulk',ig], ['/sell?kind=service',ig], ['/listing?kind=product',ig]
  ]) {
    const r=await request(path,headers);
    assert.equal(r.status,200,path);
    assert.equal(r.headers.get('location'),null);
  }
});

test('end of Gulf promotion restores the original link', async () => {
  now = Date.parse('2026-12-28T00:00:00+03:00');
  assert.equal((await request(url,ig)).status,200);
});
