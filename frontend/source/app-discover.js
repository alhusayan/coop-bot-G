(()=>{
'use strict';
const api='https://api.findzia.com/api/listings';
const icons={
 audio:['M3 15v-3a9 9 0 0 1 18 0v3M6 12h1v8H6a3 3 0 0 1-3-3v-2a3 3 0 0 1 3-3Zm12 0h-1v8h1a3 3 0 0 0 3-3v-2a3 3 0 0 0-3-3Z','M7.7 8a5.7 5.7 0 0 1 8.6 0'],
 watch:['M8 5.5 9 2h6l1 3.5m-8 13L9 22h6l1-3.5M9 5.5h6a3.5 3.5 0 0 1 3.5 3.5v6a3.5 3.5 0 0 1-3.5 3.5H9A3.5 3.5 0 0 1 5.5 15V9A3.5 3.5 0 0 1 9 5.5Z','M12 9v3l2.6 1.6'],
 perfume:['M9 3h6v3H9zM10.5 6v3h3V6M8 9h8a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3Z','M9.5 13h5v4h-5zM17.5 4.5h.1M20 3h.1m-.1 3h.1'],
 bag:['M4.5 8h15l1.4 11.3a1.5 1.5 0 0 1-1.5 1.7H4.6a1.5 1.5 0 0 1-1.5-1.7Z M8.5 10V6a3.5 3.5 0 0 1 7 0v4','M10 14h4'],
 sofa:['M4 10V8a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2M4 18h16a2 2 0 0 0 2-2v-4a2 2 0 1 0-4 0v2H6v-2a2 2 0 1 0-4 0v4a2 2 0 0 0 2 2Zm1 0v2m14-2v2','M12 7v4'],
 shoes:['M3 11l2-6 5 4 3-1 2 3 5 1.8c1.4.5 2 1.4 2 2.7V19H2v-5.5L3 11ZM2 16h20','M11 9l-1.6 2.4M14 10.5l-1.5 2.2'],
 coffee:['M4 3h16v5H4zM6 8v11m12-11v11M4 20h16M12 8v1','M9 12h6v2a3 3 0 0 1-6 0zM15 12h.7a1.5 1.5 0 0 1 0 3H15'],
 lighting:['M7 3h10l3.5 10h-17L7 3ZM12 13v8m-5 0h10','M17 14v3m0 0v.4'],
 phones:['M8 2h8a2.5 2.5 0 0 1 2.5 2.5v15A2.5 2.5 0 0 1 16 22H8a2.5 2.5 0 0 1-2.5-2.5v-15A2.5 2.5 0 0 1 8 2Zm2.5 3h3','M11 18.5h2'],
 clothing:['M8.5 3.5a3.5 3.5 0 0 0 7 0L22 7l-2.5 5-2.5-1.3V21H7V10.7L4.5 12 2 7Z','M12.6 10h2v2h-2Z'],
 computers:['M4 16V6a1.5 1.5 0 0 1 1.5-1.5h13A1.5 1.5 0 0 1 20 6v10M2 16h20l-2 3H4Z','M8 11l3-3m1 4 2-2'],
 beauty:['M4 13h7v8H4zM5 13V9h5v4M15 12h5v9h-5zM17.5 12V8','M5 9V6l5-3v6M17.5 3v4m-1-3h2m-2 2h2'],
 gaming:['M7 6h10c2 0 3.3 1.7 3.7 4l1.1 6.5c.5 3-2.1 4.4-4 2.3L15.3 16H8.7l-2.5 2.8c-1.9 2.1-4.5.7-4-2.3L3.3 10C3.7 7.7 5 6 7 6Zm-.9 5h4m-2-2v4','M15 12h.2m2-2h.2'],
 kitchen:['M4 10h16v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-6ZM2 13h2m16 0h2M4 7h16','M10 4h4'],
 sports:['M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM5.6 5.6 18.4 18.4M4 16q7 0 12-12','M10 20q1-7 10-9'],
 appliances:['M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm10.3 10.5a4.3 4.3 0 1 1-8.6 0 4.3 4.3 0 1 1 8.6 0Z','M7.5 6h2m6 0h.2'],
 furniture:['M3 6v14m0-3h18v3m0-3v-4a2 2 0 0 0-2-2H3m0 3h18M5 11V9a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2','M13 11v3'],
 auto:['M3 11 5.3 6a2 2 0 0 1 1.9-1.3h9.6A2 2 0 0 1 18.7 6l2.3 5v6H3v-6Zm0 0h18M5 17v2.5M19 17v2.5','M6 14h2m8 0h2'],
 toys:['M3 8h18v12H3zM3 14h18M9 14v6m6-12v6','M6 8V5h4v3m4 0V5h4v3'],
 jewelry:['M2 9l5-5h10l5 5-10 12L2 9Zm0 0h20M8 9l4 12 4-12','M8 9l4-5 4 5'],
 eyewear:['M2 12l2-6h2m16 6-2-6h-2M2 12h8v2a4 4 0 0 1-8 0zm12 0h8v2a4 4 0 0 1-8 0z','M10 13q2-2.5 4 0'],
 baby:['M3 11h18a9 7 0 0 1-18 0ZM12 11V3a8 8 0 0 1 8 8M3 11 2 8','M8 20.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0Zm10 0a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z'],
 decor:['M8 8h8l-1 3c4 4 4 7 1 10H8c-3-3-3-6 1-10Zm0 9h8','M12 8V5m0 1Q8 6 7 3q4 0 5 3Zm0-1q1-3 5-3-1 3-5 3Z'],
 outdoors:['M2 20 13.5 4M22 20 10.5 4M2 20h20','M8 20l4-7 4 7']
};
const $=id=>document.getElementById(id);
const node=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n};
const topics=/* FINDZIA_DISCOVER_TOPICS */ {};
const {facets,routes}=/* FINDZIA_DISCOVER_OPTIONS */ {};
function offerCard(item,lang,seen){
   const ar=lang==='ar';
   const price=Number(item.price);
   if(!/^https:\/\//i.test(item.url)||!/^https:\/\//i.test(item.image)||!(price>0)||!Number.isFinite(price)||!/^[A-Z]{3}$/.test(item.currency))return null;
   let key;
   try{
    const url=new URL(item.url);
    // Deduplicate tracking links without changing the actual merchant URLs.
    key=url.origin+url.pathname+(url.pathname.includes('/products/')?'':url.search);
   }catch{return null}
   if(seen.has(key))return null;
   seen.add(key);
   const a=node('a','');a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';
   const image=new Image();image.loading='lazy';image.alt='';image.referrerPolicy='no-referrer';image.src=item.image;
   const title=node('strong',item.title);title.dir='auto';
   const scope=ar?'محلي':'Local';
   const shop=node('small',item.merchant+' · '+scope+' ↗︎');shop.dir='auto';
   const money=new Intl.NumberFormat(lang,{style:'currency',currency:item.currency,minimumFractionDigits:0}).format(price);
   a.append(image,node('bdi',money),title,shop);return a;
}
let context,view,version=0,requestTimer,controller;
function show(lang,country,currency,openListings,prefill){
 const area=$('discover');
 if(context===lang+country)return view;
 context=lang+country;
 const ar=lang==='ar',name=entry=>ar?entry.ar:entry.en;
 const button=(text,css,fn)=>{
  const b=node('button',text,css);b.type='button';b.onclick=fn;return b;
 };
 const head=node('div','','discover-heading');
 const heading=node('h2',ar?'الأقسام':'Categories');
 heading.tabIndex=-1;
 let currentPath=[],order=new Map();
 const picks=new Map();
 const rank=key=>order.get(key)??Infinity;
 const reset=button(ar?'كل الأقسام':'All categories','discover-reset',()=>select([]));
 const allListings=button(ar?'كل الإعلانات':'All listings','all-listings',openListings);
 head.append(heading,reset,allListings);
 const rail=node('div','','discover-topics'),cards=node('div','','discover-cards'),state=node('div','','discover-state');
 const panel=node('div','','discover-panel'),trail=node('nav','','discover-trail'),groups=node('div','','discover-branches');
 const chosen=node('div','','discover-picked'),fields=node('div','','discover-fields');
 const more=button(ar?'عرض المزيد':'Show more','discover-more');
 trail.setAttribute('aria-label',ar?'مسار التصنيف':'Category path');
 panel.append(trail,chosen,fields,groups);state.setAttribute('role','status');
 area.replaceChildren(head,rail,panel,state,cards,more);
 const roots=Object.entries(topics).map(([id,entry])=>({...entry,id}));
 function drawRoots(){
  heading.hidden=false;reset.hidden=true;allListings.hidden=false;
  rail.replaceChildren();
  const sorted=[...roots].sort((a,b)=>rank(a.id)-rank(b.id));
  for(const root of sorted){
   const b=button('','',()=>select([root]));
   const [outline,detail]=icons[root.id];
   b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+outline+'"/><path class="icon-detail" d="'+detail+'"/></svg>';
   const caption=node('span',name(root));
   if(!ar&&root.id==='coffee'){
    b.setAttribute('aria-label',name(root));
    caption.replaceChildren('Coffee',node('span',' makers','coffee-suffix'));
   }
   b.append(caption);rail.append(b);
  }
 }
 function branch(path,activeField){
  heading.hidden=true;reset.hidden=false;allListings.hidden=true;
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
   if(current)head.scrollIntoView({block:'start'});
   else $('market').scrollTop=0;
  }
  if(current){
   state.textContent=ar?'نبحث في المتاجر…':'Checking stores…';
   requestTimer=setTimeout(()=>load(seq,topic,label,filters),current.children?650:360);
  }
 }
 let initial=true;
 select([]);initial=false;
 const seen=new Set();
 view={
  order(keys){
   order=new Map(keys.map((key,i)=>[key,i]));
   if(!currentPath.length&&!rail.contains(document.activeElement))drawRoots();
  },
  close(){
   if(currentPath.length){initial=true;select([]);initial=false;}
  }
 };
 function render(items,append,next){
  const previous=cards.childElementCount;
  if(!append){cards.replaceChildren();state.replaceChildren();seen.clear()}
  for(const item of items){
   if(item.scope!=='local'||item.country!==country||item.currency!==currency)continue;
   const a=offerCard(item,lang,seen);
   if(a)cards.append(a);
  }
  if(!append)cards.scrollLeft=0;
  const children=Array.from(cards.children);
  let shown=previous+12;
  more.textContent=ar?'عرض المزيد':'Show more';
  more.disabled=false;
  const update=()=>{
   children.forEach((card,i)=>card.hidden=i>=shown);
   more.hidden=shown>=children.length&&!next;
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
   if(data.retry)throw Error();
   const next=data.cursor&&data.cursor!==cursor?()=>load(seq,topic,label,filters,data.cursor):null;
   if(cursor)state.replaceChildren();
   render(data.items,!!cursor,next);
   if(!cards.childElementCount&&next){
    state.textContent=ar?'ما في نتائج محلية بهالصفحة.':'No local matches on this page.';
    return;
   }
  }catch{
   if(seq!==version)return;
   if(cursor){more.disabled=false;more.textContent=ar?'حاول مرة ثانية':'Try again';return}
   render([],false,null);
   state.append(node('span',ar?'تعذّر تحميل النتائج المحلية.':'Could not load local results.'),
    button(ar?'حاول مرة ثانية':'Try again','',()=>select(currentPath,true)));
   return;
  }
  finally{clearTimeout(timeout)}
  if(topic&&!cards.childElementCount){
   let region=country;
   try{region=new Intl.DisplayNames([lang],{type:'region'}).of(country)||country}catch{}
   state.append(node('span',ar?'ما لقينا نتائج محلية مطابقة في '+region+'.':'No matching local offers in '+region+'.'));
   if(picks.size){
    state.append(button(ar?'وسّع البحث':'Broaden search','',()=>{
     picks.delete(Array.from(picks.keys()).pop());select(currentPath,true);
    }));
   }
   const text=picks.size?(ar?'انتقل لبحث المنتجات':'Open product search'):ar?'ابحث عن «'+label+'» في المنتجات':'Open product search for '+label;
   state.append(button(text,'',()=>prefill(label)));
  }
 }
 return view;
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
