(()=>{
'use strict';
const api='https://api.findzia.com/api/listings';
const icons={
 electronics:['M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm3 14-2 3m12-3 2 3','m10 8 5 3-5 3z'],
 camera:['M4 7h3l2-3h6l2 3h3q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 2-2Zm12 6a4 4 0 1 1-8 0 4 4 0 1 1 8 0','M18 10h.6M10.4 13q0-1.6 1.6-1.6'],
 home:['M2 11 12 3l10 8M5 9v12h14V9','M10 21v-7h4v7'],
 garden:['M5 13h14l-2 8H7zM12 13V9Q12 2 21 2q0 8-9 7M12 11Q4 12 3 5q8 0 9 6','M8 16h8'],
 tools:['M9 7 4 12l-3-3 7-7h5l4 4-4 4zM12 10l10 9-3 3L9 12','M4 20 9 15m-6 3 3 3'],
 books:['M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15','M5 8l4 1m-4 3 4 1m6-4 4-1'],
 grocery:['M2 9h20l-3 11H5zM6 9l4-6m8 6-4-6','M8 13l.5 3m3.5-3v3m4-3-.5 3'],
 pets:['M6 13q6-8 12 0c5 6 1 9-3 7q-3-1.5-6 0c-4 2-8-1-3-7ZM6 9a1.7 2.3 0 1 1-3.4 0 1.7 2.3 0 1 1 3.4 0Zm15.4 0a1.7 2.3 0 1 1-3.4 0 1.7 2.3 0 1 1 3.4 0Z','M10.5 5a1.7 2.5 0 1 1-3.4 0 1.7 2.5 0 1 1 3.4 0Zm6.4 0a1.7 2.5 0 1 1-3.4 0 1.7 2.5 0 1 1 3.4 0Z'],
 office:['M6 3h11v18H6q-2 0-2-2V5q0-2 2-2ZM2 7h4m-4 5h4m-4 5h4M21 6v11l-.5 2L20 17V6Z','M9 7h5m-5 4h3'],
 crafts:['M12 2a10 10 0 1 0 0 20c4 0 1-3 1-5 0-4 9 1 9-6 0-5-5-9-10-9Z','M7 8v.5m5-3V6m5 2v.5m-11 5v.5'],
 instruments:['M9 17V5l12-3v13M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0Zm12-2a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0Z','m9 9 12-3'],
 wellness:['M12 21 4 13C-2 7 6-1 12 6c6-7 14 1 8 7Z','M5 12h4l2-3 2 6 2-3h4'],
 industrial:['M3 21V10l7-4v5l6-4v5h5v9ZM17 11l1-8h2l1 9','M7 16v1m5-1v1m5-1v1'],
 handmade:['M2 14h5v7H2zM7 15l4-2 5 1v2l-5 1m5-1 5-3 1 2-8 6-7-1','M13 10 9 6a2.5 2.5 0 0 1 4-3 2.5 2.5 0 0 1 4 3z'],
 collectibles:['M5 4h14v16H5zM2 7v10M22 7v10','m12 7 1.4 3 3.1.5-2.3 2.3.5 3.2-2.7-1.6L9.3 16l.5-3.2-2.3-2.3 3.1-.5Z'],
 software:['M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM2 9h20','m9 12-3 2.5L9 17m6-5 3 2.5-3 2.5M6 6.5h.1'],
 media:['M3 10h18v11H3zM3 10 2 6l18-4 1 4zM6 5l3 3m3-4 3 3','m10 13 5 2.5-5 2.5z'],
 music:['M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z','M6 11a6 6 0 0 1 5-5m7 7a6 6 0 0 1-5 5'],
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
// Keep API topic IDs and inherited filters independent of the visible breadcrumbs.
function buildDepartments(topics,routes){
 function index(branch,prefix='',inherited=[]){
  return Object.fromEntries(Object.entries(branch).map(([id,item])=>{
   const topic=prefix+id,route=routes[topic]||inherited;
   const entry={...item,topic,route};
   if(item.children)entry.children=index(item.children,topic+'.',route);
   return [id,entry];
  }));
 }
 const tree=index(topics);
 // Keep the more detailed branch when the old shortcut covers the same products.
 // Catalog IDs remain available for saved searches and direct API clients.
 delete tree.outdoors.children.gardening; // Garden / Planting, Watering and Gardening tools
 delete tree.furniture.children.outdoor; // Garden / Patio furniture
 // Rugs and window treatments already live under Home. Keep cushions directly in Decor.
 const decor=tree.decor.children;
 decor.cushions=decor.textiles.children.cushions;
 delete decor.textiles;
 delete tree.furniture.children.tables.children.desks;
 delete tree.furniture.children.chairs.children.office;
 delete tree.toys.children.play; // Vehicles and Dolls
 delete tree.coffee.children.filter.children.cold;
 delete tree.coffee.children.gear.children.grinder;
 delete tree.audio.children.studio; // Musical instruments / Recording
 // Portable speakers and soundbars are already listed in the two audio sections.
 tree.electronics.children['home-audio'].children.speakers={
  ...tree.audio.children.speakers.children.home,en:'Stereo speakers',ar:'مكبرات صوت منزلية'
 };
 delete tree.audio.children.speakers;
 delete tree.sports.children.fitness.children.weights;

 // Move whole subtrees, including their search ranking signals, exactly once.
 function group(id,ids,labels={}){
  const base=tree[id];
  const children={},members=base?[id]:[];
  for(const key of ids){
   children[key]=tree[key];
   members.push(...(tree[key].members||[key]));
   delete tree[key];
  }
  tree[id]={...base,...labels,members,children:{...children,...base?.children}};
 }
 group('computers',['software']);
 group('electronics',['phones','computers','audio','camera']);
 group('fashion',['clothing','shoes','bag','watch','jewelry','eyewear'],
  {ar:'أزياء',en:'Fashion',icon:'clothing',query:'fashion'});
 group('furniture',['sofa']);
 group('home',['furniture','decor','lighting']);
 group('kitchen',['coffee']);
 group('beauty',['perfume'],{ar:'تجميل وعطور',en:'Beauty'});
 tree.wellness.en='Health & Care';
 group('tools',['industrial']);
 group('crafts',['handmade','collectibles']);
 group('entertainment',['media','music','instruments'],
  {ar:'ترفيه',en:'Film & Music',icon:'media',query:'movies and music'});
 const order=['electronics','fashion','home','beauty','kitchen','appliances',
  'sports','outdoors','garden','auto','gaming','toys','baby','grocery','wellness',
  'pets','tools','office','books','crafts','entertainment'];
 return Object.fromEntries([...new Set([...order,...Object.keys(tree)])].map(id=>[id,tree[id]]));
}
const departments=buildDepartments(topics,routes);
let ratesRequest,refreshAt=0;
function displayRates(){
 if(!ratesRequest||Date.now()>=refreshAt){
  refreshAt=Date.now()+300000;
  ratesRequest=fetch(api+'/discover/rates',{credentials:'omit',signal:AbortSignal.timeout(6500)})
   .then(async r=>{
    const data=r.ok?await r.json():null;
    if(!data?.rates?.USD)return {};
    refreshAt=Date.now()+3600000;
    return data.rates;
   }).catch(()=>({}));
 }
 return ratesRequest;
}
function offerCard(item,lang,seen,currency,listing=false){
   const ar=lang==='ar',price=Number(item.price);
   if(!/^https:\/\//i.test(item.url)||!/^https:\/\//i.test(item.image)||!(price>0)||!Number.isFinite(price)||!/^[A-Z]{3}$/.test(item.currency))return null;
   let key;
   try{
    const url=new URL(item.url);
    // Deduplicate tracking links without changing the actual merchant URLs.
    for(const k of [...url.searchParams.keys()])if(/^(utm_|_gsid$|fbclid$|gclid$|srsltid$)/i.test(k))url.searchParams.delete(k);
    url.searchParams.sort();
    key=url.origin+url.pathname+url.search;
   }catch{return null}
   if(seen.has(key))return null;
   seen.add(key);
   const a=node('a','');a.href=item.url;if(!listing){a.target='_blank';a.rel='noopener noreferrer'}
   const image=new Image();image.loading='lazy';image.alt='';image.referrerPolicy='no-referrer';image.src=item.image;
   const title=node('strong',item.title);title.dir='auto';
   const shop=node('small',item.merchant+(listing?'':' ↗︎'));shop.dir='auto';
   const money=(amount,code)=>new Intl.NumberFormat(lang,{style:'currency',currency:code,minimumFractionDigits:0}).format(amount);
   const original=node('bdi',money(price,item.currency));
   const prices=node('div','','discover-price');prices.append(original);
   a.append(image,prices,title);
   if(listing&&item.english?.title){
    const en=node('small',item.english.title);en.lang='en';en.dir='ltr';a.append(en);
   }
   a.append(shop);
   if(listing&&(item.published||item.offer_until))a.append(node('small',listingDates(item,lang,true)));
   if(currency&&item.currency!==currency){
    displayRates().then(rates=>{
     const value=price*rates[currency]/rates[item.currency];
     if(!(value>0)||!Number.isFinite(value)||!a.isConnected)return;
     const estimate=node('bdi','≈ '+money(value,currency));
     estimate.setAttribute('aria-label',(ar?'تقريباً ':'Approximately ')+money(value,currency));
     original.className='discover-original';
     prices.prepend(estimate);
    });
   }
   return a;
}
// Store evidence belongs to a host, never to an ad, a merchant display name or a price.
function storeCard(link,item,checks,lang){
 const ar=lang==='ar',host=new URL(link.href).hostname.replace(/\.$/,'');
 const card=node('div','','market-offer');
 const checked=host===item.host&&item.trust==='reviewed'&&item.evidence;
 const label=item.price_check?(ar?'راجع السعر':'Check price'):checked?(ar?'بيانات مُراجَعة':'Store reviewed'):(ar?'غير مقيّم':'Not reviewed');
 const info=node('button','', 'store-info');
 info.type='button';info.setAttribute('aria-haspopup','dialog');
 info.setAttribute('aria-label',label+' · '+host);
 info.dataset.state=item.price_check?'price':checked?'reviewed':'unknown';
 const glyph=checked&&!item.price_check?'<path d="M12 2 4 5v6q0 7 8 11 8-4 8-11V5Z"/><path d="m8.5 11.5 2.3 2.3 4.7-5"/>':
  '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.4"/>';
 info.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+glyph+'</svg>';
 info.append(node('span',label));
 info.onclick=()=>storeDetails(host,checked,item.price_check,checks,lang);
 card.append(link,info);
 return card;
}
function storeDetails(host,review,lowPrice,checks,lang){
 const ar=lang==='ar';
 const dialog=node('dialog','','store-review');
 dialog.dir=ar?'rtl':'ltr';
 dialog.setAttribute('aria-labelledby','store-review-title');
 const heading=node('h2',ar?'بيانات المتجر':'Store details');
 heading.id='store-review-title';
 const close=node('button','×','store-close');close.type='button';
 close.setAttribute('aria-label',ar?'إغلاق':'Close');
 close.onclick=()=>dialog.close();
 dialog.onclose=()=>dialog.remove();
 dialog.onclick=e=>{if(e.target===dialog){
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
 }};
 const header=node('div','','review-header');header.append(heading,close);
 const domain=node('bdi',host);domain.dir='ltr';
 dialog.append(header,domain);
 const format=ms=>new Date(ms).toLocaleDateString(lang,{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
 if(lowPrice)dialog.append(node('p',ar?'السعر أقل بكثير من عروض بنفس العنوان والعملة. تأكد من الموديل والحالة وتكلفة الشحن.':
  'This price is much lower than offers with the same title and currency. Check the model, condition and shipping cost.','review-price'));
 const links=node('div','','review-links');
 function reference(title,href){
  try{
   const url=new URL(href);
   if(url.protocol!=='https:'||url.username||url.password)return;
   const a=node('a',title+' ↗︎');a.href=url.href;a.rel='noopener noreferrer';a.target='_blank';links.append(a);
  }catch{}
 }
 if(review){
  dialog.append(node('p',(ar?'راجعنا بيانات المتجر بتاريخ ':'Store details reviewed on ')+format(review.reviewed)));
  reference(ar?'بيانات الشركة':'Business details',review.identity);
  reference(ar?'شروط الإرجاع':'Returns policy',review.returns);
  reference(ar?'مصدر مستقل':'Independent source',review.independent);
  reference((ar?'تسجيل النطاق عام ':'Domain registered in ')+review.registered,review.history);
 }else{
  dialog.append(node('p',ar?'غير مقيّم. ما عندنا معلومات كافية عن هالمتجر حالياً.':'Not reviewed. We don’t have enough evidence to assess this store yet.'));
  const query=host+(ar?' تقييمات وشكاوى':' reviews complaints');
  reference(ar?'ابحث عن تجارب العملاء':'Look up customer experiences','https://www.google.com/search?q='+encodeURIComponent(query));
  reference(ar?'تحقّق من تسجيل النطاق':'Look up domain registration','https://lookup.icann.org/en/lookup?name='+encodeURIComponent(host.replace(/^www\./,'')));
 }
 dialog.append(links);
 const sources=[['cert','CERT Polska'],['fake','HaGeZi Fake']].filter(([k])=>checks?.[k]);
 const note=sources.length?(ar?'قوائم التحذير المستخدمة':'Warning lists checked')+' · '+sources.map(([k,v])=>v+' ('+format(checks[k]*1000)+')').join(' · '):
  ar?'فحص قوائم التحذير غير متاح حالياً.':'Warning lists currently unavailable.';
 dialog.append(node('p',note,'review-sources'),node('p',ar?'المراجعة ما تضمن وصول الطلب أو استرجاع المبلغ. تأكد من شروط المتجر قبل الدفع.':
  'These checks don’t guarantee delivery or a refund. Check the store’s terms before paying.','review-note'));
 const toggle=node('button',ar?'الإبلاغ عن المتجر':'Report store','report-toggle');
 toggle.type='button';toggle.setAttribute('aria-expanded','false');
 const form=node('form','','store-report');form.hidden=true;
 const reason=node('select','');
 const options=[['','اختر السبب','Select a reason'],['delivery','الطلب ما وصل','Order not received'],['payment','طلب دفع مشبوه','Suspicious payment request'],
  ['counterfeit','منتج مقلّد','Counterfeit item'],['impersonation','انتحال هوية متجر','Store impersonation'],['returns','مشكلة في الاسترجاع','Refund issue']];
 for(const [value,arabic,en] of options)reason.add(new Option(ar?arabic:en,value));
 reason.required=true;reason.setAttribute('aria-label',ar?'سبب البلاغ':'Report reason');
 const send=node('button',ar?'إرسال البلاغ':'Submit report');send.type='submit';
 const status=node('p','','report-status');status.setAttribute('role','status');
 form.append(reason,node('small',ar?'نرسل عنوان الموقع والسبب فقط لفايندزيا للمراجعة.':'Only the domain and reason are submitted to Findzia for review.'),send);
 toggle.onclick=()=>{
  form.hidden=!form.hidden;toggle.setAttribute('aria-expanded',String(!form.hidden));
  if(!form.hidden){reason.focus({preventScroll:true});dialog.scrollTop=dialog.scrollHeight}
 };
 form.onsubmit=async e=>{
  e.preventDefault();
  if(!reason.value||send.disabled)return;
  send.disabled=reason.disabled=toggle.disabled=true;status.textContent=ar?'جارٍ الإرسال…':'Sending…';
  try{
   const response=await fetch(api+'/discover/report?'+new URLSearchParams({host,reason:reason.value}),{
    method:'POST',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)
   });
   if(!response.ok||!(await response.json()).received)throw Error('report');
   form.hidden=toggle.hidden=true;
   status.textContent=ar?'وصلنا بلاغك للمراجعة. شكراً لك.':'Report received for review. Thank you.';
  }catch{
   send.disabled=reason.disabled=toggle.disabled=false;
   status.textContent=ar?'تعذّر إرسال البلاغ. حدّث النتائج وحاول مرة ثانية.':'Could not submit. Refresh results and try again.';
  }
  dialog.scrollTop=dialog.scrollHeight;
 };
 dialog.append(toggle,form,status);
 document.body.append(dialog);dialog.showModal();
}

let context,view,version=0,requestTimer,controller;
function show(lang,country,currency,prefill){
 const area=$('discover');
 if(context===lang+country)return view;
 context=lang+country;
 const ar=lang==='ar',name=entry=>ar?entry.ar:entry.en;
 const button=(text,css,fn)=>{
  const b=node('button',text,css);b.type='button';b.onclick=fn;return b;
 };
 const head=node('div','','discover-heading');
 const heading=node('h2',ar?'نتائج البحث':'Search results');
 heading.tabIndex=-1;
 const input=$('market-query');
 let currentPath=[],order=new Map(),term='',scope='all';
 const prompt=()=>{
  const last=currentPath.at(-1);
  const pair=currentPath.slice(-2).map(name).join(' · ');
  const place=pair.length<=20?pair:last&&name(last).length<=20?name(last):'';
  const hint=place?(ar?'ابحث في ':'Search in ')+place:(ar?'ابحث مجانًا في السوق':'Search Marketplace for free');
  input.placeholder=hint;input.setAttribute('aria-label',hint);
 };
 const picks=new Map();
 const rank=key=>order.get(key)??Infinity;
 const reset=button(ar?'كل الأقسام':'All categories','discover-reset',()=>{input.value='';term='';select([]);input.form.requestSubmit()});
 const widen=button(ar?'ابحث في كل السوق':'Search all Marketplace','discover-wide',()=>select([]));
 head.append(heading,reset,widen);
 const rail=node('div','','discover-topics'),cards=node('div','','discover-results');
 rail.setAttribute('role','group');
 rail.setAttribute('aria-label',ar?'الأقسام':'Categories');
 const panel=node('div','','discover-panel'),trail=node('nav','','discover-trail'),groups=node('div','','discover-branches');
 const chosen=node('div','','discover-picked'),fields=node('div','','discover-fields');
 trail.setAttribute('aria-label',ar?'مسار التصنيف':'Category path');
 panel.append(trail,chosen,fields,groups);
 area.replaceChildren(head,rail,panel,cards);
 const roots=Object.entries(departments).map(([id,entry])=>({...entry,id}));
 function drawRoots(){
  rail.replaceChildren();
  const priority=root=>Math.min(...(root.members||[root.id]).map(rank));
  const sorted=[...roots].sort((a,b)=>priority(a)-priority(b));
  for(const root of sorted){
   const b=button('','',()=>select([root]));
   const [outline,detail]=icons[root.icon||root.id];
   b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+outline+'"/><path class="icon-detail" d="'+detail+'"/></svg>';
   b.append(node('span',name(root)));rail.append(b);
  }
 }
 function branch(path,activeField){
  const current=path.at(-1);
  trail.replaceChildren();groups.replaceChildren();fields.replaceChildren();chosen.replaceChildren();
  const route=current.route;
  const collapse=path.length>3;
  const middle=[];
  path.forEach((entry,i)=>{
   if(collapse&&i===1){
    const more=button('…','discover-ancestors',()=>{
     for(const el of middle)el.hidden=false;
     more.remove();
     middle.find(el=>el.tagName==='BUTTON').focus({preventScroll:true});
    });
    more.setAttribute('aria-label',ar?'عرض المسار الكامل':'Show full category path');
    trail.append(more);
   }
   const hidden=collapse&&i>0&&i<path.length-2;
   function crumb(el){
    if(hidden){el.hidden=true;middle.push(el)}
    trail.append(el);
   }
   if(i)crumb(node('span',ar?'‹':'›','discover-sep'));
   if(i===path.length-1){
    const label=node('strong',name(entry));label.setAttribute('aria-current','page');trail.append(label);
   }else crumb(button(name(entry),'',()=>select(path.slice(0,i+1))));
  });
  if(current.children){
   const entries=Object.entries(current.children);
   entries.sort(([,a],[,b])=>rank(a.topic)-rank(b.topic));
   const limit=current.members?12:6;
   for(const [id,item] of entries){
    const b=button(name(item),'',()=>select([...path,{...item,id}]));
    const next=node('span',ar?'‹':'›','discover-sep');next.setAttribute('aria-hidden','true');b.append(next);
    b.hidden=groups.childElementCount>=limit;
    groups.append(b);
   }
   if(entries.length>limit){
    const children=[...groups.children].slice(limit);
    const toggle=button('','discover-expand',()=>expand(toggle.getAttribute('aria-expanded')!=='true'));
    function expand(open){
     for(const child of children)child.hidden=!open;
     toggle.setAttribute('aria-expanded',String(open));
     toggle.textContent=open?(ar?'عرض أقل':'Show less'):(ar?'عرض الكل':'Show all')+' ('+entries.length+')';
    }
    expand(false);groups.append(toggle);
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
 function select(path,keep=false,field,submitted=false){
  const seq=++version;
  clearTimeout(requestTimer);controller?.abort();
  if(!keep)picks.clear();
  if(!keep&&(!path.length||path[0]!==currentPath[0]))scope='all';
  currentPath=path;
  const current=path.at(-1);
  const topic=current?.topic||'';
  const filters=Array.from(picks,([key,id])=>key+':'+id).join(',');
  const label=[ar?path.slice(-2).map(name).join(' '):current?.query,...Array.from(picks,([key,id])=>name(facets[key].values[id])),term].filter(Boolean).join(' ');
  const active=!!(current||term);
  prompt();
  area.toggleAttribute('data-refining',active);
  rail.hidden=active;panel.hidden=!current;widen.hidden=!(term&&current);
  head.hidden=!active;
  heading.hidden=!!current;
  if(current)branch(path,field);
  else if(!term)drawRoots();
  cards.replaceChildren();
  if(!initial&&!submitted){
   const focus=current?trail.lastElementChild:term?heading:$('market-title');
   focus.tabIndex=-1;focus.focus({preventScroll:true});
   if(current)head.scrollIntoView({block:'start'});
   else $('market').scrollTop=0;
  }
  if(active){
   controller=new AbortController();
   const query=[term,current?.query,...Array.from(picks,([key,id])=>facets[key].values[id].en)].filter(Boolean).join(' ').slice(0,100);
   // A display-only department uses free-text discovery until a catalog branch is selected.
   const text=current&&!topic?query:term;
   cards.append(node('div',ar?'جاري البحث…':'Searching…','discover-state'));
   requestTimer=setTimeout(()=>results(seq,topic,label,filters,query,text),submitted?0:current?.children?650:360);
  }
 }
 let initial=true;
 select([]);initial=false;
 view={
  search(value){
   prompt();
   if(value===term)return;
   term=value;
   if(!term&&!currentPath.length)scope='all';
   select(currentPath,true,fields.querySelector('[aria-pressed=true]')?.dataset.field,true);
  },
  suggest(text){
   const norm=v=>v.toLowerCase().replace(/[أإآ]/g,'ا').replace(/[ً-ْـ]/g,'').replace(/ة/g,'ه')
    .replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632));
   const word=norm(text),matches=[];
   if(word.length<2)return matches;
   function visit(children,path){
    for(const [id,item] of Object.entries(children)){
     const next=[...path,{id,...item}];
     const labels=[norm(item.ar),norm(item.en)];
     if(labels.some(v=>v.includes(word))||norm(item.query).includes(word)){
      matches.push({path:next,score:labels.includes(word)?0:labels.some(v=>v.includes(word))?1:2});
     }
     if(item.children)visit(item.children,next);
    }
   }
   const children=currentPath.at(-1)?.children;
   if(!currentPath.length||children)visit(children||departments,currentPath);
   const unique=new Map();
   for(const {path} of matches.sort((a,b)=>a.score-b.score||a.path.length-b.path.length)){
    const key=norm(path.at(-1).query);
    if(!unique.has(key))unique.set(key,path);
    if(unique.size===4)break;
   }
   return [...unique.values()].map(path=>({
    text:(path.length>4?[name(path[0]),'…',...path.slice(-2).map(name)]:path.map(name)).join(ar?' ‹ ':' › '),open(){term='';select(path)}
   }));
  },
  order(keys){
   order=new Map(keys.map((key,i)=>[key,i]));
   if(!term&&!currentPath.length&&!rail.contains(document.activeElement))drawRoots();
  },
  close(){
   if(currentPath.length||term){term='';initial=true;select([]);initial=false;}
  }
 };
 // Each request gets its own results, pager and selection. A tab switch only
 // changes visibility, never the set of offers or the provider query.
 function results(seq,topic,label,filters,query,text){
  const signal=controller.signal,seen=new Set();
  const tabs=node('div','','discover-scopes');
  tabs.setAttribute('role','group');
  tabs.setAttribute('aria-label',ar?'مصدر العروض':'Offer source');
  const status=node('div','','discover-state');
  status.setAttribute('role','status');
  const notice=node('div','','discover-state');
  let selected=scope;
  function section(title,scope,description=''){
   const wrap=node('section','','discover-section'),grid=node('div','','discover-cards');
   const h=node('h3',title);
   wrap.append(h);
   if(description)wrap.append(node('p',description));
   wrap.hidden=true;wrap.append(grid);
   return {wrap,grid,scope};
  }
  const ads=section(ar?'إعلانات فايندزيا':'Findzia listings','local');
  const local=section(ar?'متاجر محلية':'Local stores','local');
  const global=section(ar?'من حول العالم':'International stores','global');
  const other=section(ar?'متاجر أخرى':'Other stores','unknown',
   ar?'ما تأكدنا من بلد هالمتاجر.':'Store location unconfirmed.');
  const sections=[ads,local,global,other];
  const pager=()=>button(ar?'عرض المزيد':'Show more','discover-more');
  const adsMore=pager(),more=pager();
  ads.wrap.append(adsMore);
  const adError=node('div','','discover-state'),shopError=node('div','','discover-state');
  let loadingAds=true,loadingShops=true,hasMore=false;
  function update(){
   let total=0,visible=0;
   for(const {wrap,grid,scope} of sections){
    total+=grid.childElementCount;
    wrap.hidden=!grid.childElementCount||(selected!=='all'&&scope!==selected);
    if(!wrap.hidden)visible+=grid.childElementCount;
   }
   adError.hidden=selected==='global';
   tabs.hidden=!total;
   more.hidden=!hasMore;
   status.replaceChildren();notice.replaceChildren();
   const pending=loadingShops||(loadingAds&&selected!=='global');
   if(visible)return;
   if(pending){status.textContent=ar?'جاري البحث…':'Searching…';return}
   if(total){
    status.textContent=selected==='local'?(ar?'ما لقينا عروض محلية ضمن هالنتائج.':'No local offers in these results.'):
     (ar?'ما لقينا عروض عالمية مؤكدة ضمن هالنتائج.':'No confirmed international offers in these results.');
    notice.append(button(ar?'عرض كل النتائج':'Show all results','',()=>choose('all',true)));
   }else if(!shopError.childElementCount&&!hasMore){
    status.textContent=ar?'ما لقينا نتائج مطابقة.':'No matching results.';
    if(picks.size)notice.append(button(ar?'وسّع البحث':'Broaden search','',()=>{
     picks.delete(Array.from(picks.keys()).pop());select(currentPath,true);
    }));
    else if(term&&currentPath.length)notice.append(button(ar?'ابحث في كل السوق':'Search all Marketplace','',()=>select([])));
    else notice.append(button(ar?'جرّب بحث ثاني':'Try another search','',()=>{input.focus();input.select()}));
   }
  }
  function choose(value,focus=false){
   scope=selected=value;
   for(const b of tabs.children){
    b.setAttribute('aria-pressed',String(b.dataset.scope===scope));
    if(focus&&b.dataset.scope===scope)b.focus();
   }
   update();
  }
  for(const [id,text] of [['all',ar?'الكل':'All'],['local',ar?'محلي':'Local'],['global',ar?'عالمي':'Global']]){
   const b=button(text,'',()=>choose(id));b.dataset.scope=id;tabs.append(b);
  }
  cards.replaceChildren(tabs,status,notice,adError,...sections.map(s=>s.wrap),shopError,more);
  adsMore.hidden=true;
  choose(scope);
  function retry(box,fn,message){
   box.replaceChildren(node('span',message),button(ar?'حاول مرة ثانية':'Try again','',fn));
  }
  async function request(path,params){
   const ctl=new AbortController(),cancel=()=>ctl.abort();
   signal.addEventListener('abort',cancel,{once:true});
   const timeout=setTimeout(cancel,12000);
   try{
    const response=await fetch(api+path+'?'+new URLSearchParams(params),{
     cache:'no-store',credentials:'omit',signal:ctl.signal
    });
    if(!response.ok)throw Error('market');
    const data=await response.json();
    if(!Array.isArray(data.items))throw Error('market');
    if(data.retry){
     const error=Error('market');
     error.wait=Number(data.retry_after)||0;
     throw error;
    }
    return data;
   }finally{
    signal.removeEventListener('abort',cancel);
    clearTimeout(timeout);
   }
  }
  function reveal(first){
   if(!first||!first.getClientRects().length)return;
   first.focus({preventScroll:true});first.scrollIntoView({block:'nearest'});
  }
  async function listings(cursor=''){
   loadingAds=true;adError.replaceChildren();adsMore.disabled=true;
   try{
    const data=await request('/browse',{country,lang,q:query,photo_products:true,cursor});
    if(seq!==version)return;
    let first;
    for(const ad of data.items){
     if(ad.kind!=='product'||!ad.has_photo)continue;
     const id=encodeURIComponent(ad.id);
     const a=offerCard({...ad,merchant:ad.area||'Findzia',url:'https://findzia.com/listing?from=market&id='+id,
      image:api+'/'+id+'/photo?small=true'},lang,seen,currency,true);
     if(a){ads.grid.append(a);first??=a}
    }
    adsMore.hidden=!data.next||cursor===data.next;
    adsMore.textContent=ar?'المزيد من الإعلانات':'More listings';
    adsMore.onclick=()=>listings(data.next);
    if(cursor)reveal(first);
   }catch{
    if(seq!==version)return;
    adsMore.hidden=true;
    retry(adError,()=>listings(cursor),ar?'تعذّر تحميل إعلانات فايندزيا.':'Could not load Findzia listings.');
   }finally{
    if(seq===version){loadingAds=false;adsMore.disabled=false;update()}
   }
  }
  async function stores(cursor='',retried=false){
   loadingShops=true;shopError.replaceChildren();more.disabled=true;
   more.textContent=ar?'جاري التحميل…':'Loading…';
   try{
    const data=await request('/discover',{country,lang,topic,filters,cursor,q:text});
    if(seq!==version)return;
    let first;
    for(const item of data.items){
     const group=item.scope==='local'?local:item.scope==='global'?global:other;
     const a=offerCard(item,lang,seen,currency);
     if(a){
      group.grid.append(storeCard(a,item,data.checks,lang));
      if(selected==='all'||group.scope===selected)first??=a;
     }
    }
    hasMore=!!data.cursor&&data.cursor!==cursor;
    more.textContent=ar?'عرض المزيد':'Show more';
    more.onclick=()=>stores(data.cursor);
    loadingShops=false;update();
    if(cursor)reveal(first);
   }catch(error){
    if(seq!==version||signal.aborted)return;
    hasMore=false;loadingShops=false;
    const wait=error.wait;
    if(wait>0&&wait<=15&&!retried){
     shopError.textContent=ar?'بنحدّث عروض المتاجر تلقائيًا خلال '+wait+' ثوانٍ.':'Store offers will refresh automatically in '+wait+'s.';
     const timer=setTimeout(()=>{
      if(seq===version&&!signal.aborted)void stores(cursor,true);
     },wait*1000+200+Math.random()*500);
     signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
    }else{
     const message=wait>0?(ar?'عروض المتاجر مشغولة مؤقتًا.':'Store offers are temporarily busy.'):
      (ar?'تعذّر تحميل عروض المتاجر.':'Could not load store offers.');
     retry(shopError,()=>stores(cursor),message);
    }
    if(picks.size&&!cursor)shopError.append(button(ar?'وسّع البحث':'Broaden search','',()=>{
     picks.delete(Array.from(picks.keys()).pop());select(currentPath,true);
    }));
    update();
   }finally{more.disabled=false}
  }
  void listings();
  void stores();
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
