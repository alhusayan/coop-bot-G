import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {planKind} from '../public/floor-plan.js';

test('the file picker allows unregistered CAD types and photo controls remain image-only',()=>{
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const plan=html.match(/<input[^>]*id="plan-input"[^>]*>/)?.[0];
 assert.ok(plan);assert.doesNotMatch(plan,/\baccept\s*=/);
 assert.match(html,/<input[^>]*id="camera-input"[^>]*accept="image\/\*"/);
});
test('inspect the actual file before upload, including an unknown or misleading iOS type',async()=>{
 for(const type of ['','application/octet-stream','image/vnd.dwg','application/acad']){
  assert.equal(await planKind(new File(['AC1032\0'],'Drawing -D1.dwg',{type})),'drawing');
 }
 assert.equal(await planKind(new File(['0\nSECTION\n'],'A.DXF')),'drawing');
 assert.equal(await planKind(new File(['%PDF-1.7'],'A.pdf')),'drawing');
 assert.equal(await planKind(new File([new Uint8Array([255,216,255])],'A')),'image/jpeg');
 assert.equal(await planKind(new File(['PK\x03\x04'],'not-a-plan.dwg',{type:'application/acad'})),'');
 assert.equal(await planKind(new File([],'empty.dwg')),'');
});
