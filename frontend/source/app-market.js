(()=>{
'use strict';
const api='https://api.findzia.com';
const $=id=>document.getElementById(id);
const messages={
 ar:{market:'السوق',recent:'أُضيف حديثًا',picks:'قد يعجبك',categories:'كل الأقسام',back:'رجوع للسوق',results:'نتائج البحث',filter:'تصفية الإعلانات',allAds:'كل الإعلانات',marketSearch:'ابحث في الإعلانات',loadMore:'عرض المزيد',
  emptyMarket:'اختر قسمًا لتصفّح منتجات المتاجر',noMatches:'ما لقينا إعلانات مطابقة.',resetMarket:'عرض الكل',serviceCard:'خدمة',
  loading:'جارٍ التحميل…',again:'إضافة إعلان',unavailable:'تعذّر الاتصال. حاول مرة ثانية.',refresh:'إعادة المحاولة'},
 en:{market:'Marketplace',recent:'Recently added',picks:'You may like',categories:'All categories',back:'Back to market',results:'Search results',filter:'Filter listings',allAds:'All listings',marketSearch:'Search listings',loadMore:'Show more',
  emptyMarket:'Choose a category to explore store products.',noMatches:'No matching listings.',resetMarket:'Show all',serviceCard:'Service',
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
 let language,ar,delay,revision=0,groups=[],section='',category='',cursor='',lastPath='';
 const t=key=>(messages[language]||messages.en)[key];
 const button=(key,fn,cls)=>{const b=el('button',t(key),cls);b.type='button';b.onclick=fn;return b;};
 const link=(key,href,cls)=>{const a=el('a',t(key),cls);a.href=href;return a;};
 let country='',discovery,allAds=false,feedVersion=0,offers=[],related=[],terms=[];
 const entries=new Map(),badImages=new Set();
 const rail=$('market-rail'),fresh=$('market-new'),feed=$('market-feed'),browse=$('market-browse');
 const title=$('market-listings-title'),back=$('market-reset'),filter=$('market-filter');
 const search=$('market-query'),grid=$('market-grid');
 const more=$('market-more'),status=$('market-state');
 function translate(lang){
  language=lang;ar=lang==='ar';
  more.textContent=t('loadMore');
  search.placeholder=t('marketSearch');search.setAttribute('aria-label',t('marketSearch'));
  $('market-new-title').textContent=t('recent');
  $('market-all').textContent=t('resetMarket');
  filter.setAttribute('aria-label',t('filter'));
  back.textContent=t('back');
 }
 function filters(){
  filter.hidden=!allAds||!groups.length;
  if(filter.hidden)return;
  const departments=new Map();
  for(const row of groups){
   if(!departments.has(row.department))departments.set(row.department,[]);
   departments.get(row.department).push(row);
  }
  filter.replaceChildren(new Option(t('allAds'),''));
  for(const [key,rows] of departments){
   const group=el('optgroup','');
   group.label=ar?rows[0].department_ar:key;
   const options=[[key,'',group.label],...rows.filter(r=>r.category_en).map(r=>[key,r.category_en,ar?r.category_ar:r.category_en])];
   for(const [dept,cat,label] of options){
    const active=section.toLowerCase()===dept.toLowerCase()&&category.toLowerCase()===cat.toLowerCase();
    group.append(new Option(label,JSON.stringify([dept,cat]),false,active));
   }
   filter.append(group);
  }
 }
 filter.onchange=()=>{[section,category]=JSON.parse(filter.value||'["",""]');load()};
 const interestKey=()=> 'findzia-market-interest-v1-'+country;
 function interest(){
  try{return JSON.parse(sessionStorage.getItem(interestKey()))||{}}catch{return {}}
 }
 function remember(ad){
  // Only the last opened department and category stay in this tab, per market.
  try{sessionStorage.setItem(interestKey(),JSON.stringify({department:ad.department,category:ad.category_en}))}catch{}
 }
 function isHome(){return !allAds&&!section&&!category&&!search.value.trim()}
 function toggleBrowse(open){
  if(!open&&!$('discover').hidden)discovery.close();
  $('discover').hidden=!open;feed.hidden=open;
  browse.textContent=t(open?'back':'categories');
  browse.setAttribute('aria-expanded',String(open));
  panel.scrollTop=0;
 }
 function suggest(items,path){
  terms=path.flatMap(p=>[p.ar,p.en,p.query]).filter(Boolean).map(v=>v.toLowerCase());
  if(items.length)related=items.slice(0,12);
 }
 function setMarket(code){
  const changed=country!==code;
  country=code;
  if(changed){offers=[];related=[];terms=[];badImages.clear()}
  discovery=onCountry(country,suggest);
  toggleBrowse(false);
  // The unfiltered endpoint reads the existing catalog, never a live topic query.
  const version=++feedVersion;
  request('/discover?'+new URLSearchParams({country,lang:language})).then(data=>{
   if(version!==feedVersion)return;
   offers=data.items||[];
   discovery.order(data.order||[]);
   if(isHome()&&!grid.hasAttribute('aria-busy'))render();
  }).catch(()=>{});
 }
 function render(){
  const rows=[...entries.values()];
  const home=isHome();
  back.hidden=home;
  fresh.hidden=!home||(!rows.length&&!groups.length);
  $('market-new-title').hidden=!rows.length;
  title.textContent=t(home?'picks':search.value.trim()?'results':'allAds');
  if(!home){
   title.hidden=false;grid.replaceChildren(...rows.map(row=>row.node));return;
  }
  // The API is newest first. Reserve a separate pool for suggestions on small markets.
  const count=Math.min(6,Math.ceil(rows.length/2));
  const latest=rows.splice(0,count).map(row=>row.node);
  if(rail.childElementCount!==count||latest.some((node,i)=>rail.children[i]!==node)){rail.replaceChildren(...latest);rail.scrollLeft=0}
  $('market-all').textContent=t(count?'resetMarket':'allAds');
  const pref=interest();
  const score=({ad})=>{
   const text=[ad.title,ad.english?.title,ad.department,ad.category_en,ad.category_ar].join(' ').toLowerCase();
   return (pref.category&&pref.category===ad.category_en?6:0)+(pref.department&&pref.department===ad.department?3:0)
    +terms.filter(term=>text.includes(term)).length*2;
  };
  const local=rows.sort((a,b)=>score(b)-score(a)).map(row=>row.node);
  const seen=new Set();
  const stores=[];
  for(const offer of [...related,...offers]){
   if(badImages.has(offer.image)||seen.has(offer.image))continue;
   const node=window.FindziaDiscover.offerCard(offer,language,seen);
   if(!node)continue;
   seen.add(offer.image);
   node.querySelector('img').onerror=()=>{
    if(!grid.contains(node))return;
    badImages.add(offer.image);node.remove();
    title.hidden=!grid.childElementCount;
   };
   stores.push(node);
  }
  const cards=[];
  for(let i=0;i<Math.max(local.length,stores.length);i++){
   if(local[i])cards.push(local[i]);
   if(stores[i])cards.push(stores[i]);
  }
  grid.replaceChildren(...cards);
  title.hidden=!cards.length;
  if(cards.length&&status.dataset.empty)status.replaceChildren();
 }
 function card(ad){
  const item=link('market','/listing?from=market&id='+encodeURIComponent(ad.id),'market-card');
  item.addEventListener('click',()=>remember(ad));
  const visual=el('div','','card-photo');
  if(ad.has_photo){
   const img=new Image();img.loading='lazy';img.alt='';
   img.onerror=()=>{
    if(isHome()&&entries.get(ad.id)?.node===item){entries.delete(ad.id);render()}
   };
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
  const query=new URLSearchParams({country});
  if(allAds)query.set('view','latest');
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
   if(!geo.ok||geo.source==='default'||!markets.includes(code)||code===country||panel.hidden||!$('discover').hidden||revision!==version)return;
   setMarket(code);groups=[];load();
  }catch{}
 }
 async function load(append=false){
  clearTimeout(delay);delay=null;
  if(panel.hidden)return;
  const version=++revision,query=filterParams();
  lastPath='/marketplace?'+query;
  history.replaceState(history.state,'',lastPath);
  delete status.dataset.empty;
  if(append)query.set('cursor',cursor);
  else{
   entries.clear();grid.replaceChildren();rail.replaceChildren();fresh.hidden=true;
   title.hidden=true;back.hidden=isHome();filters();
  }
  grid.setAttribute('aria-busy','true');
  status.textContent=t('loading');more.hidden=true;
  try{
   if(isHome())query.set('photo_products','true');
   query.set('lang',language);
   const path='/browse?'+query;
   const result=await request(path);
   if(version!==revision)return;
   if(!append){groups=result.groups;filters();}
   const cards=new Map();
   for(const ad of result.items){
    if(entries.has(ad.id)||(isHome()&&(ad.kind!=='product'||!ad.has_photo)))continue;
    const node=card(ad);entries.set(ad.id,{ad,node});cards.set(ad.id,node);
   }
   cursor=result.next;render();
   if(result.translating)void refreshCards(path,()=>[...cards.values()].some(node=>node.isConnected),page=>{
    for(const ad of page?.items||[])cards.get(ad.id)?.updateCopy(ad);
   });
   more.hidden=!cursor;status.textContent='';
   if(!entries.size&&!grid.childElementCount){
    if(section||category||search.value.trim()){
     status.append(el('p',t('noMatches')),button('resetMarket',reset));
    }else if(!groups.length){status.dataset.empty='true';status.append(el('p',t('emptyMarket')),link('again','/sell','secondary'));}
   }
  }catch{
   if(revision===version){
    if(isHome())render();
    status.replaceChildren(el('p',t('unavailable')),button('refresh',()=>load(append)));
   }
  }finally{
   if(revision===version)grid.removeAttribute('aria-busy');
  }
 }
 function reset(){
  toggleBrowse(false);allAds=false;section=category=search.value='';load();
 }
 function home(){
  if(!isHome()||delay){reset();return}
  toggleBrowse(false);render();
 }
 browse.onclick=()=>{
  if($('discover').hidden)toggleBrowse(true);
  else home();
 };
 $('market-all').onclick=()=>{allAds=true;panel.scrollTop=0;load()};
 back.onclick=reset;
 panel.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!$('discover').hidden){home();browse.focus()}
 });
 window.addEventListener('pageshow',event=>{
  if(event.persisted&&!panel.hidden&&isHome())render();
 });
 more.onclick=()=>load(true);
 search.oninput=()=>{
  toggleBrowse(false);section=category='';allAds=false;filter.hidden=true;
  revision++;more.hidden=true;clearTimeout(delay);delay=setTimeout(()=>load(),260);
 };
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
  home,
  show(lang,preferred){
   const path=location.pathname+location.search;
   const params=new URL(location.href).searchParams;
   const same=language===lang&&lastPath===path;
   if(language!==lang)translate(lang);
   $('market-title').textContent=t('market');
   document.title=t('market')+' · Findzia';
   if(same){onCountry(country,suggest);return}
   const chosen=[params.get('country'),preferred].find(code=>markets.includes(code));
   setMarket(chosen||(markets.includes(initialCountry)?initialCountry:'KW'));
   search.value=(params.get('q')||'').slice(0,100);
   section=params.get('section')||'';category=params.get('category')||'';
   allAds=params.get('view')==='latest'||!!section||!!category;
   groups=[];panel.scrollTop=0;load();
   if(!chosen)void locate(revision);
  },
  setCountry(value){
   if(markets.includes(value)&&country!==value){setMarket(value);groups=[];reset();}
  },
  leave(){
   if(delay){clearTimeout(delay);delay=null;lastPath=''}
   document.title='Findzia';
  },
  path:()=>delay?'/marketplace?'+filterParams():lastPath||'/marketplace'
 };
}};
})();
