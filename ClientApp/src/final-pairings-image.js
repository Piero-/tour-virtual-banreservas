import {wrapImageText} from './payment-image.js';

export async function createFinalPairingsImage(data){
  await document.fonts?.ready;
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),width=600,padding=32;
  ctx.font='800 22px Arial';
  const pairs=data.pairs.map(pair=>pair.map(team=>({...team,lines:wrapImageText(ctx,team.name,360)})));
  const heights=pairs.map(pair=>pair.reduce((sum,team)=>sum+Math.max(64,team.lines.length*27+26),0)+20);
  const height=180+heights.reduce((a,b)=>a+b,0)+64;
  canvas.width=width*2;canvas.height=height*2;ctx.scale(2,2);
  const bg=ctx.createLinearGradient(0,0,width,height);bg.addColorStop(0,'#163c2b');bg.addColorStop(1,'#071910');ctx.fillStyle=bg;ctx.fillRect(0,0,width,height);
  ctx.textBaseline='top';ctx.fillStyle='#d3ac54';ctx.font='800 13px Arial';ctx.fillText('TOUR HOYO 20 · GRAN FINAL',padding,30);
  ctx.fillStyle='#f3ebd4';ctx.font='900 36px Arial';ctx.fillText('DUPLAS · BACK 9',padding,59);
  ctx.fillStyle='#b8c9be';ctx.font='500 15px Arial';ctx.fillText(`Categoría ${data.category} · Top ${data.qualified.length}`,padding,110);
  let y=160;
  pairs.forEach((pair,index)=>{
    const h=heights[index]-16;ctx.beginPath();ctx.roundRect(padding,y,width-padding*2,h,8);ctx.fillStyle='#f3ebd409';ctx.fill();ctx.strokeStyle='#648671';ctx.lineWidth=1;ctx.stroke();
    let rowY=y;
    pair.forEach((team,j)=>{
      const rowHeight=Math.max(64,team.lines.length*27+26);
      if(j){ctx.beginPath();ctx.moveTo(padding+16,rowY);ctx.lineTo(width-padding-16,rowY);ctx.strokeStyle='#3c5c49';ctx.stroke();}
      ctx.fillStyle='#d3ac54';ctx.font='900 21px Arial';ctx.fillText(String(team.place).padStart(2,'0'),padding+16,rowY+20);
      ctx.fillStyle='#f3ebd4';ctx.font='800 22px Arial';team.lines.forEach((line,i)=>ctx.fillText(line,padding+65,rowY+14+i*27));
      ctx.fillStyle='#b8c9be';ctx.font='800 18px Arial';ctx.textAlign='right';ctx.fillText(team.score,width-padding-16,rowY+22);ctx.textAlign='left';rowY+=rowHeight;
    });y+=heights[index];
  });
  ctx.fillStyle='#b8c9be';ctx.font='700 13px Arial';ctx.fillText('CLASIFICADOS DEL FRONT 9',padding,height-40);
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('No se pudo crear la imagen.')),'image/png'));
}
