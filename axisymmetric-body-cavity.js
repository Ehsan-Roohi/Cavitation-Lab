/* Developed cavity on a sphere or a prolate spheroid in axial flow. Steady axisymmetric free-surface BEM, version 0.2.0.
 *
 * Model. Potential flow of speed U past one closed contour: wetted front of the body + cavity, and the wetted rear of the body if the cavity ends on it.
 * The liquid pressure on the cavity is the vapour pressure, so its speed is U sqrt(1 + sigma). The cavity ends round, as in the hydrofoil solver of this
 * lab: over the last length lam the speed on it falls to zero at the end point, and lam is the thickness of the cavity where this zone starts.
 * While sigma falls the end point moves along the rear wall to the rear tip, which it reaches at sigma = tipSigma(length/diameter), and from there along
 * the axis away from the body.
 * Method. A ring vortex sheet on the contour, with strength equal to the liquid speed q, keeps the inside at rest. Stokes'
 * stream function psi = r^2/2 - integral of q G ds therefore vanishes on the contour. G is the stream function of a vortex
 * ring (complete elliptic integrals). q is linear on straight meridian panels. Unknowns: q at the wall nodes, the position of
 * the cavity nodes, the cavity speed, lam and both ends of the cavity; Newton's method with exact derivatives.
 * Detachment. Smooth (Brillouin-Villat): the square-root term of the wall speed ahead of the cavity is zero. Then the wall
 * pressure stays above vapour pressure and the cavity stays outside the body. Nothing is fitted to measurements.
 * Limits. Axial flow, no viscosity, no gravity, steady. Real cavities that end on the body or shortly behind it shed clouds; the result is
 * a steady reference state, and its drag depends on the closure.
 * Inside the solver lengths are in units of the largest body radius and speeds in units of U; x = 0 is the body centre.
 */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.AxisymmetricBodyCavity=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const VERSION='0.2.0',I2=1/(2*Math.PI),MAX_RATIO=8,MIN_SIGMA=.01;
  class Stop extends Error{constructor(message,code){super(message);this.code=code;}}
  const fail=(message,code='NO_SOLUTION')=>{throw new Stop(message,code);};
  let deadline=Infinity;const guard=()=>{if(Date.now()>deadline)fail('The time limit was reached.','TIME_LIMIT');};
  const interp=(x,xs,ys)=>{const n=xs.length;if(x<=xs[0])return ys[0];if(x>=xs[n-1])return ys[n-1];let lo=0,hi=n-1;while(hi-lo>1){const k=(lo+hi)>>1;if(xs[k]<=x)lo=k;else hi=k;}return ys[lo]+(ys[hi]-ys[lo])*(x-xs[lo])/(xs[hi]-xs[lo]);};

  // ------------------------------------------------------------------ quadrature on [0,1]
  function gauss(n){
    const t=new Float64Array(n),w=new Float64Array(n);
    for(let i=0;i<Math.ceil(n/2);i++){
      let z=Math.cos(Math.PI*(i+.75)/(n+.5)),d=1;
      for(let k=0;k<40;k++){let a=1,b=0;for(let j=1;j<=n;j++){const c=b;b=a;a=((2*j-1)*z*b-(j-1)*c)/j;}d=n*(z*a-b)/(z*z-1);const s=a/d;z-=s;if(Math.abs(s)<2e-16)break;}
      t[i]=.5*(1-z);t[n-1-i]=.5*(1+z);w[i]=w[n-1-i]=1/((1-z*z)*d*d);
    }
    return {t,w,n};
  }
  const toEnd=g=>({n:g.n,t:g.t.map(u=>u**4),w:g.w.map((w,i)=>4*w*g.t[i]**3)});   // t = u^4: points crowd at t = 0, where the integrand has a logarithm
  const FAR=gauss(3),MID=gauss(5),NEAR=gauss(10),END=toEnd(gauss(14));

  // ------------------------------------------------------------------ vortex ring of radius R seen from (d, r)
  /* V = G, dG/dr, dG/dR, dG/dr + dG/dR (in the last one the parts in 1/distance cancel analytically), dG/dd. */
  const V=new Float64Array(5);
  function ring(d,r,R){
    const s=r+R,a2=d*d+s*s,h2=d*d+(r-R)*(r-R),a=Math.sqrt(a2),m1=h2/a2;let p=1,b=Math.sqrt(m1),sum=.5*(1-m1),w=1;
    for(let k=0;k<20;k++){const c=.5*(p-b);sum+=w*c*c;const n=.5*(p+b);b=Math.sqrt(p*b);p=n;w*=2;if(c<1e-9*p)break;}
    const K=Math.PI/(2*p),E=K*(1-sum),f=I2/a,e=E/h2;
    V[0]=f*((d*d+r*r+R*R)*K-a2*E);V[1]=r*f*(K+(R*R-r*r-d*d)*e);V[2]=R*f*(K+(r*r-R*R-d*d)*e);V[3]=s*f*(K-E);V[4]=d*f*(K-(r*r+R*R+d*d)*e);
  }
  /* Closed contour with the nodes 0..N-1, both ends on the axis: psi_i = r_i^2/2 - sum_j C_ij q_j at the nodes 1..N-2.
   * X_ij and D_ij: derivatives of that sum for a move of node j in x and in r. */
  function influence(x,r,q,C,X,D){
    const N=x.length;C.fill(0);if(X){X.fill(0);D.fill(0);}
    for(let i=1;i<N-1;i++){
      guard();const px=x[i],pr=r[i],o=i*N;
      for(let j=0;j<N-1;j++){
        const xa=x[j],ra=r[j],dx=x[j+1]-xa,dr=r[j+1]-ra,L=Math.sqrt(dx*dx+dr*dr),tx=dx/L,tr=dr/L,qa=q?q[j]:0,qb=q?q[j+1]:0,k=o+j,atA=i===j;
        if(atA||i===j+1){
          for(let g=0;g<END.n;g++){
            const u=END.t[g],t=atA?u:1-u,w=END.w[g];ring(px-xa-t*dx,pr,ra+t*dr);const G=w*L*V[0];C[k]+=(1-t)*G;C[k+1]+=t*G;
            if(X){const qv=qa+(qb-qa)*t,e=(atA?-w:w)*qv*V[0],f=w*L*qv,zx=f*u*V[4]+e*tx,zr=f*u*V[2]-e*tr,own=atA?k:k+1,other=atA?k+1:k;X[own]+=zx;X[other]-=zx;D[own]+=f*V[3]-zr;D[other]+=zr;}
          }
        }else{
          const e1=(px-xa)**2+(pr-ra)**2,e2=(px-x[j+1])**2+(pr-r[j+1])**2,z2=Math.min(e1,e2)/(L*L),rule=z2<4?NEAR:z2<36?MID:FAR;
          for(let g=0;g<rule.n;g++){
            const t=rule.t[g],w=rule.w[g];ring(px-xa-t*dx,pr,ra+t*dr);const G=w*L*V[0];C[k]+=(1-t)*G;C[k+1]+=t*G;
            if(X){const qv=qa+(qb-qa)*t,e=w*qv*V[0],f=w*L*qv,zx=f*V[4],zr=f*V[2];X[k]-=(1-t)*zx+e*tx;X[k+1]+=e*tx-t*zx;X[o+i]+=zx;D[k]+=(1-t)*zr-e*tr;D[k+1]+=t*zr+e*tr;D[o+i]+=f*V[1];}
          }
        }
      }
    }
  }
  const cubic=(x,xs,ys,n=xs.length)=>{                       // cubic through the four nearest of the first n points
    if(x<=xs[0])return ys[0];if(x>=xs[n-1])return ys[n-1];let lo=0,hi=n-1;while(hi-lo>1){const k=(lo+hi)>>1;if(xs[k]<=x)lo=k;else hi=k;}
    const a=Math.max(0,Math.min(n-4,lo-1));let v=0;for(let i=a;i<a+4;i++){let w=ys[i];for(let j=a;j<a+4;j++)if(j!==i)w*=(x-xs[j])/(xs[i]-xs[j]);v+=w;}return v;
  };
  /* Thickness of a guess at the station u. Behind its last node before the end point it falls to zero as a power of the distance: 1 for a round end
   * on the wall, down to 0 for a cavity that bulges behind the body. */
  const thickness=(u,{u:U,h})=>{
    const n=U.length-1;if(u<=U[n-1])return cubic(u,U,h,n);
    return h[n-1]*(Math.max(0,1-u)/(1-U[n-1]))**Math.max(0,Math.min(1.5,Math.log(h[n-1]/h[n-2])/Math.log((1-U[n-1])/(1-U[n-2]))));
  };
  function solveLinear(A,b,n){
    for(let k=0;k<n;k++){
      let p=k,big=Math.abs(A[k*n+k]);for(let i=k+1;i<n;i++){const v=Math.abs(A[i*n+k]);if(v>big){big=v;p=i;}}
      if(!(big>0))fail('The system of equations is singular.');
      if(p!==k){for(let j=k;j<n;j++){const t=A[k*n+j];A[k*n+j]=A[p*n+j];A[p*n+j]=t;}const t=b[k];b[k]=b[p];b[p]=t;}
      const d=A[k*n+k];for(let i=k+1;i<n;i++){const f=A[i*n+k]/d;if(f){for(let j=k+1;j<n;j++)A[i*n+j]-=f*A[k*n+j];b[i]-=f*b[k];}}
    }
    for(let i=n-1;i>=0;i--){let s=b[i];for(let j=i+1;j<n;j++)s-=A[i*n+j]*b[j];b[i]=s/A[i*n+i];}
    return b;
  }
  function leastSquares(cols,b){                             // Householder QR; overwrites its arguments
    const m=b.length,n=cols.length,R=new Float64Array(n);
    for(let k=0;k<n;k++){const c=cols[k];let s=0;for(let i=k;i<m;i++)s+=c[i]*c[i];s=Math.sqrt(s);if(!(s>0))fail('The starting problem is singular.');if(c[k]>0)s=-s;R[k]=s;c[k]-=s;const h=-s*c[k];for(let j=k+1;j<=n;j++){const t=j<n?cols[j]:b;let v=0;for(let i=k;i<m;i++)v+=c[i]*t[i];v/=h;for(let i=k;i<m;i++)t[i]-=v*c[i];}}
    const z=new Float64Array(n);for(let k=n-1;k>=0;k--){let s=b[k];for(let j=k+1;j<n;j++)s-=cols[j][k]*z[j];z[k]=s/R[k];}return z;
  }
  /* Speeds on a given closed contour (fully wetted body, no cavity). */
  function speeds(x,r){
    const N=x.length,M=N-2,C=new Float64Array(N*N),A=new Float64Array(M*M),b=new Float64Array(M);influence(x,r,null,C,null,null);
    for(let i=1;i<=M;i++){for(let j=1;j<=M;j++)A[(i-1)*M+j-1]=C[i*N+j]/r[i];b[i-1]=.5*r[i];}
    const q=new Float64Array(N);q.set(solveLinear(A,b,M),1);return q;
  }

  // ------------------------------------------------------------------ body and mesh
  /* Meridian x = -a cos t, r = sin t, t = 0 at the front; a = length/diameter. Arc length from the front by Gauss integration. */
  function spheroid(a){
    const K=720,g=gauss(4),S=new Float64Array(K+1),speed=t=>Math.hypot(a*Math.sin(t),Math.cos(t)),arc=(p,e)=>{let s=0;for(let k=0;k<4;k++)s+=g.w[k]*speed(p+(e-p)*g.t[k]);return s*(e-p);};
    for(let k=0;k<K;k++)S[k+1]=S[k]+arc(Math.PI*k/K,Math.PI*(k+1)/K);
    const T=Float64Array.from({length:K+1},(_,k)=>Math.PI*k/K),cell=t=>Math.min(K-1,Math.max(0,Math.floor(t*K/Math.PI))),length=t=>S[cell(t)]+arc(T[cell(t)],t);
    const e2=1-1/(a*a),e=Math.sqrt(e2),Lx=a-1<1e-6?1/3:(1-e2)*(Math.atanh(e)-e)/(e2*e),top=1/(1-Lx);
    return {a,S:S[K],length,angle:s=>{let t=interp(s,S,T);for(let k=0;k<3;k++)t-=(length(t)-s)/speed(t);return t;},x:t=>-a*Math.cos(t),r:t=>Math.sin(t),slope:t=>Math.cos(t)/(a*Math.sin(t)),
      radius:x=>Math.sqrt(Math.max(0,1-(x/a)**2)),at:s=>{const t=interp(s,S,T),u=t-(length(t)-s)/speed(t),v=u-(length(u)-s)/speed(u),w=speed(v),c=Math.cos(v),n=Math.sin(v);return {x:-a*c,r:n,nx:-c/w,nr:a*n/w,k:a/(w*w*w)};},wetCp:x=>{const c=-x/a,s2=Math.max(0,1-c*c);return 1-top*top*s2/(s2+c*c/(a*a));},inceptionSigma:top*top-1};     // at: point, outward normal and curvature at the arc length s; wetCp: exact fully wetted flow
  }
  /* Nodes on [0,l]; local size min(hmax, hA + growth x, hB + growth (l - x))/m. */
  function stations(l,hA,hB,hmax,growth,m,cells=0){
    const K=2400,X=new Float64Array(K+1),I=new Float64Array(K+1),half=K/2,ea=Math.log1p(.5*l/hA)/half,eb=Math.log1p(.5*l/hB)/half,size=x=>Math.min(hmax,hA+growth*x,hB+growth*(l-x));
    for(let k=0;k<=half;k++){X[k]=hA*Math.expm1(k*ea);X[K-k]=l-hB*Math.expm1(k*eb);}X[half]=.5*l;X[K]=l;
    for(let k=1;k<=K;k++)I[k]=I[k-1]+.5*(1/size(X[k])+1/size(X[k-1]))*(X[k]-X[k-1]);
    const n=cells||Math.max(6,Math.ceil(m*I[K])),out=new Float64Array(n+1);for(let i=1;i<n;i++)out[i]=interp(I[K]*i/n,I,X);out[n]=l;return out;
  }
  /* ln(q/qc) = a1 d^.5 + a3 d^1.5 + a5 d^2.5 at the distance d ahead of the detachment point. a1 = 0 is smooth detachment. */
  function detachment(p,share=.15){
    const {x,r,q,iD,qc,l}=p,d=[];let s=0;for(let i=iD;i>0;i--){s+=Math.hypot(x[i]-x[i-1],r[i]-r[i-1]);d.push(s);}
    let k=0;while(k<d.length-1&&d[k]<share*Math.min(s,1.5*l,1.2))k++;k=Math.min(d.length-1,Math.max(6,k));const R=d[k-1],b=Float64Array.from({length:k},(_,i)=>{const v=q[iD-1-i];if(!(v>0))fail('The flow reverses ahead of the detachment point.');return Math.log(v/qc);});
    return leastSquares([.5,1.5,2.5].map(e=>Float64Array.from({length:k},(_,i)=>(d[i]/R)**e)),b)[0]/Math.sqrt(R);
  }

  // ------------------------------------------------------------------ the cavity
  const DEG=Math.PI/180,round=v=>1-Math.sqrt(Math.max(0,1-v));
  /* Cavity between the points sD and sE. They are lengths along the wall from the front; the line goes on behind the body along the axis, so a point
   * sE > S (S: the rear tip) is the point x = a + sE - S of the axis. The nodes of a cavity that ends on the wall sit at the distance h from the wall,
   * on the wall normal at the station s; those of a cavity that ends behind the body at the distance h from the axis, at x = s.
   * End of the cavity as in the hydrofoil solver: over the last length lam the speed on the cavity falls as qc sqrt(1 - xi^2) from the cavity speed to
   * zero at the end point, xi = 1 - (distance from the end)/lam, and lam = h where this zone starts. On a flat wall or on the axis that is a round end.
   * Unknowns: q on the front wall, h, qc, lam, sD, sE, q on the rear wall. Equations: psi = 0 at every node, h = lam at the start of the end zone,
   * smooth detachment, and the given end or the given cavitation number. Newton's method, exact derivatives: the nodes slide with sD, sE and lam.
   * guess: a neighbouring solution, or only sD, sE, lam and the thickness top of a first cavity. hold: sD stays as given instead of smooth detachment. */
  function cavity(body,guess,{end=null,sigma=null,m=1,cap=20,hw=.05,hD=.006,growth=.1,hc=.016,hb=.006,rule=1,share=.15,hold=false,tol=2e-12,maxit=15}={}){
    const S=body.S,D0=guess.sD,E0=end===null?guess.sE:end,behind=E0>S,X0=body.at(D0).x,l=behind?body.a+E0-S-X0:E0-D0,L0=Math.min(guess.lam,.4*l);if(!(D0>.1&&l>.01&&Math.abs(S-E0)>.01&&L0>0)||guess.w&&behind!==(guess.y===null))fail('The search left the range of the model.');
    const nc=Math.max(3,Math.round(cap*m)),lw=l-L0,hT=L0*Math.sin(.5*Math.PI/nc)*m,h1=Math.min(hD,.02*D0,.03*l),h2=Math.min(hT,.1*(S-E0)),hn=Math.min(hw,.12/body.a);
    const fs=stations(D0,hn,h1,hw,growth,m),cs=stations(lw,h1,hT,Math.max(hT,Math.min((behind?.04:.06)*l,Math.max(.03,behind?hc*l*Math.min(1,(20/l)**.45):hb*l))),growth,m),ws=behind?[0]:stations(S-E0,h2,hn,hw,growth,m),iD=fs.length-1,iT=iD+cs.length-1,iE=iT+nc,N=iE+ws.length;
    const F64=()=>new Float64Array(N),u0=F64(),law=F64(),aD=F64(),aE=F64(),aL=F64(),x=F64(),r=F64(),nx=F64(),nr=F64(),kap=F64(),s=F64();let h=F64(),q=F64(),qc=guess.qc,sD=D0,sE=E0,lam=L0;
    u0.set(fs);for(let i=1;i<cs.length;i++)u0[iD+i]=cs[i];for(let i=1;i<nc;i++)u0[iT+i]=l-L0*(1-Math.cos(.5*Math.PI*(nc-i)/nc));for(let i=0;i<ws.length;i++)u0[iE+i]=i?ws[i]:l;      // u0: from the front, on the cavity from its start, on the rear wall from its end
    for(let i=0;i<N;i++){                                    // s = s0 + aD (change of the start) + aE (sE - E0) + aL (lam - L0)
      if(i<=iD)aD[i]=u0[i]/D0;else if(i<iT){const u=u0[i]/lw;aD[i]=1-u;aE[i]=u;aL[i]=-u;}else if(i<=iE){aE[i]=1;aL[i]=-(l-u0[i])/L0;}else aE[i]=1-u0[i]/(S-E0);
      if(i>=iD&&i<iE)law[i]=Math.sqrt(1-Math.max(0,1-(i===iD?l:l-u0[i])/L0)**2);
    }
    const size=guess.h&&!behind?Math.sqrt(L0/guess.lam*l/guess.l):1,rD=body.at(D0).r,c0=2*guess.top*guess.top-rD*rD+2*guess.top*Math.sqrt(Math.max(0,guess.top*guess.top-rD*rD));
    for(let k=iD+1;k<iE;k++){const u=u0[k]/l;h[k]=guess.h?size*thickness(round(u),guess):behind?Math.sqrt((1-u)*(rD*rD+c0*u)):k===iT?L0:guess.top*u**2.6*Math.sqrt(1-u)/.254;}
    /* Smooth detachment: ln(q/qc) = a1 d^.5 + a3 d^1.5 + a5 d^2.5 ahead of the cavity; a1 is the sum of pick[i] ln(q/qc) over the last nodes. */
    let k1=0;while(k1<iD-1&&D0-u0[iD-1-k1]<share*Math.min(D0,1.5*l,1.2))k1++;k1=Math.min(iD-1,Math.max(6,k1));const R1=D0-u0[iD-k1],B=Array.from({length:k1},(_,i)=>[.5,1.5,2.5].map(p=>((D0-u0[iD-1-i])/R1)**p)),G3=new Float64Array(9);
    for(const b of B)for(let i=0;i<3;i++)for(let j=0;j<3;j++)G3[3*i+j]+=b[i]*b[j];const row=solveLinear(G3,Float64Array.from([1,0,0]),3),pick=B.map(b=>b[0]*row[0]+b[1]*row[1]+b[2]*row[2]),all=pick.reduce((a,v)=>a+v,0);
    let xD=X0;const place=()=>{
      xD=body.at(sD).x;
      for(let i=0;i<N;i++){
        const free=behind&&i>iD;s[i]=free?X0+u0[i]+aD[i]*(xD-X0)+aE[i]*(sE-E0)+aL[i]*(lam-L0):(i<=iD?0:i<iE?D0:E0)+u0[i]+aD[i]*(sD-D0)+aE[i]*(sE-E0)+aL[i]*(lam-L0);if(i===iE&&!behind)s[i]=sE;
        if(free){x[i]=s[i];r[i]=h[i];nr[i]=1;continue;}const p=body.at(s[i]);nx[i]=p.nx;nr[i]=p.nr;kap[i]=p.k;x[i]=p.x+h[i]*p.nx;r[i]=p.r+h[i]*p.nr;
      }
      r[0]=r[N-1]=0;x[0]=-body.a;if(!behind)x[N-1]=body.a;
    };
    place();const nf=iD-1,nh=iE-iD-1,c1=nf+nh,cR=c1+4,M=N+1,C=new Float64Array(N*N),X=new Float64Array(N*N),D=new Float64Array(N*N),J=new Float64Array(M*M),F=new Float64Array(M);
    if(guess.w){for(let i=1;i<iD;i++)q[i]=cubic(u0[i]/D0,guess.v,guess.w);for(let i=iE;i<N-1;i++)q[i]=cubic((i>iE?u0[i]:0)/(S-E0),guess.y,guess.z);}
    else{                                                    // speeds that best satisfy psi = 0 on the starting shape
      influence(x,r,q,C,null,null);const cols=Array.from({length:nf+1+N-1-iE},()=>new Float64Array(N-2)),b=new Float64Array(N-2);
      for(let i=1;i<N-1;i++){const v=1/r[i];b[i-1]=.5*r[i];for(let j=1;j<iD;j++)cols[j-1][i-1]=C[i*N+j]*v;let c=0;for(let j=iD;j<iE;j++)c+=C[i*N+j]*law[j];cols[nf][i-1]=c*v;for(let j=iE;j<N-1;j++)cols[nf+1+j-iE][i-1]=C[i*N+j]*v;}
      const z=leastSquares(cols,b);for(let j=1;j<iD;j++)q[j]=z[j-1];qc=z[nf];for(let j=iE;j<N-1;j++)q[j]=z[nf+1+j-iE];
    }
    const residual=()=>{
      for(let k=iD;k<iE;k++)q[k]=qc*law[k];influence(x,r,q,C,X,D);
      for(let i=1;i<N-1;i++){let v=.5*r[i]*r[i];for(let j=1;j<N-1;j++)v-=C[i*N+j]*q[j];F[i-1]=v/r[i];}
      F[N-2]=h[iT]-rule*lam;let a1=0;for(let i=0;i<k1;i++)a1+=pick[i]*Math.log(q[iD-1-i]/qc);F[N-1]=hold?sD-D0:a1;F[N]=end===null?qc*qc-1-sigma:sE-end;let big=0;for(const v of F)if(!(Math.abs(v)<=big))big=Math.abs(v);return big;
    };
    let res=residual(),steps=0;const res0=res;
    for(;steps<maxit&&res>tol&&!(steps>6&&res>1e-3*res0);steps++){
      J.fill(0);const gD=behind?nr[iD]:1;                     // the start of a cavity behind the body moves along the axis by nr dsD
      for(let i=1;i<N-1;i++){
        const o=(i-1)*M,v=1/r[i],row=i*N;for(let j=1;j<iD;j++)J[o+j-1]=-C[row+j]*v;let c=0,zD=0,zE=0,zL=0;for(let k=iD;k<iE;k++)c-=C[row+k]*law[k];J[o+c1]=c*v;
        for(let k=iD+1;k<iE;k++)J[o+nf+k-iD-1]=((i===k?r[i]*nr[i]:0)-X[row+k]*nx[k]-D[row+k]*nr[k])*v;
        for(let k=1;k<N;k++){const w=(1+kap[k]*h[k])*((D[row+k]-(i===k?r[i]:0))*nx[k]-X[row+k]*nr[k]);zD+=(k>iD?gD:1)*aD[k]*w;zE+=aE[k]*w;zL+=aL[k]*w;}J[o+c1+1]=zL*v;J[o+c1+2]=zD*v;J[o+c1+3]=zE*v;      // a node moves by (1 + kap h)(nr, -nx) ds
        if(behind&&i>iD)J[o+nf+i-iD-1]-=2*F[i-1]*v;          // Newton's method for psi/r^2: on the axis psi vanishes for every shape, so r = 0 must not be a root
        for(let j=iE;j<N-1;j++)J[o+cR+j-iE]=-C[row+j]*v;
      }
      J[(N-2)*M+nf+iT-iD-1]=1;J[(N-2)*M+c1+1]=-rule;if(hold)J[(N-1)*M+c1+2]=1;else{for(let i=0;i<k1;i++)J[(N-1)*M+iD-2-i]=pick[i]/q[iD-1-i];J[(N-1)*M+c1]=-all/qc;}if(end===null)J[N*M+c1]=2*qc;else J[N*M+c1+3]=1;
      const z=solveLinear(J,F.map(v=>-v),M),q0=q.slice(),h0=h.slice(),[b0,l0,d0,e0]=[qc,lam,sD,sE],before=res,cut=(v,top)=>top/Math.max(Math.abs(v),1e-300);let step=Math.min(1,cut(z[c1],.25),cut(z[c1+1],.35*lam),cut(z[c1+2],.15*Math.min(1,l)),cut(z[c1+3],.15*(behind?l:Math.min(1,l)))),ok=false;
      for(let n=0;n<12&&!ok;n++){
        for(let j=1;j<iD;j++)q[j]=q0[j]+step*z[j-1];for(let k=iD+1;k<iE;k++){h[k]=h0[k]+step*z[nf+k-iD-1];if(k>=iT||behind)h[k]=Math.max(h[k],.3*h0[k]);}qc=b0+step*z[c1];lam=l0+step*z[c1+1];sD=d0+step*z[c1+2];sE=e0+step*z[c1+3];for(let j=iE;j<N-1;j++)q[j]=q0[j]+step*z[cR+j-iE];
        if(lam>0&&lam<.8*l&&(behind?sE-S:S-sE)>.01&&sD>.1){place();res=residual();ok=Number.isFinite(res)&&(res<before*(1-1e-3*step)||steps<6&&res<3*before);}if(!ok)step*=.5;
      }
      if(!ok){q=q0;h=h0;[qc,lam,sD,sE]=[b0,l0,d0,e0];place();res=residual();break;}
    }
    if(!(res<Math.max(1e-9,2*tol)))fail('The shape of the cavity did not converge (residual '+res.toExponential(1)+').');
    const part=(a,b,f)=>Float64Array.from({length:b-a+1},(_,i)=>f(a+i)),l1=behind?x[iE]-xD:sE-sD,from=behind?xD:sD;
    return {body,behind,sD,sE,l:l1,t:body.angle(sD),m,x,r,q,h,s,qc,lam,iD,iT,iE,sigma:qc*qc-1,residual:res,steps,off:Math.max(Math.abs(Math.log(lam/L0))/.08,Math.abs(l1/l-1)/.04),
      guess:{sD,sE,lam,qc,l:l1,u:part(iD,iE,k=>k===iD?0:k===iE?1:round((s[k]-from)/l1)),h:part(iD,iE,k=>k===iD&&behind?r[iD]:k===iE?0:h[k]),v:part(0,iD,k=>s[k]/sD),w:part(0,iD,k=>q[k]),y:behind?null:part(iE,N-1,k=>(s[k]-sE)/(S-sE)),z:behind?null:part(iE,N-1,k=>q[k])}};
  }
  /* The same on a mesh that fits the cavity that was found: built again if lam moved by more than 8 % or the length by more than 4 %. */
  function fitted(body,guess,o){let p=cavity(body,guess,o);for(let k=0;k<6&&p.off>1;k++)p=cavity(body,p.guess,o);return p;}
  /* Starting values beyond the solution p, from it and the solution o before it: f = 1 is one more step of the same size.
   * Speeds and end points are extended linearly, lam and the thickness as powers of the length. */
  function ahead(p,o,f){
    const g=p.guess,b=o.guess,line=(v,w)=>v+f*(v-w),more=(X,Y,A,B)=>Y&&Y.map((v,i)=>line(v,cubic(X[i],A,B))),sD=line(g.sD,b.sD),sE=line(g.sE,b.sE),l=line(g.l,b.l),n=Math.log(Math.max(.2,l/g.l))/Math.log(g.l/b.l);
    return {sD,sE,l,qc:line(g.qc,b.qc),lam:g.lam*(g.lam/b.lam)**n,u:g.u,h:g.h.map((v,i)=>{const w=thickness(g.u[i],b);return v>0&&w>0?v*(v/w)**n:v;}),v:g.v,w:more(g.v,g.w,b.v,b.w),y:g.y,z:more(g.y,g.z,b.y,b.z)};
  }
  /* First cavities, from earlier solutions, for bodies of 1 to 8 diameters. On the wall: length/diameter, thickness and lam of a cavity that ends 126
   * degrees from the front. Behind the body: length/diameter, end x, start in degrees, largest radius, lam. */
  const ON_WALL=[[1,.0283,.0171],[1.25,.02169,.00959],[1.5,.01761,.0058],[3,.00861,.000798],[5,.00544,.000186],[8,.00372,.0000502]],BEHIND=[[1,4,62.6,1.211,.999],[1.25,4,61.3,1.173,.938],[2,5.5,57.1,1.168,.788],[3,7,54.2,1.147,.653],[5,9,52.5,1.099,.494],[8,13,50.3,1.083,.364]];
  function firstCavity(body,behind,m=1){
    const T=behind?BEHIND:ON_WALL,pick=k=>Math.exp(interp(Math.log(body.a),T.map(v=>Math.log(v[0])),T.map(v=>Math.log(v[k])))),end=behind?body.S+pick(1)-body.a:body.length(126*DEG),sD=body.length((behind?pick(2):81.4)*DEG),top=pick(behind?3:1),lam=pick(behind?4:2),small=Math.min(1e-7,.001*lam);
    for(const f of [1,1.1,.9,1.3,.75]){try{return fitted(body,cavity(body,{sD,sE:end,top:behind?1+f*(top-1):f*top,lam:behind?lam:f*f*lam},{end,m,hold:true,tol:.01*lam}).guess,{end,m,tol:small});}catch(x){if(x.code!=='NO_SOLUTION')throw x;}}
    return fail('No starting cavity was found for this body.');
  }
  /* The next cavity: its end moves by about step, or by less if that fails. The step is an angle of the wall, or behind the body the change of ln(length). o: the solution before p. */
  const angleOf=(body,p)=>p.behind?0:body.angle(p.sE),moved=(body,p,step)=>p.behind?Math.max(body.S+.3*(p.sE-body.S),p.sE+p.l*Math.expm1(step)):body.length(angleOf(body,p)+step);      // the end after a step; behind the body it stays there
  function next(body,p,o,step){
    for(let i=0;i<7;i++){
      const end=moved(body,p,step),tol=Math.min(1e-7,1e-3*p.lam);let g;
      if(o)g=ahead(p,o,(end-p.sE)/(p.sE-o.sE));else if(p.behind)g={...p.guess,sE:end,l:p.l+end-p.sE};else{const sD=body.length(p.t-.236*step),k=(end-sD)/p.l;g={...p.guess,sD,sE:end,l:end-sD,lam:p.lam*k**5.5,h:p.guess.h.map(v=>v*k**3.25)};}
      try{return cavity(body,g,{end,m:p.m,tol});}catch(x){if(x.code!=='NO_SOLUTION')throw x;step*=.5;}
    }
    return fail('The step to the next cavity failed.');
  }
  /* The cavity of a given cavitation number. sigma falls while the end moves from the widest place of the body to the rear tip and away from it. The way
   * there is calculated on a coarse mesh. */
  const FIRST_END=100*DEG,LAST_END=178.5*DEG;
  function approach(body,sigma,behind,o={}){
    let p=firstCavity(body,behind,.6),last=null,reach=behind?.35:.13;const big=behind?.5:.13;
    for(let k=0;k<60;k++){
      const f=last?(sigma-p.sigma)/(p.sigma-last.sigma):0,e=angleOf(body,p),want=behind?last?Math.log(p.sigma/sigma)*Math.log(p.l/last.l)/Math.log(last.sigma/p.sigma):sigma<p.sigma?Math.max(.05,Math.log(p.sigma/sigma)):Math.min(-.05,Math.log(p.sigma/sigma)):last?f*(e-angleOf(body,last)):sigma<p.sigma?.1:-.1;
      if(last&&Math.abs(want)<=reach){try{return fitted(body,ahead(p,last,behind?(moved(body,p,want)-p.sE)/(p.sE-last.sE):f),{...o,sigma});}catch(x){if(x.code!=='NO_SOLUTION')throw x;reach*=.3;}}
      if(!behind&&want<0&&e<FIRST_END+1e-9)throw new Stop('','INCIPIENT');if(!behind&&want>0&&e>LAST_END-1e-9)fail('The end of the cavity left the body.');
      const n=next(body,p,last,behind?Math.max(-.35,Math.min(big,want)):Math.max(FIRST_END-e,-.2*(e-p.t),Math.min(LAST_END-e,big,want)));last=p;p=n;
    }
    return fail('The wanted cavitation number was not reached.');
  }

  // ------------------------------------------------------------------ results and checks
  function report(p){
    const {body,behind,x,r,q,h,qc,iD,iT,iE,sigma}=p,N=x.length,a=body.a,g=MID;let front=0,rear=0,zone=0,wet=0,vol=0,margin=Infinity,marginX=0,gap=Infinity,gapX=null,top=iD,thick=0,back=-Infinity;
    for(let i=0;i<N-1;i++){
      let v=0;for(let k=0;k<g.n;k++){const t=g.t[k],w=q[i]+(q[i+1]-q[i])*t;v+=2*g.w[k]*(qc*qc-w*w)*(r[i]+(r[i+1]-r[i])*t)*(r[i+1]-r[i]);}
      if(i<iD)front+=v;else if(i>=iE)rear+=v;else{zone-=v;vol+=Math.PI*(x[i+1]-x[i])*(r[i]*r[i]+r[i]*r[i+1]+r[i+1]*r[i+1])/3;}
      if(i<iD||i>=iE)wet+=Math.PI*(r[i]+r[i+1])*Math.hypot(x[i+1]-x[i],r[i+1]-r[i]);
    }
    for(let i=0;i<N;i++)if(i<iD||i>=iE&&!behind){const c=qc*qc-q[i]*q[i];if(c<margin){margin=c;marginX=x[i];}}
    for(let i=iD+1;i<iE;i++){const d=behind?x[i]<a?r[i]-body.radius(x[i]):Infinity:h[i];if(d<gap){gap=d;gapX=x[i];}if(d<Infinity)thick=Math.max(thick,d);if(r[i]>r[top])top=i;}
    for(let i=iD;i<=iE;i++)back=Math.max(back,x[i]);
    let rm=r[top];if(top>iD){const u=x[top-1]-x[top],v=x[top+1]-x[top],d=(r[top-1]-rm)/u,e=(r[top+1]-rm)/v,c=(e-d)/(v-u),b=d-c*u;if(c<0&&Math.abs(b/(2*c))<Math.max(-u,v))rm-=b*b/(4*c);}      // the largest radius lies between nodes
    const c=u=>Math.PI*(u-u**3/(3*a*a)),xD=x[iD],xE=x[iE],wall=front+rear,part=behind?1:zone*zone/(zone*zone+4e-4);
    /* The forces on the front and the rear wall nearly cancel for a thin cavity on the wall: there the force on the end zone is the accurate value of the same drag. */
    return {sigma,onBody:!behind,cavitySpeed:qc,detachmentAngle:p.t/DEG,detachmentX:xD,detachmentRadius:r[iD],endAngle:behind?null:body.angle(p.sE)/DEG,endX:xE,endRadius:r[iE],rearX:back,length:back-xD,maximumRadius:rm,maximumRadiusX:x[top],maximumThickness:behind?null:thick,zone:p.lam,volume:vol-c(Math.min(a,xE))+c(xD),wettedArea:wet,
      dragCoefficient:zone+(wall-zone)*part,wallDrag:wall,momentumDrag:zone,minimumMargin:margin,minimumMarginX:marginX,minimumGap:gap,minimumGapX:gapX,smoothness:detachment(p),residual:p.residual,panels:N-1,wallPanels:iD+N-1-iE};
  }
  /* The checks every shown cavity has to pass. */
  function judge(v,drag=.005){
    const failed=[];
    if(!(v.minimumMargin>=0))failed.push('the pressure on the wetted wall falls below vapour pressure');
    if(!(v.minimumGap>=-1e-9))failed.push('the cavity cuts the body');
    if(!(Math.abs(v.momentumDrag-v.wallDrag)<=drag*v.wallDrag+(v.onBody?.1*drag:0)))failed.push(`the drag from the wall pressure differs from the force on the end of the cavity by more than ${100*drag} %`);
    return failed;
  }
  /* Cavitation number at which the end of the cavity reaches the rear tip (178.5 degrees, doubled mesh), for a = length/diameter. Above it the cavity ends on the body. */
  const TIP=[[1,.529809],[1.1,.505167],[1.25,.468204],[1.5,.410599],[1.75,.360404],[2,.317774],[2.5,.251523],[3,.20394],[3.5,.168915],[4,.142447],[5,.105764],[6,.082058],[7,.065786],[8,.054091]];
  const tipSigma=a=>Math.exp(cubic(Math.log(a),TIP.map(v=>Math.log(v[0])),TIP.map(v=>Math.log(v[1]))));
  /* Unit problem: a = length/diameter, sigma = cavitation number. end: 'wall' or 'behind' forces one of the two ends, options go to the solver (both only for tests). */
  function solveUnit({ratio:a,sigma,maxSeconds=120,fine=2,end=null,options={}}){
    const started=Date.now(),out=(status,code,message,more={})=>({version:VERSION,status,code,message,ratio:a,sigma,seconds:(Date.now()-started)/1000,...more});
    if(!(a>=1&&a<=MAX_RATIO))return out('refused','BODY_RANGE',`This cavity solver takes bodies with a length of 1 to ${MAX_RATIO} diameters.`);
    if(!(sigma>=MIN_SIGMA))return out('refused','SIGMA_RANGE',`This cavity solver was tested for σ of ${MIN_SIGMA} and more.`);
    const body=spheroid(a),behind=end?end==='behind':sigma<tipSigma(a),inception=body.inceptionSigma.toPrecision(4);
    if(sigma>=body.inceptionSigma)return out('no-cavity','WETTED',`No cavity: in fully wetted flow the lowest pressure of this body is above vapour pressure for σ above ${inception}.`,{inceptionSigma:body.inceptionSigma});
    deadline=started+1000*maxSeconds;
    try{
      const coarse=approach(body,sigma,behind,options),first=report(coarse);if(!behind&&first.maximumThickness<.001)throw new Stop('','INCIPIENT');
      const p=fitted(body,coarse.guess,{...options,sigma,m:fine}),v=report(p),failed=[...judge(first,.02).map(s=>s+' (standard mesh)'),...judge(v)];
      const change={};for(const k of ['length','maximumRadius','volume','dragCoefficient'])change[k]=v[k]/first[k]-1;change.detachmentAngle=v.detachmentAngle-first.detachmentAngle;
      const moved=(k,small)=>Math.abs(v[k]-first[k])>.02*Math.abs(v[k])+(behind?0:small);      // a very thin cavity on the wall has a volume and a drag near zero
      if(moved('length',.002)||moved('volume',.002)||moved('dragCoefficient',.0005))failed.push('the result changes by more than 2 % on the finer mesh');
      const result={body:{ratio:a,inceptionSigma:body.inceptionSigma,tipSigma:tipSigma(a)},values:v,standardMesh:first,meshChange:change,contour:{x:Array.from(p.x),r:Array.from(p.r),q:Array.from(p.q),detachment:p.iD,zone:p.iT,end:p.iE}};
      return failed.length?out('unresolved','CHECK_FAILED','A cavity was calculated but it fails a check: '+failed.join('; ')+'.',result):out('solved','OK','',result);
    }catch(e){
      if(!(e instanceof Stop))throw e;
      if(e.code==='TIME_LIMIT')return out('unresolved',e.code,'The time limit was reached before the checks were complete.');
      if(e.code==='INCIPIENT')return out('no-cavity',e.code,`Cavitation of this body starts at σ = ${inception}. At this σ, just below it, the calculated cavity is thinner than a thousandth of the radius of the body.`,{inceptionSigma:body.inceptionSigma});
      return out('unresolved',e.code,'No cavity was found that passes the checks. '+e.message);
    }finally{deadline=Infinity;}
  }
  /* Cp at stations of the wetted wall between the nodes i0 and i1 of a contour, about .03 apart, closer to each other next to the end of the cavity. */
  function wall(p,i0=0,i1=p.iD){
    const x=[],cp=[];let s=0,last=-1;for(let i=i0;i<=i1;i++){if(i>i0)s+=Math.hypot(p.x[i]-p.x[i-1],p.r[i]-p.r[i-1]);if(i===i1||s-last>=(i0?Math.min(.03,.01+.2*s):.03)){x.push(p.x[i]);cp.push(1-p.q[i]**2);last=s;}}
    return {x,cp};
  }
  /* Cavities of one body on one mesh, from a thin one on the wall to a tenth of the cavitation number at which the end reaches the rear tip. The mesh is the standard one
   * for bodies of up to 3 diameters and up to 40 % coarser for longer ones, which need more panels. */
  function sweep({ratio:a,points=24,lowest=.09,maxSeconds=90}){
    if(!(a>=1&&a<=MAX_RATIO))fail(`This cavity solver takes bodies with a length of 1 to ${MAX_RATIO} diameters.`,'BODY_RANGE');
    deadline=Date.now()+1000*maxSeconds;
    try{
      const body=spheroid(a),rows=[],top=tipSigma(a),m=Math.max(.6,Math.min(1,1.3-.1*a)),take=p=>{const v=report(p),row={wall:wall(p)};if(judge(v,.02).length)return;if(v.onBody)row.rear=wall(p,p.iE,p.x.length-1);for(const k of ['sigma','onBody','length','maximumRadius','volume','dragCoefficient','detachmentX','detachmentAngle','endX','rearX'])row[k]=v[k];rows.push(row);},angle=p=>angleOf(body,p),first=firstCavity(body,false,m);
      let p=first,o=null;while(angle(p)>FIRST_END+.02){const n=next(body,p,o,Math.max(FIRST_END-angle(p),-.2*(angle(p)-p.t)));o=p;p=n;take(p);}rows.reverse();
      p=first;o=null;take(p);while(angle(p)<LAST_END-1e-3){const n=next(body,p,o,Math.min(LAST_END-angle(p),.07));o=p;p=n;take(p);}
      p=approach(body,.985*top,true,{m});o=null;take(p);const end=Math.max(MIN_SIGMA,lowest*top),step=1.15*Math.log(1/lowest)/(points-1);
      while(p.sigma>end&&rows.length<4*points){const n=next(body,p,o,step);o=p;p=n;take(p);}
      return {version:VERSION,ratio:a,inceptionSigma:body.inceptionSigma,tipSigma:top,rows};
    }finally{deadline=Infinity;}
  }
  /* Case of the page: dimensions in m, pressures in Pa. The result has the fields of the fully wetted solver and `cavity`. */
  function solve(o,options={}){
    const R=o.radius,a=o.geometry==='sphere'?1:o.length/(2*R),dynamic=.5*o.density*o.speed**2,sigma=(o.ambientPressure-o.vapourPressure)/dynamic,u=solveUnit({ratio:a,sigma,...options});
    const inputs={geometry:o.geometry,radius:R,length:2*a*R,speed:o.speed,density:o.density,ambientPressure:o.ambientPressure,vapourPressure:o.vapourPressure,cavityMode:'developed',yawDeg:0,incidenceDeg:0},base={version:VERSION,model:'Axisymmetric free-surface BEM with a developed cavity',status:u.status,code:u.code,message:u.message,geometry:o.geometry,inputs,cavitationNumber:sigma,seconds:u.seconds};
    if(u.status!=='solved')return base;
    const body=spheroid(a),{contour:c,values:v,standardMesh,meshChange}=u,N=c.x.length,iD=c.detachment,iE=c.end,onBody=v.onBody,nodes=[],surface=[],keep=[0],back=[];let s=0;const S=c.x.map((x,i)=>i?s+=Math.hypot(x-c.x[i-1],c.r[i]-c.r[i-1]):0),t=v.detachmentAngle*DEG,e=onBody?v.endAngle*DEG:Math.PI;
    for(let i=1;i<iD;i++)if(S[i]-S[keep[keep.length-1]]>=.02&&S[iD]-S[i]>=.012)keep.push(i);keep.push(iD);
    if(onBody)for(let i=iE;i<N;i++)if(i===iE||i===N-1||S[i]-S[back[back.length-1]]>=Math.min(.02,.1*v.zone+.15*(S[i]-S[iE]))&&S[N-1]-S[i]>=.012)back.push(i);      // the pressure behind the end varies over the length of the end zone
    for(const i of keep)nodes.push({x:c.x[i],r:c.r[i]});const covered=Math.max(onBody?2:12,Math.round((e-t)/.07));for(let k=1;k<=covered;k++){const z=t+(e-t)*k/covered;nodes.push({x:body.x(z),r:k===covered&&!onBody?0:body.r(z)});}
    for(const i of back.slice(1))nodes.push({x:c.x[i],r:c.r[i]});
    for(let i=0,f=keep.length-1,g=f+covered;i<nodes.length-1;i++){
      const inCavity=i>=f&&i<g,x=.5*(nodes[i].x+nodes[i+1].x),r=.5*(nodes[i].r+nodes[i+1].r),at=i<f?.5*(S[keep[i]]+S[keep[i+1]]):inCavity?0:.5*(S[back[i-g]]+S[back[i-g+1]]),q=inCavity?v.cavitySpeed:interp(at,S,c.q),cp=inCavity?-sigma:1-q*q;
      surface.push({x:x*R,r:r*R,cp,tangentVelocityRatio:q,pressure:o.ambientPressure+cp*dynamic,referenceCp:body.wetCp(x),inCavity});
    }
    const line=(i,k)=>c.x.slice(i,k+1).map((x,j)=>({x:x*R,r:c.r[i+j]*R})),bodyVolume=4*Math.PI*a/3,angle=k=>o.geometry==='sphere'?v[k]:null;
    let bodyArea=0;for(let i=0;i<nodes.length-1;i++)bodyArea+=Math.PI*(nodes[i].r+nodes[i+1].r)*Math.hypot(nodes[i+1].x-nodes[i].x,nodes[i+1].r-nodes[i].r);
    return {...base,nodes:nodes.map(p=>({x:p.x*R,r:p.r*R})),surface,
      inception:{cavitationNumber:sigma,sampledMinimumCp:-sigma,sampledInceptionSigma:body.inceptionSigma,pressureBelowVapour:false,interpretation:'Steady potential flow with a developed cavity at vapour pressure.'},
      cavity:{onBody,tipSigma:u.body.tipSigma,shape:line(iD,c.zone),closure:line(c.zone,iE),detachmentX:v.detachmentX*R,detachmentRadius:v.detachmentRadius*R,detachmentAngle:angle('detachmentAngle'),endX:v.endX*R,endAngle:onBody?angle('endAngle'):null,rearX:v.rearX*R,length:v.length*R,behindBody:(v.rearX-a)*R,thickness:onBody?v.maximumThickness*R:null,
        maximumRadius:v.maximumRadius*R,maximumRadiusX:v.maximumRadiusX*R,volume:v.volume*R**3,volumeRatio:v.volume/bodyVolume,dragCoefficient:v.dragCoefficient,dragForce:v.dragCoefficient*dynamic*Math.PI*R*R,surfaceSpeed:v.cavitySpeed*o.speed,wettedShare:v.wettedArea/bodyArea},
      diagnostics:{meridionalPanels:v.panels,wallPanels:v.wallPanels,residual:v.residual,minimumCpPlusSigma:v.minimumMargin,minimumGap:v.minimumGap*R,momentumDifference:v.momentumDrag-v.wallDrag,standardPanels:standardMesh.panels,meshChange,seconds:u.seconds}};
  }
  return {VERSION,MAX_RATIO,MIN_SIGMA,tipSigma,solve,solveUnit,sweep,_parts:{gauss,ring,V,influence,solveLinear,leastSquares,speeds,spheroid,stations,detachment,cavity,fitted,ahead,firstCavity,next,approach,report,judge,interp,cubic,FIRST_END,LAST_END}};
});
