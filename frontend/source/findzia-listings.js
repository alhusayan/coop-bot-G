const api = 'https://api.findzia.com';
const root = document.getElementById('listing-app');
const $ = id => document.getElementById(id);
const paused=root.hasAttribute('data-creation-paused');
const form = $('ad-form'), fields = form.elements;
const params = new URLSearchParams(location.search);
const vonageTrial = paused && params.get('view')==='verify' && params.get('via')==='vonage';
const get = (storage, key) => { try { return storage.getItem(key); } catch { return ''; } };
const language = (get(localStorage,'findzia-lang') || navigator.language || 'ar').split('-')[0] === 'ar' ? 'ar' : 'en';
const messages = {
 ar: {
  soon:'إضافة الإعلانات قريبًا',
  sellerLabel:'المعلن', sellerInfo:'معلومات البائع', showName:'عرض اسمي', showEmail:'عرض بريدي الإلكتروني',
 callShort:'اتصال', smsShort:'رسالة', emailShort:'إيميل',
  contactOptions:'طرق التواصل', saveContacts:'حفظ', emailLabel:'بريد المعلن', contact_changed:'تغيّرت بيانات حسابك. حدّث الصفحة واختر ما تريد عرضه.',
  reviewName:'نراجع الاسم الجديد قبل ظهوره في الإعلان.',
  keywordLabel:'كلمات البحث', keywordEg:'افصل بين الكلمات بفاصلة', editDetails:'تعديل التفاصيل',options:'خيارات الإعلان', keywordError:'أدخل حتى ٨ كلمات أو عبارات، كل منها حتى ٤٠ حرفاً.',
  pickMarket:'اختر دولة الإعلان', sendCode:'أرسل رمز التأكيد برسالة نصية', resendCode:'إعادة إرسال الرمز',
  confirmCode:'تأكيد الرقم', codeLabel:'رمز التأكيد', otpSending:'جارٍ إرسال الرمز…', otpChecking:'جارٍ التحقق…',
  otpSent:'أدخل الرمز المكوّن من ٦ أرقام الذي أرسلناه برسالة نصية. تنتهي صلاحيته بعد ٥ دقائق.',
  otpVerified:'✓ تم تأكيد رقم التواصل', otpAlreadyVerified:'✓ سبق أن أكّدت هذا الرقم في حسابك. يمكنك متابعة إعلانك دون رمز جديد.', verify_phone:'أكّد رقم التواصل قبل إرسال الإعلان.',
  otp_captcha:'تعذّر إكمال فحص الأمان. حدّث الصفحة وأعد المحاولة.', otp_network:'تعذّر الاتصال بخدمة التحقق. تأكد من اتصالك وحاول مجدداً.', otp_service_config:'تحتاج خدمة الرسائل في Findzia إلى مراجعة إعداداتها. حاول لاحقاً.', otp_quota:'بلغت الخدمة حدّ إرسال الرسائل. حاول لاحقاً.', smsNotice:'بطلب رسالة التحقق، توافق على مشاركة رقمك مع Google للتحقق ومنع إساءة الاستخدام.', smsTerms:'شروط الرسائل', smsPrivacy:'الخصوصية',
  otp_consent:'حدّث الصفحة واطلب رمزاً برسالة نصية.', otp_country:'استخدم رقم جوال من إحدى الدول المتاحة في Findzia.', otp_route:'خدمة الرسائل غير متاحة لهذا البلد حالياً.',
  otp_mobile:'أدخل رقم جوال يستقبل الرسائل النصية.',
  otp_wait:'انتظر انتهاء العدّاد قبل طلب رسالة أخرى.', otp_provider_restricted:'تعذّر إرسال الرمز. مزوّد الرسائل يقيّد الإرسال لهذا الرقم حالياً.',
  otp_limit:'جرّبت إرسال أكثر من رمز. انتظر قليلاً قبل المحاولة مجدداً.', otp_invalid:'تأكد من الأرقام الستة وحاول مجدداً.',
  otp_expired:'انتهت صلاحية الرمز. اطلب رمزاً جديداً.', otp_unavailable:'تعذّر طلب رسالة التحقق. مسودتك محفوظة في هذا التبويب.',
  otp_reference:'مرجع المحاولة', otp_checkbox:'أكمل فحص الأمان الظاهر لطلب الرسالة.', otp_browser:'افتح الإعلان في Safari أو Chrome واسمح بتخزين بيانات الموقع، ثم حاول مجدداً.',
  writeDraft:'إعادة المحاولة', drafting:'جارٍ قراءة صورة المنتج…', draftReady:'راجع الاسم والوصف، ثم أضف السعر.',
  draftKept:'احتفظنا بالنص الذي كتبته.', draftEmpty:'تعذّر تمييز المنتج. جرّب صورة أقرب أو اكتب التفاصيل بنفسك.',
  draft_limit:'بلغت حد اقتراحات الصور مؤقتاً. تقدر تكتب التفاصيل بنفسك.',
  draft_unavailable:'تعذّر اقتراح وصف الآن. تقدر تكتب التفاصيل أو تحاول لاحقاً.',
  report:'إبلاغ عن الإعلان', mine:'إعلاناتي', choose:'ماذا تريد أن تضيف؟', product:'منتج للبيع', productHint:'أضف صورة المنتج وسعره',
  service:'خدماتي كفنّي', serviceHint:'عرّف الناس بتخصصك ومنطقتك', changeKind:'تغيير النوع',
  price:'السعر', country:'الدولة', phone:'رقم التواصل للإعلان', whatsapp:'هذا الرقم يستقبل واتساب',
  consent:'أملك حق نشر الإعلان وأوافق على إظهار الرقم للتواصل.', rulesTitle:'ما شروط النشر؟',
  rules:'اكتب عرضاً حقيقياً واستخدم صورة واضحة تملك حق نشرها. نراجع النص والصورة قبل النشر. تُرفض الممنوعات والاحتيال والإعلانات المضللة أو المكررة. تجنّب الوثائق والعناوين الدقيقة وصور الأطفال. ينشر وليّ الأمر إعلان القاصر من حسابه وبرقم تواصله.',
  submit:'إرسال للمراجعة', again:'إضافة إعلان', productTitle:'اعرض منتجك', serviceTitle:'أضف خدمتك',
  nameProduct:'اسم المنتج', nameService:'اسمك المهني أو اسم المحل', trade:'ما الخدمة التي تقدمها؟',
  description:'وصف المنتج', area:'منطقة الخدمة', areaOpt:'المنطقة (اختياري)',
  productEg:'مثلاً، كرسي طعام من خشب البلوط', serviceEg:'مثلاً، ورشة الريان', tradeEg:'مثلاً، تصليح المكيفات وتنظيفها',
  areaEg:'مثلاً، السالمية', addPhoto:'أضف صورة المنتج', optPhoto:'أضف صورة لعملك (اختياري)', replace:'تغيير الصورة',
  preparing:'جارٍ تجهيز الصورة…', checking:'جارٍ إرسال إعلانك…', loading:'جارٍ التحميل…',
  queued:'إعلانك قيد المراجعة', queuedNote:'نراجع الإعلان بالذكاء الاصطناعي. تقدر تغلق الصفحة وتتابع النتيجة من «إعلاناتي».',
  approved:'تم نشر إعلانك', approvedNote:'إعلانك متاح الآن في البحث المحلي.', changes:'إعلانك يحتاج تعديلاً',
  rejected:'تعذّر اعتماد الإعلان', withdrawn:'تم سحب الإعلان', prohibited:'هذا النوع من السلع أو الخدمات غير مسموح به.',
  fraud:'يتضمن الإعلان مؤشرات احتيال أو انتحال أو ترويج مزعج.', unsafe:'يتضمن الإعلان محتوى غير آمن للنشر.',
  privacy:'احذف البيانات الخاصة أو صور الأشخاص والوثائق من الإعلان.', unclear:'وضّح ما تعرضه واكتب تفاصيل حقيقية يمكن فهمها.',
  photo:'أضف صورة واضحة للمنتج نفسه، من دون وثائق أو بيانات تواصل.', misleading:'راجع السعر والادعاءات وتأكد أنها تطابق العرض.',
  serviceMisleading:'راجع وصف الخدمة وتأكد أن المعلومات والوعود فيه تطابق العمل الذي تقدّمه.',
  serviceUnclear:'وضّح نوع الخدمة واذكر مثالاً على العمل الذي تنفّذه للعميل.',
  servicePhoto:'احذف الصورة أو استبدلها بصورة واضحة لعملك من دون بيانات شخصية.',
  publicLink:'فتح الإعلان', edit:'تعديل الإعلان', withdraw:'سحب الإعلان', confirmWithdraw:'سحب هذا الإعلان من البحث؟',
  cancel:'إلغاء', yesWithdraw:'نعم، اسحب الإعلان', empty:'ما عندك إعلانات إلى الآن.', sign:'تسجيل الدخول',
  signNote:'سجّل الدخول إلى Findzia لمتابعة إعلاناتك.', signDraft:'سجّل الدخول للمتابعة. حفظنا بيانات إعلانك.',
  refresh:'إعادة المحاولة', missing:'هذا الإعلان غير متاح.', unavailable:'تعذّر الاتصال. حاول مرة أخرى.',
  private_text:'ضع رقم التواصل في الخانة المخصّصة واحذف الروابط والبيانات الشخصية من النص.',
  phoneError:'تأكد من رقم التواصل ورمز الدولة.', priceError:'أدخل سعراً أكبر من صفر بعملة الدولة المحددة.',
  slow_down:'أرسلت عدة إعلانات خلال وقت قصير. حاول لاحقاً.', duplicate:'هذا الإعلان مضاف مسبقاً.',
  invalid:'راجع البيانات المطلوبة وحاول مجدداً.', call:'اتصال بالمعلن', sms:'رسالة نصية', wa:'واتساب', draftPhoto:'اختر صورة للمنتج لإعادة إرساله.',
  authStorage:'تعذّر حفظ المسودة لتسجيل الدخول. اسمح بالتخزين في المتصفح ثم حاول مجدداً.',
  productShort:'منتج', serviceShort:'خدمة', tryPhoto:'تعذّر قراءة الصورة. اختر صورة JPG أو PNG واضحة.'
 },
 en: {
  soon:'Add listing coming soon',
  sellerLabel:'Advertiser', sellerInfo:'Seller details', showName:'Show my name', showEmail:'Show my email',
 callShort:'Call', smsShort:'Text', emailShort:'Email',
  contactOptions:'Contact options', saveContacts:'Save', emailLabel:'Email advertiser', contact_changed:'Your account details changed. Refresh and select what to show.',
  reviewName:'A new public name goes through listing review.',
  keywordLabel:'Search keywords', keywordEg:'Separate keywords with commas', editDetails:'Edit details', options:'Listing options', keywordError:'Use up to 8 keywords or phrases, up to 40 characters each.',
  pickMarket:'Choose listing country', sendCode:'Send code by SMS', resendCode:'Resend code',
  confirmCode:'Verify number', codeLabel:'Verification code', otpSending:'Sending your code…', otpChecking:'Checking your code…',
  otpSent:'Enter the six-digit code we sent by SMS. It expires in five minutes.',
  otpVerified:'✓ Contact number verified', otpAlreadyVerified:'✓ You’ve already verified this number on your account. You can continue your listing without a new code.', verify_phone:'Verify the contact number before submitting your listing.',
  otp_captcha:'The security check could not finish. Refresh this page and try again.', otp_network:'Could not connect to the verification service. Check your connection and try again.', otp_service_config:'Findzia’s SMS settings need attention. Please try again later.', otp_quota:'The service has reached its SMS limit. Please try again later.', smsNotice:'Requesting an SMS shares your number with Google for verification and abuse prevention.', smsTerms:'SMS terms', smsPrivacy:'Privacy',
  otp_consent:'Refresh the page and request a code by SMS.', otp_country:'Use a mobile number from one of Findzia’s supported countries.', otp_route:'SMS delivery to this country is currently unavailable.',
  otp_mobile:'Enter a mobile number that can receive text messages.',
  otp_wait:'Wait for the countdown before requesting another text.', otp_provider_restricted:'The SMS provider currently restricts delivery to this number.',
  otp_limit:'Too many code requests. Wait before trying again.', otp_invalid:'Check the six digits and try again.',
  otp_expired:'This code has expired. Request a new one.', otp_unavailable:'Could not request the verification text. Your draft is saved in this tab.',
  otp_reference:'Reference', otp_checkbox:'Complete the security check to request your text.', otp_browser:'Open the listing in Safari or Chrome, allow site storage, and try again.',
  writeDraft:'Try again', drafting:'Reading your product photo…', draftReady:'Review the name and description, then add your price.',
  draftKept:'Your own text was kept.', draftEmpty:'We couldn’t identify the product. Try a closer photo or enter the details yourself.',
  draft_limit:'You have reached the photo suggestion limit for now. You can enter the details yourself.',
  draft_unavailable:'Couldn’t suggest a description right now. Enter the details or try again later.',
  report:'Report listing', mine:'My listings', choose:'What would you like to list?', product:'Sell a product', productHint:'Add a photo and a price',
  service:'Offer my services', serviceHint:'Tell people your trade and service area', changeKind:'Change type',
  price:'Price', country:'Country', phone:'Public contact number', whatsapp:'This number accepts WhatsApp',
  consent:'I have permission to post this listing and show this contact number.', rulesTitle:'What can I post?',
  rules:'Describe a genuine offer and use a clear photo you have permission to share. AI reviews the text and photo before publication. Prohibited goods and services, scams, misleading offers and duplicates are declined. Leave out documents, exact addresses and pictures of children. A parent or guardian should post for a minor using their own account and contact number.',
  submit:'Send for review', again:'Add a listing', productTitle:'List your product', serviceTitle:'List your service',
  nameProduct:'Product name', nameService:'Professional or business name', trade:'What service do you offer?',
  description:'Product description', area:'Service area', areaOpt:'Area (optional)', productEg:'e.g. Oak dining chair',
  serviceEg:'e.g. Green Workshop', tradeEg:'e.g. AC cleaning and repair', areaEg:'e.g. Salmiya',
  addPhoto:'Add a product photo', optPhoto:'Add a photo of your work (optional)', replace:'Change photo',
  preparing:'Preparing your photo…', checking:'Sending your listing…', loading:'Loading…',
  queued:'Your listing is in review', queuedNote:'AI is checking your listing. You can close this page and follow its progress in My listings.',
  approved:'Your listing is live', approvedNote:'People can now find it in local search.', changes:'Your listing needs a change',
  rejected:'Listing declined', withdrawn:'Listing withdrawn', prohibited:'This type of product or service is not allowed.',
  fraud:'The listing shows signs of a scam, impersonation or spam.', unsafe:'The listing contains material that is unsafe to publish.',
  privacy:'Remove personal information, documents or identifiable people.', unclear:'Describe the actual product or service in more detail.',
  photo:'Add a clear photo of the actual product, without documents or contact details.', misleading:'Check the price and make sure the claims match the offer.',
  serviceMisleading:'Check that the description and any claims match the work you offer.',
  serviceUnclear:'Name the service and give an example of the work you do for customers.',
  servicePhoto:'Remove the photo or replace it with a clear photo of your work without personal details.',
  publicLink:'View listing', edit:'Revise listing', withdraw:'Withdraw listing', confirmWithdraw:'Withdraw this listing from search?',
  cancel:'Cancel', yesWithdraw:'Yes, withdraw', empty:'You have no listings yet.', sign:'Sign in',
  signNote:'Sign in to Findzia to manage your listings.', signDraft:'Sign in to continue. Your draft is saved.',
  refresh:'Try again', missing:'This listing is unavailable.', unavailable:'Could not connect. Please try again.',
  private_text:'Use the contact field for the number and remove links or personal data from the text.',
  phoneError:'Check the contact number and dialling code.', priceError:'Enter a positive price in the selected currency.',
  slow_down:'Several listings have been submitted recently. Please try later.', duplicate:'This listing already exists.',
  invalid:'Check the required fields and try again.', call:'Call advertiser', sms:'Text message', wa:'WhatsApp', draftPhoto:'Choose a product photo before sending again.',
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
const panels = ['choose','compose','receipt','manage','contact-edit','detail'];
const draftKey = 'findzia-listing-login-draft';
let kind = '', photo = '', photoVersion = 0, preparing = false, sending = false, timer, view = '', activeId = '';
const markets = /* FINDZIA_MARKETS */ {};
delete markets.CN;
const callingCodes = {KW:965,SA:966,AE:971,QA:974,BH:973,OM:968,US:1,GB:44,DE:49,FR:33,IT:39,ES:34,NL:31,CA:1,AU:61,JP:81,KR:82,IN:91,TR:90,SG:65,EG:20,BR:55,MX:52};
function typedPhone(){
 return fields.phone.value.trim().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/^00(?=\d)/,'+');
}
function showDialPrefix(){
 const prefix=$('dial-prefix'), code=callingCodes[fields.country.value];
 prefix.textContent=code?'+'+code:'';
 prefix.hidden=!code||typedPhone().startsWith('+');
}
const savedMarket = key => {
 const code=(get(localStorage,key)||'').toUpperCase();return Object.hasOwn(markets,code)?code:'';
};
const manualCountry=savedMarket('findzia_manual_market_v1');
let preferredCountry=manualCountry||savedMarket('findzia-market-country-v1'), countryTouched=false;
let phoneRevision=0, phoneBusy=false, phoneVerified=false, challenge='', verificationId='', resendAt=0, resendTimer;
const copyFields=['title','description','keywords'];
let drafting=false, lastSuggestion={};
function previewCopy(){
 const product=kind==='product';
 $('copy-title').textContent=product?fields.title.value:'';
 $('copy-title').hidden=!product||!fields.title.value;
 $('description-preview').textContent=fields.description.value;
 $('description-preview').hidden=!product||$('copy-details').open||!fields.description.value;
}
$('copy-details').addEventListener('toggle',previewCopy);
for(const key of copyFields)fields[key].addEventListener('input',previewCopy);
form.addEventListener('invalid',event=>{const panel=event.target.closest('details');if(panel)panel.open=true;},true);
const el = (tag, text, cls) => { const e = document.createElement(tag); e.textContent = text; if(cls)e.className=cls; return e; };
function button(key, fn, cls='secondary') {
 const b=el('button',t(key),cls); b.type='button'; b.addEventListener('click',fn); return b;
}
function link(key, href, cls='secondary') {
 const a=el('a', t(key),cls); a.href=href; return a;
}
function contactLink(channel,shortLabel,label,href){
 const a=link(shortLabel,href,'contact-link');a.dataset.channel=channel;a.setAttribute('aria-label',t(label));
 const badge=el('span','','contact-icon'), ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg'), use=document.createElementNS(ns,'use');
 svg.setAttribute('class','icon');svg.setAttribute('aria-hidden','true');
 use.setAttribute('href','#contact-'+channel);svg.append(use);badge.append(svg);a.prepend(badge);return a;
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
 return ({phone:'phoneError',price:'priceError',keywords:'keywordError',consent:'invalid',market:'invalid',area:'invalid',title:'invalid',
          description:'invalid',sign_in_required:'signNote',session_expired:'signNote'})[error.code] ||
        (t(error.code)?error.code:'unavailable');
}
function token() { return root.fzAccount?.session()?.access_token || ''; }
async function request(path, options={}, privateRequest=false) {
 const headers={...options.headers};
 if(privateRequest && token()) headers.Authorization='Bearer '+token();
 const response=await fetch(api+'/api/listings'+path,{...options,headers,cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(path==='/product-draft'?45000:18000)});
 const data=await response.json();
 if(!response.ok){const e=new Error('request failed');e.code=data.detail||data.error;e.status=response.status;e.retryAfter=Number(data.retry_after)||0;throw e;}
 return data;
}
function countries(wanted) {
 let names; try{names=new Intl.DisplayNames([language],{type:'region'});}catch{}
 const select=fields.country;
 select.replaceChildren(new Option(t('pickMarket'),''),...Object.keys(markets).sort((a,b)=>(names?.of(a)||a).localeCompare(names?.of(b)||b,language)).map(c=>new Option(names?.of(c)||c,c)));
 select.value=markets[wanted]?wanted:'';
 $('currency').textContent=markets[select.value]||'';showDialPrefix();

}
async function locateCountry(){
 if(manualCountry)return;
 try{
  const res=await fetch(api+'/api/geo',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(5500)});
  if(!res.ok)return;
  const geo=await res.json(), code=String(geo.country||geo.country_code||'').toUpperCase();
  if(countryTouched||geo.source==='default'||!geo.ok)return;
  preferredCountry=Object.hasOwn(markets,code)?code:'';
  if(preferredCountry!==fields.country.value){countries(preferredCountry);resetPhone();if(kind==='product'&&preferredCountry)$('listing-options').open=false;}
 }catch{}
}
function note(id,key){
 const item=$(id);item.textContent=t(key);item.hidden=!key;
}
function post(path,data){
 return request(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)},true);
}
function saveDraft(intent='edit', strict=false){
 try{sessionStorage.setItem(draftKey,JSON.stringify({ad:payload(),at:Date.now(),intent,marketPreference:manualCountry}));return true;}
 catch{if(strict)message('authStorage');return false;}
}
function resetPhone(){
 showDialPrefix();
 phoneRevision++;phoneBusy=false;phoneVerified=false;challenge='';verificationId='';resendAt=0;
 $('phone-captcha').replaceChildren();
 $('phone-code').value='';note('phone-feedback','');renderPhone();
}
function renderPhone(){
 clearTimeout(resendTimer);
 const seconds=Math.max(0,Math.ceil((resendAt-Date.now())/1000));
 $('request-code').hidden=phoneVerified;
 $('request-code').disabled=phoneBusy||seconds>0;
 $('request-code').textContent=t(challenge?'resendCode':'sendCode')+(seconds?' ('+seconds+')':'');
 $('code-entry').hidden=!challenge||phoneVerified;
 $('confirm-code').disabled=phoneBusy;
 $('phone-feedback').parentElement.dataset.verified=String(phoneVerified);
 if(seconds)resendTimer=setTimeout(renderPhone,1000);
}
// Load the SDK on focus, before asking the server to start an SMS challenge.
let captchaSetup, warmup;
function preparePhoneAuth(){
 if (vonageTrial || !token() || phoneVerified || warmup) return;
 warmup = request('/phone/channel').then(config=>{
  if(config.available && config.provider==='firebase' && config.browser_delivery)
   return loadPhoneAuth(config);
 }).catch(()=>{warmup=undefined;});
}
fields.phone.addEventListener('focus',preparePhoneAuth);
const firebaseErrorText = {
 'captcha-check-failed':'otp_captcha', 'invalid-app-credential':'otp_captcha',
 'missing-app-credential':'otp_captcha', 'invalid-recaptcha-token':'otp_captcha',
 'invalid-phone-number':'otp_mobile', 'missing-phone-number':'otp_mobile',
 'too-many-requests':'otp_limit', 'quota-exceeded':'otp_quota',
 'sms-region-not-allowed':'otp_route', 'blocked-request':'otp_provider_restricted',
 'operation-not-allowed':'otp_service_config', 'unauthorized-domain':'otp_service_config',
 'app-not-authorized':'otp_service_config', 'recaptcha-not-enabled':'otp_service_config',
 'invalid-app-id':'otp_service_config', 'invalid-api-key':'otp_service_config', 'billing-not-enabled':'otp_service_config',
 'network-request-failed':'otp_network', 'sdk-load-failed':'otp_network', 'timeout':'otp_network',
 'missing-recaptcha-token':'otp_captcha', 'invalid-recaptcha-action':'otp_captcha',
 'web-storage-unsupported':'otp_browser', 'operation-not-supported-in-this-environment':'otp_browser',
 'invalid-origin':'otp_service_config', 'unauthorized-continue-uri':'otp_service_config',
 'SecurityError':'otp_browser', 'NotAllowedError':'otp_browser',
 'recaptcha-script-failed':'otp_captcha', 'internal-error':'otp_unavailable'
};
function deliveryReason(error) {
 const code = String(error?.code || '').replace(/^(?:auth\/)+/, '');
 const message = String(error?.message || error);
 const numeric = code.match(/^error-code:?-{0,2}(\d{1,3})$/i) ||
                 message.match(/\berror[ -]code\s*:\s*-?(\d{1,3})\b/i);
 if (numeric) return 'provider-code-' + numeric[1];
 if (Object.hasOwn(firebaseErrorText, code)) return code;
 if (/^sms-(?:unable-to-be-sent-until-this-region-enabled|not-allowed-in-this-region)\b/.test(code)) return 'sms-region-not-allowed';
 if (code.startsWith('billing-not-enabled') || code.startsWith('billing-is-not-enabled')) return 'billing-not-enabled';
 if (/^(?:timeout|timed out)\.?$/i.test(message)) return 'timeout';
 if (/recaptcha.*(?:already been rendered|could not|failed|expired)/i.test(message)) return 'recaptcha-script-failed';
 return /^(?:TypeError|SecurityError|AbortError|NotAllowedError)$/.test(error?.name) ? error.name : 'unknown';
}
async function loadPhoneAuth(config) {
 if (!captchaSetup) {
  captchaSetup = Promise.all([
   import('https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js'),
   import('https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js')
  ]).then(async ([app, sdk]) => {
   const auth = sdk.initializeAuth(app.initializeApp(config.firebase, 'listing-phone'), {persistence:sdk.inMemoryPersistence});
   auth.languageCode = language;
   // Preload Enterprise signals. Keep the SDK's standard verifier on slow networks.
   if (config.browser_delivery && typeof sdk.initializeRecaptchaConfig === 'function') {
    let timer;
    try {
     await Promise.race([sdk.initializeRecaptchaConfig(auth),
      new Promise(resolve=>{timer=setTimeout(resolve,4000);})]);
    } catch { /* verifyPhoneNumber handles provider errors and protection policy */ }
    finally { clearTimeout(timer); }
   }
   return {auth, RecaptchaVerifier:sdk.RecaptchaVerifier, PhoneAuthProvider:sdk.PhoneAuthProvider};
  }).catch(error => { captchaSetup = null; throw error.code ? error : Object.assign(new Error(), {code:'auth/sdk-load-failed'}); });
 }
 return captchaSetup;
}
async function requestSms(target, revision) {
 if (verificationOnly && vonageTrial) {
  return post('/phone/request',{...target,sms_consent:'listing-vonage-sms-v1'});
 }
 const config = await request('/phone/channel');
 if (revision !== phoneRevision) return;
 if (config.provider !== 'firebase') throw Object.assign(new Error(), {code:'otp_unavailable'});
 const data = {...target, sms_consent:'listing-firebase-sms-v1'};
 if (!config.available) return post('/phone/request', data);
 const pending = config.browser_delivery ? await post('/phone/request', {...data, browser_delivery:true}) : null;
 if (revision !== phoneRevision || pending?.verified) return pending;
 if (pending) {
  challenge=''; verificationId=''; $('phone-code').value=''; renderPhone();
 }
 const container = document.createElement('div');
 let verifier, captcha;
 let stage = 'sdk';
 const visible = pending?.visible_captcha === true;
 try {
  const {auth, RecaptchaVerifier, PhoneAuthProvider} = await loadPhoneAuth(config);
  if (revision !== phoneRevision) return;
  $('phone-captcha').appendChild(container);
  stage = 'verifier';
  verifier = new RecaptchaVerifier(auth, container, {
   size:visible?'compact':'invisible',
   callback:() => { stage = 'captcha-completed'; if(revision===phoneRevision) note('phone-feedback','otpSending'); }
  });
  // Let the SDK obtain the token exactly when needed, including checkbox fallback.
  if (visible) note('phone-feedback', 'otp_checkbox');
  stage = 'firebase-request';
  if (pending) {
   const session = await new PhoneAuthProvider(auth).verifyPhoneNumber(pending.phone, verifier);
   return {...pending, verificationId:session};
  }
  // Older API deployments accept a reCAPTCHA token during a rolling update.
  captcha = await verifier.verify();
 } catch (error) {
  const reason = deliveryReason(error);
  const code = firebaseErrorText[reason] || 'otp_unavailable';
  const reference = pending?.challenge?.slice(-8);
  if (pending) void post('/phone/delivery-failed', {challenge:pending.challenge, reason, stage}).catch(()=>{});
  throw Object.assign(new Error(), {code, reference, retryAfter:pending?.retry_after});
 } finally {
  verifier?.clear(); container.remove();
 }
 if (revision !== phoneRevision) return;
 return post('/phone/request', {...data, captcha});
}
let verificationOnly=false;
async function phoneAction(confirming=false){
 if(paused&&!verificationOnly)return;
 if(phoneBusy)return;
 if(!fields.country.value){if(!verificationOnly)$('listing-options').open=true;fields.country.reportValidity();return;}
 if(!fields.phone.reportValidity())return;
 if(verificationOnly)message('');
 if(!token()&&verificationOnly){message(root.fzAccount?'signNote':'unavailable');root.fzAccount?.open('signin');return;}
 if(!token()){await signForDraft(confirming?'edit':'verify-sms');return;}
 if(confirming&&!/^[0-9٠-٩۰-۹]{6}$/.test($('phone-code').value)){note('phone-feedback','otp_invalid');$('phone-code').focus();return;}
 const revision=phoneRevision, target={country:fields.country.value,phone:typedPhone(),language:get(localStorage,'findzia-lang')||''};
 if(verificationOnly && vonageTrial)target.provider='vonage';
 const saved=verificationOnly||saveDraft();
 phoneBusy=true;renderPhone();note('phone-feedback',confirming?'otpChecking':'otpSending');
 try{
  const result=confirming?await post('/phone/confirm',{...target,challenge,verification_id:verificationId,code:$('phone-code').value}):await requestSms(target, revision);
  if(revision!==phoneRevision)return;
  phoneVerified=result.verified===true;challenge=phoneVerified?'':result.challenge;
  verificationId=phoneVerified?'':result.verificationId||'';
  resendAt=phoneVerified?0:Date.now()+result.retry_after*1000;
  if(phoneVerified){
   note('phone-feedback',confirming?'otpVerified':'otpAlreadyVerified');
   $('phone-code').value='';message('');
  }else{
   if(verificationOnly && vonageTrial){
    $('phone-feedback').textContent=language==='ar'?'أدخل الرمز المكوّن من ٦ أرقام عند وصول الرسالة.':'Enter the six-digit code when the text arrives.';
    $('phone-feedback').hidden=false;
   }else note('phone-feedback','otpSent');
  }
 }catch(e){
  if(revision!==phoneRevision)return;
  if(e.status===401){root.fzAccount.expire();if(verificationOnly){message('signNote');root.fzAccount.open('signin');return;}await signForDraft(confirming?'edit':'verify-sms');return;}
  if(e.code==='otp_expired'){challenge='';verificationId='';}
  if(!confirming&&e.retryAfter>0)resendAt=Date.now()+e.retryAfter*1000;
  note('phone-feedback',e.code==='otp_unavailable'&&(!saved||verificationOnly)?'unavailable':errorText(e));
  if(e.reference)$('phone-feedback').append(' · '+t('otp_reference')+' '+e.reference.toUpperCase());
 }finally{
  if(revision===phoneRevision){phoneBusy=false;renderPhone();if(challenge&&!confirming)$('phone-code').focus();}
 }
}
$('request-code').onclick=()=>phoneAction();
$('confirm-code').onclick=()=>phoneAction(true);
$('phone-code').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();void phoneAction(true);}};
fields.phone.addEventListener('input',resetPhone);
async function writeDraft(){
 if(drafting||!photo||kind!=='product')return;
 const version=photoVersion, before=Object.fromEntries(copyFields.map(key=>[key,fields[key].value]));
 drafting=true;$('write-draft').hidden=true;note('draft-feedback','drafting');
 try{
  const {suggestion}=await post('/product-draft',{photo,language});
  if(version!==photoVersion)return;
  if(!suggestion){$('copy-details').open=true;note('draft-feedback','draftEmpty');return;}
  for(const name of copyFields){
   if(fields[name].value===before[name]&&(!before[name].trim()||before[name]===lastSuggestion[name])){
    fields[name].value=suggestion[name]||'';lastSuggestion[name]=fields[name].value;
   }
  }
  note('draft-feedback','');previewCopy();saveDraft();
 }catch(e){
  if(version!==photoVersion)return;
  $('copy-details').open=true;$('write-draft').hidden=false;
  note('draft-feedback',e.code==='draft_limit'?'draft_limit':'draft_unavailable');
 }finally{if(version===photoVersion){drafting=false;$('write-draft').disabled=false;}}
}
$('write-draft').onclick=writeDraft;
function configure(nextKind, focus=true) {
 kind=nextKind;
 const product=kind==='product';
 $('photo-file').required=product&&!photo;
 $('copy-details').hidden=product&&!photo;
 $('copy-details').open=!product||Boolean(fields.title.value&&!photo);
 $('copy-edit').hidden=!product;
 $('keywords-field').hidden=!product;
 fields.keywords.placeholder=t('keywordEg');
 $('listing-options').open=!product||!fields.country.value;
 previewCopy();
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
 $('draft-assist').hidden=!product||!photo;
 if(photo) $('preview').src='data:image/jpeg;base64,'+photo; else $('preview').removeAttribute('src');
 $('photo-field').querySelector('svg').hidden=!!photo;
 show('compose');
 if(focus){$('form-title').tabIndex=-1;$('form-title').focus({preventScroll:true});}
}
function clearForm() {
 form.reset(); photo=''; photoVersion++; preparing=false; sending=false;
 drafting=false;lastSuggestion={};$('write-draft').hidden=true;$('write-draft').disabled=false;note('draft-feedback','');resetPhone();
 $('submit-listing').disabled=false; countries(preferredCountry); message('');
}
document.querySelectorAll('[data-kind]').forEach(b=>b.onclick=()=>{if(b.dataset.kind!==kind)clearForm();configure(b.dataset.kind);});
$('change-kind').onclick=()=>{if(!sending)show('choose');};
fields.country.onchange=()=>{if(verificationOnly){resetPhone();return;}countryTouched=true;$('currency').textContent=markets[fields.country.value]||'';resetPhone();saveDraft();};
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
 const revision=++photoVersion;drafting=false;$('write-draft').disabled=false;note('draft-feedback','');preparing=true;$('submit-listing').disabled=true;message('preparing');
 try{const data=await shrink(file);if(revision!==photoVersion)return;photo=data;
  for(const name of copyFields)if(lastSuggestion[name]&&fields[name].value===lastSuggestion[name])fields[name].value='';
  lastSuggestion={};$('write-draft').hidden=true;configure(kind,false);message('');saveDraft();
  if(kind==='product')void writeDraft();}
 catch{if(revision===photoVersion){photo='';configure(kind,false);message('tryPhoto');}}
 finally{if(revision===photoVersion){preparing=false;$('submit-listing').disabled=false;}}
};
function profileChoices(box,selected={}){
 const member=root.fzAccount?.member?.();
 box.replaceChildren();
 for(const [key,label] of [['name','showName'],['email','showEmail']]){
  const value=member?.[key];
  if(!value||key==='email'&&/@(?:privaterelay\.appleid\.com|private\.icloud\.com)$/i.test(value))continue;
  const name='seller_'+key;
  const check=document.createElement('input');check.type='checkbox';check.name=name;
  check.value=value;check.checked=selected[name]===value;
  const caption=el('span',t(label)+' · ');caption.append(el('bdi',value));
  const row=el('label','','check');row.append(check,caption);box.append(row);
 }
 if(box.id==='seller-choices')$('seller-options').hidden=!box.childElementCount;
}
function selectedContacts(form){
 const selected=key=>form.elements[key]?.checked?form.elements[key].value:'';
 return {seller_name:selected('seller_name'),seller_email:selected('seller_email')};
}
function payload() {
 return {kind,country:fields.country.value,title:fields.title.value.trim(),description:fields.description.value.trim(),keywords:kind==='product'?fields.keywords.value.trim():'',
         ...(kind==='product'?{price:fields.price.value.trim()}:{}),area:fields.area.value.trim(),phone:typedPhone(),
         whatsapp:fields.whatsapp.checked,...selectedContacts(form),consent:fields.consent.checked,photo};
}
function fill(ad) {
 clearForm();const chosen=(ad.country||'').toUpperCase();if(markets[chosen]){countryTouched=true;countries(chosen);}photo=ad.photo||'';
 for(const name of [...copyFields,'price','area','phone'])fields[name].value=ad[name]||'';
 profileChoices($('seller-choices'),ad);showDialPrefix();fields.whatsapp.checked=!!ad.whatsapp;fields.consent.checked=!!ad.consent;configure(ad.kind);
}
async function signForDraft(intent='submit') {
 if(!root.fzAccount){message('unavailable');return;}
 if(!saveDraft(intent,true))return;
 message('signDraft');root.fzAccount.open('signin');
}
async function submit() {
 if(paused)return;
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
  else if(e.code==='verify_phone'){phoneVerified=false;renderPhone();saveDraft();message('verify_phone');$('request-code').focus();}
  else{message(errorText(e));if(['price','phone',...copyFields,'area'].includes(e.code)){const field=fields[e.code],panel=field.closest('details');if(panel)panel.open=true;field.focus();}}
 }finally{sending=false;$('submit-listing').disabled=false;$('change-kind').disabled=false;}
}
form.addEventListener('change',e=>{if(e.target!==$('phone-code')&&e.target!==$('photo-file')&&view==='compose')saveDraft();});
form.onsubmit=e=>{e.preventDefault();void submit();};
async function revise(id) {
 try{
  const ad=await request('/'+id+'/draft',{},true);
  if(activeId===id && photo)ad.photo=photo;
  history.replaceState(null,'','/sell');fill(ad);
  if(ad.kind==='product'&&!ad.photo)message('draftPhoto');
 }catch(e){manageMessage(errorText(e));}
}
function reviewReason(ad) {
 if(ad.kind==='service'){
  const serviceKey={misleading:'serviceMisleading',unclear:'serviceUnclear',photo:'servicePhoto'}[ad.reason];
  if(serviceKey)return t(serviceKey);
 }
 return t(ad.reason);
}
function showReceipt(ad, initial=true) {
 const id=ad.id;activeId=id;
 if(initial){show('receipt');$('receipt-title').focus({preventScroll:true});}
 $('receipt-title').textContent=t(ad.state);
 $('receipt-detail').textContent=ad.reason?reviewReason(ad):t(({queued:'queuedNote',approved:'approvedNote'})[ad.state]);
 const actions=$('receipt-actions');actions.replaceChildren();
 if(ad.state==='approved')actions.append(link('publicLink','/listing?id='+id,'primary'));
 if(!paused&&['changes','rejected'].includes(ad.state))actions.append(button('edit',()=>revise(id),'primary'));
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
let editingAd=null;
function editContacts(ad){
 if(!root.fzAccount?.member?.()){
  manageMessage('unavailable');$('manage-message').append(' ',button('refresh',()=>location.reload()));return;
 }
 editingAd=ad;show('contact-edit');$('editing-title').textContent=ad.title;
 $('edit-contacts').elements.whatsapp.checked=!!ad.whatsapp;
 profileChoices($('edit-choices'),ad);
 note('edit-note','');
 $('edit-contacts').elements.seller_name?.addEventListener('change',event=>{
  note('edit-note',event.target.checked&&event.target.value!==ad.seller_name?'reviewName':'');
 });
}
$('cancel-contacts').onclick=()=>manage();
$('edit-contacts').onsubmit=async event=>{
 event.preventDefault();
 const editor=event.currentTarget, save=editor.querySelector('[type=submit]');
 if(save.disabled||!editingAd)return;
 save.disabled=true;$('cancel-contacts').disabled=true;
 try{
  await post('/'+editingAd.id+'/contacts',{whatsapp:editor.elements.whatsapp.checked,...selectedContacts(editor)});
  await manage();
 }catch(error){note('edit-note',errorText(error));}
 finally{save.disabled=false;$('cancel-contacts').disabled=false;}
};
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
   if(['approved','queued'].includes(ad.state))actions.append(button('contactOptions',()=>editContacts(ad)));
   if(!paused&&['changes','rejected'].includes(ad.state))actions.append(button('edit',()=>revise(ad.id)));
   actions.append(button('withdraw',()=>withdraw(ad,actions)));
   row.append(h,el('p',t(ad.state)+(ad.reason?' · '+reviewReason(ad):'')),actions);box.append(row);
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
  $('ad-seller').hidden=!ad.seller_name;
  $('ad-seller').querySelector('bdi').textContent=ad.seller_name||'';
  const actions=$('contacts');
  const channels=el('div','','contact-channels');
  channels.append(contactLink('call','callShort','call','tel:'+ad.phone),contactLink('sms','smsShort','sms','sms:'+ad.phone));
  if(ad.whatsapp)channels.append(contactLink('wa','wa','wa','https://wa.me/'+ad.phone.slice(1)));
  actions.replaceChildren(channels);
  if(ad.seller_email){
   const href='mailto:'+encodeURIComponent(ad.seller_email).replace('%40','@');
   channels.append(contactLink('email','emailShort','emailLabel',href));
   const mail=link('emailLabel',href,'seller-email');mail.replaceChildren(el('bdi',ad.seller_email));actions.append(mail);
  }
  const report=link('report','mailto:info@findzia.com?subject='+encodeURIComponent(t('report')+' · '+id),'text-btn');
  actions.append(report);$('public-ad').hidden=false;status.hidden=true;
 }catch(e){status.textContent=t(e.status===404?'missing':'unavailable');if(e.status!==404)status.append(' ',button('refresh',detail));}
}
// Standalone check uses the regular authenticated endpoints and never restores or submits a draft.
function showVerification(){
 verificationOnly=true;
 countries(preferredCountry);
 if(vonageTrial){
  countries('KW');
  fields.country.disabled=true;
  $('sms-notice').querySelector('[data-t="smsNotice"]').textContent=language==='ar'
   ? 'بطلب الرمز، توافق على مشاركة رقمك مع Vonage لإرسال رسالة التحقق ومنع إساءة الاستخدام.'
   : 'Requesting a code shares your number with Vonage for SMS verification and abuse prevention.';
 }
 const panel=el('section','','panel');
 const check=$('phone-feedback').closest('.phone-check');
 const country=fields.country.closest('label'), phone=fields.phone.closest('label');
 form.replaceChildren(country,phone,check,$('form-message'));
 form.onsubmit=e=>{e.preventDefault();};
 panel.append(el('h1',language==='ar'?'تأكيد رقم الهاتف':'Verify phone number'),
  el('p',language==='ar'?'جرّب استلام رمز التحقق من دون نشر إعلان.':'Check SMS delivery without posting a listing.','inline-note'),form);
 root.prepend(panel);
 resetPhone();
}
async function start() {
 if(location.pathname.replace(/\/$/,'')==='/listing'){await detail();return;}
 if(paused&&params.get('view')==='verify'){
  root.fzRefineBridge={api,context:()=>({country:fields.country.value}),accountSaved:()=>[],newSearch:()=>location.assign('/?project=shop')};
  const returning=new URLSearchParams(location.hash.slice(1)).has('findzia-login');
  showVerification();
  try{await import(root.dataset.accountSrc);await root.fzAccount?.ready;}
  catch{message('unavailable');return;}
  if(token()&&returning)root.fzAccount.close();
  else if(!token())message('signNote');
  return;
 }
 const validReceipt=/^[a-f0-9]{32}$/.test(params.get('id')||'');
 if(paused&&params.get('view')!=='mine'&&!validReceipt){
  const notice=el('section','','panel');
  notice.append(el('h1',t('soon')),link('mine','/sell?view=mine','text-btn'));
  root.prepend(notice);
  return;
 }
 countries(preferredCountry);
 if(!paused)void locateCountry();
 const callback=new URLSearchParams(location.hash.slice(1)).has('findzia-login');
 const saved=get(sessionStorage,draftKey);
 let draft,intent;
 try{const value=JSON.parse(saved);if(Date.now()-value.at<86400000){draft=value.ad;intent=value.intent;if(draft&&manualCountry&&value.marketPreference!==manualCountry)draft.country=manualCountry;}}catch{}
 root.fzRefineBridge={api,context:()=>({country:fields.country.value}),accountSaved:()=>[],newSearch:()=>location.assign('/?project=shop')};
 const account=import(root.dataset.accountSrc).then(async()=>{await root.fzAccount?.ready;}).catch(()=>{});
 if(params.get('view')==='mine')show('manage');
 else if(!paused&&draft&&!params.get('id')&&(!params.has('kind')||draft.kind===params.get('kind')))fill(draft);
 else if(!paused&&['product','service'].includes(params.get('kind')))configure(params.get('kind'),false);
 await account;
 profileChoices($('seller-choices'),draft?.kind===kind?draft:{});
 if(callback&&token())root.fzAccount.close();
 if(params.get('view')==='mine'){await manage();return;}
 const id=params.get('id');
 if(validReceipt){
  if(!token()){await manage();return;}
  try{const found=await request('/'+id+'/status',{},true);showReceipt(found);return;}
  catch{}await manage();return;
 }
 if(!paused&&draft&&callback&&token()){
  if(intent!=='describe'&&kind==='product'&&photo&&!fields.title.value.trim())void writeDraft();
  if(intent==='verify-sms')await phoneAction();
  else if(intent==='describe')await writeDraft();
  else if(intent==='submit')await submit();
 }
}
void start();
