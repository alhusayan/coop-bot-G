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

test('stream updates and locale changes render safely without duplicate nodes or modifying the native price',()=>{
 const {document}=parseHTML('<section><div data-results-body><div class="fz-card-shell"><a class="fz-tile" href="https://shop.test/item"><div class="fz-tile-media"></div><div class="fz-tile-body"><div class="fz-tile-price">95.000 KWD</div><div class="fz-store-row">Shop</div></div></a><button data-save-product="https://shop.test/item"></button></div></div></section>');
 const root=document.querySelector('section'),row={url:'https://shop.test/item',title:'<img src=x onerror=alert(1)>',card_attributes:[{name:'material',value:'<script>bad()</script>'}]};
 syncProductFacts(root,[row]);const list=root.querySelector('dl');syncProductFacts(root,[row]);
 assert.equal(root.querySelector('dl'),list,'mutation observers must settle when data is unchanged');
 assert.equal(root.querySelectorAll('.spaces-product-name').length,1);
 assert.equal(root.querySelector('.spaces-product-name').textContent,row.title);
 assert.equal(root.querySelectorAll('img,script').length,0);
 assert.equal(root.querySelector('.fz-tile-price').textContent,'95.000 KWD');
 const lang={Colour:'اللون',Material:'الخامة',Dimensions:'المقاسات','Not listed':'غير مذكور'};
 syncProductFacts(root,[row],key=>lang[key]||key);
 assert.equal(root.querySelectorAll('dl>div').length,1,'missing fields must not add placeholder clutter');
 assert.match(root.querySelector('dl').textContent,/الخامة/);
 row.card_attributes.push({name:'color',value:'Beige'});syncProductFacts(root,[row]);
 assert.match(root.querySelector('dl').textContent,/ColourBeige/);
 assert.equal(root.querySelectorAll('dl').length,1);
 const panel=root.querySelector('details.spaces-card-specs');
 assert.equal(panel.hasAttribute('open'),false);
 assert.equal(panel.parentElement,root.querySelector('.fz-card-shell'));
 assert.equal(panel.querySelector('dl'),root.querySelector('dl'));
 assert.equal(root.querySelector('a summary'),null,'the disclosure cannot open the merchant link');
 assert.equal(root.querySelector('a .fz-store-row').textContent,'Shop');
});

test('each card expands independently, preserves focusable controls on updates and resets on replacement',()=>{
 const card=id=>'<article class="fz-card-shell"><a class="fz-tile" href="https://shop.test/'+id+'"><div class="fz-tile-body"><div class="fz-app-title">Title '+id+'</div></div></a><details class="fz-offer-details"><summary data-evaluate>Info</summary></details></article>';
 const {document}=parseHTML('<section><div data-results-body>'+card(1)+card(2)+'</div></section>');
 const root=document.querySelector('section'),rows=[1,2].map(id=>({url:'https://shop.test/'+id,title:'Title '+id}));
 const pages=new Map(),loader={peek:url=>pages.get(url)};
 syncProductFacts(root,rows,x=>x,loader);
 const [one,two]=root.querySelectorAll('.spaces-card-specs');
 assert.equal(root.querySelectorAll('.spaces-product-name').length,0);
 assert.equal(one.hasAttribute('open'),false);
 assert.equal(two.hasAttribute('open'),false);
 const toggle=one.querySelector('summary');
 assert.equal(toggle.textContent,'Details');
 assert.ok(one.querySelector('.spaces-product-source'));
 one.setAttribute('open','');
 pages.set(rows[0].url,{status:'ready',facts:[{kind:'material',label:'Material',value:'Oak'}]});
 syncProductFacts(root,rows,key=>({Details:'التفاصيل',Material:'الخامة'}[key]||key),loader);
 assert.equal(root.querySelector('.spaces-card-specs summary'),toggle);
 assert.equal(toggle.textContent,'التفاصيل');
 assert.equal(one.hasAttribute('open'),true);
 assert.equal(two.hasAttribute('open'),false);
 assert.match(one.querySelector('dl').textContent,/الخامةOak/);
 assert.equal(one.querySelector('.spaces-product-source'),null);
 assert.equal(root.querySelectorAll('[data-evaluate]').length,2);
 pages.set(rows[1].url,{status:'empty',facts:[]});
 syncProductFacts(root,rows,x=>x,loader);
 assert.equal(root.querySelectorAll('.spaces-card-specs').length,1);
 rows[0].url='https://shop.test/replacement';
 root.querySelector('a').setAttribute('href',rows[0].url);
 syncProductFacts(root,rows,x=>x,loader);
 assert.equal(root.querySelector('.spaces-card-specs').hasAttribute('open'),false);
 syncProductFacts(root,[]);
 assert.equal(root.querySelector('.spaces-card-specs'),null);
 assert.equal(root.querySelectorAll('.fz-offer-details').length,2);
});
