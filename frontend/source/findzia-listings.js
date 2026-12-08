const api = 'https://api.findzia.com';
const root = document.getElementById('listing-app');
const $ = id => document.getElementById(id);
const form = $('ad-form'), fields = form.elements;
const params = new URLSearchParams(location.search);
const get = (storage, key) => { try { return storage.getItem(key); } catch { return ''; } };
const language = (get(localStorage,'findzia-lang') || navigator.language || 'ar').split('-')[0] === 'ar' ? 'ar' : 'en';
const messages = {
 ar: {
  report:'إبلاغ عن الإعلان', mine:'إعلاناتي', choose:'ماذا تريد أن تضيف؟', product:'منتج للبيع', productHint:'أضف صورة المنتج وسعره',
  service:'خدماتي كفنّي', serviceHint:'عرّف الناس بتخصصك ومنطقتك', changeKind:'تغيير نوع الإعلان',
  price:'السعر', country:'الدولة', phone:'رقم التواصل للإعلان', whatsapp:'هذا الرقم يستقبل واتساب',
  consent:'أملك حق نشر الإعلان وأوافق على إظهار الرقم للتواصل.', rulesTitle:'ما شروط النشر؟',
  rules:'اكتب عرضاً حقيقياً واستخدم صورة واضحة تملك حق نشرها. نراجع النص والصورة قبل النشر. تُرفض الممنوعات والاحتيال والإعلانات المضللة أو المكررة. تجنّب الوثائق والعناوين الدقيقة وصور الأطفال. ينشر وليّ الأمر إعلان القاصر من حسابه وبرقم تواصله.',
  submit:'إرسال للمراجعة', again:'إضافة إعلان', productTitle:'اعرض منتجك', serviceTitle:'أضف خدمتك',
  nameProduct:'اسم المنتج', nameService:'اسمك المهني أو اسم المحل', trade:'ما الخدمة التي تقدمها؟',
  description:'تفاصيل المنتج (اختياري)', area:'منطقة الخدمة', areaOpt:'المنطقة (اختياري)',
  productEg:'مثلاً، كرسي طعام من خشب البلوط', serviceEg:'مثلاً، ورشة الريان', tradeEg:'مثلاً، تصليح المكيفات وتنظيفها',
  areaEg:'مثلاً، السالمية', addPhoto:'أضف صورة المنتج', optPhoto:'أضف صورة لعملك (اختياري)', replace:'تغيير الصورة',
  preparing:'جارٍ تجهيز الصورة…', checking:'جارٍ إرسال إعلانك…', loading:'جارٍ التحميل…',
  queued:'إعلانك قيد المراجعة', queuedNote:'نراجع الإعلان بالذكاء الاصطناعي. تقدر تغلق الصفحة وتتابع النتيجة من «إعلاناتي».',
  approved:'تم نشر إعلانك', approvedNote:'إعلانك متاح الآن في البحث المحلي.', changes:'إعلانك يحتاج تعديلاً',
  rejected:'تعذّر اعتماد الإعلان', withdrawn:'تم سحب الإعلان', prohibited:'هذا النوع من السلع أو الخدمات غير مسموح به.',
  fraud:'يتضمن الإعلان مؤشرات احتيال أو انتحال أو ترويج مزعج.', unsafe:'يتضمن الإعلان محتوى غير آمن للنشر.',
  privacy:'احذف البيانات الخاصة أو صور الأشخاص والوثائق من الإعلان.', unclear:'وضّح ما تعرضه واكتب تفاصيل حقيقية يمكن فهمها.',
  photo:'أضف صورة واضحة للمنتج نفسه، من دون وثائق أو بيانات تواصل.', misleading:'راجع السعر والادعاءات وتأكد أنها تطابق العرض.',
  publicLink:'فتح الإعلان', edit:'تعديل الإعلان', withdraw:'سحب الإعلان', confirmWithdraw:'سحب هذا الإعلان من البحث؟',
  cancel:'إلغاء', yesWithdraw:'نعم، اسحب الإعلان', empty:'ما عندك إعلانات إلى الآن.', sign:'تسجيل الدخول',
  signNote:'سجّل الدخول إلى Findzia لمتابعة إعلاناتك.', signDraft:'سجّل الدخول لإرسال الإعلان وحفظه في حسابك.',
  refresh:'إعادة المحاولة', missing:'هذا الإعلان غير متاح.', unavailable:'تعذّر الاتصال. حاول مرة أخرى.',
  private_text:'ضع رقم التواصل في الخانة المخصّصة واحذف الروابط والبيانات الشخصية من النص.',
  phoneError:'تأكد من رقم التواصل ورمز الدولة.', priceError:'أدخل سعراً أكبر من صفر بعملة الدولة المحددة.',
  slow_down:'أرسلت عدة إعلانات خلال وقت قصير. حاول لاحقاً.', duplicate:'هذا الإعلان مضاف مسبقاً.',
  invalid:'راجع البيانات المطلوبة وحاول مجدداً.', call:'اتصال بالمعلن', wa:'واتساب', draftPhoto:'اختر صورة للمنتج لإعادة إرساله.',
  authStorage:'تعذّر حفظ المسودة لتسجيل الدخول. اسمح بالتخزين في المتصفح ثم حاول مجدداً.',
  productShort:'منتج', serviceShort:'خدمة', tryPhoto:'تعذّر قراءة الصورة. اختر صورة JPG أو PNG واضحة.'
 },
 en: {
  report:'Report listing', mine:'My listings', choose:'What would you like to list?', product:'Sell a product', productHint:'Add a photo and a price',
  service:'Offer my services', serviceHint:'Tell people your trade and service area', changeKind:'Change listing type',
  price:'Price', country:'Country', phone:'Public contact number', whatsapp:'This number accepts WhatsApp',
  consent:'I have permission to post this listing and show this contact number.', rulesTitle:'What can I post?',
  rules:'Describe a genuine offer and use a clear photo you have permission to share. AI reviews the text and photo before publication. Prohibited goods and services, scams, misleading offers and duplicates are declined. Leave out documents, exact addresses and pictures of children. A parent or guardian should post for a minor using their own account and contact number.',
  submit:'Send for review', again:'Add a listing', productTitle:'List your product', serviceTitle:'List your service',
  nameProduct:'Product name', nameService:'Professional or business name', trade:'What service do you offer?',
  description:'Product details (optional)', area:'Service area', areaOpt:'Area (optional)', productEg:'e.g. Oak dining chair',
  serviceEg:'e.g. Green Workshop', tradeEg:'e.g. AC cleaning and repair', areaEg:'e.g. Salmiya',
  addPhoto:'Add a product photo', optPhoto:'Add a photo of your work (optional)', replace:'Change photo',
  preparing:'Preparing your photo…', checking:'Sending your listing…', loading:'Loading…',
  queued:'Your listing is in review', queuedNote:'AI is checking your listing. You can close this page and follow its progress in My listings.',
  approved:'Your listing is live', approvedNote:'People can now find it in local search.', changes:'Your listing needs a change',
  rejected:'Listing declined', withdrawn:'Listing withdrawn', prohibited:'This type of product or service is not allowed.',
  fraud:'The listing shows signs of a scam, impersonation or spam.', unsafe:'The listing contains material that is unsafe to publish.',
  privacy:'Remove personal information, documents or identifiable people.', unclear:'Describe the actual product or service in more detail.',
  photo:'Add a clear photo of the actual product, without documents or contact details.', misleading:'Check the price and make sure the claims match the offer.',
  publicLink:'View listing', edit:'Revise listing', withdraw:'Withdraw listing', confirmWithdraw:'Withdraw this listing from search?',
  cancel:'Cancel', yesWithdraw:'Yes, withdraw', empty:'You have no listings yet.', sign:'Sign in',
  signNote:'Sign in to Findzia to manage your listings.', signDraft:'Sign in to submit and keep this listing in your account.',
  refresh:'Try again', missing:'This listing is unavailable.', unavailable:'Could not connect. Please try again.',
  private_text:'Use the contact field for the number and remove links or personal data from the text.',
  phoneError:'Check the contact number and dialling code.', priceError:'Enter a positive price in the selected currency.',
  slow_down:'Several listings have been submitted recently. Please try later.', duplicate:'This listing already exists.',
  invalid:'Check the required fields and try again.', call:'Call advertiser', wa:'WhatsApp', draftPhoto:'Choose a product photo before sending again.',
  authStorage:'The browser could not keep your draft for sign-in. Enable browser storage and try again.',
  productShort:'Product', serviceShort:'Service', tryPhoto:'Could not read the photo. Try a clear JPG or PNG.'
 }
};
const t = key => messages[language][key] || messages.en[key] || '';
document.documentElement.lang = language;
document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
document.title = t('again')+' · Findzia';
root.dataset.lang = language;
root.dataset.theme = document.documentElement.dataset.findziaTheme || 'light';
document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
const panels = ['choose','compose','receipt','manage','detail'];
const draftKey = 'findzia-listing-login-draft';
let kind = '', photo = '', photoVersion = 0, preparing = false, sending = false, timer, view = '', activeId = '';
let markets = {KW:'KWD',SA:'SAR',AE:'AED',QA:'QAR',BH:'BHD',OM:'OMR',GB:'GBP',US:'USD',CA:'CAD',AU:'AUD',DE:'EUR',FR:'EUR',ES:'EUR',IT:'EUR',NL:'EUR',EG:'EGP',JO:'JOD',IN:'INR',JP:'JPY',CN:'CNY',KR:'KRW',TR:'TRY',BR:'BRL',SG:'SGD',MY:'MYR',ID:'IDR'};
const preferredCountry = (get(localStorage,'findzia-market-country-v1') || (language==='ar'?'KW':'US')).toUpperCase();
const el = (tag, text, cls) => { const e = document.createElement(tag); e.textContent = text; if(cls)e.className=cls; return e; };
function button(key, fn, cls='secondary') {
 const b=el('button',t(key),cls); b.type='button'; b.addEventListener('click',fn); return b;
}
function link(key, href, cls='secondary') {
 const a=el('a', t(key),cls); a.href=href; return a;
}
function show(id) {
 clearTimeout(timer); view=id;
 for(const name of panels) $(name).hidden = name !== id;
 window.scrollTo(0,0);
}
function message(key) {
 $('form-message').textContent=t(key); $('form-message').hidden=!key;
}
function errorText(error) {
 return ({phone:'phoneError',price:'priceError',consent:'invalid',market:'invalid',area:'invalid',title:'invalid',
          description:'invalid',sign_in_required:'signNote',session_expired:'signNote'})[error.code] ||
        (t(error.code)?error.code:'unavailable');
}
function token() { return root.fzAccount?.session()?.access_token || ''; }
async function request(path, options={}, privateRequest=false) {
 const headers={...options.headers};
 if(privateRequest && token()) headers.Authorization='Bearer '+token();
 const response=await fetch(api+'/api/listings'+path,{...options,headers,cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(18000)});
 const data=await response.json();
 if(!response.ok){const e=new Error('request failed');e.code=data.detail||data.error;e.status=response.status;throw e;}
 return data;
}
function countries(wanted) {
 let names; try{names=new Intl.DisplayNames([language],{type:'region'});}catch{}
 const select=fields.country;
 select.replaceChildren(...Object.keys(markets).sort((a,b)=>(names?.of(a)||a).localeCompare(names?.of(b)||b,language)).map(c=>new Option(names?.of(c)||c,c)));
 select.value=markets[wanted]?wanted:(markets[preferredCountry]?preferredCountry:'KW');
 $('currency').textContent=markets[select.value];
}
function configure(nextKind, focus=true) {
 kind=nextKind;
 const product=kind==='product';
 $('form-title').textContent=t(product?'productTitle':'serviceTitle');
 $('title-label').textContent=t(product?'nameProduct':'nameService');
 fields.title.placeholder=t(product?'productEg':'serviceEg');
 $('description-label').textContent=t(product?'description':'trade');
 fields.description.placeholder=product?'':t('tradeEg');
 $('area-label').textContent=t(product?'areaOpt':'area'); fields.area.placeholder=t('areaEg');
 fields.description.required=fields.area.required=!product;
 fields.price.required=product; $('price-wrap').hidden=!product;
 $('photo-label').textContent=t(photo?'replace':product?'addPhoto':'optPhoto');
 $('preview').hidden=!photo;
 if(photo) $('preview').src='data:image/jpeg;base64,'+photo; else $('preview').removeAttribute('src');
 $('photo-field').querySelector('svg').hidden=!!photo;
 show('compose');
 if(focus){$('form-title').tabIndex=-1;$('form-title').focus({preventScroll:true});}
}
function clearForm() {
 form.reset(); photo=''; photoVersion++; preparing=false; sending=false;
 $('submit-listing').disabled=false; countries(preferredCountry); message('');
}
document.querySelectorAll('[data-kind]').forEach(b=>b.onclick=()=>{if(b.dataset.kind!==kind)clearForm();configure(b.dataset.kind);});
$('change-kind').onclick=()=>{if(!sending)show('choose');};
fields.country.onchange=()=>{$('currency').textContent=markets[fields.country.value];};
async function shrink(file) {
 if(!file || file.size>35_000_000) throw Error();
 const image=new Image(), url=URL.createObjectURL(file);
 try{
  image.src=url;await image.decode();
  const scale=Math.min(1,1152/Math.max(image.naturalWidth,image.naturalHeight));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/jpeg',.82).split(',')[1];
 }finally{URL.revokeObjectURL(url);}
}
$('photo-file').onchange=async event=>{
 const file=event.target.files[0];if(!file)return;
 const revision=++photoVersion;preparing=true;$('submit-listing').disabled=true;message('preparing');
 try{const data=await shrink(file);if(revision!==photoVersion)return;photo=data;configure(kind,false);message('');}
 catch{if(revision===photoVersion){photo='';configure(kind,false);message('tryPhoto');}}
 finally{if(revision===photoVersion){preparing=false;$('submit-listing').disabled=false;}}
};
function payload() {
 return {kind,country:fields.country.value,title:fields.title.value.trim(),description:fields.description.value.trim(),
         price:kind==='product'?fields.price.value.trim():'',area:fields.area.value.trim(),phone:fields.phone.value.trim(),
         whatsapp:fields.whatsapp.checked,consent:fields.consent.checked,photo};
}
function fill(ad) {
 clearForm(); countries(ad.country.toUpperCase()); photo=ad.photo||'';
 for(const name of ['title','description','price','area','phone'])fields[name].value=ad[name]||'';
 fields.whatsapp.checked=!!ad.whatsapp;fields.consent.checked=!!ad.consent;configure(ad.kind);
}
async function signForDraft() {
 if(!root.fzAccount){message('unavailable');return;}
 try{sessionStorage.setItem(draftKey,JSON.stringify({ad:payload(),at:Date.now()}));}
 catch{message('authStorage');return;}
 message('signDraft');root.fzAccount.open('signin');
}
async function submit() {
 if(sending||preparing||!form.reportValidity())return;
 if(kind==='product'&&!photo){message('photo');$('photo-file').focus();return;}
 if(!token()){await signForDraft();return;}
 sending=true;$('submit-listing').disabled=true;$('change-kind').disabled=true;message('checking');
 try{
  const data=await request('',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload())},true);
  try{sessionStorage.removeItem(draftKey);}catch{}
  history.replaceState(null,'','/sell?id='+encodeURIComponent(data.id));
  showReceipt(data);
 }catch(e){
  if(e.status===401){root.fzAccount.expire();await signForDraft();}
  else{message(errorText(e));if(['price','phone','title','description','area'].includes(e.code))fields[e.code].focus();}
 }finally{sending=false;$('submit-listing').disabled=false;$('change-kind').disabled=false;}
}
form.onsubmit=e=>{e.preventDefault();void submit();};
async function revise(id) {
 try{
  const ad=await request('/'+id+'/draft',{},true);
  if(activeId===id && photo)ad.photo=photo;
  history.replaceState(null,'','/sell');fill(ad);
  if(ad.kind==='product'&&!ad.photo)message('draftPhoto');
 }catch(e){manageMessage(errorText(e));}
}
function showReceipt(ad, initial=true) {
 const id=ad.id;activeId=id;
 if(initial){show('receipt');$('receipt-title').focus({preventScroll:true});}
 $('receipt-title').textContent=t(ad.state);
 $('receipt-detail').textContent=t(ad.reason || ({queued:'queuedNote',approved:'approvedNote'})[ad.state]);
 const actions=$('receipt-actions');actions.replaceChildren();
 if(ad.state==='approved')actions.append(link('publicLink','/listing?id='+id,'primary'));
 if(['changes','rejected'].includes(ad.state))actions.append(button('edit',()=>revise(id),'primary'));
 actions.append(link('mine','/sell?view=mine'));
 if(ad.state==='queued')timer=setTimeout(()=>poll(id),4000);
}
async function poll(id) {
 if(view!=='receipt'||activeId!==id)return;
 try{
  const ad=await request('/'+id+'/status',{},true);if(view!=='receipt'||activeId!==id)return;
  showReceipt(ad,false);
 }catch(e){
  if(view!=='receipt'||activeId!==id)return;
  if([401,404].includes(e.status)){$('receipt-detail').textContent=t(e.status===404?'missing':'signNote');return;}
  timer=setTimeout(()=>poll(id),8000);
 }
}
function manageMessage(key){const node=view==='receipt'?$('receipt-detail'):$('manage-message');node.textContent=t(key);}
async function withdraw(ad, actions) {
 actions.replaceChildren(el('span',t('confirmWithdraw')),button('yesWithdraw',async()=>{
  try{await request('/'+ad.id+'/withdraw',{method:'POST'},true);await manage();}
  catch(e){manageMessage(errorText(e));}
 }),button('cancel',manage));
}
async function manage() {
 show('manage');const box=$('my-items');box.replaceChildren();manageMessage('loading');
 if(!token()){manageMessage('signNote');box.append(button('sign',()=>root.fzAccount?.open('signin'),'primary'));return;}
 try{
  const {items}=await request('/mine',{},true);if(view!=='manage')return;
  manageMessage(items.length?'':'empty');
  for(const ad of items){
   const row=el('article','','mine-row'), h=el('h2',ad.title);h.dir='auto';
   const actions=el('div','','actions');
   if(ad.state==='approved')actions.append(link('publicLink','/listing?id='+ad.id));
   if(['changes','rejected'].includes(ad.state))actions.append(button('edit',()=>revise(ad.id)));
   actions.append(button('withdraw',()=>withdraw(ad,actions)));
   row.append(h,el('p',t(ad.state)+(ad.reason?' · '+t(ad.reason):'')),actions);box.append(row);
  }
  if(items.some(x=>x.state==='queued'))timer=setTimeout(manage,7000);
 }catch(e){
  if(e.status===401&&root.fzAccount){root.fzAccount.expire();return manage();}
  manageMessage(errorText(e));box.append(button('refresh',manage));
 }
}
async function detail() {
 show('detail'); const status=$('detail-status');status.textContent=t('loading');
 const id=params.get('id');if(!/^[a-f0-9]{32}$/.test(id||'')){status.textContent=t('missing');return;}
 try{
  const ad=await request('/'+id);$('ad-title').textContent=ad.title;document.title=ad.title+' · Findzia';
  $('ad-description').textContent=ad.description;$('ad-description').hidden=!ad.description;
  $('ad-price').textContent=ad.price?new Intl.NumberFormat(language,{style:'currency',currency:ad.currency}).format(ad.price):'';$('ad-price').hidden=!ad.price;
  const place=new Intl.DisplayNames([language],{type:'region'}).of(ad.country.toUpperCase());
  $('ad-area').textContent=[ad.area,place].filter(Boolean).join(' · ');
  if(ad.has_photo){$('detail-photo').src=api+'/api/listings/'+id+'/photo';$('detail-photo').alt=ad.title;$('detail-photo').hidden=false;}
  const actions=$('contacts');actions.replaceChildren(link('call','tel:'+ad.phone,'primary'));
  if(ad.whatsapp)actions.append(link('wa','https://wa.me/'+ad.phone.substring(1)));
  const report=link('report','mailto:info@findzia.com?subject='+encodeURIComponent(t('report')+' · '+id),'text-btn');
  actions.append(report);$('public-ad').hidden=false;status.hidden=true;
 }catch(e){status.textContent=t(e.status===404?'missing':'unavailable');if(e.status!==404)status.append(' ',button('refresh',detail));}
}
async function start() {
 if(location.pathname.replace(/\/$/,'')==='/listing'){await detail();return;}
 countries(preferredCountry);
 void request('/markets').then(data=>{const wanted=fields.country.value||preferredCountry;markets=data.markets;countries(wanted);}).catch(()=>{});
 const callback=new URLSearchParams(location.hash.slice(1)).has('findzia-login');
 const saved=get(sessionStorage,draftKey);
 let draft;
 try{const value=JSON.parse(saved);if(Date.now()-value.at<600000)draft=value.ad;}catch{}
 root.fzRefineBridge={api,context:()=>({country:fields.country.value}),accountSaved:()=>[],newSearch:()=>location.assign('/?project=shop')};
 const account=import(root.dataset.accountSrc).then(async()=>{await root.fzAccount?.ready;}).catch(()=>{});
 if(params.get('view')==='mine')show('manage');
 else if(draft && !params.get('id'))fill(draft);
 else if(['product','service'].includes(params.get('kind')))configure(params.get('kind'),false);
 await account;
 if(callback&&token())root.fzAccount.close();
 if(params.get('view')==='mine'){await manage();return;}
 const id=params.get('id');
 if(/^[a-f0-9]{32}$/.test(id||'')){
  if(!token()){await manage();return;}
  try{const found=await request('/'+id+'/status',{},true);showReceipt(found);return;}
  catch{}await manage();return;
 }
 if(draft&&callback&&token()){await submit();return;}
}
void start();
