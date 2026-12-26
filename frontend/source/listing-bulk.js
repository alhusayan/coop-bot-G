// A batch is private in this tab until the seller explicitly submits it.
function startBulk(){
 const fileOnly=params.get('import')==='ig-zip';
 const instagram=!!$('instagram-choice')&&(fileOnly||params.get('import')==='instagram');
 const exportHint=()=>say('اختر حسابك، ثم «تصدير إلى الجهاز». حدّد المنشورات فقط بصيغة JSON. نزّل ملف ZIP وارجع هني بدون فك الضغط.',
  'Choose your profile and export to your device. Select only posts in JSON format. Download the ZIP and come back without unzipping it.');
 const say=(ar,en)=>language==='ar'?ar:en;
 const igErrors={
  ig_permission:say('ما حصلنا على إذن قراءة الحساب. وافق على مشاركة معلومات الحساب في إنستغرام.','Allow access to your Instagram profile to continue.'),
  ig_profile:say('تعذّرت قراءة بيانات الحساب من إنستغرام. تأكد إنك اخترت حساب أعمال أو منشئ محتوى.','Could not read the Instagram profile. Check that you chose a business or creator account.'),
  ig_media:say('تعرّفنا على الحساب، لكن تعذّر تحميل المنشورات. تقدر تستخدم ملف إنستغرام ZIP.','Account confirmed, but posts could not be loaded. You can use an Instagram ZIP instead.')
 };
 const errors={
  batch_limit:say('الحد ١٠٠ منتج في الدفعة.','Choose up to 100 products.'),
  bulk_daily:say('وصلت لحد ١٠٠ إعلان خلال ٢٤ ساعة.','Limit of 100 listings in 24 hours reached.'),
  bulk_file:say('راجع نموذج الملف وحجم الملف (حتى ١٫٤ ميغابايت).','Check the file against the template (up to 1.4 MB).'),
  bulk_image:say('أضف صورة من جهازك.','Choose a photo from your device.'),
  bulk_image_limit:say('وصلت إلى حدّ استيراد الصور. حاول لاحقاً.','Image import limit reached. Try again later.'),
  bulk_busy:say('خدمة الاستيراد مشغولة. حاول بعد قليل.','Import is busy. Try again shortly.'),
  duplicate:say('هذا الإعلان موجود مسبقاً.','This listing already exists.')
 };
 const failure=e=>errors[e.code]||t(errorText(e));
 let draftLimited=false;
 const make=(type,label,fn,cls='secondary')=>{
  const b=el('button',label,cls);b.type=type;b.onclick=fn;return b;
 };
 const input=(type,name)=>{
  const i=el('input','');i.type=type;i.setAttribute('aria-label',name);i.placeholder=name;return i;
 };
 kind='bulk';show('compose');$('compose').dataset.stage='bulk';
 $('form-title').textContent=t('bulk');
 for(const id of ['photo-start','photo-field','copy-details','price-wrap','service-fields','draft-assist','description-preview'])$(id).hidden=true;
 for(const name of [...copyFields,'price'])fields[name].disabled=true;
 $('change-kind').onclick=()=>location.assign('/sell');
 form.onsubmit=e=>e.preventDefault();
 const body=$('ad-details');
 $('area-label').textContent=t('areaOpt');
 profileChoices($('seller-choices'));
 $('phone-fields').prepend(fields.country.closest('label'));
 renderPhone();
 const box=el('section','','batch'), tabs=el('div','','batch-tabs'), source=el('div','','batch-source');
 const rights=el('label','','check'), check=input('checkbox',t('consent'));
 rights.append(check,el('span',say('أملك أو أدير المتجر ولدي إذن باستيراد هذه المنتجات وصورها.','I own or manage the store and have permission to import these products and images.')));
 const progress=el('p','','inline-note'), result=el('p','','inline-note');
 progress.setAttribute('role','status');result.setAttribute('role','status');
 const list=el('div','','batch-list'), review=el('section','','batch');
 const submitButton=$('submit-listing');
 const add=stepAction(say('إضافة منتجات أخرى','Add more products'),()=>goStep(2));
 const resume=stepAction('',()=>goStep(3));
 const reviewCount=el('p','','review-count');
 const skipped=el('p','','inline-note');
 skipped.setAttribute('role','status');
 review.append(result,reviewCount,skipped,list,add);
 const aside=el('div','','batch-progress');aside.setAttribute('role','status');
 const cover=el('div','','batch-cover'),preview=new Image();
 preview.alt='';cover.append(preview);cover.hidden=true;
 const meter=el('progress',''),remaining=el('small','','batch-remaining');aside.append(cover,progress,meter,remaining);aside.hidden=true;
 $('step-summary').before(box,review);
 form.prepend(aside);
 // Slowest successful product draft in production, Dec 18–25 2026: 4,678 ms.
 // Two concurrent requests. This estimates draft creation only, never publication.
 const workers=2,initialDraftMs=4700;
 const duration=ms=>{
  const minutes=ms>=60000,unit=minutes?'minute':'second';
  const value=minutes?Math.round(ms/60000):Math.max(1,Math.ceil(ms/1000));
  return new Intl.NumberFormat(say('ar-KW','en'),{style:'unit',unit,unitDisplay:'long'}).format(value);
 };
 const limit=el('details','','inline-note batch-timing'),summary=el('summary','');
 const timeout=duration(draftRequestMs);
 limit.append(summary,el('small',say(
  'التقدير لتجهيز المسودات فقط. مهلة طلب الوصف لكل منتج '+timeout+'. يختلف الوقت حسب حجم الصور والاتصال، ومراجعة الإعلانات بعد الإرسال منفصلة.',
  'Estimate for drafts only. Each description request times out after '+timeout+'. Photo sizes and connection speed affect timing. Listing review is separate.')));
 function estimate(count){
  const capacity=say('حتى ١٠٠ منتج بالدفعة','Up to 100 products per batch');
  const time=duration(Math.ceil((count||100)/workers)*initialDraftMs);
  summary.textContent=count?say('وقت التجهيز ','About ')+time+say(' تقريبًا',''):
   capacity+say(' · حوالي '+time+' لتجهيزها',' · About '+time+' for all 100');
 }
 estimate(0);
 const notice=el('p','','notice');notice.hidden=true;notice.setAttribute('role','alert');
 const warn=text=>{notice.textContent=text;notice.hidden=!text;};
 check.addEventListener('change',()=>{if(check.checked)warn('');});
 const sources=[say('صور','Photos'),'Excel / CSV'];
 const file=input('file',sources[0]), sheet=input('file',sources[1]);
 file.accept='image/*';file.multiple=true;sheet.accept='.xlsx,.csv';
 const template=el('a',say('تنزيل نموذج CSV','Download CSV template'),'text-btn');
 template.download='Findzia.csv';
 template.href=URL.createObjectURL(new Blob(['\ufefftitle,price,image_url,description,currency\r\n'],{type:'text/csv;charset=utf-8'}));
 let mode=0;
 function pick(i){
  mode=i;
  limit.hidden=i===1;
  [...tabs.children].forEach((tab,n)=>tab.setAttribute('aria-pressed',String(n===i)));
  const help=[
   say('اختر صور المنتجات من ألبومك. كل صورة إعلان مستقل.','Select photos from your album. Each photo creates one listing.'),
   say('ضع السعر ورابط صورة HTTPS لكل منتج في أول ورقة.','Use the first sheet with a price and HTTPS image link per row.'),
  ];
  warn('');
  if(i===2){source.replaceChildren(ig);igControls();if(!fileOnly)checkInstagram();return;}
  rights.hidden=false;prepare.disabled=false;
  prepare.textContent=say('تجهيز المنتجات','Prepare products');
  prepare.hidden=rows.size>=100;
  source.replaceChildren(el('p',help[i],'inline-note'));
  const picker=el('label','','source-pick'),field=i===0?file:sheet;
  const caption=el('span','');
  const update=()=>{
   caption.textContent=field.files.length?(i?field.files[0].name:say('الصور المحددة · ','Selected photos · ')+flowCount(field.files.length)):
    (i?say('اختر ملفاً','Choose a file'):say('اختر صور المنتجات','Choose product photos'));
   picker.classList.toggle('picked',!!field.files.length);
   if(!i)estimate(Math.min(100,field.files.length));
   prepare.textContent=say('تجهيز المنتجات','Prepare products')+(!i&&field.files.length?' ('+flowCount(field.files.length)+')':'');
  };
  field.onchange=()=>{
   warn('');update();
   if(field.files.length)rights.scrollIntoView({block:'nearest'});
  };update();
  picker.append(i?el('b','＋'):$('add-photos').querySelector('.add-art').cloneNode(true),caption,field);source.append(picker);
  if(i===1)source.append(el('p',say('حتى ١٠٠ منتج بالدفعة','Up to 100 products per batch'),'inline-note'),template);
 }
 sources.forEach((name,i)=>tabs.append(make('button',name,()=>pick(i))));
 const prepare=make('button',say('تجهيز المنتجات','Prepare products'),loadBatch,'primary');
 box.append(limit,tabs,source,rights,notice,prepare,resume);
 const countryLabel=fields.country.closest('label');
 const intro=el('div','','ig-intro inbox-login');
 const changeContact=stepAction(say('تغيير طريقة التواصل','Change contact options'),()=>goStep(1));
 const removed=new Map(),empty=el('section','','ig-empty');
 if(instagram){
  $('compose').classList.add('instagram-import');
  if(fileOnly)$('compose').classList.add('ig-simple');
  const mark=el('span','','ig-mark');mark.setAttribute('aria-hidden','true');
  const nav=el('div','','ig-nav'),exit=el('a',say('الخروج إلى السوق','Exit to marketplace'),'text-btn ig-exit');
  if(fileOnly)exit.textContent=say('خروج','Exit');
  exit.href='/marketplace';
  nav.append(mark,exit);
  $('form-top').prepend(nav);
  empty.hidden=true;
  empty.append(el('p',say('منشوراتك على إنستغرام ما تغيّرت.','Your Instagram posts haven’t changed.')),
   make('button',say('اختيار منشورات','Choose posts'),()=>goStep(2),'primary'),
   make('button',say('تراجع عن الإزالة','Undo all removals'),()=>{
    restore(removed.keys());
    goStep(3);
   },'secondary'));
  form.before(empty);
  if(!token())void guestInstagram();
  $('contact-fields').before(intro);
  tabs.hidden=true;
  box.append(changeContact);
 }
 // A signed-in seller retains the current owner. A guest starts in the same tab,
 // with no identity or media supplied by the browser during the exchange.
 async function guestInstagram(){
  const endpoint='/bulk/instagram-login';
  const status=el('p',t('loading'),'ig-login-note');
  status.setAttribute('role','status');
  const enter=make('button',say('المتابعة باستخدام إنستغرام','Continue with Instagram'),begin,'primary ig-signin');
  const detail=el('p','');
  const alternate=el('details','','ig-alternative');
  const openZip=el('summary',say('عندي ملف إنستغرام ZIP','I have an Instagram ZIP'));
  const login=el('div','','ig-zip-login');
  login.append(el('p',say('سجّل دخولك إلى فايندزيا لحفظ الإعلانات بحسابك، ثم اختر الملف.',
   'Sign in to Findzia to manage your listings, then select the file.')));
  const phone=stepAction(say('المتابعة برقم الهاتف','Continue by phone'),()=>{
   $('contact-fields').hidden=false;phone.hidden=true;
   $('listing-channels').scrollIntoView({block:'nearest'});
  });
  phone.classList.add('ig-options');
  alternate.append(openZip,login);
  alternate.ontoggle=()=>{
   if(!alternate.open||login.querySelector('.fza-login'))return;
   root.fzAccount?.mountSignIn?.(login);
   login.append(phone);
  };
  const exportNow=el('a',say('افتح إنستغرام لتصدير المنشورات','Export posts on Instagram'),'primary ig-export-start');
  exportNow.href='https://accountscenter.instagram.com/info_and_permissions/dyi/';
  exportNow.target='_blank';exportNow.rel='noopener noreferrer';
  if(fileOnly){
   detail.textContent=exportHint();
   const instructions=el('details','','ig-help');
   instructions.append(el('summary',say('كيف أحصل على الملف؟','How do I get the file?')),detail);
   intro.append(exportNow,alternate,instructions);
   return;
  }
  enter.hidden=alternate.hidden=exportNow.hidden=true;
  intro.append(detail,enter,exportNow,status,alternate);
  let pending;
  try{
   pending=JSON.parse(sessionStorage.getItem('fz-ig-return'));
   sessionStorage.removeItem('fz-ig-return');
  }catch{}
  const encode=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
  async function begin(){
   if(enter.disabled||token())return;
   enter.disabled=true;alternate.hidden=true;
   status.textContent=t('loading');
   try{
    const verifier=encode(crypto.getRandomValues(new Uint8Array(32)));
    const binding=encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
    const {state,url}=await post(endpoint,{action:'start',challenge:binding});
    const dest=new URL(url);
    if(dest.origin!=='https://www.instagram.com'||dest.pathname!=='/oauth/authorize'||
       !/^[A-Za-z0-9_-]{43}$/.test(state)||dest.searchParams.get('state')!==state)throw Error();
    sessionStorage.setItem('fz-ig-start',JSON.stringify({state,verifier,ar:language==='ar',time:Date.now()}));
    location.assign(dest.href);
   }catch{
    enter.disabled=false;alternate.hidden=false;
    status.textContent=say('تعذّر فتح إنستغرام. حاول مرة ثانية.','Could not open Instagram. Please try again.');
   }
  }
  window.addEventListener('pageshow',e=>{
   if(e.persisted&&!token()){enter.disabled=false;alternate.hidden=false;status.textContent='';}
  });
  let available=false,error='';
  try{
   if(pending){
    available=true;
    if(!pending.code||Date.now()-pending.time>600000)throw Error();
    const data=await post(endpoint,{action:'finish',state:pending.state,code:pending.code,verifier:pending.verifier});
    if(!Array.isArray(data.items)||!root.fzAccount?.acceptInstagramLogin(data.session))throw Error();
    profileChoices($('seller-choices'));renderPhone();
    igReady=igChecked=true;
    goStep(2);
    showInstagram(data.items,data.username);
    return;
   }
   const config=await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:'status'}),signal:AbortSignal.timeout(5500)});
   available=config.available===true;
  }catch(e){
   if(e.code==='ig_setup')available=false;
   error=igErrors[e.code]||(pending?say('ما اكتمل تسجيل الدخول. تقدر تحاول مرة ثانية.','Sign-in was not completed. Try again.'):'');
  }
  status.textContent=error;
  enter.hidden=!available;exportNow.hidden=available;alternate.hidden=false;
  detail.textContent=available?say('لحسابات الأعمال وصنّاع المحتوى. سجّل دخولك لفايندزيا بإنستغرام واختر منشوراتك. ما ننشر شي بدون موافقتك.',
   'For business and creator accounts. Sign in to Findzia with Instagram and choose posts. Nothing is published without your approval.'):
   say('الربط المباشر غير متاح حالياً. صدّر منشوراتك إلى جهازك بصيغة JSON، ثم ارجع بملف ZIP. تحتاج حساب فايندزيا عند الاستيراد.',
   'Direct connection is unavailable. Export posts to your device as JSON, then return with the ZIP. Import requires a Findzia account.');
 }
 const rows=new Set();
 let nextRow=0;
 const accepted=new Map();
 const ig=el('div','','ig-panel'), connect=make('button',say('ربط حساب إنستغرام','Connect Instagram'),connectInstagram,'primary');
 const igNote=el('p','','inline-note'),igGrid=el('div','','ig-grid'),igTools=el('div','','ig-tools');
 igNote.setAttribute('role','status');
 const count=el('strong',''), selectAll=make('button','',()=>{selectPosts();},'text-btn');
 igTools.append(count,selectAll);
 const zipPicker=el('label','','source-pick'),zip=input('file',say('اختر ملف إنستغرام','Choose Instagram ZIP'));
 zip.accept='.zip,application/zip';
 const zipLabel=fileOnly?say('اختر ملف ZIP','Choose ZIP file'):say('اختر ملف إنستغرام ZIP من الملفات','Choose Instagram ZIP from Files');
 const zipAction=el('span',zipLabel);
 zipPicker.append(el('b','＋'),zipAction,zip);
 const help=el('details','','ig-help');
 const exportLink=el('a',say('افتح إنستغرام لتصدير المنشورات','Export posts on Instagram'),'primary ig-open');
 exportLink.href='https://accountscenter.instagram.com/info_and_permissions/dyi/';
 exportLink.target='_blank';exportLink.rel='noopener noreferrer';
 const steps=el('ol','');
 steps.append(
  el('li',say('افتح صفحة التصدير واختر إنشاء تصدير، ثم حسابك.','Create an export and choose your Instagram profile.')),
  el('li',say('اختر التصدير إلى جهازك، وحدّد المنشورات فقط بصيغة JSON، ثم ابدأ التصدير.','Export to your device. Select only posts, choose JSON and start the export.')),
  el('li',say('لما يجهز الملف، نزّله واختره هنا بدون فك الضغط.','Download the ZIP when it’s ready and choose it here without unzipping.')));
 help.append(el('summary',say('خطوات التصدير من إنستغرام','Instagram export instructions')),steps);
 let cancelConnect;
 const cancel=make('button',say('إلغاء الربط','Cancel connection'),()=>cancelConnect?.(),'text-btn');
 const reset=make('button',fileOnly?say('اختيار ملف آخر','Choose another file'):say('تغيير المصدر','Change source'),()=>{showInstagram([]);igNote.textContent=hint();},'text-btn');
 const privateNote=el('small',say('الملف يبقى على جهازك. نرفع الصور اللي تختارها عند التجهيز.','The ZIP stays on your device. Only selected photos are uploaded for preparation.'));
 zipPicker.classList.add('ig-export');
 const guide=el('div','','ig-guide');
 const fileHint=el('p',exportHint());
 guide.append(exportLink,fileHint,help,zipPicker,privateNote);
 if(fileOnly){
  help.firstChild.textContent=say('كيف أحصل على الملف؟','How do I get the file?');
  help.append(exportLink);
  privateNote.textContent=say('نرفع بس الصور اللي تختارها.','Only the photos you select are uploaded.');
  guide.replaceChildren(zipPicker,privateNote,help);
 }
 const alternate=el('details','','ig-alternative');
 alternate.append(el('summary',say('استيراد من ملف إنستغرام','Import from an Instagram file')));
 // The system file picker and iCloud sync are outside the browser. Only show
 // measured progress after Files hands us the ZIP and we know the photo count.
 const zipCard=el('section','','ig-file'),zipMeta=el('div','','ig-file-meta');
 const zipName=el('bdi',''),zipSize=el('small',''),zipStage=el('strong',''),zipCount=el('bdi','');
 const zipStatus=el('div','','ig-file-status'),zipMeter=el('progress',''),zipMessage=el('small','');
 zipStatus.setAttribute('aria-live','polite');zipStatus.setAttribute('aria-atomic','true');
 zipMessage.setAttribute('aria-live','polite');
 zipCount.dir=say('rtl','ltr');zipSize.dir='ltr';
 zipMeta.append(el('b','ZIP'),zipName,zipSize);
 zipStatus.append(zipStage,zipCount);
 let zipJob=null,recoveryFile=null;
 const more=el('details','','ig-more');
 more.append(el('summary',say('خيارات أخرى','More options')));
 const compose=$('compose');
 const quantity=(n,one,two,few,many,en)=>say(n===1?one:n===2?two:flowCount(n)+' '+(n>=3&&n<=10?few:many),
  n+' '+en+(n===1?'':'s'));
 let availableTitle='';
 function importTitle(){
  if(!fileOnly)return say('استيراد منشورات إنستغرام','Import Instagram posts');
  switch(compose.dataset.igView){
   case 'ready':return availableTitle;
   case 'select':return igItems.length===1?say('اختر الصورة','Select the photo'):say('اختر صور المنتجات','Select product photos');
   case 'reading':return say('قراءة الملف','Reading file');
   case 'error':return say('استيراد الصور','Import photos');
   default:return say('صور إنستغرام','Instagram photos');
  }
 }
 const browseZip=make('button',say('اختيار الصور من نفس الملف','Choose photos from this ZIP'),()=>readSelection(recoveryFile,true),'primary ig-browse-zip');
 const albumLabel=say('اختيار صور من الجهاز','Choose photos from device');
 const album=input('file',albumLabel);
 album.accept='image/*';album.multiple=true;album.hidden=true;
 const browseAlbum=make('button',albumLabel,()=>album.click(),'secondary ig-browse-album');
 album.onchange=()=>{
  const photos=Array.from(album.files);
  if(!photos.length||igBusy)return;
  if(photos.length>100){album.value='';warn(errors.batch_limit);return;}
  readSelection(null,true,photos);
 };
 function clearRecovery(){
  recoveryFile=null;
  browseZip.hidden=browseAlbum.hidden=true;
 }
 clearRecovery();
 const stopZip=make('button',say('إلغاء','Cancel'),()=>zipJob?.stop(),'text-btn');
 zipCard.append(zipMeta,zipStatus,zipMeter,zipMessage,stopZip,browseZip,browseAlbum,album);
 zipCard.hidden=true;
 const localCopy=say('احفظ نسخة من الملف على جهازك، ثم اخترها من «على الـ iPhone» أو من مجلد التنزيلات.',
  'Save a copy on your device, then choose it from On My iPhone or your local Downloads folder.');
 function zipError(reason,available=0){
  const problem={
   timeout:[say('توقفت القراءة','Reading timed out'),localCopy],
   unavailable:[say('الملف غير متاح للقراءة','File unavailable'),localCopy],
   photos:[say('ما لقينا صور منشورات','No post photos found'),
    say('تأكد من حساب إنستغرام، واختر «المنشورات» و«كل الوقت» عند التصدير بصيغة JSON.','Check the Instagram account and export Posts for All time in JSON format.')],
   video:[say('لقينا فيديو بدون صور منشورات','Found video but no post photos'),
    say('الاستيراد الحالي للصور فقط. اختر ملف فيه صور منشورات، أو أضف صورة المنتج من ألبومك.','Only photos can be imported. Choose a ZIP with post photos or add a product photo from your gallery.')],
   missing:[say('فهرس المنشورات موجود والصور ناقصة','Post photos missing from this ZIP'),
    say('الفهرس يشير لصور ما لقيناها هني. إذا فيه أكثر من ملف ZIP، اختر الجزء اللي فيه الصور.','The index refers to photos we couldn’t find here. If you have multiple ZIPs, choose the one with the photos.')],
   other:[say('لقينا صور ما قدرنا نربطها بمنشورات','Couldn’t match photos to posts'),
    say('ما لقينا صور منتجات نقدر نعرضها بأمان. اختر صور من جهازك أو صدّر «المنشورات» فقط بصيغة JSON.','No eligible photos found. Choose photos from your device or export just Posts in JSON format.')],
   html:[say('لقينا فهرس HTML بدون صور منشورات معروفة','HTML index without matching post photos'),
    say('غيّر الصيغة من HTML إلى JSON وصدّر «المنشورات» مع الصور.','Switch the export format from HTML to JSON and include Posts with photos.')],
   format:[say('صيغة الصور غير مدعومة','Unsupported photo format'),
    say('جرّب صور JPG أو PNG أو WebP.','Try JPG, PNG or WebP photos.')],
   preview:[say('تعذّر فتح الصور','Couldn’t open the photos'),
    say('جرّب تصدير دفعة أصغر بصور JPG أو PNG أو WebP، لغاية ٢٠ ميغابايت للصورة.','Try a smaller export with JPG, PNG or WebP photos up to 20 MB each.')],
   size:[say('الملف كبير أو مقسّم','Large or split archive'),
    say('صدّر المنشورات فقط لفترة أقصر في ملف واحد.','Export just your posts for a shorter date range in a single ZIP.')]
  }[reason]||[say('تعذّر فتح ملف ZIP','Couldn’t open the ZIP'),
   say('تأكد إن التنزيل اكتمل واختر الملف الأصلي بدون فك الضغط.','Check that the download finished and choose the original ZIP without unzipping it.')];
  zipStage.textContent=problem[0];zipMessage.textContent=problem[1];
  browseAlbum.hidden=false;
  browseAlbum.className=(available?'text-btn':'primary')+' ig-browse-album';
  if(available){
   browseZip.hidden=false;
   if(fileOnly){
    availableTitle=quantity(available,'صورة واحدة','صورتان','صور','صورة','photo');
    browseZip.textContent=available===1?say('عرض الصورة','View photo'):say('عرض الصور','View photos');
    zipStage.textContent=say('المعاينة خاصة وقد تشمل الستوري والريلز.','Private preview. May include stories and reel covers.');
    zipMeta.hidden=true;
   }else{
    zipStage.textContent=say('صور متاحة للاختيار','Photos available to review')+' · '+flowCount(available);
    zipMessage.textContent=say('ما لقينا وصف المنشورات. تقدر تعاين الصور على جهازك، وقد تشمل صور الستوري والريلز. نرفع بس اللي تختاره عند التجهيز.',
    'No matching captions. Preview photos on this device, including possible stories and reel covers. Only photos you choose are uploaded for preparation.');
   }
  }
  zipCount.textContent='';zipMeter.hidden=stopZip.hidden=true;
  zipAction.textContent=available?say('اختيار ملف ZIP آخر','Choose a different ZIP'):say('اختيار ملف ZIP مرة ثانية','Choose ZIP again');
  ig.classList.add('ig-file-error');
 }
 ig.append(igNote,zipCard,connect,cancel,alternate,guide,igTools,igGrid,reset);
 let igReady=false,igBusy=false,igChecked=false,igChecking=false,igItems=[];
 const hint=()=>igReady?say('اربط حساب أعمال أو منشئ محتوى لاختيار منشوراتك.',
  'Connect a business or creator account to choose posts.'):'';
 const chosen=new Set();
 // Keep one primary action visible. Move the existing controls, retaining their
 // input handlers and the seller's contact preferences across steps.
 function importView(loaded){
  const view=zipJob?'reading':loaded?'select':zipCard.hidden?'pick':browseZip.hidden?'error':'ready';
  if(compose.dataset.igView!==view){
   compose.dataset.igView=view;
   more.open=help.open=false;
   more.hidden=view==='reading';
   if(view==='ready')more.firstChild.after(browseAlbum,guide);
   else{
    zipCard.insertBefore(browseAlbum,album);
    alternate.after(guide);
   }
   zipMessage.hidden=view==='ready';
   $('form-title').textContent=importTitle();
  }
  if(loaded){
   igTools.hidden=igItems.length===1;
   if(!chosen.size)check.checked=false;
   if(chosen.size===1)prepare.textContent=say('تجهيز الإعلان','Prepare listing');
   rights.hidden=!chosen.size;
   prepare.hidden=!chosen.size||igBusy||rows.size>=100;
  }
 }
 function igControls(){
  const loaded=!!igItems.length;
  cancel.hidden=!cancelConnect;
  connect.hidden=loaded||!igReady||!!zipJob;
  changeContact.disabled=!!zipJob;
  connect.disabled=zip.disabled=igBusy;
  alternate.hidden=loaded||igBusy||!igReady;
  if(igReady&&guide.parentNode!==alternate)alternate.append(guide);
  if(!fileOnly&&!igReady&&guide.parentNode!==ig)alternate.after(guide);
  guide.hidden=loaded||igBusy||igChecking;
  exportLink.className=(igReady?'secondary':'primary')+' ig-open';
  if(mode===2){
   limit.hidden=fileOnly?!chosen.size:!zipCard.hidden||igChecking||(loaded?!chosen.size:igReady);
   countryLabel.hidden=step===2&&!loaded;
   prepare.textContent=say('تجهيز الإعلانات','Prepare listings')+(chosen.size?' ('+flowCount(chosen.size)+')':'');
   prepare.disabled=!chosen.size||igBusy||sending;
   estimate(chosen.size);
  }

  igTools.hidden=igGrid.hidden=reset.hidden=!loaded;
  prepare.hidden=rows.size>=100||(mode===2&&(!loaded||igBusy));
  rights.hidden=mode===2&&!loaded;
  count.textContent=say('المحدد','Selected')+' ('+flowCount(chosen.size)+')';
  if(fileOnly&&step===2)importView(loaded);
  if(!loaded)return;
  selectAll.hidden=!chosen.size&&igItems.some(p=>p.manual);
  selectAll.textContent=chosen.size?say('إلغاء التحديد','Clear selection'):say('تحديد الكل','Select all');
  for(const b of igGrid.children)b.setAttribute('aria-pressed',String(chosen.has(b.dataset.key)));
 }
 async function checkInstagram(){
  if(igChecked||igBusy||igItems.length)return;
  igChecked=igChecking=true;
  igNote.textContent=t('loading');igControls();
  try{igReady=(await post('/bulk/instagram',{action:'status'})).available===true;}catch{igChecked=false;}
  igChecking=false;
  if(!igBusy&&!igItems.length){igNote.textContent=hint();if(mode===2)igControls();}
 }
 function selectPosts(){
  warn('');
  if(chosen.size)chosen.clear();
  else for(const p of igItems){if(p.failed)continue;if(chosen.size+rows.size>=100)break;chosen.add(p.ig_key);}
  igControls();
 }
 function showInstagram(items,name=''){
  const seen=new Set([...rows].map(r=>r.product.ig_key));
  igItems=items.filter(p=>{
   if(!p.ig_key||seen.has(p.ig_key))return false;
   seen.add(p.ig_key);return true;
  });
  chosen.clear();igGrid.replaceChildren();if(mode===2)check.checked=false;
  igNote.textContent=igItems.length?(name?'@'+name+' · ':'')+say('اختر حتى ١٠٠ منشور. نجهّز الاسم والوصف والسعر من نص كل منشور إذا توفّر.','Choose up to 100 posts. We’ll use the name, description and price from each caption when available.'):
   say('ما لقينا صور منشورات جديدة.','No new post photos found.');
  if(igItems.some(p=>p.manual))igNote.textContent=say('اختر صور المنتجات فقط. عند التجهيز نقترح الاسم والتصنيف من الصورة، وتراجعها قبل النشر.',
   'Choose product photos only. Review the suggested names and categories before publishing.');
  if(fileOnly&&igItems.length)igNote.textContent='';
  for(const [index,p] of igItems.entries()){
   const b=make('button','',()=>{
    warn('');
    if(!chosen.delete(p.ig_key)){
     if(chosen.size+rows.size>=100){warn(errors.batch_limit);return;}
     chosen.add(p.ig_key);
    }
    igControls();
   },'ig-tile');
   b.dataset.key=p.ig_key;
   const img=el('img','');img.alt=say('منشور ','Post ')+flowCount(index+1);img.referrerPolicy='no-referrer';
   img.loading='lazy';img.onerror=()=>{if(!igGrid.contains(b))return;chosen.delete(p.ig_key);b.disabled=true;b.hidden=true;p.failed=true;
    if(igItems.every(x=>x.failed)){showInstagram([]);igNote.textContent=say('تعذّر عرض الصور. جرّب مرة ثانية.','Could not display photos. Please try again.');}
    else igControls();};
   img.src=p.thumbnail||p.image;b.append(img);igGrid.append(b);
  }
  igControls();
 }
 async function connectInstagram(){
  if(igBusy||!igReady)return;
  clearRecovery();zipCard.hidden=true;ig.classList.remove('ig-file-error');zipAction.textContent=zipLabel;
  warn('');
  const popup=window.open('about:blank','_blank');
  if(!popup){warn(say('اسمح بفتح نافذة إنستغرام ثم جرّب مرة ثانية.','Allow pop-ups and try again.'));return;}
  popup.opener=null;
  let channel,timeout;
  igBusy=true;igControls();
  igNote.textContent=say('كمّل الربط في نافذة إنستغرام.','Continue in the Instagram window.');
  try{
   const {state,url}=await post('/bulk/instagram',{...contact(),action:'start'});
   if(new URL(url).origin!=='https://www.instagram.com')throw Error();
   channel=new BroadcastChannel('fz-ig-'+state);
   const code=await new Promise((ok,bad)=>{
    channel.onmessage=({data})=>{if(data?.state===state)ok(data.code);};
    cancelConnect=()=>bad(Error());igControls();
    timeout=setTimeout(()=>bad(Error()),600000);
    popup.location.replace(url);
   });
   cancelConnect=null;igControls();
   if(!code)throw Error();
   igNote.textContent=t('loading');
   const feed=await post('/bulk/instagram',{...contact(),action:'finish',state,code});
   showInstagram(feed.items,feed.username);
  }catch(e){
   igNote.textContent=igErrors[e.code]||say('ما اكتمل الربط. جرّب مرة ثانية أو اختر ملف إنستغرام.','Connection incomplete. Try again or choose an Instagram export.');
   if(e.code==='verify_phone'){resetPhone();goStep(1);message('verify_phone');}
  }finally{
   cancelConnect=null;clearTimeout(timeout);channel?.close();try{popup.close();}catch{}
   igBusy=false;igControls();
  }
 }
 zip.onchange=()=>readSelection(zip.files[0]);
 async function readSelection(file,manual=false,photos=null){
  if((!file&&!photos)||igBusy)return;
  clearRecovery();
  const controller=new AbortController();
  const {signal}=controller;
  let slow,timeout;
  function finish(reason,available=0){
   if(zipJob!==job)return;
   clearTimeout(slow);clearTimeout(timeout);
   zipJob=null;zip.value=album.value='';igBusy=false;
   if(available)recoveryFile=file;
   if(reason)zipError(reason,available);
   else zipCard.hidden=true;
   igControls();
  }
  const job={stop(reason){
   if(zipJob!==job)return;
   controller.abort();
   if(!reason)igNote.textContent=say('ألغيت قراءة الملف. تقدر تختاره مرة ثانية.','Reading cancelled. You can choose the file again.');
   finish(reason);
   (reason?zipCard:zipPicker).scrollIntoView({block:'center'});
  }};
  function report(done=0,total=0){
   if(signal.aborted)return;
   zipStage.textContent=total||photos?say('تجهيز معاينة الصور','Preparing previews'):say('فحص الملف على جهازك','Checking ZIP on this device');
   zipMeter.setAttribute('aria-label',zipStage.textContent);
   zipCount.textContent=total?flowCount(done)+say(' من ',' of ')+flowCount(total):'';
   if(total){zipMeter.max=total;zipMeter.value=done;}
   else zipMeter.removeAttribute('value');
   zipMessage.textContent=say('خلّ الصفحة مفتوحة. الصور تبقى على جهازك.','Keep this page open. Photos stay on this device.');
   clearTimeout(slow);clearTimeout(timeout);
   slow=setTimeout(()=>{zipMessage.textContent=say('القراءة طولت. إذا الملف على iCloud، جرّب نسخة محفوظة على جهازك.','Taking longer than usual. If the file is in iCloud, try a copy saved on this device.');},8000);
   timeout=setTimeout(()=>job.stop('timeout'),45000);
  }
  zipJob=job;warn('');igBusy=true;igNote.textContent='';
  ig.classList.remove('ig-file-error');zipAction.textContent=zipLabel;
  zipMeta.hidden=!!photos;
  if(file){
   zipName.textContent=file.name;zipName.title=file.name;
   zipSize.textContent=file.size<1048576?Math.ceil(file.size/1024)+' KB':(file.size/1048576).toFixed(1)+' MB';
  }
  zipCard.hidden=zipMeter.hidden=stopZip.hidden=false;
  igControls();report();
  zipCard.scrollIntoView({block:'center'});
  try{
   const items=photos?
    await previewInstagramEntries(photos.map(entry=>({entry,caption:''})),entry=>entry,report,signal):
    await instagramExport(file,report,signal,manual);
   if(manual)for(const item of items)item.manual=true;
   if(signal.aborted)return;
   showInstagram(items);
   if(!fileOnly&&igItems.length)igNote.textContent=say('الصور الجاهزة · ','Photos ready · ')+flowCount(igItems.length)+' · '+igNote.textContent;
   finish();
   (fileOnly?$('stepbar'):ig).scrollIntoView({block:'start'});
  }catch(e){
   if(signal.aborted)return;
   finish(['NotReadableError','NotFoundError','SecurityError','NotAllowedError'].includes(e.name)?'unavailable':e.reason||'archive',e.available);
   zipCard.scrollIntoView({block:'center'});
  }
 }
 function instagramProduct(p){
  return {...p,originalPost:p,...instagramDraft(p.caption,markets[fields.country.value],validPrice)};
 }
 if(!instagram)pick(0);
 function sync(){
  submitButton.textContent=t('submit')+' ('+flowCount(rows.size)+')';
  fields.country.disabled=!!rows.size;
  add.hidden=rows.size>=100;igControls();
  resume.hidden=!rows.size;
  resume.textContent=say('العودة للمنتجات','Back to products')+' ('+flowCount(rows.size)+')';
  reviewCount.textContent=quantity(rows.size,'منتج واحد','منتجان','منتجات','منتج','product');
  result.hidden=!result.textContent;
  stepButtons();
 }
 batchFlow={
  count:()=>rows.size,
  instagram,importTitle,
  display:n=>{
   box.hidden=n!==2;review.hidden=n!==3;
   if(instagram){
    form.hidden=false;empty.hidden=true;
    if(n===2&&removed.size){
     // Reuse the original posts, including ZIP thumbnails, without a new login.
     const posts=[...removed.keys()].sort((a,b)=>a.order-b.order).map(row=>row.originalPost);
     for(const slot of removed.values())slot.remove();
     removed.clear();
     showInstagram([...igItems,...posts]);
    }
    if(n===2&&mode!==2)pick(2);
    const guest=n===1&&!token();
    intro.hidden=!guest;
    if(guest)$('contact-fields').hidden=true;
    if(fileOnly){
     const exit=compose.querySelector('.ig-exit');
     if(n===2){
      $('step-label').before(exit);
      box.append(more);
      more.firstChild.after(reset);
      more.append(countryLabel,changeContact,$('change-kind'));
      prepare.after(limit);
     }else{
      compose.querySelector('.ig-nav').append(exit);
      delete compose.dataset.igView;
      form.append($('change-kind'));
     }
    }else if(n===2)box.insertBefore(countryLabel,changeContact);
    if(n===1)$('phone-fields').prepend(countryLabel);
   }
   sync();
  },
  prepare:loadBatch,
  items:()=>[...rows].map(r=>({title:r.title.value,price:r.price.value,photo:r.photo,market_path:r.category.path})),
  validate(){
   if(!rows.size){goStep(2);return false;}
   if(!validInputs(review))return false;
   for(const r of rows){
    const err=!r.photo?errors.bulk_image:r.title.value.trim().length<2?t('nameProduct'):!validPrice(r.price)?t('priceError'):'';
    if(err){r.note.textContent=err;if(r.photo)(r.title.value.trim().length<2?r.title:r.price).focus();r.card.scrollIntoView({block:'center'});return false;}
   }
   return true;
  }
 };
 goStep(instagram&&contactReady()?2:1);
 function busy(on){
  if(!on){cover.hidden=true;preview.removeAttribute('src');}
  sending=on;body.inert=on;body.hidden=on;aside.hidden=!on;$('form-top').hidden=on;
  $('change-kind').disabled=on;sync();
  if(on){remaining.textContent='';progress.textContent=t('loading');meter.removeAttribute('value');window.scrollTo(0,0);}
 }
 window.addEventListener('beforeunload',e=>{if(rows.size||sending){e.preventDefault();e.returnValue='';}});
 const contact=()=>({country:fields.country.value,phone:needsPhone()?typedPhone():'',
  allow_call:fields.allow_call.checked,allow_sms:fields.allow_sms.checked,whatsapp:fields.whatsapp.checked});
 const read=data=>post('/bulk/import',{...contact(),rights:check.checked,...data});
 async function run(tasks,work,caption){
  busy(true);
  const started=performance.now();
  let next=0,done=0;
  const report=()=>{
   progress.textContent=caption+' '+flowCount(done)+' / '+flowCount(tasks.length);
   // Use actual throughput from this batch once a pair has completed.
   const left=tasks.length-done;
   remaining.textContent=done>=workers&&left?
    say('الوقت المتبقي تقريباً ','Estimated time left ')+duration((performance.now()-started)*left/done):'';
   meter.max=tasks.length;meter.value=done;meter.setAttribute('aria-label',caption);
  };
  async function worker(){
   while(next<tasks.length){
    const row=tasks[next++];
    try{await work(row);}catch(e){row.note.textContent=failure(e);}
    done++;report();
   }
  }
  try{report();await Promise.all(Array.from({length:workers},()=>worker()));}
  finally{busy(false);}
 }
 function makeRow(product){
  const currency=markets[fields.country.value];
  const card=el('article','','batch-card'), note=el('p','','inline-note');
  const title=input('text',t('nameProduct')),price=input('text','0');
  price.setAttribute('aria-label',t('price')+' · '+currency);
  title.required=price.required=true;title.maxLength=90;title.minLength=2;title.dir='auto';price.dir='ltr';price.inputMode='decimal';price.maxLength=15;
  title.value=(product.title||'').slice(0,90);
  const changed=product.currency&&product.currency.toUpperCase()!==currency;
  if(!changed)price.value=product.price||'';
  const desc=el('textarea','');desc.rows=3;desc.dir='auto';desc.maxLength=300;desc.placeholder=t('description');desc.setAttribute('aria-label',t('description'));
  desc.value=(product.description||'').slice(0,300);
  const more=el('details','');
  const summary=el('summary',t('editDetails'));
  more.append(summary,desc);
  if(product.ig_key){
   more.open=true;
   summary.textContent=t('description');
   if(product.shortened)more.append(el('small',say('اختصرنا الوصف إلى ٣٠٠ حرف. راجعه قبل الإرسال.','Description shortened to 300 characters. Review before submitting.')));
  }
  const pic=el('img','');pic.alt='';pic.hidden=true;
  const replace=input('file',t('replace'));replace.accept='image/*';
  const picker=el('label','','batch-photo');picker.append(pic,el('span',say('صورة','Photo')),replace);
  const inputs=el('div','','batch-fields'), amount=el('span','','amount');
  amount.append(price,el('bdi',currency));
  const priceLabel=el('label',''), titleLabel=el('label','');
  priceLabel.append(el('span',t('price')),amount);titleLabel.append(el('span',t('nameProduct')),title);
  inputs.append(titleLabel,priceLabel);
  if(product.ig_key&&price.value)inputs.append(el('small',say('سعر مقترح من المنشور. تأكّد منه.','Suggested from the post. Check the price.')));
  if(changed)inputs.append(el('small',say('أدخل السعر بالعملة المحلية','Enter a price in local currency')));
  const categoryBox=el('div','');
  const category=categoryField(categoryBox,()=>{fields.consent.checked=false;note.textContent='';});
  const row={card,product,pic,title,desc,price,category,keywords:'',photo:'',note};
  const remove=make('button',instagram?say('إزالة','Remove'):'×',()=>{
   if(instagram){exclude(row);return;}
   drop(row);sync();if(!rows.size)goStep(2);
  },'batch-remove');
  if(instagram){row.originalPost=product.originalPost;row.order=nextRow++;}
  remove.setAttribute('aria-label',instagram?say('إزالة من القائمة','Remove from list'):say('حذف المنتج','Remove product'));
  replace.onchange=async()=>{
   if(!replace.files.length||sending)return;
   const replacement=replace.files[0];replace.value='';
   if(row.product.ig_key){
    price.value='';inputs.querySelector('small')?.remove();
    more.querySelector('small')?.remove();
   }
   row.product={file:replacement};row.photo='';row.keywords='';row.category.set('');pic.hidden=true;pic.removeAttribute('src');
   title.value=desc.value='';fields.consent.checked=false;
   await run([row],populate,t('loading'));
  };
  if(instagram){
   const media=el('div','','ig-product');
   media.append(picker,remove);card.append(media,inputs);
  }else card.append(picker,inputs,remove);
  card.append(categoryBox,note,more);list.append(card);rows.add(row);
  card.addEventListener('input',()=>{note.textContent='';fields.consent.checked=false;});
  return row;
 }
 function drop(row){row.card.remove();rows.delete(row);}
 function exclude(row){
  const slot=el('div','','ig-removed');
  const undo=stepAction(say('تراجع','Undo'),()=>{
   restore([row]);sync();row.card.querySelector('.batch-remove').focus();
  });
  slot.append(el('span',say('تمت الإزالة من القائمة','Removed from list')),undo);
  row.card.replaceWith(slot);removed.set(row,slot);rows.delete(row);
  fields.consent.checked=false;result.textContent='';message('');sync();
  if(rows.size){undo.focus();return;}
  form.hidden=true;empty.hidden=false;$('stepbar').hidden=true;
  const heading=$('form-title');
  heading.textContent=say('القائمة فاضية','Your list is empty');
  heading.focus({preventScroll:true});window.scrollTo(0,0);
 }
 function restore(items){
  for(const row of items){
   removed.get(row).replaceWith(row.card);removed.delete(row);rows.add(row);
  }
  const ordered=[...rows].sort((a,b)=>a.order-b.order);
  rows.clear();for(const item of ordered)rows.add(item);
 }
 async function populate(r){
  r.note.textContent='';
  const p=r.product;
  if(p.file){
   try{r.photo=await shrink(p.file);}catch{r.note.textContent=errors.bulk_image;return;}
  }else r.photo=(await read({source:'image',url:p.image})).photo;
  if(!r.photo){r.note.textContent=errors.bulk_image;return;}
  r.pic.src=dataUrl(r.photo);r.pic.hidden=false;
  preview.src=r.pic.src;cover.hidden=false;
  const hint=p.ig_key?instagramCategory(p.title+' '+p.description):'';
  let suggestion;
  if(!draftLimited&&(p.ig_key||!r.title.value||!r.desc.value)){
   try{
    ({suggestion}=await post('/product-draft',{...contact(),language,photo:r.photo,bulk:true,
     ...(p.ig_key?{instagram_hint:hint}:{})}));
   }catch(e){if(e.code==='draft_limit')draftLimited=true;}
  }
  if(suggestion){
   r.desc.value||=suggestion.description||'';
   r.keywords=suggestion.keywords||'';
  }
  if(p.ig_key){
   const draft=instagramSuggestion(p,suggestion,hint);
   r.title.value=draft.title;
   r.category.suggest(draft.path,draft.fromText);
  }else if(suggestion){
   r.title.value||=suggestion.title;
   r.category.suggest(suggestion.market_path);
  }
  if(p.ig_key&&!r.category.path){
   r.note.textContent=say('ما قدرنا نحدّد المنتج بدقة. راجع الاسم والتصنيف.','We could not identify the product reliably. Check its name and category.');
  }else if(!r.title.value)r.note.textContent=say('أدخل اسم المنتج.','Enter a product name.');
 }
 async function prepareRows(items){
  const usable=items.filter(p=>p.file||p.image?.trim());
  if(usable.length+rows.size>100)throw {code:'batch_limit'};
  let stopped=null,failed=0;
  const missing=items.length-usable.length;
  const batch=usable.map(makeRow);
  if(batch.length)await run(batch,async r=>{
   try{
    if(!stopped)await populate(r);
   }catch(e){
    if(e.status===401||e.status===429||e.code==='verify_phone')stopped=e;
   }
   if(!r.photo){failed++;drop(r);}
  },say('جارٍ تجهيز المنتجات','Preparing products'));
  const notices=[];
  if(missing)notices.push(say('تخطّينا منتجات بدون صورة · ','Skipped without a photo · ')+flowCount(missing));
  if(failed)notices.push(say('تخطّينا منتجات تعذّر تحميل صورها · ','Skipped because photos could not load · ')+flowCount(failed));
  if(stopped)notices.push(failure(stopped));
  skipped.textContent=notices.join(' — ');
  if(stopped?.code==='verify_phone'){resetPhone();goStep(1);message('verify_phone');return;}
  if(!rows.size){
   warn(skipped.textContent||say('لا توجد منتجات بصور متاحة.','No products with usable photos.'));
   return;
  }
  if(mode===2){
   showInstagram(igItems);
   if(!igItems.length)igNote.textContent=hint();
  }
  file.value=sheet.value='';fields.consent.checked=false;pick(mode);
  goStep(3);
 }
 async function loadBatch(){
  if(sending)return;
  if(!contactReady()){goStep(1);return;}
  if(instagram&&!fields.country.value){if(fileOnly)more.open=true;fields.country.reportValidity();return;}
  warn('');
  if(mode===2&&!chosen.size){warn(say('اختر صور المنتجات أولاً.','Select product photos first.'));return;}
  if(mode!==2&&!(mode===0?file:sheet).files.length){
   warn(mode===0?say('اختر صور المنتجات أولاً.','Choose product photos first.'):say('اختر ملف Excel أو CSV أولاً.','Choose an Excel or CSV file first.'));return;
  }
  if(!check.checked){check.focus();warn(say('أكّد إذن الاستيراد أولاً.','Confirm permission to import first.'));return;}
  countryTouched=true;
  busy(true);
  try{
   let items;
   if(mode===0)items=Array.from(file.files,file=>({file}));
   if(mode===1){
    if(sheet.files[0].size>1450000)throw {code:'bulk_file'};
    const data=await new Promise((ok,bad)=>{const f=new FileReader();f.onload=()=>ok(f.result.split(',')[1]);f.onerror=bad;f.readAsDataURL(sheet.files[0]);});
    items=(await read({source:'file',file:data})).items;
   }
   if(mode===2)items=igItems.filter(p=>chosen.has(p.ig_key)&&!p.failed).map(instagramProduct);
   await prepareRows(items);
  }catch(e){
   if(e.code==='verify_phone'){resetPhone();goStep(1);message('verify_phone');}
   else warn(failure(e));
  }finally{busy(false);}
 }
 function finish(){
  showInstagram([]);
  const total=accepted.size, pending=[...accepted.values()].filter(state=>state==='queued').length;
  const live=total-pending;
  const title=say('تم استلام إعلاناتك بنجاح','Listings received');
  const note=say('نراجع الإعلانات قبل نشرها. تابع حالتها من «إعلاناتي».','Your listings are under review. Track their status in My listings.');
  successReceipt(total===1?say('تم استلام إعلانك بنجاح','Listing received'):title,
    pending?note:say('تقدر تشوف إعلاناتك المنشورة في السوق.','You can view your live listings in the marketplace.'));
  const tally=el('div','','receipt-tally');
  for(const [n,label] of [[pending,say('قيد المراجعة','Under review')],[live,say('منشور','Live')]]){
   if(n){const badge=el('div','');badge.append(el('strong',flowCount(n)),el('span',label));tally.append(badge);}
  }
  $('receipt-title').after(tally);
  history.replaceState(null,'','/sell?view=mine');
  show('receipt');$('receipt-title').focus({preventScroll:true});
 }
 form.onsubmit=async e=>{
  e.preventDefault();
  if(sending)return;
  if(step!==4){stepForward();return;}
  if(!contactReady()){goStep(1);return;}
  if(!rows.size||!confirmConsent())return;
  const common=payload();
  let verify=false;
  result.textContent='';
  await run([...rows],async r=>{
   try{
    if(verify)return;
    const ad=await post('/bulk/submit',{...common,kind:'product',ig_key:r.product.ig_key,title:r.title.value.trim(),price:r.price.value.trim(),
     description:r.desc.value.trim(),keywords:r.keywords,photo:r.photo,...(r.category.path?{market_path:r.category.path}:{})});
    if(!['approved','queued'].includes(ad.state)){r.note.textContent=t(ad.state);return;}
    sellerStats.received(ad,'bulk');
    accepted.set(ad.id,ad.state);drop(r);
   }catch(e){if(e.code==='verify_phone')verify=true;throw e;}
  },say('جارٍ إرسال الإعلانات','Sending listings'));
  fields.consent.checked=false;
  if(!rows.size){finish();return;}
  const count=flowCount(rows.size);
  result.textContent=(accepted.size?say('تم استلام ','Received ')+flowCount(accepted.size)+' · ':'')+
   say('لم يتم إرسال ','Not submitted ')+count+say('. راجع المنتجات أدناه وأعد إرسالها فقط.','. Check the products below and retry only these items.');
  if(verify){resetPhone();goStep(1);message('verify_phone');}
  else goStep(3);
 };
}

// Never turn a social hook into a title by cutting it at the question mark.
function instagramName(text){
 const name=(text||'').replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu,' ').replace(/\s+/g,' ').trim();
 if(name.length<2||name.length>50||name.split(' ').length>6||!/\p{L}/u.test(name)||/[%٪$€£]|\b(?:KD|KWD|USD|AED|SAR)\b|(?:^|[\s\d])د\.?ك(?!\p{L})/iu.test(name)||
    /[?؟!،@#\n]|(?:^| )(?:اللي|تبيها?|تحتاج|تدور|تبحث|عندنا|عطن[اي]|اطلبها?|اكتشف|تواصل|اشتري|متوفر|للبيع|خصم|للطلب|للتواصل|واتس|لقيت|منو|شنو|شلون|وين|هل|قبل|الحين|اليوم|عروض|whatsapp|contact|order|shop|buy|sale|discover|your|you|we|our|looking|find|now)(?: |$)/iu.test(name))return '';
 return name;
}

// Hints for common singular names and dialect words missing from the plural
// category labels. No model, price or connectivity is inferred from a slogan.
function instagramCategory(text){
 const words=' '+text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'')
  .replace(/[^\p{L}\p{N}]+/gu,' ').replace(/(^| )ال(?=[ء-ي])/gu,'$1').trim()+' ';
 if(/ (?:غطاء|كفر|جراب|حافظة|شاحن|كيبل|تصليح|صيانة|case|cover|charger|repair|replacement) /.test(words))return '';
 const rules=[
  ['electronics.audio',/ (?:سماعة|سماعات|هيدفون|ايربودز|headphones?|headsets?|earbuds?|airpods) /],
  ['electronics.phones.iphone',/ (?:ايفون|iphone) /],
  ['electronics.computers.laptops',/ (?:لابتوب|لابتوبات|ماكبوك|laptops?|macbook) /],
  ['electronics.camera',/ (?:كاميرا|كاميرات|cameras?) /],
  ['fashion.bag',/ (?:حقيبة|حقائب|شنطة|جنطة|شنط|handbags?|backpacks?|bags?) /],
  ['fashion.shoes',/ (?:حذاء|احذية|جوتي|شوز|shoes?|sneakers?) /],
  ['fashion.watch',/ (?:ساعة يد|ساعة ذكية|watches|wristwatch|smartwatch) /],
  ['beauty.perfume',/ (?:عطر|عطور|perfumes?|fragrances?) /],
  ['kitchen.drinkware',/ (?:كوب|اكواب|كاسات|cups?|mugs?) /],
  ['home.furniture.sofa',/ (?:كنبة|كنب|اريكة|صوفا|sofas?|couch) /],
  ['home.furniture.chairs',/ (?:كرسي|كراسي|chairs?) /],
  ['home.furniture.tables',/ (?:طاولة|طاولات|tables?) /]
 ];
 const matches=rules.filter(([,pattern])=>pattern.test(words));
 if(matches.length!==1)return '';
 let path=matches[0][0];
 if(path==='electronics.audio'){
  if(/ (?:فوق اذن|over ear) /.test(words))path+='.over';
  else if(/ (?:داخل اذن|ايربودز|earbuds?|airpods) /.test(words))path+='.buds';
 }
 return categoryNodes.has(path)?path:'';
}

function instagramSuggestion(post,ai,hint){
 const name=instagramName(ai?.title);
 const visualPath=categoryNodes.has(ai?.market_path)?ai.market_path:instagramCategory(name);
 const path=visualPath||hint;
 // Keep a concise, explicitly labelled name or model. Otherwise prefer vision.
 const specific=post.namedTitle||/[a-z][ -]?\d/iu.test(post.title);
 const label=categoryNodes.get(path)?.label||'';
 const fallback=path==='electronics.audio.over'?sayFlow('سماعات رأس فوق الأذن','Over-ear headphones'):
  path==='electronics.audio.buds'?sayFlow('سماعات داخل الأذن','Earbuds'):path===hint?label:'';
 const shortName=post.title.split(' ').length<=3&&instagramCategory(post.title)?post.title:'';
 const title=(specific&&post.title)||name||shortName||instagramName(fallback);
 return {title,path,fromText:!!path&&!visualPath};
}

// Instagram supplies one caption per post, including for albums. Only the
// image and an optional category key are used for model inference.
function instagramDraft(caption,currency,validatePrice){
 const normalizeDigits=s=>s.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16)).replace(/٫/g,'.');
 // Respect the same free-text restrictions as the listings API.
 const lines=(typeof caption==='string'?caption:'').replace(/\r\n?/g,'\n')
  .replace(/[^\S\n]+/g,' ').replace(/[<>]|(?![\n\u200c\u200d])[\p{Cc}\p{Cf}]/gu,'')
  .replace(/(?:https?:\/\/|www\.)\S+|[\w.+-]*@[\p{L}\d_.-]+/giu,' ')
  .replace(/\+?(?:\p{Nd}[ ()-]*){8,}/gu,' ')
  .split(/\n|[|｜]| +(?:[–—-] +)?(?=(?:الوصف|السعر|description|price) *[:：=])/i)
  .map(s=>s.replace(/ +/g,' ').trim()).filter(s=>s&&!/^(?:للطلب|للتواصل|واتساب|whatsapp|contact) *[:：-]?$/i.test(s));
 const units={
  KWD:String.raw`(?:KWD|KD|د\.? *ك\.?|(?:دنانير|دينار)(?: +كويتي)?(?! +(?:بحريني|عراقي|أردني|اردني|تونسي)))`,
  SAR:String.raw`(?:SAR|ر\.? *س\.?|ريال سعودي)`,
  AED:String.raw`(?:AED|د\.? *إ\.?|درهم إماراتي)`,
  USD:'(?:USD|\\$)',GBP:'(?:GBP|£)',EUR:'(?:EUR|€)'
 };
 const unit=units[currency]||currency;
 const amount=String.raw`\d{1,7}(?:\.\d{1,3}|,\d{1,2})?`;
 const label=String.raw`(?:(?:ال)?سعر(?: المنتج|ه|ها)?|بسعر|price)(?: *[:=：-] *| +)`;
 const money=new RegExp(String.raw`(?<![\p{L}\p{N}.,])(?:${label})?(?:${unit} *(${amount})|(${amount}) *${unit}(?! *\d))(?![\p{L}\p{N}]|[.,]\d)`,'giu');
 const labeled=new RegExp(String.raw`^${label}(${amount})[.!، ]*$`,'iu');
 const hasLabel=new RegExp('^'+label,'iu');
 const values=[];
 let ambiguous=false;
 const details=lines.map(line=>{
  const numeric=normalizeDigits(line);
  const matches=[...numeric.matchAll(money)];
  const bare=numeric.match(labeled);
  if(!matches.length&&!bare){
   if(hasLabel.test(numeric)&&/\d/.test(numeric))ambiguous=true;
   return line;
  }
  // Don't use a range, instalment, shipping fee or discount as the asking price.
  if(/\d *(?:[-–—/]|إلى|الى|أو|او|to|or) *\d|توصيل|شحن|دفعة|قسط|شهري|خصم|delivery|shipping|deposit|monthly|discount/iu.test(numeric))ambiguous=true;
  if(bare){values.push(bare[1]);return '';}
  for(const m of matches)values.push(m[1]||m[2]);
  // Remove the price from the copy so an edited amount won't conflict with it.
  const m=matches[0];
  const rest=(line.slice(0,m.index)+' '+line.slice(m.index+m[0].length)).replace(/ +/g,' ').replace(/[\s:،,–—-]+$/u,'').trim();
  return /[\p{L}\p{N}]/u.test(rest)&&rest!=='فقط'?rest:'';
 });
 const value=!ambiguous&&values.length===1?values[0].replace(',','.'):'';
 const price=value&&validatePrice({value})?value:'';
 const text=(price?details:lines).filter(Boolean);
 const named=/^(?:اسم المنتج|الاسم|العنوان|المنتج|product(?: name)?|title|name) *[:：=-] */i;
 const descriptionLabel=/^(?:الوصف|وصف المنتج|description) *[:：=-] */i;
 const first=text.find(s=>named.test(s))||text.find(s=>!s.startsWith('#')&&!hasLabel.test(s)&&!normalizeDigits(s).match(money))||'';
 const heading=first.replace(named,'').split(/\s+[–—-]\s+|[،!؟?]|\s+#/u)[0]
  .replace(/^[^\p{L}\p{N}]+|[\s:：,.-]+$/gu,'').trim();
 const title=!/[؟?]/.test(first)&&!descriptionLabel.test(first)?instagramName(heading):'';
 const separateTitle=title&&(named.test(first)||text.some(line=>descriptionLabel.test(line)));
 const body=text.filter(s=>!separateTitle||s!==first)
  .map(s=>s.replace(descriptionLabel,'')).join('\n').trim();
 const description=body.slice(0,300).replace(/[\uD800-\uDBFF]$/,'').trimEnd();
 return {title,namedTitle:!!title&&named.test(first),description,price,shortened:body.length>300};
}

// Read only post images and the matching post index from a local Instagram export.
// No paths are written to disk. All compressed and expanded reads have size limits.
async function instagramExport(zip,report,signal,manual=false){
 const invalid=(reason='archive')=>{throw Object.assign(new Error('export'),{reason});};
 const check=()=>{if(signal.aborted)throw new DOMException('Cancelled','AbortError');};
 if(!zip.size)invalid('unavailable');
 const view=async (offset,size)=>{
  if(offset<0||offset+size>zip.size)invalid();
  check();
  const bytes=await zip.slice(offset,offset+size).arrayBuffer();
  check();
  if(bytes.byteLength!==size)invalid('unavailable');
  return new DataView(bytes);
 };
 const tail=await view(Math.max(0,zip.size-65557),Math.min(zip.size,65557));
 let end=tail.byteLength-22;
 while(end>=0&&tail.getUint32(end,true)!==0x06054b50)end--;
 if(end<0)invalid();
 if(tail.getUint16(end+4,true)||tail.getUint16(end+6,true)||tail.getUint32(end+12,true)>12000000||tail.getUint32(end+16,true)===0xffffffff)invalid('size');
 report();
 const directory=await view(tail.getUint32(end+16,true),tail.getUint32(end+12,true));
 const decoder=new TextDecoder();
 const images=new Map(),indexes=[],candidates=[];
 // Never auto-preview unlinked images. Only allow manual review of media
 // folders, not messages, account information, contacts or profile photos.
 function canReview(path){
  const parts=path.split('/');
  const filename=parts.pop();
  if(!filename||parts.length>8)return false;
  return /^(?:content\/)?(?:media\/)?(?:other|photos|images|stories|reels|videos|archived_posts|feed|\d{4,8})\//.test(path)
    ||/^(?:content\/)?media\/[^/]+$/.test(path);
 }
 const types={jpg:'jpeg',jpeg:'jpeg',jfif:'jpeg',png:'png',webp:'webp',avif:'avif',heic:'heic',heif:'heif',gif:'gif'};
 const imageType=path=>types[path.match(/\.(jpe?g|jfif|png|webp|avif|heic|heif|gif)$/i)?.[1].toLowerCase()];
 const video=/\.(mp4|mov|m4v|webm)$/i;
 let hasVideo=false,hasOther=false,hasHtml=false,unsupported=false,missing=false;
 // Keep a narrow set of post paths. Do not treat arbitrary folders as posts,
 // even when a ZIP also contains a message archive or private media.
 function postPath(value){
  if(typeof value!=='string'||value.length>2048)return '';
  let path=value.normalize('NFC').replace(/\\/g,'/').replace(/^(?:\.\/)+/,'').toLowerCase();
  if(!path||path.includes(':')||path.startsWith('/')||path.includes('\0')||path.split('/').some(p=>p.startsWith('.')))return '';
  path=path.replace(/^(?:(?:export|data|instagram|instagram-[^/]+)\/){1,3}/,'')
   .replace(/^your_instagram_activity\//,'');
  if(path.split('/').slice(0,-1).some(p=>/(?:message|inbox|direct|chats?|threads?|private|profile|avatar|contact|account|personal|رسائل|محادث|شخصي)/i.test(p)))return '';
  return path.replace(/^(?:content\/)?(?:media\/)?posts(?:_\d+)?\//,'media/posts/');
 }
 for(let i=0;i<directory.byteLength;){
  if(directory.getUint32(i,true)!==0x02014b50)invalid();
  const len=directory.getUint16(i+28,true);
  const rawPath=decoder.decode(new Uint8Array(directory.buffer,i+46,len));
  const path=postPath(rawPath);
  const entry={path,offset:directory.getUint32(i+42,true),method:directory.getUint16(i+10,true),
   compressed:directory.getUint32(i+20,true),size:directory.getUint32(i+24,true)};
  i+=46+len+directory.getUint16(i+30,true)+directory.getUint16(i+32,true);
  if(!path){if(imageType(rawPath))hasOther=true;continue;}
  if(/^(?:content\/|media\/)?posts(?:_\d+)?\.(?:json|html?)$/.test(path)){
   if(!path.endsWith('.json'))hasHtml=true;
   indexes.push(entry);
  }
  const post=path.startsWith('media/posts/');
  if(post&&video.test(path))hasVideo=true;
  if(post&&/\.(tiff?|bmp|dng|jxl)$/.test(path))unsupported=true;
  if(!imageType(path))continue;
  if(!post){
   hasOther=true;
   if(candidates.length<100&&entry.size>0&&entry.size<=20000000&&canReview(path))candidates.push({entry,caption:''});
  }
  if(post||/^media\/(?:other|photos|\d{6})\//.test(path))images.set(path,entry);
 }
 async function read(e,limit){
  if(!e.size||e.size>limit||e.compressed>limit||![0,8].includes(e.method))invalid();
  const h=await view(e.offset,30);
  if(h.getUint32(0,true)!==0x04034b50||h.getUint16(6,true)&1)invalid();
  const start=e.offset+30+h.getUint16(26,true)+h.getUint16(28,true);
  if(start+e.compressed>zip.size)invalid();
  let stream=zip.slice(start,start+e.compressed).stream();
  if(e.method===8)stream=stream.pipeThrough(new DecompressionStream('deflate-raw'));
  const reader=stream.getReader(),chunks=[];
  const cancel=()=>reader.cancel().catch(()=>{});
  signal.addEventListener('abort',cancel,{once:true});
  let n=0;
  try{
   while(true){
    const {done,value}=await reader.read();
    check();
    if(done)break;
    n+=value.length;
    if(n>e.size){await reader.cancel();invalid();}
    chunks.push(value);
   }
  }finally{signal.removeEventListener('abort',cancel);}
  if(n!==e.size)invalid();
  const type=imageType(e.path)?'image/'+imageType(e.path):'application/octet-stream';
  return new Blob(chunks,{type});
 }
 if(manual&&candidates.length)return previewInstagramEntries(candidates,read,report,signal);
 const posts=[],used=new Set();
 function add(uri,caption){
  const entry=images.get(uri);
  if(!entry||used.has(uri)||posts.length>=100)return;
  used.add(uri);
  posts.push({caption:typeof caption==='string'?caption.slice(0,1500):'',entry});
 }
 function reference(value){
  const uri=postPath(value);
  if(video.test(uri))hasVideo=true;
  if(!imageType(uri))return '';
  if(!images.has(uri)){missing=true;return '';}
  return uri;
 }
 // A photo in media/other is eligible only when a post explicitly references it.
 // Read HTML as inert text, never insert markup or fetch external image URLs.
 indexes.sort((a,b)=>Number(b.path.endsWith('.json'))-Number(a.path.endsWith('.json')));
 for(const index of indexes.slice(0,3)){
  check();report();
  if(posts.length>=100)break;
  let text;
  try{text=await (await read(index,8000000)).text();}catch(e){
   check();
   if(e.name==='NotReadableError'||e.name==='NotFoundError')throw e;
   continue;
  }
  if(!index.path.endsWith('.json')){
   for(const match of text.matchAll(/<img\b[^>]{0,2048}?\ssrc\s*=\s*["']([^"']{1,2048})["']/gi)){
    const path=reference(match[1].replace(/^(?:\.\.\/){1,4}(?=media\/)/i,''));
    if(path)add(path,'');
    if(posts.length>=100)break;
   }
   continue;
  }
  let data;
  try{data=JSON.parse(text);}catch{continue;}
  const list=[data,data?.ig_media,data?.posts,data?.ig_posts].find(Array.isArray)||[];
  for(const p of list){
   if(posts.length>=100)break;
   if(!p)continue;
   for(const photo of Array.isArray(p.media)?p.media:[p]){
    const path=reference(photo?.uri);
    if(path){add(path,p.title||photo.title||p.caption);break;}
   }
  }
 }
 if(!posts.length)for(const uri of images.keys()){
  if(uri.startsWith('media/posts/'))add(uri,'');
  if(posts.length>=100)break;
 }
 check();
 if(!posts.length){
  if(candidates.length&&!manual)throw Object.assign(new Error('unlinked'),{reason:'other',available:candidates.length});
  if(missing)invalid('missing');
  if(unsupported)invalid('format');
  if(hasVideo)invalid('video');
  if(hasHtml)invalid('html');
  if(hasOther)invalid('other');
  invalid('photos');
 }
 return previewInstagramEntries(posts,read,report,signal);
}

async function previewInstagramEntries(posts,read,report,signal){
 const check=()=>{if(signal.aborted)throw new DOMException('Cancelled','AbortError');};
 let budget=150000000;
 const results=[];
 let processed=0,failedReason='preview';
 report(0,posts.length);
 for(const {entry,caption} of posts){
  check();
  try{
   if(entry.size>budget||entry.size>20000000)continue;
   budget-=entry.size;
   const blob=await read(entry,20000000);
   check();
   results.push(await instagramPreview(blob,caption));
  }catch(e){
   check();
   if(['NotReadableError','NotFoundError','SecurityError','NotAllowedError'].includes(e.name))throw e;
   if(e.reason==='unavailable')failedReason=e.reason;
  }finally{report(++processed,posts.length);}
 }
 check();
 if(!results.length)throw Object.assign(new Error('preview'),{reason:failedReason});
 return results;
}

async function instagramPreview(blob,caption){
 const img=new Image(),url=URL.createObjectURL(blob);
 try{
  img.src=url;await img.decode();
  if(img.naturalWidth*img.naturalHeight>30000000)throw Error('image size');
  const thumb=document.createElement('canvas');thumb.width=thumb.height=180;
  const scale=180/Math.max(img.naturalWidth,img.naturalHeight);
  const w=scale*img.naturalWidth,h=scale*img.naturalHeight;
  thumb.getContext('2d').drawImage(img,(180-w)/2,(180-h)/2,w,h);
  const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  const ig_key=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
  return {ig_key,caption,file:blob,thumbnail:thumb.toDataURL('image/jpeg',.8)};
 }finally{URL.revokeObjectURL(url);}
}
