/* Charts in narrow windows, for the pages that draw them. A drawing has a full width in units of its own. Where the place is so narrow that the text
   would be less than 11 px high, the drawing is made narrower, not smaller: the whole chart stays in view and its text can be read.
   Nothing here touches what is plotted. Without a browser every drawing has its full width. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.FigureFit=Object.freeze(api);
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const LEAST=11;let pen=null;
  /* Width of a drawing in units, for a place `room` px wide: `full`, or less where text of `size` units would be lower than 11 px. */
  const width=(room,full,size)=>room>0?Math.min(full,Math.max(260,10*Math.floor(room*size/LEAST/10))):full;
  /* Width of a text in units. */
  const measure=(text,size,family,weight='')=>{
    pen=pen||typeof document!=='undefined'&&document.createElement('canvas').getContext?.('2d');
    if(!pen)return .6*size*text.length;
    pen.font=(weight+' '+size+'px '+family).trim();return pen.measureText(text).width;
  };
  /* A text in lines of at most `most` units. "U = 20 m/s" stays together, and no line starts with a dot. */
  const lines=(text,most,size,family,weight)=>{
    const words=[],out=[];let before='';
    for(const w of text.split(' ')){if(words.length&&(/^[=·−+]$/.test(w)||/^[=−+]$/.test(before)||/^\d/.test(before)&&/^(m|mm|m\/s|kPa|Pa|µs|diameters)[,)]*$/.test(w)))words[words.length-1]+=' '+w;else words.push(w);before=w;}
    for(const w of words){const longer=out.length?out[out.length-1]+' '+w:w;if(out.length&&measure(longer,size,family,weight)>most)out.push(w);else out[Math.max(0,out.length-1)]=longer;}
    return out;
  };
  /* Places {x, row} of legend entries `widths` units long, from `first` to `last`: the next row where an entry does not fit. */
  const rows=(widths,first,last,gap)=>{let x=first,row=0;return widths.map(w=>{if(x>first&&x+w>last){x=first;row++;}const at={x:Math.round(x),row};x+=w+gap;return at;});};
  /* Draws again when the window has become wider or narrower, not when a phone hides its address bar. */
  const watch=(width,draw)=>{if(typeof addEventListener!=='function')return;let last=width();addEventListener('resize',()=>{const now=width();if(now!==last){last=now;draw();}});};
  return {width,measure,lines,rows,watch};
});
