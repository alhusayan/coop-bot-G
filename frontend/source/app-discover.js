(()=>{
'use strict';
const api='https://api.findzia.com/api/listings';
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
 // Keep the home grid in the same order from first paint through navigation.
 const order=['fashion','beauty','sports','electronics','home','kitchen',
  'appliances','outdoors','garden','auto','gaming','toys','baby','grocery','wellness',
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
// Copy on the offer itself follows the language picker, independent of the selected country.
const cardCopy={
 ar:['جديد','مستعمل','دولي · تأكّد من الشحن','سعر منخفض بشكل غير معتاد','رابط عمولة','تقريبًا','الإبلاغ عن المتجر','خدمة'],
 en:['New','Used','International · Check delivery','Unusually low price','Affiliate link','Approximately','Report store','Service'],
 fr:['Neuf','Occasion','International · Vérifier la livraison','Prix anormalement bas','Lien affilié','Environ','Signaler la boutique','Service'],
 de:['Neu','Gebraucht','International · Versand prüfen','Ungewöhnlich niedriger Preis','Affiliate-Link','Ungefähr','Shop melden','Dienstleistung'],
 es:['Nuevo','Usado','Internacional · Comprueba el envío','Precio inusualmente bajo','Enlace de afiliado','Aproximadamente','Reportar tienda','Servicio'],
 it:['Nuovo','Usato','Internazionale · Verifica la spedizione','Prezzo insolitamente basso','Link di affiliazione','Circa','Segnala negozio','Servizio'],
 pt:['Novo','Usado','Internacional · Verificar envio','Preço muito abaixo do normal','Link de afiliado','Cerca de','Denunciar loja','Serviço'],
 tr:['Yeni','İkinci el','Yurt dışı · Teslimatı kontrol edin','Olağan dışı düşük fiyat','Satış ortaklığı bağlantısı','Yaklaşık','Mağazayı bildir','Hizmet'],
 ru:['Новый','Б/у','Из-за рубежа · Проверьте доставку','Необычно низкая цена','Партнёрская ссылка','Примерно','Пожаловаться на магазин','Услуга'],
 zh:['全新','二手','海外商品 · 请确认配送范围','价格异常低','推广链接','约','举报店铺','服务'],
 ja:['新品','中古','海外発送 · 配送先を確認','極端に安い価格','アフィリエイトリンク','約','店舗を報告','サービス'],
 ko:['새 상품','중고','해외 상품 · 배송 확인','비정상적으로 낮은 가격','제휴 링크','약','판매처 신고','서비스'],
 hi:['नया','इस्तेमाल किया हुआ','विदेश से · डिलीवरी जाँचें','असामान्य रूप से कम कीमत','एफ़िलिएट लिंक','लगभग','स्टोर की शिकायत करें','सेवा'],
 ur:['نیا','استعمال شدہ','بیرون ملک سے · ترسیل چیک کریں','غیر معمولی کم قیمت','افیلی ایٹ لنک','تقریباً','اسٹور کی رپورٹ کریں','سروس'],
 id:['Baru','Bekas','Luar negeri · Cek pengiriman','Harga sangat rendah','Tautan afiliasi','Sekitar','Laporkan toko','Jasa'],
 ms:['Baharu','Terpakai','Luar negara · Semak penghantaran','Harga luar biasa rendah','Pautan afiliasi','Kira-kira','Laporkan kedai','Perkhidmatan'],
 nl:['Nieuw','Tweedehands','Internationaal · Bekijk bezorging','Ongewoon lage prijs','Affiliatelink','Ongeveer','Winkel melden','Dienst']
};
function cardLabels(lang){
 const [fresh,used,international,low,affiliate,approx,report,service]=cardCopy[lang]||cardCopy.en;
 return {fresh,used,international,low,affiliate,approx,report,service};
}
// Shopper-initiated navigation only. Keep external searches outside the offer grid.
const searchStore={
 ar:'ابحث في %',en:'Search %',fr:'Rechercher sur %',de:'Auf % suchen',es:'Buscar en %',
 it:'Cerca su %',pt:'Pesquisar na %',tr:"% üzerinde ara",ru:'Искать на %',zh:'在 % 搜索',
 ja:'% で検索',ko:'%에서 검색',hi:'% पर खोजें',ur:'% پر تلاش کریں',
 id:'Cari di %',ms:'Cari di %',nl:'Zoeken op %'
};
const otherStores={
 ar:'ابحث في متاجر أخرى',en:'Search other stores',fr:'Rechercher sur d’autres sites',
 de:'In anderen Shops suchen',es:'Buscar en otras tiendas',it:'Cerca in altri negozi',
 pt:'Buscar em outras lojas',tr:'Diğer mağazalarda ara',ru:'Поиск в других магазинах',
 zh:'在其他商店搜索',ja:'他のストアで検索',ko:'다른 스토어에서 검색',hi:'दूसरे स्टोर में खोजें',
 ur:'دوسرے اسٹورز میں تلاش کریں',id:'Cari di toko lain',ms:'Cari di kedai lain',nl:'Zoek in andere winkels'
};
function amazonLink(info,lang){
 if(!info||typeof info.url!=='string'||!/^https:\/\/www\.amazon\.(?:com|co\.uk|ca|com\.mx|com\.br|sa|ae|eg|it|es|fr|de|nl|in|com\.tr|com\.au|co\.jp|sg)\/s\?k=[^&#\s]+$/.test(info.url))return;
 const store=new URL(info.url).hostname.replace('www.amazon.','Amazon.');
 return storeSearchLink(info,lang,store,'discover-amazon');
}
function etsyLink(info,lang){
 if(!info||typeof info.url!=='string'||!/^https:\/\/www\.etsy\.com\/search\?q=[a-zA-Z0-9._~%+-]+$/.test(info.url))return;
 return storeSearchLink(info,lang,'Etsy','discover-etsy');
}
function storeSearchLink(info,lang,store,cls){
 const a=node('a','',cls);
 a.href=info.url;a.target='_blank';a.rel='noopener noreferrer';
 a.setAttribute('aria-label',(searchStore[lang]||searchStore.en).replace('%','\u2066'+store+'\u2069'));
 const name=node('bdi',store);name.dir='ltr';
 if(cls==='discover-amazon'){
  name.textContent='Amazon';
  name.append(node('span',store.slice('Amazon'.length),'market-store-domain'));
 }
 a.append(name);
 a.insertAdjacentHTML('beforeend','<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 15 15 5M5.5 5H15v9.5"/></svg>');
 return a;
}
function shippingHint(lang,country){
 // A reminder about the selected destination, not a delivery promise.
 const hints={ar:'تأكّد من توفّر الشحن إلى %',en:'Check shipping to %',fr:'Vérifier la livraison (%)',
  de:'Versand prüfen (%)',es:'Comprueba el envío a %',it:'Verifica la spedizione (%)',
  pt:'Confira a entrega (%)',tr:'Teslimatı kontrol edin (%)',ru:'Проверьте доставку (%)',
  zh:'请确认能否配送至%',ja:'配送先を確認（%）',ko:'배송 가능 여부 확인 (%)',hi:'% में डिलीवरी जाँचें',
  ur:'% میں ڈیلیوری چیک کریں',id:'Periksa pengiriman ke %',ms:'Semak penghantaran ke %',nl:'Controleer levering (%)'};
 if(hints[lang]&&/^[a-z]{2}$/i.test(country)){
  try{
   const region=new Intl.DisplayNames([lang],{type:'region'}).of(country.toUpperCase());
   if(region)return hints[lang].replace('%',region);
  }catch{}
 }
 return cardLabels(lang).international;
}
function storeSearchSection(data,lang,country){
 const amazon=amazonLink(data.amazon_search,lang),etsy=etsyLink(data.etsy_search,lang);
 if(!amazon&&!etsy)return;
 const heading=otherStores[lang]||otherStores.en;
 const section=node('nav','','market-search-links');
 section.setAttribute('aria-label',heading);
 const row=node('div','','market-search-stores');
 row.append(...[amazon,etsy].filter(Boolean));
 section.append(node('div',heading,'market-search-heading'),row);
 if(amazon&&data.amazon_search.international){
  const note=node('small',shippingHint(lang,country));
  note.id='market-shipping-note';
  for(const link of row.children)link.setAttribute('aria-describedby',note.id);
  section.append(note);
 }
 return section;
}
// Give comparable offers a turn near the top without changing provider pages.
// Back uses this tab's snapshot. Fresh category visits also consult a short-lived
// shared history of numeric fingerprints. Never persist typed searches across tabs.
const categoryKey='findzia.market.categoryRows.v1';
const leadVisits=24, maxFeeds=36;
const exposureKey='findzia.market.rows.v1';
function fingerprint(value){
 let hash=2166136261;
 for(let i=0;i<value.length;i++)hash=Math.imul(hash^value.charCodeAt(i),16777619);
 return hash>>>0;
}
function loadHistory(shared){
 const history=new Map();
 try{
  const store=shared?localStorage:sessionStorage;
  const saved=JSON.parse(store.getItem(shared?categoryKey:exposureKey));
  if(Array.isArray(saved))for(const record of saved.slice(-maxFeeds)){
   if(!Array.isArray(record))continue;
   const [key,rows,time]=record;
   if(shared&&(!Number.isFinite(time)||time<Date.now()-86400000))continue;
   // Older visits have just a product ID. New category visits also record a photo ID.
   const valid=value=>Number.isInteger(value)||(Array.isArray(value)&&value.length===2&&value.every(Number.isInteger));
   if(Number.isInteger(key)&&Array.isArray(rows)&&rows.length<=leadVisits&&
      rows.every(row=>Array.isArray(row)&&row.length<=6&&row.every(valid))){
    history.set(key,{rows,time});
   }
  }
 }catch{}
 return history;
}
function remember(history,key,rows,shared){
 history.delete(key);
 history.set(key,{rows,time:Date.now()});
 if(history.size>maxFeeds)history.delete(history.keys().next().value);
 try{
  const store=shared?localStorage:sessionStorage;
  store.setItem(shared?categoryKey:exposureKey,JSON.stringify([...history].map(([k,v])=>[k,v.rows,v.time])));
 }catch{}
}
const recentRows=loadHistory(false);
function words(value){
 return String(value||'').normalize('NFKC').toLowerCase().replace(/[أإآ]/g,'ا').replace(/[ً-ْـ]/g,'')
  .replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632)).match(/[\p{L}\p{N}]+/gu)||[];
}
function matchLevel(item,queries){
 if(!queries.length)return 0;
 let level=0;
 for(const text of [item.title,item.display_title]){
  if(!text)continue;
  const tokens=words(text),title=tokens.join(' ');
  for(const query of queries){
   if(title===query.join(' '))return 3;
   const hits=query.filter(word=>tokens.includes(word)).length;
   level=Math.max(level,hits===query.length?2:hits?1:0);
  }
 }
 return level;
}
function photoId(image){
 if(!image)return null;
 try{
  const url=new URL(image);
  for(const key of ['width','height','w','h','quality','v','format'])url.searchParams.delete(key);
  url.searchParams.sort();
  return fingerprint(url.origin+url.pathname+url.search);
 }catch{return null}
}
function rankFirstPage(rows,scope,terms,restore){
 if(!rows.length)return rows;
 const queries=terms.map(words).filter(q=>q.length);
 const key=fingerprint(JSON.stringify(scope));
 const category=!!scope[1]&&!terms.some(Boolean);
 const shared=category&&!restore?loadHistory(true):null;
 const past=shared?.get(key)?.rows||recentRows.get(key)?.rows||[];
 const product=value=>Array.isArray(value)?value[0]:value;
 const leaders=new Map(),photos=new Map(),shown=new Map();
 past.forEach((batch,age)=>batch.forEach((value,slot)=>{
  const id=product(value);
  if(!shown.has(id))shown.set(id,age);
  if(slot>=2)return;
  if(!leaders.has(id))leaders.set(id,age);
  if(Array.isArray(value)&&!photos.has(value[1]))photos.set(value[1],age);
 }));
 const limit=category?leadVisits*2:16;
 const pool=rows.slice(0,limit).map((row,index)=>{
  const {item}=row;
  const source=item.merchant||item.market_path||item.category_en||'';
  const id=fingerprint(String(row.key));
  const photo=category?photoId(item.image):null;
  const leadAge=leaders.get(id)??leadVisits;
  const age=shown.get(id)??leadVisits;
  if(photo!==null)photos.set(photo,Math.min(leadAge,photos.get(photo)??leadVisits));
  const score=index+Math.random()*5;
  return {row,id,photo,score,leadAge,age,source,level:matchLevel(item,queries),headline:words(item.title).slice(0,3).join(' ')};
 });
 const chosen=[];
 const repeated=entry=>entry.photo!==null&&chosen.some(other=>other.photo===entry.photo);
 const visualAge=entry=>photos.get(entry.photo)??entry.leadAge;
 while(pool.length&&chosen.length<6){
  const previous=chosen.at(-1);
  const cost=entry=>{
   if(restore&&past.length){
    const saved=past[0].findIndex(value=>product(value)===entry.id);
    return saved<0?1000:saved;
   }
   let value=entry.score;
   // When a small pool cycles back to the same pair, alternate their positions.
   if(!chosen.length&&product(past[entry.leadAge]?.[0])===entry.id)value+=limit+5;
   if(entry.source&&entry.source===previous?.source)value+=6;
   if(entry.headline&&entry.headline===previous?.headline)value+=5;
   return value;
  };
  const best=pool.reduce((a,b)=>{
   if(!(restore&&past.length)){
    if(a.level!==b.level)return a.level>b.level?a:b;
    // Sellers can reuse the same photo for several distinct offers. Keep every price.
    if(repeated(a)!==repeated(b))return repeated(a)?b:a;
    if(chosen.length<2&&visualAge(a)!==visualAge(b))return visualAge(a)>visualAge(b)?a:b;
    if(chosen.length<2&&a.leadAge!==b.leadAge)return a.leadAge>b.leadAge?a:b;
    if(a.age!==b.age)return a.age>b.age?a:b;
   }
   return cost(a)<=cost(b)?a:b;
  });
  chosen.push(best);pool.splice(pool.indexOf(best),1);
 }
 if(!restore||!past.length){
  const batch=chosen.map(({id,photo})=>photo===null?id:[id,photo]);
  const next=[batch,...past.slice(0,leadVisits-1)];
  remember(recentRows,key,next,false);
  if(shared)remember(shared,key,next,true);
 }
 return [...chosen,...pool].map(entry=>entry.row).concat(rows.slice(limit));
}
// Parse our single-line SSE messages across arbitrary network and UTF-8 boundaries.
// The first event is the usual page. Later events only update its title nodes.
async function readStoreEvents(response,draw){
 const reader=response.body.getReader(),decoder=new TextDecoder();
 let pending='',apply;
 try{
  for(;;){
   const {value,done}=await reader.read();
   pending+=decoder.decode(value,{stream:!done});
   let end;
   while((end=pending.indexOf('\n'))>=0){
    const line=pending.slice(0,end);
    pending=pending.slice(end+1);
    if(!line.startsWith('data: '))continue;
    const data=JSON.parse(line.slice(6));
    if(!apply){
     if(!Array.isArray(data.items))throw Error('market');
     apply=draw(data);
     if(!apply)return;
    }else if(Array.isArray(data.titles))apply(data.titles);
   }
   if(done)break;
  }
  if(!apply)throw Error('market');
 }finally{
  reader.releaseLock();
 }
}
const offerKeys=new WeakMap();
function offerCard(item,lang,seen,currency,listing=false,previewOnly=false){
   const labels=cardLabels(lang),price=Number(item.price);
   if(!/^https:\/\//i.test(item.url)||!/^https:\/\//i.test(item.image)||!(price>0)||!Number.isFinite(price)||!/^[A-Z]{3}$/.test(item.currency))return null;
   let key;
   try{
    const url=new URL(item.url);
    // Deduplicate tracking links without changing the actual merchant URLs.
    for(const k of [...url.searchParams.keys()])if(/^(utm_|_gsid$|fbclid$|gclid$|srsltid$)/i.test(k))url.searchParams.delete(k);
    url.searchParams.sort();
    key=url.origin+url.pathname+url.search;
    if(!listing&&item.partner_id)key='partner:'+item.partner_id;
    // eBay may change tracking parameters or the title slug between pages.
    // Keep the original destination, but display each listing only once.
    if(!listing&&item.merchant==='eBay'&&['www.ebay.com','ebay.com'].includes(url.hostname)){
     const match=url.pathname.match(/^\/itm\/(?:[^/]+\/)?(\d+)\/?$/);
     if(match)key='ebay:'+match[1];
    }
   }catch{return null}
   if(seen.has(key))return null;
   seen.add(key);
   const a=node('a','');a.href=item.url;if(!listing){a.target='_blank';a.rel='noopener noreferrer'}
   offerKeys.set(a,key);
   a.dataset.storeAmount=String(price);a.dataset.storeCurrency=item.currency;
   if(item.partner_id)a.rel+=' sponsored';
   if(!listing){
    if(Array.isArray(item.images))a.dataset.offerImages=JSON.stringify(item.images);
    if(item.album_key)a.dataset.albumKey=item.album_key;
   }
   const image=new Image();image.loading='lazy';image.decoding='async';image.alt='';image.referrerPolicy='no-referrer';image.src=item.image;
   const title=node('strong',item.display_title||item.title);title.lang=lang;title.dir=['ar','ur'].includes(lang)?'rtl':'ltr';
   if(item.display_title)title.title=item.title;
   const shop=node('small',item.merchant+(listing?'':' ↗︎'));shop.dir='auto';
   shop.className='discover-merchant';
   if(!listing&&item.scope==='local'&&item.local_basis&&['KW','SA'].includes(item.local_country)){
    let region=item.local_country;
    try{region=new Intl.DisplayNames([lang],{type:'region'}).of(region)||region}catch{}
    const prefix=item.local_basis==='shopify_ships_from'?(lang==='ar'?'بلد المتجر':'Merchant origin'):
     item.local_basis==='ebay_item_location'?(lang==='ar'?'موقع السلعة':'Item location'):(lang==='ar'?'يُشحن من':'Ships from');
    const flag=node('span',item.local_country==='KW'?'🇰🇼':'🇸🇦');
    flag.setAttribute('role','img');
    flag.title=prefix+' · '+region;
    flag.setAttribute('aria-label',flag.title);
    shop.prepend(flag,' ');
   }
   const money=(amount,code)=>new Intl.NumberFormat(lang,{style:'currency',currency:code,minimumFractionDigits:0}).format(amount);
   const original=node('bdi',money(price,item.currency));
   const prices=node('div','','discover-price');prices.append(original);
   a.append(image,prices);
   if(item.price_time){
    original.prepend(labels.fresh+' ');
    if(item.used_price)a.append(node('small',labels.used+' '+money(item.used_price,item.currency)));
    const stamp=node('small',item.price_time);stamp.dir='ltr';a.append(stamp);
    if(item.export_market)a.append(node('small',labels.international));
   }
   if(!listing&&item.price_check)a.append(node('span',labels.low,'price-alert'));
   a.append(title);
   a.append(shop);
   if(listing&&(item.published||item.offer_until))a.append(node('small',listingDates(item,lang,true)));
   if(currency&&item.currency!==currency&&!item.price_time){
    // Keep the numeric amounts for the preview, independent of the card's locale.
    original.dataset.amount=price;
    original.dataset.currency=item.currency;
    displayRates().then(rates=>{
     const value=price*rates[currency]/rates[item.currency];
     if(!(value>0)||!Number.isFinite(value)||(!a.isConnected&&!previewOnly))return;
     const estimate=node('bdi','≈ '+money(value,currency));
     estimate.dataset.amount=value;
     estimate.dataset.currency=currency;
     estimate.setAttribute('aria-label',labels.approx+' '+money(value,currency));
     original.className='discover-original';
     prices.prepend(estimate);
     prices.dispatchEvent(new Event('offerconversion'));
    });
   }
   return a;
}
// Reporting stays separate from the link that opens the offer.
function storeCard(link,lang){
 const host=new URL(link.href).hostname.replace(/\.$/,'');
 const card=node('div','','market-offer');
 const report=node('button','','store-actions');
 report.type='button';
 report.setAttribute('aria-haspopup','dialog');
 report.setAttribute('aria-label',cardLabels(lang).report+' · '+host);
 report.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
 report.onclick=()=>storeReport(host,lang);
 card.append(link,report);
 return card;
}
function storeReport(host,lang){
 const ar=lang==='ar';
 const dialog=node('dialog','','report-dialog');
 dialog.dir=ar?'rtl':'ltr';
 dialog.setAttribute('aria-labelledby','store-report-title');
 const heading=node('h2',ar?'الإبلاغ عن المتجر':'Report store');
 heading.id='store-report-title';
 const close=node('button','×','store-close');close.type='button';
 close.setAttribute('aria-label',ar?'إغلاق':'Close');
 close.onclick=()=>dialog.close();
 dialog.onclose=()=>dialog.remove();
 dialog.onclick=e=>{if(e.target===dialog){
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
 }};
 const header=node('div','','report-header');header.append(heading,close);
 const domain=node('bdi',host);domain.dir='ltr';
 dialog.append(header,domain);
 const form=node('form','','store-report');
 const reason=node('select','');
 const options=[['','اختر السبب','Select a reason'],['delivery','الطلب ما وصل','Order not received'],['payment','طلب دفع مشبوه','Suspicious payment request'],
  ['counterfeit','منتج مقلّد','Counterfeit item'],['impersonation','انتحال هوية متجر','Store impersonation'],['returns','مشكلة في الاسترجاع','Refund issue']];
 for(const [value,arabic,en] of options)reason.add(new Option(ar?arabic:en,value));
 reason.required=true;reason.setAttribute('aria-label',ar?'سبب البلاغ':'Report reason');
 const send=node('button',ar?'إرسال البلاغ':'Submit report');send.type='submit';
 const status=node('p','','report-status');status.setAttribute('role','status');
 form.append(reason,node('small',ar?'نرسل عنوان الموقع والسبب فقط لفايندزيا للمراجعة.':'Only the domain and reason are submitted to Findzia for review.'),send);
 form.onsubmit=async e=>{
  e.preventDefault();
  if(!reason.value||send.disabled)return;
  send.disabled=reason.disabled=true;status.textContent=ar?'جارٍ الإرسال…':'Sending…';
  try{
   const response=await fetch(api+'/discover/report?'+new URLSearchParams({host,reason:reason.value}),{
    method:'POST',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)
   });
   if(!response.ok||!(await response.json()).received)throw Error('report');
   form.hidden=true;
   status.textContent=ar?'وصلنا بلاغك للمراجعة. شكراً لك.':'Report received for review. Thank you.';
  }catch{
   send.disabled=reason.disabled=false;
   status.textContent=ar?'تعذّر إرسال البلاغ. حدّث النتائج وحاول مرة ثانية.':'Could not submit. Refresh results and try again.';
  }
  dialog.scrollTop=dialog.scrollHeight;
 };
 dialog.append(form,status);
 document.body.append(dialog);dialog.showModal();
}

// Resolve once per submitted search. Later pages must use the same provider query.
async function intent(country,q,topic='',signal){
 if(!q||signal?.aborted)return q;
 const ctl=new AbortController(),cancel=()=>ctl.abort();
 signal?.addEventListener('abort',cancel,{once:true});
 const timer=setTimeout(cancel,4200);
 try{
  const response=await fetch(api+'/discover/intent?'+new URLSearchParams({country,q,topic}),{
   cache:'no-store',credentials:'omit',signal:ctl.signal
  });
  if(response.ok){
   const {query}=await response.json();
   if(typeof query==='string'&&query.trim()&&query.length<=100)return query;
  }
 }catch{}finally{
  clearTimeout(timer);signal?.removeEventListener('abort',cancel);
 }
 return q;
}

// Use Smart Shopping's four pulsing cards. Never put placeholders inside
// an offer grid whose children determine whether the search has matches.
function loadingGrid(ar){
 const grid=node('div','','market-loading');
 grid.setAttribute('role','status');
 grid.setAttribute('aria-label',ar?'جاري البحث…':'Searching…');
 for(let i=0;i<4;i++)grid.append(node('div',''));
 return grid;
}

// Invoke the native picker in the original tap. A navigation loses user activation on iOS.
function connectListingCamera(banner,sell,cta,country,ar){
 const camera=node('input','');
 camera.type='file';camera.accept='image/*';camera.setAttribute('capture','environment');
 camera.hidden=true;banner.append(camera);
 const text=cta.querySelector('span'),label=text.textContent;
 const feedback=node('p','','spot-feedback');
 feedback.setAttribute('role','status');feedback.hidden=true;
 banner.after(feedback);
 let busy=false;
 sell.addEventListener('click',event=>{
  if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button>0)return;
  if(busy){event.preventDefault();return;}
  // Keep the regular /sell link available if storage is disabled or full.
  try{
   sessionStorage.setItem('fz-camera-check','1');sessionStorage.removeItem('fz-camera-check');
  }catch{return;}
  feedback.hidden=true;
  try{camera.click();event.preventDefault();}catch{/* follow the original link */}
 });
 camera.onchange=async()=>{
  const file=camera.files?.[0];camera.value='';
  if(!file||busy)return;
  busy=true;sell.setAttribute('aria-busy','true');
  text.textContent=ar?'نجهّز الصورة…':'Preparing…';
  let cancelled=false;
  const cancel=()=>{cancelled=true;};
  window.addEventListener('pagehide',cancel,{once:true});
  try{
   const photo=await shrink(file);
   if(cancelled||!banner.isConnected||banner.closest('[hidden]'))return;
   const key='findzia-listing-login-draft';
   let prior;
   try{prior=JSON.parse(sessionStorage.getItem(key));}catch{}
   const active=prior?.ad&&Date.now()-prior.at<86400000;
   if(active&&(prior.ad.photo||prior.ad.title||prior.ad.description||prior.ad.price)){
    if(!window.confirm(ar?'عندك إعلان غير مكتمل. تبي تبدأ إعلان جديد بداله؟':'Replace your unfinished listing with a new one?'))return;
   }
   // Reuse the existing private draft flow. No photo bytes enter URLs or analytics.
   sessionStorage.setItem(key,JSON.stringify({ad:{kind:'product',country,photo},pending:true,
    generated:[],intent:'edit',at:Date.now(),lastDraftAt:active?prior.lastDraftAt:0}));
   location.assign(sell.href);
  }catch{
   feedback.textContent=ar?'تعذّر تجهيز الصورة. ':'Couldn’t prepare your photo. ';
   const retry=node('a',ar?'اختر صورة ثانية':'Choose another photo');
   retry.href=sell.href;feedback.append(retry);feedback.hidden=false;
  }finally{
   window.removeEventListener('pagehide',cancel);
   busy=false;sell.removeAttribute('aria-busy');text.textContent=label;
  }
 };
}

const marketSearchHints={
 ar:'ابحث في السوق...',en:'Search Marketplace...',fr:'Rechercher sur la marketplace...',
 de:'Auf dem Marktplatz suchen...',es:'Buscar en el mercado...',it:'Cerca nel marketplace...',
 pt:'Pesquisar no marketplace...',tr:'Pazar yerinde ara...',ru:'Поиск по маркетплейсу...',
 zh:'在市场中搜索...',ja:'マーケットプレイスで検索...',ko:'마켓플레이스에서 검색...',
 hi:'मार्केटप्लेस में खोजें...',ur:'مارکیٹ پلیس میں تلاش کریں...',
 id:'Cari di marketplace...',ms:'Cari di pasaran...',nl:'Zoeken op de marktplaats...'
};
const spotAction={
 ar:'صوّرها',en:'Snap it',fr:'Photographie-le',de:'Mach ein Foto',es:'Toma una foto',
 it:'Scatta una foto',pt:'Tire uma foto',tr:'Fotoğrafını çek',ru:'Сделай фото',
 zh:'拍张照',ja:'写真を撮る',ko:'사진 찍기',hi:'फ़ोटो खींचें',ur:'تصویر کھینچیں',
 id:'Ambil foto',ms:'Ambil gambar',nl:'Maak een foto'
};
const spotPins=[
 [["electronics.audio.over", "سماعات الرأس", "Over-ear headphones", 37, 69], ["fashion.bag.women.hand", "حقائب اليد", "Handbags", 65, 40], ["fashion.watch.men.classic", "ساعات كلاسيكية", "Classic watches", 78, 65]],
 [["fashion.eyewear", "النظارات", "Eyewear", 49, 82], ["electronics.camera.digital-cameras.mirrorless-cameras", "كاميرات بدون مرآة", "Mirrorless cameras", 75, 52]],
 [["beauty.perfume.women", "العطور النسائية", "Women's perfume", 38, 72], ["fashion.bag.women.hand", "حقائب اليد", "Handbags", 70, 45]],
 [["kitchen.tableware.cups", "الأكواب", "Cups", 39, 78], ["kitchen.coffee.espresso", "مكائن الإسبريسو", "Espresso machines", 72, 42]],
 [["home.decor.vases.ceramic", "المزهريات الخزفية", "Ceramic vases", 49, 71], ["home.lighting.table", "مصابيح الطاولة", "Table lamps", 72, 27]],
 [["fashion.shoes.men.sneaker", "الأحذية الرياضية الرجالية", "Men's sneakers", 45, 75], ["kitchen.drinkware.bottles", "قوارير المياه", "Water bottles", 77, 42]],
 [["gaming.playstation.controllers", "أجهزة تحكم بلايستيشن", "PlayStation controllers", 40, 74], ["electronics.audio.over", "سماعات الرأس", "Over-ear headphones", 74, 52]],
 [["kitchen.cookware.pots", "قدور الطبخ", "Cooking pots", 49, 73], ["kitchen.cookware.dutch-ovens", "قدور حديد الزهر", "Dutch ovens", 72, 42]],
 [["fashion.watch.men.classic", "ساعات كلاسيكية", "Classic watches", 35, 63], ["fashion.bag.travel.duffel", "حقائب السفر", "Duffel bags", 69, 52]],
 [["home.furniture.tables", "الطاولات", "Tables", 33, 66], ["home.furniture.chairs", "الكراسي", "Chairs", 71, 49]]
];
// One scene per document, with a shuffled set per tab. Rebuilding the
// marketplace for a locale or filter change keeps the same products.
function chooseSpot(){
 const ids=spotPins.map((_,i)=>i);
 try{
  const key='findzia.market.spots.v1';
  const {last,remaining}=JSON.parse(sessionStorage.getItem(key)||'{}');
  const pool=Array.isArray(remaining)?ids.filter(id=>remaining.includes(id)&&id!==last):[];
  const deck=pool.length?pool:ids;
  const available=deck.filter(id=>id!==last);
  const pick=available[Math.floor(Math.random()*available.length)];
  sessionStorage.setItem(key,JSON.stringify({last:pick,remaining:deck.filter(id=>id!==pick)}));
  return pick;
 }catch{return Math.floor(Math.random()*ids.length)}
}
let spotIndex,spotPlayed=false;
let context,view,version=0,requestTimer,controller;
let returning=window.performance?.getEntriesByType?.('navigation')[0]?.type==='back_forward'&&
 /[?&](branch|q)=/.test(location.search);
function show(lang,country,currency,prefill){
 const area=$('discover');
 if(context===lang+country)return view;
 const previous=view?.country===country?view.selection():null;
 context=lang+country;
 const ar=lang==='ar',name=entry=>ar?entry.ar:entry.en;
 const button=(text,css,fn)=>{
  const b=node('button',text,css);b.type='button';b.onclick=fn;return b;
 };
 const head=node('div','','discover-heading');
 const heading=node('h2',ar?'نتائج البحث':'Search results');
 heading.tabIndex=-1;
 const input=$('market-query');
 let currentPath=[],order=new Map(),term='';
 const prompt=()=>{
  const hint=marketSearchHints[lang]||marketSearchHints.en;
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
 // These IDs follow the photo sprite sheets, independently of the grid order.
 const tileIds=['electronics','fashion','home','beauty','kitchen','appliances',
  'sports','outdoors','garden','auto','gaming','toys','baby','grocery','wellness',
  'pets','tools','office','books','crafts','entertainment'];
 function tile(id){
  const idx=tileIds.indexOf(id);
  const pic=node('span','','market-tile-photo');
  pic.setAttribute('aria-hidden','true');
  if(idx<0)return pic;
  const n=idx<16?4:3,slot=idx<16?idx:idx-16;
  if(n===3)pic.classList.add('market-tile-more');
  pic.style.backgroundPosition=(100*(slot%n)/(n-1))+'% '+(100*Math.floor(slot/n)/(n-1))+'%';
  return pic;
 }
 function lookup(key){
  let items=departments;
  const path=[];
  for(const id of key.split('.')){
   const entry=items&&Object.hasOwn(items,id)&&items[id];
   if(!entry)return [];
   path.push({...entry,id});items=entry.children;
  }
  return path;
 }
 const welcome=node('div','','market-welcome');
 const banner=node('div','','market-spot');
 spotIndex??=chooseSpot();
 banner.dataset.scene=String(spotIndex);
 const sell=node('a','','spot-sell');
 sell.href='/sell?kind=product&from=market'+(ar?'&lang=ar':'');
 sell.dataset.marketAction='sell';
 const copy=node('span','','spot-copy');
 copy.append(node('span',ar?'أغراضك الزائدة..':'Got something'),node('span',ar?'حوّلها لكاش بلقطة!':'to sell?'));
 const cta=node('span','','spot-cta');
 cta.innerHTML='<svg class="icon" aria-hidden="true"><use href="#i-camera"/></svg>';
 cta.append(node('span',spotAction[lang]||spotAction.en));
 sell.append(copy,cta);
 const art=node('div','','spot-art');
 banner.append(sell,art);
 if(!spotPlayed&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
  const camera=cta.querySelector('svg');
  const finish=()=>banner.classList.remove('spot-intro');
  camera.addEventListener('animationend',finish,{once:true});
  camera.addEventListener('animationcancel',finish,{once:true});
  banner.classList.add('spot-intro');
  spotPlayed=true;
 }
 for(const [i,[key,arabic,english,x,y]] of spotPins[spotIndex].entries()){
  const path=lookup(key);
  if(!path.length)continue;
  const label=ar?'تسوّق '+arabic:'Shop '+english;
  const mark=button('','spot-pin',()=>select(path));
  mark.dataset.marketAction='hotspot';
  mark.setAttribute('aria-label',label);mark.title=label;
  mark.style.insetInlineStart=x+'%';mark.style.top=y+'%';
  if(i===1)mark.innerHTML='<svg class="spot-focus" aria-hidden="true" viewBox="0 0 64 64" fill="none" stroke="#fff8e8" stroke-width="2" stroke-linecap="round"><path d="M3 15V9Q3 3 9 3H15M49 3H55Q61 3 61 9V15M61 49V55Q61 61 55 61H49M15 61H9Q3 61 3 55V49"/></svg>';
  art.append(mark);
 }
 const shelf=node('section','','market-fresh');
 shelf.hidden=true;
 const recent=node('section','','market-recent'),suggested=node('section','','market-picks');
 const bar=node('div','','market-row-title');
 const shuffle=button(ar?'فاجئني':'Surprise me','market-shuffle',surprise);
 shuffle.dataset.marketAction='shuffle';
 shuffle.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M10 4c1 6 2 7 8 8-6 1-7 2-8 8-1-6-2-7-8-8 6-1 7-2 8-8Z"/><path d="M19 2v6m-3-3h6M19 16v4m-2-2h4"/></svg>');
 const again=shuffle.cloneNode(true);
 again.onclick=surprise;again.hidden=true;head.append(again);
 bar.append(node('h2',ar?'تسوّق حسب القسم':'Shop by category'),shuffle);
 welcome.append(banner,recent,suggested,bar);
 connectListingCamera(banner,sell,cta,country,ar);
 area.insertBefore(welcome,rail);
 let deck=[];
 const ideas=['kitchen.coffee.espresso','outdoors.camping.tents','beauty.perfume.unisex',
  'electronics.camera.film-cameras.instant-cameras','fashion.shoes.sports.running',
  'electronics.audio.over','fashion.watch.smart','home.decor.vases','beauty.perfume.oud',
  'fashion.shoes.sports.padel','home.lighting.table','gaming.nintendo','fashion.bag.travel',
  'home.furniture.sofa','outdoors.bbq','beauty.perfume.gift-sets'].map(lookup).filter(path=>path.length);
 function surprise(){
  if(!deck.length)deck=ideas.slice();
  const choices=deck.filter(path=>path.at(-1).query!==currentPath.at(-1)?.query);
  const path=choices[Math.floor(Math.random()*choices.length)]||ideas.find(item=>item!==currentPath);
  if(!path)return;
  deck=deck.filter(item=>item!==path);
  term=input.value='';select(path);again.hidden=false;
 }
 // Rebuilding the strip removes the trigger. Restore focus only for keyboard or assistive activation.
 const needsFocusReturn=event=>event.detail===0&&!event.pointerType;
 const pendingNames=new Map();
 function translateRecent(cards){
  if(!['ar','en'].includes(lang))return;
  const missing=cards.filter(({product:p})=>{
   if(p.names?.[lang]||/https?:|www\.|@/i.test(p.title))return false;
   if(/amazon|amzn\.|etsy/i.test(p.store+' '+new URL(p.url).hostname))return false;
   const arabic=/\p{Script=Arabic}/u.test(p.title);
   return lang==='ar'?!arabic&&/[a-z]/i.test(p.title):arabic;
  });
  const titles=[...new Set(missing.map(c=>c.product.title))].filter(t=>!pendingNames.has(t));
  if(titles.length){
   const task=fetch(api+'/discover/titles',{method:'POST',credentials:'omit',signal:AbortSignal.timeout(14000),
    headers:{'Content-Type':'application/json'},body:JSON.stringify({lang,titles})})
    .then(res=>res.ok?res.json():null).then(data=>{
     const names=new Map();
     titles.forEach((t,i)=>{
      const text=data?.titles?.[i];
      if(typeof text==='string'&&text.trim()&&text.length<=300&&
         (lang==='ar'?/\p{Script=Arabic}/u.test(text):!/\p{Script=Arabic}/u.test(text)))names.set(t,text);
     });
     if(names.size)window.FindziaBookmarks.cacheNames(country,lang,names);
     return names;
    }).catch(()=>null).finally(()=>titles.forEach(t=>pendingNames.delete(t)));
   for(const t of titles)pendingNames.set(t,task);
  }
  for(const card of missing)pendingNames.get(card.product.title).then(names=>{
   const text=names?.get(card.product.title);
   if(text&&context===lang+country)card.update(text);
  });
 }
 function drawRecent(){
  if(welcome.hidden)return;
  const products=window.FindziaBookmarks?.recent?.(country)||[];
  const photos=new Set(products.map(p=>photoId(p.image)));
  const picks=(window.FindziaBookmarks?.suggestions?.(country,lang,products)||[]).filter(p=>{
   const id=photoId(p.image);
   if(photos.has(id))return false;
   photos.add(id);return true;
  }).slice(0,8);
  drawShelf(recent,products,false);
  drawShelf(suggested,picks,true);
 }
 function drawShelf(section,products,isPick){
  section.replaceChildren();section.hidden=!products.length;
  if(section.hidden)return;
  const row=node('div','','market-row-title');
  const clear=button(ar?'مسح':'Clear',isPick?'picks-clear':'recent-clear',event=>{
   if(isPick){window.FindziaBookmarks.setPicks(country,lang,[]);drawRecent()}
   else {
    const photos=new Set(products.map(p=>photoId(p.image)));
    const keep=window.FindziaBookmarks.suggestions?.(country,lang,products)?.filter(p=>!photos.has(photoId(p.image)));
    if(keep)window.FindziaBookmarks.setPicks(country,lang,keep);
    window.FindziaBookmarks.clearRecent(country);
   }
   if(needsFocusReturn(event))shuffle.focus({preventScroll:true});
  });
  const heading=isPick?(ar?'قد يعجبك':'You may also like'):(ar?'كمّل تصفّحك':'Pick up where you left off');
  clear.setAttribute('aria-label',isPick?(ar?'مسح المقترحات':'Clear suggestions'):(ar?'مسح المنتجات التي شاهدتها':'Clear recently viewed products'));
  const title=node('h2',heading);
  if(isPick){
   const star=node('span','✦','pick-star');star.setAttribute('aria-hidden','true');title.prepend(star);
  }
  row.append(title,clear);
  const strip=node('div','','recent-strip'),cards=[];
  strip.dataset.count=String(products.length);
  if(products.length>3){strip.tabIndex=0;strip.setAttribute('role','group');strip.setAttribute('aria-label',heading)}
  for(const product of products){
   let preview;
   const name=node('span',product.names?.[lang]||product.title,'recent-name');name.dir='auto';
   const chip=button('',isPick?'pick-product':'recent-product',event=>{
    const restoreFocus=needsFocusReturn(event);
    window.FindziaBookmarks.open({...product,title:name.textContent},currency,()=>{
     if(!restoreFocus)return;
     const target=Array.from(recent.querySelectorAll('.recent-product')).find(el=>el.productURL===product.url);
     (target||shuffle).focus({preventScroll:true});
    });
    preview=document.querySelector('#fz-offer-preview');
   });
   cards.push({product,update(text){
    name.textContent=text;
    const heading=preview?.querySelector('.op-title');
    if(heading?.isConnected&&heading.textContent===product.title){
     heading.textContent=text;preview.setAttribute('aria-label',text);
    }
   }});
   chip.productURL=product.url;
   chip.dataset.marketAction=isPick?'suggestion':'resume';
   chip.setAttribute('aria-haspopup','dialog');
   const photo=node('span','','recent-photo');
   const fallback=()=>{photo.textContent=product.store.slice(0,1).toUpperCase()};
   photo.setAttribute('aria-hidden','true');
   if(product.image){
    const img=new Image();img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
    img.onerror=fallback;img.src=product.image;photo.append(img);
   }else fallback();
   const price=product.price?new Intl.NumberFormat(lang,{style:'currency',currency:product.currency,minimumFractionDigits:0}).format(product.price):product.price_text;
   chip.append(photo,name,node('bdi',price||product.store,'recent-price'));
   strip.append(chip);
  }
  section.append(row);
  if(isPick&&products.some(p=>p.sponsored)){
   section.append(node('small',ar?'قد نحصل على عمولة عند الشراء عبر بعض الروابط.':'We may earn a commission on purchases through some links.','picks-notice'));
  }
  section.append(strip);
  if(!isPick)translateRecent(cards);
 }
 function drawRoots(){
  const tiles=roots.map(root=>{
   const b=button('','market-tile',()=>select([root]));
   b.dataset.marketAction='department';
   b.append(tile(root.id),node('span',name(root),'tile-title'));
   return b;
  });
  rail.replaceChildren(...tiles,shelf);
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
  currentPath=path;
  const current=path.at(-1);
  const topic=current?.topic||'';
  const filters=Array.from(picks,([key,id])=>key+':'+id).join(',');
  const label=[ar?path.slice(-2).map(name).join(' '):current?.query,...Array.from(picks,([key,id])=>name(facets[key].values[id])),term].filter(Boolean).join(' ');
  const active=!!(current||term);
  prompt();
  area.toggleAttribute('data-refining',active);
  welcome.hidden=active;
  again.hidden=true;
  if(!active)drawRecent();
  rail.hidden=active;panel.hidden=!current;widen.hidden=!(term&&current);
  head.hidden=!active;
  heading.hidden=!!current;
  if(current)branch(path,field);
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
   const waiting=loadingGrid(ar);
   cards.append(waiting);
   requestTimer=setTimeout(()=>results(seq,topic,label,filters,text,waiting),submitted?0:current?.children?650:120);
  }
 }
 let initial=true;
 if(previous){
  term=previous.term;
  for(const [field,id] of previous.filters)picks.set(field,id);
 }
 drawRoots();
 select(previous?.path||[],true);initial=false;
 view={
  country,drawRecent,
  selection:()=>({path:currentPath,term,filters:[...picks]}),
  restore(key,filters,value){
   const path=lookup(key);
   if(!path.length)return;
   picks.clear();
   for(const pair of (filters||'').split(',')){
    const [field,id]=pair.split(':');
    if(path.at(-1).route?.includes(field)&&Object.hasOwn(facets[field].values,id))picks.set(field,id);
   }
   term=value;select(path,true,undefined,true);
  },
  shelf,
  search(value,submitted=false){
   prompt();
   // Only an explicit resubmission should refresh an unchanged query.
   if(value===term&&!(submitted&&value))return;
   term=value;
   select([],false,undefined,true);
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
   visit(departments,[]);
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
  },
  close(){
   if(currentPath.length||term){term='';initial=true;select([]);initial=false;}
  }
 };
 // Reorder only the first batch of each independent feed. Keep cursors and subsequent pages intact.
 function results(seq,topic,label,filters,text,waiting){
  const signal=controller.signal,seen=new Set(),typed=term,target=lang;
  const branch=currentPath.map(entry=>entry.id).join('.');
  const restore=returning;
  returning=false;
  const scope=[country,branch,filters.split(',').sort(),words(typed).join(' ')];
  const ordered=(rows,group,cursor)=>cursor?rows:rankFirstPage(rows,[...scope,group],[typed,alternate],restore);
  const title=[...currentPath.map(name),...Array.from(picks,([key,id])=>name(facets[key].values[id])),typed].filter(Boolean).join(' · ');
  window.FindziaDrawer?.records?.market(country,title,{q:typed,branch,filters});
  const listingQuery=value=>[value,...Array.from(picks,([key,id])=>facets[key].values[id].en)]
   .filter(Boolean).join(' ').slice(0,100);
  const listingText=listingQuery(typed);
  let alternate='',firstGlobal=null,firstOther=null;
  const leaf=currentPath.at(-1);
  let recommendedAds=[],recommendedStores=[];
  function collectPicks(rows,listings){
   if(!typed&&(!leaf||leaf.children))return;
   const phrases=(typed?[typed,alternate]:[leaf.query,leaf.ar]).map(t=>[...new Set(words(t))]).filter(p=>p.length);
   const matches=[];
   for(const {item,link} of rows){
    if(item.price_time||item.price_check||/amazon\.|amzn\./i.test(link.hostname))continue;
    const display=link.querySelector('strong').textContent;
    const tokens=new Set(words(item.title+' '+display));
    if(!phrases.some(p=>{
     const hits=p.filter(word=>tokens.has(word)).length;
     return hits>=Math.min(p.length,2)&&hits*2>=p.length;
    }))continue;
    matches.push({title:item.title,names:{[lang]:display},url:link.href,image:link.querySelector('img').src,
     store:item.merchant||item.area||'Findzia',price:item.price,currency:item.currency,images:item.images,
     album_key:item.album_key,sponsored:!!item.partner_id,expires:item.expires_at});
    if(matches.length>=(listings?12:20))break;
   }
   if(listings)recommendedAds=matches;else recommendedStores=matches;
   window.FindziaBookmarks?.setPicks?.(country,lang,[...recommendedAds,...recommendedStores]);
  }
  const status=node('div','','discover-state');
  status.setAttribute('role','status');
  const notice=node('div','','discover-state');
  const ads={wrap:node('section','','discover-section'),grid:node('div','','discover-cards')};
  ads.wrap.append(node('h3',ar?'إعلانات فايندزيا':'Findzia listings'),ads.grid);
  const shops=node('div','','discover-cards');
  const partnerNotice=node('small');partnerNotice.hidden=true;
  let amazonNotice=false;
  shops.setAttribute('role','group');
  shops.setAttribute('aria-label',ar?'عروض المتاجر':'Store offers');
  const pager=()=>button(ar?'عرض المزيد':'Show more','discover-more');
  const adsMore=pager(),more=pager();
  const adsWaiting=loadingGrid(ar);
  ads.wrap.append(adsWaiting,adsMore);
  const adError=node('div','','discover-state'),shopError=node('div','','discover-state');
  let loadingAds=true,loadingShops=true,hasMore=false;
  function update(){
   ads.wrap.hidden=!ads.grid.childElementCount;
   shops.hidden=!shops.childElementCount;
   more.hidden=!hasMore;
   waiting.hidden=!loadingShops && (!loadingAds||!shops.hidden||!ads.wrap.hidden);
   adsWaiting.hidden=!loadingAds||ads.wrap.hidden||loadingShops;
   status.replaceChildren();notice.replaceChildren();
   if(!ads.wrap.hidden||!shops.hidden)return;
   if(loadingShops||loadingAds)return;
   if(!shopError.childElementCount&&!hasMore){
    status.textContent=ar?'ما لقينا نتائج مطابقة.':'No matching results.';
    if(picks.size)notice.append(button(ar?'وسّع البحث':'Broaden search','',()=>{
     picks.delete(Array.from(picks.keys()).pop());select(currentPath,true);
    }));
    else if(term&&currentPath.length)notice.append(button(ar?'ابحث في كل السوق':'Search all Marketplace','',()=>select([])));
    else notice.append(button(ar?'جرّب بحث ثاني':'Try another search','',()=>{input.focus();input.select()}));
   }
  }
  // Keep the original animation running across the debounce and network phases.
  waiting.before(status,notice,adError,ads.wrap,partnerNotice,shops);
  waiting.after(shopError,more);
  adsMore.hidden=true;
  update();
  function retry(box,fn,message){
   box.replaceChildren(node('span',message),button(ar?'حاول مرة ثانية':'Try again','',fn));
  }
  async function request(path,params,draw){
   const ctl=new AbortController(),cancel=()=>ctl.abort();
   signal.addEventListener('abort',cancel,{once:true});
   const timeout=setTimeout(cancel,19500);
   try{
    const response=await fetch(api+path+'?'+new URLSearchParams(params),{
     cache:'no-store',credentials:'omit',signal:ctl.signal
    });
    if(!response.ok)throw Error('market');
    if(draw&&response.headers.get('content-type')?.startsWith('text/event-stream')){
     await readStoreEvents(response,draw);
     return;
    }
    const data=await response.json();
    if(!Array.isArray(data.items))throw Error('market');
    if(data.retry){
     const error=Error('market');
     error.wait=Number(data.retry_after)||0;
     throw error;
    }
    return draw?draw(data):data;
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
   loadingAds=true;adError.replaceChildren();adsMore.disabled=true;update();
   try{
    const data=await request('/browse',{country,lang,branch,q:listingText,alternate,target,photo_products:true,cursor});
    if(seq!==version)return;
    const rows=[];
    for(const ad of data.items){
     if(ad.kind!=='product'||!ad.has_photo)continue;
     const id=encodeURIComponent(ad.id);
     const a=offerCard({...ad,merchant:ad.area||'Findzia',url:'https://findzia.com/listing?from=market&id='+id,
      image:api+'/'+id+'/photo?small=true'},lang,seen,currency,true);
     if(a)rows.push({item:ad,link:a,key:ad.id});
    }
    const ranked=ordered(rows,'ads',cursor);
    for(const row of ranked)ads.grid.append(row.link);
    if(!cursor)collectPicks(ranked,true);
    adsMore.hidden=!data.next||cursor===data.next;
    adsMore.textContent=ar?'المزيد من الإعلانات':'More listings';
    adsMore.onclick=()=>listings(data.next);
    if(cursor)reveal(rows[0]?.link);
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
   more.textContent=ar?'جاري التحميل…':'Loading…';update();
   let rendered=false;
   function draw(data){
    if(seq!==version||signal.aborted)return;
    const labels=new Map();
    if(!cursor){
     const searches=storeSearchSection(data,lang,country);
     if(searches)cards.append(searches);
    }
    const domestic=[],local=[],global=[];
    for(const [index,item] of data.items.entries()){
     const a=offerCard(item,lang,seen,currency);
     if(a){
      labels.set(index,a.querySelector('strong'));
      if(item.partner_id&&partnerNotice.hidden){
       partnerNotice.textContent=ar?'قد نحصل على عمولة عند الشراء عبر بعض الروابط.':'We may earn a commission on purchases through some links.';
       partnerNotice.hidden=false;
      }
      if(item.price_time&&!amazonNotice){
       amazonNotice=true;
       partnerNotice.append(node('br'),ar?'بصفتنا شريكًا لأمازون، نكسب من عمليات الشراء المؤهلة. أسعار أمازون وتوفر المنتجات وقت العرض قد تتغير. يُعتمد السعر والتوفر في أمازون عند الشراء.':'As an Amazon Associate we earn from qualifying purchases. Amazon prices and availability can change after the time shown. The price and availability at checkout on Amazon apply.');
       partnerNotice.append(node('br'),ar?'بعض محتويات هذا الموقع من أمازون وتُعرض كما هي وقد تتغير أو تُحذف في أي وقت.':'Some content on this site comes from Amazon and is provided as is. Amazon may change or remove it at any time.');
      }
      const group=item.scope==='local'?(item.local_basis?domestic:local):global;
      group.push({item,link:a,key:offerKeys.get(a)});
     }
    }
    const near=ordered(domestic,'domestic',cursor),regional=ordered(local,'local',cursor),world=ordered(global,'global',cursor);
    const candidates=cursor?[]:[...near,...regional,...world];
    if(!cursor)collectPicks(candidates,false);
    for(const row of near)shops.insertBefore(storeCard(row.link,lang),firstOther||firstGlobal);
    for(const row of regional){
     const card=storeCard(row.link,lang);
     shops.insertBefore(card,firstGlobal);firstOther??=card;
    }
    for(const row of world){
     const card=storeCard(row.link,lang);
     shops.append(card);firstGlobal??=card;
    }
    if(!cursor&&!ads.grid.childElementCount){
     for(const card of Array.from(shops.children).slice(0,2)){
      const img=card.querySelector('img');
      if(img){img.fetchPriority='high';img.loading='eager'}
     }
    }
    hasMore=!!data.cursor&&data.cursor!==cursor;
    more.textContent=ar?'عرض المزيد':'Show more';
    more.onclick=()=>stores(data.cursor);
    rendered=true;more.disabled=false;loadingShops=false;update();
    if(cursor)reveal((domestic[0]||local[0]||global[0])?.link);
    return updates=>{
     if(seq!==version||signal.aborted)return;
     for(const [index,text] of updates){
      const label=labels.get(index);
      if(!label?.isConnected||typeof text!=='string'||!text.trim())continue;
      label.title=data.items[index].title;
      label.textContent=text;
     }
     if(!cursor)collectPicks(candidates,false);
    };
   }
   try{
    const params={country,lang,topic,filters,cursor,q:text,target};
    if(window.ReadableStream&&window.TextDecoder&&'body' in Response.prototype)params.stream_titles=1;
    await request('/discover',params,draw);
   }catch(error){
    // A late translation failure leaves the usable page and its pager untouched.
    if(rendered||seq!==version||signal.aborted)return;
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
   }finally{if(!rendered)more.disabled=false}
  }
  async function start(){
   if(typed){
    const resolved=await intent(country,typed,topic||'',signal);
    if(signal.aborted||seq!==version)return;
    if(resolved!==typed){
     // The input, history and original local search keep the shopper's wording.
     const expand=value=>(resolved+value.slice(typed.length)).slice(0,100);
     alternate=listingQuery(resolved);text=expand(text);
    }
   }
   void listings();
   void stores();
  }
  void start();
 }
 return view;
}
let last='',checked=0,work=0,unreadCount=0;
const inboxNames={ar:'رسائلي',en:'Messages',fr:'Messages',de:'Nachrichten',es:'Mensajes',it:'Messaggi',
 pt:'Mensagens',tr:'Mesajlar',ru:'Сообщения',zh:'消息',ja:'メッセージ',ko:'메시지',hi:'संदेश',ur:'پیغامات',
 id:'Pesan',ms:'Mesej',nl:'Berichten'};
function paintInbox(){
 const lang=document.documentElement.lang,name=inboxNames[lang]||inboxNames.en;
 const label=unreadCount?name+' · '+(lang==='ar'?'محادثات غير مقروءة: '+unreadCount:
  lang==='en'?unreadCount+(unreadCount===1?' unread conversation':' unread conversations'):unreadCount):name;
 for(const id of ['header-inbox','classic-inbox','menu-messages']){
  const link=$(id);
  if(!link)continue;
  const count=link.querySelector('.mail-count'),title=link.querySelector('span');
  if(title)title.textContent=name;
  else link.title=label;
  link.setAttribute('aria-label',label);
  count.hidden=!unreadCount;
  count.textContent=unreadCount>99?'99+':unreadCount?String(unreadCount):'';
 }
}
function session(){
 try{const s=JSON.parse(sessionStorage.getItem('findzia-account-v1-session'));return s?.expires_at*1000>Date.now()?s.access_token:''}catch{return ''}
}
async function badge(){
 const access=session();
 if(access!==last){
  ++work;last=access;checked=0;unreadCount=0;paintInbox();
 }
 if(!access||document.hidden||Date.now()-checked<20000)return;
 checked=Date.now();const seq=++work;
 try{
  const response=await fetch(api+'/chat/unread',{headers:{Authorization:'Bearer '+access},credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!response.ok&&![401,403].includes(response.status))return;
  const data=response.ok?await response.json():{};
  if(seq!==work||access!==session())return;
  unreadCount=Number.isSafeInteger(data.count)&&data.count>0?data.count:0;
  paintInbox();
 }catch{}
}
window.FindziaDiscover={offerCard,show,badge,paintInbox,intent,cardLabels,loadingGrid};
window.addEventListener('findzia:recent-products',()=>view?.drawRecent());
function refreshInbox(){checked=0;void badge()}
document.addEventListener('visibilitychange',refreshInbox);
window.addEventListener('pageshow',refreshInbox);
window.addEventListener('pagehide',()=>{++work;unreadCount=0;paintInbox()});
setInterval(badge,30000);
})();
