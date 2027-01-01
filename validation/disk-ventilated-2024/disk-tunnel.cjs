/* Cavity behind a disk in free flow and inside a round tunnel. A check for ../disk-ventilated-2024.html, not a solver of the pages.
 * The cavity closes on an equal image disk, as on the disk page. Vortex rings lie on the disk, on the cavity and on the tunnel wall r = H, where the stream function keeps the value H^2/2.
 * The ring integrals and the linear solver come from axisymmetric-body-cavity.js. Lengths in disk radii, speeds in units of the stream; H = 0 means no wall.
 *   node disk-tunnel.cjs at H s1 s2 ...   cavities at the cavitation numbers s1, s2 ...: [sigma, L/d, Dmax/d, CD] for each
 *   node disk-tunnel.cjs mesh H s         the same cavity on three meshes
 *   node disk-tunnel.cjs long H           long cavities against the momentum balance (sqrt(1 + sigma) - 1)^2 = CD/H^2 of an endless cavity
 * The tunnel of the test, 100 x 200 mm with a disk of 15 mm, has the cross-section of a round one with H = 10.638. */
'use strict';
const P=require('../../axisymmetric-body-cavity.js')._parts,{ring,V,solveLinear,leastSquares,stations,interp,gauss}=P;
const toEnd=g=>({n:g.n,t:g.t.map(u=>u**4),w:g.w.map((w,i)=>4*w*g.t[i]**3)}),FAR=gauss(3),MID=gauss(5),NEAR=gauss(10),END=toEnd(gauss(14));
/* sum_j C_ij q_j = stream function of the sheets at node i; D_ij = its derivative for a radial move of node j. Segment 'skip' joins body and wall and does not exist. */
function influence(x,r,q,C,D,skip,targets){
  const N=x.length;C.fill(0);D.fill(0);
  for(const i of targets){const px=x[i],pr=r[i],o=i*N;
    for(let j=0;j<N-1;j++){if(j===skip)continue;
      const xa=x[j],ra=r[j],dx=x[j+1]-xa,dr=r[j+1]-ra,L=Math.sqrt(dx*dx+dr*dr),tr=dr/L,qa=q[j],qb=q[j+1],k=o+j,atA=i===j;
      if(atA||i===j+1)for(let g=0;g<END.n;g++){const u=END.t[g],t=atA?u:1-u,w=END.w[g];ring(px-xa-t*dx,pr,ra+t*dr);const G=w*L*V[0];C[k]+=(1-t)*G;C[k+1]+=t*G;
        const qv=qa+(qb-qa)*t,e=(atA?-w:w)*qv*V[0],f=w*L*qv,zr=f*u*V[2]-e*tr,own=atA?k:k+1,other=atA?k+1:k;D[own]+=f*V[3]-zr;D[other]+=zr;}
      else{const e1=(px-xa)**2+(pr-ra)**2,e2=(px-x[j+1])**2+(pr-r[j+1])**2,z2=Math.min(e1,e2)/(L*L),rule=z2<4?NEAR:z2<36?MID:FAR;
        for(let g=0;g<rule.n;g++){const t=rule.t[g],w=rule.w[g];ring(px-xa-t*dx,pr,ra+t*dr);const G=w*L*V[0];C[k]+=(1-t)*G;C[k+1]+=t*G;
          const qv=qa+(qb-qa)*t,e=w*qv*V[0],f=w*L*qv,zr=f*V[2];D[k]+=(1-t)*zr-e*tr;D[k+1]+=t*zr+e*tr;D[o+i]+=f*V[1];}}
    }}
}
const wallNodes=(xm,H,m)=>{const a=[];let x=xm,h=H/(7*m);while(x>xm-(xm+2*H)){a.push(x);x-=h;}while(x>-7*H){a.push(x);h*=1+.25/m;x-=h;}a.push(x);return a.reverse();};
let old=null;
function flow(xm,h0,m,H){
  const S=xm**(2/3),ws=stations(1,.05,h0,.05,.12,m),cs=stations(S,h0,.03*S,.03*S,.12,m),iD=ws.length-1,n=iD+cs.length,x=new Float64Array(n),r=new Float64Array(n),q=new Float64Array(n);
  for(let i=0;i<=iD;i++)r[i]=ws[i];for(let i=1;i<cs.length;i++){const u=cs[i]/S;x[iD+i]=i===cs.length-1?xm:cs[i]**1.5;r[iD+i]=old?1+interp(u,old.u,old.h):1+(.25*Math.sqrt(xm)+.45)*Math.sin(Math.PI/2*u);}
  const xw=H?wallNodes(xm,H,m):[],nw=xw.length,Nb=2*n-1,Nw=nw?2*nw-1:0,N=Nb+Nw,X=new Float64Array(N),R=new Float64Array(N),Q=new Float64Array(N),C=new Float64Array(N*N),D=new Float64Array(N*N),K=n-1,M=K+nw,F=new Float64Array(M),J=new Float64Array(M*M),G=new Float64Array(nw);let qc=1;
  const body=(A,i,j)=>A[i*N+j]+(j<n-1?A[i*N+Nb-1-j]:0),wall=(A,i,k)=>A[i*N+Nb+k]+(k<nw-1?A[i*N+Nb+Nw-1-k]:0),front=(A,i)=>{let c=0;for(let j=iD;j<n;j++)c+=body(A,i,j);return c;};
  const put=()=>{for(let i=0;i<n;i++){X[i]=x[i];X[Nb-1-i]=2*xm-x[i];R[i]=R[Nb-1-i]=r[i];Q[i]=Q[Nb-1-i]=i<iD?q[i]:qc;}for(let k=0;k<nw;k++){X[Nb+k]=xw[k];X[Nb+Nw-1-k]=2*xm-xw[k];R[Nb+k]=R[Nb+Nw-1-k]=H;Q[Nb+k]=Q[Nb+Nw-1-k]=G[k];}},skip=Nb-1,targets=[...Array.from({length:n-1},(_,i)=>i+1),...Array.from({length:nw},(_,k)=>Nb+k)];
  if(old){for(let i=1;i<iD;i++)q[i]=interp(ws[i],old.w,old.q);qc=old.qc;if(nw&&old.xw)for(let k=0;k<nw;k++)G[k]=interp(xw[k]-xm,old.xw,old.G);}
  else{put();influence(X,R,Q,C,D,skip,targets);const cols=Array.from({length:iD},()=>new Float64Array(K)),b=new Float64Array(K);for(let i=1;i<n;i++){b[i-1]=.5*r[i];for(let j=1;j<iD;j++)cols[j-1][i-1]=body(C,i,j)/r[i];cols[iD-1][i-1]=front(C,i)/r[i];}const z=leastSquares(cols,b);for(let j=1;j<iD;j++)q[j]=z[j-1];qc=z[iD-1];}
  let res=1,steps=0;for(;steps<60&&res>1e-11;steps++){
    put();influence(X,R,Q,C,D,skip,targets);res=0;
    for(let e=0;e<M;e++){const i=e<K?e+1:Nb+e-K,ri=e<K?r[i]:H;let v=e<K?.5*ri*ri:0;for(let j=1;j<N;j++)if(j!==Nb-1)v-=C[i*N+j]*Q[j];F[e]=v/ri;res=Math.max(res,Math.abs(F[e]));
      const o=e*M;for(let j=1;j<iD;j++)J[o+j-1]=-body(C,i,j)/ri;for(let k=iD+1;k<n;k++)J[o+k-2]=((i===k?ri:0)-body(D,i,k))/ri;J[o+K-1]=-front(C,i)/ri;for(let k=0;k<nw;k++)J[o+K+k]=-wall(C,i,k)/ri;}
    if(res<=1e-11)break;
    const z=solveLinear(J,F.map(v=>-v),M);let f=1;for(let k=iD+1;k<n;k++)f=Math.min(f,.3*r[k]/Math.max(1e-300,Math.abs(z[k-2])));for(let j=1;j<iD;j++)q[j]+=f*z[j-1];for(let k=iD+1;k<n;k++)r[k]+=f*z[k-2];qc+=f*z[K-1];for(let k=0;k<nw;k++)G[k]+=f*z[K+k];
  }
  if(!(res<1e-8))throw Error(`no convergence, xm ${xm}, H ${H}, residual ${res}`);
  const hh=Array.from(r.slice(iD),v=>v-1);old={u:Array.from(cs,s=>s/S),h:hh,w:Array.from(ws),q:[...Array.from(q.slice(0,iD)),qc],qc,xw:nw?xw.map(v=>v-xm):null,G:Array.from(G)};
  const g=gauss(3);let CD=0;for(let i=0;i<iD;i++)for(let k=0;k<3;k++){const qb=i+1<iD?q[i+1]:qc,v=q[i]+(qb-q[i])*g.t[k];CD+=2*g.w[k]*(qc**2-v*v)*(r[i]+(r[i+1]-r[i])*g.t[k])*(r[i+1]-r[i]);}
  return {xm,H,sigma:qc*qc-1,Ld:xm,Dd:r[n-1],CD,res,steps,panels:2*K,wall:nw?2*(nw-1):0,wallEnd:nw?G[0]:0,wallMid:nw?G[nw-1]:0};
}
const start=(xm,m,H)=>{old=null;let p;for(const h of [.05,.01,.002])p=flow(xm,h,m,H);return p;};
function at(s,H,m=1){        // secant in log(length) for a given sigma; the first guess L/d = 3 is short enough for the tunnels used here and long enough for the coarse starting mesh
  let a=3,p=start(a,m,H),fa=Math.log(p.sigma/s),b=a*1.06;p=flow(b,.002,m,H);let fb=Math.log(p.sigma/s);
  for(let k=0;k<40&&Math.abs(fb)>1e-7;k++){let d=-fb*(Math.log(b)-Math.log(a))/(fb-fa);d=Math.max(-.15,Math.min(.15,d));a=b;fa=fb;b*=Math.exp(d);p=flow(b,.002,m,H);fb=Math.log(p.sigma/s);}
  p=flow(b,2e-4,m,H);fa=Math.log(p.sigma/s);a=b;b*=Math.exp(fa*1.1);p=flow(b,2e-4,m,H);fb=Math.log(p.sigma/s);for(let k=0;k<10&&Math.abs(fb)>1e-8;k++){const d=-fb*(Math.log(b)-Math.log(a))/(fb-fa);a=b;fa=fb;b*=Math.exp(Math.max(-.1,Math.min(.1,d)));p=flow(b,2e-4,m,H);fb=Math.log(p.sigma/s);}
  return p;
}
/* Cavities of growing length, the first of them long enough for the coarse starting mesh. */
function grow(H,from,to,step){const rows=[];start(4,1,H);for(let xm=4;xm<=to;xm*=step){const p=flow(xm,.002,1,H);if(xm>=from)rows.push(p);}return rows;}
const row=p=>[Number(p.sigma.toFixed(6)),Number(p.Ld.toFixed(4)),Number(p.Dd.toFixed(4)),Number(p.CD.toFixed(4))];
module.exports={at,grow,row};
if(require.main===module){
  const [task,h,...s]=process.argv.slice(2),H=Number(h)||0;
  if(task==='at')for(const v of s)console.log(JSON.stringify(row(at(Number(v),H))));
  else if(task==='mesh')for(const m of [1,1.5,2]){const p=at(Number(s[0]),H,m);console.log(JSON.stringify([m,p.panels+p.wall,...row(p)]));}
  else if(task==='long')for(const p of grow(H,20,70,1.15))console.log(JSON.stringify([...row(p),Number(((Math.sqrt(1+p.sigma)-1)**2).toPrecision(5)),Number((p.CD/H/H).toPrecision(5))]));
  else console.log('node disk-tunnel.cjs at|mesh|long H ...');
}
