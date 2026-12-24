import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

test('Inbox counters sync across the menu and header and never survive account changes',async()=>{
 const source=readFileSync(new URL('../source/app-discover.js',import.meta.url),'utf8');
 const links=['header-inbox','classic-inbox','menu-messages'].map(id=>({
  id,count:{},querySelector(key){return key==='.mail-count'?this.count:null},
  setAttribute(key,value){this[key]=value}
 }));
 let token='first',resolve;
 const context={api:'/api/listings',document:{documentElement:{lang:'ar'}},AbortSignal,
  $:id=>links.find(link=>link.id===id),
  sessionStorage:{getItem:()=>JSON.stringify({expires_at:Date.now()/1000+3600,access_token:token})},
  fetch:()=>new Promise(done=>{resolve=count=>done({ok:true,json:async()=>({count})})})};
 runInNewContext(source.slice(source.indexOf("let last='',checked=0,work=0"),source.indexOf('window.FindziaDiscover=')),context);
 const initial=context.badge();resolve(106);await initial;
 for(const link of links){
  assert.equal(link.count.textContent,'99+');
  assert.match(link['aria-label'],/رسائلي.*106/);
 }
 token='second';
 const pending=context.badge();
 assert.ok(links.every(link=>link.count.hidden));
 token='';await context.badge();resolve(7);await pending;
 assert.ok(links.every(link=>link.count.hidden && link.count.textContent===''));
});
