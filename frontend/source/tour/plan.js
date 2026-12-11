// Coordinates are horizontal metres, calibrated from the source drawing.
export const sizes = {sofa:[2.1,.88], bed:[1.6,2], table:[1.2,.75]};
export function samplePlan(){
 return {w:10,h:7,walls:[[.3,.3,9.7,.3],[9.7,.3,9.7,6.7],[9.7,6.7,.3,6.7],[.3,6.7,.3,.3],[5.8,.3,5.8,3.6],[5.8,4.8,5.8,6.7],[.3,4.65,2.7,4.65],[4,4.65,5.8,4.65]],items:[{kind:'sofa',x:2,z:1.2},{kind:'table',x:2,z:2.6},{kind:'bed',x:8,z:2}],start:[4.25,4.1],sample:true};
}
export function distance(x,z,[a,b,c,d]){
 const dx=c-a,dz=d-b, t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)));
 return Math.hypot(x-a-t*dx,z-b-t*dz);
}
export function footprint({kind,angle=0}){
 const [w,h]=sizes[kind];return Math.abs(Math.sin(angle))>.5?[h,w]:[w,h];
}
export function free(plan,x,z,r=.19){
 return x>=r&&z>=r&&x<=plan.w-r&&z<=plan.h-r&&plan.walls.every(line=>distance(x,z,line)>r+.06)&&plan.items.every(item=>{
  const [w,h]=footprint(item);return Math.abs(x-item.x)>w/2+r||Math.abs(z-item.z)>h/2+r;
 });
}
// Intersect the wall segment with the expanded furniture footprint on both axes.
function crossesBox([a,b,c,d],x,z,hw,hh){
 let first=0,last=1;
 for(const [start,delta,center,half] of [[a,c-a,x,hw],[b,d-b,z,hh]]){
  if(!delta){if(Math.abs(start-center)>half)return false;continue}
  const lo=(center-half-start)/delta,hi=(center+half-start)/delta;
  first=Math.max(first,Math.min(lo,hi));last=Math.min(last,Math.max(lo,hi));
  if(last<first)return false;
 }
 return true;
}
export function canPlace(plan,kind,x,z,angle=0){
 const [w,h]=footprint({kind,angle});
 return x>w/2+.1&&z>h/2+.1&&x<plan.w-w/2-.1&&z<plan.h-h/2-.1&&
 plan.walls.every(line=>!crossesBox(line,x,z,w/2+.08,h/2+.08))&&plan.items.every(i=>{
  const [a,b]=footprint(i);return Math.abs(x-i.x)>(a+w)/2+.15||Math.abs(z-i.z)>(b+h)/2+.15;
 });
}
export function blocksSight(x,z,c,d,[a,b,e,f]){
 const cross=(x1,y1,x2,y2)=>x1*y2-y1*x2;
 const den=cross(c-x,d-z,e-a,f-b);if(Math.abs(den)<1e-8)return false;
 const t=cross(a-x,b-z,e-a,f-b)/den,u=cross(a-x,b-z,c-x,d-z)/den;return t>0&&t<1&&u>=0&&u<=1;
}
function clearanceScore(plan,x,z){
 if(!free(plan,x,z))return -1;
 let left=false,right=false,top=false,bottom=false,nearest=Infinity;
 for(const line of plan.walls){
  const [a,b,c,d]=line;nearest=Math.min(nearest,distance(x,z,line));
  if(b!==d&&(b>z)!==(d>z)){const cross=a+(z-b)*(c-a)/(d-b);if(cross<x)left=true;else right=true}
  if(a!==c&&(a>x)!==(c>x)){const cross=b+(x-a)*(d-b)/(c-a);if(cross<z)top=true;else bottom=true}
 }
 return [left,right,top,bottom].filter(Boolean).length*10+Math.min(2,nearest)-.05*Math.hypot(x-plan.w/2,z-plan.h/2);
}
export function findStart(plan){
 let score=-Infinity,point=null;
 const step=Math.max(.25,Math.max(plan.w,plan.h)/60);
 for(let z=.25;z<plan.h;z+=step)for(let x=.25;x<plan.w;x+=step){
  const value=clearanceScore(plan,x,z);if(value<0)continue;
  const sofa=plan.items.find(i=>i.kind==='sofa');
  const visible=sofa&&(x-sofa.x)*Math.sin(sofa.angle||0)+(z-sofa.z)*Math.cos(sofa.angle||0)>1&&
   !plan.walls.some(w=>blocksSight(x,z,sofa.x,sofa.z,w));
  const pieceGap=Math.min(3,...plan.items.map(i=>Math.hypot(x-i.x,z-i.z)))+(visible?4:0);
  if(value+pieceGap>score){score=value+pieceGap;point=[x,z]}
 }
 return point;
}
// Extract long continuous dark strokes in each direction and merge parallel
// scanlines into one centreline. Door gaps are kept as separate wall segments.
export function readPlan(image, scale){
 if(!Number.isFinite(scale)||scale<=0)throw new Error('Calibrate the drawing before tracing');
 const {width,height,data}=image,walls=[];
 for(const vertical of [false,true]){
  const length=vertical?height:width, rows=vertical?width:height,minimum=Math.max(9,Math.round(.45/scale),Math.round(length*.025));
  let active=[];
  const flush=g=>{if(g.first===g.last&&scale<.035)return;const y=(g.first+g.last)/2,a=g.a,b=g.b;
   walls.push((vertical?[y,a,y,b]:[a,y,b,y]).map(n=>n*scale))};
  for(let row=0;row<=rows;row++){
   const next=[];
   if(row<rows)for(let pos=0,start=-1;pos<=length;pos++){
    const idx=4*(vertical?pos*width+row:row*width+pos);
    const dark=pos<length&&data[idx+3]>128&&(.299*data[idx]+.587*data[idx+1]+.114*data[idx+2])<135;
    if(dark&&start<0)start=pos;
    if(!dark&&start>=0){
     if(pos-start>=minimum){
      const end=pos-1, group=active.find(g=>!g.used&&Math.abs(g.a-start)<=5&&Math.abs(g.b-end)<=5);
      if(group){group.used=true;next.push({...group,last:row,used:false})}
      else next.push({a:start,b:end,first:row,last:row});
     }
     start=-1;
    }
   }
   active.filter(g=>!g.used).forEach(flush);active=next;
  }
 }
 walls.sort((a,b)=>Math.hypot(b[2]-b[0],b[3]-b[1])-Math.hypot(a[2]-a[0],a[3]-a[1]));
 const kept=[];
 for(const wall of walls){
  if(kept.some(other=>distance(wall[0],wall[1],other)<.15&&distance(wall[2],wall[3],other)<.15))continue;
  kept.push(wall);if(kept.length>=160)break;
 }
 const plan={w:width*scale,h:height*scale,walls:kept,items:[],start:null,sample:false};
 plan.start=findStart(plan);return plan;
}
// An explicit furnishing proposal, separate from the traced geometry.
export function furnish(plan){
 const viewClear=(a,b)=>!plan.walls.some(w=>blocksSight(a.x,a.z,b.x,b.z,w));
 function againstWall(kind,sofa){
  const [w,h]=sizes[kind];let best=-Infinity,choice=null;
  for(const [a,b,c,d] of plan.walls){
   if(a!==c&&b!==d)continue;
   const length=Math.hypot(c-a,d-b);if(length<w+.25)continue;
   for(const side of [-1,1]){
    const nx=side*(b-d)/length,nz=side*(c-a)/length,angle=Math.atan2(nx,nz);
    for(const t of [.5,.3,.7]){
     const x=a+(c-a)*t+nx*(h/2+.17),z=b+(d-b)*t+nz*(h/2+.17);
     if(!canPlace(plan,kind,x,z,angle)||clearanceScore(plan,x,z)<38)continue;
     if(sofa&&viewClear(sofa,{x,z}))continue;
     const access=clearanceScore(plan,x+nx*(h/2+.9),z+nz*(h/2+.9));
     if(access<38)continue;
     const score=access+Math.min(length,5)*.08-Math.abs(t-.5)*.3;
     if(score>best){choice={kind,x,z,angle};best=score}
    }
   }
  }
  if(choice)plan.items.push(choice);return choice;
 }
 const sofa=againstWall('sofa');
 if(sofa){
  const x=sofa.x+1.35*Math.sin(sofa.angle),z=sofa.z+1.35*Math.cos(sofa.angle);
  if(canPlace(plan,'table',x,z,sofa.angle)&&viewClear(sofa,{x,z}))plan.items.push({kind:'table',x,z,angle:sofa.angle});
 }
 againstWall('bed',sofa);
 plan.start=findStart(plan);
}
