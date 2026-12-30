import {mapPlanRooms,interiorImage,planPreview,discussPlan,analyzePlan,designPlanPrompt,verifyPlan} from './floor-plan.mjs';
import {designBilling} from './design-billing.mjs';
import {searchLocalCatalog} from './shopify.mjs';
import {searchOriginalPiece,prioritizeOriginalPiece,SEARCH_ENGINE,SEARCH_REVISION} from './findzia-engine.mjs';
import {checkStock} from './stock.mjs';
import {STOCK_VERSION} from './availability.mjs';
import http from 'node:http';
import {preferLocalResults} from './public/product-order.js';
import {filterApprovedItem,sourceScope,SOURCE_POLICY_VERSION,APPROVED_GLOBAL_STORES,FURNITURE_STORES} from './sourcing.mjs';
import {readFileSync,writeFileSync,mkdirSync,existsSync,renameSync,rmSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,createHmac,createHash,timingSafeEqual} from 'node:crypto';
import {MARKETS,STYLES,gemini,configureModels} from './engine.mjs';
import {cropPiece,pool} from './matching.mjs';
import {adaptPiece} from './adaptation.mjs';
import {groupIdenticalPieces,occurrences} from './identity.mjs';
import {canShopPiece} from './public/piece-intent.js';
import {detectRoom,designPrompt,verifyRoomFunction} from './room-function.mjs';
import {prepareInventory,inspectCandidate} from './inventory-pipeline.mjs';
import {analysisImage} from './engine.mjs';
import {identifyPieces,inventoryRepairTarget,INVENTORY_VERSION,retainInventoryResults} from './inventory.mjs';
import {originalPage,savedOriginalView} from './original-page.mjs';
import {updateDesignPicks} from './public/design-picks.js';
import {createDetailsService} from './product-details.mjs';
import {createAccountErasure,ERASURE_PATH,MAX_ERASURE_BYTES,retainBillingOwner} from './account-erasure.mjs';

const ROOT=fileURLToPath(new URL('.',import.meta.url));
const DATA=resolve(process.env.SPACES_DATA_DIR||resolve(ROOT,'data'));
mkdirSync(DATA,{recursive:true,mode:0o700});
const STATE=resolve(DATA,'state.json');
let state={jobs:{},quota:{}};
try{state=JSON.parse(readFileSync(STATE,'utf8'));}catch{}
const tasks=new Map(),itemTasks=new Map(),roomRequests=new Set();
const trial=process.env.SPACES_TRIAL_TOKEN||'';
const secret=trial||'development-only';
const publicMode=process.env.SPACES_PUBLIC_LAUNCH==='true';
const chargeDesigns=process.env.FINDZIA_SPACES_PRICING_ENABLED==='true';
const admissions=new Set();
function allowedOrigin(req){return ['https://findzia.com','https://www.findzia.com','https://www.findzai.com','https://findzia-spaces-production.up.railway.app',...(!secure?['http://'+req.headers.host]:[])].includes(String(req.headers.origin||''));}
async function reserveDesignMutation(req,owner,id,d,key){
 const lock='design:'+id;if(admissions.has(lock))throw error('JOB_BUSY',409);admissions.add(lock);
 try{const [charge]=await reserveDesigns(req,owner,key,1);d.billing=charge;return charge;}finally{admissions.delete(lock);}
}
async function reserveDesigns(req,owner,id,count=3){
 if(!chargeDesigns)return [];
 if(!allowedOrigin(req))throw error('origin_not_allowed',403);
 const authorization=String(req.headers.authorization||'');
 if(!/^Bearer [^\s]{16,4096}$/.test(authorization))throw error('sign_in_required',401);
 const requests=Array.from({length:count},(_,i)=>createHash('sha256').update(owner+':'+id+':'+i).digest('hex'));
 const data=await designBilling('reserve',{requests},{Authorization:authorization,Origin:req.headers.origin});
 return data.reservations;
}
async function settleDesign(d,success){
 if(!d.billing)return;
 d.billing.success=success;persist();
 try{await designBilling('finish',d.billing);delete d.billing;persist();}catch{console.log('SPACES_CREDIT_SETTLEMENT pending=true');}
}
async function retrySettlements(){for(const j of Object.values(state.jobs))for(const d of j.designs||[])if(d.billing&&typeof d.billing.success==='boolean')await settleDesign(d,d.billing.success);}

const secure=process.env.NODE_ENV==='production';
function persist(){state.revision=(state.revision||0)+1;writeFileSync(STATE+'.tmp',JSON.stringify(state),{mode:0o600});renameSync(STATE+'.tmp',STATE);}
function cleanup(){for(const [id,j] of Object.entries(state.jobs)){if(j.owner!=='demo'&&!j.designs.some(d=>d.billing)&&Date.now()-j.created>86400000){delete state.jobs[id];rmSync(resolve(DATA,id),{recursive:true,force:true});}}for(const k of Object.keys(state.quota)){if(!k.startsWith(new Date().toISOString().slice(0,10)))delete state.quota[k];}persist();}
for(const j of Object.values(state.jobs))retainBillingOwner(j);
for(const j of Object.values(state.jobs))for(const d of j.designs||[]){if(['generating','analyzing','searching','adapting'].includes(d.status)){if(d.status==='analyzing'&&d.inventory_version!==INVENTORY_VERSION&&d.inventory_backup?.items?.length)d.items=d.inventory_backup.items;d.status=d.image?'ready':'error';d.error='INTERRUPTED';}for(const x of d.items||[]){if(x.status==='searching')x.status='idle';for(const o of [...(x.offers||[]),...(x.alternatives||[])])if(o.stock_version!==STOCK_VERSION&&o.availability!=='out_of_stock')o.availability='unknown';const before=(x.offers?.length||0)+(x.alternatives?.length||0);Object.assign(x,filterApprovedItem(x,j.options.market));if(before&&!x.offers.length&&!x.alternatives.length&&x.status!=='kept'){x.status='idle';x.phase='queued';}}}
for(const j of Object.values(state.jobs))for(const d of j.designs||[])if(d.billing&&typeof d.billing.success!=='boolean')d.billing.success=!!d.image&&d.image!==d.billing.imageBefore;
cleanup();
setInterval(()=>retrySettlements().catch(()=>{}),30000).unref();
for(const j of Object.values(state.jobs))if(j.measurement?.status==='analyzing'){j.measurement.status='error';j.measurement.error='INTERRUPTED';}
setInterval(cleanup,3600000).unref();
function sign(v){return createHmac('sha256',secret).update(v).digest('hex');}
function constantEqual(a,b){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);}
function sessionValue(raw){if(typeof raw!=='string'||raw.length>512)return null;const parts=raw.split('.'),[id,stamp,sig]=parts;if(parts.length!==3||!/^[a-f0-9]{32}$/.test(id||'')||!/^\d{13}$/.test(stamp||'')||Number(stamp)<Date.now()||!/^[a-f0-9]{64}$/.test(sig||'')||!constantEqual(sign(id+'.'+stamp),sig))return null;return id;}
function session(req){const raw=String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('spaces_session='))?.slice(15)||'';return sessionValue(raw);}
function cookie(id=randomBytes(16).toString('hex')){const stamp=Date.now()+7*86400000,value=id+'.'+stamp;return 'spaces_session='+value+'.'+sign(value)+'; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800'+(secure?'; Secure':'');}
const accountErasure=createAccountErasure({state,directory:DATA,persist,sessionOwner:sessionValue,isBusy:({roomIds})=>{
 const ids=new Set(roomIds);
 // A reservation still awaiting the account server has no verified member yet.
 // Wait for it instead of racing a new room into existence during deletion.
 if(admissions.size||[...roomRequests].some(request=>!request.room||ids.has(request.room)))return true;
 return [...tasks.keys(),...itemTasks.keys()].some(key=>key.split(':').some(part=>ids.has(part)));
}});
accountErasure.recover();
const headers={'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(self), microphone=(), geolocation=(), payment=*', 'Content-Security-Policy':"default-src 'self'; script-src 'self' https://cdn.paddle.com https://*.myfatoorah.com; style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' https://api.findzia.com https://*.paddle.com https://*.myfatoorah.com; frame-src 'self' https://*.paddle.com https://*.myfatoorah.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' https://*.paddle.com https://*.myfatoorah.com"};
function send(res,status,value,extra={}){res.writeHead(status,{...headers,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...extra});res.end(typeof value==='string'?value:JSON.stringify(value));}
function error(code,status=400){return Object.assign(Error(code),{status});}
async function body(req,cap=19*1024*1024){let size=0,chunks=[];for await(const b of req){size+=b.length;if(size>cap)throw error('IMAGE_TOO_LARGE',413);chunks.push(b);}try{return JSON.parse(Buffer.concat(chunks));}catch{throw error('INVALID_INPUT');}}
async function erasureBody(req){let size=0,chunks=[];for await(const b of req){size+=b.length;if(size>MAX_ERASURE_BYTES)throw error('ERASURE_REQUEST_TOO_LARGE',413);chunks.push(b);}return Buffer.concat(chunks);}
function ownerJob(id,owner){const j=state.jobs[id];if(!j||j.owner!==owner&&j.owner!=='demo')throw error('NOT_FOUND',404);return j;}
function mutateJob(id,owner){const j=ownerJob(id,owner);if(j.owner==='demo')throw error('DEMO_READ_ONLY',403);return j;}
// Each room gets a private, single-image shopping job. This keeps item IDs,
// crops, saved offers and searches isolated from its siblings and the plan.
function roomSnapshot(parent,d){
 const atlas=d.atlas;
 if(!atlas||atlas.source!==d.image)return {status:'idle'};
 return {status:atlas.status,rooms:atlas.rooms.map(({ar,en,box,child},index)=>{
  const job=state.jobs[child],view=job?.designs[0];
  const linked=job&&job.parent===parent.id&&job.owner===parent.owner;
  return {ar,en,box,index,...(linked&&view.image?{job:child,image:'/media/'+child+'/'+view.image}:{}),
   status:!linked?'idle':view.image?'ready':view.status==='generating'?'pending':'error'};
 })};
}
function planRooms(j,i,mode,index){
 const d=j.designs[i],owner=j.owner,source=d.image;
 if(!j.options.floorPlan||!source||j.owner==='demo')throw error('INVALID_INPUT');
 const key='rooms:'+j.id+':'+i;
 const status=roomSnapshot(j,d);
 if(mode==='status')return status;
 if(mode==='list'){
  if(status.status==='ready'||tasks.has(key))return status;
  if(tasks.size>=10)throw error('PROVIDER_BUSY',429);
  consume(owner,'room-map',90);
  const atlas=d.atlas={source,status:'pending',rooms:[]};persist();
  launch(key,async()=>{
   try{
    atlas.rooms=await mapPlanRooms(await analysisImage(fileImage(j,source)));
    atlas.status='ready';
   }catch{atlas.status='error';}
   persist();
  });
  return roomSnapshot(j,d);
 }
 if(mode!=='open'||!Number.isSafeInteger(index)||status.status!=='ready'||!status.rooms[index])throw error('INVALID_INPUT');
 const room=d.atlas.rooms[index],prior=status.rooms[index];
 if(prior.status==='pending'||prior.status==='ready')return status;
 if(tasks.has(key+':'+index))return status;
 if(tasks.size>=10)throw error('PROVIDER_BUSY',429);
 consume(owner,'room-view',60);
 consume('all','room-view',600);
 const id=room.child||randomBytes(12).toString('hex');
 const child={id,owner,parent:j.id,created:j.created,billing_owner:j.billing_owner,room:room.en,
  options:{...j.options,floorPlan:false,room:room.en,request:'',keep:'',interior:{parent:j.id,design:i,index,en:room.en,ar:room.ar}},
  designs:[{id:'room',status:'generating',image:null,items:[],retries:0}]};
 mkdirSync(resolve(DATA,id),{recursive:true,mode:0o700});
 room.child=id;state.jobs[id]=child;persist();
 launch(key+':'+index,async()=>{
  const view=child.designs[0];
  try{
   const bytes=await cropPiece(readFileSync(resolve(DATA,j.id,source)),room.box);
   writeFileSync(resolve(DATA,id,'original.jpg'),bytes,{mode:0o600});
   const result=await interiorImage(fileImage(child,'original.jpg'),await analysisImage(fileImage(j,source)),room);
   if(state.jobs[id]!==child||d.image!==source)throw Error('STALE');
   const name=result.mimeType==='image/jpeg'?'design-0.jpg':'design-0.png';
   const {default:sharp}=await import('sharp');
   const data=Buffer.from(result.data,'base64'),meta=await sharp(data,{limitInputPixels:40000000}).metadata();
   if(!['jpeg','png'].includes(meta.format)||Math.min(meta.width,meta.height)<160)throw Error('INVALID_IMAGE');
   writeFileSync(resolve(DATA,id,name),data,{mode:0o600});
   view.image=name;view.status='ready';persist();
   launch('shop:'+id+':0',()=>identifyAndShop(child,0));
  }catch{view.status='error';persist();}
 });
 return roomSnapshot(j,d);
}

function publicJob(j){return {id:j.id,revision:state.revision||0,created:j.created,room:/[\u0600-\u06ff]/.test(j.room)?'Your room':j.room,options:j.options,original:'/media/'+j.id+'/original.jpg',demo:j.owner==='demo',designs:j.designs.map(({atlas,furnishing,inventory_backup,opened_image,billing,...d},i)=>({...d,title:STYLES[i].en,description:'',needs_rescan:d.matching_version!==3||d.inventory_version!==INVENTORY_VERSION,items:d.matching_version===3?(d.items||[]).map(x=>preferLocalResults(filterApprovedItem(x,j.options.market))).map(({furnishing_offers,...x})=>({...x,offers:(x.offers||[]).map(o=>({...o,purchase_unit:o.purchase_unit||(/pillow|cushion/i.test(x.name_en)&&/\b(?:cover|case)\b/i.test(o.title)?'Cover only · insert not included':null)})),occurrences:occurrences(x).map(v=>({...v,crop:v.crop?'/media/'+j.id+'/'+v.crop:null})),crop:x.crop?'/media/'+j.id+'/'+x.crop:null})):[],image:d.image?'/media/'+j.id+'/'+d.image:null}))};}
function consume(owner,key,max){const q=new Date().toISOString().slice(0,10)+':'+owner+':'+key;if((state.quota[q]||0)>=max)throw error('TRIAL_LIMIT',429);state.quota[q]=(state.quota[q]||0)+1;persist();}
const productDetails=createDetailsService({directory:resolve(DATA,'product-details'),onStart:owner=>{
 // Separate bounded enrichment allowance. Does not touch the Findzia wallet,
 // launch another search, or read every piece in a room in the background.
 consume(owner,'product-details',200);consume('all','product-details',2000);
}});
function reserveRoom(owner){
 const limit=(value,fallback)=>Number.isSafeInteger(Number(value))&&Number(value)>0?Math.min(1000,Number(value)):fallback;
 const prefix=new Date().toISOString().slice(0,10)+':',ownerKey=prefix+owner+':rooms',totalKey=prefix+'all:rooms';
 const ownerLimit=limit(process.env.SPACES_DAILY_ROOMS_PER_BROWSER,30),totalLimit=limit(process.env.SPACES_DAILY_ROOMS,100);
 // Check both counters before consuming either allowance.
 if((state.quota[ownerKey]||0)>=ownerLimit||(state.quota[totalKey]||0)>=totalLimit)throw error('TRIAL_LIMIT',429);
 state.quota[ownerKey]=(state.quota[ownerKey]||0)+1;state.quota[totalKey]=(state.quota[totalKey]||0)+1;persist();
}
function fileImage(j,file){const bytes=readFileSync(resolve(DATA,j.id,file));return {inlineData:{mimeType:bytes[0]===137?'image/png':bytes[0]===255?'image/jpeg':'image/webp',data:bytes.toString('base64')}};}
function launch(key,fn){if(tasks.has(key))return false;const p=Promise.resolve().then(fn).catch(e=>console.error('SPACES_TASK_FAILED',key,String(e.message).slice(0,80))).finally(()=>tasks.delete(key));tasks.set(key,p);return true;}
function searchLanguage(value){return ['en','ar','fr','de','es','it','pt','tr','ru','zh','ja','ko','hi','ur','id','ms'].includes(value)?value:'en';}
function options(raw){return {...(raw.floorPlan===true?{floorPlan:true,layout:['auto','replan'].includes(raw.layout)?raw.layout:'preserve'}:{}),market:MARKETS[raw.market]?raw.market:'SA',language:searchLanguage(raw.language),room:String(raw.room||'auto').slice(0,60),scope:['full','decor','scratch'].includes(raw.scope)?raw.scope:'full',request:String(raw.request||'').slice(0,raw.floorPlan===true?8000:600),keep:String(raw.keep||'').slice(0,400),notes:String(raw.notes||'').slice(0,400),budget:Math.min(1e7,Math.max(0,Number(raw.budget)||0)),width:Math.min(1000,Math.max(0,Number(raw.width)||0)),length:Math.min(1000,Math.max(0,Number(raw.length)||0))};}
async function generateDesign(j,index){
 const d=j.designs[index],started=Date.now();d.status='generating';d.generation_phase=j.room_context?'creating':'understanding';d.error=null;persist();
 try{
 const o=j.options,m=MARKETS[o.market]||MARKETS.SA;
 if(!j.room_context){j.room_context=await (j.options.floorPlan?analyzePlan:detectRoom)(await analysisImage(fileImage(j,'original.jpg')),j.options);j.room=j.room_context.room_en;persist();}
 const prompt=(o.floorPlan?designPlanPrompt:designPrompt)(j.room_context,o,STYLES[index].prompt,m.currency,index);
 let img,inventory,checked=false,correction='';
 const before=await analysisImage(fileImage(j,'original.jpg'));
 for(let attempt=0;attempt<2;attempt++){
   d.generation_phase='creating';persist();
   const generationStarted=Date.now();
   img=await gemini([{text:prompt+correction},fileImage(j,'original.jpg')],{image:true});
   d.generation_phase='checking';persist();
   const generated=Date.now(),photo=await analysisImage({inlineData:img});
   const inspection=await inspectCandidate({verify:()=>(o.floorPlan?verifyPlan:verifyRoomFunction)(before,photo,j.room_context),identify:onProgress=>identifyPieces(photo,{floorPlan:j.options.floorPlan,keep:j.options.keep,onProgress})});
   const check=inspection.check;inventory=inspection.inventory;
   console.log('SPACES_DESIGN_TIMING',j.id,index,JSON.stringify({generation_ms:generated-generationStarted,verification_ms:Date.now()-generated,total_ms:Date.now()-started,attempt:attempt+1}));
   console.log('SPACES_FUNCTION_CHECK',j.id,index,JSON.stringify({type:j.room_context?.type,ok:check.ok,attempt:attempt+1}));
   if(check.ok){checked=true;break;}
   correction=' Previous attempt did not meet the design brief. Correct this issue while respecting the source geometry: '+check.reason;
 }
 if(!checked)throw Error('ROOM_FUNCTION_MISMATCH');
 const buffer=Buffer.from(img.data,'base64');if(buffer.length<1000||buffer.length>15e6)throw Error('NO_IMAGE');
 // Native output MIME is retained; no upload metadata is copied into the result.
 d.image='design-'+index+(img.mimeType==='image/jpeg'?'.jpg':'.png');writeFileSync(resolve(DATA,j.id,d.image),buffer,{mode:0o600});d.status='ready';d.generation_phase='complete';console.log('SPACES_DESIGN_READY',index);launch('shop:'+j.id+':'+index,()=>identifyAndShop(j,index,inventory));
 }catch(e){d.status='error';d.error=e.message;console.error('SPACES_DESIGN_ERROR',index,e.message);}persist();await settleDesign(d,!!d.image);
}
async function generateJob(j){
 try{
 j.room_context=await (j.options.floorPlan?analyzePlan:detectRoom)(await analysisImage(fileImage(j,'original.jpg')),j.options);j.room=j.room_context.room_en;
 console.log('SPACES_ROOM_TYPE',j.id,JSON.stringify({type:j.room_context.type,label:j.room,confidence:j.room_context.confidence}));persist();
 await Promise.all(j.designs.map((_,i)=>generateDesign(j,i)));
 }catch(e){for(const d of j.designs){d.status='error';d.error=e.message;}persist();await Promise.all(j.designs.map(d=>settleDesign(d,false)));}
}
function lensURL(j,item){
 const expires=Date.now()+20*60000,path='/lens-media/'+j.id+'/'+item.crop;
 const base=process.env.SPACES_PUBLIC_URL||'https://'+process.env.RAILWAY_PUBLIC_DOMAIN;
 return base+path+'?expires='+expires+'&sig='+sign(path+':'+expires);
}
function findOne(j,d,item,{interactive=false,billing}={}){
 const key=j.id+':'+j.designs.indexOf(d)+':'+item.id;
 if(itemTasks.has(key)){if(interactive)prioritizeOriginalPiece(key);return itemTasks.get(key);}if(['done','empty'].includes(item.status)&&item.phase==='complete')return Promise.resolve();
 const task=searchOne(j,d,item,{key,interactive,billing}).finally(()=>itemTasks.delete(key));itemTasks.set(key,task);return task;
}
async function searchOne(j,d,item,{key,interactive,billing}){
 const saved={offers:item.offers||[],alternatives:item.alternatives||[]};
 item.status='searching';item.error=null;item.phase='queued';item.search_engine=SEARCH_ENGINE;item.started_at=Date.now();item.first_result_at=null;item.offers=[];item.alternatives=[];persist();
 try{
 if(!item.crop){const bytes=await cropPiece(readFileSync(resolve(DATA,j.id,d.image)),item.box);item.crop='crop-'+j.designs.indexOf(d)+'-'+item.id+'-r'+(d.inventory_revision||Date.now())+'.jpg';writeFileSync(resolve(DATA,j.id,item.crop),bytes,{mode:0o600});}
 // Send the actual crop, without a generated description, to the same original
 // image endpoint used by findzia.com. Its event stream owns every result.
 Object.assign(item,await searchOriginalPiece(readFileSync(resolve(DATA,j.id,item.crop)),j.options.market,{room:j.id,language:searchLanguage(j.options.language),taskKey:key,interactive,billing,onProgress:update=>{Object.assign(item,update);if(!item.first_result_at&&item.alternatives?.length){item.first_result_at=Date.now();console.log('SPACES_FIRST_RESULT',j.id,j.designs.indexOf(d),item.id,item.first_result_at-item.started_at,JSON.stringify(item.search_timing));}persist();}}));
 item.status=item.alternatives.length?'done':'empty';item.phase='complete';item.search_revision=SEARCH_REVISION;
 console.log('SPACES_ITEM_SEARCH',j.id,j.designs.indexOf(d),item.id,JSON.stringify({name:item.name_en,language:searchLanguage(j.options.language),diagnostics:item.search_diagnostics,matches:item.offers.length,alternatives:item.alternatives?.length||0,local:[...item.offers,...(item.alternatives||[])].filter(x=>x.market_scope==='local').length,stores:[...item.offers,...(item.alternatives||[])].slice(0,4).map(x=>x.source),elapsed_ms:Date.now()-item.started_at}));
 }catch(e){if(!item.offers?.length&&!item.alternatives?.length)Object.assign(item,saved);item.status='error';item.error=e.message;console.error('SPACES_SEARCH_ERROR',e.message);}persist();
}
async function identifyAndShop(j,index,precomputed=null){
 const d=j.designs[index],previous=d.items||[],image=d.image,started=Date.now();
 if(previous.length&&!d.inventory_backup)d.inventory_backup={version:d.inventory_version||1,items:previous};
 d.status='analyzing';d.error=null;d.items=[];d.inventory_complete=false;d.inventory_revision=Date.now();d.matching_version=3;d.search_revision=SEARCH_REVISION;d.search_language=searchLanguage(j.options.language);d.grouping_version=0;persist();
 const revision=d.inventory_revision,bytes=readFileSync(resolve(DATA,j.id,image));
 const publishPartial=items=>{
  if(d.image!==image||d.inventory_revision!==revision||!items.length)return;
  const next=retainInventoryResults(previous,items);
  if(!d.items.length)console.log('SPACES_INVENTORY_FIRST',j.id,index,JSON.stringify({elapsed_ms:Date.now()-started}));
  d.items=next.map(item=>d.items.find(old=>old.id===item.id)||item);
  d.inventory_version=INVENTORY_VERSION;
  persist();
 };
 precomputed?.subscribe?.(publishPartial);
 try{
 await prepareInventory({
  identify:async()=>{if(precomputed){const result=await precomputed;if(result.error)throw result.error;return result.items;}return identifyPieces(await analysisImage(fileImage(j,image)),{floorPlan:j.options.floorPlan,keep:j.options.keep,onProgress:publishPartial,onAttempt:details=>console.log('SPACES_INVENTORY_PARSE',j.id,index,JSON.stringify(details))});},
  isCurrent:()=>d.image===image&&d.inventory_revision===revision,
  canRefine:()=>d.opened_image!==image,
  prepare:async(items,review)=>{
   const retained=retainInventoryResults(previous,items).map(item=>!review?(d.items.find(old=>old.id===item.id)||item):item);
   await pool(retained,4,async item=>{
    try{
     const views=await pool(occurrences(item),3,async view=>{
      const crop=await cropPiece(bytes,view.box),name='crop-'+index+'-'+view.id+'-r'+revision+(review?'-review':'')+'.jpg';
      writeFileSync(resolve(DATA,j.id,name),crop,{mode:0o600});return {...view,crop:name};
     });
     item.crop=views[0].crop;if(item.occurrences?.length)item.occurrences=views;
    }catch{item.status='error';item.error='INVALID_CROP';}
   });
   return retained;
  },
  publish:(items,review)=>{
   d.items=items;d.inventory_complete=true;d.inventory_version=INVENTORY_VERSION;d.status='ready';if(review)d.grouping_version=2;
   // Only inventory and crops: store retrieval still requires the customer's action.
   persist();console.log(review?'SPACES_GROUPING_DONE':'SPACES_INVENTORY_USABLE',j.id,index,JSON.stringify({items:items.length,elapsed_ms:Date.now()-started}));
  },
  refine:items=>groupIdenticalPieces(items,fileImage(j,image),{keep:j.options.keep}),
  onReviewError:e=>console.log('SPACES_GROUPING_UNAVAILABLE',j.id,index,e.message)
 });
 }catch(e){if(!d.inventory_complete)d.inventory_version=0;if(!d.items?.length)d.items=previous;d.status=d.items?.length?'complete':'ready';d.error=e.message;console.error('SPACES_IDENTIFY_ERROR',j.id,index,e.message);persist();}
}
async function replacePiece(j,index,item,offer){
 const d=j.designs[index];d.status='adapting';d.adaptation_error=null;persist();
 try{
   // Finish already-started checks before changing the image they belong to.
   await tasks.get('shop:'+j.id+':'+index);
   await Promise.allSettled([...itemTasks].filter(([k])=>k.startsWith(j.id+':'+index+':')).map(([,p])=>p));
   Object.assign(offer,await checkStock(offer,j.options.market,{force:true}));
   if(offer.availability!=='listed_available'){
     if(offer.availability==='out_of_stock'){item.offers=(item.offers||[]).filter(o=>o.link!==offer.link);item.alternatives=(item.alternatives||[]).filter(o=>o.link!==offer.link);item.status='idle';}
     throw Error(offer.availability==='out_of_stock'?'OUT_OF_STOCK':'STOCK_UNCONFIRMED');
   }
   const result=await adaptPiece(fileImage(j,d.image),item,offer),revision=Date.now();
   const name='design-'+index+'-r'+revision+(result.mimeType==='image/jpeg'?'.jpg':'.png');
   writeFileSync(resolve(DATA,j.id,name),result.output,{mode:0o600});
   const updates=await pool(d.items,4,async piece=>{
     const views=await pool(occurrences(piece),3,async(v,k)=>{const box=piece.id===item.id?result.boxes[k]:v.box,crop=await cropPiece(result.output,box),file='crop-'+index+'-'+v.id+'-r'+revision+'.jpg';writeFileSync(resolve(DATA,j.id,file),crop,{mode:0o600});return {...v,box,crop:file,...(piece.id===item.id?{selection_boxes:[]}: {})};});
     return {piece,box:views[0].box,crop:views[0].crop,occurrences:views};
   });
   // Publish all copies of a repeated product in one atomic update.
   for(const {piece,...update} of updates)Object.assign(piece,update);
   item.offers=[result.offer];item.alternatives=[];item.status='done';item.description=offer.title;
   d.image=name;d.status='complete';persist();console.log('SPACES_PLACEMENT_READY',j.id,index,item.id);
 }catch(e){d.status='complete';d.adaptation_error=e.message;persist();console.log('SPACES_PLACEMENT_FAILED',j.id,index,e.message);}
 await settleDesign(d,!d.adaptation_error);
}
function makeJob(owner,opt,buffer,idempotency='',charges=[]){
 const id=randomBytes(12).toString('hex');mkdirSync(resolve(DATA,id),{recursive:true,mode:0o700});writeFileSync(resolve(DATA,id,'original.jpg'),buffer,{mode:0o600});
 const j={id,owner,created:Date.now(),idempotency,billing_mode:chargeDesigns?'metered':'unmetered',options:opt,room:opt.room==='auto'?'Your room':opt.room,designs:STYLES.map((s,i)=>({billing:charges[i],id:s.id,title:s.en,subtitle:s.en,description:s.description,palette:s.palette,status:'generating',generation_phase:'understanding',image:null,items:[],retries:0}))};retainBillingOwner(j,charges);state.jobs[id]=j;persist();return j;
}
export function createServer(){return http.createServer({requestTimeout:30000,headersTimeout:15000,maxHeaderSize:16384},async(req,res)=>{
 const activeRequest={room:null};
 try{
 const u=new URL(req.url,'http://localhost');let path=u.pathname;
 if(path===ERASURE_PATH){if(req.method!=='POST')throw error('NOT_FOUND',404);const raw=await erasureBody(req);return send(res,200,accountErasure.execute({method:req.method,path,headers:req.headers,raw}));}
 const lensMedia=path.match(/^\/lens-media\/([a-f0-9]{24})\/(crop-[0-2]-\d{1,2}(?:-r\d{13}(?:-review)?)?\.jpg)$/);
 if(lensMedia){
   const expires=Number(u.searchParams.get('expires')),sig=u.searchParams.get('sig')||'';
   if(!['GET','HEAD'].includes(req.method)||!Number.isFinite(expires)||expires<Date.now()||expires>Date.now()+21*60000||!constantEqual(sign(path+':'+expires),sig))throw error('NOT_FOUND',404);
   const f=resolve(DATA,lensMedia[1],lensMedia[2]);if(!state.jobs[lensMedia[1]]||!existsSync(f))throw error('NOT_FOUND',404);
   res.writeHead(200,{...headers,'Content-Type':'image/jpeg','Cache-Control':'private, max-age=60'});return res.end(req.method==='HEAD'?undefined:readFileSync(f));
 }

  if(path==='/healthz')return send(res,200,{ok:true,version:'spaces-1.0.0',public_launch:publicMode,flexible_credits:chargeDesigns,account_erasure:(process.env.FINDZIA_SPACES_ENGINE_KEY||'').length>=32,source_policy:SOURCE_POLICY_VERSION,lens:!!(process.env.SERPAPI_API_KEY||process.env.SEARCHAPI_API_KEY),generation:!!process.env.GEMINI_API_KEY,search:!!process.env.SERPER_API_KEY});
 if(path.startsWith('/trial/')){
   const supplied=path.slice(7);if(!['GET','HEAD'].includes(req.method)||!trial||!constantEqual(supplied,trial))throw error('NOT_FOUND',404);
   // Keep the invitation in the address when Safari opens an in-app browser's page.
   // Reopening it renews this browser's session without changing room ownership.
   res.setHeader('Set-Cookie',cookie(session(req)||undefined));path='/';
 }
 let owner=session(req);
 if(!publicMode&&u.pathname==='/'&&owner&&trial&&['GET','HEAD'].includes(req.method)){
   res.writeHead(303,{...headers,'Location':'/trial/'+trial,'Cache-Control':'no-store'});return res.end();
 }
 if(publicMode&&!owner&&['/','/account','/api/config'].includes(path)&&['GET','HEAD'].includes(req.method)){owner=randomBytes(16).toString('hex');res.setHeader('Set-Cookie',cookie(owner));}
 if(!secure&&!trial&&!owner){res.setHeader('Set-Cookie',cookie());owner='local-development';}
  if(path.startsWith('/api/')||path.startsWith('/media/')||path==='/account'){
   if(!owner)throw error('TRIAL_LINK_REQUIRED',401);
   if(!['GET','HEAD'].includes(req.method)&&req.headers['sec-fetch-site']==='cross-site')throw error('FORBIDDEN',403);
 }
 if(!['GET','HEAD'].includes(req.method)&&(path==='/api/jobs'||path.startsWith('/api/jobs/'))){activeRequest.room=path.match(/^\/api\/jobs\/([a-f0-9]{24})(?:\/|$)/)?.[1]||null;roomRequests.add(activeRequest);}
 if(path==='/api/plan-preview'&&req.method==='POST'){
   if(!allowedOrigin(req))throw error('origin_not_allowed',403);
   if(u.searchParams.get('brief')==='1'){
    if(tasks.size>8)throw error('PROVIDER_BUSY',429);
    consume(owner,'plan-consult',24);
    consume('all','plan-consult',500);
    return send(res,200,await discussPlan(await body(req,2000000)));
   }
   consume(owner,'plan-preview',80);
   return send(res,200,await planPreview(req,Number(u.searchParams.get('page')||1),u.searchParams.get('area')||''));
 }
 if(path==='/api/config'&&req.method==='GET')return send(res,200,{markets:MARKETS,styles:STYLES.map(({prompt,...s})=>s),configured:!!process.env.GEMINI_API_KEY&&!!process.env.SERPER_API_KEY,demo:Object.values(state.jobs).find(j=>j.owner==='demo'&&j.designs.some(d=>d.image))?.id||null});
 const measurePath=path.match(/^\/api\/jobs\/([a-f0-9]{24})\/measure$/);
 if(measurePath){ownerJob(measurePath[1],owner);throw error('ROOM_MEASUREMENTS_REQUIRED',410);}
 const detailsPath=path.match(/^\/api\/jobs\/([a-f0-9]{24})\/product-details(?:\/([a-f0-9]{64}))?$/);
 if(detailsPath){
  const j=ownerJob(detailsPath[1],owner);
  if(req.method==='GET'&&detailsPath[2]){const value=productDetails.get(detailsPath[2]);if(!value)throw error('NOT_FOUND',404);return send(res,200,value);}
  if(req.method==='POST'&&!detailsPath[2]){
   const b=await body(req),d=j.designs[Number(b.design)];
   if(!d?.items?.some(x=>String(x.id)===String(b.item)))throw error('NOT_FOUND',404);
   if(typeof b.url!=='string'||b.url.length>4096)throw error('INVALID_INPUT');
   let value;try{value=productDetails.request(b.url,b.language,owner);}catch(e){if(e.status)throw e;throw error('INVALID_INPUT');}
   return send(res,value.status==='pending'?202:200,value);
  }
  throw error('NOT_FOUND',404);
 }
 // Old account callbacks retain their fragment and render the Spaces shell.
 if(path==='/account'&&['GET','HEAD'].includes(req.method)){
   res.writeHead(200,{...headers,'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
   return res.end(req.method==='HEAD'?undefined:readFileSync(resolve(ROOT,'public/index.html')));
 }
 if(path==='/api/findzia-results'&&['GET','HEAD'].includes(req.method)){
   const page=await originalPage();
   const policy=headers['Content-Security-Policy'].replace("script-src 'self'", "script-src 'self' 'unsafe-inline' https://findzia.com").replace("style-src 'self'", "style-src 'self' https://findzia.com").replace("frame-ancestors 'none'", "frame-ancestors 'self'");
   res.writeHead(200,{...headers,'X-Frame-Options':'SAMEORIGIN','Content-Security-Policy':policy,'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
   return res.end(req.method==='HEAD'?undefined:page);
 }
 if(path==='/api/jobs'&&req.method==='GET')return send(res,200,{jobs:Object.values(state.jobs).filter(j=>j.owner===owner&&!j.parent).sort((a,b)=>b.created-a.created).map(publicJob)});
 if(path==='/api/jobs'&&req.method==='POST'){
   const b=await body(req);const idem=String(req.headers['idempotency-key']||'').slice(0,100);
   const prior=idem&&Object.values(state.jobs).find(j=>j.owner===owner&&j.idempotency===idem);if(prior)return send(res,200,publicJob(prior));
   if(!process.env.GEMINI_API_KEY||!process.env.SERPER_API_KEY)throw error('NOT_CONFIGURED',503);
   if(tasks.size>8)throw error('PROVIDER_BUSY',429);
   const encoded=String(b.image||'');if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(encoded))throw error('INVALID_IMAGE');
   const buffer=Buffer.from(encoded.split(',')[1],'base64');if(buffer.length>12*1024*1024||buffer.length<200||buffer[0]!==255||buffer[1]!==216||buffer[2]!==255)throw error('INVALID_IMAGE');
   if(chargeDesigns&&!/^[A-Za-z0-9_-]{20,100}$/.test(idem))throw error('REQUEST_ID_REQUIRED');
   const admission=owner+':'+idem;if(admissions.has(admission))throw error('search_in_progress',409);admissions.add(admission);
   try{
    reserveRoom(owner);const charges=await reserveDesigns(req,owner,idem);
    let j;try{j=makeJob(owner,options(b),buffer,idem,charges);}catch(e){await Promise.all(charges.map(c=>designBilling('finish',{...c,success:false}).catch(()=>{})));throw e;}
    launch('generate:'+j.id,()=>generateJob(j));return send(res,202,publicJob(j));
   }finally{admissions.delete(admission);}
 }
 // Catalog market and query come from the owned room, never client country hints.
 const catalogMatch=path.match(/^\/api\/jobs\/([a-f0-9]{24})\/catalog\/([0-2])\/(\d{1,2})$/);
 if(catalogMatch&&req.method==='GET'){
   const j=ownerJob(catalogMatch[1],owner),d=j.designs[Number(catalogMatch[2])],item=d?.items?.find(x=>String(x.id)===catalogMatch[3]);
   if(!item||item.mode==='keep')throw error('NOT_FOUND',404);
   consume(owner,'catalog',150);
   const market=j.options.market,result=await searchLocalCatalog(item.query||item.name_en,market,{language:(MARKETS[market]||MARKETS.SA).lang});
   return send(res,200,{market,...result});
 }
 const match=path.match(/^\/api\/jobs\/([a-f0-9]{24})(?:\/(select|retry|search|focus|replace|results|picks)(?:\/(\d+))?)?$/);
 if(match){const [,id,action,itemIndex]=match;
   if(req.method==='GET'&&!action)return send(res,200,publicJob(ownerJob(id,owner)));
   if(req.method==='DELETE'&&!action){
    const j=mutateJob(id,owner);
    if(j.parent)throw error('INVALID_INPUT');
    const family=[j,...Object.values(state.jobs).filter(x=>x.parent===id&&x.owner===owner)];
    const busy=[...tasks.keys(),...itemTasks.keys()];
    if(family.some(x=>x.designs.some(d=>d.billing)||busy.some(k=>k.includes(x.id))))throw error('JOB_BUSY',409);
    for(const x of family){delete state.jobs[x.id];rmSync(resolve(DATA,x.id),{recursive:true,force:true});}
    persist();return send(res,200,{ok:true});
   }
   if(req.method==='POST'){
     const j=action==='select'?ownerJob(id,owner):mutateJob(id,owner),b=await body(req),i=Number(b.design),d=j.designs[i];if(!d)throw error('INVALID_INPUT');if(d.status==='adapting')throw error('JOB_BUSY',409);
     if(action==='select'&&b.interiors){
       if(!allowedOrigin(req))throw error('origin_not_allowed',403);
       return send(res,200,planRooms(j,i,b.interiors,b.room));
     }
     if(j.parent&&action==='retry')throw error('INVALID_INPUT');
     if(action==='results'){
       const item=d.items.find(x=>x.id===String(itemIndex));if(!item)throw error('INVALID_INPUT');
       const market=String(b.view?.lastSearch?.country||'');if(!MARKETS[market])throw error('INVALID_INPUT');
       try{const view=savedOriginalView(b.view,market);item.original_views={...item.original_views,[market]:view};item.original_view=view;}catch{throw error('INVALID_INPUT');}
       item.original_saved_at=Date.now();persist();return send(res,200,{ok:true});
     }
     if(action==='picks'){
       const item=d.items.find(x=>x.id===String(itemIndex));if(!item)throw error('INVALID_INPUT');
       try{item.design_picks=updateDesignPicks(item.design_picks,b.product,b.remove===true);}catch(e){throw error(e.message);}
       persist();return send(res,200,{picks:item.design_picks});
     }
     if(action==='select'){
       j.selected_design=i;
       if(!d.image)throw error('DESIGN_NOT_READY',409);
       d.opened_image=d.image;persist();
       if(!['analyzing','adapting'].includes(d.status)&&!d.items.some(item=>item.status==='searching')&&((!d.items.length&&!d.inventory_complete)||d.matching_version!==3||d.inventory_version!==INVENTORY_VERSION)&&!tasks.has('shop:'+id+':'+i)){
         consume(owner,'select',12);d.status='analyzing';persist();launch('shop:'+id+':'+i,()=>identifyAndShop(j,i));
       }
       // Opening a design, changing language, or polling never starts retrieval.
       return send(res,202,publicJob(j));
     }
     if(action==='retry'){
       if(d.status!=='error'||d.retries>=2)throw error('TRIAL_LIMIT',429);
       consume(owner,'retry',6);if(d.billing)throw error('search_in_progress',409);await reserveDesignMutation(req,owner,id+':'+i,d,id+':retry:'+i+':'+d.retries);d.retries++;launch('retry:'+id+':'+i,()=>generateDesign(j,i));return send(res,202,publicJob(j));
     }
     if(action==='replace'){
       const item=d.items.find(x=>x.id===String(b.item)),offer=item?.alternatives?.find(x=>x.link===b.offer);
       if(!item||!offer||!(offer.search_engine===SEARCH_ENGINE&&offer.search_market===j.options.market||sourceScope(offer.link,j.options.market)))throw error('INVALID_INPUT');
       if(offer.availability!=='listed_available')throw error(offer.availability==='out_of_stock'?'OUT_OF_STOCK':'STOCK_UNCONFIRMED',409);
       consume(owner,'placements',8);if(d.billing)throw error('search_in_progress',409);const charge=await reserveDesignMutation(req,owner,id+':'+i,d,id+':adapt:'+i+':'+d.image+':'+item.id+':'+offer.link);d.billing=charge?{...charge,imageBefore:d.image}:undefined;d.status='adapting';d.adaptation_error=null;persist();launch('replace:'+id+':'+i,()=>replacePiece(j,i,item,offer));return send(res,202,publicJob(j));
     }
     if(action==='focus'||action==='search'){
       const item=d.items.find(x=>x.id===String(itemIndex));if(!item||item.status==='kept')throw error('INVALID_INPUT');
       if(!canShopPiece(item))throw error('SERVICE_REQUIRED',409);
       const key=id+':'+i+':'+item.id;
       if(itemTasks.has(key)||item.status==='searching'||(b.request_id&&item.last_ui_request===b.request_id))return send(res,202,publicJob(j));
       const saved=item.phase==='complete'||item.offers?.length||item.alternatives?.length;
       if(action==='focus'&&(saved||item.status==='error'))return send(res,200,publicJob(j));
       if(!/^[a-f0-9]{32}$/.test(b.request_id||''))throw error('REQUEST_ID_REQUIRED');
       const authorization=String(req.headers.authorization||'');
       if(!/^Bearer [^\s]{16,4096}$/.test(authorization))throw error('sign_in_required',401);
       const origin=String(req.headers.origin||'');
       if(!allowedOrigin(req))throw error('origin_not_allowed',403);
       consume(owner,'search',30);
       item.last_ui_request=b.request_id;
       const requestId=createHash('sha256').update([owner,key,b.request_id].join(':')).digest('hex').slice(0,32);
       const billing={authorization,origin,requestId}; // memory only; never persisted/logged
       j.options.language=searchLanguage(b.language);item.status='idle';item.phase='queued';
       const pending=findOne(j,d,item,{interactive:true,billing});
       launch('item:'+key,()=>pending);return send(res,202,publicJob(j));
     }
   }
 }
 const media=path.match(/^\/media\/([a-f0-9]{24})\/(original\.jpg|reference-[a-f0-9]{24}\.jpg|room-depth\.png|metric-depth\.png|design-[0-2](?:-r\d{13})?\.(?:jpg|png)|crop-[0-2]-\d{1,2}(?:-r\d{13}(?:-review)?)?\.jpg)$/);
 if(media){ownerJob(media[1],owner);const f=resolve(DATA,media[1],media[2]);if(!existsSync(f))throw error('NOT_FOUND',404);const bytes=readFileSync(f);res.writeHead(200,{...headers,'Content-Type':bytes[0]===137?'image/png':bytes[0]===255?'image/jpeg':'image/webp','Cache-Control':'private, max-age=3600'});return res.end(bytes);}
 if(!['GET','HEAD'].includes(req.method))throw error('NOT_FOUND',404);
 if(/^\/policies\/(privacy-policy|terms-of-service|refund-policy)$/.test(path)){res.writeHead(302,{...headers,Location:'https://findzia.com'+path});return res.end();}
 const assets={'/ios/auth/callback':'ios-auth.html','/ios/auth/callback.js':'ios-auth.js','/':'index.html','/app.js':'app.js','/request.js':'request.js','/room-state.js':'room-state.js','/live-view.js':'live-view.js','/style.css':'style.css','/hero.webp':'hero.webp','/icon.svg':'icon.svg','/robots.txt':'robots.txt'};
 assets['/findzia/fonts/OFL-Cairo.txt']='findzia/fonts/OFL-Cairo.txt';
 for(const name of ['original.css','fonts.css','motion.css','boot.js','i18n.js','motion.js','support.js','account.js','billing.js'])assets['/findzia/'+name]='findzia/'+name;
  for(const name of ['floor-plan.js','floor-plan.css','space-cover.webp','space-scene.css','space-scene-copy.js','design-studio.js','design-studio-copy.js','design-studio.css','store-links.js','spaces-typography.css','markets.js','findzia-shell.js','findzia-shell.css','local-catalog.js','hotspots.js','piece-intent.js','original-results.js','original-results-frame.css','design-picks.js','product-facts.js','product-summary.js','similar-review.js','spaces-theme.js','mobile-viewport.js','account-navigation.js','account-page.js','account-page.css','search-budget.js'])assets['/'+name]=name;
 if(assets[path]){const file=resolve(ROOT,'public',assets[path]),mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.txt':'text/plain'}[extname(file)];res.writeHead(200,{...headers,...(path==='/'&&publicMode?{'X-Robots-Tag':'index, follow'}:{}),'Content-Type':mime,'Cache-Control':(path==='/'||path.startsWith('/ios/auth/'))?'no-store':path==='/hero.webp'?'public, max-age=86400':'no-cache'});return res.end(req.method==='HEAD'?undefined:readFileSync(file));}
 throw error('NOT_FOUND',404);
 }catch(e){if(!res.headersSent)send(res,e.status||500,{error:e.status?e.message:'UNEXPECTED_ERROR'});else res.end();if(!e.status)console.error('SPACES_HTTP_ERROR',e.message);}finally{roomRequests.delete(activeRequest);}
});}

async function selfTest(){
 // Legacy inventories sometimes counted the pair on one row and the second chair again.
 // Confirmed, separate physical boxes are the authoritative count after grouping.
 for(const j of Object.values(state.jobs)){
   if(j.room_context?.type==='office'&&/reception|waiting area|office lobby/i.test(j.room_context.room_en||''))j.room_context.type='reception';
   for(const d of j.designs||[])for(const item of d.items||[])if(item.identity_verified&&item.occurrences?.length&&item.quantity!==item.occurrences.length){
     item.quantity=item.occurrences.length;console.log('SPACES_GROUP_QUANTITY',j.id,JSON.stringify({id:item.id,quantity:item.quantity,views:item.occurrences.length}));
   }
 }
 persist();
 await configureModels();
 // Explicit, one-time repair of an already failed saved design. Do not enable
 // background demo scans or regenerate the customer's image to fix inventory.
 const repair=inventoryRepairTarget(state.jobs,process.env.SPACES_REPAIR_ROOM,process.env.SPACES_REPAIR_DESIGN);
 if(repair){
  const {job,index,design}=repair,image=design.image;
  const checksum=()=>createHash('sha256').update(readFileSync(resolve(DATA,job.id,image))).digest('hex');
  const before=checksum();design.inventory_repair_version=1;design.status='analyzing';persist();
  launch('shop:'+job.id+':'+index,async()=>{
   await identifyAndShop(job,index);
   console.log('SPACES_INVENTORY_REPAIRED',JSON.stringify({room:job.id,design:index,items:design.items.length,error:design.error,image_unchanged:design.image===image&&checksum()===before}));
  });
 }
 // No startup/demo searches or image generation. All paid work requires a tap.

}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(secure&&!trial)throw Error('SPACES_TRIAL_TOKEN required in production');
 const server=createServer();server.listen(Number(process.env.PORT||8080),'0.0.0.0',()=>{console.log('SPACES_READY 1.0.0');console.log('SPACES_SOURCE_POLICY',JSON.stringify({version:SOURCE_POLICY_VERSION,approved_global:APPROVED_GLOBAL_STORES.length,furniture:FURNITURE_STORES.map(x=>x.name)}));launch('selftest',selfTest);});
 for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{persist();server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),8000).unref();});
}


