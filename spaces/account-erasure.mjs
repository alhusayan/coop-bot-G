import {createHash, createHmac, timingSafeEqual} from 'node:crypto';
import {rmSync} from 'node:fs';
import {resolve} from 'node:path';

export const ERASURE_PATH = '/internal/account/erase';
export const MAX_ERASURE_BYTES = 2 * 1024 * 1024;
const ROOM_ID = /^[a-f0-9]{24}$/;
const MEMBER_ID = /^[A-Za-z0-9:_-]{1,128}$/;
const HASH = /^[a-f0-9]{64}$/;
const NONCE = /^[a-f0-9]{32}$/;
const RECEIPT_TTL = 24 * 60 * 60 * 1000;

function failure(code, status = 400) {
  return Object.assign(new Error(code), {status});
}

// These are the initial design reservation IDs, not later searches or edits.
// They recover ownership of older rooms whose completed billing was discarded.
export function roomBillingRequests(job) {
  if (typeof job?.owner !== 'string' || typeof job?.idempotency !== 'string' ||
      !/^[A-Za-z0-9_-]{20,100}$/.test(job.idempotency)) return [];
  return Array.from({length: 3}, (_, index) =>
    createHash('sha256').update(job.owner + ':' + job.idempotency + ':' + index).digest('hex'));
}

export function retainBillingOwner(job, charges = job?.designs?.map(design => design.billing) || []) {
  if (!job || job.billing_owner || job.owner === 'demo') return;
  const initial = new Set(roomBillingRequests(job));
  const owners = new Set(charges.filter(charge => charge && initial.has(charge.request) &&
    MEMBER_ID.test(charge.member || '')).map(charge => charge.member));
  // A later edit paid for by a different account never transfers room ownership.
  if (owners.size === 1) job.billing_owner = [...owners][0];
}

function checkedArray(value, regex, max) {
  if (!Array.isArray(value) || value.length > max || value.some(item => typeof item !== 'string' || !regex.test(item))) {
    throw failure('INVALID_ERASURE_REQUEST');
  }
  return [...new Set(value)].sort();
}

/**
 * An internal service endpoint. The account service supplies verified principals
 * and their original design request IDs; no client-supplied member ID is trusted.
 * The synchronous commit begins only after every candidate is idle. Room files
 * cannot be rewritten while this commit runs because JavaScript cannot interleave
 * a task between its synchronous validation, state update, and filesystem removal.
 */
export function createAccountErasure({state, directory, persist, sessionOwner,
  isBusy = () => false, key = () => process.env.FINDZIA_SPACES_ENGINE_KEY || '',
  now = Date.now, remove = path => rmSync(path, {recursive: true, force: true})}) {
  const nonces = new Map();
  state.erasure_receipts ||= {};

  function prune() {
    const at = now();
    for (const [nonce, until] of nonces) if (until <= at) nonces.delete(nonce);
    for (const [id, receipt] of Object.entries(state.erasure_receipts)) {
      if (receipt.status === 'complete' && receipt.created + RECEIPT_TTL <= at) delete state.erasure_receipts[id];
    }
  }

  function finish(receipt) {
    for (const id of receipt.room_ids) {
      if (!ROOM_ID.test(id) || Object.hasOwn(state.jobs, id)) throw failure('ROOM_ERASURE_UNAVAILABLE', 503);
      remove(resolve(directory, id));
    }
    receipt.status = 'complete';
    persist();
    return {ok: true, deleted_rooms: receipt.room_ids.length, deleted_room_ids: [...receipt.room_ids]};
  }

  function execute({method, path, headers, raw}) {
    const secret = key();
    if (path !== ERASURE_PATH || method !== 'POST' || typeof secret !== 'string' || secret.length < 32) {
      throw failure('NOT_FOUND', 404);
    }
    if (!Buffer.isBuffer(raw) || raw.length > MAX_ERASURE_BYTES) throw failure('ERASURE_REQUEST_TOO_LARGE', 413);
    const stamp = headers['x-findzia-spaces-time'];
    const nonce = headers['x-findzia-spaces-nonce'];
    const signature = headers['x-findzia-spaces-signature'];
    if (typeof stamp !== 'string' || !/^\d{10}$/.test(stamp) ||
        Math.abs(now() / 1000 - Number(stamp)) > 90 ||
        typeof nonce !== 'string' || !NONCE.test(nonce) ||
        typeof signature !== 'string' || !HASH.test(signature)) throw failure('UNAUTHORIZED', 401);
    const expected = createHmac('sha256', secret).update(stamp + '\n' + nonce + '\n').update(raw).digest();
    if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) throw failure('UNAUTHORIZED', 401);
    prune();
    if (nonces.has(nonce)) throw failure('REPLAYED_REQUEST', 409);
    if (nonces.size >= 4096) throw failure('ROOM_ERASURE_LIMIT', 429);
    nonces.set(nonce, now() + 180000);

    let payload;
    try { payload = JSON.parse(raw.toString('utf8')); } catch { throw failure('INVALID_ERASURE_REQUEST'); }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
        payload.operation !== ERASURE_PATH || !NONCE.test(payload.request_id || '')) throw failure('INVALID_ERASURE_REQUEST');
    const members = checkedArray(payload.member_ids, MEMBER_ID, 256);
    const requests = checkedArray(payload.billing_requests, HASH, 20000);
    if (payload.spaces_session !== undefined &&
        (typeof payload.spaces_session !== 'string' || payload.spaces_session.length > 512)) throw failure('INVALID_ERASURE_REQUEST');
    // Anonymous legacy cleanup has no account principal or billing proof. Its
    // sole authority is the valid signed room cookie checked below.
    if (!members.length && (!payload.spaces_session || requests.length)) throw failure('INVALID_ERASURE_REQUEST');
    // A receipt retry may arrive after this cookie expires. Bind the immutable
    // request to its hash, then validate current cookie authority only when
    // selecting a new deletion. No raw cookie is stored in the receipt.
    const cookieHash = payload.spaces_session ? createHash('sha256').update(payload.spaces_session).digest('hex') : null;
    const fingerprint = createHash('sha256').update(JSON.stringify({members, requests, cookieHash})).digest('hex');
    const prior = state.erasure_receipts[payload.request_id];
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw failure('ERASURE_REQUEST_CONFLICT', 409);
      if (prior.status === 'complete') return {ok: true, deleted_rooms: prior.room_ids.length, deleted_room_ids: [...prior.room_ids]};
      try { return finish(prior); } catch { throw failure('ROOM_ERASURE_UNAVAILABLE', 503); }
    }
    if (Object.keys(state.erasure_receipts).length >= 4096) throw failure('ROOM_ERASURE_LIMIT', 429);
    const owner = payload.spaces_session ? sessionOwner(payload.spaces_session) : null;
    if (payload.spaces_session && !owner) throw failure('INVALID_SPACES_SESSION', 401);

    const principals = new Set(members), proofs = new Set(requests), selected = [];
    for (const [id, job] of Object.entries(state.jobs)) {
      if (!ROOM_ID.test(id) || job.id !== id || job.owner === 'demo') continue;
      const knownOwner = typeof job.billing_owner === 'string' && MEMBER_ID.test(job.billing_owner) ? job.billing_owner : null;
      let owned = knownOwner ? principals.has(knownOwner) : roomBillingRequests(job).some(request => proofs.has(request));
      // Charged admission has always required an idempotency key. Unknown legacy
      // jobs WITH such a key require a billing proof, even on the same browser.
      const unmetered = job.billing_mode === 'unmetered' ||
        (!job.idempotency && !(job.designs || []).some(design => design.billing));
      if (!knownOwner && !owned && owner && job.owner === owner && unmetered) owned = true;
      if (owned) selected.push(job);
    }
    const ids = selected.map(job => job.id).sort();
    if (selected.some(job => (job.designs || []).some(design => design.billing ||
          ['generating', 'analyzing', 'searching', 'adapting'].includes(design.status) ||
          (design.items || []).some(item => item.status === 'searching'))) ||
        isBusy({roomIds: ids, owners: [...new Set(selected.map(job => job.owner))], sessionOwner: owner})) {
      throw failure('ROOM_ERASURE_BUSY', 409);
    }

    // Receipt and removal from the private index commit before deleting files.
    // If disk removal fails, a retry (or startup recovery) finishes it. The files
    // are already inaccessible through both public media and signed lens URLs.
    const receipt = {fingerprint, room_ids: ids, created: now(), status: 'pending'};
    const removedQuota = {};
    state.erasure_receipts[payload.request_id] = receipt;
    for (const id of ids) delete state.jobs[id];
    const owners = new Set(selected.map(job => job.owner));
    if (owner) owners.add(owner);
    for (const session of owners) {
      if (Object.values(state.jobs).some(job => job.owner === session)) continue;
      for (const name of Object.keys(state.quota)) if (name.split(':')[1] === session) {
        removedQuota[name] = state.quota[name]; delete state.quota[name];
      }
    }
    try { persist(); } catch {
      for (const job of selected) state.jobs[job.id] = job;
      Object.assign(state.quota, removedQuota);
      delete state.erasure_receipts[payload.request_id];
      throw failure('ROOM_ERASURE_UNAVAILABLE', 503);
    }
    try { return finish(receipt); } catch { throw failure('ROOM_ERASURE_UNAVAILABLE', 503); }
  }

  function recover() {
    prune();
    for (const receipt of Object.values(state.erasure_receipts)) if (receipt.status === 'pending') {
      try { finish(receipt); } catch { /* Preserve the receipt for the next authenticated retry. */ }
    }
  }

  return {execute, recover};
}
