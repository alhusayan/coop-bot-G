import {mountFloorPlan} from './floor-plan.js?v=plan4';
import {MARKETS,orderedMarkets,browserMarket,detectMarket,savedMarket} from './markets.js';
import {productKey,updateDesignPicks,hasSavedResults,savedPickImage} from './design-picks.js';
import {createOriginalLayer} from './original-results.js?v=20261019-studio1';
import {bindStoreLinks} from './store-links.js';
import {mountFindzia} from './findzia-shell.js?v=20261213-trial5';
import {pieceViews,pickPhotoCandidates} from './hotspots.js';
import {canShopPiece,canServicePiece,pieceName,serviceQuery,serviceDestination} from './piece-intent.js';
import {createLocalCatalog} from './local-catalog.js';
import {request} from './request.js';
import {patchHTML,updateImage,pieceActivity} from './live-view.js';
import {designPresentation,createStyleTour} from './design-studio.js?v=20261029-visual1';
import {sceneText} from './space-scene-copy.js?v=20261019-studio1';
import {createRoomContext,acceptsJob} from './room-state.js';
const roomContext=createRoomContext(),optionOrder=new Map();
bindStoreLinks(document);
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const paths={refresh:'M20 7v5h-5M4 17v-5h5M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1',options:'M4 7h16M4 17h16M9 4v6M15 14v6',checkCircle:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M8 12l3 3 5-6',camera:'M4 7h4l2-3h4l2 3h4v13H4z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',plus:'M12 5v14M5 12h14',back:'M19 12H5m6-6-6 6 6 6',forward:'M5 12h14m-6-6 6 6-6 6',chevron:'m7 10 5 5 5-5',folder:'M3 6h7l2 3h9v12H3z',close:'m6 6 12 12M6 18 18 6',spark:'m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z',download:'M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4',compare:'M12 2v20M3 5h7v14H3zm11 0h7v14h-7',check:'m5 12 4 4L19 6',external:'M14 3h7v7M21 3l-11 11M9 5H3v16h16v-6',expand:'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',more:'M5 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2m7 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2m7 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2'};
const icon=(name,small=false)=>`<span class="icon${small?' small':''}" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${paths[name]||paths.spark}"/></svg></span>`;
$$('[data-icon]').forEach(el=>el.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[el.dataset.icon]||paths.spark}"/></svg>`);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safe=u=>{try{const a=new URL(u,location.origin);return (a.protocol==='https:'||a.origin===location.origin)&&!a.username&&!a.password?a.href:'';}catch{return '';}};
const fallbackMarkets=MARKETS;
const preferredMarket=savedMarket();
const initialMarket=preferredMarket||browserMarket({timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,languages:globalThis.navigator?.languages||[]});
let marketChosen=!!preferredMarket;
const state={view:'home',market:initialMarket,detectedMarket:initialMarket,image:null,job:null,design:0,compare:false,config:{markets:fallbackMarkets},auth:null,selections:{},quantities:{},itemId:null};
try{state.selections=JSON.parse(localStorage.getItem('spaces-v2-selections')||'{}');state.quantities=JSON.parse(localStorage.getItem('spaces-v2-quantities')||'{}');}catch{}
const designBookmarks={},demoViews={};
try{Object.assign(designBookmarks,JSON.parse(localStorage.getItem('spaces-design-picks-v1')||'{}'));Object.assign(demoViews,JSON.parse(localStorage.getItem('spaces-demo-views-v1')||'{}'));}catch{}
let shell,pointFocus=null;
function resultView(item){
 const demo=state.job?.demo&&demoViews[searchKey(item)],recent=demo&&Date.now()-demo.at<86400000?demo.view:null;
 const view=item.original_views?.[countryCode()]||(hasSavedResults(item.original_view,countryCode())?item.original_view:null)||recent;return hasSavedResults(view,countryCode())?view:null;
}
function picksFor(item){return item.design_picks||designBookmarks[keyFor(item)]||[];}
function imageForPick(item,pick){
 const views=[item.original_view,...Object.values(item.original_views||{}),...Object.entries(demoViews).filter(([key])=>key.startsWith(keyFor(item)+':')).map(([,entry])=>entry.view)];
 return savedPickImage(pick,views.flatMap(view=>view?.items||[]));
}
function renderDesignPicks(){
 const host=$('#design-picks');if(!host)return;
 const items=selected()?.items||[],groups=items.filter(item=>picksFor(item).length);
 host.hidden=!groups.length;
 patchHTML(host,groups.length?`<div class="design-picks-heading"><div><h2>${esc(translate('Your design picks','اختياراتك لهذا التصميم'))}</h2><p>${esc(translate('The pieces you saved for this room.','القطع التي حفظتها لهذه الغرفة.'))}</p></div><span>${groups.reduce((n,item)=>n+picksFor(item).length,0)}</span></div><div class="design-picks-grid">${groups.flatMap(item=>picksFor(item).map((pick,index)=>`<article class="design-pick" data-ui-key="${esc(keyFor(item)+':'+pick.url)}"><a class="design-pick-photo" href="${safe(pick.url)}" target="_blank" rel="noopener noreferrer sponsored" aria-label="${esc(pick.title)}"><img src="${esc(safe(imageForPick(item,pick)))}" alt="${esc(pick.title)}" loading="lazy" referrerpolicy="no-referrer"></a><button class="design-pick-remove" aria-pressed="true" data-action="remove-pick" data-id="${item.id}" data-index="${index}" aria-label="${esc(translate('Remove from this design','إزالة من هذا التصميم'))}">${icon('checkCircle',true)}</button><div class="design-pick-copy"><span class="design-pick-piece">${esc(item.name_en)}</span><strong>${esc((pick.price||translate('View price at store','السعر لدى المتجر')).replace(/\s+([.,]\d)/g,'$1'))}</strong><div class="design-pick-store"><span>${esc(pick.store)}</span><span>${esc(pick.flag)}</span></div><a class="design-pick-visit" href="${safe(pick.url)}" target="_blank" rel="noopener noreferrer sponsored">${esc(translate('View at store','عرض في المتجر'))} ${icon('external',true)}</a></div></article>`)).join('')}</div>`:'');
}
async function saveDesignPick(session,product,remove){
 const bookmarkKey=[session.room,session.design,session.item].join(':');
 const sameRoom=state.job?.id===session.room,item=sameRoom?state.job.designs[session.design]?.items.find(x=>x.id===session.item):null;
 const previous=item?.design_picks||designBookmarks[bookmarkKey]||session.picks||[];
 const picks=session.readOnly?updateDesignPicks(previous,product,remove):(await api('/api/jobs/'+session.room+'/picks/'+session.item,{method:'POST',body:JSON.stringify({design:session.design,product,remove})})).picks;
 designBookmarks[bookmarkKey]=picks;if(item)item.design_picks=picks;
 try{localStorage.setItem('spaces-design-picks-v1',JSON.stringify(designBookmarks));}catch{}
 if(sameRoom&&state.design===session.design)renderDesignPicks();return picks;
}
const pointLaunches=new Set(),pointSettled=new Set(),pointStarted=new Map();
let pointTimer;
const translate=(en,ar)=>window.FindziaI18n?.t(en,ar,document.querySelector('.fz-home'))||en;
const localCatalog=createLocalCatalog({request,escape:esc,safe,money,translate,icon,context:item=>({key:[state.job?.id,state.design,state.job?.options?.market,item.id].join(':'),market:state.job?.options?.market,marketName:country().en,url:'/api/jobs/'+state.job?.id+'/catalog/'+state.design+'/'+item.id})});
let designArrival=[],designJob='',generationStarted=0;
const styleTour=createStyleTour({onChange:()=>{if(state.view==='designs')renderDesigns();}});
let pollTimer,toastTimer,renderKey='',shopKey='',submitting=false,sheetMode='',pollErrors=0,gestureDragged=false;
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const messages={get PLAN_UNCLEAR(){return translate('Use a clear overhead plan of one floor.','اختر مخطط واضح لدور واحد من فوق.');},credits_exhausted:'You’ve used your credits. Add credits to search another piece.',credits_unavailable:'Could not check your credits. Please try again.',sign_in_required:'Please open your account and try again.',session_expired:'Please sign in again.',guest_session_expired:'Please reopen your account and try again.',search_in_progress:'Another search is still running. Please wait.',search_already_processed:'This search was already processed. Reopen the piece.',REQUEST_ID_REQUIRED:'Please refresh this page and try again.',OUT_OF_STOCK:'This piece sold out. We’re finding another option.',STOCK_UNCONFIRMED:'Check availability at the store before choosing this piece.',TRIAL_LINK_REQUIRED:'Open your private preview link to start.',NOT_CONFIGURED:'Designs are temporarily unavailable. Please try again later.',MODEL_UNAVAILABLE:'The design service is temporarily unavailable.',GENERATION_FAILED:'We couldn’t create this design. Please try again.',NO_IMAGE:'The design didn’t arrive. Please try again.',PROVIDER_BUSY:'We’re busy right now. Please try again shortly.',TRIAL_LIMIT:'You’ve reached today’s preview limit. Come back tomorrow.',IMAGE_TOO_LARGE:'Choose a photo under 20 MB.',INVALID_IMAGE:'Please try a JPG, PNG or WebP photo.',NOT_A_ROOM:'Use a clear photo of an interior, outdoor space, building or empty plot.',INTERRUPTED:'This design was interrupted. Try it again.',NO_ITEMS:'We couldn’t identify the pieces. Please try this design again.',ENGINE_UNAVAILABLE:'Search is temporarily unavailable. Please try again shortly.',SEARCH_FAILED:'The stores aren’t responding. Please try again.',DEMO_READ_ONLY:'Upload your own photo to customise a room.',NOT_FOUND:'This room has expired or belongs to another browser.',JOB_BUSY:'This room is still being prepared.',INVALID_CROP:'This piece is not clear enough to search.',ROOM_FUNCTION_MISMATCH:'This design did not match your request. Please try again.'};
function toast(text){$('#toast').textContent=translate(text);$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),5500);}
async function api(path,opt={}){const r=await request(path,{...opt,headers:{'Content-Type':'application/json',...opt.headers}});let data;try{data=await r.json();}catch{throw Error('Connection interrupted. Please try again.');}if(!r.ok)throw Object.assign(Error(messages[data.error]||'Something went wrong. Please try again.'),{code:data.error});return data;}
function resetRoom(){stopGallery();clearImageStatus();state.floorPlan=false;state.planLayout=null;styleTour.stop();originalLayer.close();clearTimeout(pointTimer);pointStarted.clear();pointFocus=null;pointLaunches.clear();roomContext.begin();optionOrder.clear();clearTimeout(pollTimer);closeSheet();state.job=null;state.image=null;designArrival=[];designJob='';generationStarted=0;state.design=0;state.compare=false;state.itemId=null;updateImage($('#selected-image'),'');renderKey='';shopKey='';pollErrors=0;$('#items-list').innerHTML='';$('#hotspots').innerHTML='';}
function applyJob(job,token){if(!roomContext.current(token)||!acceptsJob(state.job,job))return false;state.job=job;return true;}
async function changeJob(path,body){const token=roomContext.capture(),id=state.job?.id;const authorization=['/retry','/replace'].includes(path)?await document.querySelector('.fz-home')?.fzBilling?.authorizeDesign(1):{};if(!authorization)return false;const job=await api('/api/jobs/'+id+path,{method:'POST',headers:authorization,body:JSON.stringify({...body,language:shell?.getLanguage()||'en'})});return state.job?.id===id&&applyJob(job,token);}
function view(name){$('#return-designs').hidden=!state.job;if(name!=='designs')styleTour.stop();state.view=name;$$('.view').forEach(x=>x.classList.toggle('hidden',x.id!==name));window.scrollTo({top:0,behavior:'instant'});if(name==='designs')renderDesigns();if(name==='shopping')renderShop();}
function country(){return state.config.markets[state.job?.options?.market||state.market]||fallbackMarkets.SA;}
function money(n,currency=country().currency){if(n==null||!Number.isFinite(n))return 'Price at store';try{return new Intl.NumberFormat('en-US',{style:'currency',currency:currency||'USD',currencyDisplay:'code',maximumFractionDigits:['KWD','BHD','OMR'].includes(currency)?3:2}).format(n);}catch{return currency+' '+n;}}
function syncMarket(){if(!state.config.markets[state.market])state.market=initialMarket;const m=state.config.markets[state.market];try{localStorage.setItem('spaces-market',state.market);}catch{}shell?.sync();}
let accessCheck;
function init(){
 if(accessCheck)return accessCheck;
 syncMarket();$('#retry-access').disabled=true;
 accessCheck=(async()=>{
  try{const [config,detected]=await Promise.all([api('/api/config'),detectMarket({fallback:initialMarket})]);state.config=config;state.detectedMarket=detected;if(!marketChosen&&!state.job)state.market=detected;state.auth=true;syncMarket();shell?.setMarketLanguage();$('#auth-notice').classList.add('hidden');$('#retry-access').classList.add('hidden');return true;}
  catch(e){state.auth=e.code==='TRIAL_LINK_REQUIRED'?false:null;$('#auth-notice').textContent=state.auth===false?'This is a private preview. Open the invitation link shared with you.':'Couldn’t connect. Please try again.';$('#auth-notice').classList.remove('hidden');$('#retry-access').classList.remove('hidden');return false;}
  finally{$('#retry-access').disabled=false;}
 })().finally(()=>accessCheck=null);
 return accessCheck;
}
$('#retry-access').addEventListener('click',init);
window.addEventListener('online',()=>{if(state.auth!==true)init();if(active())poll();});
window.addEventListener('focus',()=>{if(state.auth!==true)init();});
async function normalizeImage(file){if(file.size>20*1024*1024)throw Error(messages.IMAGE_TOO_LARGE);if(!file.type.startsWith('image/'))throw Error(messages.INVALID_IMAGE);const src=URL.createObjectURL(file);try{return await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>{if(Math.min(img.naturalWidth,img.naturalHeight)<160)return reject(Error('Please choose a clearer room photo.'));const scale=Math.min(1,2000/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement('canvas');c.width=Math.round(img.naturalWidth*scale);c.height=Math.round(img.naturalHeight*scale);const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);resolve(c.toDataURL('image/jpeg',.93));};img.onerror=()=>reject(Error('We couldn’t open this photo. Try exporting it as JPG.'));img.src=src;});}finally{URL.revokeObjectURL(src);}}
// Redesign reuses the original and returns to the existing credit review step.
// Opening this view does not generate, charge, or discard the saved designs.
async function prepareRedesign(){
 if(submitting||active()||!state.job)return;
 const token=roomContext.capture(),job=state.job;
 let image=state.image;
 if(!image){const response=await fetch(job.original);if(!response.ok)throw Error('The image couldn’t be loaded. Please try again.');const blob=await response.blob();image=await normalizeImage(new File([blob],'room.jpg',{type:blob.type}));}
 if(!roomContext.current(token)||state.job?.id!==job.id)return;
 if(job.options?.floorPlan){plans.edit(image,job.options.request||'',job.options.layout);return;}
 state.image=image;$('#upload-preview').src=image;
 const request=$('#design-request');request.value=job.options?.request||'';
 const scope=$('#space-options input[name="scope"][value="'+(job.options?.scope||'full')+'"]');if(scope)scope.checked=true;
 view('setup');
}
const plans=mountFloorPlan({normalizeImage,submit(image,request,layout){
 resetRoom();$('#design-form').reset();state.floorPlan=true;state.planLayout=layout;
 state.image=image;$('#upload-preview').src=image;$('#design-request').value=request;
 view('setup');$('#design-form').requestSubmit();
}});
async function loadFile(file){if(!file)return;if(/\.(dwg|dxf|pdf)$/i.test(file.name))return plans.load(file);resetRoom();$('#design-form').reset();const token=roomContext.capture();try{const image=await normalizeImage(file);if(!roomContext.current(token))return;state.image=image;$('#upload-preview').src=state.image;view('setup');}catch(e){toast(e.message);}finally{$('#file-input').value='';$('#camera-input').value='';}}
$('#file-input').addEventListener('change',e=>loadFile(e.target.files[0]));$('#camera-input').addEventListener('change',e=>loadFile(e.target.files[0]));
for(const e of ['dragenter','dragover'])$('#drop-zone').addEventListener(e,x=>{x.preventDefault();$('#drop-zone').classList.add('dragging');});for(const e of ['drop','dragleave'])$('#drop-zone').addEventListener(e,x=>{x.preventDefault();$('#drop-zone').classList.remove('dragging');if(e==='drop')loadFile(x.dataTransfer.files[0]);});
$('#design-form').addEventListener('submit',async e=>{e.preventDefault();if(submitting)return;if(!state.image)return toast('Add a photo of your space first.');submitting=true;const token=roomContext.begin();clearTimeout(pollTimer);$('#generate-button').disabled=true;try{if(state.auth!==true&&!await init())return;await shellReady;if(!roomContext.current(token))return;if(!document.querySelector('.fz-home')?.fzBilling?.authorizeDesign)throw Error('Please try again when your account has loaded.');const authorization=await document.querySelector('.fz-home')?.fzBilling?.authorizeDesign(3);if(!authorization)return;const job=await api('/api/jobs',{method:'POST',headers:{...authorization,'Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({...Object.fromEntries(new FormData(e.target)),...(state.floorPlan?{floorPlan:true,layout:state.planLayout,request:$('#design-request').value}:{}),market:state.market,language:shell?.getLanguage()||'en',image:state.image})});if(!applyJob(job,token))return;renderKey='';view('designs');poll();}catch(e){toast(e.message);}finally{submitting=false;$('#generate-button').disabled=false;}});
function active(){return state.job?.designs.some(d=>['generating','analyzing','searching','adapting'].includes(d.status)||d.items?.some(x=>x.status==='searching'));}
function poll(){clearTimeout(pollTimer);const token=roomContext.capture(),id=state.job?.id;if(!id)return;pollTimer=setTimeout(async()=>{if(!roomContext.current(token)||state.job?.id!==id)return;try{const job=await api('/api/jobs/'+id);if(!applyJob(job,token)){if(roomContext.current(token)&&state.job?.id===id&&active())poll();return;}pollErrors=0;if(state.view==='designs')renderDesigns();if(state.view==='shopping')renderShop();if(active())poll();else document.querySelector('.fz-home')?.fzBilling?.refresh(true);}catch(e){if(!roomContext.current(token))return;pollErrors++;if(pollErrors===2)toast(translate('Reconnecting to your search…','جارٍ الاتصال…'));if(state.view==='shopping')renderShop();if(state.view==='designs')renderDesigns();if(active())poll();else toast(e.message);}},Math.min(10000,1500*(pollErrors+1)));}
function renderDesigns(){
 const j=state.job;if(!j)return;
 const recover=$('#fp-recover');
 recover.hidden=true;
 if(j.options?.floorPlan&&j.designs.length&&j.designs.every(d=>!d.image&&d.status==='error')){
  styleTour.stop();renderKey='';updateImage($('#original-thumb'),j.original);
  $('#designs').classList.remove('is-creating');
  for(const id of ['#design-grid','#design-studio','#design-gallery-nav'])$(id).hidden=true;
  $('#generation-status').textContent='';
  const unclear=j.designs.some(d=>d.error==='PLAN_UNCLEAR');
  recover.querySelector('span').textContent=unclear?
   translate('Choose the floor drawing. Your brief is saved.','اختَر لوحة الدور. طلبك محفوظ.'):
   translate('The designs couldn’t be completed. Your brief is saved.','ما اكتملت التصاميم. طلبك محفوظ.');
  const button=recover.querySelector('button');button.disabled=false;
  button.textContent=translate('Review plan','راجع المخطط');
  recover.hidden=false;return;
 }
 // The first actual render opens immediately; later arrivals never change the selection.
 const ready=j.designs.findIndex(d=>d.image);
 if(ready!==-1){void choose(j.designs[state.design]?.image?state.design:ready);return;}
 $$('[data-action=redesign]').forEach(button=>button.disabled=submitting||active());
 if(designJob!==j.id){designJob=j.id;designArrival=[];generationStarted=Date.now();}
 j.designs.forEach((d,i)=>{if(d.image&&!designArrival.includes(i))designArrival.push(i);});
 updateImage($('#original-thumb'),j.original);
 const tour=styleTour.sync({jobId:j.id,indexes:[0,1,2],active:active()&&!document.hidden&&pollErrors<2,reduced});
 const presentation=designPresentation(j,{...tour,reduced,escape:esc,icon,translate,messages,language:shell?.getLanguage()||document.documentElement.lang,order:designArrival,reconnecting:pollErrors>1,slow:Date.now()-generationStarted>60000});
 const status=$('#generation-status');if(status.textContent!==presentation.status)status.textContent=presentation.status;
 const studio=$('#design-studio');studio.hidden=!presentation.pending;
 $('#designs').classList.toggle('is-creating',presentation.ready===0&&presentation.pending>0);
 $('#design-grid').hidden=!presentation.cards;
 $('#design-gallery-nav').hidden=j.designs.filter(d=>d.image||d.status==='error').length<2;
 const key=JSON.stringify([j.id,presentation.stage,presentation.cards]);if(key===renderKey)return;renderKey=key;
 patchHTML(studio,presentation.stage);patchHTML($('#design-grid'),presentation.cards);patchHTML($('#design-gallery-nav'),presentation.navigation);syncDesignNavigation();
}

function syncDesignNavigation(){
 const grid=$('#design-grid'),bounds=grid.getBoundingClientRect();
 const cards=[...grid.querySelectorAll('[data-design-index]')];
 const center=bounds.left+bounds.width/2;
 const nearest=cards.sort((a,b)=>Math.abs(a.getBoundingClientRect().left+a.offsetWidth/2-center)-Math.abs(b.getBoundingClientRect().left+b.offsetWidth/2-center))[0];
 $('#design-gallery-nav').querySelectorAll('button').forEach(button=>button.setAttribute('aria-current',String(button.dataset.index===nearest?.dataset.designIndex)));
}
$('#design-grid').addEventListener('scroll',syncDesignNavigation,{passive:true});
$('#design-studio').addEventListener('focusin',event=>{if(!event.target.closest('[data-action="studio-play"]'))styleTour.pause();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)styleTour.stop();else if(state.view==='designs')renderDesigns();});

async function choose(index){if(!state.job?.designs[index]?.image)return;pointFocus=null;const token=roomContext.begin(),id=state.job.id;clearTimeout(pollTimer);closeSheet();state.design=index;state.compare=false;shopKey='';const d=state.job.designs[index];if((!d.items?.length&&!d.inventory_complete)||d.needs_rescan){d.status='analyzing';d.items=[];}view('shopping');try{const job=await api('/api/jobs/'+id+'/select',{method:'POST',body:JSON.stringify({design:index,language:shell?.getLanguage()||'en'})});if(!applyJob(job,token))return;shopKey='';renderShop();poll();}catch(e){if(roomContext.current(token)){toast(e.message);if(active())poll();}}}
const selected=()=>state.job?.designs[state.design];
const keyFor=item=>[state.job.id,state.design,item.id].join(':');
const searchKey=item=>keyFor(item)+':'+countryCode();
function chosen(item){const offers=item.offers||[],key=keyFor(item),offer=offers.find(o=>o.link===state.selections[key])||offers[0]||null;if(offer)state.selections[key]=offer.link;return offer;}
function qty(item){return Math.max(1,Math.min(20,Number(state.quantities[keyFor(item)])||item.quantity||1));}
function persistSelection(){try{localStorage.setItem('spaces-v2-selections',JSON.stringify(state.selections));localStorage.setItem('spaces-v2-quantities',JSON.stringify(state.quantities));}catch{}}
function total(){let sum=0,count=0;const items=selected()?.items||[];for(const item of items){const o=chosen(item);if(item.mode==='ready'&&(!o?.price_kind||o.price_kind==='exact')&&o?.price!=null&&o.currency===country().currency&&o.availability!=='out_of_stock'){sum+=o.price*qty(item);count++;}}return {sum,count,items:items.filter(x=>x.mode!=='keep').length};}
function itemStatus(item){if(item.search_engine==='findzia-original'&&item.alternatives?.length){const prices=item.alternatives.filter(x=>x.currency===country().currency&&typeof x.price==='number'&&Number.isFinite(x.price)&&x.price>0).map(x=>x.price);return item.alternatives.length+' store options'+(prices.length?' · '+money(Math.min(...prices)):'');}if(item.status==='kept')return 'Keep your own';if(item.alternatives?.length)return 'View store options';if(['searching','idle'].includes(item.status))return pieceActivity(item)+'…';if(item.status==='error')return 'Tap to retry';return item.search_engine==='findzia-original'?'No close matches found':'No exact match found';}
const pieceBusy=item=>!!item&&(originalLayer.busy(searchKey(item))||item.status==='searching'||pointLaunches.has(keyFor(item)));
function searchCopy(item){
 if(pollErrors)return translate('Reconnecting to your search…','جارٍ الاتصال…');
 if(pointLaunches.has(keyFor(item)))return translate('Starting your search…','جارٍ إعداد بحثك…');
 if(item.alternatives?.length)return translate('More store options are arriving…','جارٍ التحقق من خيارات إضافية…');
 if(item.checked>0)return translate('Checking the matches…','جارٍ التحقق من تفاصيل المنتج...');
 return translate('Searching stores…','جارٍ البحث في المتاجر…');
}
function searchSeconds(item){const start=pointStarted.get(searchKey(item))||item.started_at||Date.now();return Math.max(0,Math.floor((Date.now()-start)/1000));}
function elapsedLabel(item){return searchSeconds(item)+(shell?.getLanguage()==='ar'?' ث':'s');}
let photoGuideSeen=false;try{photoGuideSeen=localStorage.getItem('findzia-piece-guide-seen')==='1';}catch{}
function photoMarkup(items){
 if(['analyzing','adapting'].includes(selected().status)||$('#selected-image').getAttribute('src')!==selected().image)return '';
 const item=items.find(x=>pointFocus?.key===keyFor(x)),busy=pieceBusy(item);
 const view=item&&(pieceViews([item]).find(v=>v.marker===pointFocus?.marker)||pieceViews([item])[0]);
 let outline='';
 const candidate=!item&&!photoGuideSeen?pieceViews(items).filter(v=>!v.background).sort((a,b)=>(b.box[2]-b.box[0])*(b.box[3]-b.box[1])-(a.box[2]-a.box[0])*(a.box[3]-a.box[1]))[0]:null;
 const guide=candidate?`<button class="piece-coach" data-ui-key="piece-coach" data-action="select-piece" data-id="${esc(candidate.id)}" data-marker="${esc(candidate.marker)}" style="top:${Math.max(15,Math.min(85,(candidate.box[0]+candidate.box[2])/20))}%;left:${Math.max(24,Math.min(76,(candidate.box[1]+candidate.box[3])/20))}%" aria-label="${esc(translate('Choose an element in this photo','اختر عنصراً من الصورة'))}"><span class="coach-dot" aria-hidden="true">${icon('plus',true)}</span></button>`:'';
 if(view){const [top,left,bottom,right]=view.box;outline=`<span class="piece-outline${busy?' is-searching':''}" style="top:${top/10}%;left:${left/10}%;width:${(right-left)/10}%;height:${(bottom-top)/10}%" aria-hidden="true"><i></i><i></i><i></i><i></i>${busy?'<span class="piece-scan"></span>':''}</span>`;}
 return `<button class="photo-pick-target" data-ui-key="photo-picker" data-action="photo-pick" aria-label="${esc(translate('Choose an element in this photo','اختر عنصراً من الصورة'))}" aria-busy="${busy}"></button>${outline}${item?`<div class="piece-selected-label" role="status">${icon('check',true)}<span>${esc(pieceName(item,shell?.getLanguage()))}</span></div>`:''}${guide}${busy?`<div class="photo-search-status" role="status"><span class="search-spinner" aria-hidden="true"></span><span>${esc(searchCopy(item))}</span><span class="search-elapsed" aria-hidden="true">${elapsedLabel(item)}</span></div>`:''}`;
}
function feedbackMarkup(item){
 if(!item)return '';
 const shop=canShopPiece(item),service=canServicePiece(item),name=pieceName(item,shell?.getLanguage()),busy=pieceBusy(item),saved=!!resultView(item),checked=item.phase==='complete'||item.status==='error',free=saved||originalLayer.has(searchKey(item));
 const caption=!shop?translate('Made or fitted by a specialist','يحتاج تنفيذ أو تفصيل من مختص'):service&&!busy&&!saved&&!item.error&&!checked&&item.status!=='kept'?translate('Buy it or find someone to fit it','اشترِ القطعة أو ابحث عن مختص لتركيبها'):busy?searchCopy(item):item.error?(messages[item.error]||messages.SEARCH_FAILED):saved?translate('Saved options','خيارات محفوظة'):item.status==='kept'?translate('Keep your own piece','الاحتفاظ بقطعتك الحالية'):checked?translate('No close matches yet','لم نعثر على نتائج قريبة من هذه القطعة.'):translate('Ready to find this piece','جاهز للبحث عن هذه القطعة');
 const action=free?'item':checked?'search-item':'start-piece';
 const button=free?translate('View options','عرض الخيارات'):translate('Find in stores','ابحث في المتاجر');
 const actions=(service?`<button class="piece-search-button" data-action="service-piece" data-id="${esc(item.id)}"><span>${esc(translate('Find a specialist','ابحث عن مختص'))}</span><span>${esc(translate('2 credits','رصيدان'))}</span></button>`:'')+(shop?`<button class="piece-search-button${service?' is-secondary':''}" data-action="${action}" data-id="${esc(item.id)}"><span>${esc(button)}</span><span>${free?icon('forward',true):esc(translate('2 credits','رصيدان'))}</span></button>`:'');
 return `<article class="piece-selection-card${busy?' is-searching':''}${item.error||busy||checked?' has-status':''}" data-ui-key="${esc(keyFor(item))}"><div class="piece-selection-media"><img src="${esc(item.crop||selected().image)}" alt="${esc(name)}" decoding="async">${!busy?`<button class="piece-clear" data-action="clear-piece" aria-label="${esc(translate('Clear selection','إلغاء التحديد'))}">${icon('close',true)}</button>`:''}</div><div class="piece-selection-content"><div class="piece-selection-summary"><strong dir="auto">${esc(name)}</strong><p${caption===translate('Ready to find this piece','جاهز للبحث عن هذه القطعة')?' class="scene-sr-only"':''} role="status">${busy?'<span class="search-spinner" aria-hidden="true"></span>':''}${esc(caption)}${busy?` <span class="search-elapsed" aria-hidden="true">${elapsedLabel(item)}</span>`:''}</p></div>${busy?'<div class="piece-search-track" aria-hidden="true"><span></span></div>':actions}</div></article>`;
}
function selectPiece(id,marker){
 const items=selected()?.items||[],item=items.find(x=>x.id===id);if(!item)return;
 const running=items.find(pieceBusy);
 if(running){if(running.id!==id)toast(translate('Your piece is being searched. Store options will open here.','جارٍ البحث عن القطعة. ستظهر خيارات المتاجر هنا.'));return;}
 photoGuideSeen=true;try{localStorage.setItem('findzia-piece-guide-seen','1');}catch{}
 if(sheetMode==='pieces')closeSheet();
 pointFocus={key:keyFor(item),id,marker:String(marker||pieceViews([item])[0]?.marker||id),waiting:false};renderShop();
 // Selection feedback stays on the photo; the action card remains directly below it.
}
function pickFromPhoto(event,button){
 if(event.detail===0)return browsePieces();
 const rect=button.getBoundingClientRect();if(!rect.width||!rect.height)return;
 const hits=pickPhotoCandidates(selected()?.items||[],(event.clientX-rect.left)/rect.width*1000,(event.clientY-rect.top)/rect.height*1000);
 if(hits.length>1)return browsePieces(hits);
 const hit=hits[0];if(hit)selectPiece(hit.id,hit.marker);else requestOtherWork();
}
function browsePieces(candidates=null){
 const all=selected()?.items||[],items=candidates?candidates.map(hit=>{const item=all.find(x=>x.id===hit.id),view=item?.occurrences?.find(v=>String(v.id)===hit.marker);return item?{...item,marker:hit.marker,crop:view?.crop||item.crop}:null;}).filter(Boolean):all;
 showSheet(`<div class="sheet-body"><h2>${esc(translate('In your design','في تصميمك'))}</h2><p class="pieces-note">${esc(translate('Choose what you need','اختر ما تحتاجه'))}</p><div class="piece-picker-list">${items.map(item=>`<button class="piece-picker-row" data-action="select-piece" data-id="${item.id}" data-marker="${esc(item.marker||item.id)}"><img src="${esc(item.crop||selected().image)}" alt="" loading="lazy"><span><strong>${esc(pieceName(item,shell?.getLanguage()))}</strong><small>${esc(pieceBusy(item)?searchCopy(item):resultView(item)?translate('Saved options','خيارات محفوظة'):canServicePiece(item)?translate('Find a specialist','ابحث عن مختص'):translate('Find in stores','ابحث في المتاجر'))}</small></span>${icon('forward',true)}</button>`).join('')}</div><button class="secondary wide" data-action="other-work">${esc(translate('Something else in the photo','شيء آخر في الصورة'))}</button></div>`,'pieces');
}
function openServiceRequest(query){
 query=String(query||'').trim().slice(0,180);if(query.length<2)return;
 const url=new URL('/trial/services',location.origin);url.searchParams.set('designContext','1');url.searchParams.set('searchIntent',crypto.randomUUID());url.searchParams.set('q',query);url.searchParams.set('country',countryCode());
 showSheet(`<div class="design-services-head"><h2>${esc(translate('Find a specialist','ابحث عن مختص'))}</h2></div><iframe class="design-services-frame" src="${esc(url.href)}" title="${esc(translate('Specialists for your design','مختصون لتصميمك'))}" allow="geolocation" referrerpolicy="same-origin"></iframe>`,'services');
}
function findSpecialist(id){
 const item=selected()?.items.find(x=>x.id===id);if(!item)return;
 openServiceRequest(serviceQuery(item,shell?.getLanguage()));
}
function requestOtherWork(){
 showSheet(`<div class="sheet-body"><h2>${esc(translate('What do you need here?','شنو تحتاج هنا؟'))}</h2><form id="other-work-form"><label for="other-work-query">${esc(translate('Describe the work','اكتب المطلوب'))}</label><input id="other-work-query" type="text" minlength="2" maxlength="180" required dir="auto" placeholder="${esc(translate('e.g. custom wall decoration','مثلاً: تفصيل ديكور الحائط'))}"><button class="primary wide" type="submit">${esc(translate('Find a specialist','ابحث عن مختص'))} · ${esc(translate('2 credits','رصيدان'))}</button></form></div>`,'other-work');
 $('#other-work-form').addEventListener('submit',event=>{event.preventDefault();openServiceRequest($('#other-work-query').value);});
 $('#other-work-query').focus();
}

// The canvas and the tap surface always have exactly the photo's aspect ratio.
function fitRoomPhoto(){
 const image=$('#selected-image');
 if(image.naturalWidth&&image.naturalHeight)$('#design-canvas').style.setProperty('--photo-ratio',image.naturalWidth/image.naturalHeight);
}
$('#selected-image').addEventListener('load',()=>{fitRoomPhoto();if(state.view==='shopping')renderShop();});
// A plan has three independent room galleries. The active room uses the
// existing photo picker and store search, with its own inventory and crops.
let gallery=null,loadingPhoto=null;
function clearImageStatus(){
 loadingPhoto=null;$('#fp-photo-status')?.remove();
}
function watchImage(src){
 const img=$('#selected-image');
 if(img.getAttribute('src')===src&&img.complete&&img.naturalWidth){clearImageStatus();return;}
 if(loadingPhoto===src)return;
 clearImageStatus();loadingPhoto=src;
 const panel=document.createElement('div');panel.id='fp-photo-status';panel.setAttribute('role','status');
 const caption=document.createElement('span');caption.textContent=translate('Loading image…','نحمّل الصورة…');
 panel.append(caption);$('#design-canvas').append(panel);
 // Keep the last image covered until the new one decodes, including on a slow phone.
 const check=new Image();
 check.onerror=()=>{
  if(loadingPhoto!==src||!panel.isConnected)return;
  const retry=document.createElement('button');
  retry.textContent=translate('Reload image','إعادة تحميل الصورة');
  retry.onclick=()=>{clearImageStatus();renderShop();};
  panel.replaceChildren(retry);
 };
 check.src=src;
}
function stopGallery(){
 if(gallery){clearTimeout(gallery.timer);gallery=null;}
}
function galleryCurrent(g){
 return !!g&&g===gallery&&state.view==='shopping'&&g.parent===state.job?.id&&g.index===state.design&&selected()?.image===g.image;
}
function roomLabel(room){return shell?.getLanguage()==='ar'?room.ar:room.en;}
function drawRooms(){
 const el=$('#plan-rooms'),info=state.job.options?.interior,d=selected(),host=$('#shopping');
 host.classList.toggle('in-interior',!!info);
 const back=$('#inside-back');back.hidden=!info;
 if(info){
  stopGallery();el.hidden=true;
  back.querySelector('span').textContent=translate('Floor plan','المخطط');
  back.querySelector('strong').textContent=roomLabel(info);
  return;
 }
 if(!state.job.options?.floorPlan||!d.image||state.job.demo){stopGallery();el.hidden=true;return;}
 el.hidden=state.compare||!!pointFocus;
 if(!galleryCurrent(gallery)){
  stopGallery();
  gallery={parent:state.job.id,index:state.design,image:d.image,target:null,rooms:[],status:'pending'};
  getRooms(gallery,'list');
 }
 const g=gallery;
 const heading=translate('Inside the rooms','داخل الغرف');
 const wait=translate('Locating rooms…','نحدّد الغرف…');
 const busy=translate('Preparing the room…','نجهّز صورة الغرفة…');
 const retry=translate('Reload rooms','إعادة تحميل الغرف');
 const html=g.status==='error'?'<button data-action="map-rooms">'+esc(retry)+'</button>':
  g.status!=='ready'?'<span class="room-wait"><i></i>'+esc(wait)+'</span>':
  '<h2>'+esc(heading)+'</h2><div class="inside-list">'+g.rooms.map(r=>{
   const [y,x,b,right]=r.box;
   const label=roomLabel(r),pending=r.status==='pending'||r.index===g.target;
   const source=$('#selected-image');
   const ratio=source.getAttribute('src')===g.image&&source.naturalWidth?source.naturalWidth/source.naturalHeight:1.46;
   const scale=Math.max(1000/(b-y),1460/(ratio*(right-x)));
   const w=100*scale,h=w*ratio/1.46;
   const style='width:'+h+'%;height:'+w+'%;left:'+Math.min(0,Math.max(100-h,50-(x+right)*h/2000))+'%;top:'+Math.min(0,Math.max(100-w,50-(y+b)*w/2000))+'%;';
   return '<button data-action="inside" data-index="'+r.index+'" data-ui-key="inside-'+r.index+'" aria-label="'+esc(label)+'" aria-busy="'+pending+'"><span class="inside-thumb"><img alt="" src="'+esc(r.image||g.image)+'" style="'+(r.image?'':style)+'">'+(pending?'<i></i>':'')+'</span><span>'+esc(label)+'</span></button>';
  }).join('')+'</div>';
 const markup=html+'<div class="room-caption" role="status">'+esc(g.note||(g.target!=null?busy:''))+'</div>';
 if(g.markup!==markup){const list=el.querySelector('.inside-list'),x=list?.scrollLeft||0;el.innerHTML=markup;g.markup=markup;const next=el.querySelector('.inside-list');if(next)next.scrollLeft=x;}
}
async function getRooms(g,mode,index){
 if(!galleryCurrent(g))return;
 clearTimeout(g.timer);
 const seq=g.seq=(g.seq||0)+1;
 try{
  const data=await api('/api/jobs/'+g.parent+'/select',{method:'POST',body:JSON.stringify({design:g.index,interiors:mode,room:index})});
  if(!galleryCurrent(g)||seq!==g.seq)return;
  g.status=data.status;g.rooms=data.rooms||[];
  const chosen=g.rooms[g.target];
  if(chosen?.job){
   const job=await api('/api/jobs/'+chosen.job);
   if(!galleryCurrent(g)||seq!==g.seq)return;
   if(job.options?.interior?.parent!==g.parent||!job.designs[0].image)throw Error();
   roomContext.begin();clearTimeout(pollTimer);closeSheet();pointFocus=null;
   state.job=job;state.design=0;state.compare=false;state.itemId=null;shopKey='';
   view('shopping');if(active())poll();return;
  }
  if(g.target!=null&&chosen?.status!=='pending')throw Error();
  if(g.status==='pending'||g.rooms.some(r=>r.status==='pending'))g.timer=setTimeout(()=>getRooms(g,'status'),1800);
  else if(g.status!=='ready')g.status='error';
 }catch{
  if(!galleryCurrent(g)||seq!==g.seq)return;
  if(!g.rooms.length)g.status='error';
  g.target=null;g.note=translate('Couldn’t load the view. Tap to retry.','تعذّر عرض الصورة. اضغط للمحاولة مرة ثانية.');
  for(const r of g.rooms)if(r.status==='pending')r.status='error';
 }
 drawRooms();
}
async function backToPlan(){
 const info=state.job?.options?.interior;
 if(!info)return;
 const token=roomContext.capture(),job=await api('/api/jobs/'+info.parent);
 if(!roomContext.current(token)||state.job?.options?.interior!==info)return;
 roomContext.begin();clearTimeout(pollTimer);closeSheet();pointFocus=null;
 state.job=job;state.design=info.design;state.compare=false;state.itemId=null;shopKey='';
 view('shopping');if(active())poll();
}

function renderVariants(){
 const variants=$('#design-variants');
 variants.hidden=!!state.job.options?.interior;
 if(variants.hidden){
  variants.style.setProperty('display','none','important');
  if(variants.childElementCount)variants.replaceChildren();
  return;
 }
 variants.style.removeProperty('display');
 patchHTML($('#design-variants'),state.job.designs.map((d,i)=>{
  const title=translate(d.title),ready=!!d.image;
  return `<button class="design-variant${ready?'':' is-pending'}" data-ui-key="variant:${state.job.id}:${i}" data-action="${ready?'choose':d.status==='error'?'retry':'pending'}" data-index="${i}" aria-current="${i===state.design}" ${!ready&&d.status!=='error'?'disabled':''} aria-label="${esc(title+(d.status==='error'?' — '+translate('Try again · 1 credit'):''))}">${ready?`<img src="${esc(d.image)}" alt="" decoding="async">`:`<span class="variant-placeholder">${d.status==='error'?icon('refresh',true):'<span class="studio-spinner" aria-hidden="true"></span>'}</span>`}${!ready&&d.status==='error'?`<span class="variant-title">${esc(translate('Try again · 1 credit'))}</span>`:''}${i===state.design?`<span class="variant-check" aria-hidden="true">${icon('check',true)}</span>`:''}</button>`;
 }).join(''));
}
function renderShop(){
 $$('[data-action=redesign]').forEach(button=>button.disabled=submitting||active());
 const d=selected();if(!d)return;
 $('#selected-title').textContent=translate(d.title);renderVariants();
 const target=state.compare?state.job.original:d.image;
 updateImage($('#selected-image'),target);fitRoomPhoto();
 if(state.job.options?.floorPlan||state.job.options?.interior)watchImage(target);
 else clearImageStatus();
 $('#compare-label').textContent=sceneText(document.documentElement.lang,state.compare?'after':'before');$('[data-action="compare"]').setAttribute('aria-pressed',String(state.compare));$('#hotspots').classList.toggle('hidden',state.compare);
 const items=d.items||[],preparing=d.status==='analyzing'&&!items.length,adapting=d.status==='adapting',conceptOnly=d.inventory_complete&&!items.length&&!preparing&&!adapting&&!d.error;
 const pending=items.find(pieceBusy);if(pending&&!items.some(x=>pointFocus?.key===keyFor(x)))pointFocus={key:keyFor(pending),id:pending.id,waiting:true};
 patchHTML($('.stage-hint'),preparing||adapting?'':`<span${pointFocus?' class="scene-sr-only"':''}>${esc(sceneText(document.documentElement.lang,'tap'))}</span><button class="browse-pieces scene-link" data-action="${conceptOnly?'other-work':'pieces'}">${esc(sceneText(document.documentElement.lang,'allPieces'))}</button>`);
 $('#shopping').classList.toggle('has-piece',!!pointFocus);
 $('#shop-count').textContent='';$('#search-progress').classList.add('hidden');$('#summary-button').classList.add('hidden');$('#items-list').replaceChildren();
 $('#empty-items').classList.toggle('hidden',items.length>0&&!preparing&&!adapting);
 if(!items.length||preparing||adapting)$('#empty-items').innerHTML=conceptOnly?`<p>${esc(translate('Your design is ready. Tap the photo to request the work you need.','تصميمك جاهز. اضغط على الصورة واكتب العمل المطلوب.'))}</p>`:d.error?`<p>${esc(messages[d.error]||'We couldn’t identify the pieces.')}</p><button class="secondary" data-action="choose" data-index="${state.design}">Try again</button>`:`<span class="search-spinner" aria-hidden="true"></span><p role="status">${esc(adapting?translate('Updating your design…','جارٍ تحديث تصميمك…'):translate('Finding the elements in your design…','جارٍ تحديد عناصر تصميمك…'))}</p>`;
 drawRooms();patchHTML($('#hotspots'),photoMarkup(items));
 const current=items.find(x=>pointFocus?.key===keyFor(x)),busy=pieceBusy(current);
 patchHTML($('#piece-feedback'),feedbackMarkup(current));renderDesignPicks();
 for(const item of items){const settled=keyFor(item)+':'+item.last_ui_request;if(item.last_ui_request&&item.status!=='searching'&&(item.phase==='complete'||item.status==='error')&&!pointSettled.has(settled)){pointSettled.add(settled);document.querySelector('.fz-home')?.fzBilling?.refresh(true);}}
 if(current&&pointFocus?.waiting&&!pointLaunches.has(keyFor(current))&&(current.alternatives?.length||current.offers?.length||!busy&&(current.phase==='complete'||current.status==='error'))){
  pointFocus.waiting=false;
  if(current.error&&/credits_|session_|sign_in|trial_/.test(current.error))document.querySelector('.fz-home')?.fzBilling?.notice(current.error);
  else renderItem(current);
 }
 if($('#sheet').open&&sheetMode==='item'&&state.itemId){const item=items.find(x=>x.id===state.itemId),newKey=JSON.stringify([state.job.id,state.design,d.status,d.adaptation_error,item,state.selections[keyFor(item||{id:state.itemId})]]);if(item&&$('#sheet-content').dataset.itemKey!==newKey)renderItem(item);}
 clearTimeout(pointTimer);if(items.some(pieceBusy)&&state.view==='shopping')pointTimer=setTimeout(()=>{if(state.view==='shopping')renderShop();},1000);
}
function showSheet(html,mode){
 if(mode==='item'){const item=selected().items.find(x=>x.id===state.itemId);if(item&&item.search_engine!=='findzia-original')html=html.replace(/<\/div>$/,localCatalog.markup(item)+'</div>');}
 else localCatalog.clear();
 const key=mode==='item'?`${state.job.id}:${state.design}:${state.itemId}`:mode;
 const preserve=$('#sheet').open&&sheetMode===mode&&$('#sheet-content').dataset.viewKey===key,top=$('#sheet').scrollTop;
 sheetMode=mode;$('#sheet').dataset.mode=mode;
 if(preserve)patchHTML($('#sheet-content'),html);else $('#sheet-content').innerHTML=html;
 $('#sheet-content').dataset.viewKey=key;
 if(!$('#sheet').open){$('#sheet').showModal();}
 $('#sheet').scrollTop=preserve?top:0;
}
function closeSheet({cancelSearchFocus=true}={}){if(cancelSearchFocus&&pointFocus)pointFocus.waiting=false;localCatalog.clear();if($('#sheet').open)$('#sheet').close();sheetMode='';state.itemId=null;$('#sheet').style.transform='';}
function renderOriginalItem(item){
 const busy=item.status==='searching',adapting=selected().status==='adapting',rows=item.alternatives||[];
 $('#sheet-content').dataset.itemKey=JSON.stringify([state.job.id,state.design,selected().status,selected().adaptation_error,item,state.selections[keyFor(item)]]);
 const price=offer=>offer.price_at_store?translate('View price at store','السعر لدى المتجر'):(offer.price_estimated?'≈ ':'')+(offer.price_label||money(offer.price,offer.currency));
 const text=adapting?'Placing your piece in this room…':busy?(rows.length?'More store options are arriving…':'Searching with Findzia…'):item.status==='error'?'Couldn’t finish this search. Please try again.':rows.length?rows.length+' '+translate('store options','خيارات المتاجر'):'No close matches found. Try searching again.';
 showSheet(`<div class="sheet-body"><h2>${esc(item.name_en)}${item.quantity>1?` <span class="title-quantity">× ${item.quantity}</span>`:''}</h2><img class="preview-photo" src="${esc(item.crop)}" alt="${esc(item.name_en)}" style="border-radius:20px;max-height:240px"><p class="search-message${busy?' is-active':''}" role="status">${esc(translate(text,({'Searching with Findzia…':'جاري البحث مع Findzia…','More store options are arriving…':'جاري جلب المزيد من خيارات المتاجر…','No close matches found. Try searching again.':'ما لقينا خيارات قريبة من القطعة. جرّب البحث مرة ثانية.'})[text]))}</p>
 ${rows.map((offer,index)=>`<article class="replacement-card" data-ui-key="${esc(offer.link)}"><img src="${esc(safe(offer.image))}" alt="${esc(offer.title)}" loading="lazy"><div><h3>${esc(offer.title)}</h3><p class="merchant">${esc(offer.source)} · ${offer.market_scope==='local'?esc(country().en):'International'}</p><strong>${esc(price(offer))}</strong><div class="replacement-actions">${!state.job.demo&&offer.availability==='listed_available'?`<button class="primary" data-action="use-piece" data-id="${item.id}" data-index="${index}" ${busy||adapting?'disabled':''}>${esc(translate('Use in my design · 1 credit','استخدمها في تصميمي · رصيد واحد'))}</button>`:''}<a class="secondary" href="${esc(safe(offer.link))}" target="_blank" rel="noopener noreferrer">View at store ${icon('external',true)}</a></div></div></article>`).join('')}
 ${!busy&&!adapting&&!state.job.demo?`<button class="secondary wide" data-action="search-item" data-id="${item.id}">${esc(translate('Search again · 2 credits','بحث جديد · رصيدان'))}</button>`:''}</div>`,'item');
}
function renderItem(item){state.itemId=item.id;if(item.search_engine==='findzia-original')return renderOriginalItem(item);const o=chosen(item);$('#sheet-content').dataset.itemKey=JSON.stringify([state.job.id,state.design,selected().status,selected().adaptation_error,item,state.selections[keyFor(item)]]);if(!o){
 const busy=item.status==='searching',adapting=selected().status==='adapting';
 const orderKey=keyFor(item),order=optionOrder.get(orderKey)||[];for(const a of item.alternatives||[])if(!order.includes(a.link))order.push(a.link);optionOrder.set(orderKey,order);
 const alternatives=[...(item.alternatives||[])].filter(a=>a.availability!=='out_of_stock').sort((a,b)=>Number(b.market_scope==='local')-Number(a.market_scope==='local')||order.indexOf(a.link)-order.indexOf(b.link));
 showSheet(`<div class="sheet-body"><h2>${esc(item.name_en)}${item.quantity>1?` <span class="title-quantity">× ${item.quantity}</span>`:''}</h2><img class="preview-photo" src="${esc(item.crop||selected().image)}" alt="${esc(item.name_en)}" style="border-radius:20px;max-height:280px"><p class="search-message${busy||adapting?' is-active':''}" role="status">${adapting?'Placing your piece in this room…':item.status==='kept'?'You asked to keep this piece.':busy?pieceActivity(item)+'…':item.status==='error'?'Couldn’t finish this search. Please try again.':alternatives.length?(state.job.demo?'Real pieces at stores. Upload your room to use one.':'Real pieces for your room. Choose one to update the design.'):'We haven’t found this exact piece.'}</p>${selected().adaptation_error?`<p class="notice">${messages[selected().adaptation_error]||'We couldn’t place that piece accurately. Your design is unchanged.'}</p>`:''}
 ${alternatives.map((a,i)=>`<article class="replacement-card" data-ui-key="${esc(a.link)}"><img src="${esc(safe(a.image))}" alt="${esc(a.title)}"><div><h3>${esc(a.title)}</h3><p class="merchant">${esc(a.source)} · ${a.market_scope==='local'?country().en:'International'}</p><strong>${a.price!=null?esc(money(a.price,a.currency)):'Price at store'}</strong><p class="detail-note">${a.availability==='listed_available'?'Listed in stock':'Availability unconfirmed · check at store'}</p>${a.market_scope!=='local'?`<p class="detail-note">Confirm delivery to your address at store</p>`:''}<details class="replacement-differences"><summary>See differences ${icon('plus',true)}</summary><p class="detail-note">${esc((a.differences||[]).join(' · '))}</p></details><div class="replacement-actions">${!state.job.demo&&a.availability==='listed_available'?`<button class="primary" data-action="use-piece" data-id="${item.id}" data-index="${item.alternatives.findIndex(x=>x.link===a.link)}" ${adapting?'disabled':''}>${item.occurrences?.length>1?'Use for all '+item.occurrences.length:translate('Use in my design · 1 credit','استخدمها في تصميمي · رصيد واحد')}</button>`:''}<a class="secondary" href="${esc(safe(a.link))}" target="_blank" rel="noopener noreferrer">View at store ${icon('external',true)}</a></div></div></article>`).join('')}
 <details class="product-details"><summary>Piece details ${icon('plus',true)}</summary><p class="detail-note">${esc(item.description)}</p></details>${!['kept','searching','idle'].includes(item.status)&&!state.job.demo&&!adapting?`<button class="secondary wide" data-action="search-item" data-id="${item.id}">${esc(translate('Search again · 2 credits','بحث جديد · رصيدان'))}</button>`:''}</div>`,'item');state.itemId=item.id;return;}

 const specRows=[['Includes',o.purchase_unit||'Product shown — confirm store options'],['Colour',o.color||item.specs?.color||'See store photo'],['Material',o.material||item.specs?.material||'Confirm at store'],['Store size',o.dimensions||'Not listed'],['Room fit','Not verified — check measurements'],['Availability',o.availability==='out_of_stock'?'Out of stock':o.availability==='listed_available'?'Listed in stock':'Confirm at store'],['Market',o.market_scope==='local'?country().en:'International · check delivery'],['Price source',o.price==null?'Not published':o.evidence==='product_page'?'Store product page':'Search listing · confirm at store']];
 showSheet(`<div class="sheet-body"><h2>${esc(item.name_en)}${item.quantity>1?` <span class="title-quantity">× ${item.quantity}</span>`:''}</h2><div class="comparison"><figure><figcaption>In your design</figcaption><img src="${esc(item.crop)}" alt="Piece from your design"></figure><figure><figcaption>At the store</figcaption><img src="${esc(safe(o.image))}" alt="${esc(o.title)}"></figure></div>${item.offers.length>1?`<div class="offer-nav" aria-label="Matching store options">${item.offers.map((a,i)=>`<button class="offer-thumb${a.link===o.link?' active':''}" data-action="offer" data-id="${item.id}" data-index="${i}" aria-label="View option ${i+1} from ${esc(a.source)}" aria-pressed="${a.link===o.link}"><img src="${esc(safe(a.image))}" alt="${esc(a.title)}"></button>`).join('')}</div>`:''}<div class="offer-head"><div><h3>${esc(o.title)}</h3><p class="merchant">${esc(o.source)}${o.market_scope!=='local'?' · International':''}</p></div><strong>${esc(o.price!=null?money(o.price,o.currency):'Price at store')}</strong></div><p class="match-note">${icon('check',true)}Visually checked · confirm the size</p><p class="detail-note">${o.availability==='listed_available'?'Listed in stock':'Availability unconfirmed · check at store'}</p>${o.purchase_unit?`<p class="notice">${esc(o.purchase_unit)}</p>`:''}<details class="product-details"><summary>Details & measurements ${icon('plus',true)}</summary><ul class="spec-list">${specRows.map(([a,b])=>`<li><span>${a}</span><span>${esc(b)}</span></li>`).join('')}</ul><p class="detail-note">${esc(o.match_reason)}${item.mode!=='ready'?' Quantity and installation need measuring.':''}</p></details><div class="purchase-actions">${item.mode==='ready'?`<div class="quantity"><button data-action="quantity" data-id="${item.id}" data-delta="-1" aria-label="Reduce quantity">−</button><span>${qty(item)}</span><button data-action="quantity" data-id="${item.id}" data-delta="1" aria-label="Increase quantity">+</button></div>`:''}<a class="primary" href="${esc(safe(o.link))}" target="_blank" rel="noopener noreferrer">${o.availability==='out_of_stock'?'Check availability':'View at store'} ${icon('external',true)}</a></div></div>`,'item');state.itemId=item.id;
}
function countryCode(){return state.market;}
const originalLayer=createOriginalLayer({request:api,getLanguage:()=>shell?.getLanguage()||'en',
 onSaved:(key,view)=>{for(const [index,design] of (state.job?.designs||[]).entries()){const item=design.items?.find(x=>[state.job.id,index,x.id,view.lastSearch.country].join(':')===key);if(!item)continue;item.original_views={...item.original_views,[view.lastSearch.country]:view};item.original_view=view;item.original_saved_at=Date.now();if(state.job.demo){demoViews[key]={view,at:Date.now()};for(const old of Object.keys(demoViews).sort((a,b)=>demoViews[b].at-demoViews[a].at).slice(12))delete demoViews[old];try{localStorage.setItem('spaces-demo-views-v1',JSON.stringify(demoViews));}catch{}}if(state.design===index)renderShop();}},
 onPick:saveDesignPick,
 onStatus:(key,busy)=>{const item=selected()?.items.find(x=>searchKey(x)===key);if(item){if(busy&&!pointStarted.has(key))pointStarted.set(key,Date.now());renderShop();}},
 onClose:()=>{document.querySelector('#findzia-home-spaces')?.fzBilling?.refresh(true);renderShop();}
});
async function openItem(id,{retry=false}={}){
 const item=selected()?.items.find(x=>x.id===id);if(!item)return;
 if(!canShopPiece(item))return findSpecialist(id);
 closeSheet();pointFocus={key:keyFor(item),id,marker:pointFocus?.key===keyFor(item)?pointFocus.marker:undefined,waiting:false};
 await originalLayer.open({key:searchKey(item),name:item.name_en,crop:item.crop,market:countryCode(),room:state.job.id,design:state.design,item:item.id,
  readOnly:!!state.job.demo,newSearch:retry,view:retry?null:resultView(item),picks:picksFor(item)});renderShop();
}

function summary(){const t=total(),items=selected().items;showSheet(`<div class="sheet-body"><h2>Your shopping list</h2><div class="list-total">${t.count?esc(money(t.sum)):'No prices yet'}</div><p>${t.count} of ${t.items} pieces included in this total.</p><ul class="list-items">${items.map(x=>{const o=chosen(x);return `<li><span>${esc(x.name_en)}${x.mode==='ready'?' × '+qty(x):''}</span><span>${o?.price!=null?esc(money(o.price,o.currency)):x.mode==='keep'?'Keep':'—'}</span></li>`;}).join('')}</ul><p class="detail-note">Items without prices, international currencies, measured materials, custom work, delivery and installation are not included.</p><button class="primary wide" data-action="export">Save shopping list ${icon('download',true)}</button></div>`,'summary');}
async function demo(button){resetRoom();const token=roomContext.capture();if(button)button.disabled=true;try{const c=await api('/api/config');if(!roomContext.current(token))return;if(c.demo){const job=await api('/api/jobs/'+c.demo);if(!applyJob(job,token))return;renderKey='';view('designs');if(active())poll();}else{const r=await fetch('/hero.webp');await loadFile(new File([await r.blob()],'example.webp',{type:'image/webp'}));}}catch(e){toast(e.message);}finally{if(button)button.disabled=false;}}
function setMarket(id){if(!state.config.markets[id])return;marketChosen=true;if(state.market===id)return;localCatalog.clear();originalLayer.close();state.market=id;syncMarket();shell?.setMarketLanguage();if(state.view==='shopping')renderShop();}
function openMarket(){const language=shell?.getLanguage()||'en';const names=new Intl.DisplayNames([language],{type:'region'});showSheet(`<div class="sheet-body"><h2>Shop in</h2><p class="market-intro">${esc(translate('Your location first. Choose another market anytime.','بلدك أولًا. يمكنك تغيير بلد التسوّق متى شئت.'))}</p><div class="country-list">${orderedMarkets(state.config.markets,state.detectedMarket).map(([k,m])=>`<button class="country-choice${k===state.market?' selected':''}" data-action="set-market" data-id="${k}" aria-pressed="${k===state.market}"><span class="country-flag" aria-hidden="true">${m.flag}</span><span class="country-name" translate="no">${esc(m.name)}</span>${k===state.detectedMarket?'<span class="country-here" aria-hidden="true">'+icon('check',true)+'</span>':''}</button>`).join('')}</div><div class="market-preferences"><label>${esc(translate('Language','اللغة'))}<select id="spaces-language">${Object.entries(shell?.languages||{en:'English',ar:'العربية'}).map(([k,v])=>`<option value="${k}"${language===k?' selected':''}>${esc(v)}</option>`).join('')}</select></label><label>${esc(translate('Currency','العملة'))}<select aria-label="Currency" disabled><option>${esc(state.config.markets[state.market].currency)}</option></select></label><p>Currency follows the selected market.</p></div></div>`,'market');$('#spaces-language').addEventListener('change',e=>shell?.setLanguage(e.target.value));}
async function history(){resetRoom();const token=roomContext.capture();view('history');$('#history-list').innerHTML='<p>Loading your rooms…</p>';try{const data=await api('/api/jobs');if(!roomContext.current(token))return;$('#history-list').innerHTML=data.jobs.length?data.jobs.map(j=>`<button class="history-card" data-action="load-job" data-id="${j.id}"><img src="${esc(j.designs.find(d=>d.image)?.image||j.original)}" alt="${esc(j.room)}"><div><h3>${esc(j.room)}</h3><p>${new Date(j.created).toLocaleDateString('en-GB',{day:'numeric',month:'short'})}</p></div></button>`).join(''):'<div class="empty-items"><p>Your next room starts with a photo.</p><button class="primary" data-action="upload">Add your room</button></div>';}catch(e){$('#history-list').innerHTML=`<p>${esc(e.message)}</p>`;}}
function downloadBlob(blob,name){const a=document.createElement('a'),u=URL.createObjectURL(blob);a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1500);}
async function saveDesign(){try{const r=await fetch(selected().image);if(!r.ok)throw Error();const blob=await r.blob();downloadBlob(blob,'Findzia-'+selected().id+'.'+(blob.type.includes('jpeg')?'jpg':blob.type.includes('webp')?'webp':'png'));}catch{toast('The image couldn’t be saved. Please try again.');}}
function exportList(){const d=selected(),lines=['Findzia Spaces — '+d.title,'Market: '+country().en,''];for(const item of d.items){const o=chosen(item);lines.push(item.name_en+(item.mode==='ready'?' × '+qty(item):''),o?o.title:'No visually checked store match yet',o?(o.price!=null?money(o.price,o.currency):'Price at store'):'',o?.link||'',o?.dimensions?'Store measurements: '+o.dimensions:'Size must be checked','');}lines.push('Partial total: '+money(total().sum),'Only priced ready-made pieces in the selected currency are included. Confirm size, delivery, availability and price with each store.');downloadBlob(new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}),'Findzia-shopping-list.txt');}
document.addEventListener('click',async e=>{const el=e.target.closest('[data-action]');if(!el||el.disabled||gestureDragged)return;const action=el.dataset.action,index=Number(el.dataset.index),id=el.dataset.id;try{switch(action){
 case 'inside':{
  const g=gallery;if(!galleryCurrent(g)||g.target===index)break;
  g.target=index;g.note='';drawRooms();await getRooms(g,'open',index);break;
 }
 case 'map-rooms':stopGallery();drawRooms();break;
 case 'back-to-plan':await backToPlan();break;
 case 'studio-style':styleTour.choose(index);break;
 case 'studio-play':styleTour.toggle();break;
 case 'design-slide':{const grid=$('#design-grid'),card=grid.querySelector('[data-design-index="'+index+'"]');if(card)grid.scrollBy({left:card.getBoundingClientRect().left-grid.getBoundingClientRect().left,behavior:reduced?'instant':'smooth'});break;}
 case 'home':resetRoom();view('home');break;
 case 'redesign':el.disabled=true;try{await prepareRedesign();}finally{el.disabled=false;}break;
 case 'new-design':if(state.job?.options?.floorPlan||state.job?.options?.interior){resetRoom();view('home');}else $('#file-input').click();break;
 case 'add-photo':$('#file-input').click();break;
 case 'options':if(state.floorPlan){plans.edit(state.image,$('#design-request').value,state.planLayout);break;}$('#space-options').showModal();break;
 case 'options-done':$('#space-options').close();break;
 case 'upload':if(sheetMode==='photo-source')closeSheet();$('#file-input').click();break;
 case 'camera':if(sheetMode==='photo-source')closeSheet();$('#camera-input').click();break;
 case 'demo':await demo(el);break;
 case 'market':openMarket();break;
 case 'set-market':setMarket(id);closeSheet();break;
 case 'local-stores':{const item=selected()?.items.find(x=>x.id===state.itemId);if(item)await localCatalog.load(item);break;}
 case 'designs':if(state.job?.options?.interior){await backToPlan();break;}pointFocus=null;closeSheet();view('designs');break;
 case 'choose':await choose(index);break;
 case 'retry':el.disabled=true;generationStarted=Date.now();if(await changeJob('/retry',{design:index})){renderKey='';if(state.view==='shopping')renderShop();else renderDesigns();poll();}break;
 case 'original':showSheet(`<figure class="original-preview"><figcaption>${esc(translate('Your original room','صورتك الأصلية'))}</figcaption><img src="${esc(state.job.original)}" alt="${esc(translate('Your original room','صورتك الأصلية'))}"></figure>`,'preview');break;
 case 'compare':state.compare=!state.compare;renderShop();break;
 case 'photo-pick':pickFromPhoto(e,el);break;
 case 'pieces':browsePieces();break;
 case 'service-piece':findSpecialist(id);break;
 case 'other-work':requestOtherWork();break;
 case 'select-piece':selectPiece(id,el.dataset.marker);break;
 case 'clear-piece':pointFocus=null;renderShop();break;
 case 'start-piece':await openItem(id);break;
 case 'item':openItem(id);break;
 case 'remove-pick':{const item=selected().items.find(x=>x.id===id),product=item&&picksFor(item)[index];if(!product)break;el.disabled=true;try{await saveDesignPick({key:keyFor(item),room:state.job.id,design:state.design,item:id,readOnly:!!state.job.demo},product,true);}finally{el.disabled=false;}break;}
 case 'offer':{const item=selected().items.find(x=>x.id===id);state.selections[keyFor(item)]=item.offers[index].link;persistSelection();shopKey='';renderShop();renderItem(item);break;}
 case 'quantity':{const item=selected().items.find(x=>x.id===id);state.quantities[keyFor(item)]=Math.max(1,Math.min(20,qty(item)+Number(el.dataset.delta)));persistSelection();renderItem(item);shopKey='';renderShop();break;}
 case 'search-item':{el.disabled=true;await openItem(id,{retry:true});break;}
 case 'use-piece':{const item=selected().items.find(x=>x.id===id),offer=item?.alternatives?.[index];if(!offer)break;const previousStatus=selected().status;el.disabled=true;selected().status='adapting';selected().adaptation_error=null;renderItem(item);try{if(await changeJob('/replace',{design:state.design,item:id,offer:offer.link})){shopKey='';renderShop();poll();}}catch(e){selected().status=previousStatus;renderItem(item);throw e;}break;}
 case 'history':closeSheet();await history();break;
 case 'load-job':{resetRoom();const token=roomContext.capture(),job=await api('/api/jobs/'+id);if(applyJob(job,token)){renderKey='';view('designs');if(active())poll();}break;}
 case 'room-menu':showSheet(`<div class="sheet-body"><h2>Your design</h2><div class="menu-list"><button data-action="download">${icon('download')}Save image</button><button data-action="summary">${icon('folder')}Shopping list</button><button data-action="home">${icon('plus')}Start a new room</button></div></div>`,'menu');break;
 case 'download':await saveDesign();break;
 case 'summary':summary();break;
 case 'export':exportList();break;
 case 'close':closeSheet();break;
 }}catch(err){if(el)el.disabled=false;toast(err.message);}});
$('#sheet').addEventListener('click',e=>{if(e.target===$('#sheet')){const b=e.target.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)closeSheet();}});
$('#sheet').addEventListener('cancel',()=>{if(pointFocus)pointFocus.waiting=false;});
$('#sheet').addEventListener('close',()=>{if(!$('#sheet').open){sheetMode='';state.itemId=null;localCatalog.clear();}});
// Gentle release feedback; native scrolling and reduced-motion preferences stay intact.
if(!reduced){document.addEventListener('pointerup',e=>{const el=e.target.closest('button:not(.photo-pick-target):not(.hotspot):not(.hero-photo):not(.example-button)');if(el&&!el.disabled&&!gestureDragged)el.animate([{transform:'scale(.98)'},{transform:'scale(1)'}],{duration:200,easing:'ease-out'});});}
let dragStart=null;const handle=$('.sheet-handle');handle.addEventListener('pointerdown',e=>{dragStart={y:e.clientY,t:performance.now()};handle.setPointerCapture(e.pointerId);});handle.addEventListener('pointermove',e=>{if(dragStart){const y=Math.max(0,e.clientY-dragStart.y);$('#sheet').style.transform=`translateY(${y}px)`;}});handle.addEventListener('pointerup',e=>{if(!dragStart)return;const y=e.clientY-dragStart.y,v=y/(performance.now()-dragStart.t);dragStart=null;if(y>90||y>30&&v>.5)closeSheet();else{$('#sheet').style.transform='';if(!reduced)$('#sheet').animate([{transform:`translateY(${Math.max(0,y)}px)`},{transform:'translateY(-7px)',offset:.6},{transform:'translateY(0)'}],{duration:380,easing:'ease-out'});}});
let carouselDrag=null;$('#design-grid').addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse')return;carouselDrag={x:e.clientX,scroll:$('#design-grid').scrollLeft};gestureDragged=false;});$('#design-grid').addEventListener('pointermove',e=>{if(!carouselDrag)return;const dx=e.clientX-carouselDrag.x;if(Math.abs(dx)>8){gestureDragged=true;$('#design-grid').scrollLeft=carouselDrag.scroll-dx;}});document.addEventListener('pointerup',()=>{carouselDrag=null;setTimeout(()=>gestureDragged=false,50);});
new ResizeObserver(()=>{if(state.view==='shopping')renderShop();}).observe($('#design-canvas'));
document.addEventListener('load',event=>{if(state.view==='shopping'&&event.target.id==='selected-image')renderShop();},true);
// Only room coordinates are retained across account navigation. Session tokens
// stay exclusively with the original account's same-origin session storage.
document.addEventListener('spaces:account-navigation',()=>{
 try{sessionStorage.setItem('spaces-account-room',JSON.stringify({job:state.job?.id,design:state.design,view:state.view,market:state.market,at:Date.now()}));}catch{}
});
// Photo selection is local: enable it as soon as its handlers are attached.
// Access and credit checks still run before generating any design.
$$('[data-action="add-photo"], [data-action="upload"], [data-action="camera"], [data-action="demo"]').forEach(el=>el.disabled=false);
init().then(async allowed=>{
 if(!allowed)return;
 let saved;try{saved=JSON.parse(sessionStorage.getItem('spaces-account-room'));sessionStorage.removeItem('spaces-account-room');}catch{}
 if(!saved||Date.now()-saved.at>86400000||!state.config.markets[saved.market])return;
 state.market=saved.market;marketChosen=true;syncMarket();shell?.setMarketLanguage();
 if(!/^[a-f0-9]{24}$/.test(saved.job||''))return;
 try{const token=roomContext.capture(),job=await api('/api/jobs/'+saved.job);if(!applyJob(job,token))return;state.design=Math.max(0,Math.min(job.designs.length-1,Number(saved.design)||0));if(saved.view==='shopping'&&job.designs[state.design].needs_rescan)await choose(state.design);else{view(saved.view==='shopping'?'shopping':'designs');if(active())poll();}}catch{toast('Your room is no longer available.');}
});


const shellReady=mountFindzia({getMarket:()=>state.market,getMarkets:()=>state.config.markets,setMarket,openMarket,openDesigns:history,home:()=>{resetRoom();view('home');},notice:toast}).then(value=>{shell=value;syncMarket();shell.setMarketLanguage();}).catch(()=>toast('Couldn’t load the menu. Please refresh.'));

document.addEventListener('spaces:locale',()=>{if(state.view==='designs')renderDesigns();if(state.view==='shopping')renderShop();originalLayer.refreshLanguage?.();});

// Preserve scrolling and pinch zoom, without iOS image peek/share callouts.
document.addEventListener('contextmenu',event=>{if(event.target.closest?.('.design-image,.design-canvas,.setup-photo,.original-peek,.preview-photo'))event.preventDefault();});

// Keep compact controls pretranslated; scope stays in the optional sheet.
function refreshSceneCopy(){
 const language=document.documentElement.lang;
 $$('[data-scene]').forEach(node=>{const text=sceneText(language,node.dataset.scene);if(node.textContent!==text)node.textContent=text;});
 // The shared translator observes aria-label and reapplies html.lang.
 // Writing the same label again would keep both observers running forever.
 const options=$('.scene-options'),label=sceneText(language,'options');
 if(options&&options.getAttribute('aria-label')!==label)options.setAttribute('aria-label',label);
}
refreshSceneCopy();
new MutationObserver(refreshSceneCopy).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
$('#space-options').addEventListener('click',event=>{if(event.target===$('#space-options')){const r=event.target.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)event.target.close();}});

