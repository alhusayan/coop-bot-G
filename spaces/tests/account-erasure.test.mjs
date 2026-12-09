import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac, randomBytes} from 'node:crypto';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createAccountErasure, ERASURE_PATH, MAX_ERASURE_BYTES, roomBillingRequests, retainBillingOwner} from '../account-erasure.mjs';

const key = 'local-fixture-engine-key-for-erasure-tests-only';
const owner = 'a'.repeat(32), differentOwner = 'b'.repeat(32);
const cookie = 'fixture-signed-cookie';
const id = value => String(value).padStart(24, '0');
const requestId = value => String(value).padStart(32, '0');

function room(number, fields = {}) {
  return {id: id(number), owner, created: Date.now(), idempotency: 'fixture-room-request-' + number,
    designs: [{status: 'ready', image: 'design-0.jpg', items: []}], ...fields};
}

function harness(t, jobs = [], options = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'spaces-erasure-'));
  t.after(() => rmSync(directory, {recursive: true, force: true}));
  const state = {jobs: Object.fromEntries(jobs.map(job => [job.id, job])), quota: {}};
  for (const job of jobs) {
    const path = join(directory, job.id); mkdirSync(path);
    writeFileSync(join(path, 'original.jpg'), 'private room photo');
    writeFileSync(join(path, 'design-0.jpg'), 'private room design');
    writeFileSync(join(path, 'crop-0-1.jpg'), 'private item crop');
  }
  let clock = Date.now();
  const persist = () => writeFileSync(join(directory, 'state.json'), JSON.stringify(state));
  const settings = {state, directory, persist, key: () => key, now: () => clock,
    sessionOwner: raw => raw === cookie ? owner : null, ...options};
  const service = createAccountErasure(settings);
  persist();
  function call(payload = {}, extra = {}) {
    const data = {operation: ERASURE_PATH, request_id: requestId(1), member_ids: ['member-A'], billing_requests: [], ...payload};
    const raw = extra.raw || Buffer.from(JSON.stringify(data));
    const stamp = String(Math.floor(clock / 1000));
    const nonce = extra.nonce || randomBytes(16).toString('hex');
    const headers = {'x-findzia-spaces-time': stamp, 'x-findzia-spaces-nonce': nonce,
      'x-findzia-spaces-signature': createHmac('sha256', key).update(stamp + '\n' + nonce + '\n').update(raw).digest('hex'), ...extra.headers};
    return service.execute({method: extra.method || 'POST', path: extra.path || ERASURE_PATH, headers, raw});
  }
  return {directory, state, settings, service, call, tick: ms => { clock += ms; }};
}

test('authenticated erasure removes owned originals, designs, crops and indexes without touching another member sharing the cookie', t => {
  const current = room(1, {billing_owner: 'member-A'});
  const other = room(2, {billing_owner: 'member-B'});
  const legacy = room(3, {owner: differentOwner});
  const uncertain = room(4);
  const unmetered = room(5, {billing_mode: 'unmetered'});
  const oldest = room(6, {idempotency: ''});
  const publicDemo = room(7, {owner: 'demo', billing_owner: 'member-A'});
  const h = harness(t, [current, other, legacy, uncertain, unmetered, oldest, publicDemo]);
  h.state.quota['2026-12-09:' + differentOwner + ':rooms'] = 1;
  h.state.quota['2026-12-09:' + owner + ':rooms'] = 5;
  const result = h.call({billing_requests: roomBillingRequests(legacy), spaces_session: cookie});
  assert.deepEqual(result, {ok: true, deleted_rooms: 4, deleted_room_ids: [1, 3, 5, 6].map(id)});
  for (const number of [1, 3, 5, 6]) {
    assert.equal(h.state.jobs[id(number)], undefined);
    assert.equal(existsSync(join(h.directory, id(number))), false);
  }
  for (const number of [2, 4, 7]) {
    assert.ok(h.state.jobs[id(number)]);
    assert.equal(readFileSync(join(h.directory, id(number), 'original.jpg'), 'utf8'), 'private room photo');
  }
  assert.equal(h.state.quota['2026-12-09:' + differentOwner + ':rooms'], undefined);
  assert.equal(h.state.quota['2026-12-09:' + owner + ':rooms'], 5);
  const receipt = h.state.erasure_receipts[requestId(1)];
  assert.equal(receipt.status, 'complete');
  assert.doesNotMatch(JSON.stringify(receipt), /member-A|fixture-signed-cookie/);
});

test('incorrect HMAC, missing key, stale timestamp and operation substitution do not erase data', t => {
  const h = harness(t, [room(1, {billing_owner: 'member-A'})]);
  assert.throws(() => h.call({}, {headers: {'x-findzia-spaces-signature': '0'.repeat(64)}}), {message: 'UNAUTHORIZED', status: 401});
  assert.throws(() => h.call({}, {headers: {'x-findzia-spaces-time': '1000000000'}}), {message: 'UNAUTHORIZED', status: 401});
  assert.throws(() => h.call({operation: '/different/operation'}), {message: 'INVALID_ERASURE_REQUEST'});
  assert.throws(() => h.call({}, {method: 'GET'}), {message: 'NOT_FOUND', status: 404});
  assert.throws(() => h.call({}, {path: '/internal/account/erase/elsewhere'}), {message: 'NOT_FOUND', status: 404});
  const disabled = harness(t, [room(2, {billing_owner: 'member-A'})], {key: () => ''});
  assert.throws(() => disabled.call(), {message: 'NOT_FOUND', status: 404});
  assert.ok(h.state.jobs[id(1)]);
  assert.equal(existsSync(join(h.directory, id(1), 'original.jpg')), true);
  assert.equal(Object.keys(h.state.erasure_receipts).length, 0);
});

test('request replay is rejected but a new nonce returns the same durable erasure receipt', t => {
  const h = harness(t, [room(1, {billing_owner: 'member-A'})]);
  const nonce = 'a'.repeat(32);
  const first = h.call({member_ids: ['member-A', 'guest:123']}, {nonce});
  assert.throws(() => h.call({member_ids: ['member-A', 'guest:123']}, {nonce}), {message: 'REPLAYED_REQUEST', status: 409});
  assert.deepEqual(h.call({member_ids: ['guest:123', 'member-A', 'member-A']}), first);
  assert.throws(() => h.call({member_ids: ['member-B']}), {message: 'ERASURE_REQUEST_CONFLICT', status: 409});
  h.tick(181000);
  assert.deepEqual(h.call({member_ids: ['member-A', 'guest:123']}, {nonce}), first);
});

test('an existing receipt remains retrievable after its original signed cookie expires', t => {
  let valid = true;
  const h = harness(t, [room(1, {idempotency: ''})], {sessionOwner: raw => valid && raw === cookie ? owner : null});
  const first = h.call({spaces_session: cookie});
  valid = false;
  assert.deepEqual(h.call({spaces_session: cookie}), first);
  assert.throws(() => h.call({request_id: requestId(2), spaces_session: cookie}), {message: 'INVALID_SPACES_SESSION'});
});

test('all selected rooms are checked before deleting any while a reservation, generation or request is active', t => {
  let requestBusy = false;
  const first = room(1, {billing_owner: 'member-A'});
  const second = room(2, {billing_owner: 'member-A'});
  const h = harness(t, [first, second], {isBusy: () => requestBusy});
  second.designs[0].billing = {member: 'member-A', request: 'c'.repeat(64)};
  assert.throws(() => h.call(), {message: 'ROOM_ERASURE_BUSY', status: 409});
  assert.ok(h.state.jobs[first.id]); assert.ok(h.state.jobs[second.id]);
  assert.equal(Object.keys(h.state.erasure_receipts).length, 0);
  delete second.designs[0].billing; second.designs[0].status = 'generating';
  assert.throws(() => h.call(), {message: 'ROOM_ERASURE_BUSY'});
  second.designs[0].status = 'ready'; requestBusy = true;
  assert.throws(() => h.call(), {message: 'ROOM_ERASURE_BUSY'});
  requestBusy = false;
  assert.equal(h.call().deleted_rooms, 2);
});

test('an interrupted file deletion stays inaccessible and recovers from its persisted receipt without recreating a room', t => {
  let fail = true;
  const h = harness(t, [room(1, {billing_owner: 'member-A'}), room(2, {billing_owner: 'member-A'}), room(3, {billing_owner: 'member-B'})], {
    remove: path => { if (path.endsWith(id(2)) && fail) throw Error('fixture disk failure'); rmSync(path, {recursive: true, force: true}); }
  });
  assert.throws(() => h.call(), {message: 'ROOM_ERASURE_UNAVAILABLE', status: 503});
  assert.equal(h.state.jobs[id(1)], undefined); assert.equal(h.state.jobs[id(2)], undefined);
  const restored = JSON.parse(readFileSync(join(h.directory, 'state.json'), 'utf8'));
  assert.equal(restored.erasure_receipts[requestId(1)].status, 'pending');
  fail = false;
  const recovered = createAccountErasure({...h.settings, state: restored,
    persist: () => writeFileSync(join(h.directory, 'state.json'), JSON.stringify(restored))});
  recovered.recover();
  assert.equal(restored.erasure_receipts[requestId(1)].status, 'complete');
  assert.equal(existsSync(join(h.directory, id(2))), false);
  assert.ok(restored.jobs[id(3)]);
  assert.deepEqual(h.call().deleted_room_ids, [id(1), id(2)]);
});

test('an unsuccessful index commit restores its prior in-memory state and leaves the files untouched', t => {
  const h = harness(t, [room(1, {billing_owner: 'member-A'})]);
  const service = createAccountErasure({...h.settings, persist: () => { throw Error('fixture write failure'); }});
  const raw = Buffer.from(JSON.stringify({operation: ERASURE_PATH, request_id: requestId(1), member_ids: ['member-A'], billing_requests: []}));
  const stamp = String(Math.floor(Date.now() / 1000)), nonce = randomBytes(16).toString('hex');
  const headers = {'x-findzia-spaces-time': stamp, 'x-findzia-spaces-nonce': nonce,
    'x-findzia-spaces-signature': createHmac('sha256', key).update(stamp + '\n' + nonce + '\n').update(raw).digest('hex')};
  assert.throws(() => service.execute({method: 'POST', path: ERASURE_PATH, headers, raw}), {message: 'ROOM_ERASURE_UNAVAILABLE'});
  assert.ok(h.state.jobs[id(1)]);
  assert.equal(existsSync(join(h.directory, id(1), 'original.jpg')), true);
  assert.equal(Object.keys(h.state.erasure_receipts).length, 0);
});

test('untrusted identifiers, cookie values and oversized histories never become filesystem paths or ownership', t => {
  const h = harness(t, [room(1, {idempotency: ''})]);
  assert.throws(() => h.call({member_ids: ['../../another-file']}), {message: 'INVALID_ERASURE_REQUEST'});
  assert.throws(() => h.call({spaces_session: 'forged-cookie'}), {message: 'INVALID_SPACES_SESSION', status: 401});
  assert.throws(() => h.call({billing_requests: Array(20001).fill('a'.repeat(64))}), {message: 'INVALID_ERASURE_REQUEST'});
  assert.throws(() => h.call({}, {raw: Buffer.alloc(MAX_ERASURE_BYTES + 1)}), {message: 'ERASURE_REQUEST_TOO_LARGE', status: 413});
  assert.ok(h.state.jobs[id(1)]);
  assert.equal(h.call({billing_requests: Array.from({length: 20000}, (_, index) => index.toString(16).padStart(64, '0'))}).deleted_rooms, 0);
});

test('retained initial billing ownership survives settlement and cannot be transferred by a later edit', () => {
  const j = room(1);
  const [initial] = roomBillingRequests(j);
  retainBillingOwner(j, [{member: 'member-A', request: initial}]);
  assert.equal(j.billing_owner, 'member-A');
  retainBillingOwner(j, [{member: 'member-B', request: 'f'.repeat(64)}]);
  assert.equal(j.billing_owner, 'member-A');
  const unknown = room(2);
  retainBillingOwner(unknown, [{member: 'member-B', request: 'f'.repeat(64)}]);
  assert.equal(unknown.billing_owner, undefined);
});

test('cookie-only anonymous cleanup erases only proven unmetered rooms and cannot use billing proofs', t => {
  const h = harness(t, [room(1, {billing_owner: 'member-B'}), room(2, {idempotency: ''}),
    room(3, {billing_mode: 'unmetered'}), room(4, {owner: differentOwner, idempotency: ''}),
    room(5)]);
  assert.throws(() => h.call({member_ids: []}), {message: 'INVALID_ERASURE_REQUEST'});
  assert.throws(() => h.call({member_ids: [], spaces_session: 'forged-cookie'}), {message: 'INVALID_SPACES_SESSION'});
  assert.throws(() => h.call({member_ids: [], spaces_session: cookie, billing_requests: roomBillingRequests(h.state.jobs[id(5)])}),
    {message: 'INVALID_ERASURE_REQUEST'});
  assert.deepEqual(h.call({member_ids: [], billing_requests: [], spaces_session: cookie}),
    {ok: true, deleted_rooms: 2, deleted_room_ids: [id(2), id(3)]});
  for (const number of [1, 4, 5]) assert.ok(h.state.jobs[id(number)]);
});
