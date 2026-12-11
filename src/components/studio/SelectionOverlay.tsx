import { memo, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { extractSelection, initialTransform, type Selection, type SelectionTransform } from '@/game/customSelection';
import { SEA_CELL, type CustomMapData } from '@/game/customMap';

const SelectionArtwork = memo(function SelectionArtwork({selection:s}:{selection:Selection}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d'); if (!ctx) return;
    ctx.clearRect(0,0,s.w,s.h);
    for(let y=0;y<s.h;y++) { let x=0; while(x<s.w) {
      const owner=s.source.cells[(s.y+y)*s.source.w+s.x+x];
      if(!s.mask[y*s.w+x]||owner===SEA_CELL){x++;continue;}
      const start=x++;
      while(x<s.w&&s.mask[y*s.w+x]&&s.source.cells[(s.y+y)*s.source.w+s.x+x]===owner)x++;
      ctx.fillStyle=owner>=0?s.source.countries[owner]?.color??'#aaa':'#a6a17c';
      ctx.fillRect(start,y,x-start,1);
    } }
  },[s]);
  return <foreignObject x={-s.w/2} y={-s.h/2} width={s.w} height={s.h}><canvas aria-label="Selection preview" ref={canvas} width={s.w} height={s.h} style={{width:s.w,height:s.h,imageRendering:'pixelated'}}/></foreignObject>;
});

export function SelectionOverlay({map,tool,view,isNavigating,onCommit,onHint}:{map:CustomMapData;tool:'select'|'landmass';view:{x:number;y:number;k:number};isNavigating:()=>boolean;onCommit:(s:Selection,t:SelectionTransform,move:boolean,ocean:boolean)=>void;onHint:(s:string)=>void}) {
  const [selection,setSelection]=useState<Selection|null>(null),[transform,setTransform]=useState<SelectionTransform|null>(null),[move,setMove]=useState(false),[ocean,setOcean]=useState(false);
  const [marquee,setMarquee]=useState<{x:number;y:number;bx:number;by:number}|null>(null);
  const [expanded,setExpanded]=useState(false);
  const svg=useRef<SVGSVGElement>(null),drag=useRef<{x:number;y:number;kind:string;t:SelectionTransform|null}|null>(null);
  const cancel=()=>{setSelection(null);setTransform(null);setMarquee(null);drag.current=null;};
  const commit=()=>{if(selection&&transform){onCommit(selection,transform,move,ocean);cancel();}};
  const actions=useRef({commit,cancel,duplicate:()=>{setMove(false);if(transform)setTransform({...transform,x:transform.x+Math.max(3,transform.width*.15),y:transform.y+Math.max(3,transform.height*.15)});}});actions.current={commit,cancel,duplicate:()=>{setMove(false);if(transform)setTransform({...transform,x:transform.x+Math.max(3,transform.width*.15),y:transform.y+Math.max(3,transform.height*.15)});}};
  useEffect(()=>{const key=(e:KeyboardEvent)=>{if((e.target as HTMLElement).closest('input,textarea,select'))return;if(e.key==='Escape'){e.preventDefault();actions.current.cancel();}if(e.key==='Enter'){e.preventDefault();actions.current.commit();}if(e.key.toLowerCase()==='d'||((e.ctrlKey||e.metaKey)&&['c','v'].includes(e.key.toLowerCase()))){e.preventDefault();actions.current.duplicate();}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[]);
  const point=(e:React.PointerEvent)=>{const r=svg.current!.getBoundingClientRect();return {x:(e.clientX-r.left-view.x)/view.k,y:(e.clientY-r.top-view.y)/view.k};};
  const down=(e:React.PointerEvent)=>{if(isNavigating()){drag.current=null;setMarquee(null);return;}if(e.button!==0)return;e.stopPropagation();const p=point(e),kind=(e.target as SVGElement).getAttribute('data-handle')??'new';drag.current={...p,kind,t:transform?{...transform}:null};if(kind==='new')setMarquee({x:p.x,y:p.y,bx:p.x,by:p.y});};
  const motion=(e:React.PointerEvent)=>{if(isNavigating()){drag.current=null;setMarquee(null);return;}const d=drag.current;if(!d)return;const p=point(e);if(d.kind==='new'){setMarquee({x:d.x,y:d.y,bx:p.x,by:p.y});return;}if(!d.t)return;const t=d.t,dx=p.x-d.x,dy=p.y-d.y;
    if(d.kind==='move')setTransform({...t,x:t.x+dx,y:t.y+dy});
    else if(d.kind==='rotate')setTransform({...t,angle:t.angle+(Math.atan2(p.y-t.y,p.x-t.x)-Math.atan2(d.y-t.y,d.x-t.x))*180/Math.PI});
    else{const a=t.angle*Math.PI/180,lx=dx*Math.cos(a)+dy*Math.sin(a),ly=-dx*Math.sin(a)+dy*Math.cos(a),hx=d.kind.includes('e')?1:d.kind.includes('w')?-1:0,hy=d.kind.includes('s')?1:d.kind.includes('n')?-1:0;let width=Math.max(1,t.width+lx*hx),height=Math.max(1,t.height+ly*hy);if(e.shiftKey&&hx&&hy){height=width*t.height/t.width;}setTransform({...t,width,height,x:t.x+(hx?lx/2*Math.cos(a):0)-(hy?ly/2*Math.sin(a):0),y:t.y+(hx?lx/2*Math.sin(a):0)+(hy?ly/2*Math.cos(a):0)});}
  };
  const up=(e:React.PointerEvent)=>{const d=drag.current;if(!d)return;drag.current=null;if(d.kind!=='new')return;const p=point(e);if(selection&&Math.hypot(p.x-d.x,p.y-d.y)*view.k<5){cancel();return;}const s=extractSelection(map,d.x,d.y,tool==='landmass'?d.x:p.x,tool==='landmass'?d.y:p.y,tool==='landmass');setMarquee(null);if(!s){cancel();onHint('Select an area containing land');return;}setSelection(s);setTransform(initialTransform(s));setMove(false);onHint('Drag inside to move the preview; use handles to stretch or rotate, then Apply.');};
  return <>
    <svg ref={svg} aria-label="Map selection surface" className="absolute inset-0 size-full touch-none" onPointerDown={down} onPointerMove={motion} onPointerUp={up} onPointerCancel={()=>{drag.current=null;setMarquee(null);}}>
      <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
        {marquee&&<rect x={Math.min(marquee.x,marquee.bx)} y={Math.min(marquee.y,marquee.by)} width={Math.abs(marquee.bx-marquee.x)} height={Math.abs(marquee.by-marquee.y)} fill="rgba(100,190,255,.18)" stroke="#9edaff" strokeWidth={1.5/view.k} strokeDasharray={`${5/view.k} ${3/view.k}`}/>}
        {selection&&transform&&<g transform={`translate(${transform.x} ${transform.y}) rotate(${transform.angle})`}>
          <g pointerEvents="none" opacity={.8} transform={`scale(${transform.width/selection.w*(transform.flipX?-1:1)} ${transform.height/selection.h*(transform.flipY?-1:1)})`}><SelectionArtwork selection={selection}/></g>
          <rect data-handle="move" x={-transform.width/2} y={-transform.height/2} width={transform.width} height={transform.height} fill="rgba(80,180,255,.12)" stroke="#9edaff" strokeWidth={2/view.k} style={{cursor:'move'}}/>
          <line x1={0} y1={-transform.height/2} x2={0} y2={-transform.height/2-26/view.k} stroke="#9edaff" strokeWidth={1/view.k}/>
          <circle aria-label="Rotate selection handle" data-handle="rotate" cx={0} cy={-transform.height/2-26/view.k} r={7/view.k} fill="#9edaff" style={{cursor:'grab'}}/>
          {(['nw','n','ne','e','se','s','sw','w'] as const).map(h=><rect key={h} aria-label={`Stretch ${h} handle`} data-handle={h} x={(h.includes('e')?transform.width/2:h.includes('w')?-transform.width/2:0)-5/view.k} y={(h.includes('s')?transform.height/2:h.includes('n')?-transform.height/2:0)-5/view.k} width={10/view.k} height={10/view.k} fill="#fff" stroke="#2584b6" strokeWidth={1/view.k} style={{cursor:'crosshair'}}/>)}
        </g>}
      </g>
    </svg>
    <div className="pointer-events-none absolute left-10 top-2 rounded bg-background/80 px-2 py-1 text-xs text-foreground">Two fingers: move / zoom · Space or right-drag: pan</div>
    {selection&&transform&&<div data-studio-controls aria-label="Selection controls" className="hud-panel absolute bottom-16 left-2 right-2 z-10 max-h-[40%] overflow-auto p-2 text-xs" onPointerDown={e=>e.stopPropagation()}>
      <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant={!move?'default':'outline'} onClick={()=>actions.current.duplicate()}>Duplicate</Button><Button size="sm" variant={move?'default':'outline'} onClick={()=>setMove(true)}>Cut / Move</Button>
      <Button size="sm" onClick={commit}>Apply selection</Button><Button size="sm" variant="ghost" onClick={cancel}>Cancel selection</Button>
      <Button size="sm" variant="outline" className="sm:hidden" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'Hide transforms':'Transform options'}</Button>
      </div>
      <div className={`${expanded?'flex':'hidden'} sm:flex flex-wrap items-center gap-2 pt-2`}>
      {(['width','height','angle'] as const).map(k=><label key={k} className="flex items-center gap-1">{k==='angle'?'Rotation':k==='width'?'Width':'Height'}<input aria-label={`Selection ${k}`} type="number" min={k==='angle'?undefined:1} value={Math.round(transform[k])} onChange={e=>setTransform({...transform,[k]:k==='angle'?Number(e.target.value):Math.max(1,Number(e.target.value))})} className="w-16 rounded border border-border bg-background px-1 py-1"/></label>)}
      <Button size="sm" variant="outline" onClick={()=>setTransform({...transform,angle:transform.angle+90})}>Rotate 90°</Button><Button size="sm" variant="outline" onClick={()=>setTransform({...transform,flipX:!transform.flipX})}>Flip horizontal</Button><Button size="sm" variant="outline" onClick={()=>setTransform({...transform,flipY:!transform.flipY})}>Flip vertical</Button>
      <label className="flex items-center gap-1"><input type="checkbox" checked={ocean} onChange={e=>setOcean(e.target.checked)}/>Include ocean</label>
      </div>
    </div>}
  </>;
}
