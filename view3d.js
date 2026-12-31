/* Three-dimensional pictures of the shapes on the calculation pages, drawn with WebGL and without a library.
   Nothing is calculated here. The page passes the curves of its result; this file extrudes them or turns them around the axis, shades them and draws the
   title, the colour scale, the axes and the scale bar. View3D.open(figure) is the graphics window of the hydrofoil and disk pages, View3D.layer(stage) lies
   under the drawings of the sphere and bubble pages. Where the browser has no WebGL both return null and the flat drawings stay. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.View3D=Object.freeze(api);
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const FONT='"Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,"Helvetica Neue",Arial,sans-serif',INK='#1e2a35',SOFT='#45535f',AXES=['#c62f2f','#2f8f45','#1f63c4'];
  const STEEL=[.735,.765,.8],DARK=[.5,.54,.585],CUT=[.655,.69,.73],GLASS=[.58,.80,.97,.27],REJECTED=[.93,.52,.48,.27],LINE=[.14,.2,.27],CAVITY=[.06,.36,.68],BROWN=[.6,.39,.1];

  /* Blue is low, red is high. Quantities with a sign have green at zero, the others in the middle of the range. */
  const LOW=[[35,52,186],[30,126,226],[0,186,214],[46,172,0]],HIGH=[[46,172,0],[158,206,0],[250,212,0],[244,138,0],[212,38,0]];
  const between=(stops,t)=>{const s=Math.max(0,Math.min(1,t))*(stops.length-1),k=Math.min(stops.length-2,Math.floor(s));return stops[k].map((v,i)=>Math.round(v+(stops[k+1][i]-v)*(s-k)));};
  function colour(v,{lo,hi,signed}){const t=signed?(v>=0?v/Math.max(hi,1e-10):v/Math.max(-lo,1e-9*hi,1e-10)):2*(v-lo)/Math.max(hi-lo,1e-10)-1;return t>=0?between(HIGH,t):between(LOW,1+t);}
  /* Round values inside [lo, hi], about n of them. */
  function ticks(lo,hi,n=6){const raw=(hi-lo)/n;if(!(raw>0))return [lo];const p=10**Math.floor(Math.log10(raw)),step=p*[1,2,2.5,5,10].find(k=>k*p>=raw*.999),out=[];for(let k=Math.ceil(lo/step-1e-9);k*step<=hi+1e-9*step;k++)out.push(Number((k*step).toPrecision(10)));return out;}
  /* A range with round ends and equal steps around lo and hi. */
  function bands(lo,hi,n=11){const t=ticks(lo,hi,n),step=t.length>1?t[1]-t[0]:1,a=Math.floor(lo/step+1e-6),b=Math.ceil(hi/step-1e-6);const labels=Array.from({length:Math.max(1,b-a)+1},(_,i)=>Number(((a+i)*step).toPrecision(10)));return {lo:labels[0],hi:labels.at(-1),step,count:labels.length-1,labels,signed:a<0&&b>0};}

  /* ---- shapes ---- */
  /* Unit normals along a curve, one at each end of each segment: shared where the curve is smooth, separate at a corner sharper than about 40 degrees. */
  function normals(p,closed){
    const n=p.length-1,own=[];for(let i=0;i<n;i++){const dx=p[i+1][0]-p[i][0],dy=p[i+1][1]-p[i][1],l=Math.hypot(dx,dy);own.push(l>0?[-dy/l,dx/l]:null);}
    for(let i=0;i<n;i++)if(!own[i])own[i]=own.slice(i).find(Boolean)||own.slice(0,i).reverse().find(Boolean)||[0,1];
    const joint=(a,b)=>{if(a===undefined||b===undefined)return null;const u=own[a],v=own[b];if(u[0]*v[0]+u[1]*v[1]<.77)return null;const x=u[0]+v[0],y=u[1]+v[1],l=Math.hypot(x,y);return [x/l,y/l];};
    return own.map((v,i)=>[joint(i>0?i-1:closed?n-1:undefined,i)||v,joint(i,i<n-1?i+1:closed?0:undefined)||v]);
  }
  /* A curve [[x, y], ...] drawn along the span from z0 to z1. values: one number per point, or none. */
  function extrude(p,z0,z1,{closed=false,values=null}={}){
    const n=p.length-1,at=normals(p,closed),position=new Float32Array(12*n),normal=new Float32Array(12*n),value=new Float32Array(4*n),index=new Uint16Array(6*n);
    for(let i=0;i<n;i++)for(let k=0;k<4;k++){const j=i+(k>1?1:0),v=4*i+k,m=at[i][k>1?1:0];position.set([p[j][0],p[j][1],k%2?z1:z0],3*v);normal.set([m[0],m[1],0],3*v);value[v]=values?values[j]:0;}
    for(let i=0;i<n;i++)index.set([4*i,4*i+1,4*i+2,4*i+2,4*i+1,4*i+3],6*i);
    return {position,normal,value,index};
  }
  /* A meridian [[x, r], ...] turned around the x axis. values: one number per segment, or none. */
  function revolve(p,{values=null,around=96}={}){
    const n=p.length-1,az=Math.max(24,Math.min(around,Math.floor(65500/(2*n))-1)),at=normals(p,false),count=2*n*(az+1),position=new Float32Array(3*count),normal=new Float32Array(3*count),value=new Float32Array(count),index=new Uint16Array(6*n*az),c=[],s=[];
    for(let k=0;k<=az;k++){c.push(Math.cos(2*Math.PI*k/az));s.push(Math.sin(2*Math.PI*k/az));}
    let v=0,q=0;
    for(let i=0;i<n;i++)for(let e=0;e<2;e++){const [x,r]=p[i+e],m=at[i][e];for(let k=0;k<=az;k++,v++){position[3*v]=x;position[3*v+1]=r*c[k];position[3*v+2]=r*s[k];normal[3*v]=m[0];normal[3*v+1]=m[1]*c[k];normal[3*v+2]=m[1]*s[k];value[v]=values?values[i]:0;}}
    for(let i=0;i<n;i++)for(let k=0;k<az;k++){const a=(2*i)*(az+1)+k,b=a+az+1;index[q++]=a;index[q++]=b;index[q++]=a+1;index[q++]=a+1;index[q++]=b;index[q++]=b+1;}
    return {position,normal,value,index};
  }
  /* A flat piece bounded by a closed curve at z: triangles by cutting off ears. */
  function flat(p,z,way){
    const clean=p.filter((v,i)=>!i||Math.hypot(v[0]-p[i-1][0],v[1]-p[i-1][1])>1e-9);while(clean.length>3&&Math.hypot(clean[0][0]-clean.at(-1)[0],clean[0][1]-clean.at(-1)[1])<1e-9)clean.pop();
    const turn=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);let area=0;clean.forEach((a,i)=>{const b=clean[(i+1)%clean.length];area+=a[0]*b[1]-b[0]*a[1];});
    const q=area<0?clean.slice().reverse():clean,left=q.map((_,i)=>i),index=[];let idle=0,k=0;
    while(left.length>3&&idle<=left.length){
      const m=left.length;k%=m;const i=left[(k+m-1)%m],j=left[k],l=left[(k+1)%m],a=q[i],b=q[j],c=q[l],bend=turn(a,b,c);
      let ear=bend>0;if(ear)for(const o of left){if(o===i||o===j||o===l)continue;const v=q[o];if(turn(a,b,v)>=0&&turn(b,c,v)>=0&&turn(c,a,v)>=0&&!(v[0]===a[0]&&v[1]===a[1])&&!(v[0]===c[0]&&v[1]===c[1])){ear=false;break;}}
      if(ear||Math.abs(bend)<1e-12){if(ear)index.push(i,j,l);left.splice(k,1);idle=0;}else{k++;idle++;}
    }
    if(left.length===3)index.push(...left);
    return {position:new Float32Array(q.flatMap(v=>[v[0],v[1],z])),normal:new Float32Array(q.flatMap(()=>[0,0,way])),value:new Float32Array(q.length),index:new Uint16Array(index)};
  }
  /* An arrow from a to b with a round shaft. */
  function arrow(a,b,r){
    const d=b.map((v,i)=>v-a[i]),l=Math.hypot(...d),u=d.map(v=>v/l),h=Math.abs(u[2])<.9?[0,0,1]:[1,0,0],v=[u[1]*h[2]-u[2]*h[1],u[2]*h[0]-u[0]*h[2],u[0]*h[1]-u[1]*h[0]],m=Math.hypot(...v),e=v.map(q=>q/m),f=[u[1]*e[2]-u[2]*e[1],u[2]*e[0]-u[0]*e[2],u[0]*e[1]-u[1]*e[0]];
    const g=revolve([[0,0],[0,r],[l-5.2*r,r],[l-5.2*r,2.5*r],[l,0]],{around:24}),map=(list,o)=>{for(let i=0;i<list.length;i+=3){const [x,y,z]=[list[i],list[i+1],list[i+2]];for(let k=0;k<3;k++)list[i+k]=o[k]+x*u[k]+y*e[k]+z*f[k];}};
    map(g.position,a);map(g.normal,[0,0,0]);return g;
  }
  /* Lines with a width in pixels: each piece is a small rectangle that faces the viewer. dash: length of a dash in the units of the shape. */
  function line(points,{closed=false}={}){
    const p=closed?[...points,points[0]]:points,n=p.length-1,from=new Float32Array(12*n),to=new Float32Array(12*n),corner=new Float32Array(12*n),index=new Uint16Array(6*n);let s=0;
    for(let i=0;i<n;i++){const l=Math.hypot(p[i+1][0]-p[i][0],p[i+1][1]-p[i][1],p[i+1][2]-p[i][2]);for(let k=0;k<4;k++){const v=3*(4*i+k);from.set(p[i],v);to.set(p[i+1],v);corner.set([k>1?1:0,k%2?1:-1,s+(k>1?l:0)],v);}index.set([4*i,4*i+1,4*i+2,4*i+2,4*i+1,4*i+3],6*i);s+=l;}
    return {from,to,corner,index};
  }
  /* n points at equal steps along a curve, without its ends. */
  function stations(p,n){const s=[0];for(let i=1;i<p.length;i++)s.push(s[i-1]+Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]));return Array.from({length:n},(_,k)=>{const at=s[s.length-1]*(k+1)/(n+1);let i=1;while(i<p.length-1&&s[i]<at)i++;const t=(at-s[i-1])/(s[i]-s[i-1]||1);return [p[i-1][0]+(p[i][0]-p[i-1][0])*t,p[i-1][1]+(p[i][1]-p[i-1][1])*t];});}
  /* Three arrows of a flow in the direction of a unit vector; the middle one ends at `tip`. */
  const stream=(tip,direction,long,across)=>[-1,0,1].map(k=>{const to=tip.map((v,i)=>v+k*across[i]);return {shape:arrow(to.map((v,i)=>v-long*direction[i]),to,.022*long),colour:[.33,.47,.64]};});
  const ring=(x,r,n=96)=>Array.from({length:n},(_,k)=>[x,r*Math.cos(2*Math.PI*k/n),r*Math.sin(2*Math.PI*k/n)]);

  /* ---- drawing ---- */
  const SHADE={vertex:`attribute vec3 aP;attribute vec3 aN;attribute float aV;uniform mat3 uR;uniform vec3 uC;uniform vec4 uS;uniform vec2 uW;varying vec3 vN;varying float vV;
void main(){vec3 q=uR*(aP-uC);vN=uR*aN;vV=aV;gl_Position=vec4(2.*(uS.x+uS.z*q.x)/uW.x-1.,1.-2.*(uS.y-uS.z*q.y)/uW.y,-q.z*uS.w,1.);}`,
    fragment:`precision mediump float;varying vec3 vN;varying float vV;uniform int uKind;uniform vec4 uColour;uniform sampler2D uScale;
const vec3 KEY=vec3(-.45,.68,.58),SIDE=vec3(.80,.10,.59);
void main(){vec3 n=normalize(vN);if(n.z<0.)n=-n;float sky=.5+.5*n.y,key=max(dot(n,KEY),0.),side=max(dot(n,SIDE),0.),face=n.z;vec3 h=normalize(KEY+vec3(0.,0.,1.));float gloss=max(dot(n,h),0.);
if(uKind==2){float rim=pow(1.-face,1.7),shine=.5*pow(gloss,60.)+.12*pow(gloss,7.);float a=mix(uColour.a,.66,rim);vec3 c=mix(uColour.rgb*(.88+.16*sky),uColour.rgb*uColour.rgb*.62,rim);gl_FragColor=vec4(c*a+shine,min(1.,a+shine));return;}
vec3 base=uKind==1?texture2D(uScale,vec2(vV,.5)).rgb:uColour.rgb;float light=uKind==1?.60+.18*sky+.27*key+.08*side:.44+.22*sky+.44*key+.13*side;
gl_FragColor=vec4(base*light+vec3(uKind==1?.10:.22)*pow(gloss,uKind==1?26.:34.),1.);}`};
  const STROKE={vertex:`attribute vec3 aA;attribute vec3 aB;attribute vec3 aT;uniform mat3 uR;uniform vec3 uC;uniform vec4 uS;uniform vec2 uW;uniform float uWide;varying float vL;
void main(){vec3 a=uR*(aA-uC),b=uR*(aB-uC);vec2 p=vec2(uS.x+uS.z*a.x,uS.y-uS.z*a.y),q=vec2(uS.x+uS.z*b.x,uS.y-uS.z*b.y),d=q-p;float l=length(d);d=l>1e-4?d/l:vec2(1.,0.);vec2 at=mix(p,q,aT.x)+vec2(-d.y,d.x)*aT.y*uWide*.5+d*(2.*aT.x-1.)*uWide*.35;float z=mix(a.z,b.z,aT.x);vL=aT.z;
gl_Position=vec4(2.*at.x/uW.x-1.,1.-2.*at.y/uW.y,-z*uS.w-.0025,1.);}`,
    fragment:`precision mediump float;uniform vec4 uColour;uniform float uDash;varying float vL;void main(){if(uDash>0.&&fract(vL/(1.7*uDash))>.6)discard;gl_FragColor=vec4(uColour.rgb*uColour.a,uColour.a);}`};

  /* Two sheets that fill `stage`: the shapes, and above them the texts. frame(items, paint) draws both.
     An item is {parts, R (nine numbers, rows: right, up, towards the viewer), centre, scale (px per unit), x, y (px of the centre)}. */
  function layer(stage){
    if(typeof document==='undefined'||!stage)return null;
    const sheet=document.createElement('canvas'),hud=document.createElement('canvas');let gl=null;
    try{gl=sheet.getContext?.('webgl',{alpha:true,antialias:true,preserveDrawingBuffer:true});}catch(e){gl=null;}
    const pen=gl&&hud.getContext('2d');if(!gl||!pen)return null;
    let shade,stroke,blank,store=new Map(),last=null,scales=new Map();
    const program=({vertex,fragment},names,uniforms)=>{const p=gl.createProgram();for(const [type,text] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){const s=gl.createShader(type);gl.shaderSource(s,text);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)&&!gl.isContextLost())throw Error(gl.getShaderInfoLog(s));gl.attachShader(p,s);}
      names.forEach((n,i)=>gl.bindAttribLocation(p,i,n));gl.linkProgram(p);return {p,names,u:Object.fromEntries(uniforms.map(n=>[n,gl.getUniformLocation(p,n)]))};};
    const setUp=()=>{shade=program(SHADE,['aP','aN','aV'],['uR','uC','uS','uW','uKind','uColour','uScale']);stroke=program(STROKE,['aA','aB','aT'],['uR','uC','uS','uW','uWide','uColour','uDash']);for(let i=0;i<3;i++)gl.enableVertexAttribArray(i);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.polygonOffset(1,1);blank=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,blank);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.NEAREST);};
    try{setUp();}catch(e){return null;}
    const buffer=(kind,data)=>{const b=gl.createBuffer();gl.bindBuffer(kind,b);gl.bufferData(kind,data,gl.STATIC_DRAW);return b;};
    const stored=shape=>{let s=store.get(shape);if(!s){const list=shape.position?[[shape.position,3],[shape.normal,3],[shape.value,1]]:[[shape.from,3],[shape.to,3],[shape.corner,3]];s={list:list.map(([d,n])=>[buffer(gl.ARRAY_BUFFER,d),n]),index:buffer(gl.ELEMENT_ARRAY_BUFFER,shape.index),count:shape.index.length};store.set(shape,s);}return s;};
    /* The colours of a scale as one row of a picture. */
    const strip=list=>{const key=list.join();let t=scales.get(key);if(!t){t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,list.length,1,0,gl.RGB,gl.UNSIGNED_BYTE,new Uint8Array(list.flat()));for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.NEAREST],[gl.TEXTURE_MAG_FILTER,gl.NEAREST],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);if(scales.size>40){for(const o of scales.values())gl.deleteTexture(o);scales.clear();}scales.set(key,t);}return t;};
    const reach=item=>{let far=1e-9;for(const {shape} of item.parts){const p=shape.position||shape.from,lists=shape.position?[p]:[shape.from,shape.to];if(!shape.box){const lo=[1/0,1/0,1/0],hi=[-1/0,-1/0,-1/0];for(const q of lists)for(let i=0;i<q.length;i++){const k=i%3;if(q[i]<lo[k])lo[k]=q[i];if(q[i]>hi[k])hi[k]=q[i];}shape.box=[lo,hi];}const [lo,hi]=shape.box;far=Math.max(far,Math.hypot(...lo.map((v,k)=>Math.max(Math.abs(v-item.centre[k]),Math.abs(hi[k]-item.centre[k])))));}return far;};
    function pass(item,W,H,when){
      const {R}=item,columns=[R[0],R[3],R[6],R[1],R[4],R[7],R[2],R[5],R[8]],place=[item.x,item.y,item.scale,1/(1.02*reach(item))];
      for(const part of item.parts){
        if(!when(part))continue;const {shape}=part,q=shape.position?shade:stroke,s=stored(shape);gl.useProgram(q.p);gl.uniformMatrix3fv(q.u.uR,false,columns);gl.uniform3fv(q.u.uC,item.centre);gl.uniform4fv(q.u.uS,place);gl.uniform2f(q.u.uW,W,H);
        if(q===shade){gl.uniform1i(q.u.uKind,part.kind==='glass'?2:part.kind==='scale'?1:0);gl.uniform4fv(q.u.uColour,part.colour?.length===4?part.colour:[...(part.colour||STEEL),1]);if(part.kind==='scale'){gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,strip(part.scale));gl.uniform1i(q.u.uScale,0);}if(part.near)gl.disable(gl.POLYGON_OFFSET_FILL);else gl.enable(gl.POLYGON_OFFSET_FILL);}
        else{gl.uniform1f(q.u.uWide,part.width||1.2);gl.uniform1f(q.u.uDash,part.dash||0);gl.uniform4fv(q.u.uColour,part.colour?.length===4?part.colour:[...(part.colour||LINE),1]);gl.disable(gl.POLYGON_OFFSET_FILL);}
        s.list.forEach(([b,n],i)=>{gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.vertexAttribPointer(i,n,gl.FLOAT,false,0,0);});gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,s.index);gl.drawElements(gl.TRIANGLES,s.count,gl.UNSIGNED_SHORT,0);
      }
    }
    function frame(items,paint){
      last=[items,paint];const W=stage.clientWidth,H=stage.clientHeight;if(!W||!H)return;const k=Math.min(2,Math.max(1,globalThis.devicePixelRatio||1)),w=Math.round(W*k),h=Math.round(H*k);
      for(const c of [sheet,hud])if(c.width!==w||c.height!==h){c.width=w;c.height=h;}
      if(!gl.isContextLost()){
        const used=new Set(items.flatMap(v=>v.parts.map(p=>p.shape)));for(const [shape,s] of store)if(!used.has(shape)){for(const [b] of s.list)gl.deleteBuffer(b);gl.deleteBuffer(s.index);store.delete(shape);}
        gl.bindTexture(gl.TEXTURE_2D,blank);gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.depthMask(true);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        const glass=p=>p.kind==='glass',over=p=>!!p.over;
        gl.disable(gl.BLEND);for(const v of items)pass(v,W,H,p=>!glass(p)&&!over(p));
        gl.enable(gl.BLEND);gl.depthMask(false);for(const v of items)pass(v,W,H,glass);for(const v of items)pass(v,W,H,p=>!glass(p)&&over(p));gl.depthMask(true);
      }
      pen.setTransform(k,0,0,k,0,0);pen.clearRect(0,0,W,H);paint?.(pen,W,H);
    }
    sheet.addEventListener('webglcontextlost',e=>e.preventDefault());sheet.addEventListener('webglcontextrestored',()=>{store=new Map();scales=new Map();try{setUp();if(last)frame(...last);}catch(e){}});
    for(const c of [sheet,hud]){c.setAttribute('aria-hidden','true');c.className='sheet';}stage.prepend(sheet,hud);
    return {frame,again:()=>{if(last)frame(...last);},sheets:[sheet,hud]};
  }

  /* ---- texts in the picture ---- */
  const font=(pen,size,weight=400)=>{pen.font=weight+' '+size+'px '+FONT;};
  /* The lines of a text that is at most `most` px wide. */
  function broken(pen,text,most){const out=[];for(const w of String(text).split(' ')){const t=out.length?out.at(-1)+' '+w:w;if(out.length&&pen.measureText(t).width>most)out.push(w);else out[Math.max(0,out.length-1)]=t;}return out;}
  /* Title and the lines below it in the upper left corner; returns the height it takes. */
  function heading(pen,[title,...lines],most,x=14,y=12){pen.textAlign='left';pen.textBaseline='alphabetic';font(pen,14.5,650);pen.fillStyle=INK;for(const t of broken(pen,title,most)){pen.fillText(t,x,y+12);y+=19;}font(pen,12.5);pen.fillStyle=SOFT;for(const l of lines)for(const t of broken(pen,l,most)){pen.fillText(t,x,y+12);y+=17;}return y;}
  const plain=v=>String(Number(Number(v).toPrecision(4))).replace('-','−');
  /* The colour scale: upright at the right edge, or lying below the title in a narrow window. */
  function legend(pen,{title,range,scale,labels},W,H,top,lying){
    const n=scale.length,at=v=>(v-range.lo)/(range.hi-range.lo);font(pen,12,600);pen.fillStyle=INK;pen.strokeStyle='#38444f';pen.lineWidth=1;
    if(lying){const w=Math.min(260,W-28),x=14,y=top+18;pen.textAlign='left';pen.fillText(title,x,top+10);scale.forEach((c,i)=>{pen.fillStyle=`rgb(${c})`;pen.fillRect(x+w*i/n,y,w/n+.5,11);});pen.strokeRect(x+.5,y+.5,w-1,11);font(pen,11.5);pen.fillStyle=INK;const last=labels.at(-1),free=x+w-pen.measureText(plain(last)).width-7;let end=-99;for(const v of labels){const t=plain(v),l=pen.measureText(t).width,p=Math.max(x+l/2,Math.min(x+w-l/2,x+w*at(v)));if(p-l/2<end+7||v!==last&&p+l/2>free)continue;pen.textAlign='center';pen.fillText(t,p,y+24);end=p+l/2;}return y+28;}
    const h=Math.min(300,H-top-76),b=16;font(pen,11.5);const wide=Math.max(...labels.map(v=>pen.measureText(plain(v)).width)),x=W-22-wide-b-5,y=top+24;
    font(pen,12,600);pen.textAlign='right';pen.fillStyle=INK;pen.fillText(title,W-14,top+8);
    scale.forEach((c,i)=>{pen.fillStyle=`rgb(${c})`;pen.fillRect(x,y+h-h*(i+1)/n,b,h/n+.5);});pen.strokeRect(x+.5,y+.5,b-1,h-1);if(n<=20){pen.lineWidth=.6;pen.beginPath();for(let i=1;i<n;i++){pen.moveTo(x,y+h*i/n);pen.lineTo(x+b,y+h*i/n);}pen.stroke();pen.lineWidth=1;}
    font(pen,11.5);pen.fillStyle=INK;pen.textAlign='left';let end=1e9;for(const v of labels){const p=y+h-h*at(v);if(p>end-12)continue;pen.beginPath();pen.moveTo(x+b,p);pen.lineTo(x+b+4,p);pen.stroke();pen.fillText(plain(v),x+b+7,p+4);end=p;}
    return y+h;
  }
  /* Where the texts in the upper left corner end: title and lines of at most `most` px, and below them the lying colour scale if there is one. Measured on a sheet that nobody sees. */
  let gauge=null;const headroom=(title,most,scale,W)=>{gauge=gauge||document.createElement('canvas').getContext('2d');const y=heading(gauge,title,most);return scale?legend(gauge,scale,W,0,y+6,true):y;};
  /* The three axes, seen as the shape is seen; in a narrow sheet smaller and closer to the corner. Returns the box [left, top, right, bottom] that they need. */
  function triad(pen,R,x,y,names=['x','y','z'],l=27){
    if(pen.canvas.clientWidth<560){x-=10;y+=10;l=20;}
    const d=[0,1,2].map(k=>({k,x:R[k],y:R[3+k],z:R[6+k]})).sort((a,b)=>a.z-b.z);font(pen,12,650);pen.textAlign='center';
    for(const a of d){const u=a.x*l,v=-a.y*l,m=Math.hypot(u,v),c=AXES['xyz'.indexOf(names[a.k])];pen.strokeStyle=pen.fillStyle=c;pen.lineWidth=2;if(m>5){const e=[u/m,v/m];pen.beginPath();pen.moveTo(x,y);pen.lineTo(x+u-e[0]*6,y+v-e[1]*6);pen.stroke();pen.beginPath();pen.moveTo(x+u,y+v);pen.lineTo(x+u-e[0]*8-e[1]*3.6,y+v-e[1]*8+e[0]*3.6);pen.lineTo(x+u-e[0]*8+e[1]*3.6,y+v-e[1]*8-e[0]*3.6);pen.fill();pen.fillText(names[a.k],x+u+e[0]*9,y+v+e[1]*9+4);}else{pen.beginPath();pen.arc(x,y,4.5,0,7);pen.stroke();}}
    pen.fillStyle='#5c6b79';pen.beginPath();pen.arc(x,y,3.2,0,7);pen.fill();return [x-l-15,y-l-15,x+l+15,y+l+15];
  }
  /* A bar with a round length; x, y is its right end. The 0 is left out where the bar is too short for both numbers. Returns the width it takes. */
  function scaleBar(pen,scale,unit,x,y,most=120){
    const raw=most/scale,p=10**Math.floor(Math.log10(raw)),long=p*[5,2,1].find(k=>k*p<=raw),w=long*scale,x0=x-w;pen.lineWidth=1;pen.strokeStyle='#38444f';for(let i=0;i<4;i++){pen.fillStyle=i%2?'#ffffff':'#38444f';pen.fillRect(x0+w*i/4,y-5,w/4,5);}pen.strokeRect(x0+.5,y-4.5,w-1,4);
    font(pen,11.5);pen.fillStyle=INK;const t=plain(long)+' '+unit;pen.textAlign='right';pen.fillText(t,x+1,y-9);const l=pen.measureText(t).width;if(w-l>pen.measureText('0').width+6){pen.textAlign='left';pen.fillText('0',x0-1,y-9);}return Math.max(w,l);
  }
  /* A short text beside the point x, y of a sheet of the size W x H, on a light ground so that it can be read above a shape. It takes the first place, to the right, to the left, above
     (align 'right': only to the left), where it is inside the sheet and on none of the boxes in `taken`; without such a place it is left out. Returns its box or null. */
  function note(pen,{text,dx=8,dy=20,align='left'},x,y,W,H,taken=[]){
    font(pen,12,600);const w=pen.measureText(text).width;if(x<0||x>W||y<0||y>H)return null;
    for(const [s,t] of align==='right'?[[1,1]]:[[1,1],[-1,1],[-1,-1],[1,-1]]){
      const l=x+s*dx-((align==='right')===(s>0)?w:0),b=t>0?y+dy:y-dy+9;if(l<4||l+w>W-4||b<13||b>H-6||taken.some(v=>l-3<v[2]&&l+w+3>v[0]&&b-11<v[3]&&b+4>v[1]))continue;
      pen.fillStyle='rgba(255,255,255,.72)';pen.fillRect(l-3,b-11,w+6,15);pen.fillStyle=INK;pen.textAlign='left';pen.fillText(text,l,b);return [l-3,b-11,l+w+3,b+4];
    }
    return null;
  }

  /* Rows of the rotation for a view from the side turned by yaw and raised by pitch: x to the right, y up, z towards the viewer. */
  const turned=(yaw,pitch)=>{const a=Math.cos(yaw),b=Math.sin(yaw),c=Math.cos(pitch),d=Math.sin(pitch);return [a,0,b,d*b,c,-d*a,-c*b,d,c*a];};
  const project=(item,p)=>{const q=p.map((v,i)=>v-item.centre[i]),{R}=item;return [item.x+item.scale*(R[0]*q[0]+R[1]*q[1]+R[2]*q[2]),item.y-item.scale*(R[3]*q[0]+R[4]*q[1]+R[5]*q[2])];};
  function extent(parts,R,skip){let a=[1/0,1/0],b=[-1/0,-1/0];for(const part of parts){if(skip?.(part))continue;const {shape}=part;for(const p of shape.position?[shape.position]:[shape.from,shape.to])for(let i=0;i<p.length;i+=3){const u=R[0]*p[i]+R[1]*p[i+1]+R[2]*p[i+2],v=R[3]*p[i]+R[4]*p[i+1]+R[5]*p[i+2];if(u<a[0])a[0]=u;if(u>b[0])b[0]=u;if(v<a[1])a[1]=v;if(v>b[1])b[1]=v;}}return [a,b];}

  /* ---- the graphics window ---- */
  const POSES={iso:['3-D',-.62,.42],front:['Side',0,0],top:['Top',0,Math.PI/2],end:['Front',Math.PI/2,0]};
  function open(host,{file='cavitation-view.png'}={}){
    if(typeof document==='undefined'||!host)return null;
    const strip=document.createElement('div'),stage=document.createElement('div'),foot=document.createElement('div');strip.className='view-tools';stage.className='stage';foot.className='view-foot';
    const sheets=layer(stage);if(!sheets)return null;
    strip.innerHTML='<span class="group" role="group" aria-label="Direction of view">'+Object.entries(POSES).map(([k,[t]])=>`<button type="button" data-pose="${k}">${t}</button>`).join('')+'</span><span class="group" role="group" aria-label="Size of the picture"><button type="button" data-zoom="0.8" aria-label="Smaller">−</button><button type="button" data-zoom="0">Fit</button><button type="button" data-zoom="1.25" aria-label="Larger">+</button></span><label class="tick" data-for="colours"><input type="checkbox" checked>Pressure colours</label><label class="tick" data-for="cavity"><input type="checkbox" checked>Cavity</label><button type="button" class="save-view">Save picture</button>';
    stage.tabIndex=0;stage.setAttribute('role','img');host.replaceChildren(strip,stage,foot);host.hidden=false;
    let model=null,pose='iso',yaw=0,pitch=0,zoom=1,shift=[0,0],item=null,drag=null,fit=1,base=[0,0];const show={colours:true,cavity:true},visible=()=>model.parts.filter(p=>(show.cavity||!p.cavity)&&(p.kind!=='scale'||show.colours)&&(!p.instead||!show.colours));
    const lying=W=>W<560,scaled=()=>show.colours&&model.legend||null;
    /* The room for the shapes: below the texts, and above the axes in the lower left corner or beside them. The larger picture wins. */
    const rooms=(W,H)=>{const low=lying(W),top=headroom(model.title,low?W-28:W-150,low&&scaled(),W)+6,l=!low?28:model.notes?22:14,r=W-(low?14:scaled()?112:28),c=low?71:88;return [[l,top,r,H-c-9],[c+(model.notes?20:6),top,r,H-46]];};
    function fitted(){const W=stage.clientWidth,H=stage.clientHeight,R=turned(yaw,pitch),[a,b]=extent(visible(),R),size=([l,t,r,d])=>Math.min((r-l)/Math.max(b[0]-a[0],1e-9),(d-t)/Math.max(b[1]-a[1],1e-9)),[p,o]=rooms(W,H),[l,t,r,d]=size(o)>size(p)?o:p;fit=size([l,t,r,d]);const m=[(a[0]+b[0])/2,(a[1]+b[1])/2],c=model.centre,q=[R[0]*c[0]+R[1]*c[1]+R[2]*c[2],R[3]*c[0]+R[4]*c[1]+R[5]*c[2]];base=[(l+r)/2-fit*(m[0]-q[0]),(t+d)/2+fit*(m[1]-q[1]),(l+r)/2,(t+d)/2];}
    function paint(pen,W,H){
      const low=lying(W),y=heading(pen,model.title,low?W-28:W-150),end=scaled()?legend(pen,model.legend,W,H,low?y+6:14,low):0,taken=[triad(pen,item.R,46,H-46),[W-20-scaleBar(pen,item.scale,model.unit,W-16,H-14,Math.min(130,W*.3)),H-36,W,H],[0,0,low?W:360,low?Math.max(y,end):y],...(end&&!low?[[W-84,0,W,end+8]]:[])];
      for(const n of (model.notes||[]).slice().sort((a,b)=>(b.align==='right')-(a.align==='right')))if(!n.cavity||show.cavity){const box=note(pen,n,...project(item,n.at),W,H,taken);if(box)taken.push(box);}
    }
    function draw(){if(!model||!stage.clientWidth)return;item={parts:visible(),R:turned(yaw,pitch),centre:model.centre,scale:fit*zoom,x:base[2]+(base[0]-base[2])*zoom+shift[0],y:base[3]+(base[1]-base[3])*zoom+shift[1]};sheets.frame([item],paint);for(const b of strip.querySelectorAll('[data-pose]'))b.setAttribute('aria-pressed',String(b.dataset.pose===pose));}
    function look(name){const p=(model?.poses||{})[name]||POSES[name].slice(1);pose=name;[yaw,pitch]=p;zoom=1;shift=[0,0];if(model&&stage.clientWidth){fitted();draw();}}
    strip.onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.pose)look(b.dataset.pose);else if(b.dataset.zoom){const k=Number(b.dataset.zoom);if(k)zoom=Math.max(.2,Math.min(40,zoom*k));else{zoom=1;shift=[0,0];fitted();}draw();}else save();};
    for(const box of strip.querySelectorAll('.tick'))box.firstChild.onchange=e=>{show[box.dataset.for]=e.target.checked;fitted();draw();};
    function save(){
      const [a,b]=sheets.sheets,out=document.createElement('canvas'),pen=out.getContext('2d');out.width=a.width;out.height=a.height;const g=pen.createLinearGradient(0,0,0,out.height);g.addColorStop(0,'#d5dee9');g.addColorStop(.5,'#e6ebf1');g.addColorStop(1,'#fafbfc');pen.fillStyle=g;pen.fillRect(0,0,out.width,out.height);pen.drawImage(a,0,0);pen.drawImage(b,0,0);
      out.toBlob(v=>{if(!v)return;const l=document.createElement('a'),u=URL.createObjectURL(v);l.href=u;l.download=file;l.click();setTimeout(()=>URL.revokeObjectURL(u),2000);},'image/png');
    }
    stage.onpointerdown=e=>{if(!model||e.button>2)return;drag={x:e.clientX,y:e.clientY,yaw,pitch,shift:shift.slice(),move:e.button===1||e.button===2||e.shiftKey};stage.setPointerCapture?.(e.pointerId);};
    stage.onpointermove=e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.move&&Math.abs(dx)+Math.abs(dy)<3&&pose)return;if(drag.move)shift=[drag.shift[0]+dx,drag.shift[1]+dy];else{pose='';yaw=drag.yaw+dx*.008;pitch=Math.max(-1.57,Math.min(1.57,drag.pitch+dy*.008));}draw();};
    stage.onpointerup=stage.onpointercancel=()=>{drag=null;};stage.oncontextmenu=e=>e.preventDefault();stage.ondblclick=()=>look('iso');
    stage.addEventListener('wheel',e=>{if(!e.ctrlKey&&document.activeElement!==stage)return;e.preventDefault();zoom=Math.max(.2,Math.min(40,zoom*Math.exp(-e.deltaY*.0012)));draw();},{passive:false});
    stage.onkeydown=e=>{const k={ArrowLeft:[-.09,0],ArrowRight:[.09,0],ArrowUp:[0,-.09],ArrowDown:[0,.09]}[e.key];if(k){pose='';yaw+=k[0];pitch=Math.max(-1.57,Math.min(1.57,pitch+k[1]));}else if(e.key==='+'||e.key==='=')zoom=Math.min(40,zoom*1.15);else if(e.key==='-')zoom=Math.max(.2,zoom/1.15);else if(e.key==='0'||e.key==='Home')return look('iso');else return;e.preventDefault();draw();};
    if(typeof ResizeObserver==='function')new ResizeObserver(()=>{if(model){fitted();draw();}}).observe(stage);
    return {
      /* model: {parts, centre, title:[...], legend, unit, notes, foot, label, poses} */
      show(next){const first=!model;model=next;for(const [k,has] of [['colours',next.parts.some(p=>p.kind==='scale')],['cavity',next.parts.some(p=>p.cavity)]])strip.querySelector(`[data-for="${k}"]`).hidden=!has;stage.setAttribute('aria-label',next.label);foot.replaceChildren(...(next.foot||[]).map(t=>{const s=document.createElement('span');s.textContent=t;return s;}));host.hidden=false;if(first||pose)look(pose||'iso');else{fitted();draw();}},
      hide(){host.hidden=true;model=null;},draw,look
    };
  }
  return {STEEL,DARK,CUT,GLASS,REJECTED,LINE,CAVITY,BROWN,colour,ticks,bands,extrude,revolve,flat,stream,stations,line,ring,layer,open,heading,legend,headroom,triad,scaleBar,note,font,broken,plain,turned,project,extent};
});
