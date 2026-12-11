// Pure selection capture and inverse raster transforms; no editor or DOM dependencies.
import { SEA_CELL, type CustomMapData } from './customMap';
import { clipLandLines } from './customFeatures';
export interface Selection { x:number; y:number; w:number; h:number; mask:Uint8Array; source:CustomMapData }
export interface SelectionTransform { x:number; y:number; width:number; height:number; angle:number; flipX:boolean; flipY:boolean }
export function extractSelection(m:CustomMapData, ax:number, ay:number, bx:number, by:number, connected=false):Selection|null {
  let x=Math.max(0,Math.min(m.w-1,Math.floor(Math.min(ax,bx)))),y=Math.max(0,Math.min(m.h-1,Math.floor(Math.min(ay,by))));
  let right=Math.max(x,Math.min(m.w-1,Math.floor(Math.max(ax,bx)))),bottom=Math.max(y,Math.min(m.h-1,Math.floor(Math.max(ay,by))));
  const chosen=new Set<number>();
  if(connected){const start=y*m.w+x;if(m.cells[start]===SEA_CELL)return null;const queue=[start];chosen.add(start);for(let k=0;k<queue.length;k++){const i=queue[k],cx=i%m.w;for(const nb of [cx?i-1:-1,cx<m.w-1?i+1:-1,i-m.w,i+m.w])if(nb>=0&&nb<m.cells.length&&!chosen.has(nb)&&m.cells[nb]!==SEA_CELL){chosen.add(nb);queue.push(nb);}}x=m.w;y=m.h;right=0;bottom=0;for(const i of chosen){x=Math.min(x,i%m.w);y=Math.min(y,Math.floor(i/m.w));right=Math.max(right,i%m.w);bottom=Math.max(bottom,Math.floor(i/m.w));}}
  const w=right-x+1,h=bottom-y+1,mask=new Uint8Array(w*h);let land=0;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){const cell=(y+j)*m.w+x+i;if(!connected||chosen.has(cell)){mask[j*w+i]=1;if(m.cells[cell]!==SEA_CELL)land++;}}
  if(!land)return null;
  return {x,y,w,h,mask,source:structuredClone(m)};
}
export const initialTransform=(s:Selection):SelectionTransform=>({x:s.x+s.w/2,y:s.y+s.h/2,width:s.w,height:s.h,angle:0,flipX:false,flipY:false});
export function stampSelection(m:CustomMapData,s:Selection,t:SelectionTransform,move=false,includeOcean=false):number {
  const src=s.source,angle=t.angle*Math.PI/180,cs=Math.cos(angle),sn=Math.sin(angle),sx=Math.max(1,t.width)/s.w,sy=Math.max(1,t.height)/s.h;
  const selected=(i:number)=>{const x=i%src.w-s.x,y=Math.floor(i/src.w)-s.y;return x>=0&&y>=0&&x<s.w&&y<s.h&&s.mask[y*s.w+x]===1&&(includeOcean||src.cells[i]!==SEA_CELL);};
  const forward=(x:number,y:number):[number,number]=>{const dx=(x-s.x-s.w/2)*sx*(t.flipX?-1:1),dy=(y-s.y-s.h/2)*sy*(t.flipY?-1:1);return [t.x+dx*cs-dy*sn,t.y+dx*sn+dy*cs];};
  const cell=(i:number)=>{const [x,y]=forward(i%src.w+.5,Math.floor(i/src.w)+.5);return x<0||y<0||x>=m.w||y>=m.h?-1:Math.floor(y)*m.w+Math.floor(x);};
  if(move)for(let i=0;i<src.cells.length;i++)if(selected(i)){m.cells[i]=SEA_CELL;for(const key of ['biomes','mountains','roads'] as const)if(m[key])m[key]![i]=0;}
  const extent=Math.hypot(t.width,t.height)/2;let changed=0;
  for(let y=Math.max(0,Math.floor(t.y-extent));y<Math.min(m.h,Math.ceil(t.y+extent));y++)for(let x=Math.max(0,Math.floor(t.x-extent));x<Math.min(m.w,Math.ceil(t.x+extent));x++){
    const dx=x+.5-t.x,dy=y+.5-t.y,ix=Math.floor((dx*cs+dy*sn)/sx*(t.flipX?-1:1)+s.w/2),iy=Math.floor((-dx*sn+dy*cs)/sy*(t.flipY?-1:1)+s.h/2);
    if(ix<0||iy<0||ix>=s.w||iy>=s.h||!s.mask[iy*s.w+ix])continue;
    const from=(s.y+iy)*src.w+s.x+ix,to=y*m.w+x;if(!includeOcean&&src.cells[from]===SEA_CELL)continue;
    m.cells[to]=src.cells[from];for(const key of ['biomes','mountains','roads'] as const){if(src[key]||m[key]){m[key]??=new Uint8Array(m.cells.length);m[key]![to]=src[key]?.[from]??0;}}changed++;
  }
  for(const key of ['cities','forts','sites'] as const){const original=src[key]??[],rest=(m[key]??[]).filter(o=>!(move&&selected(o.cell)));for(const o of original)if(selected(o.cell)){const c=cell(o.cell);if(c>=0&&m.cells[c]!==SEA_CELL&&!rest.some(v=>v.cell===c))rest.push({...o,cell:c} as never);}m[key]=rest as never;}
  // Capitals are unique: copies retain the original capital; moves carry it with its nation.
  if(move)m.countries.forEach((c,id)=>{const old=src.countries[id]?.capital;if(old!==undefined&&selected(old)){const dest=cell(old);if(dest>=0&&m.cells[dest]===id)c.capital=dest;else delete c.capital;}});
  const rivers=src.rivers??[];if(move)m.rivers=rivers.flatMap(r=>{const remaining=r.points.map(([x,y])=>{const i=Math.floor(y)*src.w+Math.floor(x);return selected(i)?null:[x,y] as [number,number];});const runs:[number,number][][]=[];let run:[number,number][]=[];for(const p of remaining){if(p)run.push(p);else{if(run.length>1)runs.push(run);run=[];}}if(run.length>1)runs.push(run);return runs.map(points=>({...r,points,fords:r.fords.filter(i=>!selected(i))}));});
  let id=Math.max(0,...(m.rivers??[]).map(r=>r.id))+1;
  for(const r of rivers){let run:[number,number][]=[];const flush=()=>{for(const points of clipLandLines(m,run))(m.rivers??=[]).push({...r,id:id++,points,fords:r.fords.filter(selected).map(cell).filter(i=>i>=0&&m.cells[i]!==SEA_CELL)});run=[];};for(const [x,y] of r.points){if(selected(Math.floor(y)*src.w+Math.floor(x)))run.push(forward(x,y));else flush();}flush();}
  const bridges=src.bridgesCustom??[];if(move)m.bridgesCustom=(m.bridgesCustom??[]).filter(b=>!selected(b.a)&&!selected(b.b));for(const b of bridges)if(selected(b.a)&&selected(b.b)){const a=cell(b.a),z=cell(b.b);if(a>=0&&z>=0)(m.bridgesCustom??=[]).push({a,b:z});}
  // Every remaining river is clipped again after land is moved or overwritten.
  m.rivers=(m.rivers??[]).flatMap(r=>clipLandLines(m,r.points).map(points=>({...r,points,fords:r.fords.filter(i=>m.cells[i]!==SEA_CELL)})));
  delete m.template;return changed;
}
