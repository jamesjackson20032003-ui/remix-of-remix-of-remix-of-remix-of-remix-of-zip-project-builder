import { countryAnchors, SEA_CELL, type CustomMapData } from '@/game/customMap';
import { clipLandLines, landRuns } from '@/game/customFeatures';
import { studioPalette, studioPixel } from './studioColor';

export function downloadStudioBlob(blob: Blob, filename: string): void {
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export function exportStudioImage(m: CustomMapData, ground: Uint8Array): void {
  const canvas=document.createElement('canvas');canvas.width=m.w;canvas.height=m.h;
  const ctx=canvas.getContext('2d')!;const img=ctx.createImageData(m.w,m.h),buf=new Uint32Array(img.data.buffer),{colors,groups}=studioPalette(m,false);
  for(let i=0;i<buf.length;i++)buf[i]=studioPixel(m,ground,i,null,colors,groups);ctx.putImageData(img,0,0);
  ctx.save();const mask=new Path2D();for(const [x,y,w]of landRuns(m))mask.rect(x,y,w,1);ctx.clip(mask);
  ctx.strokeStyle='#8fd9ff';ctx.lineWidth=1.5;for(const r of m.rivers??[])for(const pts of clipLandLines(m,r.points)){ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();}ctx.restore();
  const point=(c:number)=>[c%m.w+0.5,Math.floor(c/m.w)+0.5];
  ctx.strokeStyle='#f1d49a';for(const b of m.bridgesCustom??[]){ctx.beginPath();ctx.moveTo(...point(b.a) as [number,number]);ctx.lineTo(...point(b.b) as [number,number]);ctx.stroke();}
  countryAnchors(m).forEach((a,i)=>{if(a.cell<0)return;const [x,y]=point(a.cell),size=Math.max(8,Math.sqrt(a.count)*0.22);ctx.font=`600 ${size}px sans-serif`;ctx.textAlign='center';ctx.fillStyle='#fff';ctx.strokeStyle='#333';ctx.lineWidth=2;ctx.strokeText(m.countries[i].name,x,y);ctx.fillText(m.countries[i].name,x,y);});
  m.countries.forEach((c,i)=>{if(c.capital===undefined||m.cells[c.capital]!==i)return;const [x,y]=point(c.capital);ctx.font='14px sans-serif';ctx.fillStyle='#f5c542';ctx.fillText('★',x,y);});
  for(const c of m.cities??[]){if(m.cells[c.cell]===SEA_CELL)continue;const [x,y]=point(c.cell);ctx.fillStyle='#f4f0df';ctx.fillRect(x-2,y-2,4,4);}
  canvas.toBlob(blob=>{if(blob)downloadStudioBlob(blob,`${m.name.replace(/[^\w-]+/g,'_')||'map'}.png`);},'image/png');
}

/** Quantized dominant colours also work for uploaded raster flags embedded in SVG. */
export async function extractFlagPalette(src: string): Promise<string[]> {
  const img=new Image();img.crossOrigin='anonymous';img.src=src;await img.decode();
  const canvas=document.createElement('canvas');canvas.width=90;canvas.height=60;const ctx=canvas.getContext('2d')!;ctx.drawImage(img,0,0,90,60);
  const data=ctx.getImageData(0,0,90,60).data,counts=new Map<string,number>();
  for(let i=0;i<data.length;i+=4){if(data[i+3]<128)continue;const hex='#'+[data[i],data[i+1],data[i+2]].map(v=>Math.min(255,Math.round(v/24)*24).toString(16).padStart(2,'0')).join('');counts.set(hex,(counts.get(hex)??0)+1);}
  return [...counts].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([hex])=>hex);
}
