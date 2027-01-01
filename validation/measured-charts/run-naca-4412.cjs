'use strict';
/* What the hydrofoil page gives for NACA 4412, as rows of page-naca-4412.json: [sigma, type, end x/c, CL, CD, CM, second solution in the same order].
   node run-naca-4412.cjs <angle in degrees> <sigma,sigma,...>          for example   node run-naca-4412.cjs 10 0.38,1.179,2.149 */
const fs=require('fs'),path=require('path'),[angle,list]=process.argv.slice(2),alpha=Number(angle);
let code=fs.readFileSync(path.join(__dirname,'..','..','cavity-panel.js'),'utf8');
/* 12 degrees is outside the inputs of the page. The program is the same; only its limit is moved for this one angle. */
if(Math.abs(alpha)>10){const old='Math.abs(alpha)>10)throw';if(code.split(old).length!==2)throw Error('limit not found');code=code.replace(old,'Math.abs(alpha)>12)throw');}
const m={exports:{}};new Function('module','exports','require',code)(m,m.exports,require);const P=m.exports,wall=P.parts.naca4(.12,.04,.4),TYPE={upper:'s',lower:'s',both:'b',partial:'p',pair:'d',pocket:'q'},n=v=>Number(v.toFixed(4));
/* Moment about the quarter chord, positive nose up, from the pressure the page draws along the section. */
function moment(pressure){
  let M=0;
  for(const [side,height,k]of [['upper',wall.yUpper,1],['lower',wall.yLower,-1]]){
    const q=pressure[side],y=q.map(([x])=>height(Math.min(1,Math.max(0,x))));
    for(let i=1;i<q.length;i++)M+=k*.5*(q[i][1]+q[i-1][1])*((q[i][0]-q[i-1][0])*(.5*(q[i][0]+q[i-1][0])-.25)+(y[i]-y[i-1])*.5*(y[i]+y[i-1]));
  }
  return M;
}
for(const sigma of list.split(',').map(Number)){
  const r=P.solve({sigma,naca:'4412',alpha,settings:{resolution:0,maxSeconds:300}},{});
  const row=!r.acceptedForDisplay?['-',r.code]:!r.solutions.length?['w',null,n(r.wetted.CL),0,n(moment(r.pressure))]:r.solutions.flatMap(s=>{const k=TYPE[s.regime];return [k+('bd'.includes(k)?'':s.side[0]),n(s.length),n(s.CL),n(s.CD),n(moment(s.pressure))];});
  console.log(JSON.stringify([sigma,...row]));
}
