export function fitWrappedContent(frame, content) {
  const view=frame.ownerDocument.defaultView;
  const style=view.getComputedStyle(frame);
  const width=frame.clientWidth-parseFloat(style.paddingLeft||0)-parseFloat(style.paddingRight||0);
  const height=frame.clientHeight-parseFloat(style.paddingTop||0)-parseFloat(style.paddingBottom||0)-24;
  if(width<=0||height<=0)return 1;
  function apply(scale){
    content.style.width=`${width/scale}px`;
    content.style.setProperty('--wrapped-content-fit',String(scale));
  }
  function fits(scale){return content.offsetHeight*scale<=height+.25&&content.scrollWidth*scale<=width+.25;}
  apply(1);
  if(fits(1))return 1;
  let lower=.01,upper=1;
  // Wider logical space and proportional scaling preserve every line without clipping.
  for(let i=0;i<13;i++){
    const middle=(lower+upper)/2;apply(middle);
    if(fits(middle))lower=middle;else upper=middle;
  }
  apply(lower);return lower;
}
