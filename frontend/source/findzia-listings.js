const api = 'https://api.findzia.com';
const root = document.getElementById('listing-app');
const $ = id => document.getElementById(id);
const paused=root.hasAttribute('data-creation-paused');
const form = $('ad-form'), fields = form.elements;
const params = new URLSearchParams(location.search);
const ownerPreview=location.pathname==='/preview/instagram';
let previewAccess='';
if(ownerPreview){params.set('kind','bulk');params.delete('view');params.delete('id');}
const get = (storage, key) => { try { return storage.getItem(key); } catch { return ''; } };
const siteLanguages='ar en fr de es it pt tr ru zh ja ko hi ur id ms nl'.split(' ');
function selectedLanguage(){
 // Carry the Arabic market landing through to this page without changing user settings.
 if(params.get('from')==='market'&&params.get('lang')==='ar')return 'ar';
 const code=(get(localStorage,'findzia-lang')||get(localStorage,'findzia-hub-language')||navigator.language||'en').toLowerCase().split('-')[0];
 return siteLanguages.includes(code)?code:'en';
}
const language=selectedLanguage();
if(location.pathname.replace(/\/$/,'')==='/listing'){
 window.FindziaIdle(()=>{if(view==='detail')location.replace('/')});
 const syncLanguage=()=>{if(language!==selectedLanguage())location.reload();};
 window.addEventListener('pageshow',syncLanguage);
 window.addEventListener('storage',event=>{if(event.key==='findzia-lang')syncLanguage();});
}
const messages = {
 ar: {
  photos:'الصور',cover:'الغلاف',setCover:'اختيار كغلاف',addMore:'إضافة',addPhotos:'إضافة صور',removePhoto:'حذف',photoLimit:'أضفنا الصور حتى الحد الأقصى، ٥ صور.',close:'إغلاق',
  browse:'تصفّح السوق',
  library:'اختر من الألبوم',libraryHint:'حتى ٥ صور',rewriteCover:'إعادة كتابة التفاصيل من الصورة',
  draftingService:'نجهّز وصف الخدمة…',serviceEmpty:'ما قدرنا نحدّد الخدمة من الصورة. اكتب وصفاً قصيراً.',
  photoHeading:'أضف صور المنتج', photoHelp:'من أول صورة نجهّز لك اسم المنتج ووصفه وتصنيفه.', startPhoto:'التقط صورة',
  soon:'إضافة الإعلانات قريبًا',
  sellerLabel:'المعلن', sellerInfo:'معلومات البائع', showName:'عرض اسمي', showEmail:'عرض بريدي الإلكتروني',
 callShort:'اتصال', smsShort:'SMS', emailShort:'إيميل',
  contactOptions:'طرق التواصل', saveContacts:'حفظ', emailLabel:'بريد المعلن', contact_changed:'تغيّرت بيانات حسابك. حدّث الصفحة واختر ما تريد عرضه.',
  reviewName:'نراجع الاسم الجديد قبل ظهوره في الإعلان.',
  keywordLabel:'كلمات البحث', keywordEg:'افصل بين الكلمات بفاصلة', editDetails:'تعديل',options:'خيارات إضافية', keywordError:'أدخل حتى ٨ كلمات أو عبارات، كل منها حتى ٤٠ حرفاً.',
  pickMarket:'اختر دولة الإعلان', sendCode:'إرسال رمز التحقق', resendCode:'إعادة إرسال الرمز',
  confirmCode:'تأكيد', codeLabel:'رمز التأكيد', otpSending:'جارٍ إرسال الرمز…', otpChecking:'جارٍ التحقق…',
  otpSent:'أدخل الرمز خلال ٥ دقائق.',
  otpVerified:'✓ تم تأكيد الرقم', otpAlreadyVerified:'✓ رقمك مؤكّد', verify_phone:'أكّد رقم التواصل قبل إرسال الإعلان.',
  otp_captcha:'تعذّر إكمال فحص الأمان. حدّث الصفحة وأعد المحاولة.', otp_network:'تعذّر الاتصال بخدمة التحقق. تأكد من اتصالك وحاول مجدداً.', otp_service_config:'تحتاج خدمة الرسائل في Findzia إلى مراجعة إعداداتها. حاول لاحقاً.', otp_quota:'بلغت الخدمة حدّ إرسال الرسائل. حاول لاحقاً.', smsNotice:'بطلب الرمز، توافق على أن تتحقق Google من رقمك وتحفظه لمنع إساءة الاستخدام. هذا الموقع محمي بواسطة reCAPTCHA.', smsTerms:'الشروط', smsPrivacy:'الخصوصية',
  otp_consent:'حدّث الصفحة واطلب رمزاً برسالة نصية.', otp_country:'استخدم رقم جوال من إحدى الدول المتاحة في Findzia.', otp_route:'خدمة الرسائل غير متاحة لهذا البلد حالياً.',
  otp_mobile:'أدخل رقم جوال يستقبل الرسائل النصية.',
  otp_wait:'انتظر انتهاء العدّاد قبل طلب رسالة أخرى.', otp_provider_restricted:'تعذّر إرسال الرمز. مزوّد الرسائل يقيّد الإرسال لهذا الرقم حالياً.',
  otp_limit:'جرّبت إرسال أكثر من رمز. انتظر قليلاً قبل المحاولة مجدداً.', otp_invalid:'تأكد من الأرقام الستة وحاول مجدداً.',
  otp_expired:'انتهت صلاحية الرمز. اطلب رمزاً جديداً.', otp_unavailable:'تعذّر طلب رسالة التحقق. مسودتك محفوظة في هذا التبويب.',
  otp_reference:'مرجع المحاولة', otp_checkbox:'أكمل فحص الأمان الظاهر لطلب الرسالة.', otp_browser:'افتح الإعلان في Safari أو Chrome واسمح بتخزين بيانات الموقع، ثم حاول مجدداً.',
  writeDraft:'إعادة المحاولة', drafting:'نكتب عنوان إعلانك ووصفه…', draftReady:'راجع الاسم والوصف، ثم أضف السعر.',
  draftKept:'احتفظنا بالنص الذي كتبته.', draftEmpty:'تعذّر تمييز المنتج. جرّب صورة أقرب أو اكتب التفاصيل بنفسك.',
  draft_limit:'بلغت حد اقتراحات الصور مؤقتاً. تقدر تكتب التفاصيل بنفسك.',
  draft_unavailable:'تعذّر اقتراح وصف الآن. تقدر تكتب التفاصيل أو تحاول لاحقاً.',
  report:'إبلاغ عن الإعلان', mine:'إعلاناتي', choose:'شنو تبي تعلن عنه؟', product:'بيع منتج', productHint:'صوّره ونكتب لك الإعلان',
  service:'عرض خدمة', serviceHint:'مهنتك أو نشاطك', changeKind:'تغيير نوع الإعلان',
  price:'السعر', country:'الدولة', phone:'رقم الهاتف للتحقق', contact_required:'اختر وسيلة تواصل واحدة على الأقل.',
  consent:'أوافق على', termsLabel:'شروط الاستخدام', and:'و', privacyLabel:'سياسة الخصوصية', listingTerm:'يظهر إعلانك لمدة ٣٠ يومًا من تاريخ النشر، ويمكنك سحبه في أي وقت.', rulesTitle:'ما شروط النشر؟',
  rules:'اكتب عرضاً حقيقياً واستخدم صورة واضحة تملك حق نشرها. نراجع النص والصورة قبل النشر. تُرفض الممنوعات والاحتيال والإعلانات المضللة أو المكررة. تجنّب الوثائق والعناوين الدقيقة وصور الأطفال. ينشر وليّ الأمر إعلان القاصر من حسابه.',
  submit:'إرسال للمراجعة', again:'إضافة إعلان', productTitle:'تفاصيل المنتج', serviceTitle:'تفاصيل الخدمة',
  nameProduct:'اسم المنتج', nameService:'اسمك أو اسم المحل', trade:'ما الخدمة التي تقدمها؟',
  description:'وصف المنتج', area:'منطقة الخدمة', areaOpt:'المنطقة (اختياري)',
  productEg:'مثلاً، كرسي طعام من خشب البلوط', serviceEg:'مثلاً، علي', tradeEg:'مثلاً، تصليح المكيفات وتنظيفها',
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
  publicLink:'شاهد إعلانك في السوق', previewListing:'معاينة الإعلان', privateLabel:'معاينة خاصة', privateNote:'إعلانك غير منشور. هذه المعاينة لك فقط.', edit:'تعديل', withdraw:'سحب الإعلان', confirmWithdraw:'سحب هذا الإعلان من البحث؟',
  cancel:'إلغاء', yesWithdraw:'نعم، اسحب الإعلان', empty:'ما عندك إعلانات إلى الآن.', sign:'تسجيل الدخول',
  signNote:'سجّل الدخول إلى Findzia لمتابعة إعلاناتك.',
  refresh:'إعادة المحاولة', missing:'هذا الإعلان غير متاح.', unavailable:'تعذّر الاتصال. حاول مرة أخرى.',
  private_text:'ضع رقم التواصل في الخانة المخصّصة واحذف الروابط والبيانات الشخصية من النص.',
  phoneError:'تأكد من رقم التواصل ورمز الدولة.', priceError:'أدخل سعراً أكبر من صفر بعملة الدولة المحددة.',
  slow_down:'أرسلت عدة إعلانات خلال وقت قصير. حاول لاحقاً.', duplicate:'هذا الإعلان مضاف مسبقاً.',
  invalid:'راجع البيانات المطلوبة وحاول مجدداً.', call:'اتصال بالمعلن', sms:'رسالة نصية', wa:'واتساب', draftPhoto:'اختر صورة للمنتج لإعادة إرساله.',
  authStorage:'تعذّر حفظ المسودة لتسجيل الدخول. اسمح بالتخزين في المتصفح ثم حاول مجدداً.',
  productShort:'منتج', serviceShort:'خدمة', tryPhoto:'تعذّر قراءة الصورة. اختر صورة JPG أو PNG واضحة.'
 },
 en: {
  photos:'Photos',cover:'Cover',setCover:'Make cover',addMore:'Add',addPhotos:'Add photos',removePhoto:'Remove',photoLimit:'Added photos up to the five-photo limit.',close:'Close',
  browse:'Browse marketplace',
  library:'Choose from library',libraryHint:'Up to 5 photos',rewriteCover:'Rewrite from photo',
  draftingService:'Preparing your service description…',serviceEmpty:'We couldn’t identify the service. Add a short description.',
  photoHeading:'Add product photos', photoHelp:'We’ll suggest a title, description and category from your first photo.', startPhoto:'Take a photo',
  soon:'Add listing coming soon',
  sellerLabel:'Advertiser', sellerInfo:'Seller details', showName:'Show my name', showEmail:'Show my email',
 callShort:'Call', smsShort:'Text', emailShort:'Email',
  contactOptions:'Contact options', saveContacts:'Save', emailLabel:'Email advertiser', contact_changed:'Your account details changed. Refresh and select what to show.',
  reviewName:'A new public name goes through listing review.',
  keywordLabel:'Search keywords', keywordEg:'Separate keywords with commas', editDetails:'Edit', options:'More options', keywordError:'Use up to 8 keywords or phrases, up to 40 characters each.',
  pickMarket:'Choose listing country', sendCode:'Send verification code', resendCode:'Resend code',
  confirmCode:'Verify', codeLabel:'Verification code', otpSending:'Sending your code…', otpChecking:'Checking your code…',
  otpSent:'Enter the code within 5 minutes.',
  otpVerified:'✓ Number verified', otpAlreadyVerified:'✓ Number verified', verify_phone:'Verify the contact number before submitting your listing.',
  otp_captcha:'The security check could not finish. Refresh this page and try again.', otp_network:'Could not connect to the verification service. Check your connection and try again.', otp_service_config:'Findzia’s SMS settings need attention. Please try again later.', otp_quota:'The service has reached its SMS limit. Please try again later.', smsNotice:'By requesting a code, you agree that Google verifies and stores your number to prevent abuse. This site is protected by reCAPTCHA.', smsTerms:'Terms', smsPrivacy:'Privacy',
  otp_consent:'Refresh the page and request a code by SMS.', otp_country:'Use a mobile number from one of Findzia’s supported countries.', otp_route:'SMS delivery to this country is currently unavailable.',
  otp_mobile:'Enter a mobile number that can receive text messages.',
  otp_wait:'Wait for the countdown before requesting another text.', otp_provider_restricted:'The SMS provider currently restricts delivery to this number.',
  otp_limit:'Too many code requests. Wait before trying again.', otp_invalid:'Check the six digits and try again.',
  otp_expired:'This code has expired. Request a new one.', otp_unavailable:'Could not request the verification text. Your draft is saved in this tab.',
  otp_reference:'Reference', otp_checkbox:'Complete the security check to request your text.', otp_browser:'Open the listing in Safari or Chrome, allow site storage, and try again.',
  writeDraft:'Try again', drafting:'Writing your title and description…', draftReady:'Review the name and description, then add your price.',
  draftKept:'Your own text was kept.', draftEmpty:'We couldn’t identify the product. Try a closer photo or enter the details yourself.',
  draft_limit:'You have reached the photo suggestion limit for now. You can enter the details yourself.',
  draft_unavailable:'Couldn’t suggest a description right now. Enter the details or try again later.',
  report:'Report listing', mine:'My listings', choose:'What would you like to list?', product:'Sell a product', productHint:'Snap a photo. We’ll write the ad.',
  service:'Offer a service', serviceHint:'Your skills or business', changeKind:'Change listing type',
  price:'Price', country:'Country', phone:'Phone number for verification', contact_required:'Choose at least one contact method.',
  consent:'I agree to the', termsLabel:'Terms of Use', and:'and ', privacyLabel:'Privacy Policy', listingTerm:'Your listing stays live for 30 days from publication. You can withdraw it anytime.', rulesTitle:'What can I post?',
  rules:'Describe a genuine offer and use a clear photo you have permission to share. AI reviews the text and photo before publication. Prohibited goods and services, scams, misleading offers and duplicates are declined. Leave out documents, exact addresses and pictures of children. A parent or guardian should post for a minor using their own account.',
  submit:'Send for review', again:'Add a listing', productTitle:'Product details', serviceTitle:'Service details',
  nameProduct:'Product name', nameService:'Name or business', trade:'What service do you offer?',
  description:'Product description', area:'Service area', areaOpt:'Area (optional)', productEg:'e.g. Oak dining chair',
  serviceEg:'e.g. Ali', tradeEg:'e.g. AC cleaning and repair', areaEg:'e.g. Salmiya',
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
  publicLink:'View in Marketplace', previewListing:'Preview listing', privateLabel:'Private preview', privateNote:'Your listing isn’t live. Only you can see this preview.', edit:'Edit', withdraw:'Withdraw listing', confirmWithdraw:'Withdraw this listing from search?',
  cancel:'Cancel', yesWithdraw:'Yes, withdraw', empty:'You have no listings yet.', sign:'Sign in',
  signNote:'Sign in to Findzia to manage your listings.',
  refresh:'Try again', missing:'This listing is unavailable.', unavailable:'Could not connect. Please try again.',
  private_text:'Use the contact field for the number and remove links or personal data from the text.',
  phoneError:'Check the contact number and dialling code.', priceError:'Enter a positive price in the selected currency.',
  slow_down:'Several listings have been submitted recently. Please try later.', duplicate:'This listing already exists.',
  invalid:'Check the required fields and try again.', call:'Call advertiser', sms:'Text message', wa:'WhatsApp', draftPhoto:'Choose a product photo before sending again.',
  authStorage:'The browser could not keep your draft for sign-in. Enable browser storage and try again.',
  productShort:'Product', serviceShort:'Service', tryPhoto:'Could not read the photo. Try a clear JPG or PNG.'
 }
};
// Public listing actions follow the same language as the ad.
const actionsByLanguage={
 fr:['Appeler','SMS','E-mail','Signaler l’annonce','Mes annonces','Annonceur'],
 de:['Anrufen','SMS','E-Mail','Anzeige melden','Meine Anzeigen','Anbieter'],
 es:['Llamar','SMS','Correo','Reportar anuncio','Mis anuncios','Anunciante'],
 it:['Chiama','SMS','Email','Segnala annuncio','I miei annunci','Inserzionista'],
 pt:['Ligar','SMS','E-mail','Denunciar anúncio','Meus anúncios','Anunciante'],
 tr:['Ara','Mesaj','E-posta','İlanı bildir','İlanlarım','İlan sahibi'],
 ru:['Звонок','СМС','Почта','Пожаловаться','Мои объявления','Автор'],
 zh:['致电','短信','电子邮件','举报广告','我的广告','发布者'],
 ja:['電話','SMS','メール','掲載内容を報告','自分の掲載情報','掲載者'],
 ko:['전화','문자','이메일','광고 신고','내 광고','게시자'],
 hi:['कॉल','संदेश','ईमेल','विज्ञापन की शिकायत करें','मेरे विज्ञापन','विज्ञापनदाता'],
 ur:['کال','پیغام','ای میل','اشتہار کی رپورٹ کریں','میرے اشتہارات','اشتہار دینے والا'],
 id:['Telepon','SMS','Email','Laporkan iklan','Iklan saya','Pengiklan'],
 ms:['Telefon','SMS','E-mel','Laporkan iklan','Iklan saya','Pengiklan'],
 nl:['Bellen','Sms','E-mail','Advertentie melden','Mijn advertenties','Adverteerder']
};
if(actionsByLanguage[language]){
 const [callShort,smsShort,emailShort,report,mine,sellerLabel]=actionsByLanguage[language];
 messages[language]={callShort,smsShort,emailShort,report,mine,sellerLabel,call:callShort,sms:smsShort,emailLabel:emailShort};
}
Object.assign(messages.en,{bulk:'Add multiple products',bulkHint:'Photos, Excel or CSV',importIg:'Sell from Instagram',importIgHint:'Turn your posts into listings',expired:'Expired'});
Object.assign(messages.ar,{bulk:'إضافة عدة منتجات',bulkHint:'صور أو ملفات Excel وCSV',importIg:'من إنستغرام إلى السوق',importIgHint:'حوّل منشوراتك إلى إعلانات',expired:'انتهى العرض'});
const t = key => messages[language]?.[key] || messages.en[key] || '';
document.documentElement.lang = language;
document.documentElement.dir = ['ar','ur'].includes(language) ? 'rtl' : 'ltr';
document.title = t('again')+' · Findzia';
root.dataset.lang = language;
root.dataset.theme = document.documentElement.dataset.findziaTheme || 'light';
document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
const panels = ['choose','compose','receipt','manage','contact-edit','detail','messages'];
let editId=params.get('view')==='edit'&&/^[a-f0-9]{32}$/.test(params.get('id')||'')?params.get('id'):'';
let revision='',originals=[];
messages.ar.edit_changed='تغيّر الإعلان. افتحه من إعلاناتي مرة ثانية.';
messages.en.edit_changed='This listing has changed. Reopen it from My listings.';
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
let phoneRevision=0, phoneBusy=false, phoneVerified=false, challenge='', resendAt=0, resendTimer;
const copyFields=['title','description','keywords'];
let drafting=false, lastDraftAt=0, lastSuggestion={};
const suggestedFields=()=>kind==='service'?['description']:copyFields;
const generatedFields=()=>suggestedFields().filter(key=>fields[key].value===lastSuggestion[key]);
function draftFields(){
 const generated=generatedFields();
 if(kind==='product'&&listingCategory.path&&!listingCategory.manual)generated.push('market_path');
 return generated;
}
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
// The listing layout uses storefront paths, not the raw product search topic IDs.
const categoryTree=/* FINDZIA_LISTING_CATEGORIES */ [];
const categoryName=sayFlow('التصنيف','Category');
const categoryNodes=new Map();
function indexCategories(rows,parent=''){
 for(const [key,en,ar,children=[]] of rows){
  const path=parent?parent+'.'+key:key;
  categoryNodes.set(path,{path,en,ar,label:sayFlow(ar,en),children});
  indexCategories(children,path);
 }
}
indexCategories(categoryTree);
function ancestors(path){
 const parts=[];
 while(categoryNodes.has(path)){
  parts.unshift(categoryNodes.get(path));
  path=path.substring(0,path.lastIndexOf('.'));
 }
 return parts;
}
function categoryText(path){
 return ancestors(path).map(item=>item.label).join(language==='ar'?' ‹ ':' › ');
}
function categoryField(box,onChange){
 let value='',manual=false;
 const header=el('span',categoryName),hint=el('small','');
 const trigger=el('button','','category-trigger'),trail=el('span','');
 box.classList.add('category-field');
 trigger.type='button';trigger.setAttribute('aria-haspopup','dialog');
 trail.setAttribute('aria-live','polite');
 header.append(hint);trigger.append(trail);box.append(header,trigger);
 function set(path,chosen=false,fromText=false){
  value=categoryNodes.has(path)?path:'';
  manual=!!value&&chosen;
  hint.textContent=value&&!manual?(fromText?sayFlow('من نص المنشور','From post text'):sayFlow('اقتراح الذكاء الاصطناعي','AI suggestion')):'';
  trail.textContent=categoryText(value)||sayFlow('اختر التصنيف','Choose category');
  trigger.setAttribute('aria-label',categoryName+' · '+trail.textContent);
 }
 trigger.onclick=()=>chooseCategory(value,path=>{set(path,true);onChange();});
 set('');
 return {set,get path(){return value;},get manual(){return manual;},
  suggest(path,fromText=false){if(!manual)set(path,false,fromText);}};
}
function chooseCategory(initial,apply){
 const dialog=el('dialog','','category-dialog');
 dialog.setAttribute('aria-label',categoryName);
 const head=el('div','','category-head'),search=el('input','');
 const close=button('close',()=>dialog.close(),'text-btn');
 head.append(el('strong',categoryName),close);
 search.type='search';search.maxLength=100;search.placeholder=sayFlow('ابحث في التصنيفات','Search categories');
 search.setAttribute('aria-label',search.placeholder);
 const levels=el('div','','category-levels'),results=el('div','','category-results');
 const confirm=el('button',sayFlow('اعتماد التصنيف','Use category'),'primary');
 confirm.type='button';confirm.onclick=()=>{if(path){apply(path);dialog.close();}};
 let path=initial;
 function render(){
  levels.replaceChildren();
  const selected=ancestors(path);
  let rows=categoryTree,parent='';
  for(let depth=0;rows.length;depth++){
   const label=el('label',depth===0?sayFlow('القسم الرئيسي','Main category'):
     depth===1?sayFlow('القسم الفرعي','Subcategory'):sayFlow('ضمن ','Within ')+selected[depth-1].label);
   const select=el('select','');
   select.add(new Option(sayFlow('اختر','Choose'),''));
   for(const [id] of rows){
    const item=categoryNodes.get(parent?parent+'.'+id:id);
    select.add(new Option(item.label,item.path));
   }
   select.value=selected[depth]?.path||'';
   const prefix=parent;
   select.onchange=()=>{
    path=select.value||prefix;
    render();
    const controls=levels.querySelectorAll('select');
    controls[depth].focus({preventScroll:true});
    (controls[depth+1]||controls[depth]).scrollIntoView({block:'nearest'});
   };
   label.append(select);levels.append(label);
   if(!selected[depth])break;
   parent=selected[depth].path;rows=selected[depth].children;
  }
  confirm.disabled=!path;
 }
 const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u064b-\u065f\u0640]/g,'').trim();
 search.oninput=()=>{
  const query=normalize(search.value);
  levels.hidden=confirm.hidden=!!query;results.hidden=!query;
  results.replaceChildren();
  if(!query)return;
  const words=query.split(/\s+/),matches=[];
  for(const item of categoryNodes.values()){
   const names=normalize(item.ar+' '+item.en);
   item.searchText??=normalize(ancestors(item.path).map(n=>n.ar+' '+n.en).join(' '));
   if(words.every(word=>item.searchText.includes(word)))
    matches.push({item,rank:[item.en,item.ar].some(x=>normalize(x)===query)?0:words.some(w=>names.includes(w))?1:2});
  }
  for(const {item} of matches.sort((a,b)=>a.rank-b.rank).slice(0,60)){
   const option=el('button',categoryText(item.path));option.type='button';
   option.onclick=()=>{
    path=item.path;search.value='';search.oninput();render();
    const last=levels.querySelector('label:last-child select');
    last.focus();last.scrollIntoView({block:'nearest'});
   };
   results.append(option);
  }
  if(!matches.length)results.append(el('p',sayFlow('لا توجد نتائج','No results')));
  results.scrollTop=0;
 };
 results.hidden=true;render();
 dialog.append(head,search,levels,results,confirm);
 dialog.onclose=()=>dialog.remove();
 document.body.append(dialog);dialog.showModal();
}
const listingCategory=categoryField($('listing-category'),()=>saveDraft());
function contactLink(channel,shortLabel,label,href){
 const a=link(shortLabel,href,'contact-link');a.dataset.channel=channel;a.setAttribute('aria-label',t(label));
 const badge=el('span','','contact-icon');
 badge.append(contactIcon(channel));a.prepend(badge);return a;
}
function contactIcon(channel){
 const ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg'), use=document.createElementNS(ns,'use');
 svg.setAttribute('class','icon');svg.setAttribute('aria-hidden','true');
 use.setAttribute('href','#contact-'+channel);svg.append(use);return svg;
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
 return ({phone:'phoneError',price:'priceError',keywords:'keywordError',market_path:'invalid',consent:'invalid',market:'invalid',area:'invalid',title:'invalid',
          description:'invalid',sign_in_required:'signNote',session_expired:'signNote'})[error.code] ||
        (t(error.code)?error.code:'unavailable');
}
function token() { return root.fzAccount?.session()?.access_token || ''; }
const draftRequestMs=45000;
async function request(path, options={}, privateRequest=false) {
 const headers={...options.headers};
 if(privateRequest && token()) headers.Authorization='Bearer '+token();
 const slow=path.endsWith('-draft')||path==='/bulk/import'||path.startsWith('/bulk/instagram');
 const response=await fetch(api+'/api/listings'+path,{...options,headers,cache:'no-store',credentials:'omit',signal:options.signal??AbortSignal.timeout(slow?draftRequestMs:18000)});
 const data=await response.json();
 if(!response.ok){const e=new Error('request failed');e.code=data.detail||data.error;e.status=response.status;e.retryAfter=Number(data.retry_after)||0;throw e;}
 return data;
}
function countries(wanted) {
 let names; try{names=new Intl.DisplayNames([language],{type:'region'});}catch{}
 const select=fields.country;
 select.replaceChildren(new Option(t('pickMarket'),''),...Object.keys(markets).sort((a,b)=>(names?.of(a)||a).localeCompare(names?.of(b)||b,language)).map(c=>new Option(names?.of(c)||c,c)));
 select.value=markets[wanted]?wanted:'';
 if(!verificationOnly)$('currency').textContent=markets[select.value]||'';
 showDialPrefix();

}
async function locateCountry(){
 if(manualCountry)return;
 try{
  const res=await fetch(api+'/api/geo',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(5500)});
  if(!res.ok)return;
  const geo=await res.json(), code=String(geo.country||geo.country_code||'').toUpperCase();
  if(countryTouched||geo.source==='default'||!geo.ok)return;
  preferredCountry=Object.hasOwn(markets,code)?code:'';
  if(preferredCountry!==fields.country.value){countries(preferredCountry);resetPhone();if(preferredCountry&&!verificationOnly)$('listing-options').open=false;}
 }catch{}
}
function note(id,key){
 const item=$(id);item.textContent=t(key);item.hidden=!key;
}
function post(path,data){
 if(path==='/bulk/instagram-login'||path==='/bulk/instagram')data={...data,preview_access:previewAccess};
 return request(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)},true);
}
function saveDraft(intent='edit', strict=false){
 if(kind==='bulk'||editId)return true;
 try{sessionStorage.setItem(draftKey,JSON.stringify({ad:payload(),generated:draftFields(),pending:drafting,lastDraftAt,at:Date.now(),intent,marketPreference:manualCountry}));return true;}
 catch{if(strict)message('authStorage');return false;}
}
// Keep the label on the action even when the resend countdown re-renders.
let phoneActionButton=null;
function showAction(button,label,done=false){
 if(!button.hasAttribute('data-activity'))button.dataset.restLabel=button.textContent;
 button.dataset.activity=done?'done':'busy';
 button.setAttribute('aria-live','polite');
 button.setAttribute('aria-busy',String(!done));
 button.textContent=label;
}
function clearAction(button){
 if(!button?.hasAttribute('data-activity'))return;
 button.removeAttribute('aria-live');
 button.removeAttribute('aria-busy');
 button.textContent=button.dataset.restLabel;
 delete button.dataset.activity;
 delete button.dataset.restLabel;
}
async function showDone(button,label){
 showAction(button,label,true);
 await new Promise(resolve=>setTimeout(resolve,450));
}
function finishPhoneAction(){
 clearAction(phoneActionButton);
 phoneActionButton=null;
 phoneBusy=false;
}
function resetPhone(){
 showDialPrefix();
 phoneRevision++;finishPhoneAction();phoneVerified=false;challenge='';resendAt=0;
 $('phone-code').value='';note('phone-feedback','');renderPhone();
}
function needsPhone(){
 return verificationOnly||fields.whatsapp.checked||fields.allow_call.checked||fields.allow_sms.checked;
}
function contactReady(){
 return !!token()&&(!needsPhone()||phoneVerified);
}
function retryTime(when){
 const at=new Date(Math.ceil(when/60000)*60000);
 return at.toLocaleString(language==='ar'?'ar-KW':'en-GB',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
}
function renderPhone(){
 const required=needsPhone();
 fields.phone.closest('label').hidden=!required;
 fields.phone.required=required;
 fields.phone.disabled=!required;
 $('request-code').closest('.phone-check').hidden=!required;
 if(!verificationOnly)$('listing-channels').inert=phoneBusy;
 const guest=!token();
 const notice=$('sms-notice').querySelector('[data-t="smsNotice"]');
 const loginText=sayFlow('الرمز للدخول أو إنشاء حساب. ','Your code signs you in or creates an account. ');
 notice.textContent=(guest?loginText:'')+t('smsNotice');
 $('social-login').hidden=!guest||!!challenge||phoneBusy||verificationOnly;
 clearTimeout(resendTimer);
 const seconds=Math.max(0,Math.ceil((resendAt-Date.now())/1000));
 if(!verificationOnly){
  $('publish').hidden=!contactReady();
  fields.consent.disabled=!contactReady();
 }
 $('request-code').hidden=phoneVerified;
 $('request-code').disabled=preparing||drafting||phoneBusy||seconds>0;
 if(phoneActionButton!==$('request-code'))$('request-code').textContent=t(challenge?'resendCode':'sendCode')+(seconds?' ('+(seconds>120?retryTime(resendAt):seconds)+')':'');
 $('code-entry').hidden=!challenge||phoneVerified;
 $('request-code').classList.toggle('resending',!!challenge);
 $('sms-notice').hidden=!!challenge;
 $('confirm-code').disabled=phoneBusy;
 $('phone-code').readOnly=phoneBusy;
 $('phone-feedback').parentElement.dataset.verified=String(phoneVerified);
 stepButtons();
 if(seconds)resendTimer=setTimeout(renderPhone,seconds>180?60000:1000);
}
let verificationOnly=false, loginPanel;
const socialLabel=()=>sayFlow('الدخول بحساب Google أو Apple','Sign in with Google or Apple');
$('social-login').textContent=socialLabel();
$('social-login').onclick=()=>signForDraft('contact');
async function requestSMS(path,target,login,revision){
 const active=()=>revision===phoneRevision && login===!token();
 return routedSMS(path,target,login,post,active,()=>showAction(phoneActionButton,sayFlow('جارٍ تأكيد الإرسال…','Finishing up…')));
}
async function routedSMS(path,target,login,send,active,finishing){
 const start=await send(path+'/request',{...target,sms_consent:login?'listing-firebase-vonage-login-v2':'listing-firebase-vonage-sms-v2'});
 if(!active())throw Object.assign(new Error(),{code:'session_changed'});
 if(start.provider!=='firebase'||start.verified)return start;
 const sdk=await import('/sms/delivery-v2.js').catch(()=>null);
 const delivery=sdk ? await sdk.sendFirebase(start.firebase,start.phone,language,active) : {failure:'sdk-unavailable'};
 if(!active())throw Object.assign(new Error(),{code:'session_changed'});
 if(delivery.verification_id)finishing();
 return send(path+'/delivery',{...target,challenge:start.challenge,...delivery});
}
async function phoneAction(confirming=false){
 if(!needsPhone())return;
 if((paused&&!verificationOnly)||(confirming&&(!challenge||phoneVerified)))return;
 if(phoneBusy||preparing||drafting)return;
 if(!fields.country.value){fields.country.reportValidity();return;}
 if(!fields.phone.reportValidity())return;
 if(!verificationOnly&&!confirming&&!describeChannels(form,true))return;
 if(verificationOnly)message('');
 const login=!token();
 if(login&&!root.fzAccount?.acceptPhoneLogin){message('unavailable');return;}
 const path=login?'/phone/login':'/phone';
 countryTouched=true;
 if(confirming&&!/^[0-9٠-٩۰-۹]{6}$/.test($('phone-code').value)){note('phone-feedback','otp_invalid');$('phone-code').focus();return;}
 const revision=phoneRevision, target={country:fields.country.value,phone:typedPhone(),language:get(localStorage,'findzia-lang')||''};
 const saved=verificationOnly||saveDraft();
 phoneBusy=true;
 phoneActionButton=$(confirming?'confirm-code':'request-code');
 note('phone-feedback','');
 showAction(phoneActionButton,t(confirming?'otpChecking':'otpSending'));
 renderPhone();
 try{
  const result=confirming
   ? await post(path+'/confirm',{...target,challenge,code:$('phone-code').value})
   : await requestSMS(path,target,login,revision);
  if(revision!==phoneRevision)return;
  if(login&&result.verified){
   if(!confirming||!root.fzAccount.acceptPhoneLogin(result)){resetPhone();message('unavailable');return;}
   if(!verificationOnly)profileChoices($('seller-choices'),selectedContacts(form));
  }
  if(result.verified===true||(!confirming&&result.challenge)){
   await showDone(phoneActionButton,result.verified===true?sayFlow('تم التحقق','Verified'):sayFlow('تم إرسال الرمز','Code sent'));
   if(revision!==phoneRevision)return;
  }
  phoneVerified=result.verified===true;challenge=phoneVerified?'':result.challenge;
  resendAt=phoneVerified?0:Date.now()+result.retry_after*1000;
  if(phoneVerified){
   countryTouched=true;
   note('phone-feedback',confirming?'otpVerified':'otpAlreadyVerified');
   $('phone-code').value='';message('');
   if(verificationOnly&&editId){location.reload();return;}
   if(verificationOnly&&params.get('view')!=='verify'){
    loginPanel.hidden=true;
    if(params.get('view')==='messages')void startChat();
    else void manage();
    return;
   }
   if(!verificationOnly&&view==='compose'&&step===contactStep())goStep(step+1);
  }else{
   $('phone-code').value='';
   note('phone-feedback','otpSent');
  }
 }catch(e){
  if(revision!==phoneRevision)return;
  if(e.status===401){root.fzAccount.expire();resetPhone();message('verify_phone');return;}
  if(e.code==='otp_expired'){challenge='';}
  if(confirming&&e.code==='otp_invalid')$('phone-code').value='';
  if(!confirming&&e.retryAfter>0)resendAt=Date.now()+e.retryAfter*1000;
  note('phone-feedback',e.code==='otp_unavailable'&&(!saved||verificationOnly)?'unavailable':errorText(e));
 }finally{
  if(revision===phoneRevision){finishPhoneAction();renderPhone();if(challenge&&!confirming)$('phone-code').focus();}
 }
}
$('request-code').onclick=()=>phoneAction();
$('confirm-code').onclick=()=>phoneAction(true);
function checkCompletedCode(event){
 const input=$('phone-code');
 if(event.isComposing||phoneBusy||!challenge||phoneVerified)return;
 input.value=input.value.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16));
 if(/^[0-9]{6}$/.test(input.value))void phoneAction(true);
}
$('phone-code').addEventListener('input',checkCompletedCode);
$('phone-code').addEventListener('compositionend',checkCompletedCode);
$('phone-code').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();void phoneAction(true);}};
fields.phone.addEventListener('input',resetPhone);
function setDrafting(active){
 drafting=active;
 $('compose').toggleAttribute('data-drafting',active);
 $('copy-inputs').setAttribute('aria-busy',String(active));
 for(const key of copyFields){
  const field=fields[key];
  field.toggleAttribute('data-writing',active&&suggestedFields().includes(key)&&!field.value);
 }
}
// A manual edit takes precedence over both the preview and the suggestion.
$('copy-inputs').addEventListener('input',event=>event.target.removeAttribute('data-writing'));
async function writeDraft(rewrite=false){
 if(drafting||!photo||sending)return;
 const version=photoVersion, service=kind==='service', keys=suggestedFields();
 const before=Object.fromEntries(keys.map(key=>[key,fields[key].value]));
 setDrafting(true);$('submit-listing').disabled=true;renderPhone();
 $('write-draft').hidden=true;note('draft-feedback','preparing');
 try{
  // The API admits one photo per five seconds. Only the current cover may use the next slot.
  const wait=Math.min(5300,lastDraftAt+5300-Date.now());
  if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait));
  if(version!==photoVersion)return;
  lastDraftAt=Date.now();
  note('draft-feedback',service?'draftingService':'drafting');
  const {suggestion}=await post(service?'/service-draft':'/product-draft',{photo,language});
  if(version!==photoVersion)return;
  if(!suggestion){
   $('copy-details').open=true;$('write-draft').hidden=false;
   note('draft-feedback',service?'serviceEmpty':'draftEmpty');return;
  }
  if(!service)listingCategory.suggest(suggestion.market_path);
  for(const name of keys){
   if(fields[name].value===before[name]&&(rewrite||!before[name].trim()||before[name]===lastSuggestion[name])){
    fields[name].value=suggestion[name]||'';lastSuggestion[name]=fields[name].value;
    if(fields[name].value&&matchMedia('(prefers-reduced-motion: no-preference)').matches){
     fields[name].animate?.([{boxShadow:'0 0 0 3px #52bf9459'}, {boxShadow:'0 0 0 0 #52bf9400'}],
      {duration:720,delay:keys.indexOf(name)*100,easing:'ease-out'});
    }
   }
  }
  note('draft-feedback','');previewCopy();
  if(!fields.title.value.trim())$('copy-details').open=true;
 }catch(e){
  if(version!==photoVersion)return;
  $('copy-details').open=true;$('write-draft').hidden=false;
  note('draft-feedback',e.code==='draft_limit'?'draft_limit':'draft_unavailable');
 }finally{
  if(version===photoVersion){
   setDrafting(false);$('submit-listing').disabled=preparing;renderPhone();saveDraft();
  }
 }
}
$('write-draft').onclick=()=>writeDraft();
$('rewrite-cover').onclick=()=>{$('photo-editor').close();void writeDraft(true);};
function configure(nextKind) {
 kind=nextKind;
 const product=kind==='product';
 const first=product&&!photo;
 $('compose').dataset.kind=kind;
 $('service-fields').hidden=product;
 if(product){
  $('copy-inputs').prepend($('name-field'));
  $('market-fields').append($('area-field'));
 }else{
  $('service-fields').append($('name-field'),$('area-field'));
 }
 $('compose').dataset.stage=first?'photo':nextKind;
 $('photo-start').hidden=!first;
 $('form-top').hidden=first;
 $('photo-field').hidden=first;
 $('ad-details').hidden=first;
 $('ad-details').disabled=first;
 $('copy-details').hidden=first;
 $('copy-details').open=!product||Boolean(photo&&!fields.title.value&&!preparing);
 $('copy-edit').hidden=!product;
 $('keywords-field').hidden=!product;
 $('listing-category').hidden=!product;
 fields.keywords.placeholder=t('keywordEg');
 $('listing-options').open=false;
 $('phone-fields').prepend(fields.country.closest('label'));
 $('market-fields').hidden=!product;
 $('listing-options').hidden=!product&&$('seller-options').hidden;
 previewCopy();
 $('form-title').textContent=t(product?'productTitle':'serviceTitle');
 $('title-label').textContent=t(product?'nameProduct':'nameService');
 fields.title.placeholder=t(product?'productEg':'serviceEg');
 $('description-label').textContent=t(product?'description':'trade');
 fields.description.placeholder=product?'':t('tradeEg');
 $('area-label').textContent=t(product?'areaOpt':'area'); fields.area.placeholder=t('areaEg');
 fields.description.required=fields.area.required=!product;
 fields.price.required=product; $('price-wrap').hidden=!product;
 renderPhotos();
 $('draft-assist').hidden=!photo;
 renderPhone();
 show('compose');
 goStep(first?1:2);
}
function clearForm() {
 form.reset();listingCategory.set('');describeChannels(form); extras=[];uploadRevision++;note('photo-feedback','');photo=''; photoVersion++; preparing=false; sending=false;
 setDrafting(false);lastSuggestion={};$('write-draft').hidden=true;$('write-draft').disabled=false;note('draft-feedback','');resetPhone();
 $('submit-listing').disabled=false; $('take-photo').value='';countries(preferredCountry); message('');
}
document.querySelectorAll('[data-kind]').forEach(b=>b.onclick=()=>{if(b.dataset.kind!==kind)clearForm();configure(b.dataset.kind);});
$('bulk-choice').onclick=()=>location.assign('/sell?kind=bulk');
$('change-kind').onclick=()=>{if(!sending)show('choose');};
fields.country.onchange=()=>{countryTouched=true;if(verificationOnly){resetPhone();return;}$('currency').textContent=markets[fields.country.value]||'';resetPhone();saveDraft();};
const maxPhotos=5;
let extras=[], selectedPhoto=0, uploadRevision=0;
const images=()=>photo?[photo,...extras]:[];
const dataUrl=data=>'data:image/jpeg;base64,'+data;
function renderPhotos(){
 const list=images();
 $('photo-strip').dataset.count=list.length;
 $('photo-total').textContent=list.length+' / '+maxPhotos;
 $('add-photos').hidden=list.length>=maxPhotos;
 $('photo-label').textContent=t(list.length===1?'addPhotos':list.length?'addMore':kind==='service'?'optPhoto':'addPhoto');
 $('photo-strip').classList.toggle('empty',!list.length);
 $('photo-thumbs').replaceChildren(...list.map((data,index)=>{
  const btn=button('photos',()=>{
   if(preparing||sending)return;
   selectedPhoto=index;
   $('preview').src=dataUrl(data);
   $('photo-name').textContent=index?t('photos')+' · '+(index+1):t('cover');
   $('make-cover').hidden=!index;
   $('rewrite-cover').hidden=!!index||drafting;
   $('photo-editor').showModal();
  },'photo-tile');
  const img=new Image();img.src=dataUrl(data);img.alt=index?t('photos')+' '+(index+1):t('cover');
  btn.replaceChildren(img);
  if(!index)btn.append(el('span',t('cover')));
  return btn;
 }));
}
function updatePhotos(list){
 const next=list[0]||'',changed=next!==photo,first=!photo;
 photo=next;extras=list.slice(1);
 if(changed){
  ++photoVersion;setDrafting(false);note('draft-feedback','');$('write-draft').hidden=true;
  // Clear generated copy immediately, including when an extra photo becomes the cover.
  for(const key of generatedFields())fields[key].value='';
  listingCategory.suggest('');lastSuggestion={};previewCopy();
  $('submit-listing').disabled=preparing;
  $('copy-details').open=true;
 }
 if(first||!photo)configure(kind);else renderPhotos();
 $('draft-assist').hidden=!photo;
 if(changed&&photo&&((kind==='product'&&!listingCategory.path)||suggestedFields().some(key=>!fields[key].value.trim())))void writeDraft();
 else renderPhone();
 if(first&&photo){$('form-title').tabIndex=-1;$('form-title').focus({preventScroll:true});}
 saveDraft();
}
$('close-photo').onclick=()=>$('photo-editor').close();
$('photo-editor').onclose=()=>$('preview').removeAttribute('src');
$('make-cover').onclick=()=>{
 const list=images();list.unshift(...list.splice(selectedPhoto,1));
 $('photo-editor').close();updatePhotos(list);
};
$('delete-photo').onclick=()=>{
 const list=images();list.splice(selectedPhoto,1);
 $('photo-editor').close();note('photo-feedback','');updatePhotos(list);
};
$('snap-camera').onchange=$('take-photo').onchange=$('photo-file').onchange=$('replace-file').onchange=async event=>{
 const input=event.target, files=Array.from(input.files), replace=input.id==='replace-file';
 input.value='';
 if(!files.length||sending||preparing)return;
 if(replace)$('photo-editor').close();
 const revision=++uploadRevision, list=images(), room=replace?1:maxPhotos-list.length;
 const feedback=key=>$('photo-field').hidden?message(key):note('photo-feedback',key);
 preparing=true;$('submit-listing').disabled=true;renderPhone();
 const photoLabel=input.closest('#photo-start label')?.querySelector('[data-t]');
 if(photoLabel){
  message('');input.disabled=true;showAction(photoLabel,t('preparing'));
 }else feedback('preparing');
 try{
  for(const file of files.slice(0,room)){
   const data=await shrink(file);
   if(revision!==uploadRevision)return;
   if(replace)list[selectedPhoto]=data;else list.push(data);
  }
  message('');note('photo-feedback','');
  updatePhotos(list);
  if(files.length>room)feedback('photoLimit');
 }catch{if(revision===uploadRevision)feedback('tryPhoto');}
 finally{if(photoLabel){clearAction(photoLabel);input.disabled=false;}
 if(revision===uploadRevision){preparing=false;$('submit-listing').disabled=drafting;renderPhone();}}
};
function gallery(ad,id){
 const rail=$('gallery'),dots=$('gallery-dots'),count=1+(ad.extra_count||0);
 rail.hidden=false;dots.hidden=count===1;
 const buttons=[];
 for(let i=0;i<count;i++){
  const img=i?new Image():$('detail-photo');
  img.hidden=false;img.alt=ad.title+' · '+(i+1);
  img.src=api+'/api/listings/'+id+'/photo'+(i?'?position='+i:'');
  if(i)rail.append(img);
  const dot=button('photos',()=>rail.scrollTo({left:rail.clientWidth*i,behavior:'instant'}),'gallery-dot');
  dot.setAttribute('aria-label',t('photos')+' '+(i+1));dot.textContent='';
  dots.append(dot);buttons.push(dot);
 }
 rail.onscroll=()=>{
  const active=Math.round(rail.scrollLeft/rail.clientWidth);
  buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===active)));
 };
 requestAnimationFrame(rail.onscroll);
}
const channelsList=[
 ['allow_chat','chat',sayFlow('مراسلة عبر فايندزيا','Findzia messages')],
 ['whatsapp','wa',sayFlow('واتساب','WhatsApp')],
 ['allow_call','call',sayFlow('مكالمات هاتفية','Phone calls')],
 ['allow_sms','sms',sayFlow('رسائل نصية','SMS')]
];
function contactRow(icon,caption,input){
 const row=el('label','','contact-method');
 input.setAttribute('role','switch');
 row.append(contactIcon(icon),caption,input);
 return row;
}
function buildChannels(box){
 const owner=box.closest('form'),group=el('div','','contact-methods');
 group.setAttribute('role','group');group.setAttribute('aria-label',t('contactOptions'));
 for(const [key,icon,label] of channelsList){
  const input=el('input','');input.type='checkbox';input.name=key;
  input.defaultChecked=key==='allow_chat';
  group.append(contactRow(icon,el('span',label),input));
 }
 const hint=el('p','','channel-hint');hint.setAttribute('role','status');
 box.append(group,hint);
 group.addEventListener('change',()=>{
  describeChannels(owner);
  if(owner===form)renderPhone();
 });
 describeChannels(owner);
}
function selectedMethods(owner){
 return channelsList.filter(([key])=>owner.elements[key].checked);
}
function describeChannels(owner,validate=false){
 const hint=owner.querySelector('.channel-hint'), methods=selectedMethods(owner);
 const publicNumber=methods.some(([key])=>key!=='allow_chat');
 const valid=!!methods.length||!!owner.elements.seller_email?.checked;
 hint.classList.toggle('warning',!valid);
 hint.textContent=!valid?t('contact_required'):!publicNumber?
  sayFlow('لا تحتاج إلى رقم هاتف.','No phone number needed.'):
  owner.elements.allow_call.checked?sayFlow('سيظهر رقمك للمشترين.','Buyers can see your number.'):
  sayFlow('عند تفعيل واتساب أو الرسائل، يظهر رقمك وقد يتصل بك المشتري.','WhatsApp or SMS reveals your number. Buyers may still call you.');
 if(validate&&!valid)owner.elements.allow_chat.focus();
 return valid;
}
function setChannels(owner,ad){
 for(const [key] of channelsList)owner.elements[key].checked=!!(ad[key]??(key==='allow_chat'));
 describeChannels(owner);
}
buildChannels($('listing-channels'));
buildChannels($('edit-channels'));
function profileChoices(box,selected={}){
 const member=root.fzAccount?.member?.();
 const owner=box.closest('form'),group=owner.querySelector('.contact-methods');
 group.querySelector('[name=seller_email]')?.closest('label').remove();
 box.replaceChildren();
 for(const [key,label] of [['name','showName'],['email','showEmail']]){
  const value=member?.[key];
  if(!value||key==='email'&&/@(?:privaterelay\.appleid\.com|private\.icloud\.com)$/i.test(value))continue;
  const name='seller_'+key;
  const check=document.createElement('input');check.type='checkbox';check.name=name;
  check.value=value;check.checked=selected[name]===value;
  if(key==='email'){
   const caption=el('span',sayFlow('البريد الإلكتروني','Email'));
   caption.append(el('small',value));group.append(contactRow('email',caption,check));continue;
  }
  const caption=el('span',t(label)+' · ');caption.append(el('bdi',value));
  const row=el('label','','check');row.append(check,caption);box.append(row);
 }
 describeChannels(owner);
 if(box.id==='seller-choices'){
  $('seller-options').hidden=!box.childElementCount;
  $('listing-options').hidden=kind==='service'&&!box.childElementCount;
 }
}
function selectedContacts(form){
 const selected=key=>form.elements[key]?.checked?form.elements[key].value:'';
 return {seller_name:selected('seller_name'),seller_email:selected('seller_email'),
  ...Object.fromEntries(channelsList.map(([key])=>[key,form.elements[key].checked]))};
}
function payload() {
 return {kind,country:fields.country.value,title:fields.title.value.trim(),description:fields.description.value.trim(),keywords:kind==='product'?fields.keywords.value.trim():'',
         ...(kind==='product'?{price:fields.price.value.trim(),...(listingCategory.path?{market_path:listingCategory.path}:{})}:{}),area:fields.area.value.trim(),phone:needsPhone()?typedPhone():'',
         ...selectedContacts(form),consent:fields.consent.checked,photo,extra_photos:extras};
}
function fill(ad,generated=[]) {
 clearForm();const chosen=(ad.country||'').toUpperCase();if(markets[chosen]){countryTouched=true;countries(chosen);}photo=ad.photo||'';extras=photo&&Array.isArray(ad.extra_photos)?ad.extra_photos.slice(0,4):[];
 for(const name of [...copyFields,'price','area','phone'])fields[name].value=ad[name]||'';
 profileChoices($('seller-choices'),ad);showDialPrefix();setChannels(form,ad);fields.consent.checked=!!ad.consent;
 configure(ad.kind);
 // Earlier browser drafts did not record which product fields came from the cover.
 const keys=Array.isArray(generated)?generated:ad.kind==='product'&&photo?copyFields:[];
 if(ad.kind==='product')listingCategory.set(ad.market_path,!keys.includes('market_path'));
 for(const key of suggestedFields())if(keys.includes(key))lastSuggestion[key]=fields[key].value;
}
function listingSignInCopy(){
 const saved=kind!=='bulk'&&!editId;
 return {
  title:sayFlow('سجّل دخولك لإكمال إعلانك','Sign in to finish your listing'),
  note:saved?sayFlow('حفظنا مسودتك. يمكنك متابعة رسائلك وإدارة إعلاناتك من حسابك.','Your draft is saved. Manage your listings and messages from your account.'):
   sayFlow('تابع رسائلك وأدر إعلاناتك من حسابك.','Manage your listings and messages from your account.'),
  apple:sayFlow('المتابعة باستخدام Apple','Continue with Apple'),
  google:sayFlow('المتابعة باستخدام Google','Continue with Google')
 };
}
async function signForDraft(intent='submit') {
 if(!root.fzAccount){message('unavailable');return;}
 if(!saveDraft(intent,true))return;
 message('');
 root.fzRefineBridge.listingSignIn=listingSignInCopy();
 root.fzAccount.open('signin');
}
async function submit() {
 if(paused)return;
 if(sending||preparing||drafting||phoneBusy)return;
 if(!contactReady()){goStep(contactStep());if(!token())void signForDraft('contact');return;}
 if(!describeChannels(form)){goStep(contactStep());describeChannels(form,true);return;}
 if(!confirmConsent()||!form.reportValidity())return;
 if(kind==='product'&&!photo){message('photo');$('take-photo').focus();return;}
 sending=true;stepButtons();$('ad-details').inert=true;$('submit-listing').disabled=true;$('change-kind').disabled=true;message('');
 const action=$('submit-listing');
 showAction(action,editId?sayFlow('جارٍ إرسال التعديلات…','Sending changes…'):t('checking'));
 try{
  const body=payload();
  if(editId){
   if(!revision)throw {code:'edit_changed'};
   const ref=photo=>{const index=originals.indexOf(photo);return index<0?photo:{original:index}};
   body.revision=revision;body.photo=ref(photo);body.extra_photos=extras.map(ref);
  }
  const data=await post(editId?'/'+editId+'/edit':extras.length?'/gallery':'',body);
  if(!editId){
   sellerStats.received(data,kind);
   try{sessionStorage.removeItem(draftKey);}catch{}
  }
  history.replaceState(null,'','/sell?id='+encodeURIComponent(data.id));
  if(data.id&&['approved','queued'].includes(data.state))await showDone(action,sayFlow('تم الاستلام','Received'));
  showReceipt(data);
 }catch(e){
  $('ad-details').inert=false;
  if(e.status===401){root.fzAccount.expire();resetPhone();goStep(contactStep());message('signNote');}
  else if(e.code==='verify_phone'){resetPhone();goStep(3);saveDraft();message('verify_phone');$('request-code').focus();}
  else{
   const name=e.code;
   if(name==='market_path'){goStep(2);$('listing-category').querySelector('button').focus();}
   else if(['price','phone',...copyFields,'area'].includes(name)){
    goStep(name==='phone'||(name==='area'&&kind==='product')?3:2);
    const field=fields[name],panel=field.closest('details');if(panel)panel.open=true;field.focus();
   }
   message(errorText(e));
  }
 }finally{clearAction(action);sending=false;$('ad-details').inert=false;stepButtons();$('submit-listing').disabled=false;$('change-kind').disabled=false;}
}
form.addEventListener('change',e=>{if(e.target!==$('phone-code')&&e.target.type!=='file'&&view==='compose')saveDraft();});
form.onsubmit=e=>{e.preventDefault();if(step!==4){stepForward();return;}void submit();};
async function editListing(){
 show('manage');manageMessage('loading');
 if(!token()){$('manage').hidden=true;showVerification();return;}
 try{
  const ad=await request('/'+editId+'/edit',{},true);
  revision=ad.revision;
  originals=[ad.photo,...ad.extra_photos].filter(Boolean);
  if(!ad.photo&&activeId===editId&&photo){ad.photo=photo;ad.extra_photos=extras;}
  fill(ad);
  $('submit-listing').textContent=sayFlow('حفظ وإرسال للمراجعة','Save and submit for review');
  if(ad.kind==='product'&&!ad.photo)message('draftPhoto');
  else if(params.get('contact')==='phone')goStep(3);
 }catch(e){
  manageMessage(errorText(e));
  $('my-items').replaceChildren(link('mine','/sell?view=mine'));
 }
}
function reviewReason(ad) {
 if(ad.kind==='service'){
  const serviceKey={misleading:'serviceMisleading',unclear:'serviceUnclear',photo:'servicePhoto'}[ad.reason];
  if(serviceKey)return t(serviceKey);
 }
 return t(ad.reason);
}
// Public links use the same listing sheet as the marketplace. Unpublished
// entries can only be fetched through the authenticated owner endpoint.
function listingViewAction(ad,primary=false){
 const {id,state}=ad;
 if(state==='approved')return link('publicLink','/listing?from=market&id='+id+(language==='ar'?'&lang=ar':''),primary?'primary':'secondary');
 if(!['queued','changes','rejected'].includes(state)||!window.FindziaPreviewDraft)return null;
 const note=state==='queued'?sayFlow('هذه المعاينة لك فقط.','Only you can see this preview.'):t('privateNote');
 const trigger=button('previewListing',()=>{
  window.FindziaPreviewDraft(trigger,id,t('privateLabel'),note,async()=>{
   if(!token())throw Error('sign in required');
   const draft=await request('/'+id+'/edit',{},true);
   // Moderation can remove images. Only reuse the submitting tab's own
   // photos for this receipt. Never pass private contact or edit fields on.
   const album=draft.photo?[draft.photo,...(draft.extra_photos||[])]:
    view==='receipt'&&id===activeId?images():[];
   const {title,description,country,area,price,offer_until,seller_name}=draft;
   return {title,description,country,area,price,offer_until,seller_name,currency:markets[country],
    photos:album.slice(0,maxPhotos).map(dataUrl)};
  });
 });
 return trigger;
}
function showReceipt(ad, initial=true) {
 const id=ad.id;activeId=id;
 if(initial){show('receipt');$('receipt-title').focus({preventScroll:true});}
 $('receipt').dataset.success=String(['approved','queued'].includes(ad.state));
 if(ad.state==='queued'){
  if(initial){
   successReceipt(sayFlow('تم استلام إعلانك بنجاح','Listing received'),sayFlow('إعلانك قيد المراجعة. تقدر تتابع حالته من «إعلاناتي».','Your listing is under review. Track its status in My listings.'));
   const preview=listingViewAction(ad);
   if(preview)$('receipt-actions').firstElementChild.after(preview);
  }
  timer=setTimeout(()=>poll(id),4000);return;
 }
 $('receipt-title').textContent=t(ad.state);
 $('receipt-detail').textContent=ad.reason?reviewReason(ad):t(({queued:'queuedNote',approved:'approvedNote'})[ad.state]);
 const actions=$('receipt-actions');actions.replaceChildren();

 if(!paused&&['changes','rejected'].includes(ad.state))actions.append(button('edit',()=>{
  editId=id;history.replaceState(null,'','/sell?view=edit&id='+id);void editListing();
 },'primary'));
 const action=listingViewAction(ad,true);
 if(action)actions.append(action);
 if(!paused&&ad.state==='approved')actions.append(link('edit','/sell?view=edit&id='+id));
 actions.append(link('mine','/sell?view=mine'));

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
 setChannels($('edit-contacts'),ad);
 profileChoices($('edit-choices'),ad);
 const box=$('edit-channels');
 box.querySelector('a')?.remove();
 for(const name of ['allow_call','allow_sms','whatsapp']){
  $('edit-contacts').elements[name].closest('label').hidden=ad.has_phone===0;
 }
 if(ad.has_phone===0){
  const add=el('a',sayFlow('إضافة رقم هاتف','Add a phone number'));
  add.href='/sell?view=edit&id='+ad.id+'&contact=phone';
  box.append(add);
 }
 note('edit-note','');
 $('edit-contacts').elements.seller_name?.addEventListener('change',event=>{
  note('edit-note',event.target.checked&&event.target.value!==ad.seller_name?'reviewName':'');
 });
}
$('cancel-contacts').onclick=()=>manage();
$('edit-contacts').onsubmit=async event=>{
 event.preventDefault();
 const editor=event.currentTarget, save=editor.querySelector('[type=submit]');
 if(save.disabled||!editingAd||!describeChannels(editor,true))return;
 save.disabled=true;$('cancel-contacts').disabled=true;
 showAction(save,sayFlow('جارٍ الحفظ…','Saving…'));
 try{
  await post('/'+editingAd.id+'/contacts',selectedContacts(editor));
  await showDone(save,sayFlow('تم الحفظ','Saved'));
  await manage();
 }catch(error){note('edit-note',errorText(error));}
 finally{clearAction(save);save.disabled=false;$('cancel-contacts').disabled=false;}
};
function manageMessage(key){const node=view==='receipt'?$('receipt-detail'):$('manage-message');node.textContent=t(key);}
async function withdraw(ad, actions) {
 actions.replaceChildren(el('span',t('confirmWithdraw')),button('yesWithdraw',async()=>{
  try{await request('/'+ad.id+'/withdraw',{method:'POST'},true);await manage();}
  catch(e){manageMessage(errorText(e));}
 }),button('cancel',manage));
}
async function manage() {
 show('manage');if(!$('manage').querySelector('.chat-inbox'))$('manage-message').before(chatLink());const box=$('my-items');box.replaceChildren();manageMessage('loading');
 if(!token()){$('manage').hidden=true;showVerification();return;}
 try{
  const {items}=await request('/mine',{},true);if(view!=='manage')return;
  manageMessage(items.length?'':'empty');
  for(const ad of items){
   const row=el('article','','mine-row'), h=el('h2',ad.title);h.dir='auto';
   const actions=el('div','','actions');
   const action=listingViewAction(ad);
   if(action)actions.append(action);
   if(['approved','queued'].includes(ad.state))actions.append(button('contactOptions',()=>editContacts(ad)));
   if(!paused&&['approved','queued','changes','rejected'].includes(ad.state))actions.append(link('edit','/sell?view=edit&id='+ad.id));
   actions.append(button('withdraw',()=>withdraw(ad,actions)));
   row.append(h,el('p',t(ad.state)+(ad.reason?' · '+reviewReason(ad):'')),actions);
   if(ad.published||ad.offer_until){
    const dates=[listingDates(ad,language)];
    if(ad.expires_at&&!ad.offer_until&&ad.state==='approved'){
     dates.push(sayFlow('ينتهي في ','Expires ')+new Intl.DateTimeFormat(language,{dateStyle:'medium'}).format(ad.expires_at*1000));
    }
    actions.before(el('small',dates.join(' · ')));
   }
   box.append(row);
  }
  if(items.some(x=>x.state==='queued'))timer=setTimeout(manage,7000);
 }catch(e){
  if(e.status===401&&root.fzAccount){root.fzAccount.expire();return manage();}
  manageMessage(errorText(e));box.append(button('refresh',manage));
 }
}
// Show available copy immediately. A new language can take a few seconds on first view.
async function refreshCopy(path,active,render){
 for(const delay of [1500,2500,4000,6500,10000,15000,20000]){
  await new Promise(resolve=>setTimeout(resolve,delay));
  if(!active())return;
  try{
   const data=await request(path);
   if(!active())return;
   render(data);
   if(!data.translating)return;
  }catch(e){
   if(e.status===404){render(null);return;}
   if(e.status&&e.status<500)return;
  }
 }
}
function renderListingText(ad){
 $('ad-title').textContent=ad.title;document.title=ad.title+' · Findzia';
 $('ad-description').textContent=ad.description;$('ad-description').hidden=!ad.description;
 const english=language==='en'?null:ad.english;
 $('ad-english').hidden=!english?.title&&!english?.description;
 for(const key of ['title','description']){
  const node=$('english-'+key);
  node.textContent=english?.[key]||'';node.hidden=!node.textContent;
 }
 const place=new Intl.DisplayNames([language],{type:'region'}).of(ad.country.toUpperCase());
 $('ad-area').textContent=[ad.area,place].filter(Boolean).join(' · ');
}
async function detail() {
 show('detail');
 if(params.get('from')==='market'){
  const home=document.querySelector('.listing-header .home');
  home.href='/marketplace';
  if(document.referrer){
   const ref=new URL(document.referrer);
   const products=['/','/home','/home/','/index.html'].includes(ref.pathname);
   if(ref.origin===location.origin&&(products||['/marketplace','/marketplace/'].includes(ref.pathname))){
    if(products)home.href='/';
    if(history.length>1)home.onclick=e=>{e.preventDefault();history.back();};
   }
  }
 } const status=$('detail-status');status.textContent=t('loading');
 const id=params.get('id');if(!/^[a-f0-9]{32}$/.test(id||'')){status.textContent=t('missing');return;}
 // Shared links use the same sheet as cards. Keep the standalone fallback for older browsers.
 if(window.FindziaPublicListing?.(root,id,()=>{
  const home=document.querySelector('.listing-header .home');
  if(home.onclick)home.click();else location.replace('/marketplace');
 })){
  $('detail').hidden=true;
  return;
 }
 try{
  const path='/'+id+'?lang='+language;
  const ad=await request(path);
  renderListingText(ad);
  if(ad.translating)void refreshCopy(path,()=>view==='detail',fresh=>{
   if(fresh){
    renderListingText(fresh);
    $('gallery').querySelectorAll('img').forEach((img,i)=>img.alt=fresh.title+' · '+(i+1));
   }
   else{$('public-ad').hidden=true;status.textContent=t('missing');status.hidden=false;}
  });
  $('ad-dates').textContent=listingDates(ad,language);$('ad-dates').hidden=!$('ad-dates').textContent;
  $('ad-price').textContent=ad.price?new Intl.NumberFormat(language,{style:'currency',currency:ad.currency}).format(ad.price):'';$('ad-price').hidden=!ad.price;
  if(ad.has_photo)gallery(ad,id);
  $('ad-seller').hidden=!ad.seller_name;
  $('ad-seller').querySelector('bdi').textContent=ad.seller_name||'';
  const actions=$('contacts');
  const channels=el('div','','contact-channels');
  const phone=ad.contact_phone||ad.phone;
  if(phone&&(ad.allow_call??true))channels.append(contactLink('call','callShort','call','tel:'+phone));
  if(phone&&(ad.allow_sms??true))channels.append(contactLink('sms','smsShort','sms','sms:'+phone));
  if(phone&&ad.whatsapp)channels.append(contactLink('wa','wa','wa','https://wa.me/'+phone.slice(1)));
  actions.replaceChildren();
  if(ad.allow_chat??true)actions.append(chatLink(id));
  actions.append(channels);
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
// Recheck the current tab's session when returning from the browser's page cache.
if(params.get('view')==='mine'){
 window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
}
function showVerification(){
 if(loginPanel){
  const phoneLogin=loginPanel.querySelector('details');
  if(phoneLogin)phoneLogin.open=false;
  loginPanel.hidden=false;resetPhone();return;
 }
 verificationOnly=true;
 countries(preferredCountry);
 $('choose').hidden=true;
 $('change-kind').hidden=true;
 const panel=el('section','','panel');
 loginPanel=panel;
 const check=$('phone-feedback').closest('.phone-check');
 const country=fields.country.closest('label'), phone=fields.phone.closest('label');
 form.replaceChildren(country,phone,check,$('form-message'));
 form.onsubmit=e=>{e.preventDefault();void phoneAction(!!challenge);};
 const verify=params.get('view')==='verify';
 phone.querySelector('[data-t="phone"]').textContent=sayFlow('رقم الهاتف','Phone number');
 const heading=verify?sayFlow('تأكيد رقم الهاتف','Verify phone number'):params.get('view')==='messages'?sayFlow('رسائلي','My messages'):t('mine');
 panel.append(el('h1',heading),form);
 if(!token()){
  const alternate=stepAction(socialLabel(),()=>root.fzAccount?.open('signin'));
  const inbox=params.get('view')==='messages';
  if(inbox||params.get('view')==='mine'){
   panel.classList.add('inbox-login');
   const phoneLogin=el('details'),prompt=el('summary',sayFlow('الدخول برقم الهاتف','Sign in with phone'));
   phoneLogin.append(prompt,form);
   if(inbox){
    alternate.className='primary';
    panel.prepend(contactIcon('email'));
    panel.append(el('p',chatLabels().login),alternate);
   }else{
    panel.append(el('p',sayFlow('سجّل الدخول بنفس الحساب اللي نشرت فيه إعلانك.','Sign in with the account you used to post your listing.')));
    if(root.fzAccount?.mountSignIn)root.fzAccount.mountSignIn(panel);
    else panel.append(stepAction(t('refresh'),()=>location.reload()));
   }
   panel.append(phoneLogin);
  }else panel.append(el('p',sayFlow('إذا أعلنت بحساب Google أو Apple، ادخل بنفس الحساب.','For listings created with Google or Apple, use the same account.'),'inline-note'),alternate);
 }
 root.prepend(panel);
 resetPhone();
}
$('close-photo').setAttribute('aria-label',t('close'));
async function unlockPreview(){
 const key='fz-owner-preview';
 // Keep the preview proof separate from the seller's session so the original
 // Instagram sign-in flow is still available during testing.
 const call=(path,body)=>request(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
 async function authorize(access){
  if(!access)return false;
  const result=await call('/bulk/instagram-preview',{preview_access:access});
  if(result.allowed!==true)return false;
  previewAccess=access;
  return true;
 }
 // Never discard a valid preview login on a temporary outage. A regular
 // session is only usable if the server independently verifies the owner.
 try{if(await authorize(get(sessionStorage,key)))return;}
 catch(e){if(e.status===403)try{sessionStorage.removeItem(key);}catch{}}
 try{
  const saved=JSON.parse(get(sessionStorage,'findzia-account-v1-session'));
  if(saved?.expires_at*1000>Date.now()&&await authorize(saved.access_token))return;
 }catch{}
 const say=sayFlow;
 const panel=el('form','','panel');
 panel.id='preview-lock';
 const title=el('h1',say('دخول خاص','Private access'));
 const label=el('label',say('رقم الموبايل','Mobile number'));
 const phone=el('input','');
 phone.type='tel';phone.dir='ltr';phone.autocomplete='tel';phone.placeholder='+965';phone.required=true;
 label.append(phone);
 const otpLabel=el('label',say('رمز التحقق','Verification code'));
 const otp=el('input','');otp.inputMode='numeric';otp.autocomplete='one-time-code';otp.maxLength=6;otp.dir='ltr';
 otpLabel.append(otp);otpLabel.hidden=true;
 const send=el('button',t('sendCode'),'primary');
 const edit=el('button',say('تغيير الرقم أو إعادة الإرسال','Change number or resend'),'text-btn');
 edit.type='button';edit.hidden=true;
 const status=el('small',say('بنرسل لك رمز دخول فايندزيا برسالة نصية.','We’ll text you a Findzia sign-in code.'));
 status.setAttribute('role','status');
 const notice=$('sms-notice').cloneNode(true);
 notice.removeAttribute('id');
 for(const part of notice.querySelectorAll('[data-t]'))part.textContent=t(part.dataset.t);
 panel.append(title,label,otpLabel,status,send,edit,notice);
 root.prepend(panel);
 // start() waits for a human here. The form is ready, even if the user
 // leaves it open, switches apps for the SMS or has to wait before retrying.
 document.documentElement.removeAttribute('data-listing-start');
 const digits=value=>value.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16));
 const initialStatus=status.textContent;
 let ticket='',retryTimer,waiting;
 function resetWait(){
  clearTimeout(retryTimer);
  if(waiting)document.removeEventListener('visibilitychange',waiting);
  waiting=null;
  if(!ticket&&panel.isConnected){
   send.disabled=false;
   send.textContent=t('sendCode');
   status.textContent=initialStatus;
  }
 }
 function waitUntil(seconds){
  const until=Date.now()+seconds*1000;
  const update=()=>{
   clearTimeout(retryTimer);
   const left=Math.ceil((until-Date.now())/1000);
   if(left<=0){resetWait();return;}
   send.disabled=true;
   send.textContent=left>120?say('الإرسال متوقف مؤقتاً','Sending temporarily paused'):
    say('إعادة الإرسال بعد '+flowCount(left)+' ثانية','Retry in '+left+'s');
   retryTimer=setTimeout(update,left>120?(left-120)*1000:1000);
  };
  waiting=update;
  document.addEventListener('visibilitychange',waiting);
  update();
 }
 phone.oninput=()=>{if(!phone.readOnly)resetWait();};
 edit.onclick=()=>{ticket='';notice.hidden=label.hidden=false;phone.readOnly=false;otpLabel.hidden=edit.hidden=true;otp.value='';send.textContent=t('sendCode');status.textContent='';phone.focus();};
 return new Promise(resolve=>{
  panel.onsubmit=async e=>{
   e.preventDefault();if(send.disabled)return;
   send.disabled=edit.disabled=true;
   const target={phone:digits(phone.value.trim()),country:'KW',language};
   const confirming=!!ticket;
   let wait=0;
   status.textContent=t(confirming?'otpChecking':'otpSending');
   status.setAttribute('aria-busy','true');
   phone.readOnly=true;
   try{
    if(!confirming){
     const result=await routedSMS('/phone/login',target,true,call,()=>panel.isConnected,()=>{
      status.textContent=say('جارٍ تأكيد الإرسال…','Finishing up…');
     });
     if(!result.challenge)throw Error();
     ticket=result.challenge;notice.hidden=label.hidden=true;otpLabel.hidden=edit.hidden=false;
     send.textContent=say('دخول','Continue');status.textContent=say('أدخل الرمز المكوّن من ٦ أرقام.','Enter the six-digit code.');otp.focus();return;
    }
    const result=await call('/phone/login/confirm',{...target,challenge:ticket,code:digits(otp.value.trim())});
    if(result.verified!==true||!await authorize(result.access_token))throw Error();
    sessionStorage.setItem(key,previewAccess);
    panel.remove();resolve();
   }catch(err){
    if(!ticket)phone.readOnly=false;
    if(err.status===403){edit.onclick();status.textContent=say('الدخول مخصّص لصاحب الموقع.','Only the site owner has access.');}
    else if(err.status===429){
     if(err.retryAfter>0){
      if(!confirming&&err.retryAfter<=86400)wait=err.retryAfter;
      const at=retryTime(Date.now()+err.retryAfter*1000);
      status.textContent=err.code==='otp_wait'?
       say('انتظر انتهاء العدّاد قبل طلب رمز جديد.','Wait for the countdown before requesting another code.'):
       say('وصلت حد الرسائل. تقدر تطلب رمز جديد بعد '+at+'، أو ترجع للتبويب اللي سجلت دخولك فيه.','Text limit reached. Try again after '+at+' or return to the tab where you signed in.');
     }else status.textContent=say('طلبات كثيرة. جرّب لاحقاً أو ارجع للتبويب اللي سجلت دخولك فيه.','Too many requests. Try later or return to your signed-in tab.');
    }
    else if(['otp_captcha','otp_network','otp_mobile','otp_service_config','otp_quota','otp_route','otp_consent'].includes(err.code))status.textContent=t(err.code);
    else if(err.name==='TimeoutError'||err instanceof TypeError)status.textContent=t('otp_network');
    else if(err.code==='otp_unavailable'||err.status>=500)status.textContent=t('unavailable');
    else status.textContent=say(confirming?'تحقق من الرمز أو اطلب رمز جديد.':'تأكد من الرقم وحاول مرة ثانية.',confirming?'Check the code or request another.':'Check the number and try again.');
   }finally{
    status.removeAttribute('aria-busy');
    send.disabled=edit.disabled=false;
    if(wait)waitUntil(wait);
   }
  };
 });
}
async function start() {
 if(ownerPreview){
  show('locked');$('mine-link').hidden=true;
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
  window.addEventListener('pagehide',()=>{root.hidden=true;});
  await unlockPreview();
 }
 if(location.pathname.replace(/\/$/,'')==='/listing'){await detail();return;}
 if(params.get('view')==='messages'){await startChat();return;}
 if(params.get('view')==='verify'){
  root.fzRefineBridge={api,context:()=>({country:fields.country.value}),accountSaved:()=>[],newSearch:()=>location.assign('/?project=shop')};
  const returning=new URLSearchParams(location.hash.slice(1)).has('findzia-login');
  try{await import(root.dataset.accountSrc);await root.fzAccount?.ready;}
  catch{showVerification();message('unavailable');return;}
  if(token()&&returning)root.fzAccount.close();
  showVerification();void locateCountry();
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
 const authParams=new URLSearchParams(location.hash.slice(1));
 const callback=authParams.has('findzia-login');
 const saved=get(sessionStorage,draftKey);
 let draft,intent,generated,pending;
 try{const value=JSON.parse(saved);if(Date.now()-value.at<86400000){draft=value.ad;intent=value.intent;generated=value.generated??null;pending=value.pending;
  if(Number.isFinite(value.lastDraftAt))lastDraftAt=value.lastDraftAt;
  if(draft&&manualCountry&&value.marketPreference!==manualCountry)draft.country=manualCountry;}}catch{}
 root.fzRefineBridge={api,context:()=>({country:fields.country.value}),accountSaved:()=>[],newSearch:()=>location.assign('/?project=shop')};
 // Restore the contact step before the account module consumes the return URL.
 const resumeContact=!paused&&draft&&intent==='contact'&&!params.has('view')&&!params.has('id')
  &&(!params.has('kind')||draft.kind===params.get('kind'))&&(callback||authParams.has('findzia-auth-error'));
 if(resumeContact)root.fzRefineBridge.listingSignIn=listingSignInCopy();
 if(!paused&&params.get('kind')==='bulk')$('choose').hidden=true;
 const account=import(root.dataset.accountSrc).then(async()=>{await root.fzAccount?.ready;}).catch(()=>{});
 account.then(sellerStats.resume).catch(()=>{});
 if(!paused&&params.get('kind')==='bulk'&&!params.has('view')){
  await account;if(callback&&token())root.fzAccount.close();startBulk();return;
 }
 if(editId&&!paused){
  show('manage');manageMessage('loading');await account;
  if(callback&&token())root.fzAccount.close();
  await editListing();return;
 }
 if(params.get('view')==='mine')show('manage');
 else if(!paused&&draft&&!params.get('id')&&(!params.has('kind')||draft.kind===params.get('kind'))){
  fill(draft,generated);
  if(resumeContact)goStep(3);
  if(pending&&photo)void writeDraft();
 }
 else if(!paused&&['product','service'].includes(params.get('kind')))configure(params.get('kind'));
 await account;
 renderPhone();
 profileChoices($('seller-choices'),draft?.kind===kind?draft:{});
 if(callback&&token())root.fzAccount.close();
 if(params.get('view')==='mine'){await manage();return;}
 const id=params.get('id');
 if(validReceipt){
  if(!token()){await manage();return;}
  try{const found=await request('/'+id+'/status',{},true);showReceipt(found);return;}
  catch{}await manage();return;
 }
 if(!paused&&draft&&draft.kind===kind&&callback&&token()){
  if(intent!=='describe'&&kind==='product'&&photo&&!fields.title.value.trim())void writeDraft();
  if(intent==='contact'||intent==='verify-sms')goStep(!needsPhone()&&describeChannels(form)&&validInputs($('contact-fields'))?4:3);
  else if(intent==='describe')await writeDraft();
  else if(intent==='submit')goStep(3);
 }
}
// A single navigation model for individual ads, services and merchant batches.
function sayFlow(ar,en){return language==='ar'?ar:en;}
const flowCount=n=>n.toLocaleString(language==='ar'?'ar-KW':'en');
let step=0, batchFlow=null;
const contactStep=()=>kind==='bulk'?1:3;
function stepAction(label,fn){
 const btn=el('button',label,'text-btn');
 btn.type='button';btn.onclick=fn;return btn;
}
function stepButtons(){
 if(!step||verificationOnly)return;
 const contact=step===contactStep(), bulk=kind==='bulk';
 $('step-next').hidden=step===4||(contact&&needsPhone()&&!phoneVerified)||(bulk&&step===2)||(!bulk&&step===1&&!photo);
 $('step-next').disabled=sending||preparing||drafting||phoneBusy;
 $('step-back').disabled=sending||phoneBusy||preparing;
 $('step-next').textContent=step===3?sayFlow('مراجعة الإعلان','Review listing'):sayFlow('التالي','Continue');
 if(bulk&&batchFlow?.instagram&&contact&&!token()&&!needsPhone()&&root.fzAccount?.mountSignIn)$('step-next').hidden=true;
 if(bulk&&step===3)$('step-next').textContent=sayFlow('مراجعة الإعلانات','Review listings');
 if(contact&&!needsPhone()&&!token())$('step-next').textContent=sayFlow('تسجيل الدخول للمتابعة','Sign in to continue');
 $('publish').hidden=step!==4||!contactReady();
 $('phone-fields').hidden=!!challenge;
 $('edit-number').hidden=!challenge;
 $('contact-heading').hidden=!challenge;
 if(challenge){
  const number=el('bdi',displayNumber());number.dir='ltr';
  $('contact-heading').replaceChildren(sayFlow('أدخل الرمز المرسل إلى ','Enter the code sent to '),number);
 }
}
function goStep(target){
 const bulk=kind==='bulk', contact=contactStep();
 if(target>contact&&!contactReady())target=contact;
 if(target===4&&bulk&&!batchFlow?.count())target=2;
 // Services start with details. Keep shared contact and review state IDs for sign-in resumes.
 const offset=kind==='service'||(bulk&&batchFlow.instagram&&target>1)?1:0;
 target=Math.max(1+offset,target);
 const current=target-offset, total=4-offset;
 const first=kind==='product'&&target===1&&!photo;
 step=target;
 const heading=first?$('photo-heading'):$('form-title');
 const wrap=$('compose');
 wrap.dataset.stage=first?'photo':kind;
 wrap.dataset.step=String(step);
 $('stepbar').hidden=bulk&&batchFlow.instagram&&target===1;
 $('step-count').textContent=sayFlow('الخطوة '+flowCount(current)+' من '+flowCount(total),'Step '+current+' of '+total);
 $('step-label').textContent=bulk&&batchFlow.instagram?sayFlow('من إنستغرام','From Instagram'):t(bulk?'bulk':kind);
 [...$('step-track').children].forEach((segment,i)=>{
  segment.hidden=i>=total;
  segment.classList.toggle('done',i<current);
 });
 $('step-back').hidden=current===1;
 $('change-kind').hidden=!!editId||current!==1;
 $('form-top').hidden=first;
 $('photo-start').hidden=!first;
 $('photo-field').hidden=bulk||first||step>2||(kind==='service'&&!photo);
 $('ad-details').hidden=first;
 $('ad-details').disabled=first;
 $('single-fields').hidden=bulk||step!==2;
 $('contact-fields').hidden=step!==contact;
 if(step===contact){
  const member=root.fzAccount?.member?.();
  if(member?.provider==='phone'&&!fields.phone.value){fields.phone.value=member.phone;showDialPrefix();}
 }
 $('step-summary').hidden=step!==4;
 if(bulk){
  batchFlow.display(step);
 }else{
  $('copy-details').open=true;
  $('copy-edit').hidden=true;
 }
 const final=sayFlow('تأكّد قبل الإرسال','Check before sending');
 if(!first)$('form-title').textContent=step===contact?sayFlow('كيف يتواصل معك المشتري؟','How can buyers reach you?'):
  step===4?final:bulk?(step===2?sayFlow('أضف منتجاتك','Add your products'):sayFlow('راجع المنتجات والأسعار','Check products and prices')):
  step===1?t('photos'):t(kind==='product'?'productTitle':'serviceTitle');
 if(bulk&&batchFlow.instagram){
  if(step===1&&!token())$('form-title').textContent=t('importIg');
  if(step===2)$('form-title').textContent=sayFlow('استيراد منشورات إنستغرام','Import Instagram posts');
 }
 if(step===4)renderSummary();
 stepButtons();message('');
 if(editId&&step===2)$('form-title').textContent=sayFlow('تعديل الإعلان','Edit listing');
 heading.tabIndex=-1;heading.focus({preventScroll:true});
 window.scrollTo(0,0);
}
function renderSummary(){
 const box=$('step-summary'), bulk=kind==='bulk';
 box.replaceChildren();
 const group=(title,target)=>{
  const panel=el('section','','summary-panel'),head=el('div','','summary-head');
  head.append(el('strong',title),stepAction(t('editDetails'),()=>{if(!sending)goStep(target);}));
  panel.append(head);box.append(panel);return panel;
 };
 const items=bulk?batchFlow.items():[{photo,market_path:kind==='product'?listingCategory.path:'',title:fields.title.value,price:kind==='product'?fields.price.value:'',until:''}];
 const info=group(bulk?sayFlow('عدد المنتجات ','Products · ')+flowCount(items.length):t(kind==='product'?'productTitle':'serviceTitle'),bulk?3:2);
 const rows=el('div','','summary-items');
 for(const item of items){
  const row=el('div','','summary-item');
  if(item.photo){const img=new Image();img.alt='';img.loading='lazy';img.src=dataUrl(item.photo);row.append(img);}
  const copy=el('div',''),title=el('strong',item.title);title.dir='auto';copy.append(title);
  if(item.market_path)copy.append(el('small',categoryText(item.market_path)));
  if(item.price)copy.append(el('bdi',markets[fields.country.value]+' '+item.price));
  if(!bulk&&fields.description.value){const desc=el('p',fields.description.value);desc.dir='auto';copy.append(desc);}
  row.append(copy);rows.append(row);
 }
 if(bulk){
  // Keep the confirmation page the same height for one product or a hundred.
  const dialog=el('dialog','','batch-preview');
  const caption=info.querySelector('strong').textContent;
  dialog.setAttribute('aria-label',caption);
  const header=el('div','','summary-head');
  header.append(el('strong',caption),stepAction(t('close'),()=>dialog.close()));
  rows.tabIndex=0;
  dialog.append(header,rows);
  const preview=stepAction(sayFlow('عرض المنتجات','View products'),()=>{
   dialog.showModal();rows.scrollTop=0;
  });
  preview.className='batch-preview-open';
  preview.setAttribute('aria-haspopup','dialog');
  const thumbs=el('span','');
  for(const img of Array.from(rows.querySelectorAll('img')).slice(0,3))thumbs.append(img.cloneNode());
  preview.prepend(thumbs);
  info.append(preview,dialog);
 }else info.append(rows);
 const contact=group(t('contactOptions'),contactStep()),methods=selectedMethods(form);
 const selected=selectedContacts(form);
 const labels=methods.map(([, ,label])=>label);
 if(selected.seller_email)labels.push(sayFlow('البريد الإلكتروني','Email'));
 contact.append(el('span',labels.join(' · ')));
 if(methods.some(([key])=>key!=='allow_chat')){
  const number=el('bdi',displayNumber());number.dir='ltr';contact.append(el('br',''),number);
 }
 const details=[fields.country.selectedOptions[0]?.textContent,fields.area.value,selected.seller_name,selected.seller_email].filter(Boolean);
 contact.append(el('small',details.join(' · ')));
 fields.consent.disabled=!contactReady();
 fields.consent.checked=false;
 clearConsentNotice();
}
function clearConsentNotice(){
 $('consent-note').hidden=true;
 fields.consent.removeAttribute('aria-invalid');
}
fields.consent.addEventListener('change',clearConsentNotice);
function confirmConsent(){
 if(fields.consent.checked&&!fields.consent.disabled)return true;
 const note=$('consent-note');
 note.textContent=sayFlow('للمتابعة، وافق على الشروط وسياسة الخصوصية ثم اضغط «إرسال للمراجعة».',
  'To continue, agree to the terms and privacy policy, then send for review.');
 note.hidden=false;
 fields.consent.setAttribute('aria-invalid','true');
 fields.consent.focus({preventScroll:true});
 $('publish').scrollIntoView({block:'nearest'});
 return false;
}
function displayNumber(){
 return ($('dial-prefix').hidden?'':$('dial-prefix').textContent+' ')+typedPhone();
}
function validPrice(input){
 const value=input.value.trim().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16)).replace(/[٫,]/,'.');
 if(!/^\d{1,10}(?:\.\d{1,3})?$/.test(value)||Number(value)<=0)return false;
 const currency=markets[fields.country.value];
 const places=currency?new Intl.NumberFormat('en',{style:'currency',currency}).resolvedOptions().maximumFractionDigits:3;
 return !/[1-9]/.test((value.split('.')[1]||'').slice(places));
}
function validInputs(container){
 for(const input of container.querySelectorAll('input,textarea,select')){
  if(!input.checkValidity()){input.reportValidity();return false;}
 }
 return true;
}
function stepForward(){
 if(sending||preparing||drafting||phoneBusy)return;
 if(step===contactStep()){
  if(kind==='bulk'&&batchFlow.instagram&&!token()&&$('contact-fields').hidden){void signForDraft('contact');return;}
  if(!describeChannels(form,true))return;
  if(needsPhone()&&!phoneVerified){void phoneAction(!!challenge);return;}
  if(!validInputs($('contact-fields')))return;
  if(!token()){void signForDraft('contact');return;}
 }else if(kind==='bulk'){
  if(step===2){batchFlow.prepare();return;}
  if(step===3&&!batchFlow.validate())return;
 }else if(step===2){
  if(kind==='product'&&!photo){goStep(1);return;}
  if(!fields.title.value.trim()||fields.title.value.trim().length<2){message('invalid');fields.title.focus();return;}
  if(!validInputs($('single-fields')))return;
  if(kind==='product'&&!validPrice(fields.price)){message('priceError');fields.price.focus();return;}
 }
 if(step<4)goStep(step+1);
}
$('step-back').textContent=sayFlow('رجوع','Back');
$('step-back').onclick=()=>{if(!sending&&!phoneBusy&&!$('step-back').hidden)goStep(step-1);};
$('step-next').onclick=stepForward;
$('edit-number').textContent=sayFlow('تغيير الرقم','Change number');
$('edit-number').onclick=()=>{if(!phoneBusy){resetPhone();fields.phone.focus();}};
form.noValidate=true;
function successReceipt(title,note){
 const receipt=$('receipt');
 receipt.dataset.success='true';
 $('receipt-title').textContent=title;
 $('receipt-detail').textContent=note;
 $('receipt-actions').replaceChildren(link('mine','/sell?view=mine','primary'),link('browse','/marketplace'),link('again','/sell','text-btn'));
}

// The seller flow shares the site's GA4 property, without the shopping Ads tag.
// Keep all form values, listing IDs, click IDs and OAuth data out of event payloads.
function sellerAnalytics(){
 const noop={received(){},resume(){}};
 try{
  if(paused||!/^\/sell\/?$/.test(location.pathname)||params.has('view')||params.has('id'))return noop;
  const test=params.get('fz_test');
  if(test==='1'||test==='0')localStorage.setItem('findzia-internal-traffic',test);
  if(localStorage.getItem('findzia-internal-traffic')==='1'||window.FindziaTraffic?.internal)return noop;
  const back=new URLSearchParams(location.hash.slice(1));
  const returning=back.has('findzia-login')||back.has('findzia-auth-error');
  const kinds=['bulk','product','service'];
  const entry=kinds.includes(params.get('kind'))?params.get('kind'):'choose';
  const previous=(()=>{try{return new URL(document.referrer);}catch{return null;}})();
  const host=previous?.hostname||'';
  const continuing=previous?.origin===location.origin&&/^\/sell\/?$/.test(previous.pathname);
  const source=(params.get('utm_source')||'').toLowerCase();
  const medium=(params.get('utm_medium')||'').toLowerCase();
  const channel=['instagram','ig'].includes(source)?'instagram':['facebook','fb'].includes(source)?'facebook':source==='meta'?'meta':'';
  const paid=channel&&['paid_social','paid-social','cpc','paid'].includes(medium);
  const social=channel||(/(^|\.)instagram\.com$/.test(host)||(!host&&/\bInstagram\b/i.test(navigator.userAgent))?'instagram':
    /(^|\.)facebook\.com$/.test(host)?'facebook':params.has('fbclid')?'meta':'');
  // A Meta click or an in-app visit alone is not proof of a paid impression.
  const channels=['instagram','facebook','meta'];
  let attribution=paid?channel+'_paid':social||'other';
  const key='fz-seller-source-v1';
  try{
   const saved=JSON.parse(sessionStorage.getItem(key)||'null');
   if(!channel&&(returning||continuing)&&saved?.until>Date.now()&&
      channels.some(c=>saved.value===c||saved.value===c+'_paid'))attribution=saved.value;
   if(attribution==='other')sessionStorage.removeItem(key);
   else if(!returning&&!continuing||channel)sessionStorage.setItem(key,JSON.stringify({value:attribution,until:Date.now()+1800000}));
  }catch{}
  const url=new URL('/sell',location.origin);
  if(entry!=='choose')url.searchParams.set('kind',entry);
  const common={page_title:'Add listing · Findzia',page_location:url.href,page_referrer:'',
   listing_type:entry,visit_source:attribution,ui_language:language,traffic_type:'external'};
  if(attribution!=='other'){
   common.campaign_source=attribution.split('_')[0];
   common.campaign_medium=attribution.endsWith('_paid')?'paid_social':'social';
   if(paid&&params.get('utm_campaign')==='findzia_sellers_gcc')common.campaign_name='findzia_sellers_gcc';
  }
  let started=false,bulkSubmitted=false;
  const seen=new Set();
  const tag=(...args)=>{try{window.gtag(...args);}catch{}};
  const emit=(name,type=entry)=>tag('event',name,{...common,listing_type:type,send_to:measurement});
  let measurement='',pending=[];
  function resume(){
   if(started||location.hash)return;
   started=true;
   fetch('/analytics-config.json',{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(4000)})
    .then(r=>r.ok?r.json():null).then(config=>{
     if(!/^G-[A-Z0-9]{5,20}$/.test(config?.measurement_id||''))return;
     measurement=config.measurement_id;
     window.dataLayer=window.dataLayer||[];
     window.gtag=window.gtag||function(){window.dataLayer.push(arguments);};
     tag('js',new Date());
     tag('config',measurement,{...common,send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false});
     if(!returning){
      emit('page_view');
      if(!continuing&&performance.getEntriesByType('navigation')[0]?.type!=='reload')emit('fz_seller_visit');
     }
     for(const [name,type] of pending)emit(name,type);
     pending=[];
     const script=document.createElement('script');
     script.async=true;script.referrerPolicy='no-referrer';
     script.src='https://www.googletagmanager.com/gtag/js?id='+measurement;
     document.head.appendChild(script);
    }).catch(()=>{});
  }
  function record(name,type){
   if(measurement)emit(name,type);
   else if(pending.length<110)pending.push([name,type]);
  }
  function received(ad,type){
   if(!kinds.includes(type)||ad?.is_new!==true||!ad.id||seen.has(ad.id)||!['queued','approved'].includes(ad.state))return;
   seen.add(ad.id);
   if(type!=='bulk'||!bulkSubmitted)record('fz_listing_submit',type);
   if(type==='bulk')bulkSubmitted=true;
   record(type==='service'?'fz_service_received':'fz_product_received',type);
  }
  if(!returning)resume();
  return {received,resume};
 }catch{return noop;}
}
const sellerStats=sellerAnalytics();
document.documentElement.setAttribute('data-listing-start','');
void start().finally(()=>document.documentElement.removeAttribute('data-listing-start'));
