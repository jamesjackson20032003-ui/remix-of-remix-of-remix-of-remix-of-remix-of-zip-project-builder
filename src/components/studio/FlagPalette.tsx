import { useEffect, useState } from 'react';
import { extractFlagPalette } from './studioExport';
export function FlagPalette({src,onColor}:{src:string;onColor:(hex:string)=>void}) {
  const [colors,setColors]=useState<string[]>([]);
  useEffect(()=>{let active=true;setColors([]);void extractFlagPalette(src).then(c=>{if(active)setColors(c);}).catch(()=>undefined);return()=>{active=false;};},[src]);
  if(!colors.length)return null;
  return <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground"><span>Match country color to flag:</span>{colors.map(hex=><button key={hex} type="button" aria-label={`Use flag color ${hex}`} title={hex} onClick={()=>onColor(hex)} className="size-6 rounded border border-border" style={{background:hex}} />)}</div>;
}
