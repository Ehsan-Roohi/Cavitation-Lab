/* Checks of ../../axisymmetric-body-cavity.js.   node verify.cjs [part ...]   parts: wetted disk waid sphere closure mesh numerics bodies tip refusals
 * bodies=2,3 runs chosen body lengths, mesh=1,4 the first and the fourth condition of the mesh study.
 * Prints one line per check and writes the numbers of each part to results-<part>.json next to this file (or to the folder in OUT). */
'use strict';
const fs=require('fs'),path=require('path'),B=require('../../axisymmetric-body-cavity.js'),P=B._parts,PUBLISHED=require('./published-sphere.json'),MIRROR=require('./mirror-image-0.1.0.json'),TESTS=require('./tests-cavity-on-sphere.json');
const {influence,leastSquares,solveLinear,speeds,spheroid,stations,fitted,approach,report,interp,gauss}=P,out=process.env.OUT||__dirname;let bad=0,good=0;
const check=(ok,text)=>{ok?good++:bad++;console.log((ok?'pass ':'FAIL ')+text);},save=(part,data)=>fs.writeFileSync(path.join(out,`results-${part}.json`),JSON.stringify({version:B.VERSION,part,...data},(k,v)=>typeof v==='number'?Number(v.toPrecision(9)):v,1)),pct=v=>(100*v).toFixed(3)+' %',long=3600;
/* Speed on the axis inside the contour, from the closed formula of a vortex ring on its axis (no elliptic integrals). It has to vanish. */
function insideSpeed({x,r,q,iE,behind,body}){
  const M=x.length-1,g=gauss(8),at=X=>{let s=0;for(let j=0;j<M;j++)for(let k=0;k<8;k++){const t=g.t[k],R=r[j]+(r[j+1]-r[j])*t,L=Math.hypot(x[j+1]-x[j],r[j+1]-r[j]);s+=g.w[k]*L*(q[j]+(q[j+1]-q[j])*t)*R*R/2*((X-x[j]-(x[j+1]-x[j])*t)**2+R*R)**-1.5;}return 1-s;};
  const from=x[0]+.1,to=(behind?x[iE]:body.a)-.1;let big=0;for(let k=0;k<=60;k++)big=Math.max(big,Math.abs(at(from+(to-from)*k/60)));return big;
}
const line=v=>({sigma:v.sigma,onBody:v.onBody,detachmentAngle:v.detachmentAngle,detachmentX:v.detachmentX,endAngle:v.endAngle,endX:v.endX,rearX:v.rearX,length:v.length,maximumRadius:v.maximumRadius,maximumRadiusX:v.maximumRadiusX,maximumThickness:v.maximumThickness,zone:v.zone,volume:v.volume,dragCoefficient:v.dragCoefficient,wallDrag:v.wallDrag,momentumDrag:v.momentumDrag,minimumMargin:v.minimumMargin,minimumGap:v.minimumGap,residual:v.residual,panels:v.panels});
/* Disk of radius 1 and its mirror image at the distance 2 xm, joined by a cavity that starts at the sharp edge (Riabouchinsky). Same kernel and same equation psi = 0
 * as in the solver, but another contour, for the comparison with the solver of the disk page. x, r: front half, disk 0..iD, cavity iD..n-1, the last node on the plane of symmetry. */
let old=null;
function mirrored(x,r,iD,xm,start){
  const n=x.length,N=2*n-1,X=new Float64Array(N),R=new Float64Array(N),Q=new Float64Array(N),C=new Float64Array(N*N),Zx=new Float64Array(N*N),Zr=new Float64Array(N*N),M=n-1,F=new Float64Array(M),J=new Float64Array(M*M),both=(A,i,j)=>A[i*N+j]+(j<n-1?A[i*N+N-1-j]:0);let q=new Float64Array(n),qc=1;
  const put=()=>{for(let i=0;i<n;i++){X[i]=x[i];X[N-1-i]=2*xm-x[i];R[i]=R[N-1-i]=r[i];Q[i]=Q[N-1-i]=i<iD?q[i]:qc;}},cavity=i=>{let c=0;for(let j=iD;j<n;j++)c+=both(C,i,j);return c;};
  if(start.q){q=start.q;qc=start.qc;}else{put();influence(X,R,null,C,null,null);const cols=Array.from({length:iD},()=>new Float64Array(M)),b=new Float64Array(M);for(let i=1;i<n;i++){b[i-1]=.5*r[i];for(let j=1;j<iD;j++)cols[j-1][i-1]=both(C,i,j)/r[i];cols[iD-1][i-1]=cavity(i)/r[i];}const z=leastSquares(cols,b);for(let j=1;j<iD;j++)q[j]=z[j-1];qc=z[iD-1];}
  let res=1;for(let step=0;step<40&&res>1e-12;step++){
    put();influence(X,R,Q,C,Zx,Zr);res=0;for(let i=1;i<n;i++){let v=.5*r[i]*r[i];for(let j=1;j<N-1;j++)v-=C[i*N+j]*Q[j];F[i-1]=v/r[i];res=Math.max(res,Math.abs(F[i-1]));}if(res<=1e-12)break;
    for(let i=1;i<n;i++){const o=(i-1)*M;for(let j=1;j<iD;j++)J[o+j-1]=-both(C,i,j)/r[i];for(let k=iD+1;k<n;k++)J[o+k-2]=((i===k?r[i]:0)-both(Zr,i,k))/r[i];J[o+M-1]=-cavity(i)/r[i];}
    const z=solveLinear(J,F.map(v=>-v),M);let f=1;for(let k=iD+1;k<n;k++)f=Math.min(f,.3*r[k]/Math.max(1e-300,Math.abs(z[k-2])));for(let j=1;j<iD;j++)q[j]+=f*z[j-1];for(let k=iD+1;k<n;k++)r[k]+=f*z[k-2];qc+=f*z[M-1];
  }
  if(!(res<1e-9))throw Error('disk: residual '+res);return {x,r,q:q.map((v,i)=>i<iD?v:qc),qc,xm,sigma:qc*qc-1};
}
function flow(xm,h0,m){
  const S=xm**(2/3),ws=stations(1,.05,h0,.05,.12,m),cs=stations(S,h0,.03*S,.03*S,.12,m),iD=ws.length-1,N=iD+cs.length,x=new Float64Array(N),r=new Float64Array(N);
  for(let i=0;i<=iD;i++)r[i]=ws[i];for(let i=1;i<cs.length;i++){const u=cs[i]/S;x[iD+i]=i===cs.length-1?xm:cs[i]**1.5;r[iD+i]=old?1+interp(u,old.u,old.h):1+(.25*Math.sqrt(xm)+.45)*Math.sin(Math.PI/2*u);}
  let start={};if(old){const q=new Float64Array(N);for(let i=1;i<iD;i++)q[i]=interp(ws[i],old.w,old.q);start={q,qc:old.qc};}
  const p=mirrored(x,r,iD,xm,start);old={u:Array.from(cs,s=>s/S),h:Array.from(p.r.slice(iD),v=>v-1),w:Array.from(ws),q:Array.from(p.q.slice(0,iD+1)),qc:p.qc};
  const g=gauss(3);p.CD=0;for(let i=0;i<iD;i++)for(let k=0;k<3;k++){const v=p.q[i]+(p.q[i+1]-p.q[i])*g.t[k];p.CD+=2*g.w[k]*(p.qc**2-v*v)*(r[i]+(r[i+1]-r[i])*g.t[k])*(r[i+1]-r[i]);}p.panels=2*(N-1);return p;
}
const solved=(ratio,sigma,options)=>{const r=B.solveUnit({ratio,sigma,maxSeconds:long,options});return r;};
const PARTS={
  wetted(){                                                    // no cavity: exact potential flow
    const rows=[];for(const a of [1,2,5]){const e=[];for(const M of [40,80,160,320]){
      const b=spheroid(a),x=new Float64Array(M+1),r=new Float64Array(M+1);for(let i=0;i<=M;i++){const t=i*Math.PI/M;x[i]=b.x(t);r[i]=i&&i<M?b.r(t):0;}
      const q=speeds(x,r);let err=0;for(let i=1;i<M;i++)err=Math.max(err,Math.abs(q[i]-Math.sqrt(1-b.wetCp(x[i]))));e.push(err);rows.push({ratio:a,panels:M,largestSpeedError:err});}
      check(e[3]<4e-4&&e[2]/e[3]>3.7,`wetted body, length ${a} diameters: largest error of the speed ${e.map(v=>v.toExponential(1)).join(', ')} on 40 to 320 panels`);}
    save('wetted',{rows});
  },
  disk(){                                                      // converged disk of the C1 solver, L/R = 8 (../c1-cavity.html)
    const ref={sigma:.3175128589,maximumRadius:1.973745607,dragCoefficient:1.100647866},rows=[];
    for(const m of [1,2,4]){old=null;let p;for(const h of [.05,.01,.002,4e-4,1e-4])p=flow(4,h,m);const v={panels:p.panels,sigma:p.sigma,maximumRadius:p.r[p.r.length-1],dragCoefficient:p.CD};rows.push(v);
      if(m===4)check(Object.keys(ref).every(k=>Math.abs(v[k]/ref[k]-1)<2e-4),`disk with L/R = 8 against the C1 solver: sigma ${pct(v.sigma/ref.sigma-1)}, largest radius ${pct(v.maximumRadius/ref.maximumRadius-1)}, C_D ${pct(v.dragCoefficient/ref.dragCoefficient-1)}`);}
    save('disk',{reference:ref,rows});
  },
  waid(){                                                      // the four disks of ../c1-waid-experiment.html
    const rows=[];for(const [sigma,a0,b0] of [[.1312,5.76002,.91030],[.1417,5.25830,.86437],[.15356,4.77986,.81846],[.17178,4.18283,.75779]]){
      old=null;let a=10,p;for(const h of [.05,.01,.002])p=flow(a,h,2);for(let k=0;k<20&&Math.abs(Math.log(p.sigma/sigma))>.06;k++){a*=Math.exp(Math.max(-.06,Math.min(.06,Math.log(p.sigma/sigma))));p=flow(a,.002,2);}
      let b=a*(p.sigma/sigma)**1.1,fa=Math.log(p.sigma/sigma);flow(b,4e-4,2);a=b;p=flow(a,1e-4,2);fa=Math.log(p.sigma/sigma);b=a*Math.exp(1.1*fa);for(let k=0;k<8;k++){p=flow(b,1e-4,2);const f=Math.log(p.sigma/sigma);if(Math.abs(f)<1e-8)break;const n=Math.exp(Math.log(b)-f*(Math.log(b)-Math.log(a))/(f-fa));a=b;fa=f;b=n;}
      let n=p.r.length-1,top=p.r[n];while(p.r[n-1]>top-.024)n--;const flat=(p.xm-(p.x[n-1]+(p.x[n]-p.x[n-1])*(top-.024-p.r[n-1])/(p.r[n]-p.r[n-1])))/2;   // distance from the widest place, in d, over which the radius falls by 0.012 d (the reading bound of the radius)
      const v={sigma:p.sigma,a0:p.xm/2,b0:(top-1)/2,c1:{a0,b0},radiusWithin0012dOfItsMaximumOver:flat,waidFit:{a0:.54*p.sigma**-1.118,b0:.267*p.sigma**-.568}};rows.push(v);check(Math.abs(p.sigma/sigma-1)<1e-7&&Math.abs(v.a0/a0-1)<1e-3&&Math.abs(v.b0/b0-1)<1e-3,`disk at sigma ${sigma}: a0/d ${v.a0.toFixed(4)} (${pct(v.a0/a0-1)} from the C1 solver), b0/d ${v.b0.toFixed(4)} (${pct(v.b0/b0-1)}); radius within 0.012 d of its maximum over ${flat.toFixed(2)} d`);}
    save('waid',{rows});
  },
  sphere(){                                                    // published calculations and measurements
    const rows=[],F=PUBLISHED;
    F.sigma.forEach((sigma,i)=>{const r=solved(1,sigma);if(r.status!=='solved'){check(false,`sphere at ${sigma}: ${r.message}`);return;}const v=r.values,row={...line(v),dragOnCavitySpeed:v.dragCoefficient/(1+sigma),radiusRatioSquared:1/v.maximumRadius**2,halfLengthFromFront:v.maximumRadiusX+1,brennen:{angle:F.detachment_angle_deg.brennen_1969_unbounded[i],drag:F.drag_coefficient_of_the_figure.brennen_1969_unbounded[i],radius:F.b_over_d_squared.brennen_1969_unbounded[i],halfLength:1/F.b_over_half_length.brennen_1969_unbounded[i]},armstrong:{angle:F.detachment_angle_deg.armstrong_tadman_1954[i],drag:F.drag_coefficient_of_the_figure.armstrong_tadman_1954[i]},measuredDrag:F.drag_coefficient_of_the_figure.measured_mean_line_eisenberg_pond_1948[i]};rows.push(row);
      check(Math.abs(row.detachmentAngle-row.brennen.angle)<1.2&&Math.abs(row.dragOnCavitySpeed/row.brennen.drag-1)<(v.onBody?.05:.035),`sphere at sigma ${sigma}: starts at ${v.detachmentAngle.toFixed(1)} deg (Brennen ${row.brennen.angle}), C_D/(1+sigma) ${row.dragOnCavitySpeed.toFixed(4)} (Brennen ${row.brennen.drag}, ${pct(row.dragOnCavitySpeed/row.brennen.drag-1)})${v.onBody?', ends on the sphere':''}`);});
    const curve=B.sweep({ratio:1,points:40,lowest:.03,maxSeconds:long}).rows.map(v=>{const w={};for(const k of Object.keys(v))if(k!=='wall'&&k!=='rear')w[k]=v[k];return w;}),shapes=[],table=[];
    for(const sigma of [.01,.02,.05,.1,.2,.3,.4,.5,.6,.7,.8,.9,1,1.1,1.2]){const r=solved(1,sigma);check(r.status==='solved',`sphere at sigma ${sigma}: ${r.status}`);if(!r.values)continue;table.push({...line(r.values),meshChange:r.meshChange});
      if([.1,.2,.3,.5,.7,.9,1.1].includes(sigma)){const c=r.contour,X=[],R=[];let zone=0;for(let i=c.detachment;i<=c.end;i++)if(i===c.detachment||i===c.end||i===c.zone||(i-c.detachment)%3===0){if(i===c.zone)zone=X.length;X.push(c.x[i]);R.push(c.r[i]);}shapes.push({sigma,zone,x:X,r:R});}}
    const T=TESTS,at=(s,k)=>{const v=table.find(v=>Math.abs(v.sigma-s)<1e-6);return v&&v[k];},low=solved(1,.36).values,tests={start:[[1,T.start_deg_from_the_front.angle[0],at(1,'detachmentAngle')],[.36,T.start_deg_from_the_front.angle[1],low.detachmentAngle]],length:[[1,T.length_over_diameter['1.0'],at(1,'length')/2],[.5,T.length_over_diameter['0.5'],at(.5,'length')/2]]};
    check(tests.start.every(([s,m,c])=>m-c>9&&m-c<21),`start of the cavity on a sphere in a water tunnel (Brandner et al. 2007) and here: ${tests.start.map(([s,m,c])=>`sigma ${s}: ${m} and ${c.toFixed(1)} deg`).join(', ')}; length in diameters ${tests.length.map(([s,m,c])=>`sigma ${s}: ${m} and ${c.toFixed(2)}`).join(', ')}`);
    save('sphere',{rows,table,curve,shapes,tests});
  },
  closure(){                                                   // what the end of the cavity changes: an end zone half as long, and the mirror image of version 0.1.0
    const rows=[];for(const sigma of [.05,.1,.2,.3,.4,.5,.6,.7,.8,.9,1,1.1]){const a=solved(1,sigma),b=solved(1,sigma,{rule:2}),c=MIRROR.table.find(v=>Math.abs(v.sigma-sigma)<1e-6);if(!a.values||!b.values){check(false,`closure at sigma ${sigma}: ${a.message}${b.message}`);continue;}
      const u=a.values,v=b.values,d=(k,w)=>w[k]/u[k]-1;rows.push({sigma,normal:line(u),half:line(v),mirror:c||null});
      check(Math.abs(v.detachmentAngle-u.detachmentAngle)<.4&&(!c||sigma>.5||Math.abs(c.detachmentAngle-u.detachmentAngle)<.05&&Math.abs(d('dragCoefficient',c))<.002&&Math.abs(d('maximumRadius',c))<.002),`closure, sphere at sigma ${sigma}: end zone half as long: start ${(v.detachmentAngle-u.detachmentAngle).toFixed(2)} deg, length ${pct(d('length',v))}, volume ${pct(d('volume',v))}, C_D ${pct(d('dragCoefficient',v))}${c?`; mirror image: start ${(c.detachmentAngle-u.detachmentAngle).toFixed(2)} deg, length ${pct(d('length',c))}, volume ${pct(d('volume',c))}, C_D ${pct(d('dragCoefficient',c))}`:''}`);}
    save('closure',{rows});
  },
  mesh(list){                                                  // standard mesh, twice and four times as fine
    const rows=[],all=[[1,.02],[1,.1],[1,.2],[1,.5],[1,.7],[1,.9],[1,1.1],[2,.1],[2,.25],[2,.4],[5,.05],[5,.112]];for(const [a,sigma] of list?list.map(i=>all[i-1]):all){const b=spheroid(a),n=approach(b,sigma,sigma<B.tipSigma(a)),v=[1,2,4].map(m=>{const p=m===1?n:fitted(b,n.guess,{sigma,m});return {...line(report(p)),insideSpeed:insideSpeed(p)};});rows.push({ratio:a,sigma,meshes:v});
      const d=(k,small=0)=>Math.max(0,Math.abs(v[1][k]-v[2][k])-small)/Math.abs(v[2][k]);check(d('length')<.0025&&d('dragCoefficient',v[1].onBody?2e-4:0)<.0015&&d('volume')<.005,`mesh, length ${a} diameters, sigma ${sigma}: from 2x to 4x the length changes ${pct(d('length'))}, the volume ${pct(d('volume'))}, C_D ${pct(d('dragCoefficient'))}, the start ${Math.abs(v[1].detachmentAngle-v[2].detachmentAngle).toFixed(3)} deg`);
      check(v[1].insideSpeed<2e-3,`speed inside the contour (exact value 0) at most ${v.map(e=>e.insideSpeed.toExponential(1)).join(', ')} U on the three meshes`);}
    save('mesh'+(list?'-'+list.join('_'):''),{rows});
  },
  numerics(){                                                  // numerical choices that should not matter
    const rows=[];for(const [a,sigma] of [[1,.2],[1,.5],[1,.9],[2,.1],[2,.4],[5,.05]]){const b=spheroid(a),n=approach(b,sigma,sigma<B.tipSigma(a)),base={sigma,m:2},ref=report(fitted(b,n.guess,base));rows.push({ratio:a,sigma,choice:'normal',...line(ref)});for(const [name,o] of [['detachment fitted over 8 % instead of 15 % of the wall',{share:.08}],['first panels three times finer',{hD:.002}],['slower stretching of the mesh',{growth:.05}],['twice as many panels on the end of the cavity',{cap:40}]]){const v=report(fitted(b,n.guess,{...base,...o}));rows.push({ratio:a,sigma,choice:name,...line(v)});check(Math.abs(v.length/ref.length-1)<2e-3&&Math.abs(v.dragCoefficient-ref.dragCoefficient)<5e-4*ref.dragCoefficient+(v.onBody?1e-4:0),`length ${a}, sigma ${sigma}, ${name}: cavity length ${pct(v.length/ref.length-1)}, C_D ${pct(v.dragCoefficient/ref.dragCoefficient-1)}, start ${(v.detachmentAngle-ref.detachmentAngle).toFixed(3)} deg`);}}
    save('numerics',{rows});
  },
  bodies(list){                                                // the whole range of bodies and cavitation numbers
    const rows=[];for(const a of list||[1,1.05,1.1,1.25,1.5,2,2.5,3,4,5,6,7,7.6,8]){const top=spheroid(a).inceptionSigma,tip=B.tipSigma(a);rows.push({ratio:a,inceptionSigma:top,tipSigma:tip,cases:[]});const R=rows[rows.length-1];let ok=0,n=0,worst={margin:1,gap:1,drag:0,change:0};
      for(const f of [.92,.7,.5,.3,.1,.003,.995,.9,.75,.6,.45,.3,.2,.1].map((f,i)=>i<6?tip*(top/tip)**f:tip*f)){if(f<B.MIN_SIGMA)continue;n++;const r=solved(a,f);R.cases.push({status:r.status,message:r.message,seconds:r.seconds,...(r.values?line(r.values):{sigma:f})});if(r.status!=='solved')continue;ok++;const v=r.values;worst={margin:Math.min(worst.margin,v.minimumMargin),gap:Math.min(worst.gap,v.minimumGap),drag:Math.max(worst.drag,Math.abs(v.momentumDrag-v.wallDrag)),change:Math.max(worst.change,Math.abs(r.meshChange.length))};}
      check(ok===n,`length ${a} diameters: ${ok} of ${n} solved for sigma ${Math.max(B.MIN_SIGMA,tip*.1).toFixed(3)} to ${(tip*(top/tip)**.92).toFixed(4)}; lowest Cp + sigma ${worst.margin.toExponential(1)}, smallest gap ${worst.gap.toExponential(1)}, two values of C_D within ${worst.drag.toExponential(1)}, length change with the mesh ${pct(worst.change)}`);}
    save('bodies'+(list?'-'+list.join('_'):''),{rows});
  },
  tip(){                                                       // the end of the cavity moves from the rear wall to the axis: just above and just below that cavitation number
    const rows=[];for(const a of [1,1.18,1.6,2.2,3.3,4.4,5.5,7.4]){const s=B.tipSigma(a),[u,v]=[1.0005,.9995].map(f=>solved(a,s*f)).map(r=>r.values);if(!u||!v){check(false,`length ${a}: not solved at the rear tip`);continue;}rows.push({ratio:a,tipSigma:s,on:line(u),behind:line(v)});
      check(u.onBody&&!v.onBody&&Math.abs(v.dragCoefficient/u.dragCoefficient-1)<.03&&Math.abs(v.detachmentAngle-u.detachmentAngle)<.2&&Math.abs(v.maximumRadius/u.maximumRadius-1)<.003,`length ${a} diameters, end at the rear tip at sigma ${s.toFixed(4)}: from the wall to the axis C_D changes by ${pct(v.dragCoefficient/u.dragCoefficient-1)}, the start by ${(v.detachmentAngle-u.detachmentAngle).toFixed(3)} deg, the largest radius by ${pct(v.maximumRadius/u.maximumRadius-1)}, the volume by ${pct(v.volume/u.volume-1)}, the length by ${pct(v.length/u.length-1)}`);}
    save('tip',{rows});
  },
  refusals(){
    const say=(o,status,code)=>{const r=B.solveUnit(o);check(r.status===status&&r.code===code&&!r.values,`length ${o.ratio}, sigma ${o.sigma}: ${r.status}, ${r.message.slice(0,120)}`);};
    say({ratio:1,sigma:1.3},'no-cavity','WETTED');say({ratio:1,sigma:1.2499,maxSeconds:long},'no-cavity','INCIPIENT');say({ratio:12,sigma:.02},'refused','BODY_RANGE');say({ratio:.9,sigma:.2},'refused','BODY_RANGE');say({ratio:1,sigma:.005},'refused','SIGMA_RANGE');
    const t=B.solveUnit({ratio:1,sigma:.1,maxSeconds:.02});check(t.status==='unresolved'&&t.code==='TIME_LIMIT','time limit is reported as such');
    const o={radius:.05,length:.1,speed:20,density:998.2,ambientPressure:101325,vapourPressure:2339,geometry:'sphere'},s=.05;
    for(const [name,p]of [['behind the sphere',o],['on the sphere',{...o,speed:15}],['on a spheroid',{...o,geometry:'prolate',length:.2,speed:22}]]){
      const r=B.solve(p,{maxSeconds:long}),c=r.cavity,u=solved(p.length/(2*p.radius),r.cavitationNumber).values,q=.5*p.density*p.speed**2,n=r.nodes,f=r.surface;
      check(Math.abs(c.length/(u.length*s)-1)<1e-12&&Math.abs(c.volume/(u.volume*s**3)-1)<1e-12&&Math.abs(c.dragForce/(u.dragCoefficient*q*Math.PI*s*s)-1)<1e-12&&c.onBody===u.onBody,`page result, cavity ends ${name}: dimensions`);
      const big=B.solve({...p,radius:.5,length:10*p.length},{maxSeconds:long});check(Math.abs(big.cavity.length/c.length-10)<1e-6&&Math.abs(big.cavity.dragCoefficient/c.dragCoefficient-1)<1e-7,'a body ten times larger has a cavity ten times longer and the same C_D');
      let drag=0;for(let i=0;i<f.length;i++)drag+=(f[i].cp+r.cavitationNumber)*(n[i+1].r**2-n[i].r**2)/s**2;      // coarse sum over the bands of the page
      check(f.every(v=>v.cp>=-r.cavitationNumber-1e-12)&&n[0].r===0&&n[n.length-1].r===0&&n.length===f.length+1&&n.every((v,i)=>!i||v.x>=n[i-1].x)&&f.some(v=>v.inCavity)&&f[f.length-1].inCavity===!c.onBody&&Math.abs(drag-c.dragCoefficient)<.02,`surface of the page result: Cp not below -sigma, closed body, ${f.length} bands; their pressure gives C_D ${drag.toFixed(4)}, the solver ${c.dragCoefficient.toFixed(4)}`);
      const L=c.closure;check(c.shape[c.shape.length-1].x===L[0].x&&c.shape[c.shape.length-1].r===L[0].r&&Math.abs(L[L.length-1].x/s-u.endX)<1e-12&&Math.abs(Math.max(...c.shape.map(v=>v.x),...L.map(v=>v.x))/s-u.rearX)<1e-12,'the line of the cavity runs from its start to its end');}
    for(const a of [1,3]){const w=B.sweep({ratio:a,maxSeconds:long}),R=w.rows,k=R.findIndex(v=>!v.onBody);check(R.length>35&&k>10&&R.every((v,i)=>!i||v.sigma<R[i-1].sigma)&&R.slice(k).every(v=>!v.onBody)&&R.every(v=>v.onBody===!!v.rear)&&R[0].sigma>.99*w.inceptionSigma&&R[R.length-1].sigma<=.09*w.tipSigma+1e-9,`curves of a body of ${a} diameters: ${R.length} cavities from sigma ${R[0].sigma.toFixed(4)} to ${R[R.length-1].sigma.toFixed(4)}, ${k} of them end on the body`);}
  }
};
const [names,lists]=[process.argv.slice(2).filter(a=>!a.includes('=')),Object.fromEntries(process.argv.slice(2).filter(a=>a.includes('=')).map(a=>{const [k,v]=a.split('=');return [k,v.split(',').map(Number)];}))];
for(const n of names.length?names:Object.keys(lists).length?[]:Object.keys(PARTS))PARTS[n]();for(const [k,v] of Object.entries(lists))PARTS[k](v);
console.log(`${good} pass, ${bad} fail`);process.exitCode=bad?1:0;
