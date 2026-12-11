import test from 'node:test';
import assert from 'node:assert/strict';
import {readPlan,free,findStart,samplePlan,distance} from '../source/tour/plan.js';
import {transformSpace} from '../spaces-proxy.mjs';

test('generated floor plan preserves the drawn door opening and a walkable start',()=>{
 const width=250,height=180,data=new Uint8ClampedArray(width*height*4).fill(255);
 function stroke(x,z,w,h){
  for(let b=z;b<z+h;b++)for(let a=x;a<x+w;a++)data.fill(0,(b*width+a)*4,(b*width+a)*4+3);
 }
 stroke(5,5,240,3);stroke(5,168,240,3);stroke(5,5,3,166);stroke(242,5,3,166);
 stroke(118,5,3,70);stroke(118,103,3,68);
 const plan=readPlan({width,height,data}),scale=12/width;
 assert.ok(plan.walls.length>=6);
 assert.ok(free(plan,...plan.start));
 assert.ok(plan.walls.some(line=>distance(119*scale,56*scale,line)<.1));
 assert.ok(plan.walls.every(line=>distance(119*scale,90*scale,line)>.4));
});
test('empty drawing gives an editable empty plan without made-up walls or furnishings',()=>{
 const plan=readPlan({width:64,height:50,data:new Uint8ClampedArray(64*50*4).fill(255)});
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
