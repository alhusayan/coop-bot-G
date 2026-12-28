import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withAppPacks } from '../spaces-proxy.mjs';
import { packLocales } from './locales.mjs';
import { applyCreditCopy } from './credit-locales.mjs';

const base = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = resolve(base, 'source'), dest = resolve(base, 'public');
const version = '156.7.89', api = 'https://api.findzia.com';
// Preserve the live section scope to avoid unnecessary DOM/storage changes.
const section = 'template--19963721449543__findzia_home_h4wBLq';
// Both original PSP files are shipped. Runtime selects one using Railway's
// FINDZIA_PAYMENT_PROVIDER; switching does not edit or rebuild certificate bytes.
const applePayHashes = {
  paddle: '2de7b483319c713bf649352f7f158f1fedbda92f546bebfe576ae0a2d2c526c6',
  myfatoorah: 'c15558d3e155e2031ef39b32775050c283b545d8575643181af3c3b9f03d46a3',
};
const expected = applePayHashes.paddle;
const hash = b => createHash('sha256').update(b).digest('hex');
const read = p => readFileSync(resolve(src, p));
const sourceReleases={home:read('findzia-home.liquid').toString().match(/FINDZIA_HOME_RELEASE=([0-9.]+)/)?.[1],shell:read('findzia-shell.js').toString().match(/FINDZIA_SHELL_RELEASE=([0-9.]+)/)?.[1]};
sourceReleases.boot=read('findzia-boot.js').toString().match(/FINDZIA_BOOT_RELEASE=([0-9.]+)/)?.[1];
sourceReleases.billing=read('findzia-billing.js').toString().match(/FINDZIA_BILLING_RELEASE=([0-9.]+)/)?.[1];
sourceReleases.subscriptions=read('findzia-subscriptions.js').toString().match(/FINDZIA_SUBSCRIPTIONS_RELEASE=([0-9.]+)/)?.[1];
sourceReleases.guide=read('findzia-filters.js').toString().match(/FINDZIA_GUIDE_RELEASE=([0-9.]+)/)?.[1];
sourceReleases.account=read('findzia-account.js').toString().match(/FINDZIA_ACCOUNT_RELEASE=([0-9.]+)/)?.[1];
sourceReleases.motion=read('findzia-motion.js').toString().match(/FINDZIA_MOTION_RELEASE=([0-9.]+)/)?.[1];
sourceReleases.motionCSS=read('findzia-motion.css').toString().match(/FINDZIA_MOTION_CSS_RELEASE=([0-9.]+)/)?.[1];
sourceReleases.support=read('findzia-support.js').toString().match(/FINDZIA_SUPPORT_RELEASE=([0-9.]+)/)?.[1];
sourceReleases.i18n=read('findzia-i18n.js').toString().match(/FINDZIA_I18N_RELEASE=([0-9.]+)/)?.[1];
sourceReleases.japanEntry=read('findzia-i18n.js').toString().match(/FINDZIA_JAPAN_ENTRY=([0-9.]+)/)?.[1];
sourceReleases.storeScene=read('findzia-store-scene.js').toString().match(/FINDZIA_STORE_SCENE_RELEASE=([0-9.]+)/)?.[1];
sourceReleases.camera=read('findzia-camera.js').toString().match(/FINDZIA_CAMERA_RELEASE=([0-9.]+)/)?.[1];
sourceReleases.wait=read('findzia-wait.js').toString().match(/FINDZIA_WAIT_RELEASE=([0-9.]+)/)?.[1];
sourceReleases.photoIntake=read('findzia-home.liquid').toString().match(/FINDZIA_PHOTO_INTAKE_RELEASE=([0-9.]+)/)?.[1];
sourceReleases.choice=read('findzia-choice.js').toString().match(/FINDZIA_CHOICE_RELEASE=([0-9.]+)/)?.[1];
sourceReleases.choiceTrial=read('findzia-choice-trial.js').toString().match(/FINDZIA_CHOICE_RELEASE=([0-9.]+)/)?.[1];
if(sourceReleases.choiceTrial!=='157.0.16')throw Error('Findzia One release mismatch.');
const uiLocales = packLocales(applyCreditCopy(JSON.parse(read('findzia-locales.json').toString('utf8')),JSON.parse(read('findzia-credit-copy.json').toString('utf8'))));
if(uiLocales.version!==version || sourceReleases.i18n!==version)throw Error('UI translation release mismatch.');
sourceReleases.focus=read('findzia-focus.js').toString().match(/FINDZIA_FOCUS_RELEASE=([0-9.]+)/)?.[1];
if(JSON.parse(read('findzia-support.json').toString('utf8')).version!=='156.7.62')throw Error('Support knowledge release mismatch.');
const packageVersion=JSON.parse(readFileSync(resolve(base,'package.json'),'utf8')).version;
if(packageVersion!==version)throw Error('Release mismatch: replace frontend/package.json and frontend/scripts/build.mjs together.');
if(sourceReleases.boot!=='156.7.43')throw Error('Release mismatch: expected frontend/source/findzia-boot.js version 156.7.43.');
for(const [key,file] of [['support','findzia-support.js'],['focus','findzia-focus.js'],['home','findzia-home.liquid'],['shell','findzia-shell.js'],['billing','findzia-billing.js'],['subscriptions','findzia-subscriptions.js'],['guide','findzia-filters.js'],['account','findzia-account.js'],['motion','findzia-motion.js'],['motionCSS','findzia-motion.css']]){
  const expectedVersion=['home','billing'].includes(key)?version:['account','motion','support','focus'].includes(key)?'156.7.62':key==='subscriptions'?'156.7.60':key==='motionCSS'?'156.7.53':key==='guide'?'156.7.48':'156.7.43';
  if(sourceReleases[key]!==expectedVersion)throw Error('Release mismatch: replace frontend/source/'+file+' with version '+expectedVersion+'.');
}
const routes = {};
rmSync(dest, {recursive:true, force:true}); mkdirSync(dest, {recursive:true});
function emit(url, file, bytes, type, immutable=false) {
  bytes = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  const path = resolve(dest,file); mkdirSync(dirname(path),{recursive:true}); writeFileSync(path,bytes);
  routes[url] = {file,sha256:hash(bytes),type,immutable}; return url;
}
const assets = new Map();
for (const name of ['findzia-services-catalog.js','findzia-services-state.js','findzia-services.js','findzia-services.css','findzia-store-scene.js','findzia-store-scene.css','findzia-photo-history.js','findzia-camera.js','findzia-camera-trial.js','findzia-camera.css','findzia-wait.js','findzia-choice.js','findzia-choice.css','findzia-choice-trial.js','findzia-choice-trial.css','findzia-one-catalog.js','findzia-ads.js','findzia-analytics.js','findzia-support.js','findzia-focus.js','findzia-account.js','findzia-subscriptions.js','findzia-billing.js','findzia-filters.js','findzia-i18n.js','findzia-shell.js','findzia-product-details.css','findzia-hero-type.css','findzia-migration.js','findzia-standalone.css','findzia-motion.js','findzia-motion.css']) {
  let bytes=read(name);
  if(name==='findzia-billing.js')bytes=Buffer.from(withAppPacks(bytes.toString()));
  if(name==='findzia-services.css')bytes=Buffer.from(bytes.toString().replaceAll('__FINDZIA_SECTION__',section));
  if(name==='findzia-store-scene.js'){const art=JSON.parse(read('findzia-store-art.json'));bytes=Buffer.from(bytes.toString().replace('/* STORE_ART */ null',()=>JSON.stringify(Object.fromEntries(Object.entries(art).map(([key,value])=>[key,value.src])))));}
  if(name==='findzia-support.js')bytes=Buffer.from(bytes.toString().replace('/* SUPPORT_KNOWLEDGE */ null',()=>JSON.stringify(JSON.parse(read('findzia-support.json').toString('utf8')))));
  if(name==='findzia-support.js')bytes=Buffer.concat([read('findzia-contact.js'),Buffer.from('\n'),bytes]);
  if(name==='findzia-i18n.js')bytes=Buffer.from(bytes.toString().replace('/* UI_TRANSLATIONS */ null',()=>JSON.stringify(uiLocales)));
  const ext=name.split('.').at(-1), file='assets/'+name.replace('.'+ext,'.'+hash(bytes).slice(0,16)+'.'+ext);
  assets.set(name,emit('/'+file,file,bytes,ext,true));
}
const applePayFiles = {};
for (const [provider, sha256] of Object.entries(applePayHashes)) {
  const bytes = read('apple-pay/'+provider);
  if (bytes.length!==9094 || hash(bytes)!==sha256) throw Error('Apple Pay original file mismatch: '+provider);
  const file = 'apple-pay/'+provider;
  mkdirSync(resolve(dest,'apple-pay'),{recursive:true});
  writeFileSync(resolve(dest,file),bytes);
  // These private build assets are not HTTP routes. Only the selected file
  // is exposed at the official well-known path by server.mjs.
  applePayFiles[provider] = {file,sha256};
}
const association=read('apple-pay/paddle');
emit('/.well-known/apple-developer-merchantid-domain-association','.well-known/apple-developer-merchantid-domain-association',association,'txt');

import { withAppResults } from './app-results.mjs';
let home=read('findzia-home.liquid').toString('utf8');
home=withAppResults(home);
home=home.replace(/{% comment %}[\s\S]*?{% endcomment %}/g,'').replace(/{% schema %}[\s\S]*?{% endschema %}/g,'');
const values = new Map([
  ['{{ section.id }}',section],
  ["{{ section.settings.api_base_url | default: 'https://coop-bot-g-production.up.railway.app' | json }}",JSON.stringify(api)],
  ['{{ localization.country.iso_code | json }}','""'],
  ['{{ localization.country.name | json }}','""'],
  ["{{ 'now' | date: '%Y' }}",'2026'],
  ["{{ shop.terms_of_service.url | default: '/policies/terms-of-service' | escape }}",'/policies/terms-of-service'],
  ["{{ shop.privacy_policy.url | default: '/policies/privacy-policy' | escape }}",'/policies/privacy-policy'],
  ["{{ shop.refund_policy.url | default: '/policies/refund-policy' | escape }}",'/policies/refund-policy'],
]);
for (const [token,value] of values) home=home.split(token).join(value);
home=home.replace(/{{ '([^']+)' \| asset_url }}/g,(_,name)=>{
  if(!assets.has(name))throw Error('Unknown asset '+name); return assets.get(name);
});
if (/\{[{%]/.test(home)) throw Error('Unresolved Liquid template expression');

const baseline=`*,*::before,*::after{box-sizing:border-box}html{background:#f4f3f1;color-scheme:light;font-size:16px;-webkit-text-size-adjust:100%}body{margin:0;background:#f4f3f1;color:#24322c;font:16px/1.5 Arial,sans-serif}button,input,select,textarea{font:inherit}button{cursor:pointer}img,svg{vertical-align:middle}button:disabled{cursor:default}[hidden]{display:none!important}html[data-findzia-theme="dark"],html[data-findzia-theme="dark"] body{background:#111917;color:#eef2ed;color-scheme:dark}a{color:inherit}dialog{color:inherit}body>main{min-width:0}button:focus-visible,a:focus-visible{outline:2px solid #b97944;outline-offset:3px}`;
const legalCSS=`.legal{max-width:820px;margin:auto;padding:32px 24px 64px;line-height:1.8}.legal header{display:flex;justify-content:space-between;align-items:center;gap:24px;margin-bottom:40px}.legal .brand{font-family:Georgia,serif;font-size:36px;text-decoration:none;letter-spacing:-1px}.legal article{overflow-wrap:anywhere}.legal h1{font-size:30px;line-height:1.25}.legal h2,.legal h3{line-height:1.4;margin-top:32px}.legal article a{color:#8b4f25}.legal footer{margin-top:40px;border-top:1px solid #dce1da;padding-top:20px}.legal footer nav{display:flex;flex-wrap:wrap;gap:16px;font-size:14px}html[data-findzia-theme="dark"] .legal article a{color:#f5c291}html[data-findzia-theme="dark"] .legal footer{border-color:#3c4a41}`;
function page(body,title,canonical,extraStyle='') {
  return `<!doctype html>\n<html lang="en"><head><script src="${assets.get('findzia-ads.js')}" defer></script><script src="${assets.get('findzia-analytics.js')}" defer></script><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="description" content="Find products with a photo or a few words. Compare local and global stores with Findzia."><meta name="theme-color" content="#101b17"><script data-findzia-boot>${read('findzia-boot.js').toString()}</script><title>${title}</title><link rel="canonical" href="https://findzia.com${canonical}"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="preconnect" href="https://api.findzia.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><style>${baseline}${extraStyle}</style><link rel="stylesheet" href="${assets.get('findzia-motion.css')}"><script src="${assets.get('findzia-motion.js')}" defer></script></head><body>${body}</body></html>\n`;
}
// The wrapper IDs match the original scoped CSS; no Shopify runtime is loaded.
emit('/','index.html',page(`<link rel="stylesheet" href="${assets.get('findzia-standalone.css')}"><script src="${assets.get('findzia-migration.js')}"></script><main id="MainContent"><div class="shopify-section section-findzia-home" id="shopify-section-${section}">${home}</div></main>`,'Findzia — See it. Find it.','/'),'html');
// An unlisted trial uses a separate template; public home remains unchanged.
const trialConfig=JSON.parse(readFileSync(resolve(base,'trial.json'),'utf8'));
if(!/^\/trial\/one-[a-f0-9]{20}$/.test(trialConfig.path))throw Error('Invalid trial path');
let trialHome=read('findzia-one.liquid').toString('utf8').replace(/{% comment %}[\s\S]*?{% endcomment %}/g,'').replace(/{% schema %}[\s\S]*?{% endschema %}/g,'');
for(const [token,value] of values)trialHome=trialHome.split(token).join(value);
trialHome=trialHome.replace(/{{ '([^']+)' \| asset_url }}/g,(_,name)=>{if(!assets.has(name))throw Error('Unknown trial asset '+name);return assets.get(name);});
trialHome=trialHome.replace('class="fz-home"','class="fz-home" data-choice-preview="true"');
if(!trialHome.includes('data-choice-preview="true"')||/\{[{%]/.test(trialHome))throw Error('Invalid trial template');
let trialHTML=page(`<link rel="stylesheet" href="${assets.get('findzia-standalone.css')}"><script src="${assets.get('findzia-migration.js')}"></script><main id="MainContent"><div class="shopify-section section-findzia-home" id="shopify-section-${section}">${trialHome}</div></main>`,'Findzia — Test page','/');
for(const name of ['findzia-ads.js','findzia-analytics.js'])trialHTML=trialHTML.replace(`<script src="${assets.get(name)}" defer></script>`,'');
trialHTML=trialHTML.replace(/<link rel="canonical"[^>]*>/,'<meta name="robots" content="noindex, nofollow, noarchive"><meta name="referrer" content="no-referrer">');
emit(trialConfig.path,'trial/one.html',trialHTML,'html');
routes[trialConfig.path].preview=true;
routes[trialConfig.path+'/']=routes[trialConfig.path];
// Services trial reuses the original brand CSS, menu, account and credit modules.
// Product-search scripts are absent from this separate page.
const serviceStyles=[...home.matchAll(/<style\b[^>]*>[\s\S]*?<\/style>/g)].map(m=>m[0]).join('\n');
const compressedBrand=home.match(/<script>\(function\(\)\{var s=[\s\S]*?<\/script>/)?.[0];
if(!compressedBrand)throw Error('Original brand stylesheet missing');
let serviceHeader=home.match(/<header class="fz-dark-header">[\s\S]*?<\/header>/)?.[0];
if(!serviceHeader)throw Error('Original header missing');
serviceHeader=serviceHeader.replace('<div class="fz-brand"','<a href="/" class="fz-brand"').replace('SHOP A BRIGHTER YOU</span></div>','SHOP A BRIGHTER YOU</span></a>');
const serviceAssets=Object.fromEntries(['i18n','support','account','billing'].map(name=>[name,assets.get('findzia-'+name+'.js')]));
serviceAssets.state=assets.get('findzia-services-state.js');
serviceAssets.catalog=assets.get('findzia-services-catalog.js');
serviceAssets.images=Object.fromEntries(['ac','plumbing','electrical','cleaning','moving','garden','carpentry','bicycle'].map(name=>{
 const bytes=read(({carpentry:'hub-art/home-carpentry.webp',bicycle:'hub-art/cycle-workshop.webp'})[name]||'services-art/'+name+'.webp'),file='assets/service-'+name+'.'+hash(bytes).slice(0,16)+'.webp';
 return [name,emit('/'+file,file,bytes,'webp',true)];
}));
const serviceBody=`<style data-services-brand></style>${compressedBrand}${serviceStyles}<link rel="stylesheet" href="${assets.get('findzia-services.css')}"><div id="shopify-section-${section}"><section class="fz-home" id="findzia-home-${section}" data-services data-services-version="20261016-camera-reset" data-lang="en" dir="ltr" data-home-state="empty" data-theme="light" data-service-assets='${JSON.stringify(serviceAssets)}'><div class="fz-dark-home" data-dark-home>${serviceHeader}</div><dialog class="fz-dark-menu" id="fz-dark-menu-${section}" data-dark-menu aria-label="Menu"><div class="fz-dark-menu-head"><h2>Menu</h2><button class="fz-dark-menu-close" type="button" data-dark-menu-close aria-label="Close">×</button></div></dialog>${read('findzia-services.html')}</section></div><script type="module" src="${assets.get('findzia-services.js')}"></script>`;
let serviceHTML=page(serviceBody,'Findzia Services — Find your specialist','/trial/services');
for(const name of ['findzia-ads.js','findzia-analytics.js'])serviceHTML=serviceHTML.replace(`<script src="${assets.get(name)}" defer></script>`,'');
serviceHTML=serviceHTML.replace(/<link rel="canonical"[^>]*>/,'<meta name="robots" content="noindex, nofollow, noarchive">').replace('Find products with a photo or a few words. Compare local and global stores with Findzia.','Find local service providers and contact specialists directly with Findzia.');
emit('/trial/services','trial/services.html',serviceHTML,'html');
routes['/trial/services'].preview=true;
routes['/trial/services/']=routes['/trial/services'];
// Keep known landing links working; unknown routes remain a real 404.
routes['/index.html']=routes['/']; routes['/pages/findzia']=routes['/'];
routes['/jp']=routes['/']; routes['/jp/']=routes['/'];
// The private page is served only after the link check in server.mjs.
writeFileSync(resolve(dest,'price-lab.html'),read('price-lab.html'));
const policies=[['terms-of-service','Terms of Service'],['privacy-policy','Privacy Policy'],['refund-policy','Refund Policy']];
const nav=policies.map(([slug,title])=>`<a href="/policies/${slug}">${title}</a>`).join('');
for (const [slug,title] of policies) {
  const body=read('policies/'+slug+'.html').toString('utf8');
  const html=page(`<main class="legal"><header><a class="brand" href="/">Findzia</a><a href="/">Back to search</a></header><article>${body}</article><footer><nav>${nav}</nav></footer></main>`,title+' — Findzia','/policies/'+slug,legalCSS);
  emit('/policies/'+slug,'policies/'+slug+'.html',html,'html');
  routes['/policies/'+slug+'/']=routes['/policies/'+slug];
}
// Share the website FAQ with in-app Help. Pack prices are supplied by the live assistant.
const webFAQ=JSON.parse(read('findzia-support.json').toString()).topics.filter(t=>t.id!=='packs');
const supportPage=read('support.html').toString().replace('/* CONTACT_FORM */',()=>read('findzia-contact.js').toString()).replace('/* SUPPORT_WEB */[]',()=>JSON.stringify(webFAQ).replaceAll('<','\\u003c'));
emit('/support','support.html',supportPage,'html');
routes['/support/']=routes['/support'];
emit('/404.html','404.html',page('<main class="legal"><h1>Page not found</h1><p><a href="/">Back to Findzia</a></p></main>','Page not found — Findzia','/',legalCSS),'html');
emit('/favicon.svg','favicon.svg','<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#20352a"/><text x="14" y="48" fill="#f7f7f3" font-family="Georgia,serif" font-size="49">F</text><circle cx="49" cy="16" r="4" fill="#ef9d57"/></svg>','svg');
emit('/robots.txt','robots.txt','User-agent: *\nAllow: /\nDisallow: /healthz\nDisallow: /trial/\nSitemap: https://findzia.com/sitemap.xml\n','txt');
emit('/sitemap.xml','sitemap.xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+['/','/support',...policies.map(([s])=>'/policies/'+s)].map(p=>'<url><loc>https://findzia.com'+p+'</loc></url>').join('')+'</urlset>','xml');
emit('/healthz','health.json',JSON.stringify({ok:true,service:'findzia-frontend',version,sourceReleases}),'json');
writeFileSync(resolve(dest,'release.json'),JSON.stringify({version,api,section,apple_pay_file_sha256:expected,apple_pay_files:applePayFiles,routes},null,2)+'\n');
console.log(`Built Findzia ${version}: ${Object.keys(routes).length} routes, both original Apple Pay files verified.`);
