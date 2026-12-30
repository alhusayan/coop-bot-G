import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {planPreview,analyzePlan,designPlanPrompt,verifyPlan} from '../floor-plan.mjs';
const file=(raw,headers={})=>Object.assign(Readable.from([Buffer.from(raw)]),{headers});
test('reject non-drawings, oversized uploads and invalid pages before parsing',async()=>{
 await assert.rejects(planPreview(file('wrong format')), {status:422});
 await assert.rejects(planPreview(file('x',{'content-length':22*1024*1024})),{status:413});
 await assert.rejects(planPreview(file('x'),0),{status:422});
});
test('parse a DXF using the actual child process and return a JPEG only',async()=>{
 let raw='0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1015\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n';
 for(const [n,[x,y,u,v]] of [[0,0,8,0],[8,0,8,5],[8,5,0,5],[0,5,0,0],[4,0,4,3]].entries()){
  raw+=['0','LINE',5,100+n,100,'AcDbEntity',8,0,100,'AcDbLine',10,x,20,y,30,0,11,u,21,v,31,0,''].join('\n');
 }
 const data=await planPreview(file(raw+'0\nENDSEC\n0\nEOF\n'));
 assert.equal(data.pages,1);assert.match(data.image,/^data:image\/jpeg;base64,\/9j\//);
 assert.deepEqual(Object.keys(data).sort(),['image','pages']);
});
test('honor the brief, keep geometry by default, and check candidate floor plans',async()=>{
 const photo={inlineData:{data:'test'}},after={inlineData:{data:'test2'}},request='٦ مكاتب بفواصل واستقبال عند المدخل';
 const judge=async ([prompt,img])=>{
  assert.equal(img,photo);assert.ok(prompt.text.includes(request));
  return {is_floor_plan:true,fixed:['stairwell'],zones:['6 desks','reception']};
 };
 const ctx=await analyzePlan(photo,{judge,request});
 const prompt=designPlanPrompt(ctx,{market:'KW'},'oak','KWD');
 for(const key of [request,'stairwell','6 desks','Keep all existing walls','orthographic'])assert.ok(prompt.includes(key));
 const newCtx=await analyzePlan(photo,{judge,request,layout:'replan'});
 assert.match(designPlanPrompt(newCtx,{market:'KW'},'oak','KWD'),/reversible non-structural partitions/);
 for(const site_preserved of [false,true]){
  const check=await verifyPlan(photo,after,ctx,{judge:async ([,a,b])=>{
   assert.equal(a,photo);assert.equal(b,after);
   return {meets_brief:true,furnished_plan:true,site_preserved};
  }});
  assert.equal(check.ok,site_preserved);
 }
 await assert.rejects(analyzePlan(photo,{judge:async()=>({is_floor_plan:false})}),/PLAN_UNCLEAR/);
});

import {discussPlan} from '../floor-plan.mjs';
import {sheetAreas} from '../public/floor-plan.js';
import {loadImage,createCanvas} from '@napi-rs/canvas';
test('detect a strip of framed CAD layouts and repaint one from original vectors',async()=>{
 let raw='0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1015\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n',n=0;
 for(let i=0;i<6;i++){
  const x=i*22;
  for(const [a,b,c,d] of [[0,0,22,0],[22,0,22,10],[22,10,0,10],[0,10,0,0],[20,0,20,10],[3,2,16,2],[3,2,3,8],[3,8,16,8],[16,8,16,2],[10,8,10,4]]){
   raw+=['0','LINE',5,100+n++,100,'AcDbEntity',8,0,100,'AcDbLine',10,x+a,20,b,30,0,11,x+c,21,d,31,0,''].join('\n');
  }
 }
 raw+='0\nENDSEC\n0\nEOF\n';
 const decode=async area=>loadImage(Buffer.from((await planPreview(file(raw),1,area)).image.split(',')[1],'base64'));
 const image=await decode(),{width,height}=image,c=createCanvas(width,height).getContext('2d');
 c.drawImage(image,0,0);
 const parts=sheetAreas(c.getImageData(0,0,width,height).data,width,height);
 assert.equal(parts.length,6);
 const {left,top,w,h}=parts[3],selected=await decode([left,top,w,h].map(x=>x.toFixed(8)).join(','));
 assert.ok(selected.height>1000&&selected.width>2100);
 for(const invalid of ['-1,0,1,1','0,0,0,0','nope','1,0,1,1'])await assert.rejects(planPreview(file(raw),1,invalid),{status:422});
});
test('preserve long conversations and let clients change layout naturally',async()=>{
 const request='أبي مكتبين للمديرين. '.repeat(35)+'\nOffice: قريبين؟\nClient: إي، قسمهم بفاصل زجاج.';
 const {reply}=await discussPlan({request},async ([part])=>{
  assert.match(part.text,/بفاصل زجاج/);return {reply:'نحط فاصل زجاج بينهم.'};
 });
 assert.match(reply,/فاصل/);
 let calls=0;
 const ctx=await analyzePlan({}, {request,layout:'auto',judge:async ([p])=>{
  assert.match(p.text,/بفاصل زجاج/);
  return ++calls===1?{is_floor_plan:false}:{is_floor_plan:true,layout:'replan',fixed:['core'],zones:['offices']};
 }});
 assert.equal(calls,2);assert.equal(ctx.layout,'replan');assert.match(ctx.request,/بفاصل زجاج/);
 await assert.rejects(discussPlan({request:'x'.repeat(8001)}),{status:400});
});

import {mapPlanRooms,interiorImage} from '../floor-plan.mjs';
test('map each furnished variant and ground the eye-level view in its crop and full plan',async()=>{
 const room={en:'Office',ar:'مكتب',box:[60,100,450,500],detail:'two chairs facing desk'};
 const plan={inlineData:{data:'plan'}},crop={inlineData:{data:'zoom'}};
 const rooms=await mapPlanRooms(plan,async ([,p])=>{
  assert.equal(p,plan);
  return {rooms:[room,{...room,box:[60,102,450,500]},{...room,box:[100,400,10,10]},{...room,box:[60,520,450,920]}]};
 });
 assert.equal(rooms.length,2);
 await assert.rejects(mapPlanRooms(plan,async()=>({rooms:[]})),/NO_ROOMS/);
 await interiorImage(crop,plan,rooms[0],async ([prompt,a,b],opts)=>{
  assert.equal(a,crop);assert.equal(b,plan);assert.ok(opts.image);
  assert.match(prompt.text,/eye-level/);assert.match(prompt.text,/two chairs/);
 });
});
