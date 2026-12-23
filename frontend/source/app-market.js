(()=>{
'use strict';
const api='https://api.findzia.com';
const $=id=>document.getElementById(id);
const messages={
 ar:{market:'السوق',categories:'كل الأقسام',results:'نتائج البحث',filter:'تصفية الإعلانات',allAds:'كل الإعلانات',marketSearch:'ابحث في الإعلانات',loadMore:'عرض المزيد',
  emptyMarket:'ما في إعلانات محلية حاليًا.',noMatches:'ما لقينا إعلانات مطابقة.',resetMarket:'عرض الكل',serviceCard:'خدمة',
  loading:'جارٍ التحميل…',again:'إضافة إعلان',unavailable:'تعذّر الاتصال. حاول مرة ثانية.',refresh:'إعادة المحاولة'},
 en:{market:'Marketplace',categories:'All categories',results:'Search results',filter:'Filter listings',allAds:'All listings',marketSearch:'Search listings',loadMore:'Show more',
  emptyMarket:'No local listings yet.',noMatches:'No matching listings.',resetMarket:'Show all',serviceCard:'Service',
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
 let country='',discovery,allAds=false,alternate='';
 const entries=new Set();
 const listings=$('market-listings'),discover=$('discover');
 const title=$('market-listings-title'),back=$('market-reset'),filter=$('market-filter');
 const search=$('market-query'),grid=$('market-grid');
 const more=$('market-more'),status=$('market-state');
 function translate(lang){
  language=lang;ar=lang==='ar';
  more.textContent=t('loadMore');
  $('market-submit').setAttribute('aria-label',ar?'بحث':'Search');
  search.placeholder=t('marketSearch');search.setAttribute('aria-label',t('marketSearch'));
  filter.setAttribute('aria-label',t('filter'));
  back.textContent=t('categories');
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
 function isHome(){return !allAds&&!section&&!category}
 function openListings(){allAds=true;search.value='';load()}
 function setMarket(code){
  country=code;window.fzUsageMarket=code;window.dispatchEvent(new CustomEvent('fz-market-country',{detail:code}));
  const view=onCountry(country);
  discovery=view;
  if(view.shelf&&!view.shelf.hasAttribute('data-requested'))void localPicks(view);
  // Rank the categories by market demand without running any topic searches.
  request('/discover?'+new URLSearchParams({country,lang:language})).then(data=>{
   if(discovery===view)view.order(data.order||[]);
  }).catch(()=>{});
 }
 // Local listing cards use the same language as store search results.
 async function localPicks(view){
  const shelf=view.shelf;
  shelf.setAttribute('data-requested','');
  try{
   const query=new URLSearchParams({country,photo_products:'true',lang:language,target:language});
   const {items}=await request('/browse?'+query);
   if(discovery!==view)return;
   const photos=items.filter(ad=>ad.has_photo&&ad.price&&ad.id).slice(0,10);
   if(photos.length<2)return;
   const row=el('div','','market-row-title');
   const more=button('allAds',openListings,'fresh-all');
   more.dataset.marketAction='listings';
   row.append(el('h2',ar?'جديد الإعلانات':'Latest listings'),more);
   const strip=el('div','','fresh-strip');
   for(const ad of photos){
    const item=card(ad);
    item.dataset.marketAction='listing';
    strip.append(item);
   }
   shelf.replaceChildren(row,strip);
   shelf.hidden=false;
  }catch(_){shelf.removeAttribute('data-requested')}
 }
 function card(ad){
  const item=link('market','/listing?from=market&id='+encodeURIComponent(ad.id)+(ar?'&lang=ar':''),'market-card');
  const visual=el('div','','card-photo');
  if(ad.has_photo){
   const img=new Image();img.loading='lazy';img.alt='';
   img.src=api+'/api/listings/'+ad.id+'/photo?small=true';visual.append(img);
  }else{
   const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
   const use=document.createElementNS(icon.namespaceURI,'use');use.setAttribute('href','#i-home-pro');
   icon.setAttribute('class','icon');icon.setAttribute('aria-hidden','true');icon.append(use);visual.append(icon);
  }
  const price=ad.price?new Intl.NumberFormat(language,{style:'currency',currency:ad.currency,minimumFractionDigits:0}).format(Number(ad.price)):window.FindziaDiscover.cardLabels(language).service;
  item.replaceChildren(visual,el('bdi',price));
  const title=el('strong',ad.display_title||ad.title);title.lang=language;title.dir=['ar','ur'].includes(language)?'rtl':'ltr';item.append(title);
  if(ad.display_title)title.title=ad.title;
  const english=el('small',ad.english?.title||'','card-english');english.dir='ltr';english.lang='en';
  english.hidden=!english.textContent;
  const area=el('small',ad.area);area.dir='auto';area.hidden=!ad.area;
  item.append(english,area);
  if(ad.published||ad.offer_until)item.append(el('small',listingDates(ad,language,true)));
  item.updateCopy=fresh=>{
   title.textContent=fresh.display_title||fresh.title;
   english.textContent=fresh.english?.title||'';english.hidden=!english.textContent;
   area.textContent=fresh.area;area.hidden=!fresh.area;
  };
  return item;
 }
 function filterParams(){
  const query=new URLSearchParams({country});
  if(allAds)query.set('view','latest');
  else if(isHome()){
   const {path,filters}=discovery.selection();
   if(path.length)query.set('branch',path.map(x=>x.id).join('.'));
   if(filters.length)query.set('filters',filters.map(pair=>pair.join(':')).join(','));
  }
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
   if(!geo.ok||geo.source==='default'||!markets.includes(code)||code===country||panel.hidden||discover.hasAttribute('data-refining')||revision!==version)return;
   setMarket(code);groups=[];load();
  }catch{}
 }
 async function load(append=false,submitted=false){
  clearTimeout(delay);delay=null;
  if(panel.hidden)return;
  // Resolve the new scope before writing the URL or saving a return path.
  if(!append&&isHome())discovery.search(search.value.trim(),submitted);
  const version=++revision,query=filterParams();
  lastPath='/marketplace?'+query;
  // Keep the homepage and campaign parameters intact until a search or filter is applied.
  const atRoot=location.pathname==='/'&&!new URLSearchParams(location.search).has('project')&&isHome()&&!search.value.trim();
  if(atRoot)lastPath=location.pathname+location.search;
  else history.replaceState(history.state,'',lastPath);
  if(append)query.set('cursor',cursor);
  else{
   const home=isHome();
   if(!home){
    discovery.close();
    search.placeholder=t('marketSearch');search.setAttribute('aria-label',t('marketSearch'));
   }
   discover.hidden=!home;listings.hidden=home;panel.scrollTop=0;
   entries.clear();grid.replaceChildren();status.replaceChildren();
   grid.removeAttribute('aria-busy');more.hidden=true;
   if(home)return;
   title.textContent=t(search.value.trim()?'results':'allAds');
   back.hidden=false;filters();
  }
  grid.setAttribute('aria-busy','true');
  status.replaceChildren(window.FindziaDiscover.loadingGrid(ar));more.hidden=true;
  try{
   query.set('lang',language);query.set('target',language);
   if(query.has('q')&&window.FindziaDiscover?.intent){
    const q=query.get('q');
    if(!append){
     const resolved=await window.FindziaDiscover.intent(country,q);
     if(version!==revision)return;
     alternate=resolved===q?'':resolved;
    }
    query.set('alternate',alternate);
   }
   const path='/browse?'+query;
   const result=await request(path);
   if(version!==revision)return;
   if(!append){
    groups=result.groups;filters();
    const q=search.value.trim();
    if(section||category||q)window.FindziaDrawer?.records?.market(country,
     [section,category,q].filter(Boolean).join(' · '),{view:'latest',section,category,q});
   }
   const cards=new Map();
   for(const ad of result.items){
    if(entries.has(ad.id))continue;
    const node=card(ad);entries.add(ad.id);cards.set(ad.id,node);
   }
   cursor=result.next;grid.append(...cards.values());
   if(result.translating)void refreshCards(path,()=>[...cards.values()].some(node=>node.isConnected),page=>{
    for(const ad of page?.items||[])cards.get(ad.id)?.updateCopy(ad);
   });
   more.hidden=!cursor;status.textContent='';
   if(!entries.size){
    if(section||category||search.value.trim()){
     status.append(el('p',t('noMatches')),button('resetMarket',()=>{search.value=section=category='';openListings()}));
    }else status.append(el('p',t('emptyMarket')),link('again','/sell','secondary'));
   }
  }catch{
   if(revision===version){
    status.replaceChildren(el('p',t('unavailable')),button('refresh',()=>load(append)));
   }
  }finally{
   if(revision===version)grid.removeAttribute('aria-busy');
  }
 }
 function home(){
  hideSuggestions();discovery.close();allAds=false;section=category=search.value='';load();
 }
 back.onclick=()=>{home();$('market-title').focus({preventScroll:true})};
 panel.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&(!isHome()||discover.hasAttribute('data-refining'))){
   e.preventDefault();home();search.focus({preventScroll:true});
  }
 });
 more.onclick=()=>load(true);
 const suggestions=$('market-suggestions');
 function hideSuggestions(){
  suggestions.hidden=true;suggestions.replaceChildren();
  discover.hidden=!isHome();
 }
 function cancelDraft(){
  hideSuggestions();search.value=discovery.selection().term;
 }
 function submit(){
  if(search.value.trim())window.dispatchEvent(new Event('fz-market-submit'));
  hideSuggestions();search.blur();load(false,true);
 }
 search.form.onsubmit=e=>{
  e.preventDefault();
  // A deliberate empty search from the grid opens the latest local listings.
  // Category reset also submits the form, but without a submit button.
  if(e.submitter===$('market-submit')&&isHome()&&!discover.hasAttribute('data-refining')&&!search.value.trim()){
   hideSuggestions();search.blur();openListings();return;
  }
  submit();
 };
 search.oninput=()=>{
  clearTimeout(delay);delay=null;hideSuggestions();
  if(!isHome()){
   if((section||category)&&search.value.trim()!==(new URLSearchParams(location.search).get('q')||''))section=category='';
   revision++;more.hidden=true;delay=setTimeout(()=>load(),260);return;
  }
  const text=search.value.trim();
  if(!text){load();return}
  // Match the local tree instantly. Only submit the shopper's text on an explicit search.
  const action=el('button',(ar?'بحث عن «':'Search for “')+text+(ar?'»':'”'));
  action.type='button';action.onclick=submit;suggestions.append(action);
  for(const match of discovery.suggest(text)){
   const b=el('button',match.text);b.type='button';
   b.onclick=()=>{hideSuggestions();search.value='';match.open();submit()};
   suggestions.append(b);
  }
  suggestions.hidden=false;
  // Hide previous results while editing. Dismissing the draft restores them.
  discover.hidden=discover.hasAttribute('data-refining');
 };
 panel.addEventListener('pointerdown',e=>{
  if(!suggestions.hidden&&!e.target.closest('.market-tools'))cancelDraft();
 });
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
  canReset(){
   const committed=new URLSearchParams(location.search).get('q')||'';
   if(!suggestions.hidden||search.value.trim()!==committed)return false;
   return !isHome()||discover.hasAttribute('data-refining')||panel.scrollTop>0;
  },
  show(lang,preferred){
   hideSuggestions();
   const path=location.pathname+location.search;
   const params=new URL(location.href).searchParams;
   const same=language===lang&&lastPath===path;
   if(language!==lang)translate(lang);
   $('market-title').textContent=t('market');
   document.title=t('market')+' · Findzia';
   if(same){discovery=onCountry(country);return}
   const chosen=[params.get('country'),preferred].find(code=>markets.includes(code));
   setMarket(chosen||(markets.includes(initialCountry)?initialCountry:'KW'));
   search.value=(params.get('q')||'').slice(0,100);
   section=params.get('section')||'';category=params.get('category')||'';
   allAds=params.get('view')==='latest'||!!section||!!category;
   if(!allAds&&params.get('branch'))discovery.restore(params.get('branch'),params.get('filters'),search.value.trim());
   groups=[];panel.scrollTop=0;load();
   if(!chosen)void locate(revision);
  },
  setCountry(value){
   if(markets.includes(value)&&country!==value){setMarket(value);groups=[];home();}
  },
  leave(){
   if(!suggestions.hidden)cancelDraft();
   if(delay){clearTimeout(delay);delay=null;lastPath=''}
   document.title='Findzia';
  },
  path:()=>delay||!lastPath.startsWith('/marketplace')?'/marketplace?'+filterParams():lastPath
 };
}};
})();
