(()=>{
'use strict';
const api='https://api.findzia.com/api/listings';
const icons={
 phones:'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm4 17h2M10 5h4',
 clothing:'M9 3a3 3 0 0 0 6 0l7 4-3 5-2-1v10H7V11l-2 1-3-5z',
 computers:'M4 16V5h16v11M2 17h20l-2 3H4z',
 beauty:'M5 21h7v-9H5zM6 12V6l5-4v10M16 21h4V8h-4zM18 8V3',
 gaming:'M8 6h8q4 0 5 5l1 6q0 5-6-1H8q-6 6-6 1l1-6q1-5 5-5zm-2 5h4m-2-2v4m7-1h.1m2-2h.1',
 kitchen:'M4 9h16v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zM2 9h20M6 6h12M10 4h4M2 13h2m16 0h2',
 sports:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0zM4 6q11 2 14 14M6 20q3-12 14-14',
 appliances:'M4 3h16v18H4zM7 6h2m7 0h1M17 14a5 5 0 1 1-10 0 5 5 0 1 1 10 0z',
 furniture:'M2 7v13m20-8v8M2 17h20v-5H2m2 0V9h6v3m2 0V7h7q3 0 3 5',
 auto:'M3 11l3-6h12l3 6v7H3zM3 11h18M6 14h2m8 0h2M5 18v2m14-2v2',
 toys:'M3 9h18v11H3zM5 9V5h5v4m4 0V5h5v4M3 15h18m-9 0v5',
 jewelry:'M2 9l5-5h10l5 5-10 12zM2 9h20M12 4L8 9l4 12 4-12z',
 eyewear:'M2 13l2-7m18 7-2-7M10 14h4m-4 0a4 4 0 1 1-8 0 4 4 0 1 1 8 0zm12 0a4 4 0 1 1-8 0 4 4 0 1 1 8 0z',
 baby:'M4 11h17a8 6 0 0 1-8 6h-1a8 6 0 0 1-8-6zm8 0V3a8 8 0 0 1 8 8M4 11 2 7H1m8 13a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0zm10 0a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0z',
 decor:'M8 21q-6-7 1-12V7h6v2q7 5 1 12zM12 7Q11 1 6 2q1 5 6 5zm0 0q1-6 6-5-1 5-6 5z',
 outdoors:'M10 3 22 21H2L14 3M8 21l4-7 4 7',

 audio:'M4 15v-3a8 8 0 1 1 16 0v3M4 14a2 2 0 0 1 2-2h2v8H6a2 2 0 0 1-2-2zm16 0a2 2 0 0 0-2-2h-2v8h2a2 2 0 0 0 2-2z',
 watch:'M7 6l1-4h8l1 4M7 18l1 4h8l1-4M5 10q0-4 4-4h6q4 0 4 4v4q0 4-4 4H9q-4 0-4-4zM12 9v3l2 1',
 perfume:'M9 2h6v3H9zM11 5v3h2V5M5 11q0-3 3-3h8q3 0 3 3v8q0 2-2 2H7q-2 0-2-2zM9 12h6v5H9z',
 bag:'M5 8h14l2 13H3zM9 10V6a3 3 0 1 1 6 0v4',
 sofa:'M5 11V8q0-3 3-3h8q3 0 3 3v3M3 16v-3a2 2 0 1 1 4 0v1h10v-1a2 2 0 1 1 4 0v3q0 2-2 2H5q-2 0-2-2M5 18v2m14-2v2',
 shoes:'M3 17v-6l2-5 5 4 4-2 2 4 5 2v4H4q-1 0-1-1M3 15h18M11 10l-1 2m4-2-1 2',
 coffee:'M5 3h14v5H5zM6 8v13h13M10 8v3m-1 2h8v2a4 4 0 0 1-8 0zM17 13h1a2 2 0 1 1 0 4h-1',
 lighting:'M8 3h8l4 11H4zM12 14v7m-5 0h10m-1-7v3'
};
const $=id=>document.getElementById(id);
const node=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n};
const topics=/* FINDZIA_DISCOVER_TOPICS */ {};
const {facets,routes}=/* FINDZIA_DISCOVER_OPTIONS */ {};
let context,version=0,requestTimer,controller;
function show(lang,country){
 const area=$('discover');
 if(!area||context===lang+country)return;
 context=lang+country;
 const ar=lang==='ar',name=entry=>ar?entry.ar:entry.en;
 const button=(text,css,fn)=>{
  const b=node('button',text,css);b.type='button';b.onclick=fn;return b;
 };
 const head=node('div','','discover-heading');
 const heading=node('h2',ar?'اكتشف المنتجات':'Discover products');
 heading.tabIndex=-1;
 let expanded=false,currentPath=[],order=new Map();
 const picks=new Map();
 const rank=key=>order.get(key)??Infinity;
 const reset=button('','discover-reset',()=>{
  if(currentPath.length){select([]);return}
  expanded=!expanded;drawRoots();
  if(expanded)head.scrollIntoView({block:'start'});
 });
 head.append(heading,reset);
 const rail=node('div','','discover-topics'),cards=node('div','','discover-cards'),state=node('div','','discover-state');
 const panel=node('div','','discover-panel'),trail=node('nav','','discover-trail'),groups=node('div','','discover-branches');
 const chosen=node('div','','discover-picked'),fields=node('div','','discover-fields');
 const more=button(ar?'عرض المزيد':'Show more','discover-more');
 trail.setAttribute('aria-label',ar?'مسار التصنيف':'Category path');
 panel.append(trail,chosen,fields,groups);state.setAttribute('role','status');
 area.replaceChildren(head,rail,panel,state,cards,more);
 const roots=Object.entries(topics).map(([id,entry])=>({...entry,id}));
 const seeAll=ar?'كل الأقسام':'All categories';
 function drawRoots(){
  reset.textContent=expanded?(ar?'عرض أقل':'Show less'):seeAll+' ('+roots.length+')';
  reset.setAttribute('aria-expanded',String(expanded));rail.toggleAttribute('data-expanded',expanded);
  rail.replaceChildren();
  const sorted=[...roots].sort((a,b)=>rank(a.id)-rank(b.id));
  for(const root of sorted.slice(0,expanded?sorted.length:8)){
   const b=button('','',()=>select([root]));
   b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[root.id]+'"/></svg>';
   b.append(node('span',name(root)));rail.append(b);
  }
 }
 function branch(path,activeField){
  reset.textContent=seeAll;reset.removeAttribute('aria-expanded');
  const current=path.at(-1);
  trail.replaceChildren();groups.replaceChildren();fields.replaceChildren();chosen.replaceChildren();
  let route=[],prefix='';
  path.forEach((entry,i)=>{
   prefix+=(i?'.':'')+entry.id;
   if(routes[prefix])route=routes[prefix];
   if(i)trail.append(node('span',ar?'‹':'›','discover-sep'));
   if(i===path.length-1){
    const label=node('strong',name(entry));label.setAttribute('aria-current','page');trail.append(label);
   }else trail.append(button(name(entry),'',()=>select(path.slice(0,i+1))));
  });
  if(current.children){
   const all=button(ar?'الكل':'All','',()=>select(path));
   all.setAttribute('aria-pressed','true');groups.append(all);
   const entries=Object.entries(current.children);
   entries.sort(([a],[b])=>rank(prefix+'.'+a)-rank(prefix+'.'+b));
   for(const [id,item] of entries){
    const b=button(name(item),'',()=>select([...path,{...item,id}]));
    const next=node('span',ar?'‹':'›','discover-sep');next.setAttribute('aria-hidden','true');b.append(next);
    groups.append(b);
   }
   return;
  }
  for(const [key,value] of picks){
   const text=name(facets[key].values[value]);
   const b=button(text+' ×','',()=>{picks.delete(key);select(path,true,key)});
   b.setAttribute('aria-label',(ar?'إزالة ':'Remove ')+text);chosen.append(b);
  }
  if(picks.size>1)chosen.append(button(ar?'مسح الكل':'Clear all','discover-clear',()=>select(path)));
  const remaining=route.filter(k=>!picks.has(k));
  function showValues(field){
   groups.replaceChildren();
   for(const b of fields.children)b.setAttribute('aria-pressed',String(b.dataset.field===field));
   if(!field)return;
   const values=Object.entries(facets[field].values);
   values.sort(([a],[b])=>rank(field+':'+a)-rank(field+':'+b));
   for(const [id,item] of values){
    const b=button(name(item),'',()=>{picks.set(field,id);select(path,true)});
    groups.append(b);
   }
  }
  for(const key of remaining){
   const b=button(name(facets[key]),'',()=>showValues(key));
   b.dataset.field=key;fields.append(b);
  }
  showValues(remaining.includes(activeField)?activeField:remaining[0]);
 }
 function select(path,keep=false,field){
  const seq=++version;
  clearTimeout(requestTimer);controller?.abort();
  if(!keep)picks.clear();
  currentPath=path;
  const current=path.at(-1);
  const topic=path.map(entry=>entry.id).join('.');
  const filters=Array.from(picks,([key,id])=>key+':'+id).join(',');
  const label=[ar?path.map(name).join(' '):current?.query,...Array.from(picks,([key,id])=>name(facets[key].values[id]))].join(' ');
  area.toggleAttribute('data-refining',!!current);
  rail.hidden=!!current;panel.hidden=!current;more.hidden=true;more.disabled=false;more.textContent=ar?'عرض المزيد':'Show more';
  if(current)branch(path,field);else drawRoots();
  cards.replaceChildren();state.replaceChildren();
  if(!initial){
   const focus=current?trail.lastElementChild:heading;
   focus.tabIndex=-1;focus.focus({preventScroll:true});
   const box=area.getBoundingClientRect(),bounds=$('product-browse').getBoundingClientRect();
   if(current||box.top<bounds.top||bounds.bottom-box.top<320)head.scrollIntoView({block:'start'});
  }
  if(current)state.textContent=ar?'نبحث في المتاجر…':'Checking stores…';
  requestTimer=setTimeout(()=>load(seq,topic,label,filters),!current?0:current.children?650:360);
 }
 let initial=true;
 select([]);initial=false;
 function prefill(value){
  const input=$('app-text');input.value=value;input.focus();input.dispatchEvent(new Event('input'));
 }
 const seen=new Set();
 function render(items,append,next){
  const previous=cards.childElementCount;
  if(!append){cards.replaceChildren();state.replaceChildren();seen.clear()}
  for(const item of items){
   const price=Number(item.price);
   if(!/^https:\/\//i.test(item.url)||!/^https:\/\//i.test(item.image)||!(price>0)||!Number.isFinite(price)||!/^[A-Z]{3}$/.test(item.currency))continue;
   let key;
   try{
    const url=new URL(item.url);
    // Deduplicate tracking links without changing the actual merchant URLs.
    key=url.origin+url.pathname+(url.pathname.includes('/products/')?'':url.search);
   }catch{continue}
   if(seen.has(key))continue;
   seen.add(key);
   const a=node('a','');a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';
   const image=new Image();image.loading='lazy';image.alt='';image.referrerPolicy='no-referrer';image.src=item.image;
   const title=node('strong',item.title);title.dir='auto';
   const scope=item.scope==='global'?(ar?'عالمي':'International'):item.scope==='local'?(ar?'محلي':'Local'):'';
   const shop=node('small',item.merchant+(scope?' · '+scope:'')+' ↗︎');shop.dir='auto';
   const money=new Intl.NumberFormat(lang,{style:'currency',currency:item.currency,minimumFractionDigits:0}).format(price);
   a.append(image,node('bdi',money),title,shop);cards.append(a);
  }
  if(!append)cards.scrollLeft=0;
  const children=Array.from(cards.children);
  let shown=previous+12;
  more.textContent=ar?'عرض المزيد':'Show more';
  more.disabled=false;
  const update=()=>{
   children.forEach((card,i)=>card.hidden=i>=shown);
   more.hidden=shown>=children.length&&(!next||!children.length);
  };
  more.onclick=()=>{
   if(shown>=children.length){
    more.disabled=true;more.textContent=ar?'جاري التحميل…':'Loading…';
    next();return;
   }
   const first=children[shown];shown+=12;update();
   first?.focus({preventScroll:true});first?.scrollIntoView({block:'nearest'});
  };
  update();
  if(append&&children[previous]){
   children[previous].focus({preventScroll:true});
   children[previous].scrollIntoView({block:'nearest'});
  }
 }
 async function load(seq,topic,label,filters,cursor=''){
  if(seq!==version)return;
  const ctl=new AbortController();controller=ctl;
  const timeout=setTimeout(()=>ctl.abort(),12000);
  try{
   const response=await fetch(api+'/discover?'+new URLSearchParams({country,lang,topic,filters,cursor}),{cache:'no-store',credentials:'omit',signal:ctl.signal});
   if(!response.ok)throw Error();
   const data=await response.json();
   if(seq!==version)return;
   if(!topic&&data.order?.length){
    order=new Map(data.order.map((key,i)=>[key,i]));
    if(!rail.contains(document.activeElement))drawRoots();
   }
   if(cursor&&data.retry)throw Error();
   const next=data.cursor&&data.cursor!==cursor?()=>load(seq,topic,label,filters,data.cursor):null;
   render(data.items,!!cursor,next);
  }catch{
   if(seq!==version)return;
   if(cursor){more.disabled=false;more.textContent=ar?'حاول مرة ثانية':'Try again';return}
   render([],false,null);
  }
  finally{clearTimeout(timeout)}
  if(topic&&!cards.childElementCount){
   if(picks.size){
    state.append(button(ar?'وسّع البحث':'Broaden search','',()=>{
     picks.delete(Array.from(picks.keys()).pop());select(currentPath,true);
    }));
   }
   const text=picks.size?(ar?'ابحث في كل المتاجر':'Search all stores'):ar?'ابحث عن «'+label+'» في كل المتاجر':'Search all stores for '+label;
   state.append(button(text,'',()=>prefill(label)));
  }
 }
}
let last='',checked=0,work=0;
function session(){
 try{const s=JSON.parse(sessionStorage.getItem('findzia-account-v1-session'));return s?.expires_at*1000>Date.now()?s.access_token:''}catch{return ''}
}
async function badge(){
 const button=$('open-menu');
 if(!button||document.hidden)return;
 const access=session();
 if(access!==last){button.removeAttribute('data-new-messages');last=access;checked=0}
 if(!access||Date.now()-checked<20000)return;
 checked=Date.now();const seq=++work;
 try{
  const response=await fetch(api+'/chat/unread',{headers:{Authorization:'Bearer '+access},credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)});
  const data=await response.json();
  if(seq===work&&access===session())button.toggleAttribute('data-new-messages',response.ok&&data.unread===true);
 }catch{}
}
window.FindziaDiscover={show,badge};
document.addEventListener('visibilitychange',badge);
window.addEventListener('pageshow',()=>{checked=0;void badge()});
setInterval(badge,30000);
})();
