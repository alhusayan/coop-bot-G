import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read = name => readFileSync(new URL('../frontend/source/'+name, import.meta.url),'utf8');
const topics = JSON.parse(read('discover-topics.json'));
const {routes} = JSON.parse(read('discover-options.json'));
const source = read('app-discover.js');
const build = runInNewContext('('+source.slice(source.indexOf('function buildDepartments('),
  source.indexOf('const departments=buildDepartments('))+')');
const departments = build(topics,routes);

test('one main grid, with each original category reachable exactly once',()=>{
  assert.equal(Object.keys(departments).length,21);
  const seen = new Set();
  function visit(branch){
    for(const lang of ['ar','en']){
      const names = Object.values(branch).map(item=>item[lang].trim().toLowerCase());
      assert.ok(names.every(Boolean));
      assert.equal(new Set(names).size,names.length,names.join(', '));
    }
    for(const item of Object.values(branch)){
      if(item.topic){
        assert.ok(!seen.has(item.topic),item.topic);
        seen.add(item.topic);
        let node={children:topics}, prefix='', route;
        for(const id of item.topic.split('.')){
          node=node.children[id];
          prefix=prefix?prefix+'.'+id:id;
          route=routes[prefix]||route;
        }
        assert.equal(item.query,node.query);
        assert.deepEqual(item.route,route);
      }else assert.ok(item.query && item.children);
      if(item.children)visit(item.children);
    }
  }
  visit(departments);
  for(const id of Object.keys(topics))assert.ok(seen.has(id),id);
});

test('shortcuts are replaced by the corresponding more detailed sections',()=>{
  const {electronics,home,kitchen,garden,fashion,beauty}=departments;
  assert.equal(electronics.children.audio.children.buds.children.wireless.topic,'audio.buds.wireless');
  assert.equal(home.children.furniture.children.sofa.topic,'sofa');
  assert.equal(fashion.children.bag.topic,'bag');
  assert.equal(beauty.children.perfume.topic,'perfume');
  assert.equal(home.children.furniture.children.outdoor,undefined);
  assert.ok(garden.children['patio-furniture'].children['patio-sets']);
  const coffee=kitchen.children.coffee.children;
  assert.equal(coffee.gear.children.grinder,undefined);
  assert.equal(coffee.grinders.children.manual.topic,'coffee.grinders.manual');
});

// The Marketplace now uses one store grid, with local cards before global ones.
function fixture(lang,pages,storage=new Map(),back=false,shared=new Map()){
  class Element{
    constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.style={};this.classList={add(){}}}
    setAttribute(key,value){this[key]=value}
    toggleAttribute(){}
    querySelector(tag){return this.children.find(n=>n.tag===tag)||null}
    addEventListener(){}
    cloneNode(){return new Element(this.tag)}
    insertAdjacentHTML(){}
    append(...nodes){for(const n of nodes){if(typeof n==='object')n.parent=this;this.children.push(n)}}
    insertBefore(child,target){this.children.splice(target?this.children.indexOf(target):this.children.length,0,child)}
    before(...nodes){for(const n of nodes)this.parent.insertBefore(n,this)}
    after(...nodes){this.parent.children.splice(this.parent.children.indexOf(this)+1,0,...nodes)}
    replaceChildren(...nodes){this.children=[];this.append(...nodes)}
    get childElementCount(){return this.children.length}
    getClientRects(){return []}
    contains(n){return this===n||this.children.some(child=>child.contains?.(n))}
  }
  const area=new Element('div'),window={addEventListener(){},performance:{getEntriesByType:()=>[{type:back?'back_forward':'navigate'}]}};
  const document={createElement:tag=>new Element(tag),addEventListener(){},
    getElementById:id=>id==='discover'?area:new Element('input')};
  const requests=[];
  async function fetch(url){
    const {pathname,searchParams}=new URL(url);
    if(pathname.endsWith('/intent'))return {ok:true,json:async()=>({query:searchParams.get('q')})};
    requests.push(url);
    const result=pages(pathname.endsWith('/browse'),searchParams.get('cursor'));
    return {ok:true,json:async()=>result};
  }
  const script=source.replace('/* FINDZIA_DISCOVER_TOPICS */ {}',()=>JSON.stringify(topics))
    .replace('/* FINDZIA_DISCOVER_OPTIONS */ {}',()=>read('discover-options.json'));
  runInNewContext(script,{window,document,Image:Element,fetch,URL,URLSearchParams,AbortController,AbortSignal,
    localStorage:{getItem:k=>shared.get(k),setItem:(k,v)=>shared.set(k,v)},
    sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},location:{search:'?branch=crafts'},
    matchMedia:()=>({matches:true}),setInterval(){},setTimeout:(fn,ms)=>ms===0?fn():undefined,clearTimeout(){}});
  const view=window.FindziaDiscover.show(lang,'SA','SAR');
  const results=area.children.find(x=>x.className==='discover-results');
  const shops=()=>results.children.find(x=>x.className==='discover-cards').children;
  const ads=()=>results.children.find(x=>x.tag==='section').children[1].children;
  const names=()=>shops().map(x=>new URL(x.children[0].href).pathname.slice(1));
  const rail=area.children.find(x=>x.className==='discover-topics');
  const welcome=area.children.find(x=>x.className==='market-welcome');
  return {view,requests,results,shops,ads,names,rail,welcome};
}
const tick=()=>new Promise(setImmediate);
const item=(id,scope,merchant=id,title=id)=>({id,scope,merchant,title,price:10,currency:'SAR',has_photo:true,kind:'product',
  url:'https://example.com/'+id,image:'https://example.com/photo.jpg'});

for(const lang of ['ar','en'])test('Instagram starts directly between the sell banner and categories in '+lang,()=>{
  const {welcome}=fixture(lang,()=>({items:[]}));
  const card=welcome.children.find(x=>x.className==='market-instagram');
  const classes=welcome.children.map(x=>x.className);
  assert.ok(classes.indexOf('market-spot')<classes.indexOf(card.className));
  assert.ok(classes.indexOf(card.className)<classes.indexOf('market-row-title'));
  assert.equal(card.href,'/sell?kind=bulk&import=instagram&from=market'+(lang==='ar'?'&lang=ar':''));
});

for(const lang of ['ar','en'])test('Department photos stay in place on late demand, return and reload in '+lang,async()=>{
  const pages=()=>({items:[]});
  const {view,rail}=fixture(lang,pages);
  const tiles=r=>r.children.filter(b=>b.className==='market-tile');
  const snapshot=r=>tiles(r).map(b=>[b.children[1].textContent,b.children[0].style.backgroundPosition]);
  const original=tiles(rail), initial=snapshot(rail);
  assert.equal(original.length,21);
  const check=()=>{
    assert.deepEqual(snapshot(rail),initial);
    tiles(rail).forEach((button,i)=>assert.equal(button,original[i]));
    assert.equal(rail.children.at(-1),view.shelf);
  };
  view.order(['crafts','electronics','appliances']);
  check();
  view.restore('crafts','','');
  await tick();
  view.order(['phones','auto','pets']);
  view.close();
  check();
  assert.deepEqual(snapshot(fixture(lang,pages).rail),initial);
  assert.deepEqual(initial.slice(0,6).map(row=>row[0]),
    ['fashion','beauty','sports','electronics','home','kitchen'].map(id=>departments[id][lang]));
});

for(const lang of ['ar','en'])test('Local precedes global and unknown across pages in '+lang,async()=>{
  const {view,names,requests,results,shops}=fixture(lang,(ads,cursor)=>ads?{items:[]}:cursor?
    {items:[item('other','unknown'),item('more'),item('near2','local')]}:
    {items:[item('international','global'),item('near','local'),item('other','unknown')],cursor:'next'});
  view.search('headphones',true);
  await tick();
  const first=names();
  assert.equal(first[0],'near');
  assert.deepEqual(first.slice(1).sort(),['international','other']);
  assert.equal(requests.length,2);
  await results.children.at(-1).onclick();
  assert.deepEqual(names(),['near','near2',...first.slice(1),'more']);
  for(const card of shops()){
    const [link,report]=card.children;
    assert.equal(link.target,'_blank');
    assert.equal(report.className,'store-actions');
    assert.equal(report.textContent,'');
  }
  assert.equal(requests.length,3);
});

test('Arts & Crafts rotates both first rows on a new visit, preserves them on back and appends without repeats',async()=>{
  const storage=new Map();
  const pages=(ads,cursor)=>({items:cursor?[item('0'),item('extra')]:Array.from({length:12},(_,i)=>item(String(i),'global','shop'+(i%2))),
    next:cursor?'':'more',cursor:cursor?'':'more'});
  async function visit(back){
    const f=fixture('en',pages,storage,back);
    f.view.restore('crafts','','');
    await tick();
    const ids=f.ads().map(a=>new URL(a.href).searchParams.get('id'));
    assert.equal(new Set(ids).size,12);
    const before=f.names();
    assert.equal(new Set(before).size,12);
    await f.results.children.at(-1).onclick();
    assert.deepEqual(f.names(),[...before,'extra']);
    return [ids,before];
  }
  const first=await visit(false);
  assert.deepEqual(await visit(true),first);
  let prev=first;
  for(let i=0;i<8;i++){
    const now=await visit(false);
    for(const group of [0,1])assert.ok(now[group].slice(0,2).every(id=>!prev[group].slice(0,2).includes(id)));
    prev=now;
  }
});

test('Saudi crafts cycles the entire lead pool across tabs and languages, keeping Back tab-specific',async()=>{
  const shared=new Map(), session=new Map();
  const items=Array.from({length:48},(_,i)=>item('kit'+i,'global','shop'+(i%2)));
  const pages=ads=>({items:ads?[]:items});
  const a=fixture('ar',pages,session,false,shared), b=fixture('en',pages,new Map(),false,shared);
  const read=async f=>{
    f.view.restore('crafts','','');
    await tick();
    return f.names();
  };
  const leads=new Set();
  let previous;
  for(let i=0;i<24;i++){
    const results=await read(i%2?b:a);
    assert.equal(new Set(results).size,48);
    if(previous)assert.ok(results.slice(0,6).every(id=>!previous.slice(0,6).includes(id)));
    for(const id of results.slice(0,2)){
      assert.ok(!leads.has(id),'repeated leader '+id+' on visit '+(i+1));
      leads.add(id);
    }
    if(i===1)assert.deepEqual(await read(fixture('ar',pages,session,true,shared)),previous);
    previous=results;
  }
  assert.equal(leads.size,48);
  const reopened=await read(fixture('ar',pages,new Map(),false,shared));
  assert.ok(reopened.slice(0,2).every(id=>!previous.slice(0,2).includes(id)));
  assert.ok(shared.size>0);
  assert.doesNotMatch(JSON.stringify([...shared]),/crafts|example.com|kit/);
});

test('Four distinct offers sharing one photo take one visual turn while all prices remain available',async()=>{
  const shared=new Map(), seen=new Set();
  const offers=Array.from({length:34},(_,i)=>({...item('listing'+i,'global','eBay'),
    image:'https://example.com/'+Math.max(3,i)+'.jpg?width='+(i+200),price:i+1}));
  for(let visit=0;visit<15;visit++){
    const f=fixture('ar',ads=>({items:ads?[]:offers}),new Map(),false,shared);
    f.view.restore('crafts','','');
    await tick();
    const images=f.names().map(name=>offers[Number(name.slice(7))].image.split('?')[0]);
    assert.equal(new Set(f.names()).size,34);
    assert.equal(new Set(images.slice(0,6)).size,6);
    for(const image of images.slice(0,2)){
      assert.ok(!seen.has(image));
      seen.add(image);
    }
  }
  assert.equal(seen.size,30);
});

test('Small categories rotate in memory when both storage APIs are blocked',async()=>{
  const blocked={get(){throw Error('disabled')},set(){throw Error('disabled')}};
  const {view,names}=fixture('ar',ads=>({items:ads?[]:[item('a'),item('b'),item('c'),item('d')]}),blocked,false,blocked);
  const pairs=[];
  for(let i=0;i<3;i++){
    view.restore('crafts','','');
    await tick();
    pairs.push(names().slice(0,2));
  }
  assert.equal(new Set([...pairs[0],...pairs[1]]).size,4);
  assert.deepEqual(pairs[2],pairs[0].reverse());
});

test('Repeat submit favors exact matches, rotates equally relevant offers and keeps the tail',async()=>{
  const matches=Array.from({length:7},(_,i)=>item('match'+i,'local','store'+i,'قلم حبر '+i));
  const {view,names}=fixture('ar',ads=>({items:ads?[]:[item('partial','local','a','حبر'),...matches,item('exact','local','b','قلم حبر')]}));
  let previous;
  for(let i=0;i<6;i++){
    view.search('قلم حبر',true);
    await tick();
    assert.equal(names()[0],'exact');
    assert.ok(names()[1].startsWith('match'));
    assert.notEqual(names()[1],previous);
    previous=names()[1];
    assert.equal(names().length,9);
  }
});

test('Two results swap positions even if session storage is unavailable',async()=>{
  const blocked={get(){throw Error('disabled')},set(){throw Error('disabled')}};
  const {view,names}=fixture('en',ads=>({items:ads?[]:[item('one'),item('two')]}),blocked);
  view.search('needle',true);await tick();
  const first=names();
  assert.equal(first.length,2);
  view.search('needle',false);await tick();
  assert.deepEqual(names(),first);
  view.search('needle',true);await tick();
  assert.deepEqual(names(),first.reverse());
});

test('Reranking deduplicates tracking URLs and keeps the original destination',async()=>{
  const first=item('same?utm_source=original');
  const items=[first,item('same?utm_source=copy'),item('fallback'),{...item('bad'),price:0}];
  const {view,shops}=fixture('en',ads=>({items:ads?[]:items}));
  view.search('craft',true);await tick();
  assert.deepEqual(shops().map(x=>x.children[0].href).sort(),[items[2].url,first.url]);
});
