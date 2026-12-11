const vertex=`
attribute vec3 pos,color,normal; attribute float material,piece;
uniform vec3 eye; uniform vec2 heading; uniform float aspect,pitch;
varying vec3 tone,world; varying float finish,id;
void main(){
 vec3 p=pos-eye; float forward=dot(p.xz,heading);
 float depth=cos(pitch)*forward+sin(pitch)*p.y;
 float y=cos(pitch)*p.y-sin(pitch)*forward;
 gl_Position=vec4(dot(p.xz,vec2(-heading.y,heading.x))*1.5/aspect,y*1.5,depth*1.002-.08,depth);
 world=pos; tone=color*(.80+.20*dot(normal,normalize(vec3(-.4,1.,.6))));
 finish=material; id=piece;
}`;
const fragment=`
precision highp float;
varying vec3 tone,world; varying float finish,id; uniform float pick,selected;
void main(){
 if(pick>.5){gl_FragColor=vec4(id/255.,0.,0.,1.);return;}
 vec3 c=tone;
 if(finish>.5&&finish<1.5){
  float row=floor(world.z*5.);
  vec2 seams=fract(vec2(world.x*.65+sin(row*4.)*2.,world.z*5.));
  float grain=sin(world.z*145.+sin(world.x*5.)*2.)*.012;
  c*=.94+.06*sin(row*93.)+grain-.12*(1.-smoothstep(.0,.025,min(seams.x,seams.y)));
 }
 if(finish>1.5){c*=.99+.013*sin(world.y*98.+world.x*8.+world.z*7.);}
 float day=.5+.5*cos(world.x*.52+world.z*.27);
 c*=.83+.17*day;
 if(finish<.5)c*=.88+.12*smoothstep(.0,1.25,world.y);
 c=mix(c,vec3(.96,.93,.87),min(.13,length(world.xz)*.008));
 if(id>0.&&abs(id-selected)<.1)c=mix(c,vec3(.67,.8,.64),.16);
 gl_FragColor=vec4(c,1.);
}`;
function mesh(plan){
 const data=[];let id=0;
 function box(x,y,z,w,h,d,hex,angle=0,finish=0){
  const rgb=hex.match(/../g).map(n=>parseInt(n,16)/255),cs=Math.cos(angle),sn=Math.sin(angle);
  const signs=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
  const points=signs.map(([a,b,c])=>[x+(a*w*cs-c*d*sn)/2,y+b*h/2,z+(a*w*sn+c*d*cs)/2]);
  for(const [a,b,c,e,nx,ny,nz] of [[0,1,2,3,0,0,-1],[4,5,6,7,0,0,1],[0,3,7,4,-1,0,0],[1,2,6,5,1,0,0],[3,2,6,7,0,1,0],[0,1,5,4,0,-1,0]]){
   for(const i of [a,b,c,a,c,e])data.push(...points[i],...rgb,nx*cs-nz*sn,ny,nx*sn+nz*cs,finish,id);
  }
 }
 box(plan.w/2,-.06,plan.h/2,plan.w,.12,plan.h,'dabb94',0,1);
 box(plan.w/2,2.76,plan.h/2,plan.w,.1,plan.h,'fff7e7');
 for(const [a,b,c,d] of plan.walls){
  const w=Math.hypot(c-a,d-b),angle=Math.atan2(d-b,c-a),x=(a+c)/2,z=(b+d)/2;
  box(x,1.35,z,w+.05,2.7,.12,'e4dac6',angle);
  box(x,.055,z,w+.055,.11,.14,'a68b72',angle);
 }
 for(const [index,item] of plan.items.entries()){
  id=index+1;const part=(dx,y,dz,w,h,d,col,finish=0)=>box(item.x+dx,y,item.z+dz,w,h,d,col,0,finish);
  if(item.kind==='sofa'){
   for(const dx of [-.84,.84])for(const dz of [-.3,.3])part(dx,.09,dz,.09,.18,.09,'755942');
   part(0,.27,0,2,.27,.82,'887054');part(0,.71,-.34,2.08,.62,.19,'939f86',2);
   for(const side of [-1,1]){part(.47*side,.47,.04,.91,.19,.64,'aab69b',2);part(.96*side,.53,0,.17,.42,.83,'909d83',2)}
   for(const side of [-1,1])part(side*.65,.72,-.17,.38,.30,.14,side<0?'d7c6a8':'586f65',2);
  }else if(item.kind==='bed'){
   part(0,.22,0,1.58,.32,1.99,'8e755a');part(0,.6,-.93,1.59,1.12,.11,'a28a71',2);
   part(0,.46,0,1.55,.24,1.93,'ebe3d3');part(0,.60,.29,1.57,.09,1.36,'8c9b93',2);
   for(const side of [-1,1])part(.39*side,.64,-.64,.63,.13,.36,'faf4e8',2);
  }else{
   part(0,.58,0,1.2,.1,.75,'967653',2);
   for(const dx of [-.47,.47])for(const dz of [-.26,.26])part(dx,.27,dz,.08,.54,.08,'6b5541');
   part(.24,.66,.06,.26,.06,.19,'e3d9c4');part(.21,.70,.06,.22,.035,.16,'697968');
  }
 }
 return new Float32Array(data);
}
export function renderer(canvas){
 const gl=canvas.getContext('webgl',{alpha:false,antialias:true});
 if(!gl)throw Error('webgl');
 function shader(type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error('shader');return s}
 const program=gl.createProgram();
 gl.attachShader(program,shader(gl.VERTEX_SHADER,vertex));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('program');
 gl.useProgram(program);gl.enable(gl.DEPTH_TEST);gl.disable(gl.DITHER);
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
 for(const [name,count,offset] of [['pos',3,0],['color',3,3],['normal',3,6],['material',1,9],['piece',1,10]]){
  const loc=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,count,gl.FLOAT,false,44,offset*4);
 }
 const loc=Object.fromEntries(['eye','heading','aspect','pitch','pick','selected'].map(n=>[n,gl.getUniformLocation(program,n)]));let count=0;
 function draw(camera,select=0,pick=false){
  const dpr=Math.min(window.devicePixelRatio||1,2);
  const w=Math.max(1,Math.round(canvas.clientWidth*dpr)),h=Math.max(1,Math.round(canvas.clientHeight*dpr));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  gl.viewport(0,0,w,h);gl.clearColor(...(pick?[0,0,0,1]:[.94,.92,.87,1]));gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.uniform3f(loc.eye,camera.x,1.52,camera.z);gl.uniform2f(loc.heading,Math.cos(camera.yaw),Math.sin(camera.yaw));gl.uniform1f(loc.aspect,w/h);gl.uniform1f(loc.pitch,camera.pitch);gl.uniform1f(loc.pick,pick?1:0);gl.uniform1f(loc.selected,select);
  gl.drawArrays(gl.TRIANGLES,0,count);
 }
 return {setPlan(plan){const v=mesh(plan);count=v.length/11;gl.bufferData(gl.ARRAY_BUFFER,v,gl.STATIC_DRAW)},draw,
  hit(camera,x,y){draw(camera,0,true);const rect=canvas.getBoundingClientRect(),rgba=new Uint8Array(4);
   gl.readPixels(Math.min(canvas.width-1,Math.floor((x-rect.left)*canvas.width/rect.width)),Math.max(0,canvas.height-1-Math.floor((y-rect.top)*canvas.height/rect.height)),1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba);return rgba[0]}
 };
}
