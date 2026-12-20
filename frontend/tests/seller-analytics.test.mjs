import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../source/findzia-listings.js',import.meta.url),'utf8');
const code=source.slice(source.indexOf('function sellerAnalytics()'),source.indexOf('const sellerStats='));
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(path,{referrer='',nav='navigate',storage=new Map(),config='G-TEST123',internal=false}={}){
 const location=new URL(path,'https://findzia.com');
 const scripts=[], window={},requests=[];
 const env={location,params:location.searchParams,paused:false,language:'ar',window,URL,URLSearchParams,AbortSignal,
  document:{referrer,createElement:()=>({}),head:{appendChild:e=>scripts.push(e.src)}},
  performance:{getEntriesByType:()=>[{type:nav}]},navigator:{userAgent:''},
  localStorage:{getItem:()=>internal?'1':null,setItem(){}},
  sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  fetch:async path=>{requests.push(path);return {ok:true,json:()=>({measurement_id:config})};}};
 const stats=vm.runInNewContext(code+';sellerAnalytics()',env);
 const data=()=>Array.from(window.dataLayer||[],e=>Array.from(e));
 const events=()=>data().filter(e=>e[0]==='event');
 return {stats,requests,location,scripts,data,events,names:()=>events().map(e=>e[1])};
}
test('bulk success counts one submission and only new products, including delayed partial retries',async()=>{
 const f=fixture('/sell?kind=bulk&utm_source=ig&utm_medium=paid_social&utm_campaign=findzia_sellers_gcc&fbclid=secret&phone=secret');
 const ad={state:'queued',is_new:true,id:'secret',title:'secret',phone:'secret'};
 f.stats.received(ad,'bulk');
 await settle();
 f.stats.received(ad,'bulk');
 f.stats.received({...ad,id:'another',is_new:false},'bulk');
 f.stats.received({...ad,id:'retry',state:'rejected'},'bulk');
 f.stats.received({...ad,id:'retry',state:'approved'},'bulk');
 assert.deepEqual(f.names(),['page_view','fz_seller_visit','fz_listing_submit','fz_product_received','fz_product_received']);
 assert.equal(f.scripts.length,1);
 assert.equal(f.events()[0][2].campaign_medium,'paid_social');
 assert.equal(f.events()[0][2].campaign_name,'findzia_sellers_gcc');
 assert.doesNotMatch(JSON.stringify(f.data()),/secret|retry|another|fbclid/);
});
test('Meta traffic is not assumed paid, and login returns do not create another visit',async()=>{
 const storage=new Map();
 const f=fixture('/sell?kind=bulk&fbclid=secret',{storage,referrer:'https://l.instagram.com/path?secret'});
 await settle();
 assert.equal(f.events()[0][2].campaign_medium,'social');
 const callback=fixture('/sell?kind=bulk#findzia-login=secret',{storage});
 assert.equal(callback.requests.length,0);
 callback.location.hash='';
 callback.stats.resume();callback.stats.resume();
 await settle();
 assert.deepEqual(callback.names(),[]);
 callback.stats.received({id:'secret',state:'queued',is_new:true},'bulk');
 assert.equal(callback.events()[0][2].campaign_source,'instagram');
 assert.doesNotMatch(JSON.stringify(callback.data()),/secret/);
});
test('reload, internal navigation and single services',async()=>{
 for(const options of [{nav:'reload'},{referrer:'https://findzia.com/sell'}]){
  const f=fixture('/sell?kind=service',options);
  await settle();
  f.stats.received({id:'a',state:'queued',is_new:true},'service');
  assert.deepEqual(f.names(),['page_view','fz_listing_submit','fz_service_received']);
 }
});
test('private screens, tests and unavailable analytics do not send seller events',async()=>{
 for(const path of ['/listing','/sell?view=verify','/sell?view=mine','/sell?view=messages','/sell?id=secret']){
  assert.deepEqual(fixture(path).requests,[]);
 }
 assert.deepEqual(fixture('/sell',{internal:true}).requests,[]);
 const f=fixture('/sell',{config:''});
 await settle();
 f.stats.received({id:'a',state:'queued',is_new:true},'product');
 assert.deepEqual(f.scripts,[]);assert.deepEqual(f.data(),[]);
});
