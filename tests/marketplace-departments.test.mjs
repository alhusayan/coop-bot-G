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

for(const lang of ['ar','en'])test('Marketplace groups unlocated stores under Global across pages in '+lang,async()=>{
  class Element{
    constructor(tag){this.tag=tag;this.children=[];this.dataset={}}
    setAttribute(key,value){this[key]=value}
    toggleAttribute(){}
    querySelector(){return null}
    append(...nodes){this.children.push(...nodes)}
    replaceChildren(...nodes){this.children=nodes}
    get childElementCount(){return this.children.length}
    getClientRects(){return []}
  }
  const area=new Element('div'),window={addEventListener(){}};
  const document={createElement:tag=>new Element(tag),addEventListener(){},
    getElementById:id=>id==='discover'?area:new Element('input')};
  const item=(id,scope)=>({scope,merchant:id,title:id,price:10,currency:'KWD',
    url:'https://example.com/'+id,image:'https://example.com/photo.jpg'});
  const requests=[];
  async function fetch(url){
    requests.push(url);
    const {pathname,searchParams}=new URL(url);
    const result=pathname.endsWith('/browse')?{items:[]}:
      searchParams.get('cursor')?{items:[item('other','unknown'),item('more')]}:
      {items:[item('near','local'),item('international','global'),item('other','unknown')],cursor:'next'};
    return {ok:true,json:async()=>result};
  }
  const script=source.replace('/* FINDZIA_DISCOVER_TOPICS */ {}',()=>JSON.stringify(topics))
    .replace('/* FINDZIA_DISCOVER_OPTIONS */ {}',()=>read('discover-options.json'));
  runInNewContext(script,{window,document,Image:Element,fetch,URL,URLSearchParams,AbortController,AbortSignal,
    setInterval(){},setTimeout:(fn,ms)=>ms===0?fn():undefined,clearTimeout(){}});
  window.FindziaDiscover.show(lang,'KW','KWD').search('headphones');
  await new Promise(setImmediate);
  const results=area.children.find(x=>x.className==='discover-results');
  const visible=()=>results.children.filter(x=>x.tag==='section'&&!x.hidden);
  const names=()=>visible().map(x=>x.children[0].textContent);
  const choose=id=>results.children[0].children.find(x=>x.dataset.scope===id).onclick();
  const local=lang==='ar'?'متاجر محلية':'Local stores';
  const global=lang==='ar'?'متاجر عالمية':'International stores';
  assert.deepEqual(names(),[local,global]);
  choose('local');assert.deepEqual(names(),[local]);
  choose('global');assert.deepEqual(names(),[global]);
  assert.equal(requests.length,2);
  await results.children.at(-1).onclick();
  assert.deepEqual(names(),[global]);
  const cards=visible()[0].children.find(x=>x.className==='discover-cards').children;
  assert.deepEqual(cards.map(x=>x.children[0].href),['international','other','more'].map(id=>'https://example.com/'+id));
  for(const card of cards){
    const [link,report]=card.children;
    assert.equal(link.target,'_blank');
    assert.equal(report.className,'store-actions');
    assert.equal(report.textContent,'');
  }
  choose('all');assert.deepEqual(names(),[local,global]);
  assert.equal(requests.length,3);
});
