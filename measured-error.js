/* How far the results of each page are from measurements: one place for all pages. No solver, no fitted number.
   The ranges come from the evidence page each note links to; validation/test-measured-error.cjs calculates them again from the stored data.
   Each function returns {text, href}, or null when the page shows no result. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.MeasuredError=Object.freeze(api);
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const FOIL='validation/cavity-panel-experiments.html',DRAG='validation/drag-measurements.html',BODY='validation/body-cavity.html#sphere-tests',NONE=DRAG+'#not-compared';
  const note=(text,href)=>({text,href}),SIZE=' The size of the cavity was not compared with measurements.';
  /* Measured drag of a sphere and of a spheroid two diameters long with a cavity: lines C_D = a + b sigma through the tests, a from the lowest to the highest of them.
     sigma and re: range of the tests, null when it is not reported. The numbers are those of validation/drag-measurements.json (May 1975). */
  const SPHERE=[{tests:'Hsu and Perry 1954',sigma:[.03,.14],a:[.2553,.269],b:.357,re:[1.2e5,3.3e5],reynolds:'1.2 to 3.3 × 10⁵'},{tests:'Eisenberg and Pond 1948',sigma:[.17,.38],a:[.241,.241],b:.488,re:[3e5,3e5],reynolds:'about 3 × 10⁵'}],
   SPHEROID=[{tests:'Eisenberg and Pond 1948',sigma:null,a:[.126,.126],b:.367,re:null,reynolds:null}];
  const isSphere=ratio=>Math.abs(ratio-1)<1e-6,dragTests=ratio=>isSphere(ratio)?SPHERE:Math.abs(ratio-2)<.01?SPHEROID:[];
  const testAt=(ratio,sigma)=>dragTests(ratio).find(t=>!t.sigma||sigma>=t.sigma[0]&&sigma<=t.sigma[1]),ends=(t,sigma)=>t.a.map(a=>a+t.b*sigma),drags=(t,sigma)=>[...new Set(ends(t,sigma).map(v=>v.toFixed(3)))].join(' to ');
  /* Measured drag coefficient at sigma. No value outside the tests; null when no test of this body is known. */
  function dragAt(ratio,sigma){
    if(!dragTests(ratio).length)return null;const t=testAt(ratio,sigma);if(!t)return {value:'no test at this σ',label:'No test at this σ'};
    const [low,high]=ends(t,sigma),value=drags(t,sigma);return {low,high,value,label:(t.sigma?'Measured at this σ: ':'Line through the tests at this σ: ')+value+' (Re '+(t.reynolds||'not known')+')'};
  }
  const power=x=>{const [m,e]=x.toExponential(1).split('e');return +m+' × 10'+[...String(+e)].map(c=>c==='-'?'⁻':'⁰¹²³⁴⁵⁶⁷⁸⁹'[c]).join('');};
  /* The tests at sigma against the calculated drag. */
  function dragSentence(ratio,sigma,drag,reynolds){
    const t=testAt(ratio,sigma);
    if(!t){const all=dragTests(ratio),below=all.filter(q=>q.sigma[1]<sigma).pop(),above=all.find(q=>q.sigma[0]>sigma),near=[below&&[below,below.sigma[1]],above&&[above,above.sigma[0]]].filter(Boolean);
      return 'No test at this σ. The nearest tests gave C_D '+near.map(([q,s])=>drags(q,s)+' at σ '+s).join(' and ')+'. Where tests exist, the calculated C_D is 15 to 21 % higher.';}
    const [low,high]=ends(t,sigma),more='The calculated C_D is '+[...new Set([high,low].map(m=>Math.round(100*(drag/m-1))))].join(' to ')+' % higher.';
    const lines=(low===high?'The line through the tests gives':'The lines through the tests give')+' C_D '+drags(t,sigma)+' at this σ ('+t.tests+(t.reynolds?', Reynolds number '+t.reynolds:'')+'). ';
    if(!t.sigma)return lines+'The range of σ and the Reynolds number of these tests are not known. '+more;
    const other=reynolds<t.re[0]/1.2||reynolds>t.re[1]*1.2;
    return lines+more+' Here the Reynolds number is about '+power(reynolds)+' (water at 20 °C)'+(other?', where the measured drag can be different.':'.');
  }
  /* A result of cavity-panel.js. */
  function hydrofoil(r){
    if(!r?.acceptedForDisplay)return null;
    if(!r.solutions.length)return note('Without a cavity the calculated lift is too high. On NACA 4412 at 0° to 12° the measured lift was 67 to 75 % of it (one water tunnel, Reynolds number 8 × 10⁵). Friction drag is not calculated.',FOIL);
    const s=r.solutions[0];
    if(s.regime==='partial'||s.regime==='pair')return note('A partial cavity is about right up to 4° and much too long from 6° on. For the same length the calculated σ is on average 8 % too low at 2°, 12 % too high at 4°, 27 % at 6° and 37 to 82 % at 8° and 10° (two sections). On NACA 4412 at 10° and 12° the lift with a partial cavity is 37 to 58 % too high, and with a cavity longer than a third of the chord the drag is 1.7 to 2.9 times the measured one.',FOIL);
    if(s.pocket)return note('Three tests with NACA 4412 at −1° and 0° (σ 0.41 to 0.47) belong to a supercavity with a partial cavity on the other side. There the calculated lift is between 30 % too low and 33 % too high, and the drag is 1.8 to 2.9 times the measured one.',FOIL+'#page');
    if(s.length<1.1)return note('The cavity ends less than 0.1 chord behind the section. Experiments report oscillating cavities of this length, and the calculated loads depend on the model of the cavity end. On NACA 4412 at 10° and 12° (σ 1.29 to 1.78) the calculated lift is 28 to 69 % too high and the drag 1.9 to 4.4 times the measured one. The real cavity was shorter there: at 10° and σ 1.51 it ended at half the chord.',FOIL+'#page');
    if(s.regime==='both')return note('On NACA 4412 at −8° to 0° and σ up to 0.32 the calculated lift coefficient is 0.02 to 0.06 too low and the drag 13 to 36 % too high.',FOIL);
    if(s.length>=1.23&&r.target.sigma<=.8)return note('On NACA 4412 at 10° and 12° and σ up to 0.8 the calculated lift is between 1 % too low and 9 % too high, and the drag 9 to 17 % too high.',FOIL);
    return note('On NACA 4412 at 10° and 12°, with a cavity that ends 0.1 to 0.3 chord behind the section (σ 0.9 to 1.5), the calculated lift is 12 to 32 % too high and the drag 16 to 82 % too high.',FOIL);
  }
  /* Disk solved with boundary elements. */
  const disk=()=>note('The calculated drag of the disk is 2 to 3 % above the mean of the tests. The increase of the cavity radius is 1 to 3 % too large, and the distance to the widest place is between 9 % too short and 13 % too long (four tests, σ 0.13 to 0.17). In five tests with air cavities at σ 0.24 to 0.51 the calculated largest diameter is 8 to 15 % too small, and the calculated length is between 12 % too short and 5 % too long (37 % too long for the shortest cavity).',DRAG);
  /* Published formulas: r.drag.model names the drag formula. */
  function analytical(r){
    const text={'semenenko-36':'The drag from this formula is between 8 % too low and 9 % too high for cones with a full angle of 30° to 180° and σ up to 0.2.','reichardt-29-30':'The drag from this formula is 1 to 7 % too high for cones with a full angle of 127° and 180° and σ up to 0.2.','reichardt-29':'The drag from this formula is 1 % above the mean of the tests with a disk.'}[r?.drag?.model];
    return text?note(text+SIZE,DRAG):null;
  }
  const reference=()=>note('This envelope is a published semiempirical formula. It was not compared with measurements here.',NONE);
  /* Sphere and spheroid: ratio = length / diameter, cavity = a developed cavity was solved, drag = its drag coefficient, reynolds = with the diameter, for water, onBody = the cavity ends on the body. */
  const CLOUDS=' In a water tunnel the cavity on a sphere was unsteady and shed clouds for σ 0.95 to 0.4 (Reynolds number 1.5 × 10⁶).';
  function axisymmetric(ratio,cavity,sigma,drag,reynolds,onBody){
    if(!cavity)return note('Flow without a cavity was not compared with measurements. In a real flow the liquid separates from the rear of the body, which is not in this calculation.',NONE);
    if(onBody)return note('We know no measured drag for a cavity that ends on the body. The calculated drag is not reliable there, because the model has no wake.'+(isSphere(ratio)?CLOUDS+' It started at 97° from the front at σ 1.0 and at 72° at σ 0.36; the calculated start is 10° to 21° further upstream. At σ 1.0 it was 0.15 diameters long, in the calculation 0.52.':''),BODY);
    if(dragTests(ratio).length)return note(dragSentence(ratio,sigma,drag,reynolds)+(isSphere(ratio)?' The cavity starts at 58° to 63° from the front here and at 69° to 88° in experiments.'+(sigma>=.4?CLOUDS:''):'')+SIZE,DRAG);
    return note('We know no measurement for this body. The calculated drag is 15 to 21 % too high for a sphere and 24 to 34 % too high for a spheroid two diameters long.',DRAG);
  }
  const bubble=()=>note('This calculation was not compared with measurements.',NONE);
  const escape=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  /* Fills the element of the page. The link is absolute in a browser, so that it also works in a saved file. */
  function show(element,v){
    element.hidden=!v;
    element.innerHTML=v?'<strong>Against measurements.</strong> '+escape(v.text)+' <a href="'+escape(typeof document==='undefined'?v.href:new URL(v.href,document.baseURI).href)+'">Comparison</a>':'';
  }
  return {VERSION:'0.5.0',hydrofoil,disk,analytical,reference,axisymmetric,dragTests,dragAt,bubble,show};
});
