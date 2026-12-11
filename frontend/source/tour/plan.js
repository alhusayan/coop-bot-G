// Coordinates are horizontal metres at an approximate display scale.
export const sizes = {sofa:[2.1,.88], bed:[1.6,2], table:[1.2,.75]};
export function samplePlan(){
 return {w:10,h:7,walls:[[.3,.3,9.7,.3],[9.7,.3,9.7,6.7],[9.7,6.7,.3,6.7],[.3,6.7,.3,.3],[5.8,.3,5.8,3.6],[5.8,4.8,5.8,6.7],[.3,4.65,2.7,4.65],[4,4.65,5.8,4.65]],items:[{kind:'sofa',x:2,z:1.2},{kind:'table',x:2,z:2.6},{kind:'bed',x:8,z:2}],start:[4.25,4.1],sample:true};
}
export function distance(x,z,[a,b,c,d]){
 const dx=c-a,dz=d-b, t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)));
 return Math.hypot(x-a-t*dx,z-b-t*dz);
}
export function free(plan,x,z,r=.19){
 return x>=r&&z>=r&&x<=plan.w-r&&z<=plan.h-r&&plan.walls.every(line=>distance(x,z,line)>r+.06)&&plan.items.every(item=>{
  const [w,h]=sizes[item.kind];return Math.abs(x-item.x)>w/2+r||Math.abs(z-item.z)>h/2+r;
 });
}
export function canPlace(plan,kind,x,z){
 const [w,h]=sizes[kind],radius=Math.hypot(w,h)/2+.1;
 return x>w/2+.1&&z>h/2+.1&&x<plan.w-w/2-.1&&z<plan.h-h/2-.1&&
 plan.walls.every(line=>distance(x,z,line)>radius)&&plan.items.every(i=>{
  const [a,b]=sizes[i.kind];return Math.abs(x-i.x)>(a+w)/2+.2||Math.abs(z-i.z)>(b+h)/2+.2;
 });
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
 for(let z=.25;z<plan.h;z+=.25)for(let x=.25;x<plan.w;x+=.25){
  const value=clearanceScore(plan,x,z);if(value<0)continue;
  const pieceGap=Math.min(3,...plan.items.map(i=>Math.hypot(x-i.x,z-i.z)));
  if(value+pieceGap>score){score=value+pieceGap;point=[x,z]}
 }
 return point;
}
// Extract long continuous dark strokes in each direction and merge parallel
// scanlines into one centreline. Door gaps are kept as separate wall segments.
export function readPlan(image){
 const {width,height,data}=image, scale=12/Math.max(width,height),walls=[];
 for(const vertical of [false,true]){
  const length=vertical?height:width, rows=vertical?width:height,minimum=Math.max(11,Math.round(length*.061));
  let active=[];
  const flush=g=>{const y=(g.first+g.last)/2,a=g.a,b=g.b;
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
 // Suggest a few pieces only where the drawing encloses clear floor space.
 for(const kind of ['sofa','bed','table']){
  let best=0,point;
  for(let z=1;z<plan.h;z+=.55)for(let x=1;x<plan.w;x+=.55){
   if(!canPlace(plan,kind,x,z))continue;
   const score=clearanceScore(plan,x,z);if(score<40)continue;
   const spread=plan.items.length?Math.min(...plan.items.map(i=>Math.hypot(i.x-x,i.z-z))):0;
   const wallGap=Math.min(...plan.walls.map(wall=>distance(x,z,wall)));
   const placement=score+spread-1.8*wallGap;
   if(placement>best){best=placement;point={kind,x,z}}
  }
  if(point)plan.items.push(point);
 }
 plan.start=findStart(plan);return plan;
}
