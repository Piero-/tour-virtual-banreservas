import test from 'node:test';
import assert from 'node:assert/strict';
import {fitWrappedContent} from './src/wrapped-fit.js';
function fixture(width,height,naturalHeight,longest=0){
 const properties={},style={width:'',setProperty:(key,value)=>properties[key]=value};
 const content={style,get offsetHeight(){return naturalHeight*width/(parseFloat(style.width)||width);},get scrollWidth(){return Math.max(parseFloat(style.width)||width,longest);}};
 const frame={clientWidth:width,clientHeight:height,ownerDocument:{defaultView:{getComputedStyle:()=>({paddingLeft:'0',paddingRight:'0',paddingTop:'0',paddingBottom:'0'})}}};
 return {frame,content,properties};
}
test('Content that already fits keeps its selected text size',()=>{const f=fixture(320,700,400);assert.equal(fitWrappedContent(f.frame,f.content),1);assert.equal(f.properties['--wrapped-content-fit'],'1');});
test('Long content fits in both directions without cutting lines',()=>{const f=fixture(320,220,900,700);const scale=fitWrappedContent(f.frame,f.content);assert.ok(scale>0&&scale<1);assert.ok(f.content.offsetHeight*scale<=196.5);assert.ok(f.content.scrollWidth*scale<=320.5);});
test('Re-fitting allows content to grow again after a smaller text selection',()=>{const f=fixture(320,220,900);assert.ok(fitWrappedContent(f.frame,f.content)<1);f.frame.clientHeight=1200;assert.equal(fitWrappedContent(f.frame,f.content),1);});
test('Hidden previews never divide by zero or corrupt their layout',()=>{const f=fixture(0,0,400);assert.equal(fitWrappedContent(f.frame,f.content),1);assert.equal(f.content.style.width,'');});
