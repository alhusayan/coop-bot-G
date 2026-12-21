// Keep the seller's calendar day intact even when shoppers are abroad.
function listingDates(ad,lang,compact=false){
 const fmt=new Intl.DateTimeFormat(lang+'-u-ca-gregory',{year:'numeric',month:'short',day:'numeric'});
 const [published,ends]=({
  ar:['نُشر','ينتهي العرض'],fr:['Publié le','Fin de l’offre le'],de:['Veröffentlicht am','Angebot endet am'],
  es:['Publicado el','Oferta válida hasta el'],it:['Pubblicato il','Offerta valida fino al'],pt:['Publicado em','Oferta até'],
  tr:['Yayın tarihi','Son gün'],ru:['Опубликовано','Предложение до'],zh:['发布日期','优惠截止日期'],
  ja:['掲載日','セール終了日'],ko:['게시일','행사 종료일'],hi:['प्रकाशन तिथि','ऑफ़र की अंतिम तिथि'],
  ur:['تاریخ اشاعت','پیشکش کی آخری تاریخ'],id:['Dipublikasikan','Penawaran berakhir'],ms:['Disiarkan pada','Tawaran tamat'],
  nl:['Geplaatst op','Aanbieding eindigt op']
 })[lang]||['Published','Offer ends'];
 const lines=[];
 if(ad.published&&(!compact||!ad.offer_until))
  lines.push(published+' '+fmt.format(new Date(ad.published*1000)));
 if(ad.offer_until)
  lines.push(ends+' '+fmt.format(new Date(ad.offer_until+'T12:00:00')));
 return lines.join(' · ');
}
