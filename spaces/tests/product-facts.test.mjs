import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {productFacts,listedDimensions,syncProductFacts} from '../public/product-facts.js';

test('literal store measurements retain their stated units and do not consume pack counts or pixels',()=>{
 assert.equal(listedDimensions('Cotton Polyfill Insert 13 in. L x 20 in. W Taupe'),'13 in. L x 20 in. W');
 assert.equal(listedDimensions('Cotton Polyfill Insert 13 in L x 20 in W Taupe'),'13 in L x 20 in W');
 assert.equal(listedDimensions('غطاء وسادة 45 × 45cm بيج'),'45 × 45cm');
 assert.equal(listedDimensions('2 x 3 pcs, photo 800 x 600px, 13 ml x 20 ml'),'');
 assert.equal(productFacts({raw_title:'Pillow 45 x 45 cm'}).find(x=>x.label==='Dimensions').value,'45 x 45 cm');
});

test('only offer evidence is used; dimensions retain their axes and units',()=>{
 const row={title:'Oak veneer console, beige',card_attributes:[{name:'color',value:'Beige'},{name:'width',value:'120 cm'},{name:'height',value:'65 cm'},{name:'material',value:'Oak veneer'}],key_specs:[{kind:'material',value:'Solid oak',source:'candidate_title'},{kind:'depth',value:'45 cm',source:'visual_inference'}],card_candidate_profile:{material:'Solid oak',dimensions:'150 x 50 cm',colors:['Beige','red']},image:{width:800,height:600},card_brand:'Example'};
 const original=JSON.stringify(row),facts=productFacts(row);
 assert.equal(facts.find(x=>x.label==='Material').value,'Oak veneer');
 assert.deepEqual(facts.filter(x=>['Width','Height'].includes(x.label)),[{label:'Width',value:'120 cm'},{label:'Height',value:'65 cm'}]);
 assert.ok(!facts.some(x=>/45|150|800|600|red/.test(x.value)));
 assert.equal(facts.find(x=>x.label==='Brand').value,'Example');
 assert.equal(JSON.stringify(row),original,'display adapter must leave native result data intact');
 assert.deepEqual(productFacts({}),[{label:'Colour',value:''},{label:'Material',value:''},{label:'Dimensions',value:''}]);
});

test('candidate metadata needs literal listing evidence and unknown values stay unknown',()=>{
 const row={raw_title:'Performance fabric chair, olive',card_candidate_profile:{material:'Performance fabric',colors:['olive'],dimensions:'90 cm'},key_specs:[{kind:'finish',value:'unknown',source:'structured'}]};
 assert.equal(productFacts(row).find(x=>x.label==='Material').value,'Performance fabric');
 assert.equal(productFacts(row).find(x=>x.label==='Colour').value,'olive');
 assert.equal(productFacts(row).find(x=>x.label==='Dimensions').value,'');
});

test('room cards keep the info action and show no inline specifications or duplicate names',()=>{
 const {document}=parseHTML('<section><div data-results-body><article class="fz-card-shell"><a class="fz-tile" href="https://shop.test/item"><div class="fz-tile-body"><div class="fz-tile-price">95.000 KWD</div><div class="fz-store-row">Shop</div></div></a><button data-save-product></button><details class="fz-offer-details"><summary data-evaluate>Info</summary></details></article></div></section>');
 const root=document.querySelector('section'),row={url:'https://shop.test/item',title:'<img src=x onerror=alert(1)>',card_attributes:[{name:'material',value:'Oak'}]};
 const info=root.querySelector('[data-evaluate]'),body=root.querySelector('.fz-tile-body');
 syncProductFacts(root,[row]);
 const name=root.querySelector('.spaces-product-name');
 syncProductFacts(root,[row]);
 assert.equal(root.querySelector('.spaces-product-name'),name);
 assert.equal(name.textContent,row.title);
 assert.equal(root.querySelector('img,script'),null);
 const title=document.createElement('div');title.className='fz-app-title';title.textContent='كرسي';body.prepend(title);
 syncProductFacts(root,[row]);
 assert.equal(root.querySelector('.spaces-product-name'),null);
 assert.equal(root.querySelector('.fz-app-title'),title);
 assert.equal(root.querySelectorAll('details').length,1);
 assert.equal(root.querySelector('[data-evaluate]'),info);
 assert.equal(root.querySelector('a summary'),null);
 assert.equal(root.querySelector('dl,.fz-card-specs,.spaces-product-source'),null);
 assert.doesNotMatch(root.textContent,/Oak|Reading store details/);
 assert.equal(root.querySelector('.fz-tile-price').textContent,'95.000 KWD');
 assert.equal(root.querySelector('.fz-store-row').textContent,'Shop');
 assert.ok(root.querySelector('[data-save-product]'));
 title.remove();syncProductFacts(root,[row]);
 assert.equal(root.querySelectorAll('.spaces-product-name').length,1);
 syncProductFacts(root,[]);
 assert.equal(root.querySelector('.spaces-product-name'),null);
 assert.equal(root.querySelector('[data-evaluate]'),info);
});
