// A batch is private in this tab until the seller explicitly submits it.
function startBulk(){
 const say=(ar,en)=>language==='ar'?ar:en;
 const errors={
  batch_limit:say('الحد ١٠٠ منتج في الدفعة.','Choose up to 100 products.'),
  bulk_daily:say('وصلت لحد ١٠٠ إعلان خلال ٢٤ ساعة.','Limit of 100 listings in 24 hours reached.'),
  bulk_url:say('أدخل رابط صفحة المتجر العامّة.','Enter a public store page URL.'),
  bulk_blocked:say('الموقع قيّد الوصول للصفحة. جرّب رفع صور المنتجات أو ملف Excel أو CSV.','This site restricted access. Upload photos or an Excel or CSV file instead.'),
  bulk_empty:say('ما لقينا منتجات ظاهرة بهالصفحة. جرّب رابط قسم أو منتج، أو ارفع ملفاً أو صوراً.','No readable products on this page. Try a category or product link, or upload a file or photos.'),
  bulk_store:say('تعذّر فتح الصفحة. تأكّد من الرابط أو ارفع صور المنتجات أو ملفاً.','Could not open this page. Check the link or upload photos or a file.'),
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
 if(!token()){
  body.hidden=true;
  $('form-top').append(el('p',say('سجّل الدخول لإضافة حتى ١٠٠ منتج خلال ٢٤ ساعة من الصور أو ملف أو رابط متجرك.','Sign in to add up to 100 products in 24 hours from photos, a file or your store link.'),'bulk-intro'));
  const sign=button('sign',()=>root.fzAccount?.open('signin'),'primary');
  if(!root.fzAccount){sign.disabled=true;message('unavailable');}
  form.prepend(sign);return;
 }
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
 const submitButton=$('submit-listing'), end=$('offer-field');
 const options=el('details','','batch-options');
 options.append(el('summary',say('تحديد تاريخ انتهاء للدفعة (اختياري)','Set a batch end date (optional)')),end,
  el('small',say('ينتهي العرض بنهاية اليوم في بلد الإعلان. يمكنك اختيار تاريخ مختلف لكل منتج.','Offers end at the close of the day in the listing country. Individual dates take priority.')));
 const add=stepAction(say('إضافة منتجات أخرى','Add more products'),()=>goStep(2));
 const resume=stepAction('',()=>goStep(3));
 const reviewCount=el('p','','review-count');
 const skipped=el('p','','inline-note');
 skipped.setAttribute('role','status');
 review.append(result,reviewCount,skipped,options,list,add);
 const aside=el('div','','batch-progress');aside.setAttribute('role','status');
 const meter=el('progress','');aside.append(progress,meter);aside.hidden=true;
 $('step-summary').before(box,review);
 form.prepend(aside);
 const limit=el('p',say('حتى ١٠٠ منتج خلال ٢٤ ساعة.','Up to 100 products in 24 hours.'),'inline-note');
 const notice=el('p','','notice');notice.hidden=true;notice.setAttribute('role','alert');
 const warn=text=>{notice.textContent=text;notice.hidden=!text;};
 const sources=[say('صور','Photos'),'Excel / CSV',say('رابط متجر','Store link')];
 const file=input('file',sources[0]), sheet=input('file',sources[1]), url=input('url','https://shop.example');
 file.accept='image/*';file.multiple=true;sheet.accept='.xlsx,.csv';url.dir='ltr';
 const template=el('a',say('تنزيل نموذج CSV','Download CSV template'),'text-btn');
 template.download='Findzia.csv';
 template.href=URL.createObjectURL(new Blob(['\ufefftitle,price,image_url,description,currency,offer_until\r\n'],{type:'text/csv;charset=utf-8'}));
 let mode=0;
 function pick(i){
  mode=i;
  [...tabs.children].forEach((tab,n)=>tab.setAttribute('aria-pressed',String(n===i)));
  const help=[
   say('اختر صور المنتجات من ألبومك. كل صورة إعلان مستقل.','Select photos from your album. Each photo creates one listing.'),
   say('ضع السعر ورابط صورة HTTPS لكل منتج في أول ورقة. صيغة التاريخ YYYY-MM-DD.','Use the first sheet with a price and HTTPS image link per row. Use YYYY-MM-DD for dates.'),
   say('أدخل رابط متجرك أو صفحة قسم أو منتج. نستورد حتى ١٠٠ منتج من البيانات المتاحة للعامة.','Paste your store, category or product link. Import up to 100 products from publicly available pages.')
  ];
  warn('');
  source.replaceChildren(el('p',help[i],'inline-note'));
  if(i===2)source.append(url);
  else{
   const picker=el('label','','source-pick'),field=i===0?file:sheet;
   const caption=el('span','');
   const update=()=>{
    caption.textContent=field.files.length?(i?field.files[0].name:say('الصور المحددة · ','Selected photos · ')+flowCount(field.files.length)):
     (i?say('اختر ملفاً','Choose a file'):say('اختر صور المنتجات','Choose product photos'));
    picker.classList.toggle('picked',!!field.files.length);
   };
   field.onchange=()=>{warn('');update();};update();
   picker.append(el('b','＋'),caption,field);source.append(picker);
  }
  if(i===1)source.append(template);
 }
 sources.forEach((name,i)=>tabs.append(make('button',name,()=>pick(i))));
 pick(0);
 const prepare=make('button',say('تجهيز المنتجات','Prepare products'),loadBatch,'primary');
 box.append(limit,tabs,source,rights,notice,prepare,resume);
 const rows=new Set();
 const accepted=new Map();
 function sync(){
  submitButton.textContent=t('submit')+' ('+flowCount(rows.size)+')';
  fields.country.disabled=!!rows.size;
  prepare.hidden=rows.size>=100;add.hidden=prepare.hidden;
  resume.hidden=!rows.size;
  resume.textContent=say('العودة للمنتجات','Back to products')+' ('+flowCount(rows.size)+')';
  reviewCount.textContent=say('عدد المنتجات · ','Products · ')+flowCount(rows.size);
  result.hidden=!result.textContent;
  stepButtons();
 }
 batchFlow={
  count:()=>rows.size,
  display:n=>{box.hidden=n!==2;review.hidden=n!==3;sync();},
  prepare:loadBatch,
  items:()=>[...rows].map(r=>({title:r.title.value,price:r.price.value,photo:r.photo,until:r.until.value})),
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
 goStep(1);
 function busy(on){
  sending=on;body.inert=on;body.hidden=on;aside.hidden=!on;$('form-top').hidden=on;
  $('change-kind').disabled=on;sync();
  if(on){progress.textContent=t('loading');meter.removeAttribute('value');window.scrollTo(0,0);}
 }
 window.addEventListener('beforeunload',e=>{if(rows.size||sending){e.preventDefault();e.returnValue='';}});
 const contact=()=>({country:fields.country.value,phone:typedPhone()});
 const read=data=>post('/bulk/import',{...contact(),rights:check.checked,...data});
 async function run(tasks,work,caption){
  busy(true);
  let next=0,done=0;
  const report=()=>{
   progress.textContent=caption+' '+flowCount(done)+' / '+flowCount(tasks.length);
   meter.max=tasks.length;meter.value=done;meter.setAttribute('aria-label',caption);
  };
  async function worker(){
   while(next<tasks.length){
    const row=tasks[next++];
    try{await work(row);}catch(e){row.note.textContent=failure(e);}
    done++;report();
   }
  }
  try{report();await Promise.all([worker(),worker()]);}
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
  const until=input('date',t('offerUntil'));until.value=product.offer_until||'';
  const more=el('details',''), date=el('label','');date.append(el('span',t('offerUntil')),until);
  more.append(el('summary',t('editDetails')),desc,date);
  if(product.offer_until&&!until.value){
   more.open=true;until.required=true;date.prepend(el('small',t('offer_date')+' · '+product.offer_until));
  }
  const pic=el('img','');pic.alt='';pic.hidden=true;
  const replace=input('file',t('replace'));replace.accept='image/*';
  const picker=el('label','','batch-photo');picker.append(pic,el('span',say('صورة','Photo')),replace);
  const inputs=el('div','','batch-fields'), amount=el('span','','amount');
  amount.append(price,el('bdi',currency));
  const priceLabel=el('label',''), titleLabel=el('label','');
  priceLabel.append(el('span',t('price')),amount);titleLabel.append(el('span',t('nameProduct')),title);
  inputs.append(titleLabel,priceLabel);
  if(changed)inputs.append(el('small',say('أدخل السعر بالعملة المحلية','Enter a price in local currency')));
  const row={card,product,pic,title,desc,price,until,keywords:'',photo:'',note};
  const remove=make('button','×',()=>{drop(row);sync();if(!rows.size)goStep(2);},'batch-remove');
  remove.setAttribute('aria-label',say('حذف المنتج','Remove product'));
  replace.onchange=async()=>{
   if(!replace.files.length||sending)return;
   const replacement=replace.files[0];replace.value='';
   row.product={file:replacement};row.photo='';row.keywords='';pic.hidden=true;pic.removeAttribute('src');
   title.value=desc.value='';fields.consent.checked=false;
   await run([row],populate,t('loading'));
  };
  card.append(picker,inputs,remove,note,more);list.append(card);rows.add(row);
  card.addEventListener('input',()=>{note.textContent='';fields.consent.checked=false;});
  return row;
 }
 function drop(row){row.card.remove();rows.delete(row);}
 async function populate(r){
  r.note.textContent='';
  const p=r.product;
  if(p.file){
   try{r.photo=await shrink(p.file);}catch{r.note.textContent=errors.bulk_image;return;}
  }else r.photo=(await read({source:'image',url:p.image})).photo;
  if(!r.photo){r.note.textContent=errors.bulk_image;return;}
  r.pic.src=dataUrl(r.photo);r.pic.hidden=false;
  if(!draftLimited&&(!r.title.value||!r.desc.value)){
   try{
    const {suggestion:s}=await post('/product-draft',{...contact(),language,photo:r.photo,bulk:true});
    if(s){r.title.value||=s.title;r.desc.value||=s.description;r.keywords=s.keywords||'';}
   }catch(e){if(e.code==='draft_limit')draftLimited=true;}
  }
  if(!r.title.value)r.note.textContent=say('أدخل اسم المنتج.','Enter a product name.');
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
  file.value=sheet.value=url.value='';fields.consent.checked=false;pick(mode);
  goStep(3);
 }
 async function loadBatch(){
  if(sending||!phoneVerified)return;
  warn('');
  if(![file.files.length,sheet.files.length,url.value.trim()][mode]){
   warn(say('اختر الصور أو الملف أو أدخل رابط المتجر أولاً.','Choose photos, a file or enter a store link.'));return;
  }
  if(mode===2){
   url.value=url.value.trim().replace(/^http:/i,'https:');
   if(!/^https:\/\//i.test(url.value)){
    if(/^[a-z][a-z0-9+.-]*:/i.test(url.value)){warn(errors.bulk_url);return;}
    url.value='https://'+url.value.replace(/^\/\//,'');
   }
   if(!url.reportValidity())return;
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
   if(mode===2)items=(await read({source:'store',url:url.value.trim()})).items;
   await prepareRows(items);
  }catch(e){
   if(e.code==='verify_phone'){resetPhone();goStep(1);message('verify_phone');}
   else warn(failure(e));
  }finally{busy(false);}
 }
 function finish(){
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
  if(!phoneVerified){goStep(1);return;}
  if(!rows.size||!fields.consent.reportValidity())return;
  const common=payload();
  let verify=false;
  result.textContent='';
  await run([...rows],async r=>{
   try{
    if(verify)return;
    const ad=await post('/bulk/submit',{...common,kind:'product',title:r.title.value.trim(),price:r.price.value.trim(),
     description:r.desc.value.trim(),keywords:r.keywords,offer_until:r.until.value||common.offer_until,photo:r.photo});
    if(!['approved','queued'].includes(ad.state)){r.note.textContent=t(ad.state);return;}
    accepted.set(ad.id,ad.state);drop(r);
   }catch(e){if(e.code==='verify_phone')verify=true;if(e.code==='offer_date'){r.until.closest('details').open=true;options.open=true;}throw e;}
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
