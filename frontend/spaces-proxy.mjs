// A fixed, owned upstream keeps Space in the same browser origin as the hub.
// Never use client input as a hostname or an upstream URL.
import https from 'node:https';
const assets=new Set(['space-scene.css','space-scene-copy.js','space-cover.webp','app.js','request.js','room-state.js','live-view.js','style.css','hero.webp','icon.svg','design-studio.js','design-studio-copy.js','design-studio.css','store-links.js','spaces-typography.css','markets.js','findzia-shell.js','findzia-shell.css','local-catalog.js','hotspots.js','piece-intent.js','original-results.js','original-results-frame.css','design-picks.js','product-facts.js','product-summary.js','similar-review.js','spaces-theme.js','mobile-viewport.js','account-navigation.js','account-page.js','account-page.css','search-budget.js'].map(name=>'/'+name));
// Continue iPhone sign-in on the canonical origin when the unified home is active.
for(const path of ['/ios/auth/callback','/ios/auth/callback.js'])assets.add(path);
for(const name of ['original.css','fonts.css','motion.css','boot.js','i18n.js','motion.js','support.js','account.js','billing.js','fonts/OFL-Cairo.txt'])assets.add('/findzia/'+name);
export function isSpacePath(path){return path==='/api/plan-preview'||path==='/floor-plan.js'||path==='/floor-plan.css'||path==='/space'||path==='/space/'||path==='/account'||assets.has(path)||/^\/api\/(?:config|findzia-results|jobs(?:\/[a-f0-9]{24}(?:\/(?:measure|product-details(?:\/[a-f0-9]{64})?|catalog\/[0-2]\/\d{1,2}|(?:select|retry|search|focus|replace|results|picks)(?:\/\d+)?))?)?)$/.test(path)||/^\/(?:media|lens-media)\/[a-f0-9]{24}\/[a-zA-Z0-9_.-]+$/.test(path)}
// Both the storefront and the separate Space application keep their own
// payment and recovery code. Only the selection UI is shared.
// Both versions of billing are deployed independently. Apply the SDK and
// dialog changes together or keep the original, self-contained checkout.
export function withHubWallet(source){
 const changes=[
  ['async function loadPaddle(){',`const walletHost=window.FindziaHubBridge?.walletHost || window;
    const hubWallet=walletHost===window ? null : walletHost.FindziaHubWallet;
    async function loadPaddle(){
      const window=walletHost,document=walletHost.document;`],
  ['eventCallback:event=>{', 'eventCallback:hubWallet?.emit || (event=>{'],
  ['}});window.FindziaPaddleInitialized=true;', '})});window.FindziaPaddleInitialized=true;'],
  ['function openWallet(paddle,transactionId){',`function openWallet(paddle,transactionId){
      if(hubWallet&&!hubWallet.available(document))throw Error('checkout_pending');`],
  ['dialog.append(header,summary,totals,status,fallback,frame);document.body.append(dialog);',
   `dialog.append(header,summary,totals,status,fallback,frame);
      if(hubWallet)hubWallet.mount(document,dialog,style);
      else document.body.append(dialog);
      root.setAttribute('data-wallet-active','');`],
  ['view.loaderObserver.observe(document.body,','view.loaderObserver.observe(walletHost.document.body,'],
  ["document.querySelectorAll('body > .paddle-loader')","walletHost.document.querySelectorAll('body > .paddle-loader')"],
  ['window.Paddle?.Checkout?.close();','walletHost.Paddle?.Checkout?.close();'],
  ['if(dialog){window.FindziaModalScroll?.unlock(dialog);if(dialog.open)dialog.close();dialog.remove();}',
   `if(dialog){
        hubWallet?.release(dialog);
        root.removeAttribute('data-wallet-active');
        walletHost.FindziaModalScroll?.unlock(dialog);if(dialog.open)dialog.close();dialog.remove();
      }`],
  ['view.dialog.showModal();window.FindziaModalScroll?.lock(view.dialog);account.close();',
   'view.dialog.showModal();walletHost.FindziaModalScroll?.lock(view.dialog);account.close();'],
  ['(window.ApplePaySession?2500:180)', '(walletHost.ApplePaySession||hubWallet?2500:180)']
 ];
 if(!changes.every(([before])=>source.split(before).length===2))return source;
 for(const [before,after] of changes)source=source.replace(before,()=>after);
 // Keep the pack underneath until the already loaded wallet covers it.
 const show='view.dialog.showModal();walletHost.FindziaModalScroll?.lock(view.dialog);';
 const ready="view.frame.inert=false;view.frame.setAttribute('aria-busy','false');";
 if(source.includes(show+'account.close();')&&source.includes(ready)){
  source=source.replace(show+'account.close();',show)
    .replace(ready,ready+'account.close();')
    .replace("{opacity:0,transform:'translateY(36px) scale(.955)'},","{opacity:.35,transform:'translateY(14px)'},")
    .replace("{opacity:1,transform:'translateY(-2px) scale(1.003)',offset:.76},",'')
    .replace("duration:480,easing:'cubic-bezier(.2,.8,.25,1)'","duration:240,easing:'cubic-bezier(.2,.8,.25,1)'");
 }
 return source;
}
// Space serves a separate copy of billing. Adapt the older session handshake
// only while its original markers are present. The shop already awaits /me.
function withSpaceSession(source){
 const before="if(configReady)await configReady;";
 const cache="paymentConfigAt=results.every(r=>r.status==='fulfilled')?Date.now():0;";
 if(source.includes(cache)&&source.split(before).length===2&&source.includes('async function paymentConfig()')){
  source=source.replace(before,before+`
        if(account.session()?.access_token&&!account.member())await account.ready;
        if(rev!==revision)return;`)
    .replace(cache,"paymentConfigAt=paddleConfig&&account.member()&&results.every(r=>r.status==='fulfilled')?Date.now():0;")
    .replace("if(!paddleConfig?.checkout_available)throw Error('live_checkout_not_available');",
      "if(!paddleConfig)throw Error('paddle_load_failed');if(!paddleConfig.checkout_available)throw Error('live_checkout_not_available');");
 }
 if(!source.includes('buy.refreshPackState')){
  source=source.replace("const card=buy.closest('.fzb-plan');","if(buy.refreshPackState){buy.refreshPackState();return;}const card=buy.closest('.fzb-plan');");
 }
 return source;
}
export function withAppPacks(source){
 source=withHubWallet(source);
 const start='function renderCreditPacks(body,{onChoose}={}){';
 const intro="const intro=el('section','fzb-plans-intro');";
 if(!source.includes(start)||!source.includes(intro))return source;
 // Balance refresh alone cannot populate an empty guest catalog. Both
 // clients share this read-only retry. Never replay a checkout request.
 const retryButton="if(error)body.append(button(tr('Try again','حاول مجددًا'),()=>refresh(true)))";
 const catalogRetry=source.includes(retryButton)&&source.includes("configReady=json('/config',undefined,false)");
 if(catalogRetry){
  source=source.replace(retryButton,retryButton.replace('()=>refresh(true)','retryPackCatalog'))
   .replace(start,`let packReload=null;
    function retryPackCatalog(){
      if(packReload||paymentBusy||startingPayment||checkoutView||mfView)return;
      error='';
      configReady=json('/config',undefined,false).then(data=>{
        if(!data.plans?.length)throw Error('credits_unavailable');
        config=data;paymentConfigAt=0;
      }).catch(()=>{error='credits_unavailable';});
      packReload=configReady.then(async()=>{
        if(!error&&account.member())await paymentConfig();
      }).finally(()=>{packReload=null;account.render();});
      paint();
    }
    `+start);
 }
 const options=`{
   root, account, tr, plans: (config?.plans||status?.plans||[]),
   blocked: id=> paymentProvider()==='paddle' && Array.isArray(paddleConfig?.checkout_plan_ids) && !paddleConfig.checkout_plan_ids.includes(id),
   working: ()=>paymentBusy||startingPayment||!!checkoutView||!!mfView,
   sandbox: mfConfig?.environment==='sandbox'||paddleConfig?.paddle_environment==='sandbox',
   submit: choosePlan, retry: ${catalogRetry?'retryPackCatalog':'()=>refresh(true)'}
 }`;
 return source.replace(start,start+'\n      if(window.FindziaWeb?.packs)return window.FindziaWeb.packs(body,'+options+', {onChoose});')
  .replace(intro,'if(window.FindziaWeb?.packs){window.FindziaWeb.packs(body,'+options+');return;}\n      '+intro);
}
export function transformSpace(path,text,bridge){
 if(path==='/findzia/billing.js')return withAppPacks(withSpaceSession(text));
 if(path==='/space'||path==='/space/'||path==='/account')return text.replace(/src=(["'])(\/app\.js(?:\?[^"']*)?)\1/g,(_,quote,url)=>`src=${quote}${url}${url.includes('?')?'&':'?'}hubHeader=20261017.3&roomUI=2&walletUI=3&drawer=1&searchUI=1${quote}`).replace('<head>',`<head>${bridge.fonts||''}${bridge.copy?`<script src="${bridge.copy}"></script><script defer src="${bridge.focus}"></script>`:''}<link rel="stylesheet" href="${bridge.style}"><script src="${bridge.script}"></script>`);
 if(path==='/findzia/account.js')return text.replace('const dest=new URL(location.href);','const dest=new URL(window.FindziaHubBridge?.authReturnURL()||location.href);').replace('location.assign(url.href);','if(window.FindziaHubBridge)window.FindziaHubBridge.navigateAuth(url.href);else location.assign(url.href);');
 // Change the cached import chain alongside the Space module, without
 // changing any payment request or the version of the backend.
 if(path==='/findzia-shell.js')return text.replace(/(name\s*\+\s*['"]\.js\?v=[^'"]+)(['"])/g,'$1&packUI=2&walletUI=3$2');
 if(path==='/app.js')return text
  .replaceAll("translate('Search again · 2 credits','بحث جديد · رصيدان')","translate('Find new offers · 2 credits','ابحث عن عروض جديدة · رصيدان')")
  .replace("case 'search-item':{el.disabled=true;await openItem(id,{retry:true});break;}",`case 'search-item':{
   if(el.matches('.secondary.wide')){
    const ok=window.FindziaWeb?.searchUI
     ?await window.FindziaWeb.searchUI.confirmPiece(shell?.getLanguage()||document.documentElement.lang)
     :window.confirm(translate('Replace these offers for 2 credits?','استبدال هالعروض مقابل رصيدين؟'));
    if(!ok||!el.isConnected)break;
   }
   el.disabled=true;await openItem(id,{retry:true});break;
  }`)
  .replace(/(findzia-shell\.js\?[^'"]+)(['"])/,'$1&roomUI=2&walletUI=3$2')+`
try {window.FindziaWeb?.room?.({
 state, selected, label:item=>pieceName(item,shell?.getLanguage()),
 focus:()=>pointFocus?.id, working:()=>submitting,
 recovering:()=>pollErrors>1, reset:()=>{resetRoom();view('home')}, report:toast
});} catch {console.warn('Room controls unavailable');}
if(window.FindziaWeb&&document.documentElement.dataset.hubProject==='space'){
 window.FindziaWeb.listRooms=async()=>{
  const data=await api('/api/jobs');
  return {jobs:data.jobs.map(j=>j.id===state.job?.id?{...j,selected:state.design}:j)};
 };
 window.FindziaWeb.reopen=async(row,still)=>{
  if(submitting)return 'busy';
  if(!still()||row.section!=='space'||!/^[a-f0-9]{24}$/i.test(row.job))return false;
  if(state.auth!==true&&!await init())return false;
  const job=await api('/api/jobs/'+row.job);
  if(!still()||job.id!==row.job||!job.designs?.some(d=>d.image))return false;
  resetRoom();
  if(!applyJob(job,roomContext.capture()))return false;
  renderKey='';shopKey='';state.compare=false;
  state.design=job.designs[row.index]?.image?row.index:job.designs.findIndex(d=>d.image);
  view('shopping');if(active())poll();
  return true;
 };
}
window.FindziaHubBridge?.connectSpace({state:()=>({ready:state.auth===true,busy:submitting,hasImage:!!state.image}),review:()=>view('setup'),serviceQuery:()=>{const item=selected()?.items?.find(x=>x.id===(pointFocus?.id??state.itemId));return item?translate(item.service_query_en||'Make and install: '+item.name_en,item.service_query_ar||'تنفيذ وتركيب: '+(item.name_ar||item.name_en)):translate('Home interior decoration','ديكور داخلي للمنزل')}});
`;
 if(path==='/original-results.js')return text
  .replace('m5 12 4 4L19 6','M6 6l12 12M18 6 6 18')
  .replace("text('Done','تم')","text('Close store options','إغلاق خيارات المتاجر')")
  .replace('back.focus({preventScroll:true})','layer.tabIndex=-1;layer.focus({preventScroll:true})');
 if(path==='/markets.js')return text.replace("return read('spaces-language-choice-'+market+'-v1')", "return read('findzia-lang')||read('spaces-language-choice-'+market+'-v1')");
 return text;
}
export function proxySpace(req,res,bridge,request=https.request){
 const path=(req.url||'').split('?')[0];
 if(!isSpacePath(path))throw Error('Invalid Space route');
 const transformed=['/findzia-shell.js','/findzia/billing.js','/space','/space/','/account','/findzia/account.js','/markets.js','/app.js','/original-results.js'].includes(path);
 const pass={};for(const name of ['accept','accept-language','content-type','content-length','cookie','authorization','origin','idempotency-key','sec-fetch-site','sec-fetch-mode','range'])if(req.headers[name])pass[name]=req.headers[name];
 // Transform identity bytes, with no stale upstream conditional cache response.
 pass['accept-encoding']='identity';if(!transformed&&req.headers['if-none-match'])pass['if-none-match']=req.headers['if-none-match'];
 const upstreamPath=['/space','/space/'].includes(path)?'/'+(req.url.includes('?')?'?'+req.url.split('?').slice(1).join('?'):''):req.url;
 const fail=()=>{if(res.destroyed)return;if(!res.headersSent)res.writeHead(502,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});res.end('Temporarily unavailable. Please try again.');};
 const upstream=request({hostname:'findzia-spaces-production.up.railway.app',port:443,method:req.method,path:upstreamPath,headers:pass,timeout:180000},reply=>{
  const headers={...reply.headers};for(const name of ['connection','keep-alive','transfer-encoding','upgrade'])delete headers[name];
  headers['x-frame-options']='SAMEORIGIN';
  if(headers['content-security-policy'])headers['content-security-policy']=headers['content-security-policy'].replace("frame-ancestors 'none'","frame-ancestors 'self'");
  if(transformed&&reply.statusCode===200&&req.method!=='HEAD'){
   let size=0;const chunks=[];reply.on('data',chunk=>{size+=chunk.length;if(size>2000000){upstream.destroy();fail();return}chunks.push(chunk)});
   reply.on('error',fail);reply.on('end',()=>{if(res.writableEnded||res.destroyed)return;const body=Buffer.from(transformSpace(path,Buffer.concat(chunks).toString('utf8'),bridge));delete headers.etag;delete headers['content-encoding'];headers['content-length']=body.length;headers['cache-control']='no-store';res.writeHead(200,headers);res.end(body)});
  }else{res.writeHead(reply.statusCode||502,headers);reply.on('error',()=>res.destroy());reply.pipe(res)}
 });
 upstream.on('error',fail);upstream.on('timeout',()=>upstream.destroy());req.on('aborted',()=>upstream.destroy());res.on('close',()=>{if(!res.writableEnded)upstream.destroy()});req.pipe(upstream);
}

