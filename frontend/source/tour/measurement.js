export const unitToMetres = {m:1, cm:.01, mm:.001, ft:.3048, in:.0254};

export function numberText(text) {
 return String(text).replace(/[٠-٩]/g,c=>c.charCodeAt(0)-1632)
  .replace(/[۰-۹]/g,c=>c.charCodeAt(0)-1776).replace(/[٫,]/g,'.').trim();
}

export function dimension(text) {
 const match=numberText(text).toLowerCase().match(/^([0-9]{1,6}(?:\.\d{1,4})?)\s*(mm|cm|m|ft|in|مم|سم|م)?$/);
 if(!match || Number(match[1])<=0)return null;
 return {value:match[1],unit:({'مم':'mm','سم':'cm','م':'m'})[match[2]]||match[2]||''};
}

export function referenceScale(a,b,value,unit) {
 const label=dimension(value), length=label&&Number(label.value)*unitToMetres[unit];
 if(label?.unit&&label.unit!==unit)return null;
 const px=a&&b&&Math.hypot(b[0]-a[0],b[1]-a[1]);
 if(!Number.isFinite(length)||length<=0||!px||px<8)return null;
 return length/px;
}
