'use strict';
const $=id=>document.getElementById(id),ids=['radius','density','ambient','vapour','gasPa','kappa','panels','duration','steps'];
let worker=null,result=null,timer=null;
const fmt=x=>Number(x).toPrecision(5),escapeText=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
function status(t,state='ready'){$('status').textContent=t;$('status').dataset.state=state;}
function fail(t){status(t,'error');$('errorText').textContent=t;if(!$('error').open)$('error').showModal();}
function stopPlayback(){if(timer)clearInterval(timer);timer=null;$('play').textContent='Play computed frames';}
function controls(b){$('solve').disabled=b;$('cancel').disabled=!b;for(const id of ids)$(id).disabled=b;}
function invalidate(){stopPlayback();result=null;MeasuredError.show($('measuredError'),null);for(const id of ['shape','history','metrics'])$(id).replaceChildren();for(const id of ['json','csv','svg','frame','play'])$(id).disabled=true;$('time').textContent='—';drawSolid();status('Inputs changed. Solve again.');}
function input(){const p=Object.fromEntries(ids.map(id=>[id,Number($(id).value)]));if(Object.values(p).some(x=>!Number.isFinite(x)))throw Error('Use finite inputs.');if(!(p.radius>0&&p.radius<=100&&p.density>0&&p.ambient>p.vapour&&p.vapour>=0))throw Error('Require a positive radius/density and absolute p∞ greater than pv.');const dp=p.ambient-p.vapour;if(!(p.gasPa>=0&&p.gasPa<=2*dp))throw Error('Use an initial gas pressure from 0 to 2(p∞ − pv) = '+fmt(2*dp)+' Pa.');p.gasRatio=p.gasPa/dp;return p;}
function derived(){let text='';try{const p=input(),s=scales(p);text='p∞ − pv = '+fmt(s.pressure)+' Pa · τ = '+fmt(s.T*1e6)+' µs · initial gas pressure = '+fmt(p.gasRatio)+' (p∞ − pv)';}catch(e){text=e.message;}$('derived').textContent=text;}
function scales(p){const R=p.radius/1000,dp=p.ambient-p.vapour;return{R,T:R*Math.sqrt(p.density/dp),pressure:dp};}
/* Drawings are 900 units wide, or less in a narrow window (figure-fit.js): title and notes then take more lines and push the rest down. */
const FULL=900,SANS="'Segoe UI',system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif",broken=(W,text,most,size,weight)=>W===FULL?[text]:FigureFit.lines(text,most,size,SANS,weight);
const room=e=>{const s=typeof getComputedStyle==='function'?getComputedStyle(e):{};return e.clientWidth-(parseFloat(s.paddingLeft)||0)-(parseFloat(s.paddingRight)||0);},place=id=>FigureFit.width(room($(id)),FULL,15);
/* Round tick values inside [lo, hi], about n of them. */
function ticks(lo,hi,n=6){const raw=(hi-lo)/n,p=10**Math.floor(Math.log10(raw)),step=p*[1,2,2.5,5,10].find(k=>k*p>=raw*.999),out=[];for(let k=Math.ceil(lo/step-1e-9);k*step<=hi+1e-9*step;k++)out.push(Number((k*step).toPrecision(10)));return out;}
function svgStart(title,W,H,head){return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeText(title)}"><rect class="paper" width="100%" height="100%" fill="white"/><g font-family="${SANS}" fill="#1e2a35">${head.map((t,i)=>`<text x="20" y="${28+24*i}" font-size="19" font-weight="600">${escapeText(t)}</text>`).join('')}`;}
/* Direction of view: the axis of the bubble runs from left to right and is turned by yaw and pitch. Rows: right, up, towards the viewer. */
const VIEW=[.5,.38];let yaw=VIEW[0],pitch=VIEW[1],drag=null;
const seen=()=>{const a=Math.cos(yaw),b=Math.sin(yaw),c=Math.cos(pitch),d=Math.sin(pitch);return [a,0,b,d*b,c,-d*a,-c*b,d,c*a];};
function shapeSvg(r,k,W=FULL){const snap=r.snapshots[k],m=snap.mesh,scale=scales(r.inputs),all=r.snapshots.flatMap(s=>s.mesh);let extent=Math.max(...all.map(p=>Math.hypot(p.r,p.z)));const section=$('view').value==='section',title='Computed detached cavity · '+(scale.T*snap.time*1e6).toFixed(2)+' µs',head=broken(W,title,W-40,19,'600');
 const notes=broken(W,section?'Dots: BEM meridian nodes · dashed: initial boundary · equal physical axis scales':'Revolved actual BEM meridian · blue shading shows geometry, not pressure · dashed: initial boundary',W-40,16),down=24*(head.length-1)+20*(notes.length-1),left=W===FULL?80:20;
 const px=125/extent,X=(x)=>W/2+px*x,Y=(y)=>205+down-px*y,note=notes.map((t,i)=>`<text x="20" y="${58+24*(head.length-1)+20*i}" font-size="16">${t}</text>`).join('');let s=svgStart(title,W,370+down,head);
 if(section){
  const path=mesh=>[...mesh.map(p=>[p.z,p.r]),...mesh.slice().reverse().map(p=>[p.z,-p.r])].map(p=>X(p[0]).toFixed(2)+','+Y(p[1]).toFixed(2)).join(' ');
  s+=`<line x1="${left}" y1="${205+down}" x2="${W-left}" y2="${205+down}" stroke="#cad4dd"/><polygon points="${path(r.snapshots[0].mesh)}" fill="none" stroke="#657b8c" stroke-dasharray="6 4"/><polygon points="${path(m)}" fill="#60b9de" fill-opacity=".55" stroke="#075381" stroke-width="2"/>`;
  for(const p of m)s+=`<circle cx="${X(p.z)}" cy="${Y(p.r)}" r="2" fill="#075381"/>`;
  s+=note;
 }else{
  const R=seen(),p3=(p,phi)=>{const y=p.r*Math.cos(phi),z=p.r*Math.sin(phi);return{x:X(R[0]*p.z+R[1]*y+R[2]*z),y:Y(R[3]*p.z+R[4]*y+R[5]*z),depth:R[6]*p.z+R[7]*y+R[8]*z};},faces=[];
  for(let i=1;i<m.length;i++)for(let j=0;j<32;j++){const a=j*2*Math.PI/32,b=(j+1)*2*Math.PI/32,v=[p3(m[i-1],a),p3(m[i],a),p3(m[i],b),p3(m[i-1],b)];faces.push({v,d:v.reduce((t,p)=>t+p.depth,0)/4,j});}
  faces.sort((a,b)=>a.d-b.d);for(const f of faces){const light=(52+17*(Y(0)-f.v.reduce((t,p)=>t+p.y,0)/4)/(px*extent)).toFixed(1);s+=`<polygon points="${f.v.map(p=>p.x.toFixed(2)+','+p.y.toFixed(2)).join(' ')}" fill="hsl(198,62%,${light}%)" stroke="#23698c" stroke-opacity=".12" stroke-width=".4"/>`;}
  s+=`<circle cx="${W/2}" cy="${205+down}" r="${(px*start(r)).toFixed(2)}" fill="none" stroke="#657b8c" stroke-dasharray="6 4"/>`+note;
 }
 const bar=.5*r.inputs.radius/scale.R*1e-3;
 s+=`<path d="M${left} ${330+down}h${bar*px}" stroke="black" stroke-width="2"/><text x="${left}" y="${352+down}" font-size="16">${fmt(.5*r.inputs.radius)} mm</text></g></svg>`;return s;}
/* Radius of the initial sphere in the units of the frames. */
const start=r=>Math.max(...r.snapshots[0].mesh.map(p=>Math.hypot(p.r,p.z)));
/* ---- The bubble with light and depth, where the browser has WebGL (view3d.js): the same meridian, size and direction as in the drawing, which stays below it unseen and is what is saved. ---- */
const V=globalThis.View3D,stage=$('shape').parentElement,sheets=V?.layer(stage)||null;if(sheets)stage.classList.add('solid');
function drawSolid(){
 if(!sheets||!stage.clientWidth)return;const section=result&&$('view').value==='section';
 const R=seen(),around=(radius)=>Array.from({length:120},(_,i)=>{const a=2*Math.PI*i/120;return [0,1,2].map(k=>radius*(Math.cos(a)*R[k]+Math.sin(a)*R[3+k]));}),bubble=mesh=>{const p=mesh.map(v=>[v.z,v.r]);return [{shape:V.revolve(p),kind:'glass',colour:[.40,.68,.92,.42]},...V.stations(p,11).map(v=>({shape:V.line(V.ring(...v),{closed:true}),colour:[.05,.30,.52,.38],width:1,over:true}))];};
 const captions=(pen,W,H,item,lines)=>{V.heading(pen,lines,W-28);V.triad(pen,item.R,46,H-46,['z','x','y']);V.scaleBar(pen,item.scale,'mm',W-16,H-14,Math.min(130,W*.3));};
 if(!result){                                                  // the initial bubble, before anything is solved
  const radius=Number($('radius').value);if(!(radius>0)){sheets.frame([],null);return;}const n=64,mesh=Array.from({length:n+1},(_,i)=>({z:-radius*Math.cos(Math.PI*i/n),r:i%n?radius*Math.sin(Math.PI*i/n):0}));
  const W=stage.clientWidth,H=stage.clientHeight,item={parts:bubble(mesh),R,centre:[0,0,0],scale:.31*Math.min(W,H)/radius,x:W/2,y:H/2+8};
  sheets.frame([item],(pen,W,H)=>captions(pen,W,H,item,['Initial cavity','Sphere, radius '+Number(radius.toPrecision(4))+' mm','No motion has been calculated.']));return;
 }
 const box=$('shape'),W=place('shape'),k=box.clientWidth/W,H=Number(box.querySelector('svg').getAttribute('viewBox').split(' ')[3]),snap=result.snapshots[Number($('frame').value)],sc=scales(result.inputs),mm=sc.R*1000,extent=Math.max(...result.snapshots.flatMap(s=>s.mesh).map(p=>Math.hypot(p.r,p.z)));
 const scaled=snap.mesh.map(p=>({z:p.z*mm,r:p.r*mm})),item={parts:[...bubble(scaled),{shape:V.line(around(start(result)*mm),{closed:true}),colour:[.40,.48,.55],width:1.4,dash:.05*start(result)*mm,over:true}],R,centre:[0,0,0],scale:k*Math.min(125,(W-132)/2)/(extent*mm),x:box.offsetLeft+k*W/2,y:Math.max(k*(H-165)+(W<560?12:0),74+k*Math.min(125,(W-132)/2))};
 const now='t = '+(sc.T*snap.time*1e6).toFixed(2)+' µs',x=item.x,y=item.y,z=item.scale;
 if(section){sheets.frame([],(pen,w,h)=>{                       // the same section as in the drawing
  const path=mesh=>{pen.beginPath();for(const side of [1,-1])for(const p of side>0?mesh:mesh.slice().reverse())pen.lineTo(x+z*mm*p.z,y-side*z*mm*p.r);pen.closePath();};
  pen.strokeStyle='#aab7c3';pen.lineWidth=1;pen.beginPath();pen.moveTo(.1*w,y);pen.lineTo(.9*w,y);pen.stroke();path(snap.mesh);pen.fillStyle='rgba(96,175,222,.45)';pen.fill();pen.strokeStyle='#0b5688';pen.lineWidth=2;pen.stroke();
  pen.setLineDash([7,5]);pen.strokeStyle='#5c7183';pen.lineWidth=1.3;path(result.snapshots[0].mesh);pen.stroke();pen.setLineDash([]);pen.fillStyle='#0b5688';for(const p of snap.mesh){pen.beginPath();pen.arc(x+z*mm*p.z,y-z*mm*p.r,2.4,0,7);pen.fill();}
  V.heading(pen,['Computed detached cavity · section',now,'Dots: BEM meridian nodes. Dashed: initial boundary. Equal physical axis scales'],w-28);V.scaleBar(pen,z,'mm',w-16,h-14,Math.min(130,w*.3));});return;}
 const at=result.history.reduce((a,b)=>Math.abs(b.time-snap.time)<Math.abs(a.time-snap.time)?b:a);
 sheets.frame([item],(pen,w,h)=>captions(pen,w,h,item,['Computed detached cavity',now+' · equivalent radius '+Number((at.equivalentRadius*mm).toPrecision(4))+' mm','Blue shading shows geometry, not pressure. Dashed: initial boundary']));
}
function historySvg(r,W=FULL){const micro=scales(r.inputs).T*1e6,h=r.history,maxt=(h.at(-1).time||1)*micro,initial=h[0],ymax=Math.max(1.1,...h.flatMap(p=>[p.equivalentRadius/initial.equivalentRadius,p.volume/initial.volume]))*1.05,full=W===FULL,title='BEM radius and volume histories',head=broken(W,title,W-40,19,'600');
 const names=['Equivalent radius / initial equivalent radius','Volume / initial volume'].map(t=>broken(W,t,W-90,16)),first=53+24*(head.length-1),second=first+22+20*(names[0].length-1),down=second-75+20*(names[1].length-1);
 const long=v=>FigureFit.measure(String(v),15,SANS),ys=ticks(0,ymax,6),l=30+Math.ceil(Math.max(...ys.map(long))),end=W-32;let xs;for(let n=8;n>1;n--){xs=ticks(0,maxt,n);if(Math.max(...xs.map(long))+14<=(xs[1]-xs[0])/maxt*(end-l))break;}const X=t=>l+(end-l)*t/maxt,Y=v=>305+down-220*v/ymax;let s=svgStart(title,W,370+down,head);
 for(const t of xs)s+=`<path d="M${X(t).toFixed(2)} ${85+down}V${305+down}" stroke="#e1e7ed"/><text x="${X(t).toFixed(2)}" y="${327+down}" text-anchor="middle" font-size="15">${t}</text>`;for(const y of ys)s+=`<path d="M${l} ${Y(y).toFixed(2)}H${end}" stroke="#e1e7ed"/><text x="${l-10}" y="${(Y(y)+5).toFixed(2)}" text-anchor="end" font-size="15">${y}</text>`;s+=`<rect x="${l}" y="${85+down}" width="${end-l}" height="220" fill="none" stroke="#8795a3"/>`;
 for(const [key,color,name,denom,y]of[['equivalentRadius','#075eb7',names[0],initial.equivalentRadius,first],['volume','#a44419',names[1],initial.volume,second]]){s+=`<line x1="30" y1="${y-5}" x2="60" y2="${y-5}" stroke="${color}" stroke-width="2.5"/>${name.map((t,i)=>`<text x="70" y="${y+20*i}" font-size="16">${t}</text>`).join('')}<path d="${h.map((p,i)=>(i?'L':'M')+X(p.time*micro).toFixed(3)+' '+Y(p[key]/denom).toFixed(3)).join(' ')}" fill="none" stroke="${color}" stroke-width="2.5"/>`;}
 return s+'<text x="'+(l+end)/2+'" y="'+(355+down)+'" text-anchor="middle" font-size="16">Time (µs), τ = '+fmt(micro)+' µs</text></g></svg>';
}
function showFrame(){if(!result)return;const k=Number($('frame').value),snap=result.snapshots[k],sc=scales(result.inputs);$('shape').innerHTML=shapeSvg(result,k,place('shape'));drawSolid();$('time').textContent=(snap.time*sc.T*1e6).toFixed(2)+' µs';}
function show(r){result=r;MeasuredError.show($('measuredError'),MeasuredError.bubble());const final=r.history.at(-1),sc=scales(r.inputs),maxResidual=Math.max(...r.history.map(p=>p.maxBoundaryResidual));$('metrics').innerHTML=[['Completed steps',r.completedSteps+' / '+r.inputs.steps],['Time scale τ',fmt(sc.T*1e6)+' µs'],['Initial gas / (p∞ − pv)',fmt(r.inputs.gasRatio)],['Final equivalent radius',fmt(final.equivalentRadius*sc.R*1000)+' mm'],['Final cavity volume',fmt(final.volume*sc.R**3*1e9)+' mm³'],['Maximum stage linear residual',fmt(maxResidual)],['Runtime',r.seconds.toFixed(2)+' s']].map(([a,b])=>`<div class="metric">${a}<b>${escapeText(b)}</b></div>`).join('');$('frame').max=r.snapshots.length-1;$('frame').value=r.snapshots.length-1;for(const id of ['json','csv','svg','frame','play'])$(id).disabled=false;$('history').innerHTML=historySvg(r,place('history'));showFrame();if(r.status==='stopped')fail('Stopped after '+r.completedSteps+' completed steps: '+r.reason+' The last completed state is retained; no continuation is fabricated.');else status('Completed boundary-element time integration. Numerical verification is separate from experimental validation; no hydrofoil cloud is predicted.');}
$('settings').onsubmit=e=>{e.preventDefault();try{const p=input();invalidate();controls(true);status('Solving unsteady boundary elements…','running');const active=worker=new Worker('detached-bubble-worker.js?v=0.1.0');active.onmessage=e=>{if(worker!==active)return;const d=e.data;if(d.type==='progress'){status('Solving BEM dynamics · step '+d.completed+' / '+d.total+' · time/τ '+d.time.toFixed(3),'running');return;}active.terminate();worker=null;controls(false);if(d.type==='error')fail(d.message);else show(d.result);};active.onerror=e=>{if(worker!==active)return;active.terminate();worker=null;controls(false);fail(e.message||'Dynamics worker failed.');};active.postMessage(p);}catch(err){controls(false);fail(err.message);}};
$('cancel').onclick=()=>{worker?.terminate();worker=null;controls(false);invalidate();status('Cancelled. No completed result is displayed.');};
FigureFit.watch(()=>place('shape')+' '+place('history'),()=>{if(result){$('history').innerHTML=historySvg(result,place('history'));showFrame();}});
$('settings').onchange=invalidate;$('settings').oninput=()=>{derived();if(!result)drawSolid();};derived();$('frame').oninput=()=>{stopPlayback();showFrame();};$('view').onchange=()=>{showFrame();drawSolid();};
/* The bubble can be turned with the mouse, a finger or the arrow keys. */
const turn=(a,b)=>{yaw=a;pitch=Math.max(-1.5,Math.min(1.5,b));if(result)showFrame();else drawSolid();};
$('shape').onpointerdown=e=>{if($('view').value==='section'||!result&&!sheets)return;drag={x:e.clientX,y:e.clientY,yaw,pitch};$('shape').setPointerCapture?.(e.pointerId);};$('shape').onpointermove=e=>{if(drag)turn(drag.yaw+(e.clientX-drag.x)*.008,drag.pitch+(e.clientY-drag.y)*.008);};$('shape').onpointerup=$('shape').onpointercancel=()=>{drag=null;};$('shape').ondblclick=()=>turn(...VIEW);
$('shape').onkeydown=e=>{const k={ArrowLeft:[-.09,0],ArrowRight:[.09,0],ArrowUp:[0,-.09],ArrowDown:[0,.09]}[e.key];if(k){e.preventDefault();turn(yaw+k[0],pitch+k[1]);}};
drawSolid();if(sheets&&typeof ResizeObserver==='function')new ResizeObserver(drawSolid).observe(stage);
$('play').onclick=()=>{if(timer){stopPlayback();return;}if(!result)return;$('play').textContent='Pause';if(Number($('frame').value)==Number($('frame').max))$('frame').value=0;timer=setInterval(()=>{if(!result){stopPlayback();return;}let k=Number($('frame').value)+1;if(k>Number($('frame').max)){stopPlayback();return;}$('frame').value=k;showFrame();},120);};
function save(name,text,type){const a=document.createElement('a'),u=URL.createObjectURL(new Blob([text],{type}));a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);}
$('json').onclick=()=>{if(result)save('detached-bubble-bem.json',JSON.stringify(result,null,2),'application/json');};
$('csv').onclick=()=>{if(!result)return;const sc=scales(result.inputs);save('detached-bubble-history.csv',['time_s,equivalent_radius_m,volume_m3,gas_pressure_Pa,stage_linear_relative_residual',...result.history.map(p=>[p.time*sc.T,p.equivalentRadius*sc.R,p.volume*sc.R**3,(p.gasPressure??result.inputs.gasRatio)*sc.pressure,p.maxBoundaryResidual].join(','))].join('\n'),'text/csv');};
$('svg').onclick=()=>{if(result)save('detached-bubble-frame.svg',shapeSvg(result,Number($('frame').value)),'image/svg+xml');};$('closeError').onclick=()=>$('error').close();
