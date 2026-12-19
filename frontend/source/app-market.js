(()=>{
'use strict';
const api='https://api.findzia.com';
const $=id=>document.getElementById(id);
const messages={
 ar:{market:'السوق',listings:'إعلانات السوق',marketSearch:'ابحث في السوق',all:'الكل',loadMore:'عرض المزيد',country:'الدولة',
  emptyMarket:'ما في إعلانات منشورة في هالدولة للحين.',noMatches:'ما لقينا إعلانات مطابقة.',resetMarket:'عرض الكل',serviceCard:'خدمة',
  loading:'جارٍ التحميل…',again:'إضافة إعلان',unavailable:'تعذّر الاتصال. حاول مرة ثانية.',refresh:'إعادة المحاولة'},
 en:{market:'Marketplace',listings:'Marketplace listings',marketSearch:'Search marketplace',all:'All',loadMore:'Show more',country:'Country',
  emptyMarket:'No listings in this country yet.',noMatches:'No matching listings.',resetMarket:'Show all',serviceCard:'Service',
  loading:'Loading…',again:'Add a listing',unavailable:'Could not connect. Please try again.',refresh:'Try again'}
};
const el=(tag,text,cls)=>{const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;return node;};
async function request(path){
 const response=await fetch(api+'/api/listings'+path,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(18000)});
 if(!response.ok)throw Error('browse');
 return response.json();
}
window.FindziaMarket={mount({countries,initialCountry,onCountry}){
 const panel=$('market'),markets=countries.filter(code=>code!=='CN');
 let inline=false,language,ar,delay,revision=0,groups=[],section='',category='',cursor='',lastPath='';
 const t=key=>(messages[language]||messages.en)[key];
 const button=(key,fn,cls)=>{const b=el('button',t(key),cls);b.type='button';b.onclick=fn;return b;};
 const link=(key,href,cls)=>{const a=el('a',t(key),cls);a.href=href;return a;};
 const country=$('market-country'),search=$('market-query'),grid=$('market-grid');
 const more=$('market-more'),status=$('market-state');
 function translate(lang){
  language=lang;ar=lang==='ar';
  more.textContent=t('loadMore');
  search.placeholder=t('marketSearch');search.setAttribute('aria-label',t('marketSearch'));
  country.setAttribute('aria-label',t('country'));
  const names=new Intl.DisplayNames([lang],{type:'region'});
  const sorted=[...markets].sort((a,b)=>names.of(a).localeCompare(names.of(b),lang));
  country.replaceChildren(...sorted.map(code=>new Option(names.of(code),code)));
 }
 function chips(target,entries,active,select){
  const box=$(target);box.hidden=!entries.size;
  box.replaceChildren();
  for(const [value,label] of [['',t('all')],...entries]){
   const chip=button('all',()=>select(value),'chip');
   chip.textContent=label;chip.setAttribute('aria-pressed',String(value===active));box.append(chip);
  }
  const selected=box.querySelector('[aria-pressed=true]');
  if(selected&&box.scrollWidth>box.clientWidth){
   const delta=selected.getBoundingClientRect().left-box.getBoundingClientRect().left;
   if(delta<0||delta+selected.offsetWidth>box.clientWidth)box.scrollLeft+=delta+(selected.offsetWidth-box.clientWidth)/2;
  }
 }
 function filters(){
  const sections=new Map(), categories=new Map();
  for(const group of groups){
   const key=group.department.toLowerCase();
   sections.set(key,ar?group.department_ar:group.department);
   if(section===key&&group.category_en)categories.set(group.category_en.toLowerCase(),ar?group.category_ar:group.category_en);
  }
  chips('market-sections',sections,section,key=>{section=key;category='';load();});
  chips('market-categories',categories,category,key=>{category=key;load();});
 }
 function card(ad){
  const item=link('market','/listing?from=market&id='+encodeURIComponent(ad.id),'market-card');
  const visual=el('div','','card-photo');
  if(ad.has_photo){
   const img=new Image();img.loading='lazy';img.alt='';
   img.src=api+'/api/listings/'+ad.id+'/photo?small=true';visual.append(img);
  }else{
   const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
   const use=document.createElementNS(icon.namespaceURI,'use');use.setAttribute('href','#i-home-pro');
   icon.setAttribute('class','icon');icon.setAttribute('aria-hidden','true');icon.append(use);visual.append(icon);
  }
  const price=ad.price?new Intl.NumberFormat(language,{style:'currency',currency:ad.currency,minimumFractionDigits:0}).format(Number(ad.price)):t('serviceCard');
  item.replaceChildren(visual,el('bdi',price));
  const title=el('strong',ad.title);title.dir='auto';item.append(title);
  const english=el('small',ad.english?.title||'','card-english');english.dir='ltr';english.lang='en';
  english.hidden=!english.textContent;
  const area=el('small',ad.area);area.dir='auto';area.hidden=!ad.area;
  item.append(english,area);
  item.updateCopy=fresh=>{
   title.textContent=fresh.title;
   english.textContent=fresh.english?.title||'';english.hidden=!english.textContent;
   area.textContent=fresh.area;area.hidden=!fresh.area;
  };
  return item;
 }
 function filterParams(){
  const query=new URLSearchParams({country:country.value});
  if(section)query.set('section',section);
  if(category)query.set('category',category);
  if(search.value.trim())query.set('q',search.value.trim());
  return query;
 }
 async function locate(version){
  try{
   const res=await fetch(api+'/api/geo',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(5500)});
   if(!res.ok)return;
   const geo=await res.json(),code=String(geo.country||geo.country_code||'').toUpperCase();
   if(!geo.ok||geo.source==='default'||!markets.includes(code)||code===country.value||panel.hidden||revision!==version)return;
   country.value=code;onCountry(code);groups=[];load();
  }catch{}
 }
 async function load(append=false){
  clearTimeout(delay);delay=null;
  if(panel.hidden)return;
  const version=++revision,query=filterParams();
  lastPath='/marketplace?'+query;
  if(!inline)history.replaceState(history.state,'',lastPath);
  // Empty country inventories affect only the preview, never store search or filtered results.
  const inventory=!append&&!section&&!category&&!search.value.trim();
  if(!append)panel.toggleAttribute('data-awaiting-inventory',inventory);
  if(append)query.set('cursor',cursor);
  else{grid.replaceChildren();filters();}
  grid.setAttribute('aria-busy','true');
  status.textContent=t('loading');more.hidden=true;
  try{
   query.set('lang',language);
   const path='/browse?'+query;
   const result=await request(path);
   if(version!==revision)return;
   if(!append){groups=result.groups;filters();}
   const cards=new Map(result.items.map(ad=>[ad.id,card(ad)]));
   grid.append(...cards.values());
   if(result.translating)void refreshCards(path,()=>[...cards.values()].some(node=>node.isConnected),page=>{
    for(const ad of page?.items||[])cards.get(ad.id)?.updateCopy(ad);
   });
   panel.toggleAttribute('data-empty-inventory',inventory&&!grid.childElementCount);
   cursor=result.next;more.hidden=!cursor;status.textContent='';
   if(!grid.childElementCount){
    if(section||category||search.value.trim()){
     status.append(el('p',t('noMatches')),button('resetMarket',reset));
    }else status.append(el('p',t('emptyMarket')),link('again','/sell','secondary'));
   }
  }catch{
   if(revision===version){
    panel.toggleAttribute('data-empty-inventory',inventory);
    status.replaceChildren(el('p',t('unavailable')),button('refresh',()=>load(append)));
   }
  }finally{
   if(revision===version){
    panel.removeAttribute('data-awaiting-inventory');
    grid.removeAttribute('aria-busy');
   }
  }
 }
 function reset(){section=category=search.value='';load();}
 more.onclick=()=>load(true);
 country.onchange=()=>{onCountry(country.value);groups=[];reset();};
 search.oninput=()=>{revision++;more.hidden=true;clearTimeout(delay);delay=setTimeout(()=>load(),260);};
 async function refreshCards(path,active,render){
  for(const delay of [1500,2500,4000,6500,10000,15000,20000]){
   await new Promise(resolve=>setTimeout(resolve,delay));
   if(!active())return;
   try{
    const data=await request(path);
    if(!active())return;
    render(data);
    if(!data.translating)return;
   }catch{}
  }
 }
 return {
  preview(lang,preferred){
   // Browse locally in Products without touching its URL, search or billing state.
   const selected=markets.includes(preferred)?preferred:'';
   if(inline&&language===lang&&country.value===selected)return;
   const previous=country.value;
   const reuse=language===lang&&selected===previous&&!search.value&&!delay;
   inline=true;
   if(language!==lang)translate(lang);
   $('market-title').textContent=t('listings');
   if(!selected){panel.hidden=true;return}
   if(reuse)return;
   if(previous!==selected){section=category='';groups=[]}
   country.value=selected;search.value='';panel.scrollTop=0;load();
  },
  show(lang,preferred){
   inline=false;
   const path=location.pathname+location.search;
   const params=new URL(location.href).searchParams;
   const same=language===lang&&lastPath===path;
   if(language!==lang)translate(lang);
   $('market-title').textContent=t('market');
   document.title=t('market')+' · Findzia';
   if(same){onCountry(country.value);return}
   const chosen=[params.get('country'),preferred].find(code=>markets.includes(code));
   country.value=chosen||(markets.includes(initialCountry)?initialCountry:'KW');
   onCountry(country.value);
   search.value=(params.get('q')||'').slice(0,100);
   section=params.get('section')||'';category=params.get('category')||'';
   groups=[];panel.scrollTop=0;load();
   if(!chosen)void locate(revision);
  },
  setCountry(value){
   if(markets.includes(value)&&country.value!==value){country.value=value;onCountry(value);groups=[];reset();}
  },
  leave(){
   if(delay){clearTimeout(delay);delay=null;lastPath=''}
   document.title='Findzia';
  },
  path:()=>delay?'/marketplace?'+filterParams():lastPath||'/marketplace'
 };
}};
})();
