/* Pictures of the explanation pages. A tap or a click makes a picture so large that its text can be read, at least 13 px high; the next one makes it small again.
 * The picture stays in its place on the page, with the tapped point under the finger, and is moved sideways with the finger, the scroll bar or the arrow keys.
 *   <a href="file" data-text="24"><img src="file"></a>      data-text: height of the smallest text of the picture, in pixels of the file that is shown
 * Without this script the link opens the file. It also does where the text is that large already, and with Ctrl, Shift or a long press. */
(function(){
  'use strict';
  const TEXT=13,style=document.createElement('style');
  style.textContent='a[data-text]{display:block;cursor:zoom-in}a[data-text].large{overflow-x:auto;overflow-anchor:none;cursor:zoom-out}'+
    '.enlarge{display:none;margin:0;padding:9px 14px 0;font:14px/1.4 Arial,sans-serif;color:#52667b;text-align:center}@media(max-width:800px){.enlarge{display:block}}'+
    '@media print{.enlarge{display:none}a[data-text] img{width:100%!important}}';
  document.head.append(style);
  for(const a of document.querySelectorAll('a[data-text]')){
    const img=a.querySelector('img'),hint=document.createElement('p'),large=()=>a.classList.contains('large');hint.className='enlarge';a.after(hint);
    const say=()=>{a.title=large()?'Click to make the picture small again':'Click to enlarge the picture';hint.textContent=large()?'Move the picture sideways to see all of it. Tap it again to make it small.':'Tap the picture to enlarge it.';};say();
    a.addEventListener('click',e=>{
      const own=img.naturalWidth,need=Math.ceil(own*TEXT/a.dataset.text),old=img.getBoundingClientRect();
      if(!own||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||!large()&&Math.max(need,Math.min(a.clientWidth,own))<old.width+2)return;
      e.preventDefault();
      /* The point under the finger; with the Enter key the middle of the visible part. */
      const x=e.detail?e.clientX:old.left+old.width/2,y=e.detail?e.clientY:(Math.max(0,old.top)+Math.min(innerHeight,old.bottom))/2,u=(x-old.left)/old.width,v=(y-old.top)/old.height;
      if(a.classList.toggle('large')){img.style.maxWidth='none';img.style.width=`max(${need}px, min(100%, ${own}px))`;}else img.style.width=img.style.maxWidth='';
      say();const now=img.getBoundingClientRect();a.scrollLeft+=now.left+u*now.width-x;scrollBy(0,now.top+v*now.height-y);
    });
  }
})();
