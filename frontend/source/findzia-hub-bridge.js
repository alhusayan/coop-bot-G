/* Same-origin project shell. Authentication stays in the existing account module. */
(()=>{
'use strict';
const params=new URLSearchParams(location.search),project=params.get('hubProject');
if(params.get('designContext')==='1'&&parent!==window)document.documentElement.dataset.designContext='true';
if(params.get('designContext')==='1'&&parent!==window&&/^[a-f0-9-]{36}$/i.test(params.get('searchIntent')||''))document.documentElement.dataset.serviceAutostart='true';
const projectKeys=['shop','one','space','services','account'];
// Shared links enter the same shell too. Unknown callback/payment parameters
// retain their original handler and are never rewritten.
const entries={'/search':'shop','/trial/original':'shop','/pages/findzia':'shop','/jp':'shop','/trial/one-55321448a0352f1ff18b':'one','/trial/services':'services','/space':'space'};
const entry=entries[location.pathname.replace(/\/$/,'')];
if(parent===window&&entry&&[...params.keys()].every(key=>['q','country','gclid','fbclid'].includes(key)||key.startsWith('utm_'))){const url=new URL('/',location.origin);url.search=location.search;url.hash=location.hash;url.searchParams.set('project',entry);location.replace(url.href);return}

let embedded=false;try{embedded=params.get('hub')==='1'&&projectKeys.includes(project)&&parent!==window&&parent.location.origin===location.origin&&parent.FindziaHub===true}catch{}
const post=data=>{if(embedded)parent.postMessage({findziaHub:true,...data},location.origin)};
if(embedded){
 document.documentElement.dataset.findziaEmbedded='true';
 document.documentElement.dataset.hubProject=project;
 if(project==='account')document.documentElement.dataset.hubAccountOnly='true';
 window.FindziaHubBridge={
  records:parent.FindziaDrawer?.records,
  observeInbox(update){
   const badge=parent.document.getElementById('header-inbox')?.querySelector('.mail-count');
   if(!badge)return;
   const sync=()=>update(badge.hidden?'':badge.textContent);
   const observer=new MutationObserver(sync);
   observer.observe(badge,{childList:true,attributes:true,attributeFilter:['hidden']});
   sync();return ()=>observer.disconnect();
  },
  walletHost:parent===window.top&&parent.FindziaHubWallet?parent:undefined,
  composer(mode='query'){
   // Same-origin direct focus retains iOS keyboard activation from the tap.
   const selector=mode==='photo'?'#header-camera':'#header-query';
   try{const control=parent.document.querySelector(selector);if(control&&!control.disabled){mode==='photo'?control.click():control.focus();return true}}catch{}
   post({type:'composer',mode:mode==='photo'?'photo':'query'});return false;
  },
  action,connectSpace(adapter){space=adapter;publishState();post({type:'surface-ready'})},
  authReturnURL(){const url=new URL(parent.location.href);url.hash='';url.searchParams.set('project',project);return url.href},
  navigateAuth(value){const url=new URL(value);if(url.protocol!=='https:'||!['https://accounts.google.com','https://appleid.apple.com'].includes(url.origin))throw Error('invalid_redirect');parent.location.assign(url.href)}
 };
}
if(entry==='space'){
 let drag=null;
 document.addEventListener('pointerdown',event=>{
  const bar=event.target.closest('.original-results-bar');
  if(!bar||event.pointerType==='mouse'||!event.isPrimary||event.target.closest('button,a'))return;
  bar.setPointerCapture(event.pointerId);
  drag={bar,id:event.pointerId,x:event.clientX,y:event.clientY};
 });
 function resetDrag(){
  drag?.bar.closest('dialog')?.style.removeProperty('translate');
  drag=null;
 }
 document.addEventListener('pointermove',event=>{
  if(!drag||drag.id!==event.pointerId)return;
  const dy=event.clientY-drag.y;
  if(dy>0&&dy>Math.abs(event.clientX-drag.x))
   drag.bar.closest('dialog').style.translate='0 '+Math.min(dy,160)+'px';
 });
 document.addEventListener('pointerup',event=>{
  if(!drag||event.pointerId!==drag.id)return;
  const {bar,x,y}=drag;resetDrag();
  const dy=event.clientY-y;
  if(dy>=60&&dy>1.5*Math.abs(event.clientX-x))bar.querySelector('.original-results-back')?.click();
 });
 document.addEventListener('lostpointercapture',resetDrag);
 document.addEventListener('pointercancel',resetDrag);
}
const read=key=>{try{return localStorage.getItem(key)}catch{return null}};
let space=null,lastState='',countryApplying=false;
let accountFromHub=false;
const menuView=value=>['home','activity','plans','settings','ask','about'].includes(value)?value:null;
let menuPage=embedded?menuView(params.get('menuPage')):null;
let root=null,pendingAccount=['1','credits'].includes(params.get('account')),creditPacks=params.get('account')==='credits',applying=false;
const $=selector=>document.querySelector(selector);
const querySelector=()=>project==='services'?'#svc-query':project==='space'?'#design-request':'textarea[id^="fz-query-"]';
function state(){
 const context=root?.fzRefineBridge?.context?.()||{},input=$(querySelector()),select=root?.querySelector('[data-profile-market-select]');
 let landing=false;
 if(project==='space')landing=!!$('#home:not(.hidden):not([hidden])');
 else if(project==='services')landing=document.documentElement.dataset.experienceStage==='start';
 else if(['shop','one'].includes(project))landing=root?.dataset.homeState==='empty'&&root?.dataset.searchLaunching!=='true';
 const results=project==='shop'?root?.dataset.homeState==='results'&&root?.dataset.searchLaunching!=='true':
  project==='services'&&document.documentElement.dataset.experienceStage==='results';
 return {results,overlay:!!root?.hasAttribute?.('data-wallet-active')||document.querySelector('dialog[open]')?.open===true,landing,scene:project==='space'&&Object.hasOwn(document.documentElement.dataset,'spaceScene'),query:input?.value||'',country:select?.value||context.country||'',countries:select?[...select.options].map(o=>o.value).filter(c=>/^[A-Z]{2}$/.test(c)):[],busy:project==='space'?!!space?.state().busy:project==='services'?!!$('#svc-submit')?.disabled:!!context.busy,cameraReady:project==='space'?!!space?.state().ready:!!root?.fzRefineBridge};
}
function publishState(){if(!embedded||!root)return;const data=state(),serialized=JSON.stringify(data);if(serialized===lastState)return;lastState=serialized;post({type:'header-state',...data})}
function applyCountry(country){const select=root?.querySelector('[data-profile-market-select]');if(countryApplying||!select||!/^[A-Z]{2}$/.test(country||'')||select.value===country||![...select.options].some(o=>o.value===country))return;countryApplying=true;try{select.value=country;select.dispatchEvent(new Event('change',{bubbles:true}));applyLanguage(read('findzia-lang'))}finally{countryApplying=false}publishState()}
function click(selector){const button=$(selector);if(!button||button.disabled)return false;button.click();return true}
function setQuery(value){const input=$(querySelector());if(!input)return false;value=String(value||'').slice(0,project==='space'?600:project==='services'?200:600);if(input.value!==value){input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}))}return true}
function action(name,data={}){
 if(!embedded||!root)return false;
 if(name==='state')return state();
 if(name==='expire-results'){
  const current=state();
  if(!current.results||current.busy||current.overlay)return false;
  const bridge=root.fzRefineBridge;
  if(project==='shop')bridge.resetSearchSession();
  else if(project==='services')bridge.newSearch();
  else return false;
  document.dispatchEvent(new CustomEvent('findzia:new-search'));
  publishState();
  return true;
 }
 if(name==='country'){applyCountry(data.country);return true}
 if(name==='prepare'){if(project==='services')root.fzRefineBridge?.newSearch?.();return action('query',data);}
 if(name==='query'){const changed=setQuery(data.query);publishState();return changed;}
 if(name==='services'&&project==='space'){if(space?.state().busy)return false;const q=String(typeof data.query==='string'?data.query:space?.serviceQuery?.()||'').trim().slice(0,180);if(q.length<2)return false;post({type:'navigate',project:'services',q,country:/^[A-Z]{2}$/.test(data.country||'')?data.country:read('findzia-market-country-v1')||''});return true;}
 if(name==='menu')return click('[data-dark-menu-open]');
 if(name==='market')return click('[data-dark-market-open]');
 if(name==='account'){accountFromHub=true;pendingAccount=true;openAccount();return true}
 if(name==='search'){
  if(!setQuery(data.query)||state().busy)return false;
  if(project==='space'){if(!space?.state().hasImage)return 'needs-photo';space.review();publishState();return true}
  if(project==='services'){if(String(data.query||'').trim().length<2&&$('#svc-query')?.required)return 'needs-query';$('#svc-form').hidden=false;$('#svc-form').requestSubmit();return true}
  if(!String(data.query||'').trim())return true;
  return click('[data-search-btn]');
 }
 if(name==='camera'||name==='photos'){
  if(state().busy)return false;
  // All native clicks stay on the originating tap's synchronous stack.
  if(project==='space'){if(!space?.state().ready)return false;return click(name==='camera'?'[data-action="camera"]':'[data-action="upload"]')}
  if(project==='services')return click(name==='camera'?'#svc-camera':'#svc-gallery');
  return click('[data-photo-btn]');
 }
 return false;
}
function applyLanguage(language){
 if(!root||!language||applying)return;applying=true;
 try{
  window.FindziaLocale?.choose(language);
  const select=root.querySelector('[data-profile-language-select]');
  if(select&&[...select.options].some(option=>option.value===language)&&select.value!==language){select.value=language;select.dispatchEvent(new Event('change',{bubbles:true}))}
  if(window.FindziaI18n&&root.dataset.lang!==language)window.FindziaI18n.set(root,language);
  document.documentElement.lang=language;document.documentElement.dir=['ar','ur'].includes(language)?'rtl':'ltr';
 }finally{applying=false}
}
function appearance(data={}){
 const mode=read('findzia-appearance-v1')||'auto',select=root?.querySelector('[data-solar-mode]');
 if(select&&select.value!==mode){select.value=mode;select.dispatchEvent(new Event('change',{bubbles:true}))}
 // Apply the shell's resolved color without saving it as a manual preference.
 const system=window.FindziaAppearance;
 const resolved=system?.resolve?.(mode);
 const color=data.theme===mode&&['light','dark'].includes(data.resolvedTheme)?data.resolvedTheme:resolved?.theme;
 if(!color){system?.apply(root);return}
 if(root?.dataset.theme===color&&document.documentElement.dataset.findziaTheme===color)return;
 if(system?.apply)system.apply(root,{theme:color,source:resolved?.source||'system'});
 else{
  document.documentElement.dataset.findziaTheme=color;
  document.documentElement.style.colorScheme=color;
  if(root)root.dataset.theme=color;
 }
}
function openAccount(){if(pendingAccount&&root?.fzAccount){pendingAccount=false;if(menuPage&&root.fzAccount.openMenuPage)root.fzAccount.openMenuPage(menuPage);else root.fzAccount.open(creditPacks?'plans':'home');menuPage=null;creditPacks=false;root.fzBilling?.refresh?.(true);if(params.has('account')){const url=new URL(location.href);url.searchParams.delete('account');url.searchParams.delete('menuPage');history.replaceState(history.state,'',url.pathname+url.search+url.hash)}}}
function mounted(){if(!root)return;
 if(embedded&&root.fzRefineBridge){if(project!=='space')root.fzRefineBridge.openDesigns=()=>post({type:'navigate',project:'space'});if(['space','services'].includes(project))root.fzRefineBridge.accountSearch=(q,country)=>post({type:'navigate',project:'shop',q,country});}
applyLanguage(read('findzia-lang'));applyCountry(read('findzia-market-country-v1'));appearance();openAccount();publishState();if(root.fzAccount)post({type:'ready'})}
function mount(){
 root=document.querySelector('.fz-home');if(!root)return;
 if(!embedded){const brand=root.querySelector('header div.fz-brand');if(brand){const link=document.createElement('a');link.className=brand.className;link.href='/';link.setAttribute('aria-label','Findzia');while(brand.firstChild)link.append(brand.firstChild);brand.replaceWith(link)}}
 root.addEventListener('fz:account-ready',mounted);
 if(embedded)document.addEventListener('fz:history-cleared',()=>parent.FindziaDrawer?.records?.clear());
 if(embedded){
  root.addEventListener('fz:account-closed',event=>{
   // Opening checkout closes the plans sheet. It must not reset its frame.
   if(root.hasAttribute?.('data-wallet-active')||document.querySelector('dialog[data-paddle-wallet][open]'))return;
   if(['menu-return','activity-tools'].includes(event?.detail?.destination))post({type:event.detail.destination,shelf:event.detail.shelf==='saved'?'saved':'recent'});
   else if(project==='account'||accountFromHub)post({type:'close'});
   accountFromHub=false;
  });
  root.addEventListener('fz:search-access',event=>{
   const {searches,reserved,guest}=event.detail;
   post({type:'search-access',searches,reserved,guest});
  });
  root.addEventListener('fz:account-session',()=>{
   post({type:'account-state'});
   if((project==='account'||accountFromHub)&&!root.fzAccount?.session())root.fzAccount?.close();
  });
 }
 document.addEventListener('change',event=>{
  if(applying)return;
  if(event.target.matches('[data-profile-language-select],#spaces-language,[data-account-preference="language"]')){const language=read('findzia-lang')||event.target.value;applyLanguage(language);post({type:'language',language})}
  if(event.target.matches('[data-solar-mode],[data-account-preference="appearance"]'))post({type:'appearance'});
  if(!countryApplying&&event.target.matches('[data-profile-market-select],#svc-country')){const country=event.target.value;try{localStorage.setItem('findzia-market-country-v1',country);localStorage.setItem('findzia-services-country-v1',country)}catch{}post({type:'market',country})}
  publishState();
 });
 document.addEventListener('click',event=>{if(!embedded)return;const link=event.target.closest('a[href]');if(!link)return;const url=new URL(link.href,location.href);if(url.origin===location.origin&&['/','/home','/home/'].includes(url.pathname)&&!url.search){event.preventDefault();post({type:'close'})}});
 if(embedded){
  const textEntry=node=>!!node?.matches?.('textarea,input:not([type=file]):not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=button]):not([type=submit])');
  document.addEventListener('focusin',event=>{if(textEntry(event.target))post({type:'text-entry',active:true})});
  document.addEventListener('focusout',()=>queueMicrotask(()=>post({type:'text-entry',active:textEntry(document.activeElement)})));
  document.addEventListener('input',event=>{if(event.target.matches(querySelector()))publishState()});
  document.addEventListener('click',event=>{const choice=event.target.closest?.('[data-action="set-market"]');if(choice&&/^[A-Z]{2}$/.test(choice.dataset.id||'')){try{localStorage.setItem('findzia-market-country-v1',choice.dataset.id);localStorage.setItem('findzia-services-country-v1',choice.dataset.id)}catch{}post({type:'market',country:choice.dataset.id})}queueMicrotask(publishState)},true);
  document.addEventListener('findzia:header-state',publishState);
  document.addEventListener('findzia:market-change',event=>{const country=event.detail?.country;if(!/^[A-Z]{2}$/.test(country||''))return;publishState();if(!countryApplying)post({type:'market',country});});
  root.addEventListener('fz:search-state',publishState);
  root.addEventListener('fz:search-blocked',event=>{
   post({type:'search-blocked',code:event.detail?.code,message:event.detail?.message});

  });
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!document.querySelector('dialog[open]'))post({type:'close'})});
  if(window.MutationObserver){
   const observer=new MutationObserver(publishState);observer.observe(root,{attributes:true,attributeFilter:['data-home-state','data-search-launching','data-lang','data-wallet-active']});
   const roomEntry=project==='space'&&$('#home');
   if(roomEntry)observer.observe(roomEntry,{attributes:true,attributeFilter:['class','hidden']});
   // Dialogs live inside the frame; the parent composer must yield to them.
   observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['open','data-experience-stage']});
   for(const target of document.querySelectorAll('#svc-submit,[data-action="camera"],#generate-button'))observer.observe(target,{attributes:true,attributeFilter:['disabled','aria-busy']});
   const market=root.querySelector('[data-profile-market-select]');if(market)new MutationObserver(()=>{applyCountry(read('findzia-market-country-v1'));publishState()}).observe(market,{childList:true});
  }
 }
 mounted();
 // Modules may finish mounting after DOMContentLoaded, notably Space's shell.
 window.addEventListener('load',mounted,{once:true});
}
window.addEventListener('message',event=>{
 if(!embedded||event.origin!==location.origin||event.source!==parent||event.data?.findziaHub!==true)return;
 if(event.data.type==='preferences'){applyLanguage(read('findzia-lang')||event.data.language);applyCountry(event.data.country||read('findzia-market-country-v1'));appearance(event.data);publishState()}
 if(event.data.type==='appearance')appearance(event.data);
 if(event.data.type==='account'){menuPage=menuView(event.data.page);creditPacks=event.data.credits===true;accountFromHub=true;pendingAccount=true;openAccount()}
});
window.addEventListener('storage',event=>{if(event.key==='findzia-lang')applyLanguage(read('findzia-lang'));if(event.key==='findzia-appearance-v1')appearance();if(event.key==='findzia-market-country-v1')applyCountry(read('findzia-market-country-v1'));if(event.key==='findzia-account-v1-session')post({type:'account-state'})});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();

