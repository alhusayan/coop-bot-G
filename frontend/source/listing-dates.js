// Keep the seller's calendar day intact even when shoppers are abroad.
function listingDates(ad,lang,compact=false){
 const fmt=new Intl.DateTimeFormat(lang+'-u-ca-gregory',{year:'numeric',month:'short',day:'numeric'});
 const lines=[];
 if(ad.published&&(!compact||!ad.offer_until))
  lines.push((lang==='ar'?'نُشر ':'Published ')+fmt.format(new Date(ad.published*1000)));
 if(ad.offer_until)
  lines.push((lang==='ar'?'ينتهي العرض ':'Offer ends ')+fmt.format(new Date(ad.offer_until+'T12:00:00')));
 return lines.join(' · ');
}
