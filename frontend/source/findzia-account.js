/* FINDZIA_ACCOUNT_RELEASE=156.7.62 — recover sign-in availability after deployment/network delays. */
(()=>{'use strict';
const COPY={en:{account:'My account',space:'Your Findzia',guest:'Welcome to Findzia',welcome:'A more personal way to discover.',signin:'Sign in',checkout:'Your plan',chooseSignin:'Continue with your plan',planSigninNote:'Sign in to connect your plan to your account. No payment is taken at this step.',keepBrowsing:'Keep browsing',google:'Google',apple:'Apple',later:'Available soon',loginUnavailable:'Sign-in is not available just yet. You can keep exploring as a guest.',member:'Signed in with',guestBadge:'Guest',membership:'MEMBERSHIP',subscription:'Credits',planTitle:'Make room for your next find.',planBody:'Your plan, purchases and usage, together.',planStatus:'Your search credits are loading.',upgrade:'Upgrade plan',restore:'Restore purchases',restoreNote:'Purchase restoration is not available on the web yet. No changes were made to your purchases.',usage:'Usage & limits',thisMonth:'Searches this month',device:'On this browser',text:'Text searches',photo:'Photo searches',limit:'Plan limit',limitValue:'Available with your plan',usageNote:'Counts searches started in this browser since this update. Resets at the start of each month.',saved:'Saved',history:'History',savedEmpty:'A place for your favourites',savedHint:'Tap the bookmark on a product to keep it here.',historyEmpty:'Your discoveries start here',historyHint:'Your recent searches will appear here.',search:'Start a search',remove:'Remove',clear:'Clear history',clearPrompt:'Clear the search history in this browser?',confirm:'Clear',cancel:'Cancel',again:'Search again',photoAgain:'Choose a photo to search again',settings:'Settings',notifications:'Notifications',notificationHint:'Choose how Findzia keeps you in the loop.',inApp:'Search complete',inAppHint:'A small update when your results are ready.',browser:'Browser notifications',browserHint:'While Findzia is open in a background tab.',denied:'Notifications are blocked in your browser settings.',unsupported:'Browser notifications are not supported here. In-app updates are still available.',enabled:'Notifications enabled',finished:'Your search is complete.',details:'Account',name:'Display name',namePlaceholder:'Your name',nameHint:'Your name in Findzia. Optional.',nameInvalid:'Use a name of up to 100 characters, without < or >.',addName:'Add your name',appleEmailHint:'Apple hides your personal email with this address.',email:'Email',phone:'Phone number',phoneHint:'Optional contact number. It is not verified or used to sign in.',save:'Save changes',savedChanges:'Changes saved',signinDetails:'Sign in to manage your name, email and phone number.',verified:'Provided by your sign-in account',noEmail:'Not shared by your provider',phoneInvalid:'Use an international number, for example +965 followed by your number.',market:'Market & language',appearance:'Appearance',historySetting:'Save search history',historySettingHint:'Keep your recent searches on this browser.',ask:'Ask me',helpTitle:'A little help goes a long way.',helpPhoto:'How do I search with a photo?',helpPhotoAnswer:'Tap the camera, choose a clear photo of the product, and compare the matching offers.',helpSave:'Where do my saved products go?',helpSaveAnswer:'Tap the bookmark on a card. Your saved products stay in this browser, where you can open the store or remove them.',helpChoose:'Can you help me choose?',helpChooseAnswer:'Search for a product, then tap the sparkle beside the filters. Pick your preferences to refine your search.',openGuide:'Find my right match',about:'About',aboutTitle:'A brighter way to shop.',aboutText:'Findzia helps you find products with a photo or a few words, and compare offers in your local market and worldwide.',privacy:'Your data',privacyText:'Saved products, search history and notification preferences stay in this browser. Free-trial credits are stored on our server under a random browser identifier, with a guest access token stored in this browser. On sign-in, remaining eligible trial credits are linked to your account. Clearing browser data may lose access to the guest trial. Search requests go to Findzia to retrieve offers. When you sign in, Findzia stores the verified provider identity, email, display name and any contact number you choose to save. Your Google or Apple password is never shared with Findzia.',logout:'Log out',logoutDone:'You are signed out on this browser.',notLoggedIn:'You are browsing as a guest.',close:'Close',back:'Back',loading:'Loading…',retry:'Try again',error:'Could not complete this. Please try again.',plans:'Findzia plans',plansText:'Loading…',plansButton:'Keep exploring',restoreBusy:'Checking purchases…',loginFailed:'Sign-in could not be completed. Please try again.',loginExpired:'Please sign in again.',loginBusy:'Opening secure sign-in…',storageError:'Your browser could not save this change.',goStore:'Open store',currencyNote:'Currency follows your market.',choosePhoto:'Choose a new photo',needSearch:'Start with a product search, then open the matching guide.',version:'Version'},ar:{account:'حسابي',space:'مساحتك في Findzia',guest:'يا هلا في Findzia',welcome:'كل ما يخص اكتشافاتك، في مكان واحد.',signin:'تسجيل الدخول',checkout:'باقتك',chooseSignin:'كمّل اختيار باقتك',planSigninNote:'سجّل الدخول لربط باقتك بحسابك. ما يتم الدفع في هالخطوة.',keepBrowsing:'كمّل التصفح',google:'Google',apple:'Apple',later:'قريبًا',loginUnavailable:'تسجيل الدخول غير متاح حاليًا. تقدر تكمّل اكتشاف المنتجات كضيف.',member:'مسجّل بواسطة',guestBadge:'ضيف',membership:'العضوية',subscription:'الرصيد',planTitle:'اكتشافك القادم يبدأ هنا.',planBody:'باقتك ومشترياتك واستخدامك، بمكان واحد.',planStatus:'جاري تحميل رصيد البحث.',upgrade:'ترقية الباقة',restore:'استعادة المشتريات',restoreNote:'استعادة المشتريات غير متاحة على الويب حاليًا. لم نغيّر أي شيء في مشترياتك.',usage:'الاستخدام والحدود',thisMonth:'عمليات البحث هذا الشهر',device:'في هذا المتصفح',text:'بحث بالنص',photo:'بحث بالصورة',limit:'حد الباقة',limitValue:'يظهر مع باقتك',usageNote:'يحسب عمليات البحث التي بدأت في هذا المتصفح منذ هذا التحديث، ويبدأ من جديد أول كل شهر.',saved:'المحفوظات',history:'السجل',savedEmpty:'مكان لاكتشافاتك المفضلة',savedHint:'اضغط علامة الحفظ على المنتج عشان تلقاه هنا.',historyEmpty:'اكتشافاتك تبدأ من هنا',historyHint:'عمليات بحثك الأخيرة بتظهر في هذا المكان.',search:'ابدأ البحث',remove:'إزالة',clear:'مسح السجل',clearPrompt:'تمسح سجل البحث في هذا المتصفح؟',confirm:'مسح',cancel:'إلغاء',again:'ابحث مجددًا',photoAgain:'اختر صورة للبحث مجددًا',settings:'الإعدادات',notifications:'الإشعارات',notificationHint:'اختر التنبيهات المناسبة لك.',inApp:'اكتمال البحث',inAppHint:'تنبيه بسيط داخل الموقع لما تجهز نتائجك.',browser:'إشعارات المتصفح',browserHint:'عندما تكون Findzia مفتوحة في تبويب بالخلفية.',denied:'الإشعارات محظورة في إعدادات المتصفح.',unsupported:'هذا المتصفح لا يدعم الإشعارات هنا. تنبيهات الموقع ما زالت متاحة.',enabled:'تم تفعيل الإشعارات',finished:'اكتمل البحث.',details:'الحساب',name:'الاسم',namePlaceholder:'اسمك',nameHint:'اسمك داخل Findzia. اختياري.',nameInvalid:'اكتب اسمًا لا يتجاوز 100 حرف، بدون < أو >.',addName:'أضف اسمك',appleEmailHint:'عنوان من Apple يحافظ على خصوصية بريدك الشخصي.',email:'البريد الإلكتروني',phone:'رقم الهاتف',phoneHint:'رقم تواصل اختياري، غير موثّق ولا يُستخدم لتسجيل الدخول.',save:'حفظ التغييرات',savedChanges:'تم حفظ التغييرات',signinDetails:'سجّل الدخول لإدارة اسمك وبريدك ورقم هاتفك.',verified:'من حساب تسجيل الدخول',noEmail:'لم تتم مشاركته من مزوّد الدخول',phoneInvalid:'اكتب الرقم مع مفتاح الدولة، مثل ‎+965 ثم رقمك.',market:'البلد واللغة',appearance:'المظهر',historySetting:'حفظ سجل البحث',historySettingHint:'احتفظ بعمليات بحثك الأخيرة في هذا المتصفح.',ask:'اسألني',helpTitle:'مساعدة بسيطة، لاختيار أسهل.',helpPhoto:'شلون أبحث بالصورة؟',helpPhotoAnswer:'اضغط الكاميرا واختر صورة واضحة للمنتج، ثم قارن العروض المطابقة.',helpSave:'وين ألقى المنتجات المحفوظة؟',helpSaveAnswer:'اضغط علامة الحفظ على البطاقة. بتلقى منتجاتك هنا في نفس المتصفح، وتقدر تفتح المتجر أو تشيلها من المحفوظات.',helpChoose:'تساعدني أختار المنتج المناسب؟',helpChooseAnswer:'ابحث عن المنتج ثم اضغط علامة اللمعة بجانب الفلاتر. اختر ما يهمك عشان تخصّص بحثك.',openGuide:'خلّنا نلقى الأنسب لك',about:'عن Findzia',aboutTitle:'طريقة أوضح للتسوّق.',aboutText:'Findzia تساعدك تلقى المنتجات بصورة أو كلمات بسيطة، وتقارن عروض السوق المحلي والأسواق العالمية.',privacy:'بياناتك',privacyText:'المحفوظات وسجل البحث وتفضيلات الإشعارات تُحفظ في هذا المتصفح. رصيد التجربة محفوظ في الخادم بمعرّف عشوائي، ومفتاح وصول محفوظ في هذا المتصفح. عند الدخول نربط المتبقي المؤهل بحسابك. مسح بيانات المتصفح قد يفقدك الوصول للتجربة. تُرسل طلبات البحث إلى Findzia لجلب العروض. عند تسجيل الدخول نحفظ هوية الحساب الموثّقة وبريده واسم العرض، ورقم التواصل إذا اخترت إضافته. لا تصلنا كلمة مرور Google أو Apple.',logout:'تسجيل الخروج',logoutDone:'تم تسجيل خروجك من هذا المتصفح.',notLoggedIn:'أنت تتصفح كضيف.',close:'إغلاق',back:'رجوع',loading:'جاري التحميل…',retry:'حاول مجددًا',error:'ما قدرنا نكمل الطلب. حاول مرة ثانية.',plans:'باقات Findzia',plansText:'جاري التحميل…',plansButton:'أكمل الاكتشاف',restoreBusy:'جاري التحقق من المشتريات…',loginFailed:'تعذّر إكمال تسجيل الدخول. حاول مجددًا.',loginExpired:'يرجى تسجيل الدخول مجددًا.',loginBusy:'جاري فتح تسجيل الدخول الآمن…',storageError:'تعذّر حفظ التغيير في المتصفح.',goStore:'افتح المتجر',currencyNote:'العملة مرتبطة بالسوق المختار.',choosePhoto:'اختر صورة جديدة',needSearch:'ابدأ ببحث عن منتج، ثم افتح المساعد.',version:'الإصدار'}};
Object.assign(COPY.en,{creditLimit:'Search credits',myListings:'My listings',messages:'Messages',pastResults:'View previous results',space:'Account',guest:'Sign in',welcome:'Save your balance to your account.',checkout:'Payment',chooseSignin:'Sign in to pay',planSigninNote:'',membership:'Credits remaining',upgrade:'Buy credits',subscription:'Credits',usage:'Credits',saved:'Saved products',savedEmpty:'No saved products yet.',historyEmpty:'No searches yet.',settings:'Settings',ask:'Help & support',helpTitle:'Help & support',helpChooseAnswer:'Open Suggestions, choose what matters to you, then search for a suggested product.',openGuide:'AI Shopping Assistant',aboutTitle:'Find products. Check prices.',aboutText:'Search by photo or name. Findzia finds offers in your local market and worldwide. Complete your purchase at the store.',privacy:'Privacy',plans:'Search packs',plansText:'Loading…',plansButton:'Back to search',newSearch:'New search',suggestions:'AI Shopping Assistant',details:'Account details',market:'Market, language and currency',activity:'My activity',preferences:'Preferences',privacyTitle:'Privacy',usageNote:'Search activity saved in this browser.'});
Object.assign(COPY.ar,{creditLimit:'رصيد البحث',myListings:'إعلاناتي',messages:'الرسائل',pastResults:'عرض النتائج السابقة',space:'الحساب',guest:'تسجيل الدخول',welcome:'احفظ رصيدك في حسابك.',checkout:'الدفع',chooseSignin:'سجّل الدخول للدفع',planSigninNote:'',membership:'الرصيد المتبقي',upgrade:'شراء رصيد',subscription:'الرصيد',usage:'الرصيد',savedEmpty:'لا توجد منتجات محفوظة.',historyEmpty:'لا يوجد سجل بحث.',settings:'الإعدادات',ask:'المساعدة',helpTitle:'المساعدة',helpChooseAnswer:'افتح الاقتراحات، اختر ما يهمك، ثم ابحث عن المنتج المقترح.',openGuide:'مساعد التسوّق الذكي',aboutTitle:'اعثر على المنتج وتحقّق من سعره.',aboutText:'ابحث بصورة أو اسم. تجد Findzia عروضًا محلية وعالمية، وتكمل الشراء لدى المتجر.',privacy:'الخصوصية',plans:'باقات البحث',plansText:'جاري التحميل…',plansButton:'العودة للبحث',newSearch:'بحث جديد',suggestions:'مساعد التسوّق الذكي',details:'بيانات الحساب',market:'السوق واللغة والعملة',activity:'نشاطي',preferences:'التفضيلات',privacyTitle:'الخصوصية',usageNote:'نشاط البحث المحفوظ في هذا المتصفح.'});
// Main navigation is deliberately stable: subpages live inside their destination.
Object.assign(COPY.en,{menuHome:'Home',menuAccount:'My account',menuActivity:'My activity',menuPlans:'Plans',menuHelp:'Help',menuAbout:'About Findzia',menuTagline:'Find your next favourite.',menuNote:'Search. Compare. Discover.',activityTitle:'Your discoveries',activityNote:'Saved products and recent searches, together.',savedNote:'Products you bookmarked',historyNote:'Searches you recently made',terms:'Terms & conditions',refund:'Refunds & cancellations',helpChooseAnswer:'After a search, tap the sparkle. Answer a few questions to make your search more specific.'});
Object.assign(COPY.ar,{menuHome:'الرئيسية',menuAccount:'حسابي',menuActivity:'نشاطي',menuPlans:'الباقات',menuHelp:'المساعدة',menuAbout:'عن Findzia',menuTagline:'اكتشافك القادم يبدأ هنا.',menuNote:'ابحث. قارن. اكتشف.',activityTitle:'اكتشافاتك',activityNote:'منتجاتك المحفوظة وبحوثك الأخيرة، بمكان واحد.',savedNote:'المنتجات اللي حفظتها',historyNote:'عمليات بحثك الأخيرة',terms:'الشروط والأحكام',refund:'الاسترجاع والإلغاء',helpChooseAnswer:'بعد البحث، اضغط علامة اللمعة وجاوب على أسئلة بسيطة لتخصيص بحثك.'});

Object.assign(COPY.en,{loginConnecting:'Connecting…',loginConnectionFailed:'Could not connect. Please try again.',providerUnavailable:'Unavailable right now'});
Object.assign(COPY.ar,{loginConnecting:'جاري الاتصال…',loginConnectionFailed:'تعذّر الاتصال. حاول مجددًا.',providerUnavailable:'غير متاح حاليًا'});
Object.assign(COPY.en,{
 guest:'Welcome to Findzia',welcome:'Sign in to manage your listings and messages.',
 menuPlans:'Credit packs',plans:'Credit packs',usage:'Balance details',menuHelp:'Help & support',about:'About Findzia',
 saved:'Saved',history:'Search history',savedNote:'Items and results you saved on this device',
 historyNote:'Recent searches on this device',messagesNote:'Contact a seller or reply to a buyer',listingsNote:'Check the status, edit or withdraw a listing',
 aboutTitle:'Marketplace',aboutText:'Browse for free. Message sellers on Findzia or visit a store to check the final price and delivery.',
 sellTitle:'Selling on Findzia',sellInfo:'Choose how buyers reach you. With Findzia messages alone, you can sell without sharing a phone number. Listings stay live for 30 days and you can withdraw them at any time.',
 toolsTitle:'Smart Shopping and Services',toolsInfo:'Compare products by photo or text, or find a local service. Check My account for your available searches.'
});
Object.assign(COPY.ar,{
 guest:'مرحبًا بك في فايندزيا',welcome:'سجّل الدخول لمتابعة إعلاناتك ورسائلك.',
 menuPlans:'باقات الرصيد',plans:'باقات الرصيد',usage:'تفاصيل الرصيد',menuHelp:'المساعدة والدعم',ask:'المساعدة والدعم',
 messages:'رسائلي',history:'سجل البحث',savedNote:'المنتجات والنتائج التي حفظتها على هذا الجهاز',
 historyNote:'عمليات البحث الأخيرة على هذا الجهاز',messagesNote:'راسل البائع أو ردّ على المشترين',listingsNote:'تابع حالة إعلانك أو عدّله أو اسحبه',
 aboutTitle:'السوق',aboutText:'تصفّح مجانًا، وراسل المعلن عبر فايندزيا أو زر المتجر للتأكد من السعر النهائي والتوصيل.',
 sellTitle:'البيع على فايندزيا',sellInfo:'اختر كيف يتواصل معك المشترون. إذا اكتفيت برسائل فايندزيا، ما تحتاج رقم هاتف. يظهر إعلانك لمدة ٣٠ يومًا من نشره ويمكنك سحبه في أي وقت.',
 toolsTitle:'التسوق الذكي والخدمات',toolsInfo:'قارن المنتجات بالصورة أو بالكلمات، أو ابحث عن خدمة قريبة. راجع «حسابي» لمعرفة عدد عمليات البحث المتاحة.'
});
const PATHS={list:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 13h8M8 17h4"/>',message:'<path d="M20.5 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.7-4.8A8.5 8.5 0 1 1 20.5 11.5Z"/><path d="M8 10h8M8 14h5"/>',user:'<circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',back:'<path d="m14 5-7 7 7 7"/>',chevron:'<path d="m9 5 7 7-7 7"/>',settings:'<path d="m9 3-.8 2.4-2.4.5-1.5 2.6.9 2.5-.9 2.5 1.5 2.6 2.4.5L9 19h6l.8-2.4 2.4-.5 1.5-2.6-.9-2.5.9-2.5-1.5-2.6-2.4-.5L15 3Z"/><circle cx="12" cy="11" r="3"/>',saved:'<path d="M6 4h12v17l-6-4-6 4Z"/>',history:'<path d="M3 11a9 9 0 1 1 3 8M3 4v7h7M12 7v5l3 2"/>',spark:'<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5ZM20 2v4m-2-2h4"/>',usage:'<path d="M5 20V12M12 20V4M19 20V8"/>',restore:'<path d="M3 10a9 9 0 1 1 2 8M3 3v7h7M12 7v9m-4-4 4 4 4-4"/>',bell:'<path d="M6 9a6 6 0 0 1 12 0v5l2 3H4l2-3Zm4 11h4"/>',mail:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',phone:'<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4"/>',globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',help:'<path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 3V6a2 2 0 0 1 1-2Z"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4m0 2v.1"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.2"/>',logout:'<path d="M9 4H4v16h5M10 12h11m-4-4 4 4-4 4"/>',photo:'<path d="M8 5 9 3h6l1 2h4v15H4V5Z"/><circle cx="12" cy="12" r="4"/>',trash:'<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',check:'<path d="m5 12 4 4L19 6"/>',arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',google:'<path fill="#4285F4" stroke="none" d="M21.6 12.2c0-.7-.1-1.4-.2-2.1H12v4h5.4a4.6 4.6 0 0 1-2 3v2.5h3.3c1.9-1.8 2.9-4.3 2.9-7.4Z"/><path fill="#34A853" stroke="none" d="M12 22c2.7 0 5-1 6.7-2.4l-3.3-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.2H3v2.6A10 10 0 0 0 12 22Z"/><path fill="#FBBC05" stroke="none" d="M6.4 13.9a6 6 0 0 1 0-3.8V7.5H3a10 10 0 0 0 0 9l3.4-2.6Z"/><path fill="#EA4335" stroke="none" d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.8A9.6 9.6 0 0 0 12 2a10 10 0 0 0-9 5.5l3.4 2.6C7.2 7.7 9.4 5.9 12 5.9Z"/>',apple:'<path fill="currentColor" stroke="none" d="M16.5 2c.1 1.2-.5 2.4-1.2 3.2-.8.9-1.9 1.5-3 1.4-.2-1.2.4-2.4 1.1-3.2.8-.9 2-1.5 3.1-1.4ZM20 17.2c-.5 1.2-.8 1.7-1.5 2.8-.9 1.3-2.1 2.9-3.6 2.9-1.3 0-1.6-.9-3.4-.9s-2.2.9-3.5.9c-1.5.1-2.6-1.4-3.5-2.7C2 16.5 1.4 11.1 3.4 8.2c1.4-2 3.5-2.3 4.9-2.3 1.5 0 2.5.9 3.6.9 1 0 2.4-1.1 4.1-1 1.4.1 2.8.7 3.7 1.8-3.2 1.8-2.7 6.4.3 7.7.1.7.1 1.2 0 1.9Z"/>'};
function node(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function icon(name){const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('fill','none');s.setAttribute('stroke','currentColor');s.setAttribute('stroke-width','1.6');s.setAttribute('stroke-linecap','round');s.setAttribute('stroke-linejoin','round');s.setAttribute('aria-hidden','true');s.innerHTML=PATHS[name]||PATHS.user;return s;}
function read(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch(_){return fallback;}}
function month(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');}
function validURL(value){try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:'';}catch(_){return '';}}
function mount(root){if(root.dataset.accountMounted||!root.fzRefineBridge)return;root.dataset.accountMounted='true';
const bridge=root.fzRefineBridge,api=bridge.api.replace(/\/$/,''),prefix='findzia-account-v1-',prefsKey=prefix+'preferences',historyKey=prefix+'history',usageKey=prefix+'usage',sessionKey=prefix+'session',flowKey=prefix+'login';
const t=k=>root.dataset.lang==='ar'&&['ask','menuHelp','guest'].includes(k)?COPY.ar[k]:window.FindziaI18n?.t(COPY.en[k]||k,COPY.ar[k],root)||(COPY[root.dataset.lang==='ar'?'ar':'en'][k]||COPY.en[k]||k),ar=()=>root.dataset.lang==='ar';
let prefs={inApp:true,browser:false,history:true,...read(prefsKey,{})},history=read(historyKey,[]),usage=read(usageKey,{}),session=null,member=null,config=null,configFlight=null,view='home',busy=false,returnFocus=null,loginMessage='',lastRecord=null,seen=new Set(),closed=false,toastTimer=null,revision=0,viewTrail=[],menuDestination=null,menuShelf='recent',stopInbox;
let configAt=0,configError=false,configAttempts=0,configRetryTimer=null;
if(!Array.isArray(history))history=[];history=history.filter(x=>x&&typeof x.query==='string'&&Number.isFinite(x.at)&&Date.now()-x.at<90*864e5).slice(0,60);
function counts(){if(!usage||typeof usage!=='object')usage={};if(usage.month!==month())usage={month:month(),text:0,photo:0};return {text:Math.max(0,Number(usage.text)||0),photo:Math.max(0,Number(usage.photo)||0)};}
function storedSession(){
 try{const saved=JSON.parse(sessionStorage.getItem(sessionKey));return saved?.access_token&&saved.expires_at*1000>Date.now()?saved:null;}catch{return null;}
}
session=storedSession();
const dialog=node('dialog','fz-account');dialog.id=root.id+'-account';dialog.setAttribute('aria-labelledby',dialog.id+'-title');dialog.setAttribute('aria-modal','true');
const header=node('header','fza-header'),back=button('',goBack,'fza-round'),title=node('h2'),gear=button('',()=>open('settings'),'fza-round'),close=button('',()=>dialog.close(),'fza-round');
back.append(icon('back'));back.dataset.accountBack='';title.id=dialog.id+'-title';title.tabIndex=-1;gear.append(icon('settings'));gear.dataset.accountSettings='';close.append(icon('close'));close.dataset.accountClose='';const actions=node('div','fza-header-actions');actions.append(gear,close);header.append(back,title,actions);
const body=node('div','fza-body'),live=node('p','fza-toast');live.setAttribute('role','status');live.setAttribute('aria-live','polite');dialog.append(header,body,live);root.append(dialog);
function button(label,fn,cls='fza-button'){const b=node('button',cls,label);b.type='button';b.addEventListener('click',fn);return b;}
function write(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch(_){toast(t('storageError'));return false;}}
let inlineLogin,inlineStatus;
function clearToast(){clearTimeout(toastTimer);if(inlineStatus)inlineStatus.textContent='';live.classList.remove('is-visible');live.textContent='';}
function toast(message){clearToast();
 if(!dialog.open&&inlineStatus){inlineStatus.textContent=message;toastTimer=setTimeout(clearToast,5000);return;}
 live.textContent=message;live.classList.add('is-visible');toastTimer=setTimeout(clearToast,5000);}
function row(name,symbol,target,note,tail){const b=button('',typeof target==='function'?target:()=>open(target),'fza-row');b.dataset.accountNav=typeof target==='function'?name:target;const i=node('span','fza-row-icon');i.append(icon(symbol));const text=node('span','fza-row-copy');text.append(node('strong','',t(name)));if(note)text.append(node('small','',note));b.append(i,text);if(tail!==undefined)b.append(node('span','fza-row-tail',tail));b.append(icon('chevron'));return b;}
function block(...children){const div=node('div','fza-group');div.append(...children);return div;}
function heading(label,note){const box=node('div','fza-page-intro');box.append(node('h3','',label));if(note)box.append(node('p','',note));body.append(box);}
function goBack(){
 const previous=viewTrail.pop();
 if(previous)open(previous,{replace:true,back:true});
 else dialog.close();
}
function openMenuPage(next){viewTrail=[];open(next,{replace:true});}
function open(next='home',options={}){if(closed)return;
 if(!dialog.open)viewTrail=[];
 else if(view!==next&&!options.replace){
  const index=viewTrail.indexOf(next);
  if(index>=0)viewTrail.length=index;
  else viewTrail.push(view);
 }
 clearToast();if(view!==next)root.dispatchEvent(new CustomEvent('fz:account-view',{detail:{from:view,to:next}}));view=next;revision++;if(!dialog.open){returnFocus=document.activeElement;dialog.showModal();document.documentElement.classList.add('fz-account-open');window.FindziaModalScroll?.lock(dialog);}render();title.focus({preventScroll:true});body.scrollTop=0;
 loadConfig();}
let renderedBillingStamp='';
function render(){if(!dialog.open)return;
stopInbox?.();stopInbox=null;
const savedScroll=body.scrollTop,oldView=dialog.dataset.view;const positions=new Map();if(oldView===view&&view==='home')for(const el of body.children)positions.set(el.className,el.getBoundingClientRect().top);root.fzSupport?.detach();if(dialog.dataset.view!==view)dialog.dataset.view=view;const isHome=view==='home';dialog.dir=['ar','ur'].includes(root.dataset.lang)?'rtl':'ltr';title.textContent=t(isHome?'account':view==='profile'?'details':view);back.hidden=view==='creditLimit'||!viewTrail.length;actions.hidden=close.hidden=!back.hidden;back.setAttribute('aria-label',t('back'));gear.hidden=true;gear.setAttribute('aria-label',t('settings'));close.setAttribute('aria-label',t('close'));body.replaceChildren();
const sheet=view==='signin'&&bridge.listingSignIn;
dialog.classList.toggle('fza-listing-signin',!!sheet);
if(sheet){
 title.textContent=sheet.title;
 const note=node('p','fza-draft-note',sheet.note);
 note.id=dialog.id+'-draft-note';dialog.setAttribute('aria-describedby',note.id);
 body.append(note,providerButtons(sheet));
}else dialog.removeAttribute('aria-describedby');
if(sheet)return;
if(isHome)home();else if(view==='creditLimit')creditLimitPage();else if(view==='signin')signInPage();else if(view==='checkout')root.fzBilling?.renderCheckout(body);else if(view==='activity')activityPage();else if(view==='saved')saved();else if(view==='history')historyPage();else if(view==='settings')settings();else if(view==='notifications')notifications();else if(view==='profile')profile();else if(view==='usage')usagePage();else if(view==='subscription'||view==='plans')planPage();else if(view==='ask')help();else if(view==='about')about();else if(view==='privacy')privacyPage();
if(oldView===view)body.scrollTop=savedScroll;
if(positions.size&&!matchMedia('(prefers-reduced-motion: reduce)').matches)for(const el of body.children){const from=positions.get(el.className),dy=from-el.getBoundingClientRect().top;if(Number.isFinite(dy)&&Math.abs(dy)>1)el.animate([{transform:'translateY('+dy+'px)'},{transform:'translateY(0)'}],{duration:520,easing:'cubic-bezier(.22,1,.36,1)'});}

renderedBillingStamp=root.fzBilling?.renderStamp?.(view)||'';
}
function refreshBilling(){
 if(!dialog.open)return;
 // A server balance refresh must not replace a focused control or an entire page.
 if(view==='home'||view==='creditLimit'){
  const box=body.querySelector('[data-account-balance]');
  if(box)paintBalance(box);
  return;
 }
 if(['plans','checkout','usage','subscription'].includes(view)){
  const stamp=root.fzBilling?.renderStamp?.(view)||'';
  if(stamp!==renderedBillingStamp)render();
 }
}
function providerButtons(sheet){
 const login=node('section','fza-login'),status=node('div','fza-login-label');status.dataset.accountConnection='';
 const message=node('span');message.setAttribute('role','status');const retry=button(t('retry'),()=>loadConfig({force:true}),'fza-login-retry');retry.dataset.accountRetry='';status.append(message,retry);login.append(status);
 const buttons=node('div','fza-providers');
 if(sheet)login.dataset.draft='';
 for(const p of sheet?['apple','google']:['google','apple']){
  const b=button('',()=>signIn(p),'fza-provider');b.dataset.accountProvider=p;
  b.append(icon(p),node('span','',sheet?sheet[p]:t(p)));buttons.append(b);
 }
 login.append(buttons);updateProviderSection(login);return login;
}
function updateProviderSection(login){
 const connecting=!!configFlight||(!config&&!configError),message=login.querySelector('[role=status]');
 const pending=busy?'loginBusy':connecting?'loginConnecting':configError?'loginConnectionFailed':'';
 message.textContent=pending?t(pending):'';
 message.parentElement.hidden=!message.textContent;
 login.querySelector('[data-account-retry]').hidden=!configError||connecting||busy;
 for(const b of login.querySelectorAll('[data-account-provider]')){const enabled=config?.providers?.[b.dataset.accountProvider]===true;b.disabled=busy||!enabled;b.setAttribute('aria-busy',String(busy));b.title=config&&!configError&&!connecting&&!enabled?t('providerUnavailable'):'';}
}
function paintBalance(box){
 const rows=root.fzBilling?.balanceRows?.()||[[t('membership'),'—']];
 if(view==='home'&&rows[0]?.[1]==='—'){
  box.removeAttribute('data-values');
  box.replaceChildren(node('strong','fza-wallet-heading',t('creditLimit')));
  return;
 }
 const stamp=JSON.stringify(rows);
 if(box.dataset.values===stamp)return;
 box.dataset.values=stamp;
 box.replaceChildren(...rows.map(([label,value],index)=>{
  const line=node('div',index?'fza-metric':'fza-credit-summary');
  line.append(node('span','',label),node('strong','',value));return line;
 }));
}
function balanceBox(){
 const box=node('div','fza-balance');box.dataset.accountBalance='';paintBalance(box);return box;
}
function creditLimitPage(){
 const text=(en,arabic)=>window.FindziaI18n?.t(en,arabic,root)||(ar()?arabic:en);
 const actions=node('div','fzb-credit-actions');
 if(!session)actions.append(button(t('signin'),()=>open('signin'),'fza-primary'));
 actions.append(button(text('View plans','عرض الباقات'),()=>open('plans'),session?'fza-primary':'fza-button'));
 const message=session?text('Add credits to keep searching.','أضف رصيداً لمتابعة البحث.'):text('Sign in to use your account credits.','سجّل الدخول لاستخدام رصيد حسابك.');
 body.append(balanceBox(),node('p','fza-caption',message),actions);
}
function signInPage(){if(root.fzBilling?.selectedPlan())heading(t('chooseSignin'));root.fzBilling?.planSummary(body);if(!member)body.append(providerButtons());else body.append(node('p','fza-caption',t('member')+' '+member.email));body.append(button(t('keepBrowsing'),()=>dialog.close(),'fza-text'));}
function home(){
 const intro=node('div','fza-identity'),avatar=node('div','fza-avatar');avatar.append(icon('user'));
 const text=node('div');const name=node('h3','',member?.name||t(member?'account':'guest'));
 if(member?.name)name.setAttribute('translate','no');text.append(name);
 if(!member)text.append(node('p','fza-muted',t('welcome')));
 if(member?.email||member?.phone&&member.provider==='phone'){const email=node('p','fza-muted',member.email||member.phone);email.dir='ltr';email.setAttribute('translate','no');text.append(email);}
 intro.append(avatar,text);body.append(intro);if(!member)body.append(providerButtons());
 const shortcuts=node('nav','fza-shortcuts');shortcuts.setAttribute('aria-label',t('activity'));
 shortcuts.append(...activityLinks());body.append(shortcuts);
 const card=node('section','fza-credit-card'),actions=node('div','fza-wallet-actions');
 const buy=button(t('upgrade'),()=>open('plans'),'fza-primary');buy.dataset.accountUpgrade='';
 actions.append(button(t('usage'),()=>open('usage'),'fza-more'),buy);
 card.append(balanceBox(),actions);body.append(card);
 const options=block();
 if(member)options.append(row('details','user','profile'));
 options.append(row('settings','settings','settings'),row('menuHelp','help','ask'));
 if(member){const restore=row('restore','restore',restorePurchases);restore.dataset.accountRestore='';options.append(restore);}
 body.append(options);
 if(member){const out=button(t('logout'),logout,'fza-logout');out.dataset.accountLogout='';out.prepend(icon('logout'));body.append(out);}
}
function empty(symbol,name,note){const box=node('div','fza-empty'),mark=node('div','fza-empty-icon');mark.append(icon(symbol));box.append(mark,node('h3','',t(name)),node('p','',t(note)),button(t('search'),()=>{dialog.close();root.querySelector('[id^="fz-query-"]')?.focus();},'fza-primary'));body.append(box);}
function openShelf(shelf){
 if(!window.FindziaHubBridge?.records){open(shelf==='saved'?'saved':'history');return;}
 menuDestination='activity-tools';menuShelf=shelf;dialog.close();
}
function activityLinks(notes=false){
 return [listingsLink(true,notes),listingsLink(false,notes),
  row('saved','saved',()=>openShelf('saved'),notes&&t('savedNote')),
  row('history','history',()=>openShelf('recent'),notes&&t('historyNote'))];
}
function activityPage(){body.append(block(...activityLinks(true)))}
function saved(){const entries=bridge.accountSaved();if(!entries.length){empty('saved','savedEmpty','savedHint');return;}body.append(node('p','fza-caption',t('device')));const list=node('div','fza-product-list');for(const item of [...entries].reverse()){const card=node('article','fza-product'),a=node('a','fza-product-link');a.href=validURL(item.url);a.target='_blank';a.rel='noopener noreferrer sponsored';a.setAttribute('aria-label',item.title||t('goStore'));const media=node('div','fza-product-image');media.append(icon('photo'));if(validURL(item.image)){const img=node('img');img.src=validURL(item.image);img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';img.addEventListener('error',()=>img.remove(),{once:true});img.addEventListener('load',()=>media.classList.add('loaded'),{once:true});media.append(img);}const info=node('div','fza-product-info');info.append(node('h3','',item.title||item.raw_title||item.store),node('p','',item.store||''),node('strong','',item.price||''));a.append(media,info);const remove=button('',()=>{try{bridge.accountRemoveSaved(item.url);render();}catch(_){toast(t('storageError'));}},'fza-round fza-remove');remove.append(icon('close'));remove.setAttribute('aria-label',t('remove')+' '+(item.title||''));card.append(a,remove);list.append(card);}body.append(list);}
function historyTools(){const tools=node('div','fza-list-tools');tools.append(node('span','fza-caption',t('device')),button(t('clear'),()=>{const confirm=node('div','fza-confirm');confirm.append(node('p','',t('clearPrompt')),button(t('confirm'),()=>{if(write(historyKey,[])){history=[];document.dispatchEvent(new Event('fz:history-cleared'));render();}},'fza-danger'),button(t('cancel'),render,'fza-text'));tools.replaceWith(confirm);},'fza-text'));return tools;}
function historyPage(){
 const rows=read(historyKey,[]);
 if(Array.isArray(rows))history=rows.filter(x=>x&&typeof x.query==='string'&&Number.isFinite(x.at)&&Date.now()-x.at<90*864e5).slice(0,60);
 if(window.FindziaHubBridge?.records){
  body.append(block(row('pastResults','history',()=>{menuDestination='activity-tools';dialog.close();})));
  if(!history.length)return;
 }
 if(!history.length){empty('history','historyEmpty','historyHint');return;}body.append(historyTools());const list=node('div','fza-group');for(const item of history){const line=node('div','fza-history-line'),b=button('',()=>{
 if(item.kind==='market'){window.top.location.assign('/marketplace?'+new URLSearchParams(item.params));return;}
 const ui=window.FindziaWeb?.searchUI;
 if(ui&&item.kind!=='image'){
  ui.promptSearch({lang:root.dataset.lang,initial:item.query,submit:query=>{dialog.close();bridge.accountSearch(query,item.country)}});
  return;
 }
 dialog.close();if(item.kind==='image')root.querySelector('[data-photo-btn]')?.click();else bridge.accountSearch(item.query,item.country);
},'fza-history-search');b.append(icon(item.kind==='image'?'photo':'history'));const label=node('span');label.append(node('strong','',item.query||t('photo')),node('small','',(item.kind==='market'?(root.dataset.lang==='ar'?'السوق':'Marketplace')+' · ':'')+new Intl.DateTimeFormat(root.dataset.lang||'en',{month:'short',day:'numeric'}).format(item.at)+' · '+(item.country||'')));b.append(label,icon('arrow'));b.setAttribute('aria-label',t(item.kind==='image'?'photoAgain':'again')+' '+item.query);const remove=button('',()=>{const updated=history.filter(x=>x.id!==item.id);if(write(historyKey,updated)){history=updated;render();}},'fza-round');remove.append(icon('close'));remove.setAttribute('aria-label',t('remove')+' '+item.query);line.append(b,remove);list.append(line);}body.append(list);}
function toggle(label,note,key,action){const row=node('label','fza-toggle-row'),copy=node('span');copy.append(node('strong','',t(label)),node('small','',t(note)));const input=node('input','fza-switch');input.type='checkbox';input.checked=!!prefs[key];input.setAttribute('role','switch');input.dataset.accountToggle=key;input.addEventListener('change',async()=>{const next=input.checked;if(action&&!await action(next)){input.checked=false;return;}const updated={...prefs,[key]:next};if(write(prefsKey,updated))prefs=updated;else input.checked=!next;});row.append(copy,input);return row;}
function listingsLink(inbox=false,notes=false){
 const link=node('a','fza-row'),label=node('span','fza-row-copy'),symbol=node('span','fza-row-icon');
 link.href=inbox?'/sell?view=messages':'/sell?view=mine';link.target='_top';symbol.append(icon(inbox?'message':'list'));label.append(node('strong','',t(inbox?'messages':'myListings')));
 if(notes)label.append(node('small','',t(inbox?'messagesNote':'listingsNote')));
 link.append(symbol,label);
 if(inbox&&member){
  const count=node('b','fza-count');count.dir='ltr';count.hidden=true;link.append(count);
  stopInbox=window.FindziaHubBridge?.observeInbox?.(value=>{count.hidden=!value;count.textContent=value;});
 }
 link.append(icon('chevron'));return link;
}
function settings(){const preferences=node('section','fza-group fza-preferences');for(const [source,label] of [['[data-profile-market-select]','country'],['[data-profile-language-select]','language'],['[data-solar-mode]','appearance']]){const existing=root.querySelector(source);if(!existing)continue;const field=node('label','fza-field'),span=node('span','',label==='country'?(ar()?'السوق':'Market'):label==='language'?(ar()?'اللغة':'Language'):t('appearance')),select=node('select');for(const opt of existing.options)select.append(new Option(opt.textContent,opt.value));select.value=existing.value;select.dataset.accountPreference=label;select.addEventListener('change',()=>{existing.value=select.value;existing.dispatchEvent(new Event('change',{bubbles:true}));render();});field.append(span,select);preferences.append(field);}if(preferences.querySelector('select')){preferences.append(node('p','fza-caption',t('currencyNote')));body.append(preferences);}body.append(block(row('notifications','bell','notifications')),block(toggle('historySetting','historySettingHint','history')));
 if(window.FindziaHubBridge?.records||read(historyKey,[])?.length)body.append(historyTools());
}
function notifications(){heading(t('notifications'),t('notificationHint'));body.append(block(toggle('inApp','inAppHint','inApp'),toggle('browser','browserHint','browser',async next=>{if(!next)return true;if(!('Notification'in window)){toast(t('unsupported'));return false;}try{const result=await Notification.requestPermission();if(result!=='granted'){toast(t('denied'));return false;}toast(t('enabled'));return true;}catch(_){toast(t('unsupported'));return false;}})));}
function profile(){
 if(!member){heading(t('details'),t('signinDetails'));body.append(providerButtons());return;}
 const form=node('form','fza-group fza-contact');
 const nameField=node('label','fza-field'),nameInput=node('input');
 nameInput.type='text';nameInput.name='name';nameInput.autocomplete='name';nameInput.value=member.name||'';nameInput.dir='auto';nameInput.maxLength=100;nameInput.placeholder=t('namePlaceholder');nameInput.dataset.accountName='';
 const nameHint=node('small','fza-caption',t('nameHint'));nameHint.id=dialog.id+'-name-hint';nameInput.setAttribute('aria-describedby',nameHint.id);
 nameField.append(node('span','',t('name')),nameInput,nameHint);
 const email=node('label','fza-field'),address=node('input');
 address.type='text';address.value=member.email||t('noEmail');address.readOnly=true;address.dir='ltr';address.dataset.accountEmail='';
 const relay=member.provider==='apple'&&/^[^@\s]+@(?:privaterelay\.appleid\.com|private\.icloud\.com)$/i.test(member.email||'');
 const emailHint=node('small','fza-caption',t(relay?'appleEmailHint':'verified'));emailHint.id=dialog.id+'-email-hint';address.setAttribute('aria-describedby',emailHint.id);email.append(node('span','',t('email')),address,emailHint);
 const phone=node('label','fza-field'),number=node('input');
 number.type='tel';number.name='phone';number.autocomplete='tel';number.value=member.phone||'';number.dir='ltr';number.maxLength=24;number.placeholder='+965';number.dataset.accountPhone='';phone.append(node('span','',t('phone')),number,node('small','fza-caption',t('phoneHint')));
 const save=node('button','fza-primary',t('save'));save.type='submit';form.append(nameField,email,phone,save);
 if(member.provider==='phone'){email.remove();number.readOnly=true;phone.lastChild.remove();}
 const cleanName=value=>value.normalize('NFC').replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim();
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(save.disabled)return;
  const name=cleanName(nameInput.value),value=number.value.replace(/[\s()-]/g,'');
  if([...name].length>100||/[<>]/.test(name)){toast(t('nameInvalid'));nameInput.focus();return;}
  if(value&&!/^\+[1-9][0-9]{6,14}$/.test(value)){toast(t('phoneInvalid'));number.focus();return;}
  const accountID=member.id,access=session?.access_token,atRevision=revision,payload={phone:value};
  if(name!==(member.name||''))payload.name=name;
  save.disabled=true;nameInput.disabled=true;number.disabled=true;
  try{
   const data=await request('/profile',payload,access);
   if(session?.access_token!==access||member?.id!==accountID)return;
   if(!data.member||data.member.id!==accountID||('name'in payload&&data.member.name!==name))throw Error('profile_update_failed');
   member=data.member;
   if(form.isConnected){nameInput.value=member.name||'';number.value=member.phone||'';}
   else if(dialog.open&&view==='home')render();
   if(dialog.open&&revision===atRevision)toast(t('savedChanges'));
  }catch(e){
   if(session?.access_token===access&&member?.id===accountID&&dialog.open&&revision===atRevision)toast(t(e.code===401?'loginExpired':e.message==='invalid_name'?'nameInvalid':e.message==='invalid_phone'?'phoneInvalid':'error'));
  }finally{save.disabled=false;nameInput.disabled=false;number.disabled=false;}
 });
 body.append(form);
}
function usagePage(){if(root.fzBilling){root.fzBilling.renderUsage(body);return;}const c=counts();heading(t('usage'),t('device'));const summary=node('section','fza-usage-summary');summary.append(node('span','',t('thisMonth')),node('strong','',String(c.text+c.photo)),node('small','',new Intl.DateTimeFormat(root.dataset.lang||'en',{month:'long',year:'numeric'}).format(new Date())));body.append(summary);const group=node('div','fza-group');for(const [label,value]of [['text',c.text],['photo',c.photo],['limit',t('limitValue')]]){const row=node('div','fza-metric');row.append(node('span','',t(label)),node('strong','',String(value)));group.append(row);}body.append(group,node('p','fza-footnote',t('usageNote')));}
function planPage(){if(root.fzBilling){if(view==='subscription'&&member)root.fzBilling.renderUsage(body);else root.fzBilling.renderPlans(body);return;}const block=node('section','fza-plan-empty'),mark=node('div','fza-plan-symbol');mark.append(icon('spark'));block.append(mark,node('p','fza-eyebrow','FINDZIA'),node('h3','',t(view==='plans'?'plans':'subscription')),node('p','',t(view==='plans'?'plansText':'planStatus')),button(t('plansButton'),()=>dialog.close(),'fza-primary'),button(t('restore'),restorePurchases,'fza-text'));body.append(block);}
async function restorePurchases(){if(root.fzBilling?.restorePurchases)return root.fzBilling.restorePurchases();toast(t('restoreBusy'));try{await request('/restore',{});toast(t('restoreNote'));}catch(_){toast(t('restoreNote'));}}
function help(){window.FindziaSupport.mount(root,body,{api,open,close:()=>dialog.close()});}
function about(){
 heading(t('aboutTitle'),t('aboutText'));
 heading(t('sellTitle'),t('sellInfo'));
 heading(t('toolsTitle'),t('toolsInfo'));
 const policies=block();
 for(const [label,path] of [['privacy','privacy-policy'],['terms','terms-of-service'],['refund','refund-policy']]){
  const link=node('a','fza-row');link.href='/policies/'+path;link.target='_blank';link.rel='noopener';
  const mark=node('span','fza-row-icon');mark.append(icon('info'));
  const copy=node('span','fza-row-copy');copy.append(node('strong','',t(label)));
  link.append(mark,copy,icon('chevron'));policies.append(link);
 }
 body.append(policies);
}
function privacyPage(){heading(t('privacyTitle'));body.append(node('p','fza-policy',t('privacyText')));}
function buildMenu(){
 const menu=root.querySelector('[data-dark-menu]');if(!menu)return;
 menu.dataset.clearMenu='';menu.dataset.menuDesign='156.7.43';menu.dir=['ar','ur'].includes(root.dataset.lang)?'rtl':'ltr';
 menu.querySelectorAll('.fz-dark-menu-action').forEach(b=>b.hidden=true);
 const closeButton=menu.querySelector('[data-dark-menu-close]');
 if(closeButton){closeButton.replaceChildren(icon('close'));closeButton.setAttribute('aria-label',t('close'));closeButton.setAttribute('autofocus','');}
 const nav=node('nav','fza-main-nav');nav.setAttribute('aria-label',window.FindziaI18n?.t('Menu','القائمة',root)||'Menu');
 const entries=[['menuHome','search',null],['menuAccount','account','home'],['messages','messages','/sell?view=messages'],['myListings','mine','/sell?view=mine'],['menuActivity','activity','activity'],['menuPlans','plans','plans'],['settings','settings','settings'],['menuHelp','help','ask'],['menuAbout','about','about']];
 for(const [label,key,target] of entries){
  const link=button(t(label),()=>{
   menu.close();
   if(target?.startsWith('/sell?'))window.top.location.assign(target);
   else if(target)openMenuPage(target);
   else {dialog.close();if(bridge.newSearch)bridge.newSearch();else root.querySelector('[data-home-link]')?.click();}
  },'fza-nav-link');link.dataset.mainNav=key;nav.append(link);
 }
 const footer=node('footer','fza-nav-footer');
 const brand=node('span','fza-nav-brand','Findzia');brand.setAttribute('translate','no');
 footer.append(brand);
 const focused=menu.contains(document.activeElement)?document.activeElement?.dataset.mainNav:null;
 menu.querySelector('.fza-main-nav')?.remove();menu.querySelector('.fza-nav-footer')?.remove();menu.append(nav,footer);
 if(focused)nav.querySelector('[data-main-nav="'+focused+'"]')?.focus({preventScroll:true});
 menuState();
}

async function request(path,payload,token=session?.access_token){if(!api)throw Error('unavailable');const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),path==='/config'?15000:8000);try{const headers={Accept:'application/json'};if(token)headers.Authorization='Bearer '+token;if(payload!==undefined)headers['Content-Type']='application/json';const res=await fetch(api+'/api/account'+path,{method:payload===undefined?'GET':'POST',headers,body:payload===undefined?undefined:JSON.stringify(payload),credentials:'omit',signal:ctl.signal});const data=await res.json();if(!res.ok||!data.ok){const e=Error(data.error||data.detail||'account');e.code=res.status;throw e;}return data;}finally{clearTimeout(timer);}}
function mountSignIn(host){
 inlineLogin=providerButtons();
 inlineStatus=node('div','fza-inline-status');inlineStatus.setAttribute('role','status');
 inlineLogin.append(inlineStatus);host.append(inlineLogin);
 void loadConfig();
}
function loginVisible(){return dialog.open||!!inlineLogin?.getClientRects().length;}
function refreshProviderUI(){
 if(inlineLogin)updateProviderSection(inlineLogin);
 if(dialog.open&&!member)body.querySelectorAll('.fza-login').forEach(updateProviderSection);
}
function configNeedsRecovery(){return !config||configError||!config.providers.google||!config.providers.apple;}
async function loadConfig({force=false,automatic=false}={}){
 if(closed)return config;
 if(configFlight)return configFlight;
 const ttl=configNeedsRecovery()?5000:60000;
 if(!force&&config&&!configError&&Date.now()-configAt<ttl)return config;
 clearTimeout(configRetryTimer);configRetryTimer=null;
 if(!automatic)configAttempts=0;
 configAttempts++;
 configFlight=(async()=>{
  try{
   const next=await request('/config');
   if(typeof next.providers?.google!=='boolean'||typeof next.providers?.apple!=='boolean')throw Error('invalid_account_config');
   if(closed)return config;
   config=next;configAt=Date.now();configError=false;
  }catch(_){if(!closed)configError=true;}
  finally{
   configFlight=null;
   if(!closed){
    refreshProviderUI();
    // At most two automatic retries per open/manual recovery, only while visible.
    // No auth/start, callback, exchange or payment mutation is automatically retried.
    if(configNeedsRecovery()&&configAttempts<3&&loginVisible()&&!document.hidden){
     configRetryTimer=setTimeout(()=>{
      configRetryTimer=null;
      if(loginVisible()&&!document.hidden)loadConfig({force:true,automatic:true});
     },configAttempts*2000);
    }
   }
  }
  return config;
 })();
 refreshProviderUI();
 return configFlight;
}
function recoverConfig(){if(loginVisible()&&!document.hidden&&configNeedsRecovery())loadConfig({force:true});}
window.addEventListener('online',recoverConfig);
document.addEventListener('visibilitychange',recoverConfig);
function random(){const bytes=crypto.getRandomValues(new Uint8Array(32));return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
async function hash(value){const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
async function signIn(provider){if(busy)return;busy=true;refreshProviderUI();try{await loadConfig();if(configError||!config){toast(t('loginConnectionFailed'));return;}if(!config.providers?.[provider]){toast(t('loginUnavailable'));return;}await root.fzBilling?.beforeSignIn();const verifier=random()+random(),flow=random();sessionStorage.setItem(flowKey,JSON.stringify({verifier,flow,at:Date.now()}));const dest=new URL(window.FindziaHubBridge?.authReturnURL()||location.href);dest.hash='';const data=await request('/auth/start',{provider,return_to:dest.href,challenge:await hash(verifier),flow});const url=new URL(data.authorize_url);if(url.protocol!=='https:'||url.origin!==(provider==='google'?'https://accounts.google.com':'https://appleid.apple.com'))throw Error('invalid_redirect');toast(t('loginBusy'));if(window.FindziaHubBridge)window.FindziaHubBridge.navigateAuth(url.href);else location.assign(url.href);}catch(_){toast(t('loginFailed'));}finally{busy=false;refreshProviderUI();}}
async function resumeLogin(){const params=new URLSearchParams(location.hash.slice(1));if(params.has('findzia-auth-error')){window.history.replaceState(window.history.state,'',location.pathname+location.search);sessionStorage.removeItem(flowKey);open(bridge.listingSignIn?'signin':'home');toast(t('loginFailed'));return;}if(params.has('findzia-login')){window.history.replaceState(window.history.state,'',location.pathname+location.search);let flow;try{flow=JSON.parse(sessionStorage.getItem(flowKey));sessionStorage.removeItem(flowKey);}catch(_){}open(bridge.listingSignIn?'signin':'home');if(!flow||Date.now()-flow.at>600000||params.get('flow')!==flow.flow){toast(t('loginFailed'));return;}try{if(bridge.listingSignIn){busy=true;refreshProviderUI()}const data=await request('/auth/exchange',{code:params.get('findzia-login'),verifier:flow.verifier,flow:flow.flow},'');session={access_token:data.access_token,expires_at:data.expires_at};member=data.member;root.fzSupport?.clear();sessionStorage.setItem(sessionKey,JSON.stringify(session));render();}catch(_){session=null;member=null;toast(t('loginFailed'));}finally{if(bridge.listingSignIn){busy=false;refreshProviderUI()}}return;}await loadMember();}
async function loadMember(){
 const access=session?.access_token;if(!access)return;
 try{const data=await request('/me',undefined,access);if(session?.access_token!==access)return;
  member=data.member;root.fzSupport?.clear();render();
 }catch(e){if(e.code===401&&session?.access_token===access)expireSession();}
}
function acceptPhoneLogin(data){
 if(data?.verified!==true||data.member?.provider!=='phone')return false;
 return acceptSellerSession(data);
}
function acceptInstagramLogin(data){
 if(data?.member?.provider!=='instagram'||storedSession())return false;
 return acceptSellerSession(data);
}
function acceptSellerSession(data){
 if(session||!data?.access_token||!(data.expires_at*1000>Date.now()))return false;
 session={access_token:data.access_token,expires_at:data.expires_at};
 member=data.member;
 try{sessionStorage.setItem(sessionKey,JSON.stringify(session));}catch{}
 root.fzSupport?.clear();root.dispatchEvent(new Event('fz:account-session'));render();
 return true;
}
function syncTabSession(){
 const next=storedSession();if(next?.access_token===session?.access_token)return;
 session=next;member=null;root.fzSupport?.clear();
 root.fzAccount.ready=loadMember();
 root.dispatchEvent(new CustomEvent('fz:account-session',{detail:{synced:true}}));render();
}
function expireSession(){
 const access=session?.access_token;
 if(storedSession()?.access_token===access){try{sessionStorage.removeItem(sessionKey);}catch{}}
 session=null;member=null;root.fzSupport?.clear();root.dispatchEvent(new Event('fz:account-session'));render();
}
function restoreTabSession(event){if(event.persisted)syncTabSession();}
window.addEventListener('pageshow',restoreTabSession);
async function logout(){if(!member)return;const token=session?.access_token;member=null;session=null;root.dispatchEvent(new Event('fz:account-session'));try{sessionStorage.removeItem(sessionKey);}catch(_){}render();try{await request('/logout',{},token);}catch(_){}toast(t('logoutDone'));}
function record(data){if(seen.has(data.id))return;seen.add(data.id);if(seen.size>100)seen.delete(seen.values().next().value);counts();const kind=data.kind==='image'?'photo':'text';usage[kind]=(Number(usage[kind])||0)+1;write(usageKey,usage);const entry={id:Date.now().toString(36)+'-'+data.id,generation:data.id,query:String(data.query||'').slice(0,240),country:data.country||bridge.context().country,kind:data.kind,at:Date.now()};lastRecord=entry;if(prefs.history){history=[entry,...history.filter(x=>!(entry.query&&x.query===entry.query&&x.kind===entry.kind&&x.country===entry.country))].slice(0,60);write(historyKey,history);}if(dialog.open&&['home','usage','history'].includes(view))render();}
function done(id){if(!lastRecord||lastRecord.generation!==id)return;const c=bridge.context();const entry=lastRecord;lastRecord=null;if(prefs.history){const found=history.find(x=>x.id===entry.id);if(found){found.query=String(c.query||found.query||t('photo')).slice(0,240);write(historyKey,history);}}if(prefs.inApp)bridge.accountNotice(t('finished'));if(prefs.browser&&document.hidden&&'Notification'in window&&Notification.permission==='granted'){try{const n=new Notification('Findzia',{body:t('finished'),tag:'findzia-search-complete'});n.onclick=()=>{window.focus();n.close();};}catch(_){}}}
root.fzAccountRequest=record;root.fzAccountComplete=done;
const capture=e=>{const target=e.target.closest('[data-profile-settings],[data-dark-settings],[data-dark-saved]');if(!target||!root.contains(target))return;e.preventDefault();e.stopImmediatePropagation();root.querySelector('[data-dark-menu]')?.close();open(target.hasAttribute('data-dark-saved')?'saved':'home');};root.addEventListener('click',capture,true);
function labels(){buildMenu();root.querySelectorAll('[data-profile-settings],.fz-dark-header [data-dark-settings]').forEach(el=>{el.setAttribute('aria-label',t('account'));el.setAttribute('aria-controls',dialog.id);});dialog.dataset.theme=root.dataset.theme;}
function menuState(){const home=root.querySelector('[data-main-nav="search"]');if(home){if(root.dataset.homeState==='empty')home.setAttribute('aria-current','page');else home.removeAttribute('aria-current');}}
const mainMenu=root.querySelector('[data-dark-menu]');const menuObserver=mainMenu?new MutationObserver(()=>{root.querySelectorAll('[data-dark-menu-open],[data-results-menu-open]').forEach(button=>button.setAttribute('aria-expanded',String(mainMenu.open)));if(mainMenu.open){menuState();window.FindziaModalScroll?.lock(mainMenu);}else window.FindziaModalScroll?.unlock(mainMenu);}):null;menuObserver?.observe(mainMenu,{attributes:true,attributeFilter:['open']});
const observer=new MutationObserver(()=>{clearToast();labels();render();});observer.observe(root,{attributes:true,attributeFilter:['data-lang','data-theme']});labels();
dialog.addEventListener('close',()=>{if(dialog.open)return;root.fzSupport?.detach();clearTimeout(configRetryTimer);configRetryTimer=null;viewTrail=[];root.dispatchEvent(new CustomEvent('fz:account-closed',{detail:{destination:menuDestination,shelf:menuShelf}}));menuDestination=null;menuShelf='recent';stopInbox?.();stopInbox=null;window.FindziaModalScroll?.unlock(dialog);document.documentElement.classList.remove('fz-account-open');if(returnFocus?.isConnected&&!document.querySelector('dialog[open]'))returnFocus.focus({preventScroll:true});});
dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
const onStorage=e=>{if(e.storageArea===sessionStorage&&(e.key===sessionKey||e.key===null))syncTabSession();if(e.key===historyKey){const value=read(historyKey,[]);if(Array.isArray(value))history=value.slice(0,60);}if(e.key===usageKey)usage=read(usageKey,{});if(e.key===prefsKey)prefs={...prefs,...read(prefsKey,{})};if(dialog.open)render();};window.addEventListener('storage',onStorage);
const cleanup=e=>{if(!e.target?.contains(root))return;closed=true;clearTimeout(configRetryTimer);window.removeEventListener('online',recoverConfig);document.removeEventListener('visibilitychange',recoverConfig);observer.disconnect();menuObserver?.disconnect();if(mainMenu)window.FindziaModalScroll?.unlock(mainMenu);root.removeEventListener('click',capture,true);window.removeEventListener('storage',onStorage);window.removeEventListener('pageshow',restoreTabSession);delete root.fzAccountRequest;delete root.fzAccountComplete;dialog.close();dialog.remove();clearTimeout(toastTimer);document.removeEventListener('shopify:section:unload',cleanup);};document.addEventListener('shopify:section:unload',cleanup);
root.fzAccount={openMenuPage,mountSignIn,acceptPhoneLogin,acceptInstagramLogin,session:()=>session,member:()=>member,open,close:()=>dialog.close(),render,refreshBilling,dismissCreditLimit:()=>{if(dialog.open&&view==='creditLimit')dialog.close();},expire:expireSession};
root.fzAccount.ready=resumeLogin();
root.dispatchEvent(new Event('fz:account-ready'));
}
const style=node('style');style.textContent=`
html.fz-account-open{overflow:hidden}
.fz-account{--a-bg:#f7f7f2;--a-surface:#fff;--a-ink:#24332d;--a-muted:#737a73;--a-line:#e4e6dc;--a-soft:#edf0e7;--a-accent:#354e3f;--a-peach:#f8e8d7;--a-amber:#9b5429;box-sizing:border-box;width:min(620px,calc(100vw - 40px));max-width:none;height:min(900px,94dvh);max-height:94dvh;margin:auto;padding:0;border:1px solid var(--a-line);border-radius:28px;background:var(--a-bg);color:var(--a-ink);box-shadow:0 26px 100px #12261c30;font-family:inherit;overflow:hidden}
.fz-account[data-theme=dark]{--a-bg:#202622;--a-surface:#2b332d;--a-ink:#f4f4e9;--a-muted:#b7bdb1;--a-line:#414b41;--a-soft:#354035;--a-accent:#dce5d1;--a-peach:#4b3829;--a-amber:#ffc38d}
.fz-account::backdrop{background:#18251c65;backdrop-filter:blur(7px)}
.fz-account[data-view=creditLimit]{width:min(390px,calc(100% - 32px));height:auto;max-height:calc(100dvh - 32px);margin:auto;border:1px solid var(--a-line);border-radius:22px}
.fz-account[data-view=creditLimit] .fza-header{min-height:58px;padding:12px 18px}
.fz-account[data-view=creditLimit] .fza-body{padding:16px 20px 20px;flex:0 1 auto}
.fz-account[data-view=creditLimit] .fza-caption{font-size:15px}
.fz-account[open]{display:flex;flex-direction:column}.fz-account *{box-sizing:border-box}.fz-account [hidden]{display:none!important}.fz-account button,.fz-account input,.fz-account select{font:inherit}.fz-account button{cursor:pointer;-webkit-tap-highlight-color:transparent}.fz-account button:disabled{cursor:default;opacity:.48}.fz-account svg{width:22px;height:22px;flex-shrink:0}.fz-account button:focus-visible,.fz-account a:focus-visible,.fz-account summary:focus-visible{outline:2px solid #aa784c;outline-offset:3px}.fz-account h2:focus{outline:none}.fz-account input:focus-visible,.fz-account select:focus-visible{outline:2px solid #819179;outline-offset:2px}
.fza-header{display:grid;grid-template-columns:40px minmax(0,1fr) 40px;align-items:center;gap:10px;min-height:78px;padding:18px 26px;border-bottom:1px solid var(--a-line);flex:none;background:var(--a-bg)}.fza-header h2:focus{outline:none!important;box-shadow:none!important}.fza-header h2{grid-column:2;grid-row:1;text-align:center;font-size:20px;letter-spacing:-.4px;line-height:1.35;font-weight:600;margin:0;flex:1}.fza-header-actions{grid-column:3;grid-row:1;display:flex;gap:8px;align-items:center}.fza-round{display:inline-flex;align-items:center;justify-content:center;flex:none;width:42px;height:42px;border:1px solid var(--a-line);border-radius:50%;background:var(--a-surface);color:var(--a-ink);padding:0}.fza-round svg{width:19px;height:19px}.fza-round:hover{background:var(--a-soft)}.fza-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:24px 26px max(26px,env(safe-area-inset-bottom))}.fza-identity{display:flex;align-items:center;gap:16px;margin:0 0 22px}.fza-avatar{display:flex;align-items:center;justify-content:center;width:62px;height:62px;border-radius:22px;background:var(--a-soft);flex:none}.fza-avatar svg{width:28px;height:28px;stroke-width:1.3}.fza-eyebrow{font-size:10px;line-height:1.5;font-weight:650;letter-spacing:.09em;color:var(--a-muted);margin:0 0 5px}.fza-identity h3{font-size:22px;font-weight:600;line-height:1.4;letter-spacing:-.6px;margin:0;overflow-wrap:anywhere}.fza-muted{color:var(--a-muted);font-size:12px;line-height:1.7;margin:3px 0 0}.fza-login{margin-bottom:24px}.fza-login-label{font-size:12px;color:var(--a-muted);margin:0 0 10px}.fza-providers{display:grid;grid-template-columns:1fr 1fr;gap:10px}.fza-provider{display:flex;justify-content:center;align-items:center;gap:9px;flex-wrap:wrap;min-height:49px;padding:10px 12px;background:var(--a-surface);border:1px solid var(--a-line);border-radius:14px;color:var(--a-ink);font-size:14px;font-weight:600}.fza-provider svg{width:19px;height:19px}.fza-login-status{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:12px;color:var(--a-muted);font-size:14px}.fza-login-status p{margin:0;line-height:1.5}.fza-login-retry{width:auto;min-width:90px;min-height:44px;padding:8px 14px;white-space:nowrap}.fza-provider small{font-size:10px;color:var(--a-muted);font-weight:400}.fza-provider:hover{border-color:#a0ab99}
.fza-membership{background:var(--a-soft);border:1px solid var(--a-line);border-radius:23px;padding:22px 20px 8px;margin-bottom:16px}.fza-membership>.fza-eyebrow{color:var(--a-accent)}.fza-membership h3{font-size:24px;letter-spacing:-.8px;line-height:1.35;margin:8px 0}.fza-membership-copy{font-size:12px;color:var(--a-muted);line-height:1.7;margin:0 0 17px}.fza-upgrade{width:100%;min-height:45px;display:flex;align-items:center;justify-content:center;gap:10px;border:0;background:var(--a-accent);color:var(--a-bg);border-radius:13px;font-size:13px;font-weight:600;padding:11px 16px;margin-bottom:13px}.fza-upgrade:hover{filter:brightness(1.08)}.fza-upgrade svg{width:17px;height:17px}.fza-membership .fza-group{background:transparent;border:none;margin:0}.fza-membership .fza-row{padding-inline:0;min-height:53px}.fza-membership .fza-row-icon{background:transparent}.fza-membership .fza-row:first-child{border-top:0}.fza-membership .fza-row-icon svg{width:19px;height:19px}.fza-restore{display:flex;justify-content:center;align-items:center;gap:7px;border:0;background:none;color:var(--a-muted);font-size:11px;padding:13px 0;min-height:44px;width:100%;border-top:1px solid var(--a-line)}.fza-restore svg{width:15px;height:15px}
.fza-group{background:var(--a-surface);border:1px solid var(--a-line);border-radius:19px;margin:0 0 17px;overflow:hidden}.fza-row{display:flex;align-items:center;gap:12px;min-height:63px;padding:14px 17px;border:0;width:100%;text-align:start;background:none;color:var(--a-ink)}.fza-row+.fza-row{border-top:1px solid var(--a-line)}.fza-row:hover{background:var(--a-soft)}.fza-row-icon{width:28px;display:flex;align-items:center;justify-content:center;flex:none}.fza-row-copy{flex:1;min-width:0}.fza-row-copy strong{display:block;font-size:14px;font-weight:550;line-height:1.5}.fza-row-copy small{display:block;font-size:11px;color:var(--a-muted);margin-top:4px}.fza-row>svg{width:16px;height:16px;color:var(--a-muted)}.fza-row-tail{font-size:12px;color:var(--a-muted)}.fza-tiles{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:19px}.fza-tile{text-align:start;padding:17px;border:1px solid var(--a-line);border-radius:19px;background:var(--a-surface);color:var(--a-ink)}.fza-tile>div{display:flex;justify-content:space-between;align-items:center;margin-bottom:17px}.fza-tile-count{font-size:13px;color:var(--a-muted);min-width:26px;text-align:center;border-radius:50%;padding:3px;background:var(--a-bg)}.fza-tile strong{display:block;font-size:15px;font-weight:550}.fza-tile small{display:block;font-size:10px;color:var(--a-muted);margin-top:6px}.fza-tile:hover{border-color:#a0ab99}.fza-logout{display:flex;gap:9px;align-items:center;justify-content:center;width:100%;background:none;border:0;color:var(--a-muted);padding:13px;font-size:13px;min-height:45px}.fza-logout svg{width:18px;height:18px}
.fza-page-intro{margin:4px 0 24px}.fza-page-intro h3{font-size:24px;line-height:1.35;letter-spacing:-.5px;margin:0 0 10px;font-weight:550}.fza-page-intro p{font-size:14px;color:var(--a-muted);line-height:1.8;margin:0}.fza-caption,.fza-footnote{font-size:12px;line-height:1.8;color:var(--a-muted);margin:0 0 15px}.fza-footnote{margin:20px 0 0}.fza-empty{display:flex;flex-direction:column;align-items:center;text-align:center;min-height:400px;padding:65px 12px 30px}.fza-empty-icon{display:flex;justify-content:center;align-items:center;background:var(--a-soft);border-radius:24px;width:80px;height:80px;margin-bottom:22px}.fza-empty-icon svg{width:32px;height:32px}.fza-empty h3{font-size:22px;font-weight:550;margin:0 0 10px}.fza-empty p{font-size:13px;color:var(--a-muted);line-height:1.8;max-width:280px;margin:0 0 24px}.fza-primary{background:var(--a-accent);color:var(--a-bg);border:0;border-radius:14px;min-height:48px;padding:13px 22px;font-size:14px;font-weight:550}.fza-text{border:0;background:none;color:var(--a-muted);font-size:12px;padding:12px 2px;min-height:44px;text-decoration:underline;text-underline-offset:4px}.fza-danger{background:#a44635;color:white;border:0;border-radius:10px;padding:10px 20px;min-height:44px}.fza-confirm{background:var(--a-peach);padding:15px;border-radius:15px;margin-bottom:20px}.fza-confirm>p{margin:0 0 8px;font-size:14px}.fza-confirm>.fza-text{margin-inline-start:18px}.fza-list-tools{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}.fza-list-tools .fza-caption{margin:0}
.fza-product{display:flex;align-items:center;gap:8px;background:var(--a-surface);border:1px solid var(--a-line);border-radius:18px;padding:11px;margin-bottom:12px;position:relative}.fza-product-link{display:flex;align-items:center;gap:13px;flex:1;min-width:0;text-decoration:none;color:var(--a-ink)}.fza-product-image{position:relative;width:86px;height:105px;border-radius:12px;background:var(--a-bg);display:flex;align-items:center;justify-content:center;flex:none;overflow:hidden}.fza-product-image svg{color:var(--a-muted)}.fza-product-image img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:var(--a-surface)}.fza-product-image.loaded svg{visibility:hidden}.fza-product-info{min-width:0;flex:1}.fza-product-info h3{font-size:13px;font-weight:550;line-height:1.5;margin:0 0 6px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}.fza-product-info p{font-size:11px;color:var(--a-muted);margin:0 0 7px}.fza-product-info strong{font-size:14px;font-weight:600}.fza-remove{width:32px;height:32px;align-self:flex-start}.fza-remove svg{width:15px;height:15px}.fza-history-line{display:flex;gap:5px;align-items:center;padding:5px 10px}.fza-history-line+.fza-history-line{border-top:1px solid var(--a-line)}.fza-history-search{display:flex;align-items:center;gap:12px;text-align:start;flex:1;min-width:0;border:0;background:none;color:var(--a-ink);padding:13px 3px;min-height:74px}.fza-history-search>span{flex:1;min-width:0}.fza-history-search strong{display:block;font-size:13px;font-weight:550;line-height:1.6;overflow-wrap:anywhere}.fza-history-search small{display:block;font-size:10px;color:var(--a-muted);margin-top:5px}.fza-history-search>svg{width:18px;height:18px;color:var(--a-muted)}.fza-history-line>.fza-round{width:32px;height:32px;border:0;background:none}
.fza-toggle-row{display:flex;align-items:center;gap:15px;min-height:87px;padding:20px}.fza-toggle-row+.fza-toggle-row{border-top:1px solid var(--a-line)}.fza-toggle-row>span{flex:1}.fza-toggle-row strong{display:block;font-size:14px;font-weight:550;line-height:1.5}.fza-toggle-row small{display:block;font-size:11px;line-height:1.7;color:var(--a-muted);margin-top:4px}.fza-switch{appearance:none;-webkit-appearance:none;cursor:pointer;background:#c6ccc1;position:relative;width:42px;height:25px;border-radius:30px;flex:none;border:0;margin:0}.fza-switch:before{content:'';position:absolute;width:19px;height:19px;background:white;border-radius:50%;top:3px;left:3px;box-shadow:0 1px 3px #0002;transition:transform .15s}.fza-switch:checked{background:#57724f}.fza-switch:checked:before{transform:translateX(17px)}.fza-field{min-width:0;display:flex;flex-direction:column;gap:9px;margin:0 0 18px}.fza-field>span{font-size:12px;font-weight:550}.fza-field input,.fza-field select{border:1px solid var(--a-line);border-radius:12px;background:var(--a-bg);color:var(--a-ink);padding:12px 14px;min-height:46px;width:100%;min-width:0;box-sizing:border-box;font-size:14px}.fza-field input:read-only{color:var(--a-muted)}.fza-field .fza-caption{font-size:11px;margin:0}.fza-preferences,.fza-contact{padding:20px}.fza-section-title{font-size:14px;font-weight:550;margin:0 0 20px}.fza-contact .fza-primary{width:100%}.fza-name-link{display:block;border:0;background:none;color:var(--a-muted);font-size:12px;line-height:1.5;min-height:36px;padding:5px 0;text-align:start;text-decoration:underline;text-underline-offset:3px}.fza-contact input:disabled{opacity:.7}.fza-contact .fza-primary:disabled{opacity:.6;cursor:wait}.fza-contact .fza-field input{font-size:16px}.fza-usage-summary{display:flex;flex-direction:column;gap:7px;align-items:center;justify-content:center;padding:35px 20px;margin-bottom:20px;background:var(--a-soft);border:1px solid var(--a-line);border-radius:22px}.fza-usage-summary span{font-size:13px;color:var(--a-muted)}.fza-usage-summary strong{font-size:64px;line-height:1.25;letter-spacing:-3px;font-weight:500}.fza-usage-summary small{font-size:12px;color:var(--a-muted)}.fza-metric{display:flex;align-items:center;justify-content:space-between;gap:15px;padding:20px;font-size:13px}.fza-metric+.fza-metric{border-top:1px solid var(--a-line)}.fza-metric strong{font-weight:550}.fza-plan-empty{text-align:center;padding:35px 14px}.fza-plan-symbol{margin:0 auto 25px;width:80px;height:80px;border-radius:25px;background:var(--a-soft);display:flex;align-items:center;justify-content:center}.fza-plan-symbol svg{width:34px;height:34px}.fza-plan-empty h3{font-size:28px;font-weight:550;margin:12px 0}.fza-plan-empty>p:not(.fza-eyebrow){color:var(--a-muted);line-height:1.9;font-size:14px;max-width:330px;margin:0 auto 25px}.fza-plan-empty .fza-primary{display:block;width:100%;max-width:330px;margin:0 auto 9px}.fza-faq{border-bottom:1px solid var(--a-line);padding:0 0 15px;margin:0 0 20px}.fza-faq summary{cursor:pointer;font-size:14px;font-weight:550;line-height:1.7;padding:12px 0}.fza-faq p{font-size:13px;line-height:1.9;color:var(--a-muted);margin:6px 0 0}.fza-about-brand{font-family:Georgia,serif;font-size:50px;letter-spacing:-3px;margin:10px 0 30px}.fza-toast{position:absolute;z-index:10;inset-inline:18px;bottom:max(14px,env(safe-area-inset-bottom));background:#25392f;color:white;padding:13px 17px;border:1px solid #647968;border-radius:14px;box-shadow:0 8px 30px #0002;font-size:13px;line-height:1.7;margin:0;transform:translateY(140%);visibility:hidden;transition:transform .18s,visibility .18s;pointer-events:none}.fza-toast.is-visible{transform:translateY(0);visibility:visible}.fz-account[dir=rtl] .fza-eyebrow{letter-spacing:0}.fz-account[dir=rtl] [data-account-back] svg,.fz-account[dir=rtl] .fza-row>svg,.fz-account[dir=rtl] .fza-upgrade>svg,.fz-account[dir=rtl] .fza-history-search>svg:last-child{transform:scaleX(-1)}
@media(max-width:600px){.fz-account{width:100%;max-width:100%;height:100dvh;max-height:100dvh;margin:0;border:0;border-radius:0}.fza-header{min-height:72px;padding:calc(15px + env(safe-area-inset-top)) 20px 15px}.fza-header h2{font-size:19px}.fza-body{padding:22px 20px max(22px,env(safe-area-inset-bottom))}.fza-identity{gap:12px;margin-bottom:20px}.fza-identity h3{font-size:21px}.fza-avatar{width:54px;height:54px;border-radius:19px}.fza-membership{padding:20px 17px 6px}.fza-membership h3{font-size:23px}.fza-tiles{gap:10px}.fza-tile{padding:16px}.fza-tile>div{margin-bottom:14px}.fza-row{padding:13px 15px;min-height:59px}.fza-product-image{width:73px;height:95px}.fza-product-link{gap:10px}.fza-identity .fza-eyebrow{font-size:10px}}
@media(prefers-reduced-motion:reduce){.fz-account *{transition:none!important;scroll-behavior:auto!important}}

/* Clear interface: one heading, one primary action, compact rows. */
.fz-account{--a-bg:#fff;--a-surface:#fff;--a-soft:#f3f5f2;--a-line:#e1e6df;--a-ink:#20312a;--a-muted:#59675e;border-radius:18px;height:min(760px,92dvh)}
.fz-account[data-theme=dark]{--a-bg:#202622;--a-surface:#272f29;--a-soft:#303b32;--a-line:#465348;--a-ink:#f5f6f0;--a-muted:#bcc7bd}
.fza-header{min-height:68px;padding:14px 24px}.fza-header h2{font-size:19px;font-weight:650}.fza-round{width:40px;height:40px;border-radius:12px;background:transparent}
.fza-body{padding:24px}.fza-identity{gap:12px;margin-bottom:24px}.fza-identity h3{font-size:19px;letter-spacing:-.3px}.fza-avatar{width:46px;height:46px;border-radius:12px}.fza-identity .fza-muted{font-size:13px;overflow-wrap:anywhere}.fza-identity>div:last-child{min-width:0}
.fza-login-label{display:flex;align-items:center;justify-content:space-between;gap:8px;height:32px;min-height:32px;margin:0 0 10px;font-size:12px;line-height:1.25}.fza-login-label [role=status]{min-width:0}.fza-login-label .fza-login-retry{border:0;background:none;color:var(--a-accent);font:inherit;text-decoration:underline;padding:6px;min-width:0;min-height:32px;flex:none}.fza-providers .fza-provider{height:49px;flex-wrap:nowrap}.fza-credit-card{background:var(--a-soft);border:1px solid var(--a-line);border-radius:14px;padding:20px;margin-bottom:24px}.fza-credit-summary{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:18px}.fza-credit-summary span{font-size:14px}.fza-credit-summary strong{font-size:38px;line-height:1.15;letter-spacing:-1px}.fza-credit-card .fza-primary{width:100%}
.fza-balance{margin-bottom:16px}.fza-balance .fza-credit-summary{margin-bottom:6px}.fza-balance .fza-metric{display:flex;justify-content:space-between;align-items:center;padding:6px 0;gap:12px;font-size:14px}
.fza-primary,.fza-upgrade{border-radius:10px;min-height:46px;font-size:14px;font-weight:600}.fza-group{border-radius:12px;margin-bottom:18px}.fza-row{min-height:56px;padding:13px 16px}.fza-row-copy strong{font-size:14px;font-weight:500}.fza-row-copy small{font-size:12px}.fza-page-intro{margin:0 0 20px}.fza-page-intro h3{font-size:21px;font-weight:650}.fza-page-intro p{font-size:14px;line-height:1.65}.fza-empty{min-height:280px;padding:36px 12px}.fza-empty h3{font-size:20px}.fza-empty-icon{width:56px;height:56px;border-radius:14px;margin-bottom:18px}.fza-policy{font-size:14px;line-height:1.8;margin:0}.fza-usage-summary{border-radius:14px;padding:24px}.fza-usage-summary strong{font-size:42px;letter-spacing:-1px}.fza-footnote{font-size:12px;line-height:1.65}.fza-logout{margin-top:14px;justify-content:flex-start;padding-inline:0}.fza-toast{font-size:13px}
@media(max-width:600px){.fz-account{height:100dvh;max-height:100dvh;border-radius:0}.fza-header{padding:calc(12px + env(safe-area-inset-top)) 20px 12px}.fza-body{padding:22px 20px max(22px,env(safe-area-inset-bottom))}}

.fz-account .fza-login-label[hidden],.fz-account .fza-count[hidden]{display:none}
.fz-account .fza-wallet-heading{font-size:16px;font-weight:600}
.fz-account .fza-body .fza-row-copy strong,.fz-account .fza-body .fza-field>span:first-child{font-size:15px}
.fz-account .fza-body .fza-field select{font-size:16px}
.fz-account .fza-body .fza-row-copy small{font-size:13px;line-height:1.5}
.fz-account .fza-identity>div:last-child{min-width:0}
.fz-account .fza-shortcuts,.fz-account .fza-wallet-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.fz-account .fza-shortcuts{margin-bottom:16px}
.fz-account .fza-shortcuts .fza-row{border:1px solid var(--a-line);background:var(--a-surface);border-radius:14px;min-height:56px;padding:9px 12px;gap:8px}
.fz-account .fza-shortcuts .fza-row>svg{display:none}
.fz-account .fza-shortcuts .fza-row-icon{color:var(--a-accent);width:20px}
.fz-account .fza-shortcuts .fza-row-copy strong{font-weight:600;overflow-wrap:anywhere}
.fz-account .fza-count{border-radius:99px;background:var(--a-accent);color:var(--a-bg);font:600 11px/20px system-ui;min-width:20px;text-align:center;padding-inline:4px}
.fz-account .fza-credit-card{margin-bottom:16px;padding:16px}
.fz-account .fza-wallet-actions :is(.fza-primary,.fza-more){width:100%;margin:0;padding:8px;min-height:44px;line-height:1.4;font-size:14px;font-weight:600;border-radius:12px;overflow-wrap:anywhere}
.fz-account .fza-more{background:var(--a-surface);border:1px solid var(--a-line);color:var(--a-accent)}
.fz-account .fza-shortcuts .fza-row:is(:hover,:focus-visible),.fz-account .fza-more:hover{border-color:var(--a-accent)}
@media(max-width:365px){.fz-account .fza-shortcuts .fza-row{padding-inline:7px;gap:5px}.fz-account .fza-body .fza-shortcuts .fza-row-copy strong{font-size:13px}}
`;style.dataset.findziaAccountStyle='';if(!document.querySelector('[data-findzia-account-style]'))document.head.append(style);
function boot(){document.querySelectorAll('.fz-home').forEach(mount);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();document.addEventListener('shopify:section:load',boot);
})();
