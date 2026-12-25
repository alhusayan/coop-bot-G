// Shared by the Marketplace camera and the listing gallery.
async function shrink(file) {
 if(!file || file.size>35_000_000) throw Error();
 const image=new Image(), url=URL.createObjectURL(file);
 try{
  image.src=url;await image.decode();
  const scale=Math.min(1,1152/Math.max(image.naturalWidth,image.naturalHeight));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
  // Bound the whole gallery for sessionStorage and the API request limit.
  for(const quality of [.84,.74,.62,.48,.34]){
   const jpeg=canvas.toDataURL('image/jpeg',quality).split(',')[1];
   if(jpeg&&jpeg.length<=380000)return jpeg;
  }
  throw Error('photo');
 }finally{URL.revokeObjectURL(url);}
}
