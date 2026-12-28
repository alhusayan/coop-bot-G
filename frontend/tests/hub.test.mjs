import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {PassThrough} from 'node:stream';
import {EventEmitter} from 'node:events';
import vm from 'node:vm';
import {createServer} from '../server.mjs';
import {isSpacePath,transformSpace,proxySpace} from '../spaces-proxy.mjs';
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
let server,origin;
before(async()=>{server=createServer({FINDZIA_PAYMENT_PROVIDER:'paddle'});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+server.address().port});
after(()=>new Promise(resolve=>server.close(resolve)));
const get=path=>fetch(origin+path,{redirect:'manual'});
test('the homepage opens Marketplace without a home design menu link',async()=>{
 const response=await get('/'),html=await response.text();assert.equal(response.status,200);
 assert.doesNotMatch(html,/id="close-layer"|id="activity-back"|id="home-title"|class="home-actions"|__ASSET_/);
 assert.doesNotMatch(html,/class="home-hero"|rel="preload" as="image"|noindex/);
 for(const token of ['data-home-project="market"','id="app-landing"','class="lens-cart"','class="lens-helmet"','id="app-post"',"post:'Add listing'"])assert.ok(html.includes(token),token);
 for(const path of ['/index.html','/home','/home/','/?project=shop','/?project=services'])assert.equal(await (await get(path)).text(),html);
 const nav=html.split('<nav id="experience-nav"')[1].split('</nav>')[0];
 assert.equal([...nav.matchAll(/<button /g)].length,4);
 assert.match(nav,/data-experience="shop"/);assert.match(nav,/data-experience="services"/);assert.match(nav,/id="app-post"/);
 assert.deepEqual([...nav.matchAll(/<button [^>]*?(?:id="app-post"|data-experience="(\w+)")/g)].map(m=>m[1]||'post'),['post','market','shop','services']);
 const menu=html.split('<dialog id="hub-menu"')[1].split('</dialog>')[0];
 assert.doesNotMatch(menu,/href="\/design"|data-label="homeDesign"|data-label="beta"/);
 assert.match(menu,/id="classic-saved"/);
 assert.doesNotMatch(html,/data-go="space"/);
 assert.match(html,/<dialog id="project-layer"/);assert.equal([...html.matchAll(/<header\b[^>]*id="main-header"/g)].length,1);
 for(const asset of new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^" ]+)"/g)].map(m=>m[1]))){const r=await get(asset);assert.equal(r.status,200,asset);assert.match(r.headers.get('cache-control'),/immutable/)}
 const css=read('../source/findzia-hub.css');assert.match(css,/height:var\(--hub-height\)/);assert.match(css,/grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);assert.match(css,/env\(safe-area-inset-bottom\)/);assert.match(css,/prefers-reduced-motion/);
});
test('only project documents allow same-origin embedding; home and payment files retain protections',async()=>{
 const home=await get('/');assert.match(home.headers.get('content-security-policy'),/frame-src 'self'/);assert.equal(home.headers.get('x-frame-options'),'DENY');
 for(const path of ['/search','/trial/original','/trial/one-55321448a0352f1ff18b','/trial/services']){const r=await get(path);assert.equal(r.status,200);assert.equal(r.headers.get('x-frame-options'),'SAMEORIGIN');assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'self'/);const html=await r.text();assert.match(html,/findzia-hub-bridge\./);assert.match(html,/findzia-account\./);assert.match(html,/findzia-billing\./)}
 assert.equal((await get('/policies/privacy-policy')).headers.get('x-frame-options'),'DENY');
 const response=await get('/.well-known/apple-developer-merchantid-domain-association');assert.equal(response.headers.get('cache-control'),'no-store');assert.equal(createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex'),'2de7b483319c713bf649352f7f158f1fedbda92f546bebfe576ae0a2d2c526c6');
 const payment=await get('/?fz_mf_intent=sample&paymentId=sample');assert.equal(payment.status,200);assert.match(await payment.text(),/findzia-billing\./);
});
// A DOM fixture exercises event handlers and navigation without a browser or real credentials.
function hubFixture(href='https://findzia.com/',saved={},navigator={},homeProject='market',clock={}){
 class Element{constructor(dataset={}){this.dataset=dataset;this.attributes={};this.listeners={};this.children=[];this.style={setProperty:(key,value)=>this.style[key]=value};this.hidden=false;this.value='';this.textContent='';this.open=false;this.options=[];}addEventListener(name,fn){(this.listeners[name]??=[]).push(fn)}fire(name,event={}){for(const fn of this.listeners[name]||[])fn({target:this,button:0,preventDefault(){},...event})}removeEventListener(name,fn){this.listeners[name]=(this.listeners[name]||[]).filter(cb=>cb!==fn)}setAttribute(key,value){this.attributes[key]=value}append(el){this.children.push(el);if(el.tagName==='option')this.options.push(el)}prepend(el){this.children.unshift(el)}remove(){this.removed=true}focus(){this.focused=true}blur(){this.focused=false}show(){this.open=true;this.modal=false}showModal(){this.open=true;this.modal=true}getBoundingClientRect(){return{height:72}}toggleAttribute(key,value){if(value)this.attributes[key]='';else delete this.attributes[key]}replaceChildren(...items){this.children=items;this.options=[]}close(){this.open=false}querySelector(selector){return node(selector)}}
 const nodes=new Map(),node=key=>{if(!nodes.has(key))nodes.set(key,new Element());return nodes.get(key)};
 const groups={};for(const key of ['language','theme-toggle','account'])groups['[data-'+key+']']=[new Element(),new Element()];groups['[data-t]']=['choose','shop','one','space','services','loading','retry'].map(t=>new Element({t}));groups['[data-language-name]']=[new Element(),new Element()];groups['.account-dot']=[new Element(),new Element()];groups['[data-camera-source]']=['camera','photos'].map(cameraSource=>new Element({cameraSource}));
 groups['[data-experience]']=['space','shop','services'].map(experience=>new Element({experience}));
 if(clock.marketView)groups['[data-experience]'].push(new Element({experience:'market'}));
 const html=new Element();html.dataset.homeProject=homeProject;html.lang='ar';html.dataset.theme='light';const location=new URL(href),messages=[],frames=[],listeners={},stored=new Map(Object.entries(saved)),sessions=new Map(),history=[];
 const document={body:new Element(),documentElement:html,addEventListener(name,fn){const key='document-'+name,prev=listeners[key];listeners[key]=event=>{prev?.(event);fn(event)}},activeElement:node('#home-link'),querySelector:key=>key.startsWith('dialog[open]')&&!node(key).open?null:node(key),querySelectorAll:key=>groups[key]||[],createElement:tag=>{const el=new Element();el.tagName=tag;if(tag==='iframe'){el.contentWindow={postMessage:(data,origin)=>messages.push({data,origin})};frames.push(el)}return el}};
 const window={navigator,removeEventListener(name,fn){if(listeners[name]===fn)delete listeners[name]},dispatchEvent:event=>listeners[event.type]?.(event),setInterval:(fn,ms)=>{listeners['tick-'+ms]=fn},innerHeight:620,visualViewport:{height:560,scale:1,addEventListener:(name,fn)=>listeners['viewport-'+name]=fn},FindziaAppearance:{apply:()=>({theme:stored.get('findzia-appearance-v1')||'light'})},addEventListener:(name,fn)=>listeners[name]=fn};
 window.FindziaMarket={mount:()=>({home(){},show(){},leave(){},canReset:()=>false,path:()=>'/marketplace',...clock.marketView})};
 const context={window,document,location,URL,Event,localStorage:{getItem:key=>stored.get(key),setItem:(key,value)=>stored.set(key,value)},sessionStorage:{getItem:key=>sessions.get(key)},history:{state:null,pushState:(state,_,url)=>{history.push(url);location.href=new URL(url,location).href},replaceState:(state,_,url)=>{location.href=new URL(url,location).href}},setTimeout:()=>1,clearTimeout(){},...clock};
 vm.runInNewContext(read('../source/findzia-home-copy.js'),context);const source=read('../source/app-idle.js')+'\n'+read('../source/findzia-hub.js');
 vm.runInNewContext(clock.marketView?source.replace('/* FINDZIA_MARKETS */ {}',read('../source/findzia-markets.json')):source,context);
 return{nodes,node,groups,html,window,document,location,messages,frames,listeners,stored,history};
}
test('Marketplace has one dismissible app strip above the logo and keeps the menu download link',()=>{
 const html=read('../source/findzia-hub.html');
 assert.doesNotMatch(html,/iphone-get|apple-itunes-app/);
 assert.equal(html.match(/id="iphone-app-link"/g).length,1);
 assert.match(html,/<header[^>]*id="main-header"[^]*?id="iphone-strip"[^]*?id="iphone-app-link"[^]*?class="header-row"/);
 assert.match(html,/<a class="menu-iphone-link" href="https:\/\/apps\.apple\.com\/app\/id[0-9]+"/);
 const page=hubFixture(undefined,{},{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'});
 assert.equal(page.html.dataset.activeProject,'market');
 assert.equal(page.node('#iphone-strip').hidden,false);
 page.node('#iphone-strip-close').fire('click');
 assert.equal(page.node('#iphone-strip').hidden,true);
 assert.equal(hubFixture(undefined,Object.fromEntries(page.stored),{userAgent:'iPhone'}).node('#iphone-strip').hidden,true);
 assert.equal(hubFixture(undefined,{'findzia-app-strip-until-v1':'1'},{userAgent:'iPhone'}).node('#iphone-strip').hidden,false);
});
test('only iOS and desktop-mode iPadOS can see the App Store promotion',()=>{
 for(const navigator of [{userAgent:'Android'},{userAgent:'Macintosh',maxTouchPoints:0},
  {userAgent:'Windows NT',maxTouchPoints:10},{userAgent:'Linux'},{}]){
  const f=hubFixture(undefined,{},navigator);
  assert.equal(f.node('#iphone-strip').hidden,true);
  assert.ok('data-iphone-unavailable' in f.html.attributes);
 }
 for(const navigator of [{userAgent:'iPhone'},{userAgent:'iPad'},{userAgent:'Macintosh',maxTouchPoints:5}]){
  const f=hubFixture(undefined,{},navigator);
  assert.equal(f.node('#iphone-strip').hidden,false);
  assert.equal('data-iphone-unavailable' in f.html.attributes,false);
 }
});
test('store clicks retire the strip without cancelling navigation, even after a reload',()=>{
 const html=read('../source/findzia-hub.html');
 assert.match(html,/<img src="__ASSET_app-store\.svg__" width="120" height="40"/);
 assert.match(html,/<a id="iphone-app-link"[^>]*href="https:\/\/apps\.apple\.com\/app\/id6843628069"/);
 const ios={userAgent:'iPhone'};
 for(const selector of ['#iphone-app-link','.menu-iphone-link','.iphone-store-link']){
  const f=hubFixture(undefined,{},ios);
  f.node(selector).fire('click',{preventDefault:()=>assert.fail('Expected direct link')});
  assert.equal(f.node('#iphone-strip').hidden,true);
  assert.equal(f.stored.get('findzia-app-strip-hidden-v1'),'1');
  const saved=Object.fromEntries(f.stored);
  assert.equal(hubFixture(undefined,saved,ios).node('#iphone-strip').hidden,true);
 }
 const recent=hubFixture(undefined,{'findzia-app-strip-until-v1':String(Date.now()+60000)},ios);
 assert.equal(recent.node('#iphone-strip').hidden,true);
 recent.node('.menu-iphone-link').fire('click');
 assert.equal(recent.stored.get('findzia-app-strip-hidden-v1'),'1');
});
test('open, close, reopen and browser back preserve a single layer; forged messages ignored',()=>{
 const f=hubFixture();assert.equal(f.html.style['--hub-height'],'560px');f.window.visualViewport.height=488;f.listeners['viewport-resize']();assert.equal(f.html.style['--hub-height'],'560px');
 assert.equal(f.html.dataset.activeProject,'market');assert.equal(f.frames.length,0);assert.equal(f.history.length,0);
 for(const tab of f.groups['[data-experience]']){
  tab.fire('click');const key=tab.dataset.experience,frame=f.frames.findLast(x=>!x.hidden&&!x.removed);
  assert.equal(f.node('#project-layer').open,true);assert.equal(f.node('#experience-nav').hidden,key==='space');
  assert.equal(new URL(frame.src).searchParams.get('hubProject'),key);
  f.listeners.message({origin:'https://evil.example',source:frame.contentWindow,data:{findziaHub:true,type:'close'}});
  assert.equal(f.html.dataset.activeProject,key);
  f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type:'ready'}});
  f.groups['[data-account]'][0].fire('click');assert.equal(f.messages.at(-1).data.type,'account');
  f.node('#menu-home').fire('click');assert.equal(f.html.dataset.activeProject,'market');assert.equal(f.location.search,'');
 }
 f.location.search='?project=services';f.listeners.popstate();assert.equal(f.html.dataset.activeProject,'services');
 f.location.search='';f.listeners.popstate();assert.equal(f.html.dataset.activeProject,'market');

});
test('canonical language changes both ways; viewport updates and OAuth return stay in overlay',()=>{
 const f=hubFixture('https://findzia.com/?project=space#findzia-login=test-code&flow=test-flow',{'findzia-lang':'ar','findzia-hub-language':'en'});
 assert.equal(f.html.lang,'ar');assert.equal(f.location.hash,'');assert.equal(f.location.search,'?project=space');assert.equal(new URL(f.frames[0].src).pathname,'/space');assert.equal(new URL(f.frames[0].src).hash,'#findzia-login=test-code&flow=test-flow');
 const select=f.groups['[data-language]'][0];select.value='en';select.fire('change');assert.equal(f.stored.get('findzia-lang'),'en');assert.equal(f.html.dir,'ltr');assert.equal(f.messages.at(-1).data.language,'en');
 f.listeners.message({origin:'https://findzia.com',source:f.frames[0].contentWindow,data:{findziaHub:true,type:'language',language:'ar'}});assert.equal(f.html.dir,'rtl');assert.ok(f.groups['[data-language]'].every(x=>x.value==='ar'));
 f.stored.set('findzia-lang','ja');f.listeners.storage({key:'findzia-lang'});assert.equal(f.html.lang,'ja');
 f.node('#home-link').fire('click');f.groups['[data-experience]'][1].fire('click');assert.equal(new URL(f.frames.at(-1).src).hash,'');
});
test('embedded OAuth uses existing PKCE and top-level provider navigation with same-project return',async()=>{
 const bridgeCode=read('../source/findzia-hub-bridge.js'),navigations=[],parent={FindziaHub:true,location:{origin:'https://findzia.com',href:'https://findzia.com/?project=space',assign:value=>navigations.push(value)},postMessage(){}};
 const location=new URL('https://findzia.com/space?hub=1&hubProject=space');const window={addEventListener(){}};
 vm.runInNewContext(bridgeCode,{window,parent,location,URL,URLSearchParams,document:{readyState:'loading',documentElement:{dataset:{}},addEventListener(){}},localStorage:{getItem:()=>null}});
 assert.equal(window.FindziaHubBridge.authReturnURL(),'https://findzia.com/?project=space');assert.throws(()=>window.FindziaHubBridge.navigateAuth('https://evil.example/'));
 let start;const saved=new Map();const account=read('../source/findzia-account.js');const signIn=account.slice(account.indexOf('async function signIn('),account.indexOf('async function resumeLogin('));
 const context={window,busy:false,refreshProviderUI(){},loadConfig:async()=>{},configError:false,config:{providers:{google:true}},toast(){},t:key=>key,root:{fzBilling:{beforeSignIn:async()=>{}}},random:()=> 'random-value',sessionStorage:{setItem:(key,value)=>saved.set(key,value)},flowKey:'findzia-account-v1-login',location,URL,hash:async()=> 'challenge',request:async(path,body)=>{start=body;return{authorize_url:'https://accounts.google.com/o/oauth2/auth'}}};
 await vm.runInNewContext(signIn+';signIn("google")',context);assert.equal(start.return_to,'https://findzia.com/?project=space');assert.equal(start.challenge,'challenge');assert.ok(JSON.parse(saved.get(context.flowKey)).verifier);assert.equal(navigations[0],'https://accounts.google.com/o/oauth2/auth');
});
test('Space allowlist covers app assets, uploads, selections, catalog and media, rejecting proxy destinations',()=>{
 const id='a'.repeat(24);
 for(const path of ['/space','/space/','/app.js','/findzia/account.js','/markets.js','/space-scene.css','/space-scene-copy.js','/space-cover.webp','/api/config','/api/jobs',`/api/jobs/${id}`,`/api/jobs/${id}/select/0`,`/api/jobs/${id}/catalog/2/12`,`/api/jobs/${id}/product-details/${'a'.repeat(64)}`,`/media/${id}/original.jpg`])assert.equal(isSpacePath(path),true,path);
 for(const path of ['https://evil.example/','//evil.example/','/api/admin','/../../secret','/media/../secret','/app.js/evil','/%2f%2fevil.example'])assert.equal(isSpacePath(path),false,path);
 const market="export function marketLanguage(market,read=()=>null){return read('spaces-language-choice-'+market+'-v1')||'en';}";const transformed=transformSpace('/markets.js',market,{});assert.equal(vm.runInNewContext(transformed.replace('export ','')+';marketLanguage("JP", key=>key==="findzia-lang"?"ar":null)'),'ar');
 const html=transformSpace('/space','<html><head><script src="/app.js?v=existing"></script></head></html>',{script:'/assets/bridge.js',style:'/assets/bridge.css'});assert.match(html,/src="\/assets\/bridge.js"/);assert.match(html,/app.js\?v=existing&hubHeader=20261017.3/);
});
test('Space proxy preserves same-origin session cookies, streams POST bodies and rewrites framing',async()=>{
 async function run(path,method,body,replyBody,replyHeaders){let options,uploaded='';const req=new PassThrough();req.url=path;req.method=method;req.headers={cookie:'fz_spaces=existing',authorization:'Bearer test',origin:'https://findzia.com','content-type':'application/json','sec-fetch-site':'same-origin',host:'untrusted.example'};
 const res=new EventEmitter();res.parts=[];res.writeHead=(code,headers)=>{res.statusCode=code;res.headers=headers;res.headersSent=true};res.end=chunk=>{if(chunk)res.parts.push(Buffer.from(chunk));res.writableEnded=true;res.emit('finish')};res.write=chunk=>{res.parts.push(Buffer.from(chunk));return true};res.destroy=()=>{res.destroyed=true};
 const finished=new Promise(resolve=>res.on('finish',resolve));
 proxySpace(req,res,{script:'/assets/bridge.js',style:'/assets/bridge.css'},(config,callback)=>{options=config;const sink=new PassThrough();sink.on('data',chunk=>uploaded+=chunk);sink.on('end',()=>{const reply=new PassThrough();reply.statusCode=200;reply.headers=replyHeaders;callback(reply);reply.end(replyBody)});return sink});req.end(body);await finished;return{options,uploaded,res,body:Buffer.concat(res.parts).toString()}}
 const post=await run('/api/jobs','POST','{"image":"test"}','{"id":"test"}',{'content-type':'application/json'});assert.equal(post.uploaded,'{"image":"test"}');assert.equal(post.options.hostname,'findzia-spaces-production.up.railway.app');assert.equal(post.options.headers.cookie,'fz_spaces=existing');assert.equal(post.options.headers.host,undefined);
 const page=await run('/space?hub=1','GET','','<head></head>',{'content-type':'text/html','content-security-policy':"default-src 'self'; frame-ancestors 'none'",'set-cookie':['fz_spaces=new; Path=/; HttpOnly; Secure; SameSite=Lax'],'x-frame-options':'DENY'});assert.equal(page.options.path,'/?hub=1');assert.equal(page.res.headers['x-frame-options'],'SAMEORIGIN');assert.match(page.res.headers['content-security-policy'],/frame-ancestors 'self'/);assert.equal(page.res.headers['set-cookie'][0],'fz_spaces=new; Path=/; HttpOnly; Secure; SameSite=Lax');assert.match(page.body,/bridge.js/);
});
test('child bridge applies parent language to the real preference control and opens the current account',()=>{
 const stored=new Map([['findzia-lang','ar']]),events={},rootEvents={},posts=[];let accountOpens=0,internalLanguage='en';
 const select={value:'en',options:[{value:'ar'},{value:'en'}],dispatchEvent(){internalLanguage=this.value;root.dataset.lang=this.value;stored.set('findzia-lang',this.value)}};
 const root={dataset:{lang:'en'},fzAccount:{open:()=>accountOpens++},fzRefineBridge:{},querySelector:key=>key==='[data-profile-language-select]'?select:null,addEventListener:(name,fn)=>rootEvents[name]=fn};
 const parent={FindziaHub:true,location:{origin:'https://findzia.com',href:'https://findzia.com/?project=space'},postMessage:(message,origin)=>posts.push({message,origin})};
 const document={documentElement:{dataset:{}},readyState:'complete',querySelector:()=>root,addEventListener(){}};
 const window={addEventListener:(name,fn)=>events[name]=fn,FindziaLocale:{choose(){}},FindziaI18n:{set:(root,lang)=>root.dataset.lang=lang}};
 vm.runInNewContext(read('../source/findzia-hub-bridge.js'),{window,parent,document,location:new URL('https://findzia.com/space?hub=1&hubProject=space'),URL,URLSearchParams,Event,localStorage:{getItem:key=>stored.get(key)}});
 assert.equal(internalLanguage,'ar');assert.equal(document.documentElement.dir,'rtl');assert.equal(posts.at(-1).message.type,'ready');
 events.message({origin:'https://evil.example',source:parent,data:{findziaHub:true,type:'account'}});assert.equal(accountOpens,0);
 events.message({origin:'https://findzia.com',source:parent,data:{findziaHub:true,type:'account'}});assert.equal(accountOpens,1);
 stored.set('findzia-lang','en');events.storage({key:'findzia-lang'});assert.equal(internalLanguage,'en');assert.equal(document.documentElement.dir,'ltr');
 root.fzRefineBridge.accountSearch('chair','KW');assert.equal(posts.at(-1).message.project,'shop');assert.equal(posts.at(-1).message.q,'chair');assert.equal(JSON.stringify(posts).includes('access_token'),false);
});

test('persistent header remains operable outside the project layer; one composer follows current section',()=>{
 const f=hubFixture('https://findzia.com/?project=shop');assert.equal(f.node('#header-search').hidden,false);assert.equal(f.node('#projects').inert,true);
 f.groups['[data-experience]'][1].fire('click');const calls=[],frame=f.frames.at(-1);frame.contentWindow.FindziaHubBridge={action:(name,data)=>{calls.push({name,data});return name==='state'?{query:'chair',country:'KW',countries:['KW','SA'],busy:false,cameraReady:true}:true}};
 f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type:'ready'}});
 assert.equal(f.node('#project-layer').modal,false);assert.equal(f.node('#projects').inert,true);assert.equal(f.node('#header-search').hidden,false);assert.equal(f.node('#header-camera').disabled,false);assert.equal(f.node('#header-query').value,'chair');
 f.node('#header-camera').fire('click');assert.equal(calls.at(-1).name,'camera');
 f.node('#header-query').value='طاولة';f.node('#header-query').fire('input');assert.equal(calls.at(-1).data.query,'طاولة');f.node('#header-search').fire('submit');assert.equal(calls.at(-1).name,'search');
 f.node('#open-menu').fire('click');assert.equal(f.node('#hub-menu').open,true);f.node('#hub-menu').close();
 f.node('#home-link').fire('click');assert.equal(f.node('#header-search').hidden,true);assert.equal(f.node('#projects').inert,true);
 f.groups['[data-experience]'][0].fire('click');const space=f.frames.at(-1);space.contentWindow.FindziaHubBridge={action:(name)=>name==='state'?{cameraReady:true}:calls.push({name})};f.listeners.message({origin:'https://findzia.com',source:space.contentWindow,data:{findziaHub:true,type:'ready'}});f.node('#header-camera').fire('click');assert.equal(f.node('#camera-source').open,false);assert.equal(calls.at(-1).name,'photos');assert.equal(f.node('#camera-source').open,false);
});
function projectFixture(project){
 const records=[],posts=[],events={},rootEvents={},stored=new Map(),nodes=new Map();
 const node=selector=>{if(!nodes.has(selector))nodes.set(selector,{value:'',hidden:false,disabled:false,required:false,options:[],dataset:{},click(){records.push(selector)},dispatchEvent(){records.push('input:'+selector)},requestSubmit(){records.push('submit:'+selector)}});return nodes.get(selector)};
 const root={dataset:{lang:'en'},fzAccount:{open:view=>records.push('account:'+view)},fzRefineBridge:{context:()=>({busy:false,country:'KW'})},querySelector:selector=>['[data-profile-language-select]','[data-solar-mode]'].includes(selector)?null:selector==='[data-profile-market-select]'?node(selector):null,addEventListener:(name,fn)=>rootEvents[name]=fn};
 node('[data-profile-market-select]').options=[{value:'KW'},{value:'SA'}];node('[data-profile-market-select]').value='KW';
 const document={documentElement:{dataset:{}},readyState:'complete',querySelector:s=>s==='.fz-home'?root:node(s),addEventListener:(name,fn)=>{(events[name]??=[]).push(fn)}};
 const parent={FindziaHub:true,location:{origin:'https://findzia.com',href:'https://findzia.com/?project='+project},postMessage:data=>posts.push(data)},window={addEventListener(name,fn){if(name==='message')events.message=fn}};
 vm.runInNewContext(read('../source/findzia-hub-bridge.js'),{window,parent,document,location:new URL('https://findzia.com/search?hub=1&hubProject='+project),URL,URLSearchParams,Event,queueMicrotask,localStorage:{getItem:key=>stored.get(key),setItem:(key,value)=>stored.set(key,value)}});
 return{window,document,parent,action:window.FindziaHubBridge.action,connect:window.FindziaHubBridge.connectSpace,node,records,posts,root,events,rootEvents,stored};
}
test('one header camera dispatches synchronously to each existing photo flow; search uses native forms',()=>{
 for(const project of ['shop','one','services','space']){
  const f=projectFixture(project);if(project==='space')f.connect({state:()=>({ready:true,busy:false,hasImage:true}),review:()=>f.records.push('review')});
  assert.equal(f.action('camera'),true);assert.equal(f.records.at(-1),project==='services'?'#svc-camera':project==='space'?'[data-action="camera"]':'[data-photo-btn]');
  if(['services','space'].includes(project)){assert.equal(f.action('photos'),true);assert.equal(f.records.at(-1),project==='services'?'#svc-gallery':'[data-action="upload"]')}
  assert.equal(f.action('search',{query:'warm colours'}),true);assert.equal(f.records.at(-1),project==='space'?'review':project==='services'?'submit:#svc-form':'[data-search-btn]');
  const field=project==='services'?'#svc-query':project==='space'?'#design-request':'textarea[id^="fz-query-"]';assert.equal(f.node(field).value,'warm colours');
 }
 const service=projectFixture('services');service.node('#svc-query').required=true;assert.equal(service.action('search',{query:''}),'needs-query');assert.equal(service.records.includes('submit:#svc-form'),false);
 const space=projectFixture('space');space.connect({state:()=>({ready:true,busy:false,hasImage:false}),review:()=>{throw Error('must not generate or review without room')}});assert.equal(space.action('search',{query:'minimal'}),'needs-photo');assert.equal(space.node('#design-request').value,'minimal');
});
test('Space adapter reviews preferences without generating; chosen market survives module refresh',()=>{
 const output=transformSpace('/app.js','// upstream module',{});let adapter;vm.runInNewContext(output,{window:{FindziaHubBridge:{connectSpace:x=>adapter=x}},state:{auth:true,image:'photo'},submitting:false,view:name=>assert.equal(name,'setup')});assert.equal(adapter.state().ready,true);assert.equal(adapter.state().hasImage,true);adapter.review();
 const f=projectFixture('space');const chosen={dataset:{id:'SA'}};for(const fn of f.events.click)fn({target:{closest:selector=>selector.includes('set-market')?chosen:null}});assert.equal(f.stored.get('findzia-market-country-v1'),'SA');assert.ok(f.posts.some(x=>x.type==='market'&&x.country==='SA'));
});
test('direct section links enter unified shell, while payment callbacks stay with their existing handler',()=>{
 for(const [path,project] of [['/search','shop'],['/trial/one-55321448a0352f1ff18b','one'],['/trial/services','services'],['/space/','space']]){
  let redirected;const location=new URL('https://findzia.com'+path+'?q=chair&country=KW');location.replace=value=>redirected=value;const window={};vm.runInNewContext(read('../source/findzia-hub-bridge.js'),{window,parent:window,location,URL,URLSearchParams});const dest=new URL(redirected);assert.equal(dest.pathname,'/');assert.equal(dest.searchParams.get('project'),project);assert.equal(dest.searchParams.get('q'),'chair');
 }
 const location=new URL('https://findzia.com/search?paymentId=return');location.replace=()=>{throw Error('payment callback rewritten')};const window={addEventListener(){}};vm.runInNewContext(read('../source/findzia-hub-bridge.js'),{window,parent:window,location,URL,URLSearchParams,document:{readyState:'loading',addEventListener(){}},localStorage:{getItem:()=>null}});
});

test('product mode tabs are removed from the unified shell',()=>{
 assert.doesNotMatch(read('../source/findzia-hub.html'),/id="product-mode"|data-product-mode/);
 assert.doesNotMatch(read('../source/findzia-hub.js'),/\$\('#product-mode'\)/);
});
test('embedded dialogs hide the composer, clear focus, and restore the same query on close',()=>{
 const f=hubFixture();f.groups['[data-experience]'][1].fire('click');const frame=f.frames.at(-1);
 const publish=data=>f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type:'header-state',...data}});
 f.node('#header-query').value='كرسي';f.node('#header-query').fire('focus');
 publish({overlay:true});assert.equal(f.node('#header-search').hidden,true);assert.equal(f.node('#project-content').inert,false);assert.equal(f.html.attributes['data-query-focus'],undefined);
 publish({landing:false});assert.equal(f.node('#header-search').hidden,true);
 publish({overlay:false});assert.equal(f.node('#header-search').hidden,false);assert.equal(f.node('#header-query').value,'كرسي');
 publish({overlay:true});f.groups['[data-experience]'][2].fire('click');assert.equal(f.node('#header-search').hidden,false);
 publish({overlay:true});assert.equal(f.node('#header-search').hidden,false,'hidden frames cannot hide the current composer');
});
test('bridge reports account and payment dialog visibility with native search state',()=>{
 const f=projectFixture('shop');const dialog=f.node('dialog[open]');
 assert.equal(f.action('state').overlay,false);dialog.open=true;assert.equal(f.action('state').overlay,true);
 dialog.open=false;assert.equal(f.action('state').overlay,false);
});
test('design-to-service handoff carries the requested work for review without submitting a search',()=>{
 const f=projectFixture('space');f.connect({state:()=>({ready:true,busy:false}),serviceQuery:()=> 'Wood wall panel installation'});
 assert.equal(f.action('services'),true);assert.equal(f.posts.at(-1).project,'services');assert.equal(f.posts.at(-1).q,'Wood wall panel installation');assert.ok(!f.records.some(x=>x.startsWith('submit:')));
 assert.equal(f.action('services',{query:'  Carpenter for custom oak door  ',country:'KW'}),true);assert.equal(f.posts.at(-1).q,'Carpenter for custom oak door');assert.equal(f.posts.at(-1).country,'KW');assert.equal(f.action('services',{query:' '}),false);
 assert.equal(f.action('services',{query:'x'.repeat(250)}),true);assert.equal(f.posts.at(-1).q.length,180);assert.ok(!f.records.some(x=>x.startsWith('submit:')));
 f.connect({state:()=>({busy:true})});assert.equal(f.action('services',{query:'Woodwork'}),false);
 let adapter;const context={window:{FindziaHubBridge:{connectSpace:x=>adapter=x}},state:{auth:true,image:'photo',itemId:0},pointFocus:{id:0},submitting:false,view(){},selected:()=>({items:[{id:0,name_en:'wood wall',name_ar:'جدار خشبي'}]}),translate:(en)=>en};
 vm.runInNewContext(transformSpace('/app.js','',{}),context);assert.equal(adapter.serviceQuery(),'Make and install: wood wall');
});
test('all home entrance and instruction labels are pretranslated, with no forbidden wording',()=>{
 const context={window:{}};vm.runInNewContext(read('../source/findzia-home-copy.js'),context);const copy=context.window.FindziaHomeCopy;
 for(const lang of copy.languages)for(const key of ['choose','space','shop','one','services','productHeading','serviceHeading','instruction','serviceAction','photoUnknown','designAction','shopAction','prosAction'])assert.ok(copy.get(lang,key),lang+' '+key);
 assert.equal(copy.get('ar','services'),'خدمات');assert.equal(copy.get('ar','one'),'اختَر لي');
});

// Switching sections is navigation, not a new search or a reset of a design.
test('section switching resumes the same frame and ignores hidden-frame navigation',()=>{
 const f=hubFixture('https://findzia.com/?project=space'),open=key=>f.groups['[data-experience]'].find(x=>x.dataset.experience===key).fire('click');
 open('space');const space=f.frames.at(-1),calls=[];space.contentWindow.FindziaHubBridge={action:(name,data)=>{calls.push({name,data});return name==='state'?{query:'warm oak',cameraReady:true}:true}};
 f.listeners.message({origin:'https://findzia.com',source:space.contentWindow,data:{findziaHub:true,type:'ready'}});
 open('services');const services=f.frames.at(-1);assert.equal(space.hidden,true);
 f.listeners.message({origin:'https://findzia.com',source:space.contentWindow,data:{findziaHub:true,type:'navigate',project:'shop',q:'ignored'}});assert.equal(f.frames.length,2);
 open('space');assert.equal(f.frames.length,2);assert.equal(space.hidden,false);assert.equal(services.hidden,true);assert.equal(f.node('#header-query').value,'warm oak');assert.ok(!calls.some(x=>['search','prepare'].includes(x.name)));
 f.node('#home-link').fire('click');open('space');assert.equal(f.frames.length,3);assert.equal(space.removed,true);
});
test('returning to Services with a new request resets results for review, without billing or submitting',()=>{
 const f=projectFixture('services');let resets=0;f.root.fzRefineBridge.newSearch=()=>resets++;
 f.action('prepare',{query:'Custom oak door'});assert.equal(resets,1);assert.equal(f.node('#svc-query').value,'Custom oak door');assert.ok(!f.records.some(x=>x.startsWith('submit:')));
});
test('account returns to Marketplace and the account icon works from Shop',()=>{
 const f=hubFixture('https://findzia.com/?project=account'),account=f.frames[0];
 f.listeners.message({origin:'https://findzia.com',source:account.contentWindow,data:{findziaHub:true,type:'close'}});
 assert.equal(f.html.dataset.activeProject,'market');assert.equal(f.location.search,'');
 f.groups['[data-experience]'][1].fire('click');
 const shop=f.frames.at(-1);assert.equal(shop.name,'findzia-project-shop');
 f.listeners.message({origin:'https://findzia.com',source:shop.contentWindow,data:{findziaHub:true,type:'ready'}});
 f.groups['[data-account]'][0].fire('click');assert.equal(f.messages.at(-1).data.type,'account');
});

test('Space has its own landing without the main product tabs',()=>{
 const f=hubFixture(),open=key=>f.groups['[data-experience]'].find(x=>x.dataset.experience===key).fire('click');
 open('space');const frame=f.frames.at(-1),calls=[];
 frame.contentWindow.FindziaHubBridge={action:name=>{calls.push(name);return name==='state'?{scene:true,cameraReady:true}:true}};
 f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type:'ready'}});
 assert.equal(f.node('#header-search').hidden,true);assert.equal(f.node('#experience-nav').hidden,true);
 assert.ok(!calls.includes('search'));
 open('shop');assert.equal(f.node('#header-search').hidden,false);assert.equal(f.node('#experience-nav').hidden,false);
 open('space');assert.equal(f.node('#header-search').hidden,true);assert.equal(f.frames.length,2);
});

test('product and service results keep the tabs instead of a second search field',()=>{
 for(const section of ['shop','services']){
  const f=hubFixture('https://findzia.com/?project='+section,{}, {},'space');
  const tabs=f.groups['[data-experience]'],frame=f.frames[0],child=projectFixture(section);
  const publish=()=>f.listeners.message({origin:f.location.origin,source:frame.contentWindow,
   data:{findziaHub:true,type:'header-state',...child.action('state')}});
  const nav=f.node('#experience-nav'),search=f.node('#header-search');
  frame.contentWindow.FindziaHubBridge=child.window.FindziaHubBridge;
  if(section==='shop')child.root.dataset.homeState='results';
  else child.document.documentElement.dataset.experienceStage='results';
  f.listeners.message({origin:f.location.origin,source:frame.contentWindow,data:{findziaHub:true,type:'ready'}});
  const checkResults=()=>{
   assert.equal(nav.hidden,false);assert.equal(search.hidden,true);
   assert.equal(f.html.attributes['data-section-workspace'],'');
   assert.equal(f.html.attributes['data-section-results'],'');
   assert.equal(f.html.attributes['data-search-landing'],undefined);
   assert.equal(tabs.find(tab=>tab.attributes['aria-current']==='true').dataset.experience,section);
  };
  checkResults();
  child.node('dialog[open]').open=true;publish();
  assert.equal(nav.hidden,true);assert.equal(search.hidden,true);
  child.node('dialog[open]').open=false;publish();checkResults();
  // Cached sections keep their list and highlight on return, even after a language change.
  tabs[0].fire('click');assert.equal(f.html.attributes['data-section-results'],undefined);
  assert.equal(f.html.dataset.activeProject,'space');
  publish();assert.equal(f.html.attributes['data-section-results'],undefined);
  f.groups['[data-language]'][0].value='en';f.groups['[data-language]'][0].fire('change');
  tabs.find(tab=>tab.dataset.experience===section).fire('click');
  assert.equal(frame.hidden,false);assert.equal(f.frames.length,2);checkResults();
  if(section==='services'){
   child.document.documentElement.dataset.experienceStage='request';publish();
   assert.equal(nav.hidden,true);assert.equal(search.hidden,false);
   child.document.documentElement.dataset.experienceStage='start';
  }else child.root.dataset.homeState='empty';
  publish();assert.equal(nav.hidden,false);assert.equal(f.html.attributes['data-search-landing'],'');
  assert.equal(f.html.attributes['data-section-results'],undefined);
 }
});
test('the tabs stay hidden on non-result work screens in each section',()=>{
 for(const key of ['space','shop','one','services']){
  const f=hubFixture('https://findzia.com/?project='+key),frame=f.frames[0];
  const stage=landing=>f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,
   data:{findziaHub:true,type:'header-state',landing}});
  stage(true);assert.equal(f.node('#experience-nav').hidden,key==='space');
  stage(false);assert.equal(f.node('#experience-nav').hidden,true);
  assert.equal(f.html.attributes['data-section-workspace'],'');
  stage(true);assert.equal(f.node('#experience-nav').hidden,key==='space');
  assert.equal(f.html.attributes['data-section-workspace'],undefined);
 }
});
// Focusing must never initiate a search or expose active background controls.
test('text focus isolates the composer and clears on dismiss, submit, and section navigation',()=>{
 const f=hubFixture(),q=f.node('#header-query');f.groups['[data-experience]'][1].fire('click');
 const frame=f.frames.at(-1),calls=[];frame.contentWindow.FindziaHubBridge={action:(name,data)=>{calls.push(name);return name==='state'?{cameraReady:true}:true}};
 f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type:'ready'}});
 q.fire('focus');assert.equal(f.html.attributes['data-query-focus'],'');assert.equal(f.html.attributes['data-text-entry'],'');assert.equal(f.node('#project-content').inert,true);assert.ok(!f.node('#experience-nav').inert);assert.ok(!calls.includes('search'));
 f.node('#search-dismiss').fire('pointerdown');assert.equal(f.html.attributes['data-query-focus'],undefined);assert.equal(f.node('#project-content').inert,false);
 q.fire('focus');q.value='chair';f.node('#header-search').fire('submit');assert.equal(calls.filter(x=>x==='search').length,1);assert.equal(f.html.attributes['data-text-entry'],undefined);
 q.fire('focus');f.groups['[data-experience]'][2].fire('click');assert.equal(f.html.attributes['data-query-focus'],undefined);assert.equal(f.node('#project-content').inert,false);
 const active=f.frames.at(-1);f.listeners.message({origin:'https://findzia.com',source:active.contentWindow,data:{findziaHub:true,type:'text-entry',active:true}});assert.equal(f.html.attributes['data-text-entry'],'');
 f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type:'text-entry',active:false}});assert.equal(f.html.attributes['data-text-entry'],'','a hidden frame cannot dismiss current text focus');
 f.listeners.message({origin:'https://findzia.com',source:active.contentWindow,data:{findziaHub:true,type:'text-entry',active:false}});assert.equal(f.html.attributes['data-text-entry'],undefined);
});

test('flag opens the shared country control; GPS changes and cached sections share the chosen market',()=>{
 const f=hubFixture();f.groups['[data-experience]'][2].fire('click');const frame=f.frames.at(-1),calls=[];
 frame.contentWindow.FindziaHubBridge={action:(name,data)=>{calls.push({name,data});return name==='state'?{country:'KW',countries:['KW','SA'],cameraReady:true}:true}};
 f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type:'ready'}});
 f.node('#open-preferences').fire('click');assert.equal(f.node('#hub-preferences').open,true);assert.ok(!calls.some(x=>x.name==='market'));
 f.node('#hub-country').value='SA';f.node('#hub-country').fire('change');assert.equal(f.stored.get('findzia-market-country-v1'),'SA');assert.equal(calls.at(-1).name,'country');
 f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type:'market',country:'KW'}});
 assert.equal(f.stored.get('findzia-market-country-v1'),'KW');assert.equal(f.node('#market-flag').textContent,'🇰🇼');
});
test('service GPS market changes publish to the parent instead of remaining only in the area form',()=>{
 const f=projectFixture('services');f.node('[data-profile-market-select]').value='SA';
 for(const fn of f.events['findzia:market-change'])fn({detail:{country:'SA'}});
 assert.ok(f.posts.some(x=>x.type==='market'&&x.country==='SA'));
 assert.ok(f.posts.some(x=>x.type==='header-state'&&x.country==='SA'));
});


test('home Design stays in Space after shopping, cached reopening and keyboard activation',()=>{
 const f=hubFixture(),card=key=>f.groups['[data-experience]'].find(x=>x.dataset.experience===key);
 card('shop').fire('click');const shop=f.frames.at(-1);f.node('#home-link').fire('click');
 card('space').fire('click',{detail:0});const space=f.frames.at(-1);
 assert.equal(new URL(space.src).pathname,'/space');assert.equal(new URL(space.src).searchParams.get('hubProject'),'space');
 assert.equal(f.location.search,'?project=space');assert.equal(f.html.dataset.activeProject,'space');assert.equal(shop.hidden,true);
 f.listeners.message({origin:'https://findzia.com',source:shop.contentWindow,data:{findziaHub:true,type:'navigate',project:'shop'}});
 assert.equal(f.location.search,'?project=space');f.node('#home-link').fire('click');card('space').fire('click');
 assert.equal(f.frames.length,3);assert.equal(space.removed,true);assert.equal(shop.hidden,true);
});

test('one product composer docks in the photograph, expands with blur and follows result state',()=>{
 const f=hubFixture();f.groups['[data-experience]'][1].fire('click');const frame=f.frames.at(-1),calls=[];
 frame.contentWindow.FindziaHubBridge={action:(name,data)=>{calls.push({name,data});return name==='state'?{landing:true,cameraReady:true}:true}};
 f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type:'ready'}});
 assert.equal(f.html.attributes['data-product-landing'],'');assert.equal(f.html.attributes['data-product-search'],'');
 f.node('#header-query').fire('focus');assert.equal(f.html.attributes['data-query-focus'],'');assert.equal(f.node('#project-content').inert,true);
 f.node('#header-query').value='sofa';f.node('#header-query').fire('input');assert.equal(calls.at(-1).data.query,'sofa');
 f.node('#header-search').fire('submit');assert.equal(calls.at(-1).name,'search');assert.equal(f.node('#project-content').inert,false);
 f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type:'header-state',landing:false}});
 assert.equal(f.html.attributes['data-product-landing'],undefined);assert.equal(f.html.attributes['data-product-search'],'');
 f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type:'header-state',landing:true}});
 assert.equal(f.html.attributes['data-product-search'],'');f.node('#header-camera').fire('click');assert.equal(calls.at(-1).name,'camera');
 f.node('#home-link').fire('click');assert.equal(f.html.attributes['data-product-landing'],undefined);assert.equal(f.html.dataset.activeProject,'market');
});

test('search finishes moving before enabling the keyboard, while its scene stays still',()=>{
 const f=hubFixture();f.groups['[data-experience]'][1].fire('click');const frame=f.frames.at(-1),calls=[];
 frame.contentWindow.FindziaHubBridge={action:(name,data)=>{calls.push({name,data});return name==='state'?{landing:true,cameraReady:true}:true}};
 f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type:'ready'}});
 const query=f.node('#header-query'),search=f.node('#header-search');let prevented=false,animation,focusCount=0;
 search.getBoundingClientRect=()=>f.html.attributes['data-query-focus']!==undefined?{left:16,top:242,width:358,height:76}:{left:38,top:466,width:314,height:56};
 search.animate=(frames,options)=>{animation={frames,options,cancel(){this.cancelled=true}};return animation};
 query.focus=options=>{focusCount++;assert.equal(f.html.attributes['data-query-focus'],'');assert.equal(query.inputMode,'none','the trusted tap must focus without opening the keyboard');assert.equal(options.preventScroll,true);};
 query.fire('pointerdown',{preventDefault(){prevented=true}});assert.equal(prevented,true);
 assert.equal(focusCount,1);assert.equal(query.inputMode,'none');assert.equal(animation.options.duration,360);
 assert.equal(f.html.style['--search-center-y'],'280px');assert.equal(f.html.attributes['data-search-opening'],'');
 query.fire('pointerdown');assert.equal(focusCount,1,'repeated taps do not restart the movement');
 animation.onfinish();assert.equal(query.inputMode,'search');assert.equal(f.html.attributes['data-search-opening'],undefined);
 f.window.visualViewport.height=290;f.window.visualViewport.offsetTop=180;f.listeners['viewport-scroll']();
 assert.equal(f.html.style['--hub-height'],'560px','keyboard must not resize the image or iframe');assert.equal(f.html.style['--hub-viewport-height'],'290px');assert.equal(f.html.style['--hub-viewport-top'],'180px');
 assert.equal(f.node('#project-content').inert,true);query.value='طاولة';query.fire('input');f.node('#header-search').fire('submit');
 assert.equal(calls.at(-1).name,'search');assert.equal(calls.at(-1).data.query,'طاولة');assert.equal(f.node('#project-content').inert,false);
 f.window.visualViewport.offsetTop=0;f.window.visualViewport.height=560;f.listeners['viewport-resize']();assert.equal(f.html.style['--hub-viewport-top'],'0px');
 animation.onfinish();f.window.visualViewport.height=540;f.listeners['viewport-resize']();assert.equal(f.html.style['--hub-height'],'560px','the background remains fixed after keyboard dismissal');
});

test('product and service keyboards leave the section dock at its pre-focus position',()=>{
 for(const project of ['shop','services']){
  const f=hubFixture('https://findzia.com/?project='+project);
  const visual=f.window.visualViewport, bottom=()=>f.html.style['--section-bottom'];
  const restingBottom=bottom();
  f.node('#header-query').fire('focus');
  assert.equal(f.html.attributes['data-search-keyboard'],undefined);
  visual.height=280;visual.offsetTop=26;f.listeners['viewport-resize']();
  assert.equal(bottom(),restingBottom);
  assert.equal(f.html.attributes['data-search-keyboard'],'');
  f.node('#search-dismiss').fire('pointerdown');
  visual.offsetTop=0;f.listeners['viewport-scroll']();
  assert.equal(bottom(),restingBottom,'blur can precede keyboard dismissal');
  visual.height=560;f.listeners['viewport-resize']();
  assert.equal(bottom(),restingBottom);
  assert.equal(f.html.attributes['data-search-keyboard'],undefined);
  visual.height=530;f.listeners['viewport-resize']();
  assert.equal(bottom(),'530px','regular viewport changes resume after dismissal');
 }
});

test('dismissing or navigating during the opening motion cannot reopen the keyboard',()=>{
 for(const dismiss of ['outside','account','navigate']){
  const f=hubFixture('https://findzia.com/?project=shop'),frame=f.frames.at(-1);
  frame.contentWindow.FindziaHubBridge={action:()=>({landing:true,cameraReady:true})};
  f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type:'ready'}});
  const q=f.node('#header-query'),search=f.node('#header-search');let animation;
  search.getBoundingClientRect=()=>({left:20,top:240,width:350,height:76});
  search.animate=()=>animation={cancel(){this.cancelled=true}};
  q.fire('pointerdown');const opening=animation,lateFinish=opening.onfinish;
  if(dismiss==='outside')f.node('#search-dismiss').fire('pointerdown');
  else if(dismiss==='account')f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type:'header-state',overlay:true}});
  else f.groups['[data-experience]'][2].fire('click');
  assert.equal(opening.cancelled,true);assert.equal(q.inputMode,'search');assert.equal(q.focused,false);
  lateFinish();assert.equal(q.focused,false);assert.equal(f.html.attributes['data-query-focus'],undefined);
 }
});


test('credit recovery leaves the parent search field clear and other failures remain visible',()=>{
 const child=projectFixture('shop');child.root.dataset.homeState='results';child.root.dataset.searchLaunching='true';
 child.rootEvents['fz:search-blocked']({detail:{code:'credits_exhausted',message:'Choose a search pack.'}});
 const blocked=child.posts.find(x=>x.type==='search-blocked');assert.equal(blocked.message,'Choose a search pack.');
 const f=hubFixture('https://findzia.com/?project=shop'),frame=f.frames.at(-1);
 f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,...blocked}});
 assert.equal(f.node('#header-notice').hidden,true);
 f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type:'header-state',landing:true,busy:false}});
 assert.equal(f.node('#header-notice').hidden,true);
 f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type:'search-blocked',code:'credits_unavailable',message:'Please try again.'}});
 assert.equal(f.node('#header-notice').hidden,false);assert.equal(f.node('#header-notice').textContent,'Please try again.');
});
test('every section keeps the same backdrop during dialogs, child typing and toolbar changes',()=>{
 const f=hubFixture();f.window.innerWidth=390;f.listeners.resize();
 for(const project of ['shop','space','services']){
  f.groups['[data-experience]'].find(x=>x.dataset.experience===project).fire('click');
  const frame=f.frames.at(-1),message=data=>f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,...data}});
  message({type:'text-entry',active:true});f.window.visualViewport.height=280;f.listeners['viewport-resize']();
  message({type:'header-state',overlay:true,landing:false});f.window.innerHeight=400;f.listeners.resize();
  message({type:'header-state',overlay:false});message({type:'text-entry',active:false});
  f.window.visualViewport.height=600;f.listeners['viewport-resize']();
  assert.equal(f.html.style['--hub-height'],'560px',project);assert.equal(f.node('#projects').hidden,false);
  assert.equal(f.node('#projects').inert,true);
 }
 f.window.innerWidth=800;f.window.innerHeight=460;f.window.visualViewport.height=460;f.listeners.resize();
 assert.equal(f.html.style['--hub-height'],'460px','rotation or a real width change gets a new layout');
});

test('project frames have stable names and retain their insertion order',()=>{
 const f=hubFixture('https://findzia.com/?project=shop'),open=key=>f.groups['[data-experience]'].find(x=>x.dataset.experience===key).fire('click');
 for(const key of ['services','space','shop'])open(key);
 assert.deepEqual(f.frames.map(frame=>frame.name),['findzia-project-shop','findzia-project-services','findzia-project-space']);
 assert.deepEqual(f.node('#project-content').children,f.frames);
 const space=f.frames[2];space.contentWindow.location=new URL(space.src);
 open('space');assert.equal(f.frames.length,3);assert.equal(space.hidden,false);
 assert.equal(f.frames[0].hidden,true);assert.equal(f.frames[1].hidden,true);
});
test('Design replaces a cached frame restored with the Services document',()=>{
 const f=hubFixture('https://findzia.com/?project=space'),space=f.frames[0];
 space.contentWindow.location=new URL(space.src);
 f.listeners.message({origin:'https://findzia.com',source:space.contentWindow,data:{findziaHub:true,type:'ready'}});
 f.node('#home-link').fire('click');
 space.contentWindow.location=new URL('https://findzia.com/trial/services?hub=1&hubProject=services');
 f.groups['[data-experience]'].find(x=>x.dataset.experience==='space').fire('click');
 const replacement=f.frames.at(-1);
 assert.equal(space.removed,true);assert.notEqual(replacement,space);
 assert.equal(new URL(replacement.src).pathname,'/space');
 assert.equal(f.html.dataset.activeProject,'space');assert.equal(f.node('#header-search').hidden,true);
 assert.equal(f.node('#layer-status').hidden,false);
});
test('restored child documents cannot change the Design header or receive a search',()=>{
 for(const trigger of ['load','ready','header-state','search']){
  const f=hubFixture('https://findzia.com/?project=space'),space=f.frames[0],calls=[];
  space.contentWindow.location=new URL(space.src);
  space.contentWindow.FindziaHubBridge={action:name=>{calls.push(name);return name==='state'?{scene:true,cameraReady:true}:true}};
  f.listeners.message({origin:'https://findzia.com',source:space.contentWindow,data:{findziaHub:true,type:'ready'}});
  calls.length=0;
  space.contentWindow.location=new URL('https://findzia.com/trial/services?hub=1&hubProject=services');
  if(trigger==='load')space.fire('load');
  else if(trigger==='search')f.node('#header-search').fire('submit');
  else f.listeners.message({origin:'https://findzia.com',source:space.contentWindow,data:{findziaHub:true,type:trigger,scene:false,query:'wrong section'}});
  assert.equal(space.removed,true,trigger);assert.equal(f.frames.length,2,trigger);
  assert.equal(new URL(f.frames.at(-1).src).pathname,'/space',trigger);
  assert.equal(f.node('#header-search').hidden,true,trigger);assert.equal(f.node('#header-query').value,'',trigger);
  assert.deepEqual(calls,[],trigger);
 }
});
test('page restoration reconciles the selected section with the URL',()=>{
 const f=hubFixture('https://findzia.com/?project=services'),services=f.frames[0];
 f.location.search='?project=space';f.listeners.pageshow();
 assert.equal(f.html.dataset.activeProject,'space');assert.equal(services.hidden,true);
 const space=f.frames.at(-1);assert.equal(new URL(space.src).pathname,'/space');
 space.contentWindow.location=new URL('https://findzia.com/trial/services?hub=1&hubProject=services');
 f.listeners.popstate();assert.equal(space.removed,true);
 assert.equal(new URL(f.frames.at(-1).src).pathname,'/space');
 const query=hubFixture('https://findzia.com/?q=chair');query.listeners.pageshow();
 assert.equal(query.html.dataset.activeProject,'shop');assert.equal(query.frames.length,1);
});

test('app Home, Back and page restore keep the new landing and preserve product queries',()=>{
 const f=hubFixture('https://findzia.com/',{}, {},'space');
 assert.equal(f.html.dataset.activeProject,'space');
 f.groups['[data-experience]'][1].fire('click');
 assert.equal(f.html.dataset.activeProject,'shop');
 f.location.search='';f.listeners.popstate();assert.equal(f.html.dataset.activeProject,'space');
 f.location.search='?project=services';f.listeners.pageshow();assert.equal(f.html.dataset.activeProject,'services');
 f.node('#menu-home').fire('click');assert.equal(f.html.dataset.activeProject,'space');
 f.listeners.pageshow();assert.equal(f.html.dataset.activeProject,'space');
 f.location.search='?q=chair';f.listeners.popstate();assert.equal(f.html.dataset.activeProject,'shop');
 f.node('#home-link').fire('click');assert.equal(f.html.dataset.activeProject,'space');
});
test('the former preview serves the identical home with indexing disabled',async()=>{
 const response=await get('/trial/app-6f2b91');
 assert.equal(response.status,200);
 assert.match(response.headers.get('x-robots-tag'),/noindex/);
 assert.equal(response.headers.get('cache-control'),'no-store');
 const preview=await response.text(),home=await (await get('/')).text();
 const header=page=>page.match(/<header class="site-header"[^]*?<\/header>/)[0];
 assert.equal(header(preview),header(home));
 assert.equal(preview.replace('<meta name="robots" content="noindex,nofollow,noarchive">',''),home);
 assert.doesNotMatch(preview,/class="home-hero"|__WORKER__|__ASSET_/);
 assert.equal(new Set([...preview.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1])).size,[...preview.matchAll(/\sid="/g)].length);
 for(const id of ['room-photo','room-camera','room-example','app-search','app-album','app-camera','app-post'])assert.ok(preview.includes('id="'+id+'"'));
 assert.ok(preview.includes('href="/sell?view=mine"'));
 assert.equal(preview,await (await get('/trial/app-6f2b91/')).text());
});

test('Design offers two named photo actions and keeps the example separate',async()=>{
 const html=await(await get('/')).text();
 const room=html.split('<div class="room-controls">')[1].split('<div class="lookup-controls">')[0];
 assert.doesNotMatch(room,/app-pill|<input|<textarea/);
 assert.match(room,/id="room-advice" data-label="roomTip"/);
 assert.match(room,/id="room-camera"[^>]*><svg[^]*?href="#i-camera"[^]*?<span data-label="takeRoom"/);
 assert.match(room,/id="room-photo"[^>]*><svg[^]*?<span data-label="chooseRoom"/);
 assert.match(room,/id="room-example"><span data-label="roomDemo"/);
 const ctx={window:{}};
 vm.runInNewContext(read('../source/findzia-home-copy.js'),ctx);
 const {languages,get:label}=ctx.window.FindziaHomeCopy;
 for(const lang of languages){
  for(const key of ['takeRoom','chooseRoom','roomTip','roomDemo'])assert(label(lang,key).trim(),lang+' '+key);
  assert.notEqual(label(lang,'takeRoom'),label(lang,'chooseRoom'));
 }
 assert.equal(label('ar','takeRoom'),'التقاط صورة');
 assert.equal(label('en','chooseRoom'),'Choose photo');
 const design=projectFixture('space');
 let ready=false,busy=false;
 design.connect({state:()=>({ready,busy,hasImage:false})});
 assert.equal(design.action('camera'),false);
 ready=true;busy=true;assert.equal(design.action('photos'),false);
 busy=false;design.action('camera');design.action('photos');
 assert.deepEqual(design.records.filter(x=>x.startsWith('[data-action=')),['[data-action="camera"]','[data-action="upload"]']);
 assert(!design.records.some(x=>x.startsWith('submit:')));
});

test('trial lens draws once, morphs in both directions, and respects reduced motion',()=>{
 const source=read('../source/app-preview.js'),template=read('../source/app-preview.html');
 const nodes={};
 for(const [,name,attrs] of template.matchAll(/<\w+ class="lens-([a-z]+)"([^>]*)>/g)){
  const attr=Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]+)"/g)].map(m=>[m[1],m[2]]));
  nodes[name]={attr,dataset:{pro:attr['data-pro']},getAttribute:k=>attr[k],removeAttribute:k=>delete attr[k],
   setAttribute(k,value){assert.doesNotMatch(String(value),/NaN|undefined|Infinity/);attr[k]=String(value)}};
 }
 const paths=Object.values(nodes).filter(node=>node.dataset.pro);
 assert.equal(paths.length,2);
 const tab=template.match(/data-experience="shop">([^]*?)<\/svg>/)[1];
 assert.ok(tab.includes(nodes.body.attr.d));
 assert.equal((tab.match(/<circle /g)||[]).length,2);
 const cart=paths.map(path=>path.attr.d),worker=paths.map(path=>path.dataset.pro);
 const state=()=>paths.map(path=>path.attr.d);
 let clock=0,frame=null;
 const media={matches:false,addEventListener(event,callback){this.onchange=callback}};
 const createFinder=vm.runInNewContext('('+source.slice(source.indexOf('function createFinder('),source.indexOf('const changeFinder='))+')',{
  window:{matchMedia:()=>media,addEventListener(){}},performance:{now:()=>clock},
  requestAnimationFrame(fn){assert.equal(frame,null);frame=fn;return 1},cancelAnimationFrame(){frame=null}
 });
 const select=createFinder({style:{},querySelector:key=>nodes[key.slice(6)],querySelectorAll:()=>paths,getBoundingClientRect:()=>({top:100})});
 function step(ms){clock+=ms;const next=frame;frame=null;next(clock)}
 select('shop');step(100);assert.ok(nodes.ring.attr['stroke-dasharray']);step(900);
 assert.deepEqual(state(),cart);assert.equal(frame,null);assert.equal(nodes.ring.attr['stroke-dasharray'],undefined);
 select('services');step(335);
 assert.notDeepEqual(state(),cart);assert.notDeepEqual(state(),worker);
 step(520);assert.deepEqual(state(),worker);assert.equal(nodes.helmet.attr.opacity,'1');assert.equal(nodes.cart.attr.opacity,'0');
 select('shop');step(300);const mid=state();select('services');assert.deepEqual(state(),mid);
 step(800);assert.deepEqual(state(),worker);
 select('shop');step(865);assert.deepEqual(state(),cart);assert.equal(nodes.helmet.attr.opacity,'0');assert.equal(nodes.cart.attr.opacity,'1');
 select('shop',true);step(90);select('space');assert.equal(frame,null);
 select('services');step(120);media.matches=true;media.onchange();
 assert.deepEqual(state(),worker);assert.equal(frame,null);
 select('shop');assert.deepEqual(state(),cart);assert.equal(nodes.cart.attr.opacity,'1');assert.equal(frame,null);
});

test('listing creation is open from the tab, drawer and direct links',async()=>{
 const home=await (await get('/')).text();
 assert.match(home,/<button type="button" id="app-post" aria-haspopup="dialog" aria-controls="post-options">/);
 assert.match(home,/<dialog id="post-options"/);
 assert.match(home,/<a class="menu-add-listing" href="\/sell"/);
 for(const target of ['kind=service','kind=product','view=mine']) assert.ok(home.includes('href="/sell?'+target+'"'));
 for(const path of ['/sell','/sell/','/sell?kind=service','/sell?kind=product']){
  const page=await (await get(path)).text();
  assert.doesNotMatch(page,/data-creation-paused|<section inert id="compose"/);
  assert.match(page,/id="choose" class="panel">/);
  assert.match(page,/id="sms-notice"[^]*?Vonage/);
  assert.ok(page.includes('href="/sell?view=mine"'));
 }
 const code=read('../source/findzia-listings.js');
 assert.match(code,/listing-firebase-vonage-login-v2/);
 assert.match(code,/listing-firebase-vonage-sms-v2/);
 assert.match(code,/delivery-v2\.js/);
 assert.match(await (await get('/sms/delivery-v2.js')).text(),/verifyPhoneNumber/);
 assert.match(await (await get('/sms/verify')).text(),/delivery-v2\.js/);
});

test('products open the camera or library while services start at details',async()=>{
 const html=await (await get('/sell?kind=product')).text();
 const actions=html.split('<div class="photo-actions">')[1].split('</div>')[0];
 assert.equal([...actions.matchAll(/<(?:button|input)\b/g)].length,1);
 assert.match(actions,/id="take-photo" accept="image\/\*" multiple/);
 assert.doesNotMatch(actions,/<input[^>]*\bcapture\b/);
 assert.match(html,/id="snap-camera" accept="image\/\*" capture="environment"/);
 const code=read('../source/findzia-listings.js');
 const nodes={}, node=id=>nodes[id]??={dataset:{},value:'',append(){},prepend(){},closest(){return this},querySelector:()=>({toggleAttribute(){}}),removeAttribute(){}};
 const ctx={$:node,fields:new Proxy({},{get:(_,key)=>node(key)}),photo:'',preparing:false,
  t:key=>key,previewCopy(){},renderPhotos(){},renderPhone(){},show(){},goStep(){}};
 const configure=vm.runInNewContext('('+code.slice(code.indexOf('function configure('),code.indexOf('function clearForm('))+')',ctx);
 for(const [kind,photo,first] of [['product','',true],['product','image',false],['service','',false],
    ['service','image',false]]){
  ctx.photo=photo;
  configure(kind);
  assert.equal(node('service-fields').hidden,kind==='product');
  assert.equal(node('photo-start').hidden,!first);
  assert.equal(node('ad-details').hidden,first);
  assert.equal(node('ad-details').disabled,first);
  assert.equal(node('price').required,kind==='product');
  assert.equal(node('area').required,kind==='service');
 }
});


test('contact controls appear outside collapsed options on creation and in My listings',async()=>{
 const html=await (await get('/sell')).text();
 const form=html.split('id="ad-form"')[1].split('</form>')[0];
 assert.match(form,/id="listing-options"[^]*?<\/details>\s*<div id="listing-channels">[^]*?id="publish"[^]*?required name="consent"/);
 assert.match(html,/id="edit-contacts"><div id="edit-channels">/);
 assert.doesNotMatch(form,/name="offer_until"|type="date"/);
 assert.match(form,/id="listing-channels"[^]*?name="phone" disabled/);
 assert.match(form,/required name="consent"[^]*?href="\/policies\/terms-of-service"[^]*?href="\/policies\/privacy-policy"/);
 assert.match(html,/id="mine-link" hidden/);
});

test('only cover changes invalidate generated copy and request a new suggestion',()=>{
 const code=read('../source/findzia-listings.js');
 const nodes={},node=id=>nodes[id]??={value:''};
 const previews=[],requests=[];
 const ctx={$:node,fields:new Proxy({},{get:(_,key)=>node(key)}),kind:'product',photo:'bin',photoVersion:1,listingCategory:{path:'',suggest(){}},
  preparing:false,setDrafting(){},note(){},renderPhotos(){},renderPhone(){},configure(){},saveDraft(){},
  previewCopy(){previews.push([node('title').value,node('description').value,node('keywords').value])},
  writeDraft(){requests.push(ctx.photo)}};
 vm.runInNewContext(code.slice(code.indexOf('const copyFields='),code.indexOf('function previewCopy('))+
   code.slice(code.indexOf('function updatePhotos('),code.indexOf("$('close-photo').onclick"))+
   "lastSuggestion={title:'Bin',description:'Old copy',keywords:'trash'};",ctx);
 node('title').value='Bin';node('description').value='Old copy';node('keywords').value='trash';
 ctx.updatePhotos(['bin','lamp']);
 assert.equal(node('title').value,'Bin');assert.deepEqual(requests,[]);
 ctx.updatePhotos(['lamp']);
 assert.deepEqual(previews,[['','','']]);assert.deepEqual(requests,['lamp']);
 assert.equal(ctx.photoVersion,2);
 node('title').value='My own title';
 ctx.updatePhotos(['chair','lamp']);
 assert.equal(node('title').value,'My own title');
 assert.deepEqual(requests,['lamp','chair']);
});

test('public listings show site language first and English only when distinct',()=>{
 const code=read('../source/findzia-listings.js');
 const nodes={}, $=id=>nodes[id]??={};
 const ctx={$,Intl,document:{},language:'ar'};
 const render=vm.runInNewContext('('+code.slice(code.indexOf('function renderListingText('),code.indexOf('async function detail('))+')',ctx);
 const ad={title:'إضاءة معلقة',description:'خشب',country:'KW',english:{title:'Pendant light',description:'Wood'}};
 render(ad);
 assert.equal($('ad-title').textContent,ad.title);
 assert.equal($('ad-english').hidden,false);
 assert.equal($('english-description').textContent,'Wood');
 render({...ad,english:{description:'Wood'}});
 assert.equal($('english-title').hidden,true);
 ctx.language='en';render({...ad,...ad.english});
 assert.equal($('ad-english').hidden,true);
 assert.equal($('english-description').textContent,'');
 assert.equal($('ad-title').textContent,'Pendant light');
});

test('public listing details still open without signing in',async()=>{
 const code=read('../source/findzia-listings.js');
 const start=code.slice(code.indexOf('async function start()'),code.indexOf('void start();'));
 let opened=false;
 await vm.runInNewContext('('+start+')()',{location:{pathname:'/listing'},detail:()=>{opened=true}});
 assert.equal(opened,true);
});

test('the drawer and bottom tabs share translation keys for all four destinations',()=>{
 const context={window:{}};
 vm.runInNewContext(read('../source/findzia-home-copy.js'),context);
 assert.equal(context.window.FindziaHomeCopy.get('ar','prosAction'),'خدمات');
 const html=read('../public/index.html');
 assert.match(html,/pros:'خدمات'/);
 const menu=html.split('<nav class="project-nav">')[1].split('</nav>')[0];
 const nav=html.split('<nav id="experience-nav"')[1].split('</nav>')[0];
 const keys=section=>Array.from(section.matchAll(/data-label="([^"]+)"/g),m=>m[1]);
 assert.deepEqual(keys(nav),['post','market','shop','pros']);
 assert.deepEqual(keys(menu).slice(0,4),keys(nav));
 assert.match(menu,/data-go="services"><span data-label="pros">خدمات</);
 assert.doesNotMatch(html,/id="app-post" disabled/);
});

test('the app tabs present the storefront market groups without reclassifying any results',async()=>{
 const home=read('../source/findzia-home.liquid'),page=await(await get('/search')).text();
 const js=read('../public'+JSON.parse(read('../public/release.json')).hubBridge.script);
 const definition=(name,end='\n')=>{
  const start=home.indexOf('function '+name+'(');
  assert(start>=0,name);
  const fn=home.slice(start,home.indexOf(end,start));
  assert(page.includes(fn),name+' changed while building the app shell');
  return fn;
 };
 const code=['Lt','kr','br','fzIsSocial','Fr','Gr'].map(name=>definition(name));
 code.push(definition('fzPhotoAlternative','function fzAlternativePending'));
 code.push(definition('fzPinnedGroups','function fzStableGroups'));
 assert.doesNotMatch(js,/merchant_country[\s\S]{0,120}scope\s*=|unspecified|function groups\(/);
 assert.match(js,/tabFor=id=>id==='global'\?'international':id/);
 assert.match(js,/const id=tabFor\(section\.dataset\.stableGroup\)/);
 const market={n:'KW',B:1,I:'relevance',O:'all',E:'grid',fzResultSlots:null};
 vm.runInNewContext(code.join('\n'),market);
 const rows=[
  {market_scope:'local',country:'KW'},
  {country:'us'},
  {market_scope:'global',merchant_country:'KW'},
  {country:'kw'},
  {market:'shopping',provider_passthrough:true,search_country:'us'},
  {market:'shopping',provider_passthrough:true,search_country:'kw'},
  {market_scope:'local',store_country:'US'},
  {market_scope:'unknown',country:'GB'},
  {market:'china'},
  {social_id:'soc',result_group:'social'},
  {search_origin:'image',retrieval_sources:['bing_images'],market_scope:'global'}
 ].map((row,i)=>({...row,id:i,url:'https://store.example/product/'+i}));
 const groupIds=()=>Object.fromEntries(Array.from(market.fzPinnedGroups(rows),g=>[g.id,Array.from(g.slots,x=>x.id)]));
 assert.deepEqual(groupIds(),{local:[0,3,5,6],global:[1,2,4,7,8],social:[9],alternative:[10]});
 rows.push({country:'CA',url:'https://store.example/product/11',id:11});
 assert.deepEqual(groupIds().global,[1,2,4,7,8,11]);
 market.n='US';market.B++;
 assert.deepEqual(groupIds(),{local:[0,1,4,6],global:[2,3,5,7,8,11],social:[9],alternative:[10]});
});


test('the Space module and checkout UI upgrade together and preserve fallbacks',()=>{
 const source="import {mountFindzia} from './findzia-shell.js?v=version';";
 const app=transformSpace('/app.js',source,{});
 assert.match(app,/findzia-shell\.js\?v=version&roomUI=2/);
 assert.match(app,/FindziaWeb\?\.room/);
 assert.match(app,/FindziaHubBridge\?\.connectSpace/);
 assert.match(transformSpace('/findzia-shell.js',"await import('./findzia/'+name+'.js?v=version');",{}),/packUI=2/);
 const billing=read('../source/findzia-billing.js');
 const updated=transformSpace('/findzia/billing.js',billing,{});
 assert.equal(updated.match(/return window\.FindziaWeb\.packs\(body/g)?.length,1);
 assert.equal(updated.match(/submit: choosePlan/g)?.length,2);
 assert.equal(transformSpace('/findzia/billing.js','unknown format',{}),'unknown format');
 const legacy=read('../test-version/source/findzia-billing.js');
 for(const client of [legacy,billing]){
  const output=transformSpace('/findzia/billing.js',client,{});
  new vm.Script(output);
  const payment=output.slice(output.indexOf('async function paymentConfig()'),output.indexOf('async function confirmMyFatoorah()'));
  assert.match(payment,/await account.ready;[^]+?if\(rev!==revision\)return;[^]+?json\('\/paddle\/config'/);
  assert.match(payment,/paymentConfigAt=[^;]*paddleConfig&&/);
  assert.equal(output.match(/if\(buy\.refreshPackState\)/g)?.length,1);
 }
});

test('pack taps select only, with a separate sign-in or purchase action',()=>{
 class Element{
  constructor(tag){this.tag=tag;this.dataset={};this.children=[];}
  setAttribute(k,v){this[k]=v;}
  append(...children){this.children.push(...children);}
  addEventListener(event,fn){this[event]=fn;}
 }
 const context={window:{},document:{createElement:tag=>new Element(tag)}};
 vm.runInNewContext(read('../source/app-packs.js'),context);
 const calls=[],body=new Element('div');
 let member=false;
 const plans=['A','B','blocked','sub'].map((id,i)=>({id,name:id,credits:30,amount_cents:(i+1)*100,interval:id==='sub'?'monthly':'once'}));
 context.window.FindziaWeb.packs(body,{root:body,account:{member:()=>member,open:name=>calls.push(name)},tr:en=>en,
  plans,working:()=>false,blocked:id=>id==='blocked',submit:id=>calls.push(id)});
 const ui=body.children[0],rows=ui.children.find(el=>el.className==='app-pack-list').children;
 const confirm=ui.children.find(el=>el.className==='app-pack-footer').children[0];
 assert.equal(rows.length,3);assert.ok(rows[2].disabled);assert.equal(confirm.disabled,false);
 assert.equal(rows[0]['aria-pressed'],'true');assert.match(confirm.textContent,/\$1\.00/);assert.deepEqual(calls,[]);
 rows[0].click();rows[1].click();assert.deepEqual(calls,[]);
 confirm.click();assert.deepEqual(calls,['signin']);
 member=true;rows[0].click();assert.match(confirm.textContent,/\$1\.00/);
 assert.deepEqual(calls,['signin']);confirm.click();assert.deepEqual(calls,['signin','A']);
});

test('compact shop bar reuses the original sort menu and drops the old results strip',async()=>{
 const manifest=JSON.parse(read('../public/release.json'));
 const page=await (await get('/search')).text(),js=read('../public'+manifest.hubBridge.script),css=read('../public'+manifest.hubBridge.style);
 assert.equal(page.match(/<button [^>]* data-sort-trigger /g)?.length,1);
 assert.match(js,/heading\.append\(sort\)/);
 assert.match(js,/anchor\.replaceWith\(sort\)/);
 assert.match(css,/\.fz-app-result-line\{\s*display:grid!important;grid-template-columns:minmax\(0,1fr\) max-content/);
 assert.match(css,/\.fz-results-tools>:is\(\.fz-sort-row,\.fz-live-progress,[^}]+display:none!important/);
 assert.doesNotMatch(page,/appPriceConfirmed|appPictureConfirmed|appReview|\/api\/prices\/stream/);
 assert.doesNotMatch(js,/findzia\.productDepth|offerChecks|appDepth|\bthorough\b|\bquick\b/i);
 assert.doesNotMatch(css,/data-app-depth|data-app-complete/);
 // For live results the original admission and ranking code is unchanged.
 const nativeRows=read('../source/findzia-home.liquid').split('function tt(){')[1].split('\n')[0];
 assert(nativeRows.startsWith('var fzRows='));
 assert(page.includes('function tt(){if(W?.archive)return appStoredRows();'+nativeRows));
 assert.match(js,/if\(found&&!searching\)view\.options\.remember\?\.\(view\.scope\)/);
});

function offerCheckFixture(){
 const env={window:{},URL,AbortController,TextDecoder,clearTimeout,setTimeout};
 vm.runInNewContext(read('../source/app-offer-checks.js'),env);
 return env.window.FindziaWeb.offerChecks;
}

test('Thorough checks exact store links, accepts only confirmed prices, keeps merchant identity and deduplicates',async()=>{
 const api=offerCheckFixture(), url='https://example.com/item/1';
 const offer={url,price:'KWD 7',price_verified:true,price_source_url:url,price_source:'product_page'};
 assert.ok(api.confirmed(offer));
 for(const conflict of [{price_pending:true},{price_integrity_status:'rejected'},{price_source:'indexed_offer'},{price_source_url:url+'/other'},{in_stock:false}])
  assert.equal(api.confirmed({...offer,...conflict}),false);
 const replies=[
  {event:'upsert',item:{...offer,url:url+'2',price_source_url:url+'2'}},
  {event:'price',item:{...offer,price_verified:false}},
  {event:'result',item:{...offer,title:'Do not merge',store:'Other',market_scope:'global',images:['bad']}},
  {event:'done'}
 ];
 let requests=0,applied=[],finish;
 const done=new Promise(resolve=>finish=resolve);
 const check=api.session(finish);
 const review={current:()=>true,busy:()=>false,rows:()=>[{url},{url}],
  request:async items=>{
   requests++;assert.equal(items.length,1);
   return new Response(replies.map(row=>JSON.stringify(row)).join('\n'));
  },apply:(id,patch)=>applied.push({id,patch})};
 const options={market:'KW',lang:'en',generation:1,review};
 check.update(options,'quick');assert.equal(requests,0);
 check.update(options,'thorough');check.update(options,'thorough');await done;
 check.update(options,'thorough');assert.equal(requests,1);
 assert.equal(applied.length,1);assert.equal(applied[0].id,url);assert.equal(applied[0].patch.price,'KWD 7');
 for(const key of ['title','market_scope','store','images'])assert.equal(key in applied[0].patch,false);
});

test('Quick cancels an outstanding price check and ignores late results',async()=>{
 const api=offerCheckFixture(),url='https://example.com/item/2';
 let resolve,signal,calls=0,changes=0;
 const review={current:()=>true,busy:()=>false,rows:()=>[{url}],apply:()=>changes++,
  request:(items,s)=>{signal=s;calls++;return new Promise(r=>{resolve=r;});}};
 const session=api.session(()=>changes++);
 const options={generation:1,lang:'ar',market:'KW',review};
 session.update(options,'thorough');assert.equal(calls,1);
 session.update(options,'quick');assert.equal(signal.aborted,true);
 resolve(new Response(JSON.stringify({event:'remove',url})));
 await new Promise(r=>setImmediate(r));assert.equal(changes,0);assert.equal(session.checking,false);
});

test('price checks limit batch size and stay within one active request',async()=>{
 const api=offerCheckFixture(),offers=Array.from({length:52},(_,n)=>({url:'https://example.com/item/'+n}));
 const sizes=[];
 const review={current:()=>true,busy:()=>false,rows:()=>offers,request:async items=>{
  sizes.push(items.length);return new Response('{"event":"done"}\n');
 }};
 const options={market:'KW',lang:'en',generation:1,review};
 const session=api.session(()=>session.update(options,'thorough'));
 session.update(options,'thorough');await new Promise(r=>setImmediate(r));
 assert.deepEqual(sizes,[50,2]);assert.equal(session.checking,false);
});

test('the compact shop toolbar keeps the storefront layout preference and the same keyed cards',async()=>{
 const manifest=JSON.parse(read('../public/release.json'));
 const page=await (await get('/search')).text(),js=read('../public'+manifest.hubBridge.script),css=read('../public'+manifest.hubBridge.style);
 assert.equal(page.match(/<button [^>]* data-view-trigger /g)?.length,1);
 assert.doesNotMatch(page,/if\(appPresenter\(\)\)\{E="grid"/);
 assert.match(page,/query:K,layout:E,generation:B/);
 assert.match(page,/if\(!appPresenter\(\)&&"cinema"===E\)/);
 assert.match(js,/heading\.append\(layout\)/);
 assert.match(js,/layoutAnchor\.replaceWith\(layout\)/);
 for(const mode of ['list','cinema'])assert(css.includes('[data-app-layout='+mode+'] .fz-grid'));
 assert.match(css,/html\[data-hub-project=shop\][^{}]*\.fz-results-tools[^{}]*\.fz-search-wait[^{}]*\{display:none!important/);
 assert.match(await (await get('/')).text(),/findzia:new-search'[^]*?drafts\.delete\(project\)/);
});

test('pending product search can be cancelled, RTL is localized and the first cards replace loading',()=>{
 const events={},observed=[],emitted=[];
 let pending=true,resets=0;
 class Item {
  constructor(){this.dataset={};this.nodes=[];this.flags=new Set()}
  setAttribute(k,v){this[k]=v}
  toggleAttribute(k,b){if(b)this.flags.add(k);else this.flags.delete(k)}
  hasAttribute(k){return this.flags.has(k)}
  append(...kids){this.nodes.push(...kids)}
  addEventListener(k,fn){this[k]=fn}
  remove(){this.isConnected=false}
 }
 const root=new Item(),shell=new Item(),body={parentElement:shell,querySelector:()=>null,before(item){item.isConnected=true;this.panel=item}};
 root.dataset={homeState:'empty',pageTarget:'results',searchLaunching:'true',lang:'ar'};
 shell.classList={contains:()=>false};
 root.fzRefineBridge={context:()=>({query:'كرة قدم',busy:pending}),resetSearchSession(){resets++}};
 root.addEventListener=(key,fn)=>events[key]=fn;
 const document={documentElement:{dataset:{hubProject:'shop'}},createElement:()=>new Item(),dispatchEvent:e=>emitted.push(e.type)};
 const context={window:{},document,CustomEvent:class{constructor(type){this.type=type}},MutationObserver:class{constructor(fn){this.fn=fn}observe(){observed.push(this.fn)}}};
 vm.runInNewContext(read('../source/app-products.js'),context);
 context.window.FindziaWeb.shopping.prepare(root,body);
 const panel=body.panel,button=panel.nodes[0].nodes[1];
 assert.equal(panel.dir,'rtl');assert.equal(button.title,'إلغاء البحث');
 assert.equal(panel.nodes[0].nodes[0].nodes[0].textContent,'كرة قدم');
 button.click();assert.equal(resets,1);assert.deepEqual(emitted,['findzia:new-search']);
 shell.flags.add('data-app-results');observed.at(-1)();assert(!panel.isConnected);
 shell.flags.delete('data-app-results');root.dataset.lang='en';events['fz:search-state']();
 assert.equal(button.title,'Cancel search');assert(panel.isConnected);
 pending=false;delete root.dataset.searchLaunching;events['fz:search-state']();
 assert(!shell.hasAttribute('data-app-waiting'));assert(!panel.isConnected);
 body.querySelector=()=>({});observed.at(-1)();
 assert(shell.hasAttribute('data-app-no-matches'));assert(panel.isConnected);
 assert.equal(button.title,'New search');assert.equal(button.dataset.cancel,'false');
 assert(panel.nodes[1].hidden&&panel.nodes[2].hidden);
 button.click();assert.equal(resets,2);assert.deepEqual(emitted,['findzia:new-search','findzia:new-search']);
});

test('checkout ownership survives the plans sheet closing, and nested billing falls back as a unit',()=>{
 const src=read('../source/findzia-billing.js');
 const converted=transformSpace('/findzia/billing.js',src,{});
 assert.match(converted,/const window=walletHost,document=walletHost.document/);
 assert.match(converted,/hubWallet\.mount\(document,dialog,style\)/);
 assert.match(converted,/eventCallback:hubWallet\?\.emit/);
 assert.match(converted,/root\.setAttribute\('data-wallet-active'/);
 assert.match(converted,/if\(data.transaction_id&&data.transaction_id!==paymentTxn\)return/);
 assert.match(converted,/hubWallet\?\.release\(dialog\)/);
 assert.doesNotMatch(transformSpace('/findzia/billing.js',src.replace('function openWallet(paddle,transactionId)','function walletOnly()'),{}),/walletHost/);
 const bridge=read('../source/findzia-hub-bridge.js');
 assert.match(bridge,/if\(root\.hasAttribute\?\.\('data-wallet-active'\)[^;]+return;[^]+?post\(\{type:'close'\}\)/);
});

test('the drawer ships in the main shell and restores a result without submitting another search',async()=>{
 const html=await(await get('/')).text();
 const menu=html.match(/<dialog id="hub-menu"[^]*?<\/dialog>/)?.[0];
 assert.match(menu,/class="project-nav"[^]*data-shelf="recent"[^]*data-shelf="saved"[^]*id="drawer-items"/);
 assert.match(menu,/<a class="menu-add-listing" href="\/sell"/);
 const shop=await(await get('/search')).text();
 const restore=shop.slice(shop.indexOf('function appReopen('),shop.indexOf('function fzPinnedGroups(',shop.indexOf('function appReopen(')));
 assert.match(restore,/fzRefineBridge\.restore\(/);
 assert.doesNotMatch(restore,/fzPaidFetch|beforeSearch|accountSearch|requestSubmit|\.submit\(/);
 assert.match(shop,/remember:archive\?null:scope=>appRemember/);
 const service=read('../source/findzia-services.js').split('window.FindziaWeb.reopen=')[1].split('function startDesignSearch')[0];
 assert.match(service,/renderResults\(false\)/);
 assert.doesNotMatch(service,/fzBilling|requestSubmit|\.submit\(/);
});
test('local history projects only display fields, respects preferences and clears without re-adding deleted searches',async()=>{
 const disk=new Map(),listeners={},prefs={},window={addEventListener:(k,fn)=>listeners[k]=fn};
 const indexedDB={open(){
  const request={result:{transaction(){
   const tx={objectStore:()=>({
    getAll(){const get={result:[...disk.values()]};queueMicrotask(()=>get.onsuccess());return get},
    put:item=>disk.set(item.id,structuredClone(item)),delete:id=>disk.delete(id)
   })};
   queueMicrotask(()=>tx.oncomplete?.());return tx;
  }}};
  queueMicrotask(()=>request.onsuccess());return request;
 }};
 vm.runInNewContext(read('../source/app-drawer.js'),{window,document:{addEventListener(){}},indexedDB,URL,setTimeout,clearTimeout,
  localStorage:{getItem:k=>k.endsWith('preferences')?JSON.stringify(prefs):null,setItem(){}}});
 const {records}=window.FindziaDrawer;
 const item={section:'shop',id:'lamp',market:'KW',title:'Lamp',depth:'quick',layout:'grid',image_base64:'secret',
  items:[{url:'https://example.test/item/1',title:'Desk lamp',price_contract:'findzia-money-v1',price_display_currency:'KWD',price_amount:4.5,
   image:'data:image/jpeg;base64,private',evaluation_token:'token'},{url:'javascript:alert(1)'}]};
 records.save(item);
 records.save({id:'svc',title:'ناقل',section:'services',items:[{title:'Mover',tel:'tel:+96521234567',website:'javascript:alert(1)',token:'secret'}]});
 await listeners.pagehide();
 assert.equal(disk.size,2);
 assert.equal(disk.get('lamp').items.length,1);
 assert.equal(disk.get('lamp').items[0].price_display_currency,'KWD');
 assert.equal(disk.get('svc').items[0].tel,'tel:+96521234567');
 assert.doesNotMatch(JSON.stringify([...disk.values()]),/secret|private|token|javascript:/);
 prefs.history=false;
 records.save({...item,id:'other',title:'Ignored'});
 await listeners.pagehide();
 assert(!disk.has('other'));
 prefs.history=true;
 await records.clear();records.save(item);await listeners.pagehide();
 assert.equal(disk.size,0);
});
test('reopening a design loads only the selected existing room and rejects stale or invalid selections',async()=>{
 const web={},id='a'.repeat(24),calls=[],job={id,designs:[{image:'one'},{image:'two'}]};
 const state={auth:true,design:1,job};
 const context={window:{FindziaWeb:web},document:{documentElement:{dataset:{hubProject:'space'}}},state,
  api:async(path,...args)=>{calls.push([path,...args]);return path==='/api/jobs'?{jobs:[job]}:job},
  resetRoom(){state.job=null},applyJob:j=>{state.job=j;return true},roomContext:{capture:()=>1},
  active:()=>false,submitting:false,renderKey:'',shopKey:'',view:s=>state.view=s};
 vm.runInNewContext(transformSpace('/app.js','',{}),context);
 const row={section:'space',job:id,index:1};
 assert.equal((await web.listRooms()).jobs[0].selected,1);
 assert.equal(await web.reopen({...row,job:'bad'},()=>true),false);
 assert.equal(await web.reopen(row,()=>false),false);
 context.submitting=true;assert.equal(await web.reopen(row,()=>true),'busy');context.submitting=false;
 assert.equal(await web.reopen(row,()=>true),true);
 assert.deepEqual(calls,[['/api/jobs'],['/api/jobs/'+id]]);
 assert.equal(state.design,1);assert.equal(state.view,'shopping');
});

test('results share a New search button and the landing keeps camera and album entry points',async()=>{
 const svc=await(await get('/trial/services')).text(),shop=await(await get('/search')).text(),home=await(await get('/')).text();
 const symbol=html=>html.match(/<svg[^>]*>[^]*?<\/svg>/)[0];
 assert.equal(symbol(svc.split('class="fz-app-service-sort"')[1]),symbol(shop.split('<button class="fz-sort-trigger"')[1]));
 assert.match(svc,/id="svc-sort" aria-describedby="svc-total"/);
 assert.match(svc,/<button type="submit" class="svc-query-submit" data-copy-aria="search"/);
 assert.match(svc,/id="svc-edit" class="fz-app-new" type="button">/);
 assert.doesNotMatch(home,/\[data-active-project=services\] #app-landing :is\(#app-camera,#app-album\)\{display:none/);
 const js=read('../source/findzia-services.js');
 assert.match(js,/searchUI\.newSearch\(root,\$\('#svc-edit'\)\)/);
 assert.doesNotMatch(js,/\$\('#svc-edit'\)\.onclick=[^\n]*composer/);
 const room=transformSpace('/app.js',"case 'search-item':{el.disabled=true;await openItem(id,{retry:true});break;}",{});
 assert.match(room,/await window\.FindziaWeb\.searchUI\.confirmPiece[^]*?if\(!ok\|\|!el\.isConnected\)break;[^]*?openItem\(id,\{retry:true\}\)/);
});
test('New search returns to a blank landing in the same section without opening a dialog or submitting',()=>{
 for(const section of ['shop','services']){
  const service=section==='services',child=projectFixture(section),{document,root,window}=child;
  const f=hubFixture('https://findzia.com/?project='+section,{}, {},'space');
  const field=child.node(service?'#svc-query':'textarea[id^="fz-query-"]');
  field.value='old search';
  if(service)document.documentElement.dataset.experienceStage='results';
  else root.dataset.homeState='results';
  const publish=()=>f.listeners.message({origin:f.location.origin,source:f.frames[0].contentWindow,
   data:{findziaHub:true,type:'header-state',...child.action('state')}});
  publish();assert.equal(f.html.attributes['data-section-results'],'');
  const emitted=[],calls=[];
  root.hasAttribute=key=>key==='data-services'&&service;
  root.fzRefineBridge.newSearch=()=>{calls.push('services');field.value='';document.documentElement.dataset.experienceStage='start'};
  root.fzRefineBridge.resetSearchSession=()=>{calls.push('shop');field.value='';root.dataset.homeState='empty'};
  document.dispatchEvent=event=>emitted.push(event.type);
  const make=()=>({dataset:{},setAttribute(k,v){this[k]=v},append(){},addEventListener(k,fn){this[k]=fn}});
  document.createElement=tag=>{assert.notEqual(tag,'dialog');return make()};
  vm.runInNewContext(read('../source/app-products.js'),{window,document,CustomEvent:class{constructor(type){this.type=type}}});
  const ui=window.FindziaWeb.searchUI,button=ui.newSearch(root,service?make():undefined);
  ui.labelNew(button,service?'ar':'en');
  assert.equal(button.title,service?'بحث جديد':'New search');
  assert.equal(button['aria-haspopup'],undefined);
  button.click();publish();
  assert.deepEqual(calls,[section]);assert.deepEqual(emitted,['findzia:new-search']);
  assert.equal(f.html.dataset.activeProject,section);
  assert.equal(f.node('#header-query').value,'');
  assert.equal(f.html.attributes['data-section-workspace'],undefined);
  assert.equal(f.html.attributes['data-search-landing'],'');
  assert.equal(f.node('#experience-nav').hidden,false);
  assert.equal(f.frames.length,1);
  assert(!child.records.some(x=>x.startsWith('submit:')||x==='[data-search-btn]'));
 }
});
test('account history keeps its draft prompt and refreshing a design piece still requires confirmation',async()=>{
 const submitted=[];
 class Element{
  constructor(tag){this.tag=tag;this.dataset={};this.children=[];this.listeners={};this.value=''}
  setAttribute(){}
  addEventListener(k,f){this.listeners[k]=f}
  append(...children){this.children.push(...children)}
  focus(){}
  select(){}
  remove(){}
  showModal(){this.open=true}
  close(){this.open=false;queueMicrotask(()=>this.listeners.close?.())}
 }
 const doc={body:new Element('body'),createElement:tag=>new Element(tag),querySelector:()=>null};
 const window={};
 vm.runInNewContext(read('../source/app-products.js'),{window,document:doc});
 const ui=window.FindziaWeb.searchUI;
 const historyPrompt=()=>ui.promptSearch({lang:'ar',initial:'كرسي',submit:value=>submitted.push(value)});
 const first=historyPrompt().children[0];
 assert.equal(first.children[1].value,'كرسي');
 first.children[2].children.find(el=>el.className==='fz-prompt-close').onclick();
 assert.equal(submitted.length,0);
 const form=historyPrompt().children[0],field=form.children[1],go=form.children[2].children.find(el=>el.className==='fz-prompt-go');
 field.value=' ';field.oninput();assert(go.disabled);
 field.value='  طاولة ';field.oninput();assert(!go.disabled);
 form.onsubmit({preventDefault(){}});form.onsubmit({preventDefault(){}});
 assert.deepEqual(submitted,['طاولة']);
 const cancel=ui.confirmPiece('en');
 assert.deepEqual(doc.body.children.at(-1).children[0].children[2].children.map(x=>x.className),['fz-prompt-close','fz-prompt-go']);
 doc.body.children.at(-1).close();
 assert.equal(await cancel,false);
 const approve=ui.confirmPiece('ar');
 doc.body.children.at(-1).children[0].onsubmit({preventDefault(){}});
 assert.equal(await approve,true);
});

test('search lenses keep the field steady until a single native form submit',async()=>{
 const html=await(await get('/')).text();
 assert.match(html,/<button type="submit" id="app-lookup" data-name="search">[^]*?href="#i-search"/);
 assert.match(html,/<button id="submit-search"[^>]*type="submit"/);
 for(const section of ['shop','services']){
  const f=hubFixture('https://findzia.com/?project='+section),frame=f.frames.at(-1),calls=[];
  frame.contentWindow.FindziaHubBridge={action(name,data){
   if(name==='state')return {landing:false,query:'old',busy:false};
   if(name==='search'){assert.equal(f.node('#project-content').inert,false);calls.push(data.query)}
   return true;
  }};
  f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type:'ready'}});
  const field=f.node('#header-query');
  field.fire('focus');field.value='كيبورد';
  let kept=false;
  f.node('#submit-search').fire('pointerdown',{preventDefault(){kept=true}});
  assert(kept);assert.equal(calls.length,0);
  f.node('#header-search').fire('submit');
  assert.deepEqual(calls,['كيبورد']);
  assert.equal(f.node('#project-content').inert,false);
  field.value=' ';f.node('#header-search').fire('submit');assert.equal(calls.length,1);
 }
});
test('market return uses 30 idle minutes across frame and shell and waits for a visible, settled section',()=>{
 for(const section of ['shop','services']){
  const minute=60000,tasks=new Map(),childListeners={};let now=0,resets=0;
  const clock={Date:{now:()=>now},setTimeout(fn,delay){tasks.set(fn,now+delay);return fn},clearTimeout(fn){tasks.delete(fn)}};
  const advance=minutes=>{now+=minutes*minute;for(const [fn,end] of [...tasks])if(end<=now){tasks.delete(fn);fn()}};
  const f=hubFixture('https://findzia.com/?project='+section,{}, {},'market',clock),frame=f.frames.at(-1);
  frame.contentDocument={addEventListener:(name,fn)=>childListeners[name]=fn};
  const state={landing:false,results:true,busy:true,overlay:false,query:'Coffee'};
  frame.contentWindow.FindziaHubBridge={action(name){
   if(name==='state')return {...state};
   assert.equal(name,'expire-results');
   resets++;Object.assign(state,{landing:true,results:false,query:''});return true;
  }};
  const post=type=>f.listeners.message({origin:'https://findzia.com',source:frame.contentWindow,data:{findziaHub:true,type,...state}});
  post('ready');advance(32);assert.equal(resets,0);
  state.busy=false;post('header-state');
  advance(29);childListeners.scroll();advance(29);f.listeners['document-pointerdown']();
  advance(29);assert.equal(resets,0);
  state.overlay=true;post('header-state');advance(31);assert.equal(resets,0);
  state.overlay=false;post('header-state');
  advance(29);assert.equal(resets,0);
  f.document.hidden=true;advance(2);assert.equal(resets,0);
  f.document.hidden=false;f.listeners['document-visibilitychange']();
  assert.equal(resets,0);assert.equal(f.node('#header-query').value,'');
  assert.equal(f.html.dataset.activeProject,'market');
  assert.equal(f.html.attributes['data-section-workspace'],undefined);
  assert.ok(frame.hidden);
  advance(31);assert.equal(resets,0);
  f.groups['[data-experience]'].find(x=>x.dataset.experience===section).fire('click');
  assert.equal(f.html.dataset.activeProject,section);assert.equal(frame.hidden,false);
  assert.equal(f.frames.length,1);assert.equal(f.node('#header-query').value,'Coffee');
 }
});

test('sunset and wake update the shell and retained sections without changing the automatic preference',async()=>{
 const home=await (await get('/')).text();
 assert.match(home,/id="drawer-theme" data-theme-toggle/);
 assert.match(home,/href="#i-moon"/);
 const f=hubFixture('https://findzia.com/?project=space',{'findzia-appearance-v1':'auto'});
 f.groups['[data-experience]'][1].fire('click');
 f.groups['[data-experience]'][2].fire('click');
 assert.equal(f.frames.length,3);
 let sky='light';
 f.window.FindziaAppearance.resolve=mode=>({theme:mode==='auto'?sky:mode});
 const button=f.groups['[data-theme-toggle]'][0],tick=f.listeners['tick-30000'];
 const before=f.messages.length;
 tick();assert.equal(f.messages.length,before);
 sky='dark';tick();
 assert.equal(f.html.dataset.theme,'dark');
 assert.equal(button.attributes['aria-pressed'],'true');
 assert.equal(f.node('#hub-theme').value,'auto');
 assert.equal(f.stored.get('findzia-appearance-v1'),'auto');
 const updates=f.messages.slice(before);
 assert.equal(updates.length,3);
 assert(updates.every(m=>m.data.type==='appearance'&&m.data.theme==='auto'&&m.data.resolvedTheme==='dark'));
 tick();assert.equal(f.messages.length,before+3,'do not redraw unchanged frames');
 sky='light';f.document.hidden=true;tick();assert.equal(f.html.dataset.theme,'dark');
 f.document.hidden=false;f.listeners['document-visibilitychange']();
 assert.equal(f.html.dataset.theme,'light');
 assert.equal(f.html.dataset.activeProject,'services');
 assert.equal(f.frames.length,3);
});
test('drawer and appearance settings agree on manual overrides, reload and returning to automatic',()=>{
 const f=hubFixture(),toggle=f.groups['[data-theme-toggle]'][0],pref=f.node('#hub-theme');
 toggle.fire('click');assert.equal(pref.value,'dark');assert.equal(f.html.dataset.theme,'dark');
 assert.equal(toggle.attributes['aria-pressed'],'true');
 assert.equal(f.stored.get('findzia-appearance-v1'),'dark');
 assert.equal(hubFixture(undefined,Object.fromEntries(f.stored)).html.dataset.theme,'dark');
 f.listeners['tick-30000']();assert.equal(f.html.dataset.theme,'dark');
 toggle.fire('click');assert.equal(f.html.dataset.theme,'light');assert.equal(pref.value,'light');
 f.window.FindziaAppearance.resolve=mode=>({theme:mode==='auto'?'dark':mode});
 pref.value='auto';pref.fire('change');
 assert.equal(f.html.dataset.theme,'dark');assert.equal(f.stored.get('findzia-appearance-v1'),'auto');
 f.stored.set('findzia-appearance-v1','light');f.listeners.storage({key:'findzia-appearance-v1'});
 assert.equal(pref.value,'light');assert.equal(toggle.attributes['aria-pressed'],'false');
});
test('only the hub can sync night colors into embedded sections, with no search or mode change',()=>{
 for(const section of ['shop','services','space','account']){
  const f=projectFixture(section),data={type:'appearance',findziaHub:true,theme:'auto',resolvedTheme:'dark'};
  let calls=0;
  f.window.FindziaAppearance={
   resolve:()=>({theme:'light',source:'zone'}),
   apply:(root,state)=>{calls++;root.dataset.theme=f.document.documentElement.dataset.findziaTheme=state.theme}
  };
  const receive=source=>f.events.message({origin:'https://findzia.com',source,data});
  const select=f.node('[data-solar-mode]'),query=f.root.querySelector;
  select.value='auto';f.root.querySelector=s=>s==='[data-solar-mode]'?select:query(s);
  receive({});assert.equal(calls,0);
  receive(f.parent);receive(f.parent);
  assert.equal(calls,1);assert.equal(f.root.dataset.theme,'dark');
  assert.equal(f.document.documentElement.dataset.findziaTheme,'dark');
  assert.equal(f.stored.get('findzia-appearance-v1'),undefined);
  assert.equal(f.records.length,0);
 }
});

test('home, listings and embedded results ship the same palette and legible light and dark actions',()=>{
 const palette=read('../source/findzia-palette.css').trim();
 const home=read('../public/index.html').match(/href="(\/assets\/findzia-hub\.[a-f0-9]+\.css)"/)[1];
 const {hubBridge}=JSON.parse(read('../public/release.json'));
 const listing=read('../public/listings/index.html').match(/href="(\/assets\/findzia-listings\.[a-f0-9]+\.css)"/)[1];
 for(const url of [home,listing,hubBridge.style])assert.ok(read('../public'+url).includes(palette),url);
 const luminance=hex=>{
  const [r,g,b]=hex.match(/../g).map(pair=>parseInt(pair,16)/255)
   .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return .2126*r+.7152*g+.0722*b;
 };
 const modes=palette.match(/\{[^}]+\}/g);
 assert.equal(modes.length,2);
 for(const block of modes){
  const colors=Object.fromEntries([...block.matchAll(/--fz-ui-([\w-]+):\s*#([a-f0-9]{6})/ig)].map(([,key,value])=>[key,luminance(value)]));
  for(const [ink,bg] of [['on-action','action'],['text','paper'],['secondary','panel'],['action','panel']]){
   const ratio=(Math.max(colors[ink],colors[bg])+.05)/(Math.min(colors[ink],colors[bg])+.05);
   assert.ok(ratio>=4.5,ink+' on '+bg+' has insufficient contrast');
  }
 }
});

test('Space surfaces and photo controls use the shared day and night palette in the first layer',()=>{
 const {hubBridge}=JSON.parse(read('../public/release.json'));
 const css=read('../public'+hubBridge.style);
 const scene=css.match(/html\[data-space-scene\]\s*\{([^}]+)\}/)?.[1];
 assert.ok(scene);
 for(const [key,token] of Object.entries({paper:'app-paper',surface:'app-panel',text:'app-type',
  muted:'app-sub',wash:'app-soft',line:'fz-ui-line',sage:'app-green'})){
  assert.ok(scene.includes('--scene-'+key+':var(--'+token+')!important'),key);
 }
 const rules=css.slice(0,css.indexOf('@layer findzia-arabic'));
 assert.match(rules,/\.piece-selected-label[^{}]*\{[^}]*background:var\(--app-green\)!important;\s*color:var\(--app-on\)!important/);
 assert.match(rules,/\.piece-outline\s*\{[^}]*var\(--app-on\)[^}]*var\(--app-green\)/);
 assert.match(rules,/\.app-room-tool,\.compare-button[^{}]*\{[^}]*background:var\(--app-panel\)[^}]*color:var\(--app-type\)/);
 assert.match(rules,/\.original-results-bar[^{}]*\{[^}]*background:var\(--app-panel\)/);
});

test('marketplace keeps the main navigation on direct visits and tab switches',()=>{
 const path='/marketplace?country=KW&q=lamp';
 const view={path:()=>path};
 const f=hubFixture('https://findzia.com'+path,{}, {},'shop',{marketView:view});
 const tabs=f.groups['[data-experience]'];
 function visible(){
  assert.equal(f.node('#experience-nav').hidden,false);
  assert.equal(f.node('#market').hidden,false);
  assert.equal(f.node('#header-search').hidden,true);
  assert.equal(tabs[3].attributes['aria-current'],'true');
  assert.equal(f.location.pathname+f.location.search,path);
 }
 visible();
 assert.equal(f.frames.length,0);
 f.node('#open-menu').fire('click');
 assert.equal(f.node('#hub-menu').open,true);
 f.node('#hub-menu').close();
 tabs[1].fire('click');
 assert.equal(f.html.dataset.activeProject,'shop');
 assert.equal(f.node('#market').hidden,true);
 assert.equal(f.location.pathname,'/');
 assert.equal(f.location.searchParams.has('q'),false);
 assert.equal(f.frames.length,1);
 tabs[3].fire('click');
 visible();
 assert.equal(f.frames[0].hidden,true);
});
test('home and marketplace share the navigation while listing pages keep the gallery',async()=>{
 for(const path of ['/','/marketplace','/marketplace/']){
  const response=await get(path);
  assert.equal(response.status,200);
  const html=await response.text();
  for(const token of ['id="open-menu"','id="experience-nav"','data-go="shop"','id="app-market"','id="discover"','id="market-grid"','id="post-options"'])assert.ok(html.includes(token),token);
  assert.doesNotMatch(html,/id="photo-file"/);
 }
 for(const path of ['/listing','/sell']){
  const response=await get(path);
  assert.equal(response.status,200);
  const html=await response.text();
  assert.doesNotMatch(html,/id="experience-nav"/);
  assert.match(html,/id="photo-file" accept="image\/\*" multiple/);
  assert.match(html,/id="gallery"/);
 }
});

test('Space opens directly in a dedicated beta page and returns to products',async()=>{
 for(const path of ['/design','/design/']){
  const page=await (await get(path)).text();
  assert.match(page,/<title>Findzia Space · Beta<\/title>/);
  assert.match(page,/class="space-identity"/);
  const f=hubFixture('https://findzia.com'+path);
  assert.equal(f.html.dataset.activeProject,'space');
  assert.equal(f.node('#experience-nav').hidden,true);
  assert.equal(new URL(f.frames[0].src).pathname,'/space');
  f.node('#home-link').fire('click');
  assert.equal(f.location.pathname,'/');
  assert.equal(f.html.dataset.activeProject,'market');
  assert.equal(f.node('#experience-nav').hidden,false);
 }
});

test('marketplace keeps campaign URLs and restores the grid on home',()=>{
 const seen=[];
 const f=hubFixture('https://findzia.com/?utm_source=sample',{}, {},'market',{
  marketView:{show:()=>seen.push('open'),home:()=>seen.push('reset')}
 });
 assert.equal(f.node('#market').hidden,false);
 assert.equal(f.location.search,'?utm_source=sample');
 assert.equal(f.frames.length,0);
 f.node('#home-link').fire('click');
 assert.deepEqual(seen,['open','reset']);
 assert.equal(f.location.search,'?utm_source=sample');
});

test('marketplace and Smart Shopping have independent search fields and a common card grid',async()=>{
 const html=await(await get('/')).text();
 assert.match(html,/id="market-query"/);assert.match(html,/id="app-text"/);
 const ctx={window:{}};
 vm.runInNewContext(read('../source/findzia-home-copy.js'),ctx);
 const {get:translate,languages}=ctx.window.FindziaHomeCopy;
 for(const lang of languages)assert.ok(translate(lang,'storeSearch').trim(),lang);
 assert.match(translate('ar','storeSearch'),/المتاجر المحلية والعالمية/);
 assert.match(html,/grid-template-columns:repeat\(auto-fill,minmax\(min\(157px,45%\),1fr\)\)/);
 assert.doesNotMatch(html,/\.discover-cards [^{]*:only-child/);
});

test('empty inventory leaves the home categories visible and a filtered miss still offers reset',async()=>{
 const nodes=new Map();
 function node(id){
  if(!nodes.has(id))nodes.set(id,{
   form:{},addEventListener(){},hidden:false,value:'',children:[],get childElementCount(){return this.children.length},
   setAttribute(k,v){this[k]=v},toggleAttribute(k,v){if(v)this[k]=true;else delete this[k]},
   removeAttribute(k){delete this[k]},replaceChildren(...items){this.children=items},
   append(...items){this.children.push(...items)},querySelector(){return null}
  });
  return nodes.get(id);
 }
 const ctx={window:{},document:{getElementById:node,createElement:()=>node(Symbol())},
  Option:class{},location:new URL('https://findzia.com/'),history:{replaceState(){}},
  URL,URLSearchParams,AbortSignal,clearTimeout,fetch:async()=>({ok:true,json:async()=>({items:[],groups:[]})})};
 vm.runInNewContext(read('../source/app-market.js'),ctx);
 const discovery={close(){},search(){}};
 const view=ctx.window.FindziaMarket.mount({countries:['KW','SA'],initialCountry:'KW',onCountry:()=>discovery});
 view.show('ar','SA');
 assert.equal(node('discover').hidden,false);
 assert.equal(node('market-listings').hidden,true);
 ctx.location=new URL('https://findzia.com/marketplace?country=KW&view=latest');
 view.show('ar','KW');
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(node('market-state').children.at(-1).href,'/sell');
 ctx.location=new URL('https://findzia.com/marketplace?country=KW&view=latest&q=lamp');
 view.show('ar','KW');
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(node('market-title').textContent,'السوق');
 assert.equal(node('market-listings').hidden,false);
 assert.equal(typeof node('market-state').children.at(-1).onclick,'function');
});

test('only a confirmed search shortage gates Smart Shopping and Services, and a refill restores them',()=>{
 const f=hubFixture('https://findzia.com/?project=shop',{'findzia-lang':'ar'});
 const source=f.frames.at(-1).contentWindow;
 const send=(searches,guest=true,reserved=0)=>f.listeners.message({origin:'https://findzia.com',source,
   data:{findziaHub:true,type:'search-access',searches,reserved,guest}});
 const [design,shop,services]=f.groups['[data-experience]'];
 const locked=tab=>Object.hasOwn(tab.attributes,'data-credit-needed');
 send(0,false);send(null);send(0,true,1);
 assert.equal(locked(shop),false);
 send(0);
 assert.equal(locked(design),false);
 for(const tab of [shop,services]){
  assert.equal(locked(tab),true);
  assert.equal(tab.children.at(-1).textContent,'تحتاج رصيد');
 }
 f.node('#menu-home').fire('click');
 assert.equal(f.html.dataset.activeProject,'market');
 services.fire('click');
 assert.equal(f.html.dataset.activeProject,'account');
 assert.equal(new URL(f.frames.at(-1).src).searchParams.get('account'),'credits');
 send(1);
 assert.equal(locked(shop)||locked(services),false);
 shop.fire('click');
 assert.equal(f.html.dataset.activeProject,'shop');
});

test('classic menu opens each account view and dismisses to the site on close',()=>{
 for(const [item,page] of Object.entries({account:'home',activity:'activity',plans:'plans',settings:'settings',help:'ask',about:'about'})){
  const f=hubFixture('https://findzia.com/',{'findzia-lang':'en'});
  f.node('#open-menu').fire('click');
  assert.equal(f.node('#classic-activity').textContent,'My activity');
  f.node('#classic-'+item).fire('click');
  assert.equal(f.node('#hub-menu').open,false);
  const frame=f.frames.at(-1);
  assert.equal(new URL(frame.src).searchParams.get('menuPage'),page);
  f.listeners.message({origin:f.location.origin,source:frame.contentWindow,data:{findziaHub:true,type:'close'}});
  assert.equal(f.node('#hub-menu').open,false);
  assert.equal(f.node('#projects').inert,true);
 }
});

test('the website FAQ and the assistant share the current topics',async()=>{
 const {topics}=JSON.parse(read('../source/findzia-support.json'));
 const page=await (await get('/support')).text();
 assert.doesNotMatch(page,/SUPPORT_WEB|\{packs\}/);
 for(const id of ['listing','market','phone','messages','services','credits','bulk','status','payment','saved']){
  const entry=topics.find(t=>t.id===id);
  assert.ok(entry,id);
  for(const lang of ['en','ar'])assert.ok(page.includes(entry[lang].question),id);
 }
});
