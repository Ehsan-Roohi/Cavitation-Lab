'use strict';
const $=id=>document.getElementById(id),numbers=['radius','length','panels','speed','density','ambientPressure','vapourPressure'],controls=[...numbers,'geometry','cavityMode'];
let result=null,kept=null,curves=null,worker=null,yaw=-.55,pitch=.40,drag=null;
const num=v=>Number(v).toPrecision(5),short=v=>String(Number(Number(v).toPrecision(4))),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const CP_NOTE=' Cp depends on the body shape only. A change of vapour pressure, ambient pressure or speed changes σ, the pressures, the liquid speed and the area below vapour pressure, not Cp.';
/* Every quantity on the surface follows from Cp and the operating condition. Its value at Cp = -sigma belongs to vapour pressure. */
const dynamic=r=>.5*r.inputs.density*r.inputs.speed**2,sigmaOf=r=>r.inception.cavitationNumber,ratioOf=r=>r.inputs.length/(2*r.inputs.radius);
/* Measured drag at the sigma of a solved case, and the kinematic viscosity of water at 20 °C (m²/s) for the Reynolds number next to it. */
const measured=r=>r.cavity?MeasuredError.dragAt(ratioOf(r),sigmaOf(r)):null,WATER=1.004e-6;
const QUANTITIES={
 cp:{label:'Cp',title:'Pressure coefficient Cp',unit:'',signed:true,negativeUp:true,of:cp=>cp},
 cpSigma:{label:'Cp + σ',title:'Cp + σ, zero at vapour pressure',unit:'',signed:true,negativeUp:true,of:(cp,r)=>cp+sigmaOf(r)},
 pressure:{label:'p',title:'Absolute pressure p',unit:'kPa',of:(cp,r)=>(r.inputs.ambientPressure+cp*dynamic(r))/1000},
 gauge:{label:'p − p∞',title:'Pressure relative to the free stream p − p∞',unit:'kPa',signed:true,of:(cp,r)=>cp*dynamic(r)/1000},
 margin:{label:'p − pᵥ',title:'Pressure above vapour pressure p − pᵥ',unit:'kPa',signed:true,of:(cp,r)=>(r.inputs.ambientPressure-r.inputs.vapourPressure+cp*dynamic(r))/1000},
 speed:{label:'|V|',title:'Liquid speed on the surface |V|',unit:'m/s',floor:0,of:(cp,r)=>r.inputs.speed*Math.sqrt(Math.max(0,1-cp))}
};
/* Curves against sigma for one body: ratios to the size of the body. a = length/diameter, radius 1. */
const SWEEP={
 length:{title:'Cavity length / body length',of:(v,a)=>v.length/(2*a)},
 diameter:{title:'Largest cavity diameter / body diameter',of:v=>v.maximumRadius},
 volume:{title:'Cavity volume / body volume',of:(v,a)=>v.volume/(4*Math.PI*a/3)},
 drag:{title:'Drag coefficient C_D',of:v=>v.dragCoefficient},
 detachment:{title:'Start of the cavity: distance from the front / body length',axis:'Distance from the front / body length',of:(v,a)=>(v.detachmentX+a)/(2*a)},
 pressure:{title:'Pressure coefficient Cp along the body for several σ'}
};
const quantity=()=>QUANTITIES[$('quantity').value],withUnit=(v,q)=>short(v)+(q.unit?' '+q.unit:''),shown=()=>kept&&result?[result,kept]:result?[result]:[];
/* Round tick values inside [lo, hi], about n of them. */
function ticks(lo,hi,n=6){const raw=(hi-lo)/n,p=10**Math.floor(Math.log10(raw)),step=p*[1,2,2.5,5,10].find(k=>k*p>=raw*.999),out=[];for(let k=Math.ceil(lo/step-1e-9);k*step<=hi+1e-9*step;k++)out.push(Number((k*step).toPrecision(10)));return out;}
const caseName=r=>`${r.cavity?'with cavity':'fully wetted'}, U = ${short(r.inputs.speed)} m/s, σ = ${short(sigmaOf(r))}`;
function status(message,state='ready'){$('status').textContent=message;$('status').dataset.state=state;}
function error(message){status(message,'error');$('errorMessage').textContent=message;if(!$('errorDialog').open)$('errorDialog').showModal();}
function shapeControl(){const sphere=$('geometry').value==='sphere',cavity=$('cavityMode').value==='developed';if(sphere)$('length').value=2*Number($('radius').value);$('length').disabled=sphere||$('solve').disabled;$('panelsRow').hidden=cavity;$('cavityNote').hidden=!cavity;$('wetNote').hidden=cavity;}
function busy(value){$('solve').disabled=$('sweepRun').disabled=value;$('cancel').disabled=!value;for(const k of [...controls,'open'])$(k).disabled=value;shapeControl();}
function invalidate(){result=null;MeasuredError.show($('measuredError'),null);for(const k of ['metrics','body3d','diagnostics','shape'])$(k).replaceChildren();$('profile').firstElementChild.replaceChildren();$('profile').lastElementChild.textContent=NO_PROFILE;$('shapeFigure').hidden=$('comparison').hidden=true;arrange();$('probe').textContent='Solve, then click a surface band to read its values.';for(const k of ['csv','svg','keep','shapeCsv'])$(k).disabled=true;shapeControl();showSigma();if(curves&&Math.abs(curves.ratio-Number($('length').value)/(2*Number($('radius').value)))>1e-9)curves=null;drawSweep();drawBody();status('Inputs changed. Solve again.');}
/* The cavitation number of the present inputs, before anything is solved. */
function showSigma(){const v=Object.fromEntries(['speed','density','ambientPressure','vapourPressure'].map(k=>[k,Number($(k).value)])),s=2*(v.ambientPressure-v.vapourPressure)/(v.density*v.speed**2);$('sigmaNow').textContent=Number.isFinite(s)&&s>0?'Cavitation number σ = '+num(s):'';}
function validate(o){
 if(!['sphere','prolate'].includes(o.geometry))throw Error('Choose a sphere or prolate spheroid.');
 for(const k of numbers)if(!Number.isFinite(o[k]))throw Error('Every input must be a finite number.');
 if(o.radius<=0||o.length<=0||o.speed<=0||o.density<=0||o.vapourPressure<0||o.ambientPressure<=o.vapourPressure)throw Error('Use positive dimensions, density and speed, and absolute ambient pressure above vapour pressure.');
 if(!Number.isInteger(o.panels)||o.panels<16||o.panels>512)throw Error('Use 16–512 meridional panels.');
 if(o.geometry==='prolate'&&o.length<2*o.radius)throw Error('A prolate spheroid must be at least as long as its diameter.');
 if((o.yawDeg??0)!==0||(o.incidenceDeg??0)!==0)throw Error('Axisymmetric flow requires zero incidence and yaw.');
 if(o.cavityMode&&!['fully-wetted','developed'].includes(o.cavityMode))throw Error('Choose fully wetted flow or a developed cavity.');
 return o;
}
const inputs=()=>validate({geometry:$('geometry').value,cavityMode:$('cavityMode').value,...Object.fromEntries(numbers.map(k=>[k,Number($(k).value)]))});
function download(name,text,type){const a=document.createElement('a'),u=URL.createObjectURL(new Blob([text],{type}));a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);}
/* Blue is low, red is high. Quantities with a sign have green at zero, the others in the middle of the range (view3d.js). */
const colour=(v,range)=>'rgb('+View3D.colour(v,range).join(',')+')';
function automaticRange(){const q=quantity(),all=shown().flatMap(r=>r.surface.map(v=>q.of(v.cp,r)));const lo=Math.min(...all),hi=Math.max(...all),zero=v=>Math.abs(v)<1e-9*Math.max(-lo,hi)?0:v;return {lo:zero(lo),hi:zero(hi),signed:!!q.signed};}      // inside a cavity p − pᵥ is zero but for roundoff
/* Range of the colours: that of all cases on the screen, or the two numbers of the user. */
function colourRange(){
 const auto=automaticRange();if($('range').value!=='fixed')return auto;
 const lo=Number($('rangeMin').value),hi=Number($('rangeMax').value);return $('rangeMin').value!==''&&$('rangeMax').value!==''&&hi>lo?{lo,hi,signed:auto.signed,fixed:true}:auto;
}
function fillRange(){const a=automaticRange();if(Number.isFinite(a.lo)){$('rangeMin').value=short(a.lo);$('rangeMax').value=short(a.hi);}}
/* The whole surface of a cavity: the part at vapour pressure and its end. */
const surfaceOf=c=>[...c.shape,...c.closure.slice(1)];
/* What the 3-D view shows of a case: the body, and the cavity up to `limit` body lengths behind the front. */
function drawnPart(r,limit){
 const body=r.nodes,lo=body[0].x,length=body[body.length-1].x-lo;if(!r.cavity)return {body,cavity:null,lo,hi:lo+length};
 const all=surfaceOf(r.cavity),cavity=all.filter(p=>p.x<=lo+limit*length);return {body,cavity,lo,hi:Math.max(lo+length,...cavity.map(p=>p.x)),cut:cavity.length<all.length};
}
const rotated=(part,x,y,z)=>{x-=(part.lo+part.hi)/2;const a=Math.cos(yaw)*x-Math.sin(yaw)*y,b=Math.sin(yaw)*x+Math.cos(yaw)*y;return [a,Math.cos(pitch)*z-Math.sin(pitch)*b,Math.sin(pitch)*z+Math.cos(pitch)*b];};
const ringPoints=(part,p,n)=>Array.from({length:n},(_,k)=>rotated(part,p.x,p.r*Math.cos(2*Math.PI*k/n),p.r*Math.sin(2*Math.PI*k/n)));
function fit(part,w,h){const all=[...part.body,...(part.cavity||[])].flatMap(p=>ringPoints(part,p,24));return Math.min(w/(2*Math.max(...all.map(v=>Math.abs(v[0])))||1),h/(2*Math.max(...all.map(v=>Math.abs(v[1])))||1));}
function outline(points){                                      // convex hull; a cavity bends inwards only at its end, where the body or the cavity itself hides it
 const p=points.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]),turn=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]),half=list=>{const h=[];for(const v of list){while(h.length>1&&turn(h[h.length-2],h[h.length-1],v)<=0)h.pop();h.push(v);}h.pop();return h;};
 return [...half(p),...half(p.reverse())];
}
function bodyBands(r,which,cx,cy,part,scale,range){
 const N=r.surface.length,nodes=part.body,az=24,q=quantity(),at=v=>(cx+scale*v[0]).toFixed(2)+','+(cy-scale*v[1]).toFixed(2),items=[],rings=nodes.map(p=>ringPoints(part,p,az));let back='';
 const low=i=>i>=0&&i<N&&(r.cavity?r.surface[i].inCavity:r.surface[i].cp<-sigmaOf(r)),edge=(a,b)=>`<path class="edge" d="M${at(a)}L${at(b)}" stroke="#000" stroke-width="2.6" stroke-linecap="round"/>`;
 for(let i=0;i<N;i++){
  const c=colour(q.of(r.surface[i].cp,r),range),here=low(i),first=here!==low(i-1),last=here!==low(i+1);
  for(let k=0;k<az;k++){const j=(k+1)%az,p=[rings[i][k],rings[i+1][k],rings[i+1][j],rings[i][j]];items.push({z:(p[0][2]+p[1][2]+p[2][2]+p[3][2])/4,s:`<polygon data-case="${which}" data-band="${i}" points="${p.map(at).join(' ')}" fill="${c}" stroke="${$('wire').checked?'#253c50':c}" stroke-width=".55"/>`+(first?edge(p[0],p[3]):'')+(last?edge(p[1],p[2]):'')});}
 }
 if(part.cavity){                                             // its outline behind everything, and rings that pass in front of or behind the body
  const c=part.cavity,along=[0];for(let k=1;k<c.length;k++)along.push(along[k-1]+Math.hypot(c[k].x-c[k-1].x,c[k].r-c[k-1].r));const point=s=>{let k=1;while(k<c.length-1&&along[k]<s)k++;const a=c[k-1],b=c[k],t=(s-along[k-1])/(along[k]-along[k-1]);return {x:a.x+(b.x-a.x)*t,r:a.r+(b.r-a.r)*t};};
  back=`<polygon class="cavity" points="${outline(c.flatMap(p=>ringPoints(part,p,48))).map(at).join(' ')}" fill="#d3e6f8" stroke="#2f7fc4" stroke-width="1.3" pointer-events="none"/>`;
  for(let i=1;i<=12;i++){const p=i===12?c[c.length-1]:point(along[c.length-1]*i/12),ring=ringPoints(part,p,48);if(p.r>0)for(let k=0;k<48;k+=2){const a=ring[k],b=ring[k+1],d=ring[(k+2)%48];items.push({z:b[2],s:`<path d="M${at(a)}L${at(b)}L${at(d)}" fill="none" stroke="#2f7fc4" stroke-width="${i===12?1.6:.8}" stroke-opacity=".75" pointer-events="none"/>`});}}
 }
 return back+items.sort((a,b)=>a.z-b.z).map(v=>v.s).join('');
}
/* Drawings are 900 units wide, or less in a narrow window (figure-fit.js). Title, legend and notes then take more lines, and two cases stand one below the other. */
const FULL=900,SANS="'Segoe UI',system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif",broken=(W,text,most,size,weight)=>W===FULL?[text]:FigureFit.lines(text,most,size,SANS,weight),wide=(texts,size)=>Math.max(...texts.map(t=>FigureFit.measure(String(t),size,SANS)));
/* Each drawing has its own place; two charts stand side by side where there is room, and the curves against sigma take a row of their own next to two others. */
const NO_PROFILE=$('profile').lastElementChild.textContent,room=e=>{const s=getComputedStyle(e);return e.clientWidth-(parseFloat(s.paddingLeft)||0)-(parseFloat(s.paddingRight)||0);},place=e=>FigureFit.width(room(e),FULL,13),PLACES=[$('body3d'),$('profile').firstElementChild,$('shape'),$('sweep')],arrange=()=>$('shapeFigure').parentElement.classList.toggle('three',!$('shapeFigure').hidden);
const heading=(lines,y)=>lines.map((t,i)=>`<text x="20" y="${y+22*i}" font-size="17" font-weight="600">${esc(t)}</text>`).join('');
/* Legend of a narrow drawing: places {x, y, lines} of the entries from the height y on, side by side where they fit, and the height of the next row. */
function legendPlaces(texts,W,y){let x=22,next=y;const at=texts.map(t=>{const lines=FigureFit.lines(t,W-68,14,SANS),w=36+wide(lines,14);if(x>22&&x+w>W-10){x=22;y=next;}const p={x,y,lines};next=Math.max(next,y+22+17*(lines.length-1));x+=w+20;return p;});return {at,next};}
const entry=({x,y,lines},c,width,dash,gap=35)=>`<path d="M${x} ${y}h28" stroke="${c}" stroke-width="${width}"${dash===null?'':` stroke-dasharray="${dash}"`}/>`+lines.map((t,i)=>`<text x="${x+gap}" y="${y+5+17*i}" font-size="14">${esc(t)}</text>`).join('');
/* What stands where in the picture of the body. In a narrow window the colours come first, then the bodies one below the other. */
function bodyLayout(W){
 const full=W===FULL,cases=shown(),q=quantity(),range=colourRange(),two=cases.length>1,parts=cases.map(r=>drawnPart(r,two?5:9)),box=full?two?[370,262]:[690,275]:[W-40,two?180:275],scale=Math.min(...parts.map(p=>fit(p,...box)));
 const title=q.title+(q.unit?' ('+q.unit+')':'')+(two?'':result.cavity?' · developed cavity':' · fully wetted flow'),head=broken(W,title,W-40,17,'600'),names=two?['Current: '+caseName(result),'Kept: '+caseName(kept)].map(t=>broken(W,t,W-40,15)):[[]];
 const notes=[];if(cases.some(r=>!r.cavity))notes.push('Between the black lines'+(two&&cases.some(r=>r.cavity)?' (wetted case)':'')+': below vapour pressure');if(cases.some(r=>r.cavity)){const on=cases.filter(r=>r.cavity).map(r=>r.cavity.onBody);notes.push('Light blue: cavity'+(parts.some(p=>p.cut)?', only its first part is drawn':'')+(on.every(v=>v)?'. Black lines: its start and its end':'. Black line: its start'+(on.some(v=>v)?', and its end where that is on the body':'')));}notes.push('Drag to rotate, click to read.');
 const [bx,by]=full?[650,365]:[20,38+22*head.length];let y=Math.max(by+46,142);const start=y,spots=full?two?[{x:215,y:212,name:56},{x:605,y:212,name:56}]:[{x:W/2,y:205}]:names.map(lines=>{const name=y+12,top=lines.length?name+19*(lines.length-1)+8:y;y=top+box[1]+6;return {x:W/2,y:top+box[1]/2,name};});
 const text=notes.flatMap(t=>FigureFit.lines(t,full?600:W-40,13,SANS)),first=full?420-18*(text.length-1):y+20,H=full?430:Math.max(first+18*(text.length-1)+12,y+94);return {full,cases,q,range,two,parts,scale,title,head,names,spots,bx,by,text,first,H,top:full?43:start};
}
function bodySvg(W){
 if(!result)return '';const {cases,q,range,two,parts,scale,head,names,spots,bx,by,text,first,H}=bodyLayout(W),at=v=>bx+210*(v-range.lo)/(range.hi-range.lo||1);
 let s=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(q.title)} on the surface of the body, ${two?'two cases':esc(caseName(result))}"><rect class="paper" width="100%" height="100%" fill="white"/><g font-family="${SANS}" fill="#172536">${heading(head,28)}`;
 names.forEach((lines,k)=>lines.forEach((t,i)=>{s+=`<text x="${spots[k].x}" y="${spots[k].name+19*i}" text-anchor="middle" font-size="15">${esc(t)}</text>`;}));
 s+='</g>'+cases.map((r,k)=>bodyBands(r,k,spots[k].x,spots[k].y,parts[k],scale,range)).join('');
 for(let i=0;i<60;i++)s+=`<rect x="${bx+i*3.5}" y="${by+6}" width="3.7" height="13" fill="${colour(range.lo+(range.hi-range.lo)*(i+.5)/60,range)}"/>`;
 s+=`<g font-family="${SANS}" font-size="13" fill="#172536"><text x="${bx}" y="${by}">${esc(q.label)}${q.unit?' ('+q.unit+')':''}${range.fixed?', fixed range':''}</text>`;
 const marks=[[range.lo,'start'],[range.hi,'end']];if(range.signed&&range.lo<0&&range.hi>0&&at(0)>bx+55&&at(0)<bx+155)marks.push([0,'middle']);
 for(const [v,anchor]of marks)s+=`<path d="M${at(v)} ${by+19}v5" stroke="#172536"/><text x="${at(v)}" y="${by+37}" text-anchor="${anchor}">${short(v)}</text>`;
 return s+text.map((t,i)=>`<text x="20" y="${first+18*i}">${t}</text>`).join('')+'</g></svg>';
}
/* ---- The same picture with light and depth, where the browser has WebGL (view3d.js). The drawing keeps its place unseen: a click reads its bands, and it is what is saved. ---- */
const V=View3D,stage=$('body3d').parentElement,sheets=V.layer(stage),solids=new WeakMap(),SMOOTH=128;stage.classList.toggle('solid',Boolean(sheets));
const shades=range=>Array.from({length:SMOOTH},(_,i)=>V.colour(range.lo+(i+.5)/SMOOTH*(range.hi-range.lo),range)),bodyName=v=>(v.geometry==='sphere'?'Sphere':'Prolate spheroid')+', R = '+short(v.radius)+' m'+(v.geometry==='sphere'?'':', L = '+short(v.length)+' m');
/* Body with the colours of its bands, black lines as in the drawing, and the cavity. Kept until something else than the direction of view changes. */
function solid(r,part,range){
 const wire=$('wire').checked,key=[$('quantity').value,range.lo,range.hi,wire,part.hi].join();if(solids.get(r)?.key===key)return solids.get(r).parts;
 const q=quantity(),N=r.surface.length,low=i=>i>=0&&i<N&&(r.cavity?r.surface[i].inCavity:r.surface[i].cp<-sigmaOf(r)),flat=a=>a.map(p=>[p.x,p.r]),ring=(p,colour,width,more)=>({shape:V.line(V.ring(p[0],p[1]),{closed:true}),colour,width,...more});
 const parts=[{shape:V.revolve(flat(part.body),{values:r.surface.map(v=>Math.max(.001,Math.min(.999,(q.of(v.cp,r)-range.lo)/(range.hi-range.lo||1))))}),kind:'scale',scale:shades(range)}];
 flat(part.body).forEach((p,i)=>{if(p[1]<=0)return;if(low(i)!==low(i-1))parts.push(ring(p,[0,0,0],2.6));else if(wire)parts.push(ring(p,[.06,.1,.14,.3],.8,{over:true}));});
 if(part.cavity?.length>1){const c=flat(part.cavity),end=c.at(-1);parts.push({shape:V.revolve(c),kind:'glass',colour:V.GLASS},...V.stations(c,11).map(p=>ring(p,[...V.CAVITY,.34],1,{over:true})));if(end[1]>0)parts.push(ring(end,V.CAVITY,1.6,{over:true}));}
 solids.set(r,{key,parts});return parts;
}
const seen=()=>{const a=Math.cos(yaw),b=Math.sin(yaw),c=Math.cos(pitch),d=Math.sin(pitch);return [a,-b,0,-d*b,-d*a,c,c*b,c*a,d];},upstream=(front,u)=>{const long=Math.min(96,.1*stage.clientWidth)*u;return V.stream([front-.16*long,0,0],[1,0,0],long,[0,0,.3*long]);};      // rows of rotated(); u is the length of one pixel
function corner(pen,item,W,H){V.triad(pen,item.R,46,H-46,['x','z','y']);V.scaleBar(pen,item.scale,'m',W-16,H-14,Math.min(130,W*.3));}
function drawSolid(){
 if(!sheets||!stage.clientWidth)return;const R=seen();
 if(!result){                                                  // the input body, before anything is solved
  const o=Object.fromEntries(['radius','length'].map(k=>[k,Number($(k).value)])),n=96,H=stage.clientHeight,W=stage.clientWidth;if(!(o.radius>0&&o.length>0)){sheets.frame([],null);return;}
  $('body3d').style.paddingTop='';const body=Array.from({length:n+1},(_,i)=>({x:-o.length/2*Math.cos(Math.PI*i/n),r:i%n?o.radius*Math.sin(Math.PI*i/n):0})),part={body,lo:-o.length/2,hi:o.length/2},scale=fit(part,W<560?W-60:W-260,H-150);
  const item={parts:[{shape:V.revolve(body.map(p=>[p.x,p.r])),colour:V.STEEL},...(W<560?[]:upstream(part.lo,1/scale))],R,centre:[0,0,0],scale,x:W/2,y:H/2};
  sheets.frame([item],(pen,W,H)=>{V.heading(pen,['Input geometry',bodyName({geometry:$('geometry').value,...o}),'No flow has been calculated.'],W-28);corner(pen,item,W,H);});return;
 }
 const box=$('body3d'),W=place(box),L=bodyLayout(W),k=box.clientWidth/W,left=box.offsetLeft,one=!L.two&&L.full,most=stage.clientWidth-(L.full?170:28);
 const lines=L.two?[L.title]:[L.title,bodyName({geometry:result.geometry,...result.inputs}),`U = ${short(result.inputs.speed)} m/s · σ = ${short(sigmaOf(result))}`];if(L.parts.some(p=>p.cut))lines.push('Only the first part of the cavity is drawn.');
 const {lo,hi}=L.range,gap=.07*(hi-lo),scale={title:L.q.label+(L.q.unit?' ('+L.q.unit+')':'')+(L.range.fixed?', fixed range':''),range:L.range,scale:shades(L.range),labels:[lo,...V.ticks(lo,hi,7).filter(v=>v>lo+gap&&v<hi-gap),hi]};
 /* The texts keep their size where the drawing is made smaller. Drawing and picture then move down together, so that no body lies under a text. */
 const down=one?0:Math.max(0,Math.ceil(V.headroom(lines,most,!L.full&&scale,stage.clientWidth)+6-k*L.top));box.style.paddingTop=down?down+'px':'';
 const items=L.cases.map((r,i)=>{const p=L.parts[i],scale=k*L.scale;return {parts:[...solid(r,p,L.range),...(one?upstream(p.lo,1/scale):[])],R,centre:[(p.lo+p.hi)/2,0,0],scale,x:left+k*L.spots[i].x,y:down+k*L.spots[i].y};});
 sheets.frame(items,(pen,w,h)=>{
  const y=V.heading(pen,lines,most);V.legend(pen,scale,w,h,L.full?14:y+6,!L.full);
  L.names.forEach((t,i)=>t.forEach((v,j)=>{V.font(pen,12.5,600);pen.fillStyle='#1e2a35';pen.textAlign='center';pen.fillText(v,left+k*L.spots[i].x,down+k*(L.spots[i].name+19*j));}));corner(pen,items[0],w,h);
 });
}
function drawBody(){$('body3d').innerHTML=result?bodySvg(place($('body3d'))):'';drawSolid();}
if(sheets&&typeof ResizeObserver==='function')new ResizeObserver(()=>requestAnimationFrame(drawSolid)).observe(stage);
/* Axes and grid of a plot with the box m inside W x H. */
function axes(W,H,m,xs,ys,X,Y,xLabel,yLabel){
 let s='';for(const x of xs)s+=`<path d="M${X(x).toFixed(2)} ${m.t}V${H-m.b}" stroke="#e2e8ef"/><text x="${X(x).toFixed(2)}" y="${H-m.b+23}" text-anchor="middle" font-size="13">${x}</text>`;
 for(const y of ys)s+=`<path d="M${m.l} ${Y(y).toFixed(2)}H${W-m.r}" stroke="#e2e8ef"/><text x="${m.l-9}" y="${(Y(y)+5).toFixed(2)}" text-anchor="end" font-size="13">${y}</text>`;
 return s+`<path d="M${m.l} ${m.t}V${H-m.b}H${W-m.r}" fill="none" stroke="#8494a3"/><text x="${(m.l+W-m.r)/2}" y="${H-12}" text-anchor="middle" font-size="15">${esc(xLabel)}</text><text transform="translate(${W===FULL?22:15} ${(m.t+H-m.b)/2}) rotate(-90)" text-anchor="middle" font-size="15">${esc(yLabel)}</text>`;
}
/* In a narrow drawing: the left margin that the numbers of the axis need, and as many numbers below the plot as fit. */
const margin=ys=>33+Math.ceil(wide(ys,13)),along=(lo,hi,w,most)=>{for(let n=most;n>2;n--){const t=ticks(lo,hi,n);if(wide(t,13)+12<=(t[1]-t[0])/(hi-lo)*w)return t;}return ticks(lo,hi,2);};
function profileSvg(W){
 if(!result)return '';const full=W===FULL,cases=shown(),q=quantity(),two=cases.length>1,m={l:90,r:25,t:92,b:58},of=(r,key)=>r.surface.filter(v=>Number.isFinite(v[key])).map(v=>[v.x,q.of(v[key],r)]);
 const lines=cases.map((r,i)=>({points:of(r,'cp'),c:i?'#b24d15':'#075eb7',dash:'',level:q===QUANTITIES.margin||q===QUANTITIES.cpSigma?0:q.of(-sigmaOf(r),r)}));if(!two)lines.push({points:of(result,'referenceCp'),c:'#44525f',dash:'6 4'});
 const all=lines.flatMap(l=>l.points),xs=cases.flatMap(r=>r.nodes.map(v=>v.x)),curve=all.map(v=>v[1]),lo=Math.min(...curve),hi=Math.max(...curve),reach=.6*(hi-lo);
 for(const l of lines)l.near=l.level>=lo-reach&&l.level<=hi+reach;
 const ys=[...curve,...lines.filter(l=>l.near).map(l=>l.level)],xmin=Math.min(...xs),xmax=Math.max(...xs),ylo=Math.min(...ys),yhi=Math.max(...ys),pad=(yhi-ylo)*.08||.1,bottom=q.floor===undefined?ylo-pad:Math.max(q.floor,ylo-pad),span=yhi+pad-bottom;
 const legend=two?[['#075eb7','','Current: '+caseName(result)],['#b24d15','','Kept: '+caseName(kept)]]:result.cavity?[['#075eb7','','With the cavity'],['#44525f','6 4','Fully wetted flow, exact']]:[['#075eb7','','This solver'],['#44525f','6 4','Exact fully wetted solution']];
 const vapour=lines.filter(l=>l.level!==undefined),same=!two||vapour[0].level===vapour[1].level,level=(same?[vapour[0]]:vapour).map(l=>withUnit(l.level,q)+(l.near?'':' (off scale)')).join(' and '),own=[...new Set(cases.map(r=>short(r.inputs.vapourPressure/1000)))].join(' and ')+' kPa',limit=q===QUANTITIES.pressure?`Vapour pressure: pᵥ = ${level}`:`Vapour pressure (pᵥ = ${own}): ${q.label} = ${level}`;      // with its own value, so that "p − pᵥ = 0" is not read as a vapour pressure of zero
 const head=broken(W,q.title+' along the body axis',W-40,17,'600'),spots=full?{at:[...legend.map((l,i)=>({x:22+i*(two?430:200),y:47,lines:[l[2]]})),{x:22,y:71,lines:[limit]}]}:legendPlaces([...legend.map(l=>l[2]),limit],W,25+22*head.length),yt=ticks(bottom,bottom+span,5);if(!full){m.t=spots.next;m.l=margin(yt);}
 const H=m.t+260+m.b,X=x=>m.l+(x-xmin)/(xmax-xmin)*(W-m.l-m.r),Y=y=>{const t=(y-bottom)/span;return m.t+(q.negativeUp?t:1-t)*(H-m.t-m.b);};
 let s=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(q.title)} along the body axis"><rect width="100%" height="100%" fill="white"/><g font-family="${SANS}" fill="#172536">${heading(head,25)}`;
 s+=legend.map(([c,d],i)=>entry(spots.at[i],c,2.4,d,36)).join('')+entry(spots.at[2],'#111',2,'2 4',36);
 s+=axes(W,H,m,full?ticks(xmin,xmax):along(xmin,xmax,W-m.l-m.r,6),yt,X,Y,'Axial position x (m)',q.label+(q.unit?' ('+q.unit+')':'')+(q.negativeUp?' · negative upward':''));
 for(const l of lines){s+=`<path class="curve" d="${l.points.map((v,i)=>(i?'L':'M')+X(v[0]).toFixed(2)+' '+Y(v[1]).toFixed(2)).join(' ')}" fill="none" stroke="${l.c}" stroke-width="2.4" stroke-dasharray="${l.dash}"/>`;if(l.near)s+=`<path class="level" d="M${m.l} ${Y(l.level)}H${W-m.r}" stroke="${two&&!same?l.c:'#111'}" stroke-width="2" stroke-dasharray="2 4" fill="none"/>`;}
 return s+'</g></svg>';
}
function drawProfile(){
 const cases=shown(),wetPair=cases.length>1&&cases.every(r=>!r.cavity),any=cases.some(r=>r.cavity);
 const [plot,caption]=$('profile').children;plot.innerHTML=profileSvg(place(plot));caption.textContent='Values at the band centres. '+(any?'The flat part of a curve is the body surface inside the cavity, at vapour pressure. ':'')+(cases.some(r=>r.cavity?.onBody)?'Behind the end of a cavity on the body the calculated pressure is close to the stagnation pressure, because the model has no wake. In a real flow it is lower. ':'')+(wetPair?'With the same body the two Cp curves coincide; the other quantities show the change of the operating condition.':any?'':'The exact solution of fully wetted potential flow is taken at the same stations.')+' No measured curve is shown.';
}
/* Section through the axis at equal scales: body, cavity, and the end of the cavity. */
function shapeSvg(W){
 const full=W===FULL,cases=shown().filter(r=>r.cavity);if(!cases.length)return '';
 const names=cases.map(r=>[r===result?'#075eb7':'#b24d15','',(cases.length>1||kept?(r===result?'Current: ':'Kept: '):'Cavity, ')+(cases.length>1||kept?caseName(r):'σ = '+short(sigmaOf(r)))]);names.push(['#66788a','5 4','End of the cavity in the model']);
 const head=broken(W,'Shape of the cavity, equal scales',W-40,17,'600');let x=22,row=0,spots;            // an entry that does not fit goes on the next line
 if(full)spots={at:names.map(([,,t])=>{const w=35+7.4*t.length;if(x>22&&x+w>890){x=22;row++;}const at={x,y:45+24*row,lines:[t]};x+=w+20;return at;})};else spots=legendPlaces(names.map(v=>v[2]),W,25+22*head.length);
 const m={l:80,r:25,t:full?62+24*row:spots.next-3,b:58},xmin=Math.min(...cases.map(r=>r.nodes[0].x)),xmax=Math.max(...cases.map(r=>Math.max(r.cavity.rearX,r.nodes[r.nodes.length-1].x))),rmax=1.06*Math.max(...cases.map(r=>r.cavity.maximumRadius));let k,h,yt;
 const size=()=>{k=Math.min((W-m.l-m.r)/(xmax-xmin),340/(2*rmax));h=Math.max(90,2*rmax*k);yt=ticks(-h/2/k,h/2/k,h>200?5:3);if(!full&&yt.length<3)yt=ticks(-h/2/k,h/2/k,4);};size();
 if(!full){m.l=0;for(let i=0;i<4;i++){size();m.l=Math.max(m.l,margin(yt));}size();}
 const H=m.t+h+m.b,x0=m.l+((W-m.l-m.r)-k*(xmax-xmin))/2,X=x=>x0+k*(x-xmin),Y=r=>m.t+h/2-k*r;
 const path=(p,close)=>`M${p.map(v=>X(v.x).toFixed(2)+' '+Y(v.r).toFixed(2)).join('L')}`+(close?'L'+p.slice().reverse().map(v=>X(v.x).toFixed(2)+' '+Y(-v.r).toFixed(2)).join('L')+'Z':''),both=p=>path(p)+path(p.map(v=>({x:v.x,r:-v.r})));
 let s=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H.toFixed(0)}" role="img" aria-label="Section of the body and the cavity at equal scales"><rect width="100%" height="100%" fill="white"/><g font-family="${SANS}" fill="#172536">${heading(head,25)}`;
 const plot=axes(W,H,m,full?ticks(xmin,xmax,7):along(xmin,xmax,W-m.l-m.r,7),yt,X,Y,'Axial position x (m)','Radius (m)');
 return s+names.map(([c,d],i)=>entry(spots.at[i],c,2.2,d)).join('')+plot+cases.slice().reverse().map(r=>{const c=r===result?'#075eb7':'#b24d15';return `<path d="${path(surfaceOf(r.cavity),true)}" fill="${c}" fill-opacity=".09" stroke="none"/><path d="${path(r.nodes,true)}" fill="#c9d2db" stroke="${c}" stroke-width="1"/><path class="shape" d="${both(r.cavity.shape)}" fill="none" stroke="${c}" stroke-width="2.2"/><path d="${both(r.cavity.closure)}" fill="none" stroke="#66788a" stroke-width="1.4" stroke-dasharray="5 4"/>`;}).join('')+'</g></svg>';
}
function drawShape(){if(!$('shapeFigure').hidden)$('shape').innerHTML=shapeSvg(place($('shape')));}
/* Curves against the cavitation number for the present body. */
/* The quantity of a curve for the solved case, when the curves belong to its body. */
const solvedOf=q=>{const c=result?.cavity,R=result?.inputs.radius;return c&&q.of&&Math.abs(ratioOf(result)-curves.ratio)<1e-9?q.of({length:c.length/R,maximumRadius:c.maximumRadius/R,volume:c.volume/R**3,dragCoefficient:c.dragCoefficient,detachmentX:c.detachmentX/R},curves.ratio):undefined;};
function sweepSvg(W){
 if(!curves)return '';
 const full=W===FULL,key=$('sweepQuantity').value,q=SWEEP[key],a=curves.ratio,m={l:90,r:25,t:62,b:58},rows=curves.rows;let points,xLabel='Cavitation number σ',yLabel=q.axis||q.title,flip=false,legend='';
 if(key==='pressure'){                                        // five cavitation numbers, dark is low
  const top=rows[0].sigma,low=rows[rows.length-1].sigma,want=Array.from({length:5},(_,k)=>low+(top-low)*k/4),part=w=>w.x.map((x,j)=>[x/(2*a),w.cp[j]]),pick=[...new Set(want.map(s=>rows.reduce((b,v,i)=>Math.abs(v.sigma-s)<Math.abs(rows[b].sigma-s)?i:b,0)))],blues=['#08306b','#1f5fa8','#4a90cf','#86b7e0','#b5d3ec'];
  points=pick.map((i,k)=>({c:blues[k],name:'σ = '+short(rows[i].sigma),p:[...part(rows[i].wall),...(rows[i].onBody?[[rows[i].endX/(2*a),-rows[i].sigma],...part(rows[i].rear)]:[[.5,-rows[i].sigma]])]}));xLabel='Axial position / body length';yLabel='Cp · negative upward';flip=true;
 }else points=[{c:'#075eb7',p:rows.map(v=>[v.sigma,q.of(v,a)])}];
 const change=rows.findIndex(v=>!v.onBody),ends=key==='pressure'||change<1?null:[[points[0].p.slice(change),''],[points[0].p.slice(0,change+1),'7 4']];      // solid: the cavity ends behind the body, dashed: on it
 const all=points.flatMap(l=>l.p),xmax=key==='pressure'?.5:Math.max(...all.map(v=>v[0])),xmin=key==='pressure'?-.5:0,lo=Math.min(...all.map(v=>v[1])),hi=Math.max(...all.map(v=>v[1])),ylo=key==='pressure'||key==='diameter'||key==='detachment'?lo-.06*(hi-lo):0,top=hi+.06*(hi-lo),here=solvedOf(q),yhi=full||!(here<=top)?top:Math.max(top,ylo+1.06*(Math.max(hi,here)-ylo)),X=x=>m.l+(x-xmin)/(xmax-xmin)*(W-m.l-m.r),Y=y=>{const t=(y-ylo)/(yhi-ylo);return m.t+(flip?t:1-t)*290;};
 const head=broken(W,q.title,W-40,17,'600'),tests=key==='drag'?MeasuredError.dragTests(a):[],body=a===1?'Sphere':'Spheroid, length = '+short(a)+' diameters',names=key==='pressure'?points.map(l=>l.name):['cavity ends behind the body','cavity ends on the body',...(tests.length?['measured: '+tests.map(t=>t.tests).join(', ')]:[])],yt=ticks(ylo,yhi,5);
 const spots=full?{at:names.map((t,i)=>({x:key==='pressure'?22+i*172:[285,545,285][i],y:i===2&&key!=='pressure'?69:45,lines:[t]}))}:legendPlaces(names,W,25+22*(head.length+(key==='pressure'?0:1)));if(full){if(tests.length)m.t=86;}else{m.t=spots.next-3;m.l=margin(yt);}
 const H=m.t+290+m.b;
 let s=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(q.title)} against the cavitation number"><rect width="100%" height="100%" fill="white"/><g font-family="${SANS}" fill="#172536">${heading(head,25)}`;
 if(key==='pressure')legend=points.map((l,i)=>entry(spots.at[i],l.c,2.6,null)).join('');
 else legend=`<text x="22" y="${28+22*head.length}" font-size="14">${body}</text>`;
 let lines='';            // measured lines, or the band between the lowest and the highest of them, inside the sigma of the tests
 for(const t of tests){const [s0,s1]=t.sigma||[Math.min(...rows.map(v=>v.sigma)),xmax],at=(x,i)=>X(x).toFixed(2)+' '+Y(t.a[i]+t.b*x).toFixed(2);lines+=`<path class="measured" d="M${at(s0,0)}L${at(s1,0)}${t.a[0]===t.a[1]?'':`L${at(s1,1)}L${at(s0,1)}Z`}" fill="${t.a[0]===t.a[1]?'none':'#172536'}" fill-opacity=".25" stroke="#172536" stroke-width="1.6" stroke-dasharray="${t.sigma?'':'2 3'}"/>`;}
 if(key!=='pressure')legend+=entry(spots.at[0],'#075eb7',2.4,null)+entry(spots.at[1],'#075eb7',2.4,'7 4');if(tests.length)legend+=entry(spots.at[2],'#172536',1.6,tests[0].sigma?'':'2 3');
 s+=legend+axes(W,H,m,full?ticks(xmin,xmax):along(xmin,xmax,W-m.l-m.r,6),yt,X,Y,xLabel,yLabel)+lines+(ends?ends.map(([p,dash])=>({c:points[0].c,p,dash})):points).map(l=>`<path class="sweep" d="${l.p.map((v,i)=>(i?'L':'M')+X(v[0]).toFixed(2)+' '+Y(v[1]).toFixed(2)).join('')}" fill="none" stroke="${l.c}" stroke-width="2.4"${l.dash?` stroke-dasharray="${l.dash}"`:''}/>`).join('');
 if(here!==undefined){const x=sigmaOf(result),y=here;
  /* The text stands at the nearest place, right of the point, left of it or centred, where it covers neither the curve nor a measured line. A thin line leads to a text far from its point. */
  const text='solved case, '+short(y),long=(full?7.6*text.length:4+FigureFit.measure(text,14,SANS)),px=X(x),py=Y(y),drawn=[points[0].p,...tests.flatMap(t=>[0,1].map(i=>(t.sigma||[xmin,xmax]).map(s=>[s,t.a[i]+t.b*s])))].map(l=>l.map(v=>[X(v[0]),Y(v[1])]));
  const free=(x0,x1,ty)=>drawn.every(l=>l.slice(1).every((q,i)=>{const p=l[i],a=Math.max(x0,Math.min(p[0],q[0])),b=Math.min(x1,Math.max(p[0],q[0]));if(a>b)return true;const at=z=>p[1]+(q[1]-p[1])*(p[0]===q[0]?0:(z-p[0])/(q[0]-p[0])),u=at(a),v=at(b);return Math.max(u,v)<ty-14||Math.min(u,v)>ty+6;}));
  let place=null;for(const side of [1,-1,0]){const x0=side>0?px+10:side<0?px-10-long:Math.max(m.l+2,Math.min(W-4-long,px-long/2));if(x0<m.l+2||x0+long>W-2)continue;for(let k=0;k<75;k++)for(const ty of [py-9-4*k,py+18+4*k]){const off=Math.abs(ty-py+4),far=off+(side?0:12),lead=off>30;if(ty>m.t-6&&ty<H-m.b-4&&(!place||far<place.far)&&free(lead&&side>0?px:x0,lead&&side<0?px:x0+long,ty))place={x:side<0?px-10:x0,ty,side,far,lead};}}
  if(x<=xmax&&y<=yhi)s+=`<circle class="present" cx="${px}" cy="${py}" r="5.5" fill="#075eb7" stroke="white" stroke-width="1.6"/>`+(place?(place.lead?`<path class="lead" d="M${px} ${py+(place.ty<py?-6:6)}V${place.side?place.ty-5+`H${px+7*place.side}`:place.ty+(place.ty<py?4:-13)}" fill="none" stroke="#172536" stroke-width="1"/>`:'')+`<text x="${place.x}" y="${place.ty}" ${place.side<0?'text-anchor="end" ':''}font-size="14">${text}</text>`:'');}
 return s+'</g></svg>';
}
function drawSweep(){$('sweepCsv').disabled=$('sweepQuantity').disabled=!curves;$('sweep').innerHTML=sweepSvg(place($('sweep')));}
/* Part of the wet surface with Cp < -sigma. Cp is linear between the band centres along the meridian. */
function belowVapour(r){
 const s=r.surface,n=r.nodes,level=-sigmaOf(r),dist=(a,b)=>Math.hypot(b.x-a.x,b.r-a.r),band=(a,b)=>Math.PI*(a.r+b.r)*dist(a,b);let area=0,total=0,from=null,to=null;
 for(let i=0;i<s.length;i++)total+=band(n[i],n[i+1]);if(r.cavity)return {area,total,percent:0,from,to};
 for(let i=0;i+1<s.length;i++){
  const a=s[i],b=s[i+1],k=n[i+1],la=dist(a,k),l=la+dist(k,b),at=t=>t<=la?{x:a.x+(k.x-a.x)*t/la,r:a.r+(k.r-a.r)*t/la}:{x:k.x+(b.x-k.x)*(t-la)/(l-la),r:k.r+(b.r-k.r)*(t-la)/(l-la)};
  if(a.cp>=level&&b.cp>=level)continue;const cross=l*(level-a.cp)/(b.cp-a.cp),t0=a.cp<level?0:cross,t1=b.cp<level?l:cross,p=at(t0),e=at(t1);
  area+=t0<la&&t1>la?band(p,k)+band(k,e):band(p,e);if(from===null||p.x<from)from=p.x;if(to===null||e.x>to)to=e.x;
 }
 return {area,total,percent:100*area/total,from,to};
}
const squareMetres=v=>v===0?'0':v<.1?short(v*1e4)+' cm²':short(v)+' m²',cubicMetres=v=>v<1e-2?short(v*1e6)+' cm³':short(v)+' m³',percent=v=>(100*v).toFixed(1)+' %';
function display(r,note=''){
 result=r;const m=r.diagnostics;$('keep').disabled=$('csv').disabled=$('svg').disabled=false;$('shapeCsv').disabled=!r.cavity;let rows,d;
 if(r.cavity){
  const c=r.cavity,L=r.inputs.length,D=2*r.inputs.radius;
  rows=[['Cavitation number σ',num(sigmaOf(r))],['Cavity length',short(c.length)+' m · '+short(c.length/L)+' body lengths'],['The cavity ends',c.onBody?(c.endAngle===null?`on the body, x = ${short(c.endX)} m`:`on the body, ${c.endAngle.toFixed(1)}° from the front`):short(c.behindBody)+' m behind the body'],['Largest cavity diameter',short(2*c.maximumRadius)+' m · '+short(2*c.maximumRadius/D)+' × body'],['Cavity volume',cubicMetres(c.volume)+' · '+short(c.volumeRatio)+' × body'],['The cavity starts at',c.detachmentAngle===null?`x = ${short(c.detachmentX)} m`:`${c.detachmentAngle.toFixed(1)}° from the front`],['Drag coefficient C_D',num(c.dragCoefficient)+' · '+short(c.dragForce)+' N',c.onBody?'Not reliable here: the model has no wake':measured(r)?.label],['Body surface inside the cavity',percent(1-c.wettedShare)],['Liquid speed on the cavity',num(c.surfaceSpeed)+' m/s']];
  d=[['Lowest Cp + σ on the wetted wall (must not be negative)',m.minimumCpPlusSigma],['Smallest gap between cavity and body (m, must not be negative)',m.minimumGap],['C_D from the force on the end of the cavity minus C_D from the pressure on the body',m.momentumDifference],['Residual of the equations',m.residual],['Panels of the closed contour, final mesh',m.meridionalPanels],['Panels, standard mesh',m.standardPanels],['Change of the cavity length on the finer mesh (relative)',m.meshChange.length],['Change of the volume',m.meshChange.volume],['Change of C_D',m.meshChange.dragCoefficient],['Runtime (s)',m.seconds]];
  status(c.onBody?`Developed cavity solved. It ends on the body${c.behindBody>.01*L?`; its rearmost point lies ${short(c.behindBody)} m behind the body`:''}. A real cavity of this kind is unsteady and sheds clouds; the result is a steady reference flow. The drag is not reliable: the model has no wake, so nearly the stagnation pressure acts on the body behind the cavity, and the calculated drag falls to zero where cavitation starts. The model has no viscosity either: on a real smooth body the cavity starts further downstream.`
   :`Developed cavity solved. The liquid pressure is vapour pressure on the cavity and above it on the wetted front. The cavity ends ${short(c.behindBody)} m behind the body. The model has no viscosity: on a real smooth body the boundary layer moves the start of the cavity downstream, and the cavity is narrower and the drag lower than calculated.`);
 }else{
  const cpError=Math.max(...r.surface.map(v=>Math.abs(v.cp-v.referenceCp))),low=belowVapour(r),min=Math.min(...r.surface.map(v=>v.pressure));
  rows=[['Cavitation number σ',num(sigmaOf(r))],['Lowest Cp on the surface',num(r.inception.sampledMinimumCp)],['Lowest pressure (wet flow)',num(min/1000)+' kPa abs.'],['Highest liquid speed',num(QUANTITIES.speed.of(r.inception.sampledMinimumCp,r))+' m/s'],['Wet area below vapour pressure',low.area?squareMetres(low.area)+' · '+low.percent.toFixed(1)+' %':'none'],['Its axial range',low.area?short(low.from)+' to '+short(low.to)+' m':'none'],['Vapour pressure is reached at',`σ = ${num(r.inception.sampledInceptionSigma)}`],['Panels / runtime',m.meridionalPanels+' / '+num(m.seconds)+' s'],['Max Cp difference from exact',num(cpError)]];
  d=[['Collocation normal residual / U',m.maxNormalResidualRatio],['Net source flux Q / (U S)',m.netSourceFluxRatio],['Source antisymmetry diagnostic',m.sourceAntisymmetryError],['Ideal pressure-drag diagnostic',m.pressureDragCoefficient],['Meridional quadrature order',m.quadratureOrder]];
  status((note?note+' The fully wetted flow is shown. ':'')+(r.inception.pressureBelowVapour?`The wet-flow pressure is below vapour pressure on ${low.percent.toFixed(1)} % of the surface. This is a sign that a cavity can form. It is not the size of the cavity, because a cavity changes the pressure around it. Choose “Developed cavity” above to calculate the cavity.`+CP_NOTE:'Three-dimensional fully wetted potential flow solved. No sampled pressure is below vapour pressure; this is not a guarantee against inception from unmodelled nuclei or viscous effects.'+CP_NOTE),r.inception.pressureBelowVapour?'warning':'ready');
 }
 $('metrics').innerHTML=rows.map(([a,b,below])=>`<div class="metric"><span>${esc(a)}</span><strong>${esc(b)}</strong>${below?`<small>${esc(below)}</small>`:''}</div>`).join('');$('diagnostics').innerHTML='<tr><th>Numerical check</th><th>Value</th></tr>'+d.map(([a,b])=>`<tr><td>${esc(a)}</td><td>${Number.isInteger(b)?b:num(b)}</td></tr>`).join('');
 MeasuredError.show($('measuredError'),MeasuredError.axisymmetric(ratioOf(r),Boolean(r.cavity),sigmaOf(r),r.cavity?.dragCoefficient,2*r.inputs.radius*r.inputs.speed/WATER,r.cavity?.onBody));
 if($('range').value==='fixed'&&$('rangeMin').value==='')fillRange();$('probe').textContent='Drag to rotate. Click a surface band to read its values.';redraw();
}
const unresolved=r=>status(r.message+' No result is shown.','warning');
function drawComparison(){
 $('comparison').hidden=!(kept&&result);$('drop').hidden=!kept;if(!kept||!result)return;
 const rows=[['Body',r=>(r.geometry==='sphere'?'Sphere':'Prolate spheroid')+', R = '+short(r.inputs.radius)+' m, L = '+short(r.inputs.length)+' m'],['Flow',r=>r.cavity?'Developed cavity':'Fully wetted'],['Speed (m/s)',r=>short(r.inputs.speed)],['Ambient pressure (kPa abs.)',r=>short(r.inputs.ambientPressure/1000)],['Vapour pressure (kPa abs.)',r=>short(r.inputs.vapourPressure/1000)],['Cavitation number σ',r=>num(sigmaOf(r))],['Lowest Cp',r=>num(r.inception.sampledMinimumCp)],['Lowest pressure (kPa abs.)',r=>num(Math.min(...r.surface.map(v=>v.pressure))/1000)],['Lowest p − pᵥ (kPa)',r=>r.cavity?'0':num(QUANTITIES.margin.of(r.inception.sampledMinimumCp,r))],['Highest liquid speed (m/s)',r=>num(QUANTITIES.speed.of(r.inception.sampledMinimumCp,r))],['Wet area below vapour pressure',r=>{const b=belowVapour(r);return b.area?squareMetres(b.area)+' · '+b.percent.toFixed(1)+' %':'none';}]];
 if(shown().some(r=>r.cavity)){const c=f=>r=>r.cavity?f(r.cavity,r):'no cavity';rows.push(['Cavity length (m)',c(v=>short(v.length))],['The cavity ends',c(v=>v.onBody?'on the body':'behind the body')],['Largest cavity diameter (m)',c(v=>short(2*v.maximumRadius))],['Cavity volume',c(v=>cubicMetres(v.volume))],['Body surface inside the cavity',c(v=>percent(1-v.wettedShare))],['Drag coefficient C_D',r=>r.cavity?num(r.cavity.dragCoefficient):'0 in ideal flow']);if(shown().some(measured))rows.push(['Measured C_D at this σ',c((_,r)=>measured(r)?.value||'no test known')]);}
 $('comparisonTable').innerHTML='<tr><th></th><th>Current case</th><th>Kept case</th></tr>'+rows.map(([a,f])=>`<tr><td>${esc(a)}</td><td>${esc(f(result))}</td><td>${esc(f(kept))}</td></tr>`).join('');
}
function redraw(){drawComparison();$('shapeFigure').hidden=!shown().some(r=>r.cavity);arrange();drawSweep();drawBody();if(!result)return;drawProfile();drawShape();}
/* One calculation at a time in the background; done(data) gets the last message. */
function start(message,text,done){
 busy(true);status(text,'running');const active=worker=new Worker('axisymmetric-worker.js?v=0.5.0'),end=()=>{active.terminate();worker=null;busy(false);};
 active.onmessage=e=>{if(worker!==active)return;if(e.data.type==='progress'){status(e.data.message,'running');return;}end();if(e.data.type==='error')error(e.data.message);else done(e.data);};
 active.onerror=e=>{if(worker!==active)return;end();error(e.message||'Worker failed. Serve this module over HTTP.');};active.postMessage(message);
}
$('settings').addEventListener('submit',e=>{e.preventDefault();try{const o=inputs();invalidate();start(o,'Assembling the boundary system…',d=>d.type==='unresolved'?unresolved(d.result):display(d.result,d.note));}catch(e){busy(false);error(e.message);}});
$('sweepRun').onclick=()=>{try{const o=inputs(),text=$('status').textContent,state=$('status').dataset.state;start({type:'sweep',ratio:o.length/(2*o.radius)},'Calculating the cavities of this body…',d=>{curves=d.result;drawSweep();status(text,state);});}catch(e){busy(false);error(e.message);}};
$('settings').addEventListener('change',invalidate);$('settings').addEventListener('input',()=>{showSigma();if(!result)drawSolid();});$('cancel').onclick=()=>{worker?.terminate();worker=null;busy(false);invalidate();status('Cancelled. No completed result is shown.');};$('dismiss').onclick=()=>$('errorDialog').close();
$('wire').onchange=drawBody;$('quantity').onchange=()=>{if(result)fillRange();redraw();};$('sweepQuantity').onchange=drawSweep;
$('range').onchange=()=>{const fixed=$('range').value==='fixed';$('fixedRange').hidden=!fixed;if(fixed&&result)fillRange();redraw();};$('rangeMin').oninput=$('rangeMax').oninput=()=>redraw();
$('keep').onclick=()=>{if(!result)return;kept=result;redraw();$('probe').textContent='Case kept: '+caseName(kept)+'. Change the inputs and solve again to compare.';};$('drop').onclick=()=>{kept=null;redraw();$('probe').textContent='Comparison removed.';};$('resetView').onclick=()=>{yaw=-.55;pitch=.40;drawBody();};
$('body3d').onkeydown=e=>{const k={ArrowLeft:[-.09,0],ArrowRight:[.09,0],ArrowUp:[0,-.09],ArrowDown:[0,.09]}[e.key];if(!k)return;e.preventDefault();yaw+=k[0];pitch=Math.max(-1.5,Math.min(1.5,pitch+k[1]));drawBody();};
$('body3d').onpointerdown=e=>{if(!result&&!sheets)return;drag={x:e.clientX,y:e.clientY,yaw,pitch,moved:false};$('body3d').setPointerCapture(e.pointerId);};
$('body3d').onpointermove=e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.moved=Math.abs(dx)+Math.abs(dy)>3;yaw=drag.yaw+dx*.008;pitch=Math.max(-1.5,Math.min(1.5,drag.pitch+dy*.008));drawBody();};
$('body3d').onpointercancel=()=>{drag=null;};      // a finger that scrolls the page
$('body3d').onpointerup=e=>{if(drag&&!drag.moved){const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-band]'),i=target?Number(target.getAttribute('data-band')):-1,r=target&&target.getAttribute('data-case')==='1'?kept:result,p=r?.surface[i];if(p)$('probe').textContent=(kept?(r===kept?'Kept case, ':'Current case, '):'')+`band ${i+1}${p.inCavity?', inside the cavity':''}: x ${num(p.x)} m · r ${num(p.r)} m · `+Object.values(QUANTITIES).map(q=>(p.inCavity&&q.label==='|V|'?'speed on the cavity ':q.label+' ')+withUnit(q.of(p.cp,r),q)).join(' · ');}drag=null;};
$('save').onclick=()=>{try{download('axisymmetric-body-case.json',JSON.stringify({schema:'axisymmetric-bem-case',version:1,inputs:inputs(),result},null,2),'application/json');}catch(e){error(e.message);}};
$('csv').onclick=()=>{if(!result)return;download('axisymmetric-surface.csv',['x_m,r_m,Cp,current_pressure_Pa,exact_wetted_Cp,collocation_normal_velocity_residual_over_U,speed_m_s,Cp_plus_sigma,pressure_minus_vapour_Pa,case,sigma,inside_cavity',...shown().flatMap(r=>r.surface.map(v=>[v.x,v.r,v.cp,v.pressure,v.referenceCp,v.normalVelocityResidualRatio??'',QUANTITIES.speed.of(v.cp,r),QUANTITIES.cpSigma.of(v.cp,r),1000*QUANTITIES.margin.of(v.cp,r),r===result?'current':'kept',sigmaOf(r),v.inCavity?1:0].join(',')))].join('\n'),'text/csv');};
$('shapeCsv').onclick=()=>{if(!result?.cavity)return;download('axisymmetric-cavity-shape.csv',['x_m,r_m,part,case,sigma',...shown().filter(r=>r.cavity).flatMap(r=>[...r.cavity.shape.map(p=>[p,'cavity']),...r.cavity.closure.map(p=>[p,'end of the cavity'])].map(([p,part])=>[p.x,p.r,part,r===result?'current':'kept',sigmaOf(r)].join(',')))].join('\n'),'text/csv');};
$('sweepCsv').onclick=()=>{if(!curves)return;const a=curves.ratio;download('axisymmetric-cavity-against-sigma.csv',['sigma,cavity_length_over_body_length,largest_cavity_diameter_over_body_diameter,cavity_volume_over_body_volume,drag_coefficient,start_distance_from_front_over_body_length,measured_drag_coefficient_low,measured_drag_coefficient_high,cavity_ends_on_the_body',...curves.rows.map(v=>[v.sigma,...['length','diameter','volume','drag','detachment'].map(k=>SWEEP[k].of(v,a)),...['low','high'].map(k=>MeasuredError.dragAt(a,v.sigma)?.[k]??''),v.onBody?1:0].join(','))].join('\n'),'text/csv');};
$('svg').onclick=()=>{if(!result)return;let y=0,body='';for(const draw of [bodySvg,profileSvg,shapeSvg,sweepSvg]){const box=document.createElement('div');box.innerHTML=draw(FULL);const v=box.querySelector('svg');if(!v)continue;const h=Number(v.getAttribute('viewBox').split(' ')[3]);body+=`<svg y="${y}" width="900" height="${h}" viewBox="0 0 900 ${h}">${v.innerHTML}</svg>`;y+=h+15;}
 download('axisymmetric-body.svg',`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${y+30}"><rect width="100%" height="100%" fill="white"/>${body}<text x="20" y="${y+12}" font-family="${SANS}" font-size="14">${result.cavity?'Axisymmetric free-surface BEM: potential flow, cavity with a rounded end.':'Fully wetted axisymmetric BEM; no cavity calculated.'}</text></svg>`,'image/svg+xml');};
$('open').onclick=()=>$('file').click();$('file').onchange=async()=>{try{const f=$('file').files[0];if(!f)return;if(f.size>5e6)throw Error('Case file exceeds 5 MB.');const d=JSON.parse(await f.text());if(d.schema!=='axisymmetric-bem-case'||d.version!==1)throw Error('Open an axisymmetric BEM case JSON; 2D hydrofoil files use a separate model.');const o={cavityMode:'fully-wetted',...validate(d.inputs)};if((o.yawDeg??0)!==0||(o.incidenceDeg??0)!==0)throw Error('This axisymmetric mode requires zero incidence and yaw.');if(![...$('panels').options].some(v=>Number(v.value)===o.panels))$('panels').add(new Option(String(o.panels)+' · imported',String(o.panels)));for(const k of controls)$(k).value=o[k];invalidate();status('Case inputs restored. Solve again; stored results are not trusted as a fresh calculation.');}catch(e){error(e.message);}finally{$('file').value='';}};
FigureFit.watch(()=>PLACES.map(place).join(),redraw);
shapeControl();showSigma();drawSweep();drawBody();
