(function(){
'use strict';
const $=id=>document.getElementById(id),ids=['geometry','method','inputMode','temperature','speed','pressure','sigma','naca','alpha','chord','radius','bodyRadius','bodyLength','coneAngle','coneEnvelopeModel','cylinderNose','mesh','budget','longDomain'];
let worker=null,result=null,fluid=null,started=0,timer=null,setupAdjustment='',uiRevision=0,figures={};
/* Charts are 960 units wide, or less where their place is narrow (figure-fit.js). */
const FULL=960,SANS="'Segoe UI',system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif",CHARTS=['inputPreview','geometryPlot','pressurePlot','tests'];
const room=id=>{const e=$(id),s=getComputedStyle(e);return e.clientWidth-(parseFloat(s.paddingLeft)||0)-(parseFloat(s.paddingRight)||0);},place=id=>FigureFit.width(room(id),FULL,16);
const viewState={hydrofoil:{geometry:'hydrofoil',method:'bem'},axisymmetric:{geometry:'disk',method:'bem'}};
const number=x=>Number.isFinite(x)?Number(x.toPrecision(6)).toString():'unavailable',esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Every hydrofoil section uses the cavity panel method. Results of the earlier single-sheet model in case files are still shown.
const panelResult=r=>CavityPanelView.owns(r);
// Published ranges of the algebraic cone formulas (Semenenko 2001): drag equation, sigma and full apex angle.
const CONE_FORMULAS={'semenenko-cone-35':{drag:'Eq. 36',most:.25,angle:30,size:'Cone-specific dimensions: Eqs. 35–36.'},'garabedian-logvinovich':{drag:'Eq. 36',most:.25,angle:30,size:'Generic asymptotic dimensions: Eqs. 27–28 with cone drag.'},'blunt-cone-29-30':{drag:'Eqs. 29–30',below:1,angle:120,size:'Generic asymptotic dimensions: Eqs. 27–28 with blunt-cone drag.'}};
const coneRange=q=>'σ '+(q.most?'≤ '+q.most:'< '+q.below)+', full apex '+q.angle+'–180°',inRange=(q,sigma)=>q.most?sigma<=q.most:sigma<q.below;
/* Why the chosen cone formulas give nothing at this input, or ''. */
function coneRangeText(formulas,angle,f){
 const q=CONE_FORMULAS[formulas],limit=q.most??q.below,out=[];
 if(!inRange(q,f.sigma)){
  const wider=q.most&&f.sigma<1&&angle>=120?' For blunt cones (120–180°) choose the formulas for σ < 1.':'';
  out.push('σ = '+number(f.sigma)+' is outside the published range of this cone drag formula ('+q.drag+', σ '+(q.most?'≤ ':'< ')+limit+').'+(f.mode==='physical'?' At this pressure and temperature that needs a speed '+(q.most?'of at least ':'above ')+number(Math.sqrt(2*(f.pInf-f.pc)/(f.rho*limit)))+' m/s.':'')+wider);
 }
 if(angle<q.angle)out.push('These formulas apply to full apex angles of '+q.angle+'° to 180°.');
 return out.length?out.join(' ')+' The formulas are algebraic fits, not a flow calculation, so they are not extrapolated. This is a limit of the formulas, not of the flow.':'';
}
function read(){
 const geometry=$('geometry').value,method=$('method').value;
 const rawFlow={mode:$('inputMode').value,temperatureC:+$('temperature').value,U:+$('speed').value,pInf:+$('pressure').value*1000,sigma:+$('sigma').value};
 const flow=CavitationFluid.target(rawFlow);
 const foil={naca:$('naca').value.trim(),alpha:+$('alpha').value,chord:+$('chord').value/1000};
 const disk={radius:+$('radius').value/1000,bodyRadius:+$('bodyRadius').value/1000,bodyLength:+$('bodyLength').value/1000};
 const cavitator={coneAngleDeg:+$('coneAngle').value,coneEnvelopeModel:$('coneEnvelopeModel').value,cylinderNose:$('cylinderNose').value};
 if(!CONE_FORMULAS[cavitator.coneEnvelopeModel])throw Error('Choose supported cone formulas.');
 const settings={resolution:+$('mesh').value,maxSeconds:+$('budget').value,extendedResearchDomain:$('longDomain').checked};
 if(geometry==='hydrofoil'){CavityPanel.configuration({sigma:flow.sigma,naca:foil.naca,alpha:foil.alpha,settings:{resolution:settings.resolution,maxSeconds:settings.maxSeconds}});if(!(foil.chord>0))throw Error('Use a positive chord.');}
 else if(!(disk.radius>0)||['disk-cylinder','cylinder'].includes(geometry)&&!(disk.bodyRadius>0&&disk.bodyLength>0))throw Error('Use positive active geometry dimensions.');
 if(['cone','cylinder'].includes(geometry)&&method!=='analytical')throw Error('Cone and cylinder cases require the explicit Analytical estimate method.');
 if(method==='analytical'&&(geometry==='cone'||geometry==='cylinder'&&cavitator.cylinderNose==='cone')&&!(cavitator.coneAngleDeg>=30&&cavitator.coneAngleDeg<=180))throw Error('Use a full cone apex angle from 30° to 180°, within the source drag domain.');
 return {geometry,method,flow,foil,disk,cavitator,settings};
}
function status(text,kind='ready'){$('status').textContent=text;$('status').dataset.state=kind;}
function controls(){
 const geometry=$('geometry').value,hydro=geometry==='hydrofoil',special=['cone','cylinder'].includes(geometry),body=['disk-cylinder','cylinder'].includes(geometry);
 $('foilInputs').hidden=!hydro;$('diskInputs').hidden=hydro;$('bodyInputs').hidden=!body;$('noseRow').hidden=geometry!=='cylinder';$('cylinderNose').disabled=geometry!=='cylinder';
 const cone=geometry==='cone'||geometry==='cylinder'&&$('cylinderNose').value==='cone';$('coneInputs').hidden=!cone;$('coneAngle').disabled=!cone;$('coneEnvelopeModel').disabled=!cone||$('method').value!=='analytical';
 $('referenceOption').disabled=hydro||special;$('bemOption').disabled=special;$('analyticalOption').disabled=hydro;
 if(hydro&&$('method').value!=='bem'){$('method').value='bem';setupAdjustment='Hydrofoil selected: the boundary-element method applies. Axisymmetric reference and analytical estimates do not represent this geometry.';}
 const analytical=$('method').value==='analytical';$('coneOption').disabled=false;$('cylinderOption').disabled=false;
 const incompatible=special&&!analytical;$('solve').disabled=Boolean(worker)||incompatible;$('methodCompatibility').hidden=!incompatible;$('chooseAnalytical').disabled=Boolean(worker);
 $('methodCompatibilityText').textContent='Cone/cylinder BEM is not yet available. Analytical estimate gives a source-model envelope; it does not solve pressure on a wetted body.';
 $('pressureRow').hidden=$('inputMode').value==='sigma';$('sigmaRow').hidden=$('inputMode').value!=='sigma';
 for(const id of ['naca','alpha','chord'])$(id).disabled=!hydro;
 $('radius').disabled=hydro;for(const id of ['bodyRadius','bodyLength'])$(id).disabled=!body;
 $('pressure').disabled=$('inputMode').value==='sigma';$('sigma').disabled=$('inputMode').value!=='sigma';
 const bem=$('method').value==='bem';$('longRow').hidden=hydro||!bem;
 const old=+$('mesh').value,options=hydro?[0,1,2]:[0,32,64,128];
 if([...$('mesh').options].map(o=>+o.value).join(',')!==options.join(','))$('mesh').replaceChildren(...options.map(v=>new Option(hydro?['Automatic','Standard','2× finer'][v]:v===0?'Automatic':String(v),String(v))));
 const next=options.includes(old)?old:0;$('mesh').value=String(next);
 if(next!==old&&bem)setupAdjustment=hydro?'Hydrofoil: the mesh is automatic, a standard solution followed by a 2× finer check. Flow inputs are unchanged.':next===0?'Automatic disk mesh starts at 32 cavity bands and may retry 128 if only the field audit fails. The same total time budget and flow inputs are retained.':`Mesh ${next>old?'raised':'adjusted'} from ${old} to ${next} cavity bands for the axisymmetric BEM. Flow inputs are unchanged.`;
 $('mesh').disabled=!bem;$('budget').disabled=!bem;$('numericalSettings').hidden=!bem;
 $('setupNote').textContent=setupAdjustment;
 for(const link of document.querySelectorAll('[data-geometry-view]')){
  const current=link.dataset.geometryView===(hydro?'hydrofoil':'axisymmetric');
  if(current)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
 }
 viewState[hydro?'hydrofoil':'axisymmetric']={geometry,method:$('method').value};
 $('pageTitle').textContent=hydro?'Hydrofoil':'Disk, cone and cylinder';$('pageNote').textContent=hydro?'Steady cavity on a two-dimensional section':'Steady cavity behind a body in axial flow';
 $('geometryNote').textContent=hydro?'Steady 2-D section. The angle of attack applies to this section.':geometry==='cone'?'Axisymmetric cone in axial flow. The apex angle is the full included angle; a 2-D triangular wedge is a different problem.':geometry==='cylinder'?'Cylinder downstream of the nose separation plane. Afterbody length excludes the nose; clearance is geometric, without a wetted-cylinder flow solution.':geometry==='disk-cylinder'?'Sharp front disk with a dry cylindrical afterbody inside the cavity. Axial flow only (α = 0°). Body intersection is checked.':'Sharp circular disk in axial flow (α = 0°). Cone and cylinder geometries are selectable, with an explicit source-model analytical method.';
 $('methodNote').textContent=incompatible?'The selected boundary-element method does not apply to this geometry. Choose the analytical estimate explicitly; it does not solve pressure on the wetted body.':analytical?(cone?'Algebraic formulas, not a flow calculation. Cone drag: '+CONE_FORMULAS[$('coneEnvelopeModel').value].drag+', published for '+coneRange(CONE_FORMULAS[$('coneEnvelopeModel').value])+'. '+CONE_FORMULAS[$('coneEnvelopeModel').value].size+' Eq. 51 main envelope; finite-σ accuracy is unqualified.':'Source-model drag and a low-σ main-envelope estimate. A finite endpoint is retained; it is not a physical closure.'):!bem?'Semenenko disk correlation, σ = 0.012–0.057. Immediate semiempirical envelope with a finite endpoint.':hydro?'Cavity panel method for NACA four-digit sections, symmetric or cambered. The regime is a result: fully wetted, partial cavity or supercavity.':'Disk BEM with an artificial rear image disk. The length bracket expands automatically when needed. A numerical-range or field failure is not a physical no-cavity result.';
 try{const f=CavitationFluid.target({mode:$('inputMode').value,temperatureC:+$('temperature').value,U:+$('speed').value,pInf:+$('pressure').value*1000,sigma:+$('sigma').value});$('fluidInfo').textContent=`σ = ${number(f.sigma)} · ρ = ${number(f.rho)} kg/m³ · pv = ${number(f.pc/1000)} kPa · absolute p∞ = ${number(f.pInf/1000)} kPa`;$('rangeNote').textContent=analytical&&cone?coneRangeText($('coneEnvelopeModel').value,+$('coneAngle').value,f):'';}catch(e){$('fluidInfo').textContent=e.message;$('rangeNote').textContent='';}
 $('rangeNote').hidden=!$('rangeNote').textContent;
}
function stop(){worker?.terminate();worker=null;clearInterval(timer);timer=null;$('solve').disabled=false;$('cancel').disabled=true;for(const id of ids)$(id).disabled=false;controls();}
function clearOutput(){result=null;fluid=null;figures={};$('output').hidden=true;for(const id of ['geometryPlot','pressurePlot','numbers','raw'])$(id).innerHTML='';for(const id of ['csv','figures'])$(id).disabled=true;$('nextSteps').hidden=true;renderInputPreview();showTests(null);}
function invalidate(){uiRevision++;stop();clearOutput();$('elapsed').textContent='';status('Inputs changed. Solve to recompute the selected problem.');}
function error(message){status(message,'error');$('errorText').textContent=message;if(!$('errorDialog').open)$('errorDialog').showModal();}
function failRun(message,request){
 stop();clearOutput();
 result={request,result:{status:'worker-error',acceptedForDisplay:false,cavityPresent:false,message},fluid:request.flow};
 $('elapsed').textContent='Calculation stopped after '+((performance.now()-started)/1000).toFixed(1)+' s';
 error(message.replace(/[.!?]?$/,'.')+' No completed result is accepted. Your inputs are retained; retry or load an example.');
}
function resultMessage(r,f,request){
 if(panelResult(r))return CavityPanelView.message(r,request.foil.alpha);
 if(request.geometry==='hydrofoil'){
  const angle='α = '+number(request.foil.alpha)+'°';
  if(r.status==='fully-wetted'&&r.code==='NO_CAVITY_REQUIRED')return 'No cavity is predicted for these conditions ('+angle+'). The fully wetted calculation stays above cavity pressure on both checked meshes.';
  if(r.code==='LOWER_SURFACE_BELOW_CAVITY_PRESSURE')return 'Preflight stopped at '+angle+': lower-surface pressure in the fully wetted estimate crosses cavity pressure. No cavity solve was attempted for this case.';
  if(r.code==='UPPER_SHEET_ONLY')return 'This calculation stopped at '+angle+' because the current model only attempts an upper attached sheet at positive incidence. No cavity solve was attempted for this case.';
  if(r.status==='budget-exhausted'||r.code==='TIME_BUDGET')return 'Cavity solve at '+angle+' reached its time budget. No converged cavity is shown. Your inputs are unchanged.';
  if(r.code==='TARGET_SIGMA_ROOT_NOT_RESOLVED')return 'Cavity solve at '+angle+' did not resolve the requested σ = '+number(f.sigma)+' within this model’s search. No accepted cavity is shown; diagnostic trials are retained below.';
  if(r.acceptedForDisplay&&r.cavityPresent)return 'Cavity solved at '+angle+'; the research result passed the declared sampled checks. Mesh convergence and experimental accuracy are not established.';
  if(!r.acceptedForDisplay)return 'Cavity not solved at '+angle+'. '+(r.reason||r.message||r.code||r.status);
  return r.message||r.reason||r.status;
 }
 if(request.method==='analytical')return !r.ok?'No estimate for these inputs. '+(request.geometry!=='disk'&&request.geometry!=='disk-cylinder'&&(request.geometry==='cone'||request.cavitator.cylinderNose==='cone')&&coneRangeText(request.cavitator.coneEnvelopeModel,request.cavitator.coneAngleDeg,f)||(r.errors||[r.status]).join(' ')+' Use a case within the source domain or load an example.')+' Your inputs are unchanged.':r.body&&!r.body.dryContained?'The estimated main envelope does not contain the full cylinder. Its profile is diagnostic only; no gas volume is admitted.':'Analytical estimate evaluated in its stated algebraic and drag domains. The main envelope has finite endpoints and no physical closure.';
 if(['UNSUPPORTED_TARGET','NUMERICAL_DOMAIN_EXHAUSTED'].includes(r.status)){
  const range=r.search?.endpointSigmaRange;
  const lengths=r.search?.lengthDomain, validRange=Array.isArray(range)&&range.length===2&&range.every(v=>Number.isFinite(v)&&v>0);
  const speedSpan=validRange&&f.mode==='physical'?`; at this pressure and temperature these endpoints correspond to U ≈ ${number(Math.sqrt(2*(f.pInf-f.pc)/(f.rho*range[1])))}–${number(Math.sqrt(2*(f.pInf-f.pc)/(f.rho*range[0])))} m/s`:'';
  return `Target σ = ${number(f.sigma)} is outside this completed numerical search${validRange?`; fresh endpoint values span σ ≈ ${number(range[0])}–${number(range[1])}`:''}${lengths?` over image L/R = ${number(lengths[0])}–${number(lengths[1])}`:''}${speedSpan}. This is not a speed limit or evidence that no physical cavity exists. Flow inputs are unchanged. See Inputs & model limits for the available BEM and source-model ranges.`;
 }
 if(request.method==='reference')return r.ok?(r.body&&!r.body.dryContained?'The cylinder is not fully contained. The reference envelope remains a diagnostic only; no gas volume is admitted.':'Semiempirical reference evaluated in its published σ range. This is not a new BEM prediction.'):(r.errors||[r.status]).join(' ');
 return r.ok?'Target σ, shape equations and independent field screens passed.'+(r.search?.expansionSteps?.length?' The numerical length bracket expanded automatically.':'')+(r.meshSelection?.attemptedResolutions?.length>1?' A finer 128-band solve was required; the failed 32-band audit is retained.':'')+' The rear image disk is an artificial closure.':(r.errors||[r.status]).join(' ');
}
/* Keeps what a chart of a result shows: for its place on the page, for another width of the window and, at full width, for the saved file. */
function plot(id,...content){figures[id]=content;}
/* The charts of a result stand side by side where there is room: first which of them there are, then each at the width it gets. */
function drawFigures(){const two=Boolean(figures.geometryPlot&&figures.pressurePlot);$('output').classList.toggle('one-chart',!two);for(const id of ['geometryPlot','pressurePlot'])$(id).hidden=!figures[id];for(const id in figures)$(id).innerHTML=chart(place(id),...figures[id]);}
function saved(id){if(!figures[id])return $(id).innerHTML;const box=document.createElement('div');box.innerHTML=chart(FULL,...figures[id]);return box.innerHTML;}
FigureFit.watch(()=>CHARTS.map(place).join(),()=>{drawFigures();if(!$('inputPreview').hidden)drawInput();drawTests();});
/* A chart W units wide with round numbers on the axes. Below the full width the title may take several lines, the legend as many rows as it needs, and the margins follow the numbers.
   A series is a line; with mark 'ring', 'dot' or 'band' it is a set of points or the area inside its points. range: ends of the horizontal axis; zero: the vertical axis holds 0; label: text at the right end of a line. */
const SAMPLE={ring:(v,x,y,r)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${v.color}" stroke-width="1.8"`,dot:(v,x,y,r)=>`<circle cx="${x}" cy="${y}" r="${r+1}" fill="${v.color}" stroke="#fff" stroke-width="1.6"`,band:v=>`fill="${v.color}" fill-opacity=".25" stroke="${v.color}" stroke-width="1.6" ${v.dotted?'stroke-dasharray="2 3"':''}/>`};
function chart(W,title,series,{equal=false,xlabel='x (mm)',ylabel='r (mm)',shade=false,fills=[],range=null,zero=false,tall=false}={}){
 const all=series.flatMap(s=>s.points).filter(p=>p.every(Number.isFinite));if(!all.length)return '<p>No finite curve is available.</p>';
 const full=W===FULL,size=full?16:17.5,named=series.filter(v=>v.name),long=t=>FigureFit.measure(String(t),size,SANS),longest=list=>Math.ceil(Math.max(0,...list.map(long))),tags=series.filter(v=>v.label);
 const head=full?[title]:FigureFit.lines(title,W-40,21,SANS,'600'),down=24*(head.length-1),spot=FigureFit.rows(named.map(v=>32+long(v.name)),20,W-12,24);
 const m={l:60,r:25,t:76+down+24*Math.max(full?1:0,...spot.map(v=>v.row)),b:55};
 let ax=Math.min(...all.map(p=>p[0])),bx=Math.max(...all.map(p=>p[0])),ay=Math.min(...all.map(p=>p[1])),by=Math.max(...all.map(p=>p[1])),w,h,x0,x1,y0,y1,xs,ys;
 if(range)[ax,bx]=range;if(zero){ay=Math.min(0,ay);by=Math.max(0,by);}
 if(ax===bx)bx=ax+1;if(ay===by){ay-=.01;by+=.01;}let pad=(by-ay)*.08;if(!zero||ay<0)ay-=pad;if(!zero||by>0)by+=pad;
 const frame=()=>{w=W-m.l-m.r;h=tall?Math.max(210,Math.min(300,Math.round((full?.36:.7)*w))):full?equal?265:195:Math.max(170,Math.min(equal?250:270,Math.round(.42*w)));[x0,x1,y0,y1]=[ax,bx,ay,by];
  if(equal){const yr=Math.max(y1-y0,(x1-x0)*h/w),xm=(x0+x1)/2,ym=(y0+y1)/2;y0=ym-yr/2;y1=ym+yr/2;x0=xm-yr*w/h/2;x1=xm+yr*w/h/2;}
  ys=View3D.ticks(y0,y1,h>220?5:4);if(ys.length<3)ys=View3D.ticks(y0,y1,6);for(let n=8;n>1;n--){xs=View3D.ticks(x0,x1,n);if(xs.length>1&&longest(xs)+14<=(xs[1]-xs[0])/(x1-x0)*w||n===2)break;}};
 for(let i=0;i<4;i++){frame();m.l=44+longest(ys);m.r=Math.max(25,tags.length?12+longest(tags.map(v=>v.label)):0,6+Math.ceil(long(xs.at(-1))/2)-(x1-xs.at(-1))/(x1-x0)*w);}frame();
 const H=m.t+h+m.b,X=x=>m.l+(x-x0)/(x1-x0)*w,Y=y=>m.t+h-(y-y0)/(y1-y0)*h,at=p=>X(p[0]).toFixed(2)+','+Y(p[1]).toFixed(2),real=p=>p.every(Number.isFinite);
 let s=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}"><rect width="100%" height="100%" fill="#fff"/><g font-family="${SANS}" font-size="${size}" fill="#1e2a35">${head.map((t,i)=>`<text x="20" y="${27+24*i}" font-size="21" font-weight="600">${esc(t)}</text>`).join('')}`;
 named.forEach((v,i)=>{const {x,row}=spot[i],y=53+down+24*row;s+=(v.mark==='band'?`<rect x="${x}" y="${y-6}" width="25" height="12" `+SAMPLE.band({...v,dotted:false}):v.mark?SAMPLE[v.mark](v,x+12.5,y,5)+'/>':`<path d="M${x} ${y}h25" stroke="${v.color}" stroke-width="3" ${v.dash?'stroke-dasharray="6 4"':''}/>`)+`<text x="${x+32}" y="${y+5}">${esc(v.name)}</text>`;});
 s+=`<path d="${xs.map(x=>`M${X(x).toFixed(2)} ${m.t}v${h}`).join('')}${ys.map(y=>`M${m.l} ${Y(y).toFixed(2)}h${w}`).join('')}" stroke="#e1e7ed"/>`+xs.map(x=>`<text x="${X(x).toFixed(2)}" y="${H-30}" text-anchor="middle">${x}</text>`).join('')+ys.map(y=>`<text x="${m.l-9}" y="${(Y(y)+5).toFixed(2)}" text-anchor="end">${y}</text>`).join('');
 if(shade&&series[0]?.points.length)s+=`<polygon points="${series[0].points.map(at).join(' ')} ${series[0].points.slice().reverse().map(p=>at([p[0],-p[1]])).join(' ')}" fill="#dbe9f8"/>`;
 for(const v of fills)s+=`<polygon points="${v.points.filter(real).map(at).join(' ')}" fill="${v.color}"/>`;
 for(const v of series)s+=v.mark==='band'?`<polygon points="${v.points.map(at).join(' ')}" `+SAMPLE.band(v):v.mark?v.points.map((p,i)=>SAMPLE[v.mark](v,X(p[0]).toFixed(2),Y(p[1]).toFixed(2),full?5:6)+`><title>${esc(v.titles[i])}</title></circle>`).join(''):`<polyline points="${v.points.filter(real).map(at).join(' ')}" fill="none" stroke="${v.color}" stroke-width="${v.width||2.4}" stroke-linejoin="round" ${v.dash?'stroke-dasharray="6 4"':''}/>`;
 if(tags.length){const t=tags.map(v=>({y:Y(v.points.at(-1)[1]),text:v.label})).sort((a,b)=>a.y-b.y);for(let k=0;k<30;k++)for(let i=1;i<t.length;i++){const d=size+1-t[i].y+t[i-1].y;if(d>0){t[i].y+=d/2;t[i-1].y-=d/2;}}s+=t.map(v=>`<text x="${m.l+w+7}" y="${(v.y+5).toFixed(2)}">${esc(v.text)}</text>`).join('');}
 return s+`<rect x="${m.l}" y="${m.t}" width="${w}" height="${h}" fill="none" stroke="#8795a3"/><text x="${m.l+w/2}" y="${H-6}" text-anchor="middle">${esc(xlabel)}</text><text transform="translate(19 ${m.t+h/2})rotate(-90)" text-anchor="middle">${esc(ylabel)}</text></g></svg>`;
}
/* ---- The 3-D picture. It shows the curves of the input or of the result: a section drawn over a span, a meridian turned around the axis. Nothing is calculated for it. ---- */
const view=globalThis.View3D?.open($('view3d'),{file:'cavitation-view.png'})||null,V=globalThis.View3D,FAINT=[.06,.36,.68,.3];
const middle=parts=>{const [a,b]=V.extent(parts,[1,0,0,0,1,0,0,0,1]);return [(a[0]+b[0])/2,(a[1]+b[1])/2,0];},flowText=f=>'U = '+number(f.U)+' m/s · σ = '+number(f.sigma);
/* The section as a wing piece of span `span`; cp(side, x/c) gives the colour of its surface where a pressure is known. */
function wing(section,chord,span,cp){
 const h=span/2,p=section.slice(),last=p[p.length-1];if(Math.hypot(p[0][0]-last[0],p[0][1]-last[1])>1e-6*chord)p.push(p[0]);
 const nose=p.reduce((b,v,i)=>v[0]<p[b][0]?i:b,0),mean=a=>a.reduce((t,v)=>t+v[1],0)/a.length,upperFirst=mean(p.slice(0,nose))>mean(p.slice(nose)),end=z=>p.map(v=>[v[0],v[1],z]),parts=[{shape:V.flat(p,h,1),colour:V.CUT},{shape:V.flat(p,-h,-1),colour:V.CUT}];
 for(const z of [h,-h])parts.push({shape:V.line(end(z)),colour:V.LINE,width:1.5});
 if(!cp)parts.push({shape:V.extrude(p,-h,h,{closed:true}),colour:V.STEEL});
 else{
  const {range,of}=cp,scale=Array.from({length:range.count},(_,i)=>V.colour(range.lo+(i+.5)*range.step,range)),value=(v,i)=>Math.max(.0005,Math.min(.9995,(of(i<nose===upperFirst?'upper':'lower',v[0]/chord)-range.lo)/(range.hi-range.lo)));
  parts.push({shape:V.extrude(p,-h,h,{closed:true,values:p.map(value)}),kind:'scale',scale},{shape:V.extrude(p,-h,h,{closed:true}),colour:V.STEEL,instead:true});
  parts.legend={title:'Cp',range,scale,labels:range.labels};
 }
 return parts;
}
function foilPicture(request,r){
 const c=request.foil.chord*1000,span=1.15*c,a=request.foil.alpha*Math.PI/180,g=CavityPanelView.geometry(r,c),s=r.acceptedForDisplay&&r.solutions[0],p=s?s.pressure:r.acceptedForDisplay?r.pressure:null;if(!g.series.length)return null;
 let cp=null;if(p){
  const sorted={upper:p.upper.slice().sort((x,y)=>x[0]-y[0]),lower:p.lower.slice().sort((x,y)=>x[0]-y[0])},all=[...p.upper,...p.lower].map(v=>v[1]),of=(side,x)=>{const q=sorted[side];let i=1;while(i<q.length-1&&q[i][0]<x)i++;const [x0,y0]=q[i-1],[x1,y1]=q[i];return x1>x0?y0+(y1-y0)*Math.max(0,Math.min(1,(x-x0)/(x1-x0))):y0;};
  cp={range:V.bands(Math.min(...all),Math.max(...all)),of};
 }
 const parts=wing(g.series[0].points,c,span,cp),h=span/2,curves=g.series.slice(1).map(v=>v.points),glass={kind:'glass',colour:V.GLASS,cavity:true},edge={colour:V.CAVITY,over:true,cavity:true},legend=parts.legend,notes=[];
 for(const q of curves){parts.push({...glass,shape:V.extrude(q,-h,h)});for(const z of [h,-h])parts.push({...edge,shape:V.line(q.map(v=>[...v,z])),width:z>0?2:1.2});for(const v of [q[0],q.at(-1)])parts.push({...edge,shape:V.line([[...v,-h],[...v,h]]),width:1.2});for(const v of V.stations(q,9))parts.push({...edge,colour:FAINT,shape:V.line([[...v,-h],[...v,h]]),width:1});}
 for(const f of g.fills)if(f.points!==g.series[0].points)for(const z of [.998*h,-.998*h])parts.push({...glass,shape:V.flat(f.points,z,Math.sign(z))});
 if(s){const e=curves[0].at(-1);notes.push({at:[e[0],e[1],h],text:'x/c '+s.length.toFixed(3),dx:8,dy:20,cavity:true});}
 const d=[Math.cos(a),Math.sin(a),0],tip=[-.14*c,-.14*c*Math.tan(a),0];parts.push(...V.stream(tip,d,.26*c,[0,0,.42*span]));notes.push({at:[tip[0]-.26*c*d[0],tip[1]-.26*c*d[1],.42*span],text:'U',dx:-7,dy:4,align:'right'});
 return {parts,legend,notes,centre:middle(parts),unit:'mm',title:[g.title,'NACA '+r.geometry.naca+' · chord '+number(c)+' mm · α = '+number(request.foil.alpha)+'°',flowText(request.flow)],label:'Three-dimensional picture: '+g.title,
  foot:['Span '+number(span)+' mm drawn for the picture only. The calculation is two-dimensional.']};
}
/* Nose, afterbody and cavity of the axisymmetric cases. cavity: {points [x, r] in mm, accepted, rear (artificial disk) or open (finite endpoint)}. */
function bodyPicture(request,title,lines,foot,cavity){
 const R=request.disk.radius*1000,kind=request.geometry,cone=kind==='cone'||kind==='cylinder'&&request.cavitator.cylinderNose==='cone',tipX=cone?-R/Math.tan(request.cavitator.coneAngleDeg*Math.PI/360):0,parts=[];
 parts.push({shape:V.revolve(cone?[[tipX,0],[0,R],[0,0]]:[[0,0],[0,R]]),colour:V.STEEL,near:!cone},{shape:V.line(V.ring(0,R),{closed:true}),colour:V.LINE,width:1.6});
 if(kind==='disk-cylinder'||kind==='cylinder'){const b=request.disk.bodyRadius*1000,L=request.disk.bodyLength*1000;parts.push({shape:V.revolve([[0,b],[L,b],[L,0]]),colour:V.DARK},{shape:V.line(V.ring(L,b),{closed:true}),colour:V.LINE,width:1.2});}      // open at the nose, which closes it and is drawn nearer: two faces in one plane would show speckles
 if(cavity){
  const q=cavity.points,end=q.at(-1),colour=cavity.accepted?V.GLASS:V.REJECTED,ink=cavity.accepted?V.CAVITY:[.72,.13,.13];parts.push({shape:V.revolve(q),kind:'glass',colour,cavity:true});
  for(const v of [q[0],end])parts.push({shape:V.line(V.ring(...v),{closed:true}),colour:cavity.rear&&v===end?V.BROWN:ink,width:cavity.rear&&v===end?2:1.4,dash:v===end?end[1]*.16:0,over:true,cavity:true});
  for(const v of V.stations(q,11))parts.push({shape:V.line(V.ring(...v),{closed:true}),colour:[...ink,.3],width:1,over:true,cavity:true});
  if(cavity.rear)parts.push({shape:V.revolve([[end[0],0],end]),kind:'glass',colour:[.72,.52,.22,.22],cavity:true});
 }
 const centre=middle(parts),[a,b]=V.extent(parts,[1,0,0,0,1,0,0,0,1]),long=Math.max(.9*R,.085*(b[0]-a[0])),tip=[tipX-.45*long,0,0];parts.push(...V.stream(tip,[1,0,0],long,[0,Math.max(.7*R,.3*long),0]));
 return {parts,centre,unit:'mm',title:[title,...lines],label:'Three-dimensional picture: '+title,foot,notes:[{at:[tip[0]-long,0,0],text:'U',dx:-7,dy:4,align:'right'}],poses:{iso:[.62,.36]}};
}
const bodyLines=request=>{const g=request.geometry,R=number(request.disk.radius*1000)+' mm',b=['disk-cylinder','cylinder'].includes(g)?' · cylinder '+number(request.disk.bodyRadius*1000)+' × '+number(request.disk.bodyLength*1000)+' mm':'',cone=g==='cone'||g==='cylinder'&&request.cavitator.cylinderNose==='cone';return [(cone?number(request.cavitator.coneAngleDeg)+'° cone, radius ':'Disk, radius ')+R+b,flowText(request.flow)];};
/* Picture of a solved case, or of the input where the result has no curve of its own. */
function picture(r,request){
 if(!view)return;
 try{
  let model=null;
  if(panelResult(r))model=foilPicture(request,r);
  else if(request.geometry!=='hydrofoil'){
   const admitted=r.ok&&(!r.body||r.body.dryContained),mm=a=>a.map(v=>[v.x*1000,v.r*1000]),foot=['The curve of the result turned around the axis.'];
   if(request.method==='analytical'&&r.ok)model=bodyPicture(request,'Analytical main envelope',bodyLines(request),['Estimated envelope with finite endpoints, turned around the axis. It has no physical closure.'],{points:mm(r.profile.main),accepted:admitted});
   else if(request.method==='reference'&&r.ok)model=bodyPicture(request,'Disk cavity reference',bodyLines(request),['Published envelope with a finite endpoint, turned around the axis.'],{points:mm([...r.profile.front,...r.profile.main]),accepted:admitted});
   else if(r.final?.nodes)model=bodyPicture(request,r.ok?'Forward BEM cavity':'Nonaccepted BEM trial',bodyLines(request),['The solved curve turned around the axis. The rear disk (brown) is an artificial closure.'],{points:mm(r.profile.full),accepted:admitted,rear:true});
  }
  if(model)view.show(model);
 }catch(e){view.hide();}
}
/* The input geometry as a picture, next to its outline with axes. */
function inputPicture(kind){
 if(!view)return;const foot=['Input geometry only. No cavity or pressure has been calculated.'];
 if(kind==='hydrofoil'){
  const g=HydrofoilCavitation.parseNaca($('naca').value.trim()),c=+$('chord').value,a=(+$('alpha').value||0)*Math.PI/180,span=1.15*c,d=[Math.cos(a),Math.sin(a),0],tip=[-.14*c,-.14*c*Math.tan(a),0],parts=wing(ForwardHydrofoilCavitation.pointsFor(g,64).map(q=>[q[0]*c,q[1]*c]),c,span,null),centre=middle(parts);parts.push(...V.stream(tip,d,.26*c,[0,0,.42*span]));
  view.show({parts,centre,unit:'mm',title:['Input geometry','NACA '+$('naca').value.trim()+' · chord '+number(c)+' mm · α = '+number(+$('alpha').value)+'°'],label:'Three-dimensional picture of the input section',foot,notes:[{at:[tip[0]-.26*c*d[0],tip[1]-.26*c*d[1],.42*span],text:'U',dx:-7,dy:4,align:'right'}]});
 }else{
  const request={geometry:kind,disk:{radius:+$('radius').value/1000,bodyRadius:+$('bodyRadius').value/1000,bodyLength:+$('bodyLength').value/1000},cavitator:{coneAngleDeg:+$('coneAngle').value,cylinderNose:$('cylinderNose').value},flow:{U:0,sigma:0}};
  view.show(bodyPicture(request,'Input geometry',bodyLines(request).slice(0,1),foot));
 }
}
function renderInputPreview(){$('inputPreview').hidden=false;const drawn=drawInput();if(drawn)try{inputPicture($('geometry').value);}catch(e){view?.hide();}else view?.hide();}
function drawInput(){
 const target=$('inputPreview');
 try{
  const kind=$('geometry').value,series=[];let note='Input geometry only. No cavity or pressure calculation has been completed.';
  if(kind==='hydrofoil'){
   const g=HydrofoilCavitation.parseNaca($('naca').value.trim()),c=+$('chord').value;
   if(!(Number.isFinite(c)&&c>0))throw Error('Enter a positive chord to preview the hydrofoil.');
   series.push({name:'NACA '+$('naca').value.trim(),color:'#202b37',points:ForwardHydrofoilCavitation.pointsFor(g,64).map(q=>[q[0]*c,q[1]*c])});
  }else{
   const R=+$('radius').value,rb=+$('bodyRadius').value,L=+$('bodyLength').value;
   if(!(Number.isFinite(R)&&R>0))throw Error('Enter a positive separation radius to preview the body.');
   const cone=kind==='cone'||kind==='cylinder'&&$('cylinderNose').value==='cone';
   if(cone){const a=+$('coneAngle').value;if(!(a>=30&&a<=180))throw Error('Use a full cone apex angle from 30° to 180°.');const x=-R/Math.tan(a*Math.PI/360);series.push({name:'Specified axisymmetric cone',color:'#202b37',points:[[x,0],[0,R],[0,-R],[x,0]]});}
   else series.push({name:'Specified circular disk / flat nose',color:'#202b37',points:[[0,-R],[0,R]]});
   if(kind==='disk-cylinder'||kind==='cylinder'){
    if(!(Number.isFinite(rb)&&rb>0&&Number.isFinite(L)&&L>0))throw Error('Enter positive cylinder radius and length.');
    series.push({name:'Specified cylindrical afterbody',color:'#5a6570',points:[[0,rb],[L,rb],[L,-rb],[0,-rb]]});
    note+=' A cavity must contain the afterbody; this outline does not establish dry containment.';
   }
  }
  target.innerHTML=chart(place('inputPreview'),'Input geometry · no cavity result',series,{equal:true,ylabel:kind==='hydrofoil'?'y (mm)':'r (mm)'})+'<figcaption>'+esc(note)+'</figcaption>';return true;
 }catch(e){target.innerHTML='<figcaption>'+esc(e.message)+' No result is displayed.</figcaption>';return false;}
}
function showGuidance(r,request){
 const el=$('nextSteps');let text='';
 if(panelResult(r))text=CavityPanelView.guidance(r);
 else if(request.geometry==='hydrofoil'){
  if(r.status==='fully-wetted')text='No attached cavity is required by both checked potential-flow meshes. This is a computed no-cavity classification, not an experimental inception test.';
  else if(r.code==='LOWER_SURFACE_BELOW_CAVITY_PRESSURE'||r.code==='UPPER_SHEET_ONLY')text='This flow needs a cavity topology outside the current single upper partial-sheet model. The solver has not proved that cavitation is absent; keep these inputs for diagnostics.';
  else if(!r.acceptedForDisplay)text='No accepted cavity was found. The current partial-sheet search covers length/c = 0.06–0.65; a failed or timed-out solve is not a no-cavity prediction. Save JSON to preserve the trials.';
 }
 if(request.geometry==='disk-cylinder'||request.geometry==='cylinder')text+=(text?' ':'')+'The afterbody is admitted only when fully inside the computed gas envelope; wetted-cylinder flow and reattachment are not solved.';
 el.hidden=!text;el.textContent=text;
}
function responseMatchesFlow(fluid,request){
 return ['U','pInf','temperatureC','sigma'].every(k=>Number.isFinite(fluid[k])&&Number.isFinite(request.flow[k])&&Math.abs(fluid[k]-request.flow[k])<=2e-12*Math.max(1,Math.abs(request.flow[k])));
}
function rows(data){return '<table><tbody>'+data.map(([k,v])=>`<tr><th>${esc(k)}</th><td>${esc(typeof v==='number'?number(v):v)}</td></tr>`).join('')+'</tbody></table>';}
function againstMeasurements(r,request){
 if(request.geometry==='hydrofoil')return panelResult(r)?MeasuredError.hydrofoil(r):null;
 return !r.ok?null:request.method==='analytical'?MeasuredError.analytical(r):request.method==='reference'?MeasuredError.reference():MeasuredError.disk();
}
/* ---- The window "Against measurements": tests next to what this page gives for the same body (measured-charts.js). What the user chose there stays until the section, the angle or the body changes. ---- */
let testCase=null,testInputs='',testView=null;
function choices(id,list){const e=$(id),old=e.value;if([...e.options].map(o=>o.value).join()!==list.map(v=>v.id).join())e.replaceChildren(...list.map(v=>new Option(v.name,v.id)));if(!list.some(v=>String(v.id)===old))return false;e.value=old;return true;}
function drawTests(){
 $('testsFigure').hidden=$('testValues').hidden=false;const kind=MeasuredCharts.subject({geometry:$('geometry').value,cavitator:{cylinderNose:$('cylinderNose').value}}),naca=$('naca').value.trim(),alpha=parseFloat($('alpha').value),inputs=[kind,naca,alpha].join();
 choices('testQuantity',MeasuredCharts.quantities(kind));const quantity=$('testQuantity').value;$('testAngleRow').hidden=kind!=='foil';
 if(kind==='foil'){const kept=choices('testAngle',MeasuredCharts.angles(quantity).map(a=>({id:a,name:String(a).replace('-','−')+'°'})));if(!kept||inputs!==testInputs)$('testAngle').value=MeasuredCharts.nearest(quantity,naca,alpha);}
 testInputs=inputs;testView=MeasuredCharts.view(kind,quantity,+$('testAngle').value,testCase,$('coneEnvelopeModel').value);
 $('tests').innerHTML=chart(place('tests'),testView.title,testView.series,testView.options);$('testNote').textContent=testView.note;$('testTable').innerHTML=MeasuredCharts.table(testView);$('testFoot').textContent=testView.foot;$('testFoot').hidden=!testView.foot;
}
function showTests(at){testCase=at;drawTests();}
function show(r,f,request){
 result={request,result:r,fluid:f};fluid=f;$('output').hidden=false;$('raw').textContent=panelResult(r)?CavityPanelView.diagnostics(r):JSON.stringify(r,null,2);$('csv').disabled=!(panelResult(r)&&r.acceptedForDisplay||r.final?.nodes?.length||r.profile?.main?.length||r.status==='fully-wetted'&&r.points?.length||r.cavity?.height?.length||r.diagnosticCandidate?.height?.length);$('figures').disabled=false;
 const hydro=request.geometry==='hydrofoil',ref=request.method==='reference',analytical=request.method==='analytical',accepted=hydro?r.acceptedForDisplay:r.ok&&(!r.body||r.body.dryContained);
 status(resultMessage(r,f,request),accepted?'ready':'error');showGuidance(r,request);MeasuredError.show($('measuredError'),againstMeasurements(r,request));
 let values=[['Input σ',f.sigma],['Speed (m/s)',f.U],['Absolute ambient pressure (kPa)',f.pInf/1000],['Temperature (°C)',f.temperatureC]];
 figures={};$('pressurePlot').innerHTML='';$('geometryPlot').innerHTML='';$('modelSource').textContent='';$('modelSource').hidden=true;$('modelWarnings').hidden=true;$('modelWarnings').innerHTML='';
 if(panelResult(r)){
  const g=CavityPanelView.geometry(r,request.foil.chord*1000),p=CavityPanelView.pressure(r);
  if(g.series.length)plot('geometryPlot',g.title,g.series,{equal:true,ylabel:'y (mm)',fills:g.fills});
  if(p)plot('pressurePlot',p.title,p.series,{xlabel:'x/c',ylabel:'Signed Cp'});
  values.push(['Status',r.status],...CavityPanelView.rows(r,request.foil.chord,f));$('caption').textContent=CavityPanelView.caption(r);
 }else if(hydro){
  const c=request.foil.chord*1000,raw=r.cavity||r.diagnosticCandidate,wet=r.wetPreflight?.fine;
  const original=raw?.original||r.points||wet?.points;
  const series=original?[{name:'Original hydrofoil',color:'#202b37',points:original.map(p=>[p[0]*c,p[1]*c])}]:[];
  if(raw?.height)series.push({name:r.acceptedForDisplay?'Computed cavity':'Rejected trial only',color:r.acceptedForDisplay?'#075eb7':'#b82028',points:raw.height.map(p=>[p.x*c,p.y*c])});
  plot('geometryPlot',r.cavityPresent?'Computed attached sheet':r.acceptedForDisplay?'No cavity predicted · fully wetted section':'Cavity not solved · diagnostic trial only',series,{equal:true,ylabel:'y (mm)'});
  const upperCount=raw?2*raw.options.resolution+Math.max(8,Math.round(raw.options.resolution/3)):null;
  const panels=(raw?.panels||r.panels||wet?.panels||[]).map((p,k)=>({...p,surface:p.surface||(k<upperCount?'upper':'lower')}));
  if(panels.length)plot('pressurePlot',r.acceptedForDisplay?'Computed signed pressure coefficient':'Diagnostic trial Cp · not accepted',[
   {name:'Upper surface',color:'#075eb7',points:panels.filter(p=>p.surface==='upper').map(p=>[p.x,p.cp]).sort((a,b)=>a[0]-b[0])},
   {name:'Lower surface',color:'#b25d0b',points:panels.filter(p=>p.surface==='lower').map(p=>[p.x,p.cp]).sort((a,b)=>a[0]-b[0])},
   {name:'Cavity pressure −σ',color:'#333',dash:true,points:[[0,-f.sigma],[1,-f.sigma]]}
  ],{xlabel:'x/c',ylabel:'Signed Cp'});
  values.push(['Status',r.status],['Cavity present',r.cavityPresent?'YES':r.status==='fully-wetted'?'No cavity predicted':'Unresolved · not a no-cavity prediction'],['Solved length l/c',r.cavityPresent?r.root.length:'not reported'],['Numerical root residual',r.root?.residual??(r.status==='fully-wetted'?'not applicable · fully wetted':'unresolved')],['Cavity area per unit span (mm²)',r.cavityPresent?r.cavityArea.perUnitSpan_m2*1e6:'not reported']);
  $('caption').textContent=r.cavityPresent?'Computed steady 2-D research sheet. Sampled pressure and gap checks pass; smooth-contact derivative, mesh accuracy and experimental accuracy remain unqualified. Area is per unit span, not a 3-D cavity volume.':r.acceptedForDisplay?'Fully wetted on both checked meshes: no attached cavity is required by this potential-flow calculation. This is not an experimental inception prediction.':'No accepted physical cavity or volume. Failed trial values are retained in JSON and diagnostics. Initial guesses cannot override physical screens.';
 }else if(analytical&&r.ok){
  const p=r.profile.main.map(v=>[v.x*1000,v.r*1000]),color=accepted?'#075eb7':'#b82028';
  const s=[{name:accepted?'Main-envelope estimate':'Nonadmitted envelope trial',color,dash:true,points:p},{name:'Opposite meridian',color,dash:true,points:p.map(v=>[v[0],-v[1]])}];
  const nose=r.geometry?.cavitatorProfile?.map(v=>[v.x*1000,v.r*1000]);
  if(nose?.length)s.push({name:r.geometry.cavitatorKind==='cone'?'Cone nose':'Circular nose / disk',color:'#202b37',points:[...nose,...nose.slice().reverse().map(v=>[v[0],-v[1]])]});
  if(r.body)s.push({name:'Specified cylinder',color:'#444',points:[[0,r.body.radius*1000],[r.body.length*1000,r.body.radius*1000],[r.body.length*1000,-r.body.radius*1000],[0,-r.body.radius*1000]]});
  plot('geometryPlot','Analytical main envelope · finite endpoints',s,{equal:true});
  values.push(['Model',r.model],['Envelope dimension model',r.input.envelopeModel],['Dimension equations',r.dimensions.dimensionEquations],['Nose drag coefficient CD',r.drag.CD],['Nose drag force (N)',r.drag.force],['Drag equation / model',r.drag.equation+' / '+r.drag.model],['Estimated main-envelope length (mm)',r.dimensions.Lc*1000],['Estimated maximum radius (mm)',r.dimensions.Rmax*1000],['Estimated length / maximum diameter',r.dimensions.estimatedAspectRatio],['Finite endpoint radius (mm)',r.dimensions.endpoint.r*1000],['Estimated envelope-segment volume (cm³)',r.volume.envelopeSegment*1e6],['Gas envelope segment (cm³)',r.volume.gasEnvelopeSegment==null?'not admitted':r.volume.gasEnvelopeSegment*1e6],['Cylinder geometrically contained',r.body?r.body.dryContained?'YES · estimate':'NO':'no afterbody'],[r.body?.minimumClearanceCoversWholeBody===false?'Covered-segment minimum cylinder clearance (mm)':'Minimum cylinder clearance (mm)',r.body?r.body.minimumClearance*1000:'not applicable'],...(r.body?.minimumClearanceCoversWholeBody===false?[[ 'Uncovered afterbody length (mm)',r.body.uncoveredLength*1000],['Whole-body clearance','Not evaluated: afterbody extends beyond the estimated envelope']]:[]),['Source',r.source.author+', '+r.source.year+' · '+r.source.report],['Physical closure / profile validation','Not established']);
  $('caption').textContent='Source-model main envelope (Semenenko Eq. 51, κ = 1) with estimated dimensions and finite endpoint radius. Frontal and tail regions are not independently resolved. Nose drag excludes afterbody force; the segment volume is not a validated closed-cavity volume.';
 }else if(ref&&r.ok){
  const data=[...r.profile.front,...r.profile.main],p=data.map(v=>[v.x*1000,v.r*1000]),end=r.dimensions.Lc*1000;
  const s=[{name:'Reference envelope',color:'#075eb7',points:p},{name:'Opposite meridian',color:'#075eb7',points:p.map(v=>[v[0],-v[1]])},{name:'Disk',color:'#202b37',points:[[0,-request.disk.radius*1000],[0,request.disk.radius*1000]]}];
  if(request.geometry==='disk-cylinder')s.push({name:'Specified cylinder',color:'#444',points:[[0,request.disk.bodyRadius*1000],[request.disk.bodyLength*1000,request.disk.bodyRadius*1000],[request.disk.bodyLength*1000,-request.disk.bodyRadius*1000],[0,-request.disk.bodyRadius*1000]]});
  plot('geometryPlot','Disk cavity reference · original physical scale',s,{equal:true,shade:true});
  values.push(['Approximate reported length (mm)',end],['Maximum radius (mm)',r.dimensions.Rmax*1000],['Endpoint radius is finite (mm)',r.dimensions.endpoint.r*1000],['Cylinder clearance (mm)',r.body?r.body.minimumClearance*1000:'no afterbody'],['Envelope segment volume (cm³)',r.volume.envelopeSegment*1e6],['Gas envelope segment (cm³)',r.volume.gasEnvelopeSegment==null?'not reported':r.volume.gasEnvelopeSegment*1e6]);
  $('caption').textContent='Semenenko equations 31–34, fitted natural disk-cavity envelope. The approximate reported length is not the zero of the radius polynomial. No artificial zero or physical closure is added. Volume is an envelope segment, not a validated closed gas volume.';
 }else if(r.final?.nodes){
  const raw=r.final,R=request.disk.radius*1000,p=r.profile.full.map(v=>[v.x*1000,v.r*1000]),L=raw.L*R;
  const s=[{name:accepted?'BEM cavity':'Rejected diagnostic trial',color:accepted?'#075eb7':'#b82028',points:p},{name:'Opposite meridian',color:accepted?'#075eb7':'#b82028',points:p.map(v=>[v[0],-v[1]])},{name:'Physical disk',color:'#202b37',points:[[0,-R],[0,R]]},{name:'Artificial rear disk',color:'#9a641a',dash:true,points:[[L,-R],[L,R]]}];
  if(request.geometry==='disk-cylinder')s.push({name:'Cylindrical afterbody',color:'#444',points:[[0,request.disk.bodyRadius*1000],[request.disk.bodyLength*1000,request.disk.bodyRadius*1000],[request.disk.bodyLength*1000,-request.disk.bodyRadius*1000],[0,-request.disk.bodyRadius*1000]]});
  plot('geometryPlot',r.ok?'Forward BEM cavity · research result':'Nonaccepted BEM trial · diagnostic only',s,{equal:true,shade:accepted});
  values.push(['Length-search strategy',r.search?.lengthStrategy||r.input?.lengthStrategy||'bounded search'],['Computed image L/R search',r.search?.lengthDomain?.join('–')||'not available'],['Cavity bands',r.input?.Nc||request.settings.resolution],['Mesh choice',r.meshSelection?.mode==='automatic'?'Automatic · '+r.meshSelection.attemptedResolutions.join(' → '):'Manual'],['Achieved σ',r.achievedSigma],['Target σ residual',r.sigmaResidual],['Solved full image separation (mm)',L],['Maximum cavity radius (mm)',raw.Rmax*R],...(r.drag?[['Drag coefficient CD of the disk',r.drag.CD_directField]]:[]),...(r.drag?.force?[['Drag force of the disk (N)',r.drag.force]]:[]),['Independent max |un|/U',raw.fieldAudit.maxNormal_U],['Independent max |Cp+σ|',raw.fieldAudit.maxCavityDynamicCpResidual],['Cylinder dry-contained',r.body?r.body.dryContained?'YES':'NO':'no afterbody'],['Minimum cylinder clearance (mm)',r.body?r.body.minimumClearance*1000:'not applicable'],['Artificial image-envelope volume (cm³)',r.volume.fullEnvelope*1e6],['Gas envelope (cm³)',r.volume.gasEnvelopeSegment==null?'not admitted':r.volume.gasEnvelopeSegment*1e6]);
  const trace=raw.nodes.slice(raw.Nf,raw.Nf+raw.Nc+1).map((v,k)=>[v[0]*R,1-raw.gamma[k+raw.Nf]**2]);
  plot('pressurePlot','Free-surface pressure · solved trace', [{name:'Reconstructed Cp',color:'#075eb7',points:trace},{name:'Target −σ',color:'#333',dash:true,points:[[0,-f.sigma],[L,-f.sigma]]}],{ylabel:'Signed Cp'});
  $('caption').textContent='Full solved Riabouchinsky image geometry. The downstream disk is mathematical, not a physical cylinder base. The cylinder is permitted only when dry-contained; no wetted-cylinder or nonzero-incidence flow is inferred. Passing sampled equations does not establish experimental accuracy.';
 }else $('caption').textContent='No completed admitted curve. The target, search bounds and complete diagnostic records remain in Save JSON.';
 drawFigures();showTests(MeasuredCharts.solved(request,r));
 $('inputPreview').hidden=Boolean($('geometryPlot').innerHTML);if(!$('inputPreview').hidden)drawInput();picture(r,request);
 $('figures').disabled=!$('geometryPlot').querySelector('svg')&&!$('pressurePlot').querySelector('svg');
 if(r.source?.url&&/^https:\/\//.test(r.source.url)){$('modelSource').hidden=false;$('modelSource').innerHTML='Source: <a href="'+esc(r.source.url)+'" target="_blank" rel="noopener">'+esc(r.source.author||r.source.title)+' ('+esc(r.source.year||'source')+')</a>'+(analytical?' · drag Eq. '+esc(r.drag?.equation||'not evaluated')+'; main envelope Eq. 51':ref?' · disk reference Eqs. 31–34':'');}
 if(r.warnings?.length){$('modelWarnings').hidden=false;$('modelWarnings').innerHTML='<h2>Model warnings</h2><ul>'+r.warnings.map(w=>'<li>'+esc(w)+'</li>').join('')+'</ul>';}
 $('numbers').innerHTML=rows(values);$('elapsed').textContent='Finished in '+((performance.now()-started)/1000).toFixed(1)+' s';
}
$('settings').onsubmit=e=>{e.preventDefault();invalidate();let request;try{request=read();}catch(e){error(e.message);return;}
 started=performance.now();$('solve').disabled=true;$('cancel').disabled=false;for(const id of ids)$(id).disabled=true;
 status('Starting the direct problem. Cavity endpoints are internal unknowns.','running');timer=setInterval(()=>{const elapsed=(performance.now()-started)/1000;$('elapsed').textContent='Running · '+elapsed.toFixed(0)+' s · Cancel remains available';if(elapsed>request.settings.maxSeconds+5)failRun('The solver did not finish within its declared time budget.',request);},1000);
 try{
  const w=worker=new Worker(request.geometry==='hydrofoil'?'cavity-panel-worker.js?v=0.4.0':'forward-worker.js?v=0.5.6');
  w.onmessage=e=>{if(worker!==w)return;const m=e.data;
   if(m?.type==='progress'){const q=m.row||{};status((q.stage||q.phase||'Solving')+(q.evaluation?' · evaluation '+q.evaluation:'')+(q.iteration!==undefined?' · iteration '+q.iteration:'')+(q.LOverRn?' · trial L/R = '+number(q.LOverRn):'')+(q.length?' · trial l/c = '+number(q.length):''),'running');return;}
   if(m?.type==='error'){failRun(m.message||'The solver worker reported an error.',request);return;}
   if(m?.type!=='result'||!m.result||!m.fluid){failRun('The solver returned an incomplete response.',request);return;}
   if(!responseMatchesFlow(m.fluid,request)){failRun('The result does not match the submitted flow inputs.',request);return;}
   stop();try{show(m.result,m.fluid,request);}catch(e){failRun('The result could not be displayed: '+e.message,request);}
  };
  w.onerror=e=>{e.preventDefault();if(worker!==w)return;failRun(e.message||'The solver worker failed.',request);};
  w.onmessageerror=()=>{if(worker===w)failRun('The solver response could not be read.',request);};
  w.postMessage(request);
 }catch(e){failRun('The solver could not start: '+e.message,request);}
};
$('cancel').onclick=()=>{stop();status('Cancelled. No completed cavity result is reported.');$('elapsed').textContent='Cancelled';};
// Invalidate as soon as a value is edited; committing on blur is not required.
for(const id of ids)$(id).addEventListener('input',()=>{setupAdjustment='';invalidate();});
for(const id of ids)$(id).addEventListener('change',()=>{setupAdjustment='';if(id==='longDomain')setupAdjustment=$('longDomain').checked?'The initial bracket is explicitly extended. Mesh, time budget and flow inputs are unchanged.':'Automatic length-bracket expansion is enabled. Mesh, time budget and flow inputs are unchanged.';invalidate();});
for(const link of document.querySelectorAll('[data-geometry-view]'))link.addEventListener('click',e=>{
 if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
 e.preventDefault();const hydro=link.dataset.geometryView==='hydrofoil';
 if(hydro&&$('geometry').value==='hydrofoil'||!hydro&&$('geometry').value!=='hydrofoil')return;
 const next=viewState[hydro?'hydrofoil':'axisymmetric'];setupAdjustment='';$('geometry').value=next.geometry;$('method').value=next.method;invalidate();
});
const foilExample=(speed,text)=>[{geometry:'hydrofoil',method:'bem',inputMode:'physical',temperature:20,speed,pressure:101.325,naca:'0012',alpha:4,chord:160,mesh:0,budget:300},'Loaded the '+text+' example: NACA 0012, α = 4°, chord 160 mm, U = '+speed+' m/s, p∞ = 101.325 kPa, T = 20 °C. Solve to calculate.'];
const EXAMPLES={
 'hydrofoil-wet':foilExample(5,'fully wetted hydrofoil'),'hydrofoil-partial':foilExample(12.5,'partial-cavity'),'hydrofoil-super':foilExample(20,'supercavity (lower side wetted)'),'hydrofoil-super-both':foilExample(40,'supercavity (both sides detached)'),
 'hydrofoil-cambered':[{geometry:'hydrofoil',method:'bem',inputMode:'sigma',temperature:20,speed:9.144,sigma:.38,naca:'4412',alpha:10,chord:76.2,mesh:0,budget:300},'Loaded the cambered-section example: NACA 4412, α = 10°, σ = 0.38, chord 76.2 mm, U = 9.144 m/s. A water-tunnel test at these inputs gave CL = 0.379 and CD = 0.086 (Caltech, 1956). Solve to calculate.'],
 'disk-reference':[{geometry:'disk',method:'reference',inputMode:'sigma',temperature:20,speed:20,sigma:.03,radius:10,mesh:32,budget:300},'Loaded the published disk-reference example: radius 10 mm, σ = 0.03, T = 20 °C, U = 20 m/s. Solve to evaluate the reference envelope.'],
 ...Object.fromEntries(['cone','cylinder'].map(kind=>[kind+'-analytical',[{geometry:kind,method:'analytical',inputMode:'sigma',temperature:20,speed:20,sigma:.037,radius:10,coneAngle:150,coneEnvelopeModel:'semenenko-cone-35',cylinderNose:'flat',bodyRadius:8,bodyLength:150,mesh:32,budget:300},'Loaded the explicit '+(kind==='cone'?'150° cone':'flat-nose cylinder')+' analytical example at σ = 0.037. The main-envelope estimate and its source limits will be reported when solved.']]))
};
$('loadExample').onclick=()=>{
 const [values,text]=EXAMPLES[$('example').value];
 for(const [id,value]of Object.entries(values))$(id).value=value;
 $('longDomain').checked=false;setupAdjustment='';invalidate();$('mesh').value=String(values.mesh);controls();status(text);
};
$('chooseAnalytical').onclick=()=>{if(worker)return;$('method').value='analytical';setupAdjustment='Analytical estimate selected explicitly. Geometry, speed, pressure, temperature and σ inputs are unchanged.';invalidate();};
$('chooseExample').onclick=()=>{$('exampleSection').open=true;$('example').focus();};
$('testQuantity').onchange=$('testAngle').onchange=drawTests;
$('testSvg').onclick=()=>download('against-measurements-'+testView.id+'.svg',chart(FULL,testView.title,testView.series,testView.options),'image/svg+xml');
$('testCsv').onclick=()=>download('against-measurements-'+testView.id+'.csv',MeasuredCharts.csv(testView),'text/csv');
$('dismiss').onclick=()=>$('errorDialog').close();
function download(name,data,type){const a=document.createElement('a'),u=URL.createObjectURL(new Blob([data],{type}));a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
function exportMetadata(){
 if(!result)return null;const r=result.result,q=result.request;
 return {geometry:q.geometry,method:q.method,model:r.model||(panelResult(r)?r.solver+' '+r.version:q.method),source:r.source||null,profileKind:r.profile?.kind||null,coneEnvelopeModel:q.cavitator?.coneEnvelopeModel||null,envelopeModel:r.input?.envelopeModel||null,dimensionEquations:r.dimensions?.dimensionEquations||null,profileEquation:r.profile?.equation||null,admission:r.admission||null,warnings:r.warnings||[],physicalClosureClaim:r.profile?.physicalClosureClaim??r.physicalClosureClaim??false,experimentalQualification:false,againstMeasurements:againstMeasurements(r,q)?.text||null,coordinateUnits:'m'};
}
$('save').onclick=()=>{try{download('cavitation-forward-case.json',JSON.stringify({schema:'cavitation-forward-case',version:1,inputs:read(),result,metadata:exportMetadata()},null,2),'application/json');}catch(e){error(e.message);}};
$('open').onclick=()=>$('file').click();$('file').onchange=async()=>{try{const f=$('file').files[0];if(!f)return;if(f.size>25e6)throw Error('Case exceeds 25 MB.');const selectionRevision=uiRevision,text=await f.text();if(selectionRevision!==uiRevision)throw Error('Inputs changed while the case file was loading. Select the file again to replace them.');const v=JSON.parse(text);if(v.schema!=='cavitation-forward-case'||v.version!==1||!v.inputs)throw Error('Open a forward case JSON here. Existing inverse cases can be opened in Advanced inverse mode.');const o=v.inputs;if(!['hydrofoil','disk','disk-cylinder','cone','cylinder'].includes(o.geometry)||!['bem','reference','analytical'].includes(o.method)||o.geometry==='hydrofoil'&&o.method!=='bem'||['cone','cylinder'].includes(o.geometry)&&o.method!=='analytical')throw Error('This case has an unsupported geometry or method pairing. Its inputs were not loaded.');if(o.cavitator?.coneEnvelopeModel!==undefined&&!Object.hasOwn(CONE_FORMULAS,o.cavitator.coneEnvelopeModel))throw Error('This case has unsupported cone formulas. Its inputs were not loaded.');const values={geometry:o.geometry,method:o.method,inputMode:o.flow.mode,temperature:o.flow.temperatureC,speed:o.flow.U,pressure:o.flow.pInf/1000,sigma:o.flow.sigma,naca:o.foil.naca,alpha:o.foil.alpha,chord:o.foil.chord*1000,radius:o.disk.radius*1000,bodyRadius:o.disk.bodyRadius*1000,bodyLength:o.disk.bodyLength*1000,coneAngle:o.cavitator?.coneAngleDeg??150,coneEnvelopeModel:o.cavitator?.coneEnvelopeModel??'garabedian-logvinovich',cylinderNose:o.cavitator?.cylinderNose??'flat',budget:o.settings.maxSeconds};stop();clearOutput();for(const [id,value]of Object.entries(values))$(id).value=value;$('longDomain').checked=Boolean(o.settings.extendedResearchDomain);setupAdjustment='';controls();if([...$('mesh').options].some(q=>+q.value===o.settings.resolution))$('mesh').value=o.settings.resolution;else setupAdjustment=`Saved mesh ${o.settings.resolution} replaced by “${$('mesh').selectedOptions[0].text}” for the selected method. Flow inputs are unchanged.`;read();invalidate();status('Case inputs restored. Solve to recompute; stored curves are not trusted as fresh solutions.');}catch(e){error(e.message);}finally{$('file').value='';}};
$('csv').onclick=()=>{if(!result)return;const r=result.result,lines=['# '+r.status,'# metadata '+JSON.stringify(exportMetadata()),'x,y,kind'];if(r.final?.nodes)for(const p of r.final.nodes)lines.push([p[0]*result.request.disk.radius,p[1]*result.request.disk.radius,'BEM-diagnostic-m'].join(','));if(r.profile?.main)for(const p of [...(r.profile.front||[]),...r.profile.main])lines.push([p.x,p.r,result.request.method==='analytical'?'source-main-envelope-estimate-m':'semiempirical-envelope-m'].join(','));if(panelResult(r))lines.push(...CavityPanelView.csv(r,result.request.foil.chord));else if(r.status==='fully-wetted')for(const p of r.points)lines.push([p[0]*result.request.foil.chord,p[1]*result.request.foil.chord,'fully-wetted-section-m'].join(','));const c=r.cavity||r.diagnosticCandidate;if(c?.height)for(const p of c.height)lines.push([p.x*result.request.foil.chord,p.y*result.request.foil.chord,r.acceptedForDisplay?'cavity-m':'rejected-trial-m'].join(','));download('cavity-shape.csv',lines.join('\n'),'text/csv');};
$('figures').onclick=()=>{if(!result)return;download('cavity-figures.html','<!doctype html><meta charset="utf-8"><title>Cavity result</title><style>body{font:15px/1.5 "Segoe UI",system-ui,Arial,sans-serif;color:#1e2a35;max-width:1000px;margin:24px auto;padding:0 16px}h1{font-size:22px}h2{font-size:17px}svg{width:100%}pre{font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere;background:#f4f6f8;padding:12px}table{border-collapse:collapse;width:100%;font-size:14px}th,td{text-align:left;border-bottom:1px solid #d5dce3;padding:6px}th{font-weight:400;color:#45535f}</style><h1>'+esc(result.result.status)+'</h1>'+['measuredError','geometryPlot','pressurePlot','numbers','modelSource','modelWarnings'].map(saved).join('')+'<p>'+esc($('caption').textContent)+'</p><pre>'+esc(JSON.stringify(exportMetadata(),null,2))+'</pre>','text/html');};
if(document.body.dataset.geometry)$('geometry').value=document.body.dataset.geometry;
controls();renderInputPreview();showTests(null);
})();
