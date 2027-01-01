'use strict';
/* What the page of disk, cone and cylinder gives for a disk, as rows of page-disk.json: [sigma, CD, (Rmax/R - 1)/2, L/(4R)].
   node run-disk.cjs <sigma> [<sigma> ...]          for example   node run-disk.cjs 0.1 0.5 */
const path=require('path'),F=require(path.join(__dirname,'..','..','axisymmetric-forward.js')),n=v=>Number(v.toFixed(4));
(async()=>{for(const sigma of process.argv.slice(2).map(Number)){
  const r=await F.solve({mode:'sigma',sigma,Nc:32,maxSeconds:600});if(!r.ok||r.status!=='FORWARD_RESEARCH_FIELD_PASSED')throw Error(sigma+': '+r.status);
  console.log(JSON.stringify([sigma,n(r.drag.CD_directField),n((r.dimensions.RmaxOverRn-1)/2),n(r.dimensions.imageSeparationOverRn/4)]));
}})().catch(e=>{console.error(e.message);process.exitCode=1;});
