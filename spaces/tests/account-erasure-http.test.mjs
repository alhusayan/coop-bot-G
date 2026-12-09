import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHmac, randomBytes} from 'node:crypto';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {ERASURE_PATH} from '../account-erasure.mjs';

test('HTTP deletion rejects forged requests, protects active writes, erases private media and preserves another member', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'spaces-erasure-http-'));
  process.env.NODE_ENV = 'production';
  process.env.SPACES_PUBLIC_LAUNCH = 'true';
  process.env.FINDZIA_SPACES_PRICING_ENABLED = 'false';
  process.env.SPACES_TRIAL_TOKEN = 'local-erasure-cookie-secret';
  process.env.FINDZIA_SPACES_ENGINE_KEY = 'local-erasure-engine-key-with-at-least-32-characters';
  process.env.SPACES_DATA_DIR = directory;
  const owner = 'a'.repeat(32), owned = '1'.repeat(24), foreign = '2'.repeat(24);
  const jobs = {};
  for (const [id, member] of [[owned, 'member-A'], [foreign, 'member-B']]) {
    jobs[id] = {id, owner, created: Date.now(), billing_owner: member, options: {market: 'KW'}, room: 'My room',
      designs: [{status: 'ready', image: 'design-0.jpg', matching_version: 3,
        items: [{id: '1', status: 'kept', mode: 'keep', offers: [], alternatives: []}]}]};
    mkdirSync(join(directory, id));
    for (const name of ['original.jpg', 'design-0.jpg', 'crop-0-1.jpg']) writeFileSync(join(directory, id, name), Buffer.from([255, 216, 255, 0]));
  }
  writeFileSync(join(directory, 'state.json'), JSON.stringify({jobs, quota: {}}));
  const {createServer} = await import('../server.mjs');
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); rmSync(directory, {recursive: true, force: true}); });
  const base = 'http://127.0.0.1:' + server.address().port;
  assert.equal((await (await fetch(base + '/healthz')).json()).account_erasure, true);
  const cookieValue = owner + '.' + (Date.now() + 600000);
  const signedCookie = cookieValue + '.' + createHmac('sha256', process.env.SPACES_TRIAL_TOKEN).update(cookieValue).digest('hex');
  const cookie = 'spaces_session=' + signedCookie;
  async function erase(overrides = {}) {
    const raw = JSON.stringify({operation: ERASURE_PATH, request_id: 'c'.repeat(32), member_ids: ['member-A'], billing_requests: [], spaces_session: signedCookie});
    const stamp = String(Math.floor(Date.now() / 1000)), nonce = randomBytes(16).toString('hex');
    return fetch(base + ERASURE_PATH, {method: 'POST', headers: {'content-type': 'application/json',
      'x-findzia-spaces-time': stamp, 'x-findzia-spaces-nonce': nonce,
      'x-findzia-spaces-signature': createHmac('sha256', process.env.FINDZIA_SPACES_ENGINE_KEY).update(stamp + '\n' + nonce + '\n' + raw).digest('hex'), ...overrides}, body: raw});
  }
  assert.equal((await erase({'x-findzia-spaces-signature': '0'.repeat(64)})).status, 401);
  assert.equal((await fetch(base + ERASURE_PATH)).status, 404);
  assert.equal((await fetch(base + '/media/' + owned + '/original.jpg', {headers: {cookie}})).status, 200);
  const lensPath = '/lens-media/' + owned + '/crop-0-1.jpg', expiry = Date.now() + 600000;
  const lensUrl = base + lensPath + '?expires=' + expiry + '&sig=' + createHmac('sha256', process.env.SPACES_TRIAL_TOKEN).update(lensPath + ':' + expiry).digest('hex');
  assert.equal((await fetch(lensUrl)).status, 200);

  // 100-continue confirms that the server accepted the mutation headers. Keep
  // its JSON body open so deletion meets a real request waiting at await body().
  let pending;
  const completed = new Promise((resolve, reject) => {
    pending = http.request(base + '/api/jobs/' + owned + '/picks/1', {method: 'POST',
      headers: {cookie, 'content-type': 'application/json', Expect: '100-continue'}}, res => {
        res.resume(); res.once('end', () => resolve(res.statusCode));
      });
    pending.once('error', reject);
  });
  await new Promise((resolve, reject) => { pending.once('continue', resolve); pending.once('error', reject); pending.flushHeaders(); });
  const busy = await erase();
  assert.equal(busy.status, 409);
  assert.equal((await busy.json()).error, 'ROOM_ERASURE_BUSY');
  assert.equal(existsSync(join(directory, owned, 'original.jpg')), true);
  pending.end(JSON.stringify({design: 0, product: {url: 'https://example.com/product', title: 'My choice'}}));
  assert.equal(await completed, 200);

  const erased = await erase();
  assert.equal(erased.status, 200);
  assert.deepEqual(await erased.json(), {ok: true, deleted_rooms: 1, deleted_room_ids: [owned]});
  assert.equal((await fetch(base + '/api/jobs/' + owned, {headers: {cookie}})).status, 404);
  assert.equal((await fetch(lensUrl)).status, 404);
  assert.equal(existsSync(join(directory, owned)), false);
  assert.equal((await fetch(base + '/media/' + foreign + '/original.jpg', {headers: {cookie}})).status, 200);
  const retry = await erase();
  assert.equal(retry.status, 200);
  assert.deepEqual((await retry.json()).deleted_room_ids, [owned]);
  const final = JSON.parse(readFileSync(join(directory, 'state.json'), 'utf8'));
  assert.equal(final.jobs[owned], undefined);
  assert.ok(final.jobs[foreign]);
});
