import test from 'node:test';
import assert from 'node:assert/strict';
import {readPlan,free,findStart,samplePlan,distance,furnish,canPlace,footprint} from '../source/tour/plan.js';
import {transformSpace} from '../spaces-proxy.mjs';

test('generated floor plan preserves the drawn door opening and a walkable start',()=>{
 const width=250,height=180,data=new Uint8ClampedArray(width*height*4).fill(255);
 function stroke(x,z,w,h){
  for(let b=z;b<z+h;b++)for(let a=x;a<x+w;a++)data.fill(0,(b*width+a)*4,(b*width+a)*4+3);
 }
 stroke(5,5,240,3);stroke(5,168,240,3);stroke(5,5,3,166);stroke(242,5,3,166);
 stroke(118,5,3,70);stroke(118,103,3,68);
 const scale=.035,plan=readPlan({width,height,data}, scale);
 assert.equal(plan.w,8.75);assert.equal(plan.items.length,0);
 assert.throws(()=>readPlan({width,height,data}));
 assert.ok(plan.walls.length>=6);
 assert.ok(free(plan,...plan.start));
 assert.ok(plan.walls.some(line=>distance(119*scale,56*scale,line)<.1));
 assert.ok(plan.walls.every(line=>distance(119*scale,90*scale,line)>.4));
});
test('empty drawing gives an editable empty plan without made-up walls or furnishings',()=>{
 const plan=readPlan({width:64,height:50,data:new Uint8ClampedArray(64*50*4).fill(255)},.04);
 assert.equal(plan.walls.length,0);assert.equal(plan.items.length,0);
});
test('walkable start avoids drawn furniture, walls and canvas boundaries',()=>{
 const plan=samplePlan();assert.ok(free(plan,...findStart(plan)));
 assert.equal(free(plan,2,1.2),false);assert.equal(free(plan,-.1,2),false);
 assert.equal(free(plan,5.8,3),false);assert.ok(free(plan,5.8,4.2));
});
test('only the first design upload action gets a top-level walkthrough entry',()=>{
 const photo='<button data-action="add-photo"><span>Add a photo</span></button>',html='<head></head>'+photo+photo;
 const result=transformSpace('/space/',html,{});
 assert.equal(result.split('href="/floor-plan"').length,2);assert.match(result,/target="_top"/);
 assert.doesNotMatch(transformSpace('/account',html,{}),/floor-plan/);
});

import {dimension,referenceScale} from '../source/tour/measurement.js';
test('calibration uses the annotated value, units and distance between endpoints',()=>{
 assert.equal(referenceScale([20,30],[320,30],'٤٥٠٠','mm'),.015);
 assert.equal(referenceScale([0,0],[0,150],'٤٫٥','m'),.03);
 assert.equal(referenceScale([0,0],[0,150],'4.5',''),null);
 assert.equal(referenceScale([11,15],[12,15],'5','m'),null);
 assert.equal(dimension('1.25 m 4.20 m'),null);
 assert.deepEqual(dimension('۴۲۰ سم'),{value:'420',unit:'cm'});
 assert.deepEqual(dimension('4500'),{value:'4500',unit:''});
});

test('suggested pieces keep their footprints inside the walls and clear of each other',()=>{
 const plan=samplePlan();plan.items=[];furnish(plan);
 assert.ok(plan.items.some(i=>i.kind==='sofa'));assert.ok(plan.items.some(i=>i.kind==='table'));
 for(const item of plan.items){
  assert.ok(canPlace({...plan,items:plan.items.filter(i=>i!==item)},item.kind,item.x,item.z,item.angle));
  assert.equal(free(plan,item.x,item.z),false);
 }
 assert.ok(free(plan,...plan.start));
 assert.deepEqual(footprint({kind:'bed',angle:Math.PI/2}),[2,1.6]);
});
