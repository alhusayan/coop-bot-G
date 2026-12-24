// One browser-local history shared by the three same-origin sections.
// Purchase/session data, uploaded photos and complete response payloads stay out.
;(()=>{
 'use strict';
 const day=86400000,limit=60,read=(key,fallback)=>{
  try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}
 };
 const enabled=()=>read('findzia-account-v1-preferences',{}).history!==false;
 const recent=new Map(),dirty=new Map(),suppressed=new Set();
 let db,writing=Promise.resolve(),timer,sessionOnly=false;
 const now=()=>Date.now();
 const started=new Promise(resolve=>{
  try{
   const req=indexedDB.open('findzia-results-v1',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('records',{keyPath:'id'});
   req.onerror=req.onblocked=()=>{sessionOnly=true;resolve()};
   req.onsuccess=()=>{
    db=req.result;
    db.onversionchange=()=>{db.close();db=null;sessionOnly=true};
    const rows=db.transaction('records').objectStore('records').getAll();
    rows.onerror=()=>{sessionOnly=true;resolve()};
    rows.onsuccess=()=>{
     for(const row of rows.result){
      if(!row?.id||dirty.has(row.id)||!['shop','space','services','market'].includes(row.section))continue;
      if(row.section!=='space'&&!Array.isArray(row.items))continue;
      recent.set(row.id,{...row,at:stamp(row.at)});
     }
     resolve();
    };
   };
  }catch{sessionOnly=true;resolve()}
 });
 function set(id,item){
  if(item)recent.set(id,item);else recent.delete(id);
  dirty.set(id,item);
 }
 const newest=(a,b)=>b.at-a.at;
 const stamp=value=>{const ms=Number(value)||Date.parse(value);return ms>0&&ms<8.64e15?ms:0};
 function trim(){
  const seen=new Set();
  let count=0;
  for(const item of [...recent.values()].sort(newest)){
   if(item.saved||item.section==='space')continue;
   const key=[item.section,item.market,item.area,item.title?.trim().toLowerCase()].join('/');
   if(now()-item.at>90*day||(!item.photo&&seen.has(key))||count++>=limit)set(item.id,null);
   else seen.add(key);
  }
 }
 function flush(){
  clearTimeout(timer);timer=null;
  writing=writing.then(async()=>{
   await started;trim();
   const batch=[...dirty];dirty.clear();
   if(!batch.length||!db)return;
   await new Promise((resolve,reject)=>{
    const tx=db.transaction('records','readwrite'),table=tx.objectStore('records');
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
    for(const [id,item] of batch)if(item)table.put(item);else table.delete(id);
   });
  }).catch(()=>{sessionOnly=true});
  return writing;
 }
 const schedule=()=>{if(!timer)timer=setTimeout(flush,420)};
 window.addEventListener('pagehide',flush);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});
 const text=(s,max=180)=>typeof s==='string'?s.trim().slice(0,max):'';
 const url=(value,relative=false)=>{
  if(!value||typeof value!=='string'||value.length>3600)return '';
  try{
   const u=new URL(value,relative?location.origin:undefined);
   return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';
  }catch{return ''}
 };
 function fields(source,keys){
  const out={};
  for(const k of keys.split(' ')){
   const v=source[k];
   if(typeof v==='string')out[k]=text(v,300);
   else if(typeof v==='boolean'||Number.isFinite(v))out[k]=v;
  }
  return out;
 }
 function product(row){
  const address=url(row.url);
  if(!address)return null;
  const copy=fields(row,'store country merchant_country store_country market_country market market_scope search_country result_group search_origin social_id source_username published_at expires_at currency original_price original_currency price price_amount price_value price_currency price_numeric price_text price_display_ready price_contract price_display_currency price_display_major price_display_minor price_display_high_major price_display_high_minor price_kind price_unit price_status price_unavailable price_formatted price_verified price_source price_integrity_status price_estimated provider_price_text provider_old_price provider_passthrough provider_order result_id _fzArrival rank score');
  const title=text(row.card_brief?.title||row.card_evidence_title||row.raw_title||row.title||row.name||row.store,270);
  return {...copy,title,raw_title:title,url:address,image:url(row.image)};
 }
 function service(row){
  const copy=fields(row,'title category rating reviews address phone tel source');
  for(const k of ['website','link','instagram','instagram_source','whatsapp','whatsapp_source'])copy[k]=url(row[k]);
  return copy;
 }
 const historyKey='findzia-account-v1-history';
 function historyRows(){
  const rows=read(historyKey,[]);
  return Array.isArray(rows)?rows.filter(x=>x&&typeof x.query==='string'&&Number.isFinite(x.at)&&now()-x.at<90*day):[];
 }
 function market(country,title,options){
  if(!enabled()||!title)return;
  const query=new URLSearchParams({country});
  for(const [key,value] of Object.entries(options))if(value)query.set(key,value);
  const params=query.toString(),id='market:'+params;
  const entry={id,kind:'market',country,query:title,params,at:now()};
  try{localStorage.setItem(historyKey,JSON.stringify([entry,...historyRows().filter(x=>x.id!==id)].slice(0,limit)))}catch{}
 }
 const records={
  market,
  enabled,
  save(item){
   if(!enabled()||!item?.id||suppressed.has(item.id)||!['shop','services'].includes(item.section))return;
   const rows=item.items?.slice(0,100).filter(r=>r&&typeof r==='object').map(item.section==='shop'?product:service).filter(Boolean);
   if(!rows?.length)return;
   const prior=recent.get(item.id);
   set(item.id,{...fields(item,'id section market area title photo sort layout scope'),items:rows,
    at:prior?.at||now(),saved:!!prior?.saved});
   schedule();
  },
  async clear(){
   await started;
   for(const row of recent.values()){
    suppressed.add(row.id);set(row.id,row.saved?{...row,hidden:true}:null);
   }
   try{localStorage.setItem('findzia-rooms-cleared',String(now()))}catch{}
   await flush();
  }
 };
 function favorites(){
  const seen=new Set(),items=[];
  for(const store of ['findzia-saved-products-v1','findzia-saved-v1']){
   const values=read(store,[]);
   if(!Array.isArray(values))continue;
   for(const row of values){
    if(!row||typeof row!=='object')continue;
    const p=product(row);
    if(!p||seen.has(p.url))continue;
    seen.add(p.url);
    const market=row.search_country||row.market_country||row.country||'';
    items.push({id:'favorite:'+p.url,section:'shop',favorite:true,saved:true,at:stamp(row.saved_at),
     title:p.title||p.store,market,items:[p],preview:row.preview_v1?row:null});
   }
  }
  return items;
 }
 const roomID=id=>/^[a-f0-9]{24}$/i.test(id||'');
 function designs(jobs){
  const cleared=Number(read('findzia-rooms-cleared',0));
  return jobs.filter(j=>roomID(j?.id)&&Array.isArray(j.designs)&&j.designs.some(d=>d?.image)).map(j=>{
   const id='room:'+j.id,meta=recent.get(id);
   const at=stamp(j.created);
   const index=meta?.index??j.selected;
   const design=j.designs[index]?.image?index:j.designs.findIndex(d=>d?.image);
   return {id,section:'space',job:j.id,index:design,title:text(j.room),saved:!!meta?.saved,
    image:url(j.designs[design].image,true),at:at<1e11?at*1000:at,hidden:meta?.hidden};
  }).filter(j=>j.saved||(!j.hidden&&(!cleared||j.at>cleared)));
 }
 function mount({current,section,enter,sync,account,currency}){
  const $=key=>document.querySelector(key),menu=$('#hub-menu'),panel=$('#drawer-scroll'),
   field=$('#drawer-field'),query=$('#drawer-query'),status=$('#drawer-status'),
   list=$('#drawer-items'),edit=$('#drawer-edit'),search=$('#drawer-search'),html=document.documentElement;
  const tabs=[...menu.querySelectorAll('[data-shelf]')];
  const tr=(en,ar)=>html.lang==='ar'?ar:en;
  const clock=new Map();
  const time=ms=>{
   const lang=html.lang||'en';
   if(!clock.has(lang))clock.set(lang,new Intl.DateTimeFormat(lang,{hour:'numeric',minute:'2-digit'}));
   return clock.get(lang).format(ms);
  };
  const label=key=>({market:tr('Marketplace','السوق'),shop:window.FindziaHomeCopy.get(html.lang,'shop'),services:tr('Services','الخدمات'),space:tr('Design','التصميم')})[key];
  const node=(tag,cls,copy)=>{
   const el=document.createElement(tag);el.className=cls;
   if(tag==='button')el.type='button';
   if(copy)el.textContent=copy;
   return el;
  };
  const paths={save:'M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4z',
   trash:'M4 7h16m-11 0V4h6v3M6 7l1 13h10l1-13m-8 4v5m4-5v5',
   house:'m3 11 9-8 9 8m-16-2v11h5v-6h4v6h5V9',plus:'M12 4v16M4 12h16',
   more:'M4 12h.1m7.9 0h.1m7.9 0h.1',prefs:'M3 7h8m4 0h6M3 17h3m4 0h11M11 4v6m-5 4v6',
   time:'M3 11a9 9 0 1 1 2 7m-2-7h5m-5 0V6m9 1v5l3 2'};
  const icon=name=>{
   const el=document.createElementNS('http://www.w3.org/2000/svg','svg');
   el.setAttribute('class','icon');el.setAttribute('viewBox','0 0 24 24');el.setAttribute('aria-hidden','true');
   const part=document.createElementNS(el.namespaceURI,paths[name]?'path':'use');
   if(paths[name])part.setAttribute('d',paths[name]);
   else part.setAttribute('href','#i-'+({shop:'home-shop',services:'home-pro',space:'home-design'}[name]||name));
   el.append(part);return el;
  };
  function decorate(el,name){
   if(!el)return;
   for(const attr of ['data-ui','data-t'])if(el.hasAttribute(attr)){
    const span=node('span','',el.textContent);
    span.setAttribute(attr,el.getAttribute(attr));el.removeAttribute(attr);el.replaceChildren(span);
   }
   el.prepend(icon(name));
  }
  decorate($('#menu-home'),'house');
  for(const btn of menu.querySelectorAll('.project-nav [data-go]'))decorate(btn,btn.dataset.go);
  decorate(menu.querySelector('.menu-add-listing'),'plus');
  decorate($('#section-options'),'more');
  decorate($('#menu-preferences'),'prefs');
  let shelf='recent',editing=false,opening=false,rooms=[],epoch=0,roomFailure=false;
  const buttonLabel=(el,value)=>{el.title=value;el.setAttribute('aria-label',value)};
  function announce(message=''){status.textContent=message;status.hidden=!message}
  function configure(){
   for(const tab of tabs){
    const saved=tab.dataset.shelf==='saved';
    tab.replaceChildren(icon(saved?'save':'time'),document.createTextNode(saved?tr('Saved','المحفوظات'):tr('Search history','سجل البحث')));
    tab.setAttribute('aria-pressed',String(tab.dataset.shelf===shelf));
   }
   edit.textContent=editing?tr('Done','تم'):tr('Edit','تعديل');
   edit.setAttribute('aria-pressed',String(editing));
   query.placeholder=tr('Search history and saved results','ابحث في السجل والمحفوظات');
   query.setAttribute('aria-label',query.placeholder);
   buttonLabel(search,field.hidden?tr('Search history','ابحث في السجل'):tr('Close search','إغلاق البحث'));
   search.setAttribute('aria-expanded',String(!field.hidden));
   menu.toggleAttribute('data-filtering',!field.hidden);
   menu.querySelectorAll('[data-go]').forEach(button=>button.toggleAttribute('data-current',button.dataset.go===current()));
  }
  async function launch(row,button){
   if(row.preview){
    const index=Array.from(list.querySelectorAll('.drawer-result')).indexOf(button);
    const back=()=>{
     render();
     const buttons=list.querySelectorAll('.drawer-result');
     (buttons[Math.min(index,buttons.length-1)]||search).focus({preventScroll:true});
    };
    if(!window.FindziaBookmarks?.open(row.preview,currency?.(),back))
     announce(tr('Could not open this product.','تعذّر فتح هذا المنتج.'));
    return;
   }
   if(row.section==='market'){location.assign('/marketplace?'+new URLSearchParams(row.params));return}
   if(opening)return;
   const ticket=epoch;
   const valid=()=>menu.open&&ticket===epoch;
   opening=true;button.setAttribute('aria-busy','true');announce();
   try{
    const target=enter(row.section);
    const active=()=>valid()&&target===section(row.section)&&!target.hidden;
    const until=Date.now()+18000;
    let handler;
    while(active()&&Date.now()<until){
     handler=target.contentWindow?.FindziaWeb?.reopen;
     if(handler)break;
     await new Promise(r=>setTimeout(r,60));
    }
    if(!active())return;
    if(!handler)throw Error('unavailable');
    const result=await handler(structuredClone(row),active);
    if(!active())return;
    if(result!==true)throw Error(result||'unavailable');
    sync();menu.close();
   }catch(err){
    if(valid())announce(err.message==='busy'?tr('Finish your current search first.','انتظر لين يخلص البحث الحالي.'):
     tr('Couldn’t open these results. No new search was started.','تعذّر فتح النتائج. ما بدأنا بحث جديد.'));
   }finally{button.removeAttribute('aria-busy');if(ticket===epoch)opening=false}
  }
  function bookmark(row){
   if(row.section==='market'){
    set(row.id,row.saved?null:{...row,saved:true});
   }else if(row.favorite){
    const shop=section('shop')?.contentDocument?.querySelector('.fz-home')?.fzRefineBridge;
    shop?.accountRemoveSaved?.(row.items[0].url);
    for(const key of ['findzia-saved-products-v1','findzia-saved-v1']){
     const saved=read(key,[]);
     if(!Array.isArray(saved)||!saved.some(x=>url(x?.url)===row.items[0].url))continue;
     localStorage.setItem(key,JSON.stringify(saved.filter(x=>url(x?.url)!==row.items[0].url)));
    }
   }else if(row.section==='space'){
    row.saved=!row.saved;
    set(row.id,{id:row.id,section:'space',saved:row.saved,at:row.at,index:row.index,hidden:!!row.hidden});
   }else{
    const latest=recent.get(row.id);
    if(!latest)return;
    set(row.id,latest.hidden&&latest.saved?null:{...latest,saved:!latest.saved});
   }
  }
  function rowNode(row){
   const wrap=node('div','drawer-row'),main=node('button','drawer-result'),action=node('button','drawer-mark');
   const image=row.image||row.items?.[0]?.image;
   const art=node('span','drawer-art');art.dataset.kind=row.section;
   art.append(icon(row.section==='market'?'shop':row.section));
   if(image){
    const img=node('img','');img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
    img.onerror=()=>img.remove();img.src=image;art.append(img);
   }
   const caption=node('span','drawer-caption'),title=row.title||label(row.section);
   const subject=node('bdi','',title);subject.dir='auto';
   const info=[row.favorite?tr('Saved product','منتج محفوظ'):label(row.section)];
   if(!row.favorite&&row.items?.length)info.push(String(row.items.length));
   if(row.area)info.push(row.area);
   else if(row.market&&/^[A-Z]{2}$/.test(row.market))info.push(row.market);
   if(row.at)info.push(time(row.at));
   caption.append(subject,node('small','',info.join(' · ')));
   main.append(art,caption);
   main.onclick=()=>{if(!editing)launch(row,main)};
   const deleting=editing&&shelf==='recent';
   const actionLabel=deleting?tr('Remove from history','حذف من السجل'):row.saved?tr('Remove from saved','إزالة من المحفوظات'):tr('Save results','حفظ النتائج');
   buttonLabel(action,actionLabel+' · '+title);
   if(!deleting)action.setAttribute('aria-pressed',String(row.saved));
   action.append(icon(deleting?'trash':'save'));
   if(deleting)action.classList.add('erase');
   action.onclick=async()=>{
    if(opening)return;
    try{
     if(deleting){
      if(row.section==='market'){
       localStorage.setItem(historyKey,JSON.stringify(historyRows().filter(x=>x.id!==row.id)));
      }else if(row.section==='space'){row.hidden=true;set(row.id,{id:row.id,section:'space',hidden:true,saved:row.saved,at:row.at,index:row.index})}
      else {suppressed.add(row.id);set(row.id,row.saved?{...row,hidden:true}:null)}
     }else bookmark(row);
     await flush();render();
     if(sessionOnly)announce(tr('Changes are available in this tab only.','التغييرات متاحة في هالصفحة فقط.'));
    }catch{announce(tr('Couldn’t update saved results.','تعذّر تحديث المحفوظات.'))}
   };
   wrap.append(main,action);return wrap;
  }
  function render(){
   configure();
   const markets=historyRows().filter(x=>x.kind==='market').map(x=>({
    section:'market',id:x.id,market:x.country,title:x.query,params:x.params,at:x.at,items:[],saved:!!recent.get(x.id)?.saved
   }));
   const ids=new Set(markets.map(row=>row.id));
   const recentRows=Array.from(recent.values()).filter(x=>x.section!=='space'&&!ids.has(x.id))
    .map(x=>x.section==='market'?{...x,hidden:true}:x).concat(markets);
   const filter=query.value.trim().toLowerCase();
   const showHistory=enabled();
   const rows=[...recentRows,...rooms,...favorites()].filter(row=>{
    if(!row.saved&&(row.hidden||!showHistory))return false;
    if(field.hidden&&(shelf==='saved'?!row.saved:row.favorite||row.hidden||!showHistory))return false;
    return !filter||[row.title,row.area,row.market,label(row.section),...((row.items||[]).map(x=>x.title||x.store))].join(' ').toLowerCase().includes(filter);
   }).sort(newest);
   edit.hidden=shelf!=='recent'||!rows.length||!field.hidden;
   const today=new Date();today.setHours(0,0,0,0);
   const yesterday=new Date(today);yesterday.setDate(yesterday.getDate()-1);
   if(!rows.length)editing=false;
   const fmt=new Intl.DateTimeFormat(html.lang||'en',{month:'short',day:'numeric',year:'numeric'});
   const content=document.createDocumentFragment();
   let previous;
   for(const row of rows){
    const group=!row.at?tr('Earlier','سابقًا'):row.at>=today?tr('Today','اليوم'):row.at>=yesterday?tr('Yesterday','أمس'):fmt.format(row.at);
    if(group!==previous)content.append(node('h3','drawer-date',group));
    content.append(rowNode(row));previous=group;
   }
   if(!rows.length){
    const hint=node('div','drawer-none');
    hint.append(icon(shelf==='saved'?'save':'time'),node('p','',filter?tr('No matches','ما لقينا نتائج'):
     shelf==='saved'?tr('Tap the bookmark at the top of a product or listing to save it here.','افتح المنتج أو الإعلان واضغط شريطة الحفظ أعلى النافذة.'):
     !enabled()?tr('History is off in your settings.','السجل متوقف من الإعدادات.'):
     tr('Your searches will appear here.','ستظهر عمليات البحث هنا.')));
    content.append(hint);
   }
   list.replaceChildren(content);
   if(roomFailure)contentWarning();
   if(sessionOnly)announce(tr('History is available in this tab only.','السجل متاح في هالصفحة فقط.'));
  }
  function contentWarning(){announce(tr('Couldn’t load your rooms right now.','تعذّر تحميل التصاميم حاليًا.'))}
  async function refresh(){
   const ticket=++epoch;
   list.setAttribute('aria-busy','true');
   rooms=[];list.replaceChildren();roomFailure=false;
   await flush();if(!menu.open||epoch!==ticket)return;
   render();
   try{
    const get=section('space')?.contentWindow?.FindziaWeb?.listRooms;
    const data=get?await get():await fetch('/api/jobs',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(7000)}).then(r=>{if(r.status===401||r.status===403)return {jobs:[]};if(!r.ok)throw Error('rooms');return r.json()});
    if(!menu.open||ticket!==epoch)return;
    rooms=designs(Array.isArray(data?.jobs)?data.jobs:[]);
    if(!opening)render();
   }catch(err){if(menu.open&&ticket===epoch&&!opening&&err?.code!=='TRIAL_LINK_REQUIRED'){roomFailure=true;contentWarning()}}
   finally{if(ticket===epoch)list.setAttribute('aria-busy','false')}
  }
  tabs.forEach(tab=>tab.onclick=()=>{shelf=tab.dataset.shelf;editing=false;announce();render();panel.scrollTop=0});
  edit.onclick=()=>{editing=!editing;render()};
  query.oninput=render;
  search.onclick=()=>{
   field.hidden=!field.hidden;editing=false;query.value='';panel.scrollTop=0;render();
   if(!field.hidden)query.focus();
  };
  $('#drawer-account').onclick=()=>{menu.close();account()};
  menu.addEventListener('close',()=>{epoch++;opening=false;query.value='';list.replaceChildren();rooms=[]});
  menu.addEventListener('click',event=>{
   if(event.target!==menu)return;
   const r=menu.getBoundingClientRect();
   if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)menu.close();
  });
  let swipe;
  menu.addEventListener('touchstart',e=>{swipe=e.touches.length===1&&e.target!==query?e.touches[0]:null},{passive:true});
  menu.addEventListener('touchend',e=>{
   if(!swipe)return;
   const end=e.changedTouches[0],x=end.clientX-swipe.clientX,y=end.clientY-swipe.clientY;
   if((menu.dataset.side==='right'?x:-x)>75&&Math.abs(x)>Math.abs(y)*2)menu.close();
   swipe=null;
  },{passive:true});
  return {open(initial){
   const trigger=$('#open-menu').getBoundingClientRect();
   menu.dataset.side=trigger.left>window.innerWidth/2?'right':'left';
   field.hidden=true;editing=false;query.value='';shelf=initial==='saved'?'saved':'recent';announce();configure();
   menu.showModal();panel.scrollTop=0;refresh();
  }};
 }
 window.FindziaDrawer={mount,records};
})();
