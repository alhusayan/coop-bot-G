import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {savedServiceArea,normalizeServiceArea,serviceResults,serviceWhatsApp,serviceInstagram} from '../source/findzia-services-state.js';
const source=readFileSync(new URL('../source/findzia-services.js',import.meta.url),'utf8');
const section=(from,to)=>source.slice(source.indexOf(from),source.indexOf(to,source.indexOf(from)));
function fixture(){
 const nodes=new Map();
 class Element{
  constructor(){this.value='';this.textContent='';this.dataset={};this.attrs={};this.children=[];this.hidden=false;this.events={};this.valid=true;}
  setAttribute(k,v){this.attrs[k]=v}removeAttribute(k){delete this.attrs[k]}
  append(...items){this.children.push(...items)}prepend(el){this.children.unshift(el)}replaceChildren(...items){this.children=items}
  addEventListener(k,fn){this.events[k]=fn}reportValidity(){return this.valid}checkValidity(){return this.valid}
  focus(){context.document.activeElement=this}blur(){context.document.activeElement=null}scrollIntoView(){this.scrolled=true}
  getBoundingClientRect(){return this.rect||{top:100,bottom:144}}close(){this.closed=true}requestSubmit(){this.submits=(this.submits||0)+1}
 }
 const $=s=>{if(!nodes.has(s))nodes.set(s,new Element());return nodes.get(s)};
 const context={$ ,URL,AbortController,language:'en',country:'KW',busy:false,ready:true,generation:0,pendingPhoto:null,retrieving:false,api:'https://api.findzia.com',
  document:{documentElement:{dataset:{}},activeElement:null,createElement:()=>new Element(),dispatchEvent(){},addEventListener(){},querySelector:()=>null},window:{innerHeight:500,visualViewport:{height:280}},requestAnimationFrame:fn=>fn(),setTimeout:()=>1,clearTimeout(){},
  savedServiceArea,normalizeServiceArea,serviceResults,serviceWhatsApp,serviceInstagram,notice(){},updateLocation(){},creditLabel(){},clearPhoto(){},t:k=>k,
  read:()=>'',write(){},remember(){},normalizeArea(){},motion:()=> 'instant',icon:name=>{const el=new Element();el.dataset.icon=name;return el},sessionStorage:{getItem:()=>null,removeItem(){}},
  setCountry:value=>context.country=value,Event,setDirectory(){},root:{dataset:{},fzBilling:{refresh:async()=>{}}}};
 vm.createContext(context);return {context,$,run:code=>vm.runInContext(code,context)};
}
test('area survives a new session and old session storage migrates once',()=>{
 const saved=new Map(),legacy=new Map([['findzia-services-area-v2','{"area":"السالمية","country":"KW"}']]);
 function page(){const f=fixture();f.context.read=k=>saved.get(k);f.context.write=(k,v)=>saved.set(k,v);f.context.sessionStorage={getItem:k=>legacy.get(k),removeItem:k=>legacy.delete(k)};f.run(section("const areaStorageKey=",'function clearPhoto'));return f}
 const first=page();first.run('restore()');assert.equal(first.$('#svc-area').value,'السالمية');assert.equal(legacy.size,0);
 first.$('#svc-area').value='Hawally';first.run('remember()');const second=page();second.run('restore()');assert.equal(second.$('#svc-area').value,'Hawally');
 const changedCountry=page();changedCountry.context.country='GB';changedCountry.run('restore()');assert.equal(changedCountry.$('#svc-area').value,'');assert.equal(changedCountry.context.country,'GB');
});
test('inline directory opens without a modal and uses the existing service query',()=>{
 const f=fixture();let renders=0;f.context.renderDirectory=()=>renders++;
 f.run(section('function setDirectory(',"root.querySelectorAll('.svc-page"));
 f.$('#svc-query').value='نجار';f.$('#svc-browse').onclick();
 assert.equal(f.$('#svc-directory').hidden,false);assert.equal(f.$('#svc-directory').inert,false);
 assert.equal(f.context.root.dataset.serviceDirectory,'open');assert.equal(renders,1);
 f.$('#svc-directory-close').onclick();assert.equal(f.$('#svc-directory').hidden,true);assert.equal(f.$('#svc-directory').inert,true);
 assert.equal(f.$('#svc-query').value,'نجار');
 const html=readFileSync(new URL('../source/findzia-services.html',import.meta.url),'utf8');
 assert.match(html,/<section id="svc-directory"/);assert.doesNotMatch(html,/svc-directory-(query|form|submit)/);
});
test('saved area searches without GPS; failed network lookup offers manual entry without charging',async()=>{
 const f=fixture(),payloads=[];let gps=0,manual=0;
 f.$('#svc-query').value='نجار';f.$('#svc-area').value='السالمية';f.$('#svc-manual-fields').hidden=true;
 f.context.locateArea=async()=>{gps++;return false};f.context.manualArea=()=>manual++;f.context.renderResults=()=>{};
 f.context.locateFromNetwork=async()=>false;
 f.context.root.fzBilling={beforeSearch:async()=>true,fetch:async(url,options)=>{payloads.push(JSON.parse(options.body));return{ok:true,json:async()=>({items:[],area:'السالمية',query:'نجار'})}},refresh:async()=>{}};
 f.run(section("$('#svc-form').addEventListener('submit'","try{for(const name of"));
 await f.$('#svc-form').events.submit({preventDefault(){}});
 assert.equal(gps,0);assert.equal(payloads.length,1);assert.equal(payloads[0].area,'السالمية');assert.equal(f.context.busy,false);
 f.$('#svc-area').value='';f.context.read=()=> '1';await f.$('#svc-form').events.submit({preventDefault(){}});
 assert.equal(gps,0);assert.equal(manual,1);assert.equal(payloads.length,1);
});
test('keyboard resize scrolls only the focused city field when it would be covered',()=>{
 const f=fixture(),area=f.$('#svc-area');f.run(section('function keepAreaVisible()','function normalizeArea()'));
 area.rect={top:260,bottom:308};f.run('keepAreaVisible()');assert.equal(area.scrolled,undefined);
 area.focus();f.run('keepAreaVisible()');assert.equal(area.scrolled,true);
 area.scrolled=false;area.rect={top:50,bottom:94};f.run('keepAreaVisible()');assert.equal(area.scrolled,false);
});
test('results use a short heading and labelled icon-only contacts',()=>{
 const f=fixture();f.context.results={query:'A very long request that belongs in the search input',area:'Salmiya',items:[{title:'Fixture carpenter',tel:'tel:+96555551234',phone:'+96555551234',website:'https://example.com',whatsapp_source:'https://example.com',whatsapp:'https://wa.me/96555551234'}]};
 f.run(section('function node(','const cats='));f.run(section('function text(','function creditLabel'));f.run(section('function safeLink(','const areaStorageKey='));f.run('renderResults(false)');
 assert.equal(f.$('#svc-results-title').textContent,'resultsHeading');
 assert.equal(f.$('#svc-results-title').attrs['aria-label'],f.context.results.query);
 const card=f.$('#svc-cards').children[0],actions=card.children[1];
 for(const contact of actions.children.slice(0,2)){assert.equal(contact.textContent,'');assert.ok(contact.attrs['aria-label'].includes('Fixture carpenter'));assert.ok(contact.children.length)}
 assert.equal(actions.children[0].href,'tel:+96555551234');assert.equal(actions.children[1].href,'https://wa.me/96555551234');
});

test('switching country clears in-flight results and restores only that country’s saved area',()=>{
 const f=fixture(),saved=new Map();f.context.read=k=>saved.get(k);f.context.write=(k,v)=>saved.set(k,v);f.context.codes=['KW','SA'];f.context.locationSequence=0;f.context.locating=false;f.context.syncSelection=()=>{};
 f.run(section('const areaStorageKey=','function clearPhoto'));
 f.$('#svc-area').value='Salmiya';f.run('remember()');f.context.country='SA';f.$('#svc-area').value='Riyadh';f.run('remember()');
 let aborted=0;f.context.searchAbort={abort:()=>aborted++};f.context.busy=true;f.context.retrieving=true;f.context.results={items:[{title:'Old city'}]};
 f.run(section('const changeCountry=','$('+'\'#svc-country\').onchange'));
 f.run("changeCountry('KW')");assert.equal(f.context.country,'KW');assert.equal(f.$('#svc-area').value,'Salmiya');assert.equal(aborted,1);assert.equal(f.context.busy,false);assert.equal(f.context.results,null);assert.equal(f.$('#svc-results').hidden,true);
 f.run("changeCountry('SA')");assert.equal(f.$('#svc-area').value,'Riyadh');
});


test('explicit design intent searches once with automatic location, including after GPS denial',async()=>{
 const f=fixture(),payloads=[],pending=[],saved=new Map();let credits=0,network=0;
 const url='https://findzia.com/trial/services?designContext=1&q=Carpenter&searchIntent=12345678-1234-1234-1234-123456789abc';
 Object.assign(f.context,{entryQuery:'Carpenter',location:{href:url,origin:'https://findzia.com'},parent:{location:{origin:'https://findzia.com'}},history:{state:{},replaceState:(state,title,url)=>f.context.location.href=url},sessionStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)},read:()=> '1',renderResults(){}});
 f.$('#svc-query').value='Carpenter';f.$('#svc-manual-fields').hidden=true;
 f.context.locateArea=()=>{throw Error('GPS must not be requested')};
 f.context.locateFromNetwork=async()=>{network++;f.$('#svc-area').value='Kuwait City';return true};
 f.context.root.fzBilling={beforeSearch:async()=>{credits++;return true},fetch:async(url,options)=>{payloads.push(JSON.parse(options.body));return{ok:true,json:async()=>({items:[],area:'Kuwait City'})}},refresh:async()=>{}};
 f.run(section("$('#svc-form').addEventListener('submit'","try{for(const name of"));
 f.$('#svc-form').requestSubmit=()=>pending.push(f.$('#svc-form').events.submit({preventDefault(){}}));
 f.run(section('function startDesignSearch(){',"if(document.documentElement.dataset.serviceAutostart)"));
 f.run('startDesignSearch();startDesignSearch()');await Promise.all(pending);
 assert.equal(network,1);assert.equal(credits,1);assert.equal(payloads.length,1);assert.equal(payloads[0].area,'Kuwait City');
 assert.equal(f.$('.svc-page').dataset.searching,'false');assert.ok(!f.context.location.href.includes('searchIntent'));
 f.context.location.href=url;f.run('startDesignSearch()');assert.equal(pending.length,1);
});

test('a normal link or foreign parent cannot automatically submit a search',()=>{
 for(const foreign of [false,true]){
  const f=fixture();Object.assign(f.context,{entryQuery:'Carpenter',location:{href:'https://findzia.com/trial/services?designContext=1&q=Carpenter'+(foreign?'&searchIntent=12345678-1234-1234-1234-123456789abc':''),origin:'https://findzia.com'},parent:{location:{origin:foreign?'https://other.example':'https://findzia.com'}}});
  f.run(section('function startDesignSearch(){',"if(document.documentElement.dataset.serviceAutostart)"));f.run('startDesignSearch()');assert.equal(f.$('#svc-form').submits,undefined);
 }
});

test('failed automatic location reveals manual fallback before any credit check',async()=>{
 const f=fixture();let credits=0;f.$('#svc-query').value='Carpenter';f.$('#svc-manual-fields').hidden=true;f.$('.svc-location').hidden=true;
 f.context.locationSequence=0;f.context.locateFromNetwork=async()=>false;f.context.keepAreaVisible=()=>{};
 f.context.root.fzBilling={beforeSearch:async()=>{credits++;return true},refresh:async()=>{}};
 f.run(section('function manualArea(','function keepAreaVisible('));
 f.run(section("$('#svc-form').addEventListener('submit'","try{for(const name of"));
 await f.$('#svc-form').events.submit({preventDefault(){}});
 assert.equal(credits,0);assert.equal(f.$('.svc-location').hidden,false);assert.equal(f.$('#svc-manual-fields').hidden,false);assert.equal(f.context.busy,false);
});

test('a cancelled location lookup cannot start a stale search',async()=>{
 const f=fixture();let resolve,credits=0;f.$('#svc-query').value='Carpenter';f.$('#svc-manual-fields').hidden=true;
 f.context.locateFromNetwork=()=>new Promise(r=>resolve=r);f.context.root.fzBilling={beforeSearch:async()=>{credits++;return true},refresh:async()=>{}};
 f.run(section("$('#svc-form').addEventListener('submit'","try{for(const name of"));
 const pending=f.$('#svc-form').events.submit({preventDefault(){}});f.context.generation++;resolve(true);await pending;assert.equal(credits,0);
});


test('cards and details show only source-backed Instagram profiles, without duplicate links',()=>{
 for(const tel of ['','tel:+96555551234'])
 for(const [website,instagram,source,expected] of [
  ['https://example.com','https://www.instagram.com/fixture_company/','https://example.com',2],
  ['https://instagram.com/fixture_company/?hl=en','https://www.instagram.com/fixture_company/','https://instagram.com/fixture_company/?hl=en',1],
  ['https://example.com','https://www.instagram.com/fixture_company/','https://unrelated.example',1],
  ['https://example.com','https://www.instagram.com/p/','https://example.com',1],
  ['https://example.com','https://www.instagram.com.evil.com/company/','https://example.com',1],
  ['https://example.com','https://www.instagram.com/whatsapp/','https://example.com',1],
  ['https://api.whatsapp.com/message/ABC','https://www.instagram.com/fixture_company/','https://api.whatsapp.com/message/ABC',1],
  ['https://example.com','','',1]
 ]){
  const f=fixture();f.context.results={area:'Kuwait',items:[{title:'Fixture carpenter',tel,website,instagram,instagram_source:source}]};
  f.run(section('function node(','const cats='));f.run(section('function text(','function creditLabel'));f.run(section('function safeLink(','const areaStorageKey='));f.run('renderResults(false)');
  const card=f.$('#svc-cards').children[0],detail=card.children[2];
  const shortcuts=card.children[1].children.filter(a=>a.className==='svc-shortcut');
  assert.equal(shortcuts.length,tel?0:1);
  const links=[...shortcuts,...detail.children.at(-1).children];
  assert.equal(links.length,expected);
  const social=links.find(a=>a.textContent==='instagram');
  assert.equal(!!social,!!serviceInstagram(f.context.results.items[0]));
  if(social){assert.equal(social.href,instagram);assert.equal(social.target,'_blank');assert.equal(social.rel,'noopener noreferrer');assert.equal(social.children[0].dataset.icon,'instagram');assert.match(social.attrs['aria-label'],/Fixture carpenter/);}
  assert.equal(detail.hidden,true);card.children[1].children.at(-1).onclick();assert.equal(detail.hidden,false);
 }
});

test('mixed-language service results retain the selected area and present available contacts',()=>{
 const f=fixture();
 f.context.results={query:'تكييف',area:'Salmiya',search_area:'Kuwait',items:[
  {title:'مركز الصيانة',rating:4.3,category:'تكييف',link:'https://www.google.com/maps?cid=123'},
  {title:'Sample service',rating:4.9,website:'https://example.com',link:'https://www.google.com/maps?cid=124'},
  {title:'No public contact',website:'https://user:pass@example.com',link:'javascript:void(0)'}
 ]};
 f.run(section('function node(','const cats='));f.run(section('function text(','function creditLabel'));f.run(section('function safeLink(','const areaStorageKey='));f.run('renderResults(false)');
 assert.equal(f.$('#svc-results-title').textContent,'تكييف');
 assert.equal(f.$('#svc-results-location').textContent,'Salmiya');
 assert.match(f.$('#svc-scope').textContent,/Kuwait/);
 const [first,second,last]=f.$('#svc-cards').children;
 assert.equal(first.children[0].children[1].children[0].dir,'auto');
 assert.equal(first.children[0].children[1].children[1].textContent,'تكييف');
 assert.equal(first.children[1].children[0].href,'https://www.google.com/maps?cid=123');
 assert.equal(second.children[1].children[0].href,'https://example.com/');
 assert.equal(second.children[2].children.at(-1).children[0].href,'https://www.google.com/maps?cid=124');
 assert.equal(last.children[1].children[0].textContent,'noPhone');
 assert.ok(last.children[1].children.every(a=>!a.href));
 const toggle=first.children[1].children.at(-1);
 toggle.onclick();assert.equal(toggle.attrs['aria-expanded'],'true');assert.equal(first.children[2].hidden,false);
 toggle.onclick();assert.equal(first.children[2].hidden,true);
 f.$('#svc-sort').value='rating';f.run('renderResults(false)');
 assert.equal(f.$('#svc-cards').children[0].children[1].children[0].href,'https://example.com/');
 assert.equal(f.$('#svc-results-location').textContent,'Salmiya');
});
