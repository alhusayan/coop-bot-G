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
