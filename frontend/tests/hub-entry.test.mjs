import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const suite=read('./hub.test.mjs');
const fixtureCode=suite.slice(suite.indexOf('function hubFixture('),suite.indexOf("test('open, close, reopen"));
const hubFixture=vm.runInNewContext(fixtureCode+';hubFixture',{vm,read,URL});

test('Design reveals interactive controls once, without waiting for the account',()=>{
 const f=hubFixture('https://findzia.com/?project=space'),frame=f.frames[0],motions=[];
 frame.animate=(frames,options)=>motions.push({frames,options});
 assert.equal(frame.dataset.surface,'pending');assert.equal(f.node('#layer-status').hidden,false);
 const message=type=>f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type}});
 message('surface-ready');assert.equal(frame.dataset.surface,'ready');assert.equal(motions.length,1);
 assert.equal(f.node('#layer-status').hidden,true);assert.equal(motions[0].options.duration,240);
 assert.equal(f.html.style['--hub-height'],'560px');
 message('ready');frame.fire('load');assert.equal(motions.length,1,'account and load do not restart the entrance');
 f.node('#close-layer').fire('click');f.openSection('space');
 assert.equal(f.frames.length,3);assert.equal(frame.removed,true);assert.equal(motions.length,1);
 assert.equal(f.frames.at(-1).dataset.surface,'pending');
});

test('late readiness from a hidden Design cannot reveal the new section',()=>{
 const f=hubFixture('https://findzia.com/?project=space'),space=f.frames[0];
 f.groups['[data-experience]'].find(x=>x.dataset.experience==='services').fire('click');
 const services=f.frames.at(-1);
 f.listeners.message({origin:'https://findzia.com',source:space.contentWindow,data:{findziaHub:true,type:'surface-ready'}});
 assert.equal(services.dataset.surface,'pending');assert.equal(f.node('#layer-status').hidden,false);
 services.fire('load');assert.equal(services.dataset.surface,'ready');
});

test('Space announcement goes straight to the design surface and never becomes a menu tab',()=>{
 const html=read('../source/findzia-hub.html');
 assert.ok(html.indexOf('id="space-strip"')>0&&html.indexOf('id="space-strip"')<html.indexOf('id="home-link"'));
 assert.match(html,/<a id="space-intro" href="\/\?project=space">/);
 assert.doesNotMatch(html,/data-(?:go|experience)="space"/);
 const f=hubFixture('https://findzia.com/?q=chair&utm_source=instagram',{'findzia-lang':'en'});
 assert.equal(f.node('#space-strip').hidden,false);
 assert.equal(f.node('#space-intro-lead').textContent,'Introducing');
 assert.equal(f.node('#space-try-label').textContent,'Try it');
 f.node('#space-intro').fire('click',{ctrlKey:true});
 assert.equal(f.frames.length,1);
 f.node('#space-intro').fire('click');
 assert.equal(f.html.dataset.activeProject,'space');
 assert.equal(f.node('#experience-nav').hidden,true);
 assert.ok(f.marketLinks.every(link=>link.hidden));
 assert.equal(f.location.searchParams.get('utm_source'),'instagram');
 assert.equal(f.location.searchParams.has('q'),false);
 assert.equal(new URL(f.frames.at(-1).src).pathname,'/space');
 assert.equal(f.node('#space-strip').hidden,true);
 f.node('#close-layer').fire('click');
 assert.equal(f.node('#experience-nav').hidden,false);
 assert.ok(f.marketLinks.every(link=>!link.hidden));
 assert.equal(f.node('#space-strip').hidden,false);
});

test('Space announcement follows the language, landing and dismissal state',()=>{
 const f=hubFixture('https://findzia.com/?project=services',{'findzia-lang':'ar'});
 const strip=f.node('#space-strip');
 const update=data=>f.listeners.message({origin:f.location.origin,source:f.frames[0].contentWindow,data:{findziaHub:true,type:'header-state',...data}});
 assert.equal(strip.hidden,false);
 assert.equal(f.node('#space-intro-lead').textContent,'اكتشف');
 assert.equal(f.node('#space-try-label').textContent,'جرّبه');
 update({landing:false});assert.equal(strip.hidden,true);
 update({landing:true,overlay:true});assert.equal(strip.hidden,true);
 update({overlay:false});assert.equal(strip.hidden,false);
 f.node('#dismiss-space-strip').fire('click');
 assert.equal(strip.hidden,true);assert.equal(f.frames.length,1);
 f.openSection('shop');assert.equal(strip.hidden,true);
 assert.equal(hubFixture('https://findzia.com/?project=space').node('#space-strip').hidden,true);
 assert.equal(hubFixture('https://findzia.com/?project=account').node('#space-strip').hidden,true);
});
