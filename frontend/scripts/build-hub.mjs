// The unified home is assembled after both independent storefront builds.
// Keep product search on /search, with the previous trial/original alias intact.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const base=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const source=resolve(base,'source'),out=resolve(base,'public');
const manifest=JSON.parse(readFileSync(resolve(out,'release.json'),'utf8'));
const hash=body=>createHash('sha256').update(body).digest('hex');
function emit(url,file,body,type,immutable=false){body=Buffer.from(body);const path=resolve(out,file);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,body);manifest.routes[url]={file,sha256:hash(body),type,immutable};return url;}
const files={
 'market-tiles.webp':'hub-art/market-tiles.webp','market-more.webp':'hub-art/market-more.webp',
 'market-spot.webp':'hub-art/market-spot.webp',
 ...Object.fromEntries(Array.from({length:9},(_,i)=>['market-spot-'+(i+1)+'.webp','hub-art/market-spot-'+(i+1)+'.webp'])),
 // Apple artwork: https://developer.apple.com/assets/elements/badges/download-on-the-app-store.svg
 'app-store.svg':'hub-art/app-store.svg',
 'findzia-ios-icon.webp':'hub-art/findzia-ios-icon.webp',
 'findzia-ios-qr.webp':'hub-art/findzia-ios-qr.webp',
 'home-atelier.webp':'hub-art/home-atelier.webp',
 'home-calm.webp':'hub-art/home-calm.webp','retail-display.webp':'hub-art/retail-display.webp','home-carpentry.webp':'hub-art/home-carpentry.webp',
 'findzia-home-copy.js':'findzia-home-copy.js','findzia-home-focus.js':'findzia-home-focus.js',
 'findzia-listings.js':'findzia-listings.js','findzia-listings.css':'findzia-listings.css',
 'findzia-boot.js':'findzia-boot.js','findzia-hub-bridge.css':'findzia-hub-bridge.css','findzia-hub.css':'findzia-hub.css','findzia-hub.js':'findzia-hub.js','findzia-hub-bridge.js':'findzia-hub-bridge.js'
};
// Only ship the two display labels and local keys, without search and filter metadata.
function listingCategories(){
 const topics=JSON.parse(readFileSync(resolve(source,'discover-topics.json'),'utf8'));
 const layout=JSON.parse(readFileSync(resolve(source,'listing-layout.json'),'utf8'));
 function branch(specs){
  return Object.entries(specs).map(([id,value])=>{
   const spec=typeof value==='string'?{topic:value}:value;
   let node={children:topics};
   if(spec.topic)for(const part of spec.topic.split('.'))node=node.children[part];
   const {en,ar}=spec.topic?{...node,...spec}:spec;
   const children=spec.children??Object.fromEntries(Object.keys(spec.topic?node.children||{}:{}).map(k=>[k,spec.topic+'.'+k]));
   if(!en||!ar)throw Error('Missing category name: '+id);
   const row=[id,en,ar];
   if(Object.keys(children).length)row.push(branch(children));
   return row;
  });
 }
 return branch(layout);
}
const assets={};
// Static editorial page, independent of queries, search providers and user data.
emit('/guides','guides/index.html',readFileSync(resolve(source,'buying-guide.html')),'html');
manifest.routes['/guides/']=manifest.routes['/guides'];
emit('/sms/delivery-v2.js','sms/delivery-v2.js',readFileSync(resolve(source,'sms-delivery-v2.js')),'js');
emit('/sms/verify','sms/verify.html','<!doctype html><html lang="en"><meta charset="utf-8"><title>Findzia</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{background:#f7f6f0;color:#20362d;text-align:center;font:17px system-ui;margin:24vh auto;padding:1rem}h1{font:600 42px Georgia,serif;letter-spacing:-2px}a{display:inline-block;margin:1rem auto;padding:.85rem 1.5rem;border-radius:2rem;background:#24533f;color:white;text-decoration:none}a[hidden]{display:none}.grecaptcha-badge{visibility:hidden!important}#sms-status{display:flex;align-items:center;justify-content:center;gap:.6rem}#sms-status[aria-busy=true]:before{content:"";width:1rem;height:1rem;border:2px solid #24533f;border-right-color:transparent;border-radius:50%}#sms-status.sent:before{content:"✓";color:#24533f}@media(prefers-reduced-motion:no-preference){#sms-status[aria-busy=true]:before{animation:turn .8s linear infinite}}@keyframes turn{to{transform:rotate(1turn)}}small{display:block;margin-top:1rem;color:#52645b;font-size:13px}html:lang(ar) [lang=en],html:not(:lang(ar)) [lang=ar]{display:none}</style><main><h1>Findzia</h1><p role="status" id="sms-status" aria-busy="true">…</p><a hidden id="sms-return">Return to Findzia</a><small><span lang="en">This site is protected by reCAPTCHA.</span><span lang="ar">هذا الموقع محمي بواسطة <bdi>reCAPTCHA</bdi>.</span></small></main><script type="module" src="/sms/delivery-v2.js"></script></html>','html');
const siteMarkets=JSON.parse(readFileSync(resolve(source,'findzia-markets.json'),'utf8'));
for(const [key,path] of Object.entries(files)){
 let body=readFileSync(resolve(source,path));
 // The app controls load before any of the frame scripts. First CSS layer
 // takes precedence over the embedded storefronts' older !important rules.
 const combine=names=>Buffer.concat(names.flatMap(name=>[readFileSync(resolve(source,name)),Buffer.from('\n')]));
 if(key==='findzia-hub.css')body=combine(['findzia-palette.css',path,'app-drawer.css','market-home.css','listing-picker.css']);
 if(key==='findzia-listings.css')body=combine(['findzia-palette.css',path,'listing-chat.css','listing-picker.css']);
 if(key==='findzia-listings.js'){
  const code=combine(['app-idle.js','listing-dates.js','listing-photo.js','offer-preview.js',path,'listing-chat.js','listing-bulk.js']).toString();
  body=Buffer.from(code.replace('/* FINDZIA_LISTING_CATEGORIES */ []',()=>JSON.stringify(listingCategories())));
 }
 if(key==='findzia-hub.js'){
  const topics=JSON.parse(readFileSync(resolve(source,'discover-topics.json'),'utf8'));
  const options=JSON.parse(readFileSync(resolve(source,'discover-options.json'),'utf8'));
  const code=combine(['offer-preview.js','app-idle.js','app-drawer.js','listing-dates.js','app-market.js','listing-photo.js','app-discover.js',path]).toString();
  body=Buffer.from(code.replace('/* FINDZIA_DISCOVER_TOPICS */ {}',()=>JSON.stringify(topics))
   .replace('/* FINDZIA_DISCOVER_OPTIONS */ {}',()=>JSON.stringify(options)));
 }
 if(key==='findzia-hub-bridge.js')body=combine(['listing-dates.js','offer-preview.js','app-packs.js','app-products.js','app-room.js',path]);
 if(key==='findzia-hub-bridge.css')body=combine(['findzia-palette.css','app-interiors.css',path]);
 if(key==='findzia-listings.js'||key==='findzia-hub.js')body=Buffer.from(body.toString().replace('/* FINDZIA_MARKETS */ {}',JSON.stringify(siteMarkets)));
 if(key==='findzia-hub-bridge.css')body=Buffer.concat([body,readFileSync(resolve(source,'findzia-experience.css'))]);if(key.endsWith('.css'))body=Buffer.from(body.toString().replace(/__ASSET_(.*?)__/g,(_,name)=>{if(!assets[name])throw Error('Missing CSS asset '+name);return assets[name]}));const ext=key.split('.').at(-1),file='assets/'+key.replace('.'+ext,'.'+hash(body).slice(0,16)+'.'+ext);
 assets[key]=emit('/'+file,file,body,ext,true);
}
const fonts='<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Cairo:wght@400..800&display=swap" rel="stylesheet">';
const pageActivity=readFileSync(resolve(source,'page-activity.html'),'utf8');
const bridgeTags=pageActivity+`${fonts}<script src="${assets['findzia-home-copy.js']}"></script><script defer src="${assets['findzia-home-focus.js']}"></script><link rel="stylesheet" href="${assets['findzia-hub-bridge.css']}"><script src="${assets['findzia-hub-bridge.js']}"></script>`;
manifest.hubBridge={fonts,script:assets['findzia-hub-bridge.js'],style:assets['findzia-hub-bridge.css'],copy:assets['findzia-home-copy.js'],focus:assets['findzia-home-focus.js']};
// Keep original account and billing modules in each project.
const originalEntry=manifest.routes['/'];
let original=readFileSync(resolve(out,originalEntry.file),'utf8').replace('<link rel="canonical" href="https://findzia.com/">','<link rel="canonical" href="https://findzia.com/search">');
original=original.replace('<head>','<head>'+bridgeTags);
emit('/search','search/index.html',original,'html');manifest.routes['/search/']=manifest.routes['/search'];
for(const url of ['/pages/findzia','/jp','/jp/'])manifest.routes[url]=manifest.routes['/search'];
manifest.routes['/trial/original']={...manifest.routes['/search'],preview:true};manifest.routes['/trial/original/']=manifest.routes['/trial/original'];
// Existing One and Services keep their paths and get a route back to the unified home.
for(const url of ['/trial/one-55321448a0352f1ff18b','/trial/services']){
 const entry=manifest.routes[url];if(!entry)throw Error('Missing project route: '+url);
 const html=readFileSync(resolve(out,entry.file),'utf8').replace('<head>','<head>'+bridgeTags);
 writeFileSync(resolve(out,entry.file),html);for(const route of Object.values(manifest.routes))if(route.file===entry.file)route.sha256=hash(html);
}
const analytics=[...original.matchAll(/<script src="[^"]*findzia-(?:ads|analytics)\.[^"]+" defer><\/script>/g)].map(match=>match[0]).join('');
// The Arabic seller campaign has its own lightweight page, separate from the market.
const sellerStart=readFileSync(resolve(source,'seller-start.html'),'utf8')
 .replace('__PALETTE__',()=>readFileSync(resolve(source,'findzia-palette.css'),'utf8'))
 .replace('__FONTS__',()=>fonts).replace('__ACTIVITY__',()=>pageActivity)
 .replace('__ANALYTICS__',()=>analytics)
 .replace(/__ASSET_(.*?)__/g,(_,name)=>{if(!assets[name])throw Error('Missing seller asset: '+name);return assets[name];});
emit('/sell/start','sell/start/index.html',sellerStart,'html');
manifest.routes['/sell/start/']=manifest.routes['/sell/start'];
let html=readFileSync(resolve(source,'findzia-hub.html'),'utf8').replace('__ANALYTICS__',analytics);
html=html.replace(/__ASSET_(.*?)__/g,(_,name)=>{if(!assets[name])throw Error('Missing hub asset: '+name);return assets[name];});
if(/__ASSET_|__ANALYTICS__/.test(html))throw Error('Unresolved hub asset');
// Build one app-style home. The former preview remains a non-indexable alias.
const listingCreationEnabled=true;
const trialPath='/trial/app-6f2b91';
const trialModule=name=>readFileSync(resolve(source,'app-preview.'+name),'utf8');
html=html.replace('<html ','<html data-home-project="market" ')
 .replace(/<link rel="preload" as="image"[^>]+>/,'')
 .replace(/<section class="home-hero"[^]*?<\/section>/,'')
 .replace(/<nav hidden id="experience-nav"[^]*?<\/nav>/,()=>trialModule('html'))
 .replace('</head>',()=>pageActivity+'<style>'+trialModule('css')+'</style></head>')
 .replace('</body>',()=>'<script>'+trialModule('js')+'</script></body>');
if(!listingCreationEnabled){
 const badge='<small class="listing-soon" data-label="soon">Soon</small>';
 html=html.replace('id="app-post" aria-haspopup="dialog" aria-controls="post-options"','id="app-post" disabled')
  .replace(/<svg class="post-icon"[^]*?<\/svg>/,badge)
  .replace(/<dialog id="post-options"[^]*?<\/dialog>/,'')
  .replace(/<a class="menu-add-listing" href="\/sell"[^]*?<\/a>/,
   '<span class="menu-add-listing" aria-disabled="true"><span data-label="post"></span> '+badge+'</span>');
}
emit('/','index.html',html,'html');manifest.routes['/index.html']=manifest.routes['/'];manifest.routes['/home']=manifest.routes['/'];manifest.routes['/home/']=manifest.routes['/'];
const preview=html.replace('<title>Findzia</title>','<title>Findzia</title><meta name="robots" content="noindex,nofollow,noarchive">');
emit(trialPath,'trial/app-preview/index.html',preview,'html');
manifest.routes[trialPath].preview=true;
manifest.routes[trialPath+'/']=manifest.routes[trialPath];
const accountScript = Object.keys(manifest.routes).find(path => /^\/assets\/findzia-account\.[a-f0-9]+\.js$/.test(path));
if (!accountScript) throw Error('Missing account module for listings');
let listingPage = readFileSync(resolve(source,'findzia-listings.html'),'utf8')
  .replace('</head>',()=>pageActivity+'</head>')
  .replace('__ACCOUNT__',accountScript).replace(/__ASSET_(.*?)__/g,(_,name)=>assets[name]);
if(!listingCreationEnabled){
 listingPage=listingPage.replace('id="listing-app"','id="listing-app" data-creation-paused')
  .replace('<section id="choose" class="panel">','<section id="choose" class="panel" hidden inert>')
  .replace('<section id="compose"','<section inert id="compose"')
  .replace('<a class="text-btn" href="/sell" data-t="again">إضافة إعلان</a>','<p data-t="soon"></p>');
}
emit('/sell','listings/index.html',listingPage,'html');
for(const path of ['/sell/','/listing','/listing/']) manifest.routes[path]=manifest.routes['/sell'];
// A separate entry for Findzia Space keeps the existing account, room and payment origin.
const design=html.replace('data-active-project="market"','data-active-project="space"')
 .replace('rel="canonical" href="https://findzia.com/"','rel="canonical" href="https://findzia.com/design"')
 .replace(/<meta property="og:title"[^>]*>/,'<meta property="og:title" content="Findzia Space — Home design · Beta">')
 .replace(/<meta name="description"[^>]*>/,'<meta name="description" content="صمّم مساحتك من صورة غرفتك مع Findzia Space.">')
 .replace(assets['retail-display.webp'],assets['home-calm.webp'])
 .replace('<title>Findzia</title>','<title>Findzia Space · Beta</title><meta name="robots" content="noindex,follow">');
emit('/design','design/index.html',design,'html');
manifest.routes['/design/']=manifest.routes['/design'];
const marketplace=html.replace('rel="canonical" href="https://findzia.com/"','rel="canonical" href="https://findzia.com/marketplace"')
 .replace('<title>Findzia</title>','<title>Findzia</title><meta name="robots" content="noindex,follow">');
emit('/marketplace','marketplace/index.html',marketplace,'html');
manifest.routes['/marketplace/']=manifest.routes['/marketplace'];
const sitemapEntry=manifest.routes['/sitemap.xml'];
const sitemap=readFileSync(resolve(out,sitemapEntry.file),'utf8').replace('</urlset>','<url><loc>https://findzia.com/search</loc></url></urlset>');writeFileSync(resolve(out,sitemapEntry.file),sitemap);sitemapEntry.sha256=hash(sitemap);
const healthEntry=manifest.routes['/healthz'];const health=JSON.parse(readFileSync(resolve(out,healthEntry.file),'utf8'));health.hub='20261021.1';health.projects={original:'/search',one:'/trial/one-55321448a0352f1ff18b',space:'/space',services:'/trial/services'};const healthBody=JSON.stringify(health);writeFileSync(resolve(out,healthEntry.file),healthBody);healthEntry.sha256=hash(healthBody);
manifest.hub='20261021.1';writeFileSync(resolve(out,'release.json'),JSON.stringify(manifest,null,2)+'\n');
console.log('Findzia Products, marketplace, services and Findzia Space.');
