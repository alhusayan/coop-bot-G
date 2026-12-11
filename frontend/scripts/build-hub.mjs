// The unified home is assembled after both independent storefront builds.
// Keep product search on /search, with the previous trial/original alias intact.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
const base=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const source=resolve(base,'source'),out=resolve(base,'public');
const manifest=JSON.parse(readFileSync(resolve(out,'release.json'),'utf8'));
const hash=body=>createHash('sha256').update(body).digest('hex');
function emit(url,file,body,type,immutable=false){body=Buffer.from(body);const path=resolve(out,file);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,body);manifest.routes[url]={file,sha256:hash(body),type,immutable};return url;}
const files={
 'home-atelier.webp':'hub-art/home-atelier.webp',
 'home-calm.webp':'hub-art/home-calm.webp','retail-display.webp':'hub-art/retail-display.webp','home-carpentry.webp':'hub-art/home-carpentry.webp',
 'findzia-home-copy.js':'findzia-home-copy.js','findzia-home-focus.js':'findzia-home-focus.js',
 'findzia-listings.js':'findzia-listings.js','findzia-listings.css':'findzia-listings.css',
 'findzia-boot.js':'findzia-boot.js','findzia-hub-bridge.css':'findzia-hub-bridge.css','findzia-hub.css':'findzia-hub.css','findzia-hub.js':'findzia-hub.js','findzia-hub-bridge.js':'findzia-hub-bridge.js'
};
const assets={};
const siteMarkets=JSON.parse(readFileSync(resolve(source,'findzia-markets.json'),'utf8'));
for(const [key,path] of Object.entries(files)){
 let body=readFileSync(resolve(source,path));
 if(key==='findzia-listings.js'||key==='findzia-hub.js')body=Buffer.from(body.toString().replace('/* FINDZIA_MARKETS */ {}',JSON.stringify(siteMarkets)));
 if(key==='findzia-hub-bridge.css')body=Buffer.concat([body,readFileSync(resolve(source,'findzia-experience.css'))]);if(key.endsWith('.css'))body=Buffer.from(body.toString().replace(/__ASSET_(.*?)__/g,(_,name)=>{if(!assets[name])throw Error('Missing CSS asset '+name);return assets[name]}));const ext=key.split('.').at(-1),file='assets/'+key.replace('.'+ext,'.'+hash(body).slice(0,16)+'.'+ext);
 assets[key]=emit('/'+file,file,body,ext,true);
}
const fonts='<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Cairo:wght@400..800&display=swap" rel="stylesheet">';
// Keep the walkthrough independent of the room-photo and shopping bundles.
const tourOutput=resolve(out,'assets');
const studio=await build({
 entryPoints:[resolve(source,'tour/studio.js')],outdir:tourOutput,bundle:true,splitting:true,format:'esm',
 entryNames:'tour-[name]-[hash]',chunkNames:'tour-[name]-[hash]',target:'es2022',minify:true,write:false,
 legalComments:'inline'
});
let tourJS;
for(const file of studio.outputFiles){
 const path='assets/'+file.path.slice(tourOutput.length+1);
 const url=emit('/'+path,path,file.contents,'js',true);
 if(path.startsWith('assets/tour-studio-'))tourJS=url;
}
if(!tourJS)throw Error('Missing studio entry');
for(const name of ['oak.webp','oak-normal.webp','oak-rough.webp','garden.webp','walnut.webp','wool.webp','plaster.webp','sofa.glb']){
 const path='assets/tour-art-v2/'+name;
 emit('/'+path,path,readFileSync(resolve(source,'tour/art',name)),name.endsWith('glb')?'glb':'webp',true);
}
for(const [name,dependency,type] of [
 ['worker.min.js','tesseract.js/dist/worker.min.js','js'],
 ['core.wasm.js','tesseract.js-core/tesseract-core-lstm.wasm.js','js'],
 ['ara.traineddata.gz','@tesseract.js-data/ara/4.0.0_best_int/ara.traineddata.gz','bin'],
 ['eng.traineddata.gz','@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz','bin']
]){
 const path='assets/tour-ocr-v6/'+name;
 emit('/'+path,path,readFileSync(resolve(base,'node_modules',dependency)),type,true);
}
const tourCSS=readFileSync(resolve(source,'tour/style.css')),cssFile='assets/tour-style.'+hash(tourCSS).slice(0,16)+'.css';
const tourPage=readFileSync(resolve(source,'tour/index.html'),'utf8').replace('__FONTS__',fonts)
 .replace('__CSS__',emit('/'+cssFile,cssFile,tourCSS,'css',true)).replace('__JS__',tourJS);
emit('/floor-plan','floor-plan/index.html',tourPage,'html');
manifest.routes['/floor-plan/']=manifest.routes['/floor-plan'];
const bridgeTags=`${fonts}<script src="${assets['findzia-home-copy.js']}"></script><script defer src="${assets['findzia-home-focus.js']}"></script><link rel="stylesheet" href="${assets['findzia-hub-bridge.css']}"><script src="${assets['findzia-hub-bridge.js']}"></script>`;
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
let html=readFileSync(resolve(source,'findzia-hub.html'),'utf8').replace('__ANALYTICS__',analytics);
html=html.replace(/__ASSET_(.*?)__/g,(_,name)=>{if(!assets[name])throw Error('Missing hub asset: '+name);return assets[name];});
if(/__ASSET_|__ANALYTICS__/.test(html))throw Error('Unresolved hub asset');
emit('/','index.html',html,'html');manifest.routes['/index.html']=manifest.routes['/'];manifest.routes['/home']=manifest.routes['/'];manifest.routes['/home/']=manifest.routes['/'];
const accountScript = Object.keys(manifest.routes).find(path => /^\/assets\/findzia-account\.[a-f0-9]+\.js$/.test(path));
if (!accountScript) throw Error('Missing account module for listings');
const listingPage = readFileSync(resolve(source,'findzia-listings.html'),'utf8')
  .replace('__ACCOUNT__',accountScript).replace(/__ASSET_(.*?)__/g,(_,name)=>assets[name]);
emit('/sell','listings/index.html',listingPage,'html');
for(const path of ['/sell/','/listing','/listing/']) manifest.routes[path]=manifest.routes['/sell'];
const sitemapEntry=manifest.routes['/sitemap.xml'];
const sitemap=readFileSync(resolve(out,sitemapEntry.file),'utf8').replace('</urlset>','<url><loc>https://findzia.com/search</loc></url></urlset>');writeFileSync(resolve(out,sitemapEntry.file),sitemap);sitemapEntry.sha256=hash(sitemap);
const healthEntry=manifest.routes['/healthz'];const health=JSON.parse(readFileSync(resolve(out,healthEntry.file),'utf8'));health.hub='20261021.1';health.projects={original:'/search',one:'/trial/one-55321448a0352f1ff18b',space:'/space',services:'/trial/services'};const healthBody=JSON.stringify(health);writeFileSync(resolve(out,healthEntry.file),healthBody);healthEntry.sha256=hash(healthBody);
manifest.hub='20261021.1';writeFileSync(resolve(out,'release.json'),JSON.stringify(manifest,null,2)+'\n');
console.log('Findzia Home: Design, Products and Services; fixed shared room and visible search recovery.');
