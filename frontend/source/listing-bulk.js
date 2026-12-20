// A batch is private in this tab until the seller explicitly submits it.
function startBulk(){
 const say=(ar,en)=>language==='ar'?ar:en;
 const errors={
  batch_limit:say('الحد ١٠٠ منتج في الدفعة.','Choose up to 100 products.'),
  bulk_daily:say('وصلت لحد ١٠٠ إعلان خلال ٢٤ ساعة.','Limit of 100 listings in 24 hours reached.'),
  bulk_store:say('تعذّر فتح الكتالوج. جرّب رابط المتجر المباشر أو ارفع ملفاً.','Cannot open the catalog. Try the direct store URL or upload a file.'),
  bulk_file:say('راجع نموذج الملف وحجم الملف (حتى ١٫٤ ميغابايت).','Check the file against the template (up to 1.4 MB).'),
  bulk_image:say('أضف صورة من جهازك.','Choose a photo from your device.'),
  duplicate:say('هذا الإعلان موجود مسبقاً.','This listing already exists.')
 };
 const failure=e=>errors[e.code]||t(errorText(e));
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
 const intro=el('p',say('حتى ١٠٠ منتج خلال ٢٤ ساعة. اختر صوراً من ألبومك، أو ملف Excel أو CSV، أو رابط متجرك. راجع الأسعار والصور قبل الإرسال.','Up to 100 products in 24 hours. Choose photos, an Excel or CSV file, or your store link. Review photos and prices before submitting.'),'bulk-intro');
 $('form-top').append(intro);
 const body=$('ad-details');
 if(!token()){
  body.hidden=true;
  const sign=button('sign',()=>root.fzAccount?.open('signin'),'primary');
  if(!root.fzAccount){sign.disabled=true;message('unavailable');}
  form.prepend(sign);return;
 }
 $('area-label').textContent=t('areaOpt');
 profileChoices($('seller-choices'));
 body.prepend(fields.country.closest('label'));
 renderPhone();
 const box=el('section','','batch'), tabs=el('div','','batch-tabs'), source=el('div','','batch-source');
 const rights=el('label','','check'), check=input('checkbox',t('consent'));
 rights.append(check,el('span',say('أملك أو أدير المتجر ولدي إذن باستيراد هذه المنتجات وصورها.','I own or manage the store and have permission to import these products and images.')));
 const progress=el('p','','inline-note'), result=el('p','','inline-note');
 progress.setAttribute('role','status');result.setAttribute('role','status');
 const list=el('div','','batch-list'), review=el('section','','batch');
 const submitButton=$('submit-listing'), consent=fields.consent.closest('label');
 const end=$('offer-field');
 end.firstElementChild.textContent=say('انتهاء العرض للدفعة (اختياري)','Batch end date (optional)');
 review.append(end,el('small',say('ينتهي العرض بنهاية اليوم المحدد بتوقيت بلد الإعلان. يمكنك اختيار تاريخ مختلف لكل منتج.','Offers end at the close of that day in the listing market. Each product can have a different date.')),list);
 const publish=$('publish');
 const terms=[consent,publish.querySelector('details'),submitButton];
 const mine=link('mine','/sell?view=mine','text-btn');mine.hidden=true;
 publish.prepend(box,review);publish.append(result,mine);
 check.required=true;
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
   say('استيراد لمرة واحدة لأول ١٠٠ منتج من كتالوج Shopify أو WooCommerce العام.','One-time import of the first 100 products from a public Shopify or WooCommerce catalog.')
  ];
  source.replaceChildren(el('small',help[i]),[file,sheet,url][i]);
  if(i===1)source.append(template);
 }
 sources.forEach((name,i)=>tabs.append(make('button',name,()=>pick(i))));
 pick(0);
 const prepare=make('button',say('تجهيز المنتجات','Prepare products'),loadBatch,'primary');
 box.append(tabs,source,rights,prepare,progress);
 const rows=new Set();
 function sync(){
  review.hidden=!rows.size;
  for(const term of terms)term.hidden=!rows.size;
  fields.consent.required=!!rows.size;
  submitButton.textContent=t('submit')+' ('+rows.size+')';
  fields.country.disabled=!!rows.size;
  prepare.hidden=rows.size>=100;
 }
 sync();
 window.addEventListener('beforeunload',e=>{if(rows.size||sending){e.preventDefault();e.returnValue='';}});
 const contact=()=>({country:fields.country.value,phone:typedPhone()});
 const read=data=>post('/bulk/import',{...contact(),rights:check.checked,...data});
 async function run(tasks,work,caption){
  sending=true;body.inert=true;$('change-kind').disabled=true;
  let next=0,done=0;
  const report=()=>progress.textContent=caption+' '+done+' / '+tasks.length;
  async function worker(){
   while(next<tasks.length){
    const row=tasks[next++];
    try{await work(row);}catch(e){row.note.textContent=failure(e);}
    done++;report();
   }
  }
  try{report();await Promise.all([worker(),worker()]);}
  finally{sending=false;body.inert=false;$('change-kind').disabled=false;sync();}
 }
 function makeRow(product){
  const currency=markets[fields.country.value];
  const card=el('article','','batch-card'), note=el('p','','inline-note');
  const title=input('text',t('nameProduct')),price=input('text',t('price')+' · '+currency);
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
  amount.append(price,el('bdi',currency));inputs.append(title,amount);
  if(changed)inputs.append(el('small',say('أدخل السعر بالعملة المحلية','Enter a price in local currency')));
  const row={card,product,pic,title,desc,price,until,keywords:'',photo:'',note};
  const remove=make('button','×',()=>{drop(row);sync();},'batch-remove');
  remove.setAttribute('aria-label',say('حذف المنتج','Remove product'));
  replace.onchange=async()=>{
   if(!replace.files.length||sending)return;
   const replacement=replace.files[0];replace.value='';
   row.product={file:replacement};row.photo='';row.keywords='';pic.hidden=true;pic.removeAttribute('src');
   title.value=desc.value='';fields.consent.checked=false;
   await run([row],populate,t('loading'));
  };
  card.append(picker,inputs,remove,note,more);list.append(card);rows.add(row);return row;
 }
 function drop(row){row.card.remove();rows.delete(row);}
 async function populate(r){
  r.note.textContent='';
  const p=r.product;
  try{r.photo=p.file?await shrink(p.file):p.image?(await read({source:'image',url:p.image})).photo:'';}
  catch(e){r.note.textContent=errors.bulk_image;return;}
  if(!r.photo){r.note.textContent=errors.bulk_image;return;}
  r.pic.src=dataUrl(r.photo);r.pic.hidden=false;
  if(!r.title.value||!r.desc.value){
   try{
    const {suggestion:s}=await post('/product-draft',{...contact(),language,photo:r.photo,bulk:true});
    if(s){r.title.value||=s.title;r.desc.value||=s.description;r.keywords=s.keywords||'';}
   }catch{}
   if(!r.title.value)r.note.textContent=say('أدخل اسم المنتج.','Enter a product name.');
  }
 }
 async function loadBatch(){
  if(sending||!phoneVerified)return;
  result.textContent='';
  if(!check.checked){check.focus();progress.textContent=say('أكّد إذن الاستيراد أولاً.','Confirm permission to import first.');return;}
  if(![file.files.length,sheet.files.length,url.value.trim()][mode]){
   progress.textContent=say('اختر المصدر وأضف منتجاتك أولاً.','Select your photos, file or store URL first.');return;
  }
  if(mode===2){
   if(!/^https?:\/\//i.test(url.value))url.value='https://'+url.value.trim();
   if(!url.reportValidity())return;
  }
  countryTouched=true;
  sending=true;body.inert=true;$('change-kind').disabled=true;progress.textContent=t('loading');
  try{
   let items;
   if(mode===0)items=Array.from(file.files,file=>({file}));
   if(mode===1){
    if(sheet.files[0].size>1450000)throw {code:'bulk_file'};
    const data=await new Promise((ok,bad)=>{const f=new FileReader();f.onload=()=>ok(f.result.split(',')[1]);f.onerror=bad;f.readAsDataURL(sheet.files[0]);});
    items=(await read({source:'file',file:data})).items;
   }
   if(mode===2)items=(await read({source:'store',url:url.value.trim()})).items;
   if(items.length+rows.size>100)throw {code:'batch_limit'};
   file.value=sheet.value=url.value='';fields.consent.checked=false;
   const batch=items.map(makeRow);
   sync();await run(batch,populate,say('تم التجهيز','Processed'));
   batch[0]?.card.scrollIntoView({block:'center'});
  }catch(e){progress.textContent=failure(e);if(e.code==='verify_phone'){resetPhone();message('verify_phone');}}
  finally{sending=false;body.inert=false;$('change-kind').disabled=false;}
 }
 form.onsubmit=async e=>{
  e.preventDefault();
  if(sending||!phoneVerified||!rows.size||!form.reportValidity())return;
  if(!check.checked){check.focus();return;}
  const missing=[...rows].find(r=>!r.photo);
  if(missing){missing.note.textContent=errors.bulk_image;missing.card.scrollIntoView({block:'center'});return;}
  const common=payload();
  let ok=0,verify=false;
  result.textContent='';
  await run([...rows],async r=>{
   try{
    if(verify)return;
    const ad=await post('/bulk/submit',{...common,kind:'product',title:r.title.value.trim(),price:r.price.value.trim(),
     description:r.desc.value.trim(),keywords:r.keywords,offer_until:r.until.value||common.offer_until,photo:r.photo});
    if(!['approved','queued'].includes(ad.state)){r.note.textContent=t(ad.state);return;}
    ok++;drop(r);
   }catch(e){if(e.code==='verify_phone')verify=true;throw e;}
  },say('تمت معالجة','Processed'));
  mine.hidden=false;fields.consent.checked=false;
  result.textContent=say('تم استلام ','Received ')+ok+(rows.size?say(' · راجع المنتجات المتبقية ',' · Check remaining items ')+rows.size:'');
  if(verify){resetPhone();message('verify_phone');}
  else (list.firstElementChild||result).scrollIntoView({block:'center'});
 };
}
