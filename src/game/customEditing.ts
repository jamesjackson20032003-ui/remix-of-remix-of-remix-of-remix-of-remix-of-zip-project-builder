// Pure, bounded Studio operations shared by both editing surfaces.
import { addCountry, countryAnchors, NEUTRAL, SEA_CELL, type CustomMapData, type Recorder } from './customMap';

export type IslandKind = 'continental' | 'archipelago' | 'atoll';
export const ERA_PRESETS = [
  { label: 'Bronze Age · 1200 BC', date: '-001199-01-01', troops: 300, coins: 1000 },
  { label: 'Classical · 200 AD', date: '0200-01-01', troops: 500, coins: 2000 },
  { label: 'Middle Ages · 1200', date: '1200-01-01', troops: 600, coins: 3000 },
  { label: 'Discovery · 1492', date: '1492-01-01', troops: 700, coins: 4000 },
  { label: 'Napoleonic · 1805', date: '1805-01-01', troops: 1000, coins: 6000 },
  { label: 'World War I · 1914', date: '1914-01-01', troops: 1200, coins: 8000 },
  { label: 'World War II · 1939', date: '1939-01-01', troops: 1600, coins: 10000 },
  { label: 'Cold War · 1962', date: '1962-01-01', troops: 1400, coins: 10000 },
  { label: 'Modern · 2026', date: '2026-01-01', troops: 1200, coins: 10000 },
  { label: 'Future · 2100', date: '2100-01-01', troops: 2000, coins: 15000 },
];

/** Majority filter changes national borders, not the coastline or a placed capital. */
export function smoothSegment(m: CustomMapData, a: {x:number;y:number}, b: {x:number;y:number}, radius: number, record: Recorder, mark: (i:number)=>void): number {
  const protectedCells = new Set(m.countries.flatMap(c => c.capital === undefined ? [] : [c.capital]));
  const candidates = new Set<number>(), steps = Math.max(1, Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/Math.max(1,radius/2)));
  for (let s=0;s<=steps;s++) {
    const cx=a.x+(b.x-a.x)*s/steps,cy=a.y+(b.y-a.y)*s/steps;
    for(let y=Math.max(0,Math.floor(cy-radius));y<=Math.min(m.h-1,Math.ceil(cy+radius));y++) for(let x=Math.max(0,Math.floor(cx-radius));x<=Math.min(m.w-1,Math.ceil(cx+radius));x++)
      if((x-cx)**2+(y-cy)**2<=radius**2) candidates.add(y*m.w+x);
  }
  const updates: [number,number][]=[];
  for(const i of candidates) {
    if(m.cells[i]===SEA_CELL || protectedCells.has(i)) continue;
    const x=i%m.w,y=Math.floor(i/m.w),votes=new Map<number,number>();
    for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) {
      if(!dx&&!dy || x+dx<0 || x+dx>=m.w || y+dy<0 || y+dy>=m.h) continue;
      const v=m.cells[(y+dy)*m.w+x+dx]; if(v!==SEA_CELL) votes.set(v,(votes.get(v)??0)+1);
    }
    let best=m.cells[i],count=votes.get(best)??0;
    for(const [v,n] of votes) if(n>count) { best=v;count=n; }
    if(best!==m.cells[i] && count>=5) updates.push([i,best]);
  }
  for(const [i,v] of updates) {record(i,m.cells[i]);m.cells[i]=v;mark(i);}
  return updates.length;
}

export interface IslandOptions {
  width: number; height: number; angle: number; roughness: number;
  ringWidth: number; count: number; spacing: number; seed: number;
}
export const DEFAULT_ISLAND: IslandOptions = { width: 100, height: 100, angle: 0, roughness: 20, ringWidth: 38, count: 4, spacing: 100, seed: 1 };
export function stampIsland(m: CustomMapData, cell: number, radius: number, kind: IslandKind, owner: number = NEUTRAL, options: Partial<IslandOptions> = {}): number {
  if(m.cells[cell]!==SEA_CELL) return 0;
  const o={...DEFAULT_ISLAND,...options},cx=cell%m.w,cy=Math.floor(cell/m.w),r=Math.max(3,radius);
  const rx=r*Math.max(.1,o.width/100),ry=r*Math.max(.1,o.height/100),theta=o.angle*Math.PI/180,cs=Math.cos(theta),sn=Math.sin(theta);
  const extent=Math.max(rx,ry)*(kind==='archipelago'?3:1.4),n=Math.max(2,Math.min(16,Math.round(o.count))),spread=o.spacing/100;
  const islands=Array.from({length:n},(_,k)=>{const a=k*2.39996+o.seed;const d=Math.sqrt((k+.5)/n)*spread;return [Math.cos(a)*d,Math.sin(a)*d,.22+.16*(.5+.5*Math.sin(k*7+o.seed))];});
  let changed=0;
  for(let y=Math.max(0,Math.floor(cy-extent));y<=Math.min(m.h-1,Math.ceil(cy+extent));y++) for(let x=Math.max(0,Math.floor(cx-extent));x<=Math.min(m.w-1,Math.ceil(cx+extent));x++) {
    const i=y*m.w+x;if(m.cells[i]!==SEA_CELL) continue;
    const dx=((x-cx)*cs+(y-cy)*sn)/rx,dy=(-(x-cx)*sn+(y-cy)*cs)/ry,a=Math.atan2(dy,dx),d=Math.hypot(dx,dy);
    const edge=1+o.roughness/100*(.6*Math.sin(a*5+o.seed)+.4*Math.cos(a*9-o.seed));
    const inside=kind==='atoll'?d<edge&&d>Math.max(.05,1-o.ringWidth/100)*edge:kind==='archipelago'?islands.some(([ix,iy,ir])=>Math.hypot(dx-ix,dy-iy)<ir*(1+o.roughness/100*Math.sin(a*5+o.seed))):d<edge;
    if(inside){m.cells[i]=owner;changed++;}
  }
  return changed;
}

/** Spread seeds across neutral land, then multi-source flood through land only. Existing nations stay intact. */
export function populateNations(m: CustomMapData, requested: number): number {
  const neutral: number[]=[]; for(let i=0;i<m.cells.length;i++) if(m.cells[i]===NEUTRAL) neutral.push(i);
  const count=Math.min(32,Math.max(1,Math.round(requested)),neutral.length,2000-m.countries.length);if(count<=0)return 0;
  const seeds=[neutral[Math.floor(neutral.length/2)]],nearest=new Float64Array(neutral.length).fill(Infinity);
  for(let k=1;k<count;k++) {
    const last=seeds[k-1];let best=0,bd=-1;
    for(let j=0;j<neutral.length;j++) {const c=neutral[j],d=(c%m.w-last%m.w)**2+(Math.floor(c/m.w)-Math.floor(last/m.w))**2;nearest[j]=Math.min(nearest[j],d);if(nearest[j]>bd){bd=nearest[j];best=j;}}
    seeds.push(neutral[best]);
  }
  const ids=seeds.map((_c,k)=>addCountry(m,{name: `${['Alder','Bracken','Cedar','Dawn','Ember','Fen','Glen','Haven'][k%8]} ${Math.floor(k/8)+1}`}));
  const queue=new Int32Array(neutral.length);let head=0,tail=0;
  seeds.forEach((c,k)=>{m.cells[c]=ids[k];queue[tail++]=c;});
  while(head<tail){const c=queue[head++],x=c%m.w;for(const nb of [x?c-1:-1,x<m.w-1?c+1:-1,c-m.w,c+m.w])if(nb>=0&&nb<m.cells.length&&m.cells[nb]===NEUTRAL){m.cells[nb]=m.cells[c];queue[tail++]=nb;}}
  // Disconnected islands receive the nearest new nation, without crossing an existing country's land.
  for(const c of neutral) if(m.cells[c]===NEUTRAL){let best=0,bd=Infinity;seeds.forEach((s,k)=>{const d=(c%m.w-s%m.w)**2+(Math.floor(c/m.w)-Math.floor(s/m.w))**2;if(d<bd){bd=d;best=k;}});m.cells[c]=ids[best];}
  const anchors=countryAnchors(m);for(const id of ids) if(anchors[id]?.cell>=0)m.countries[id].capital=anchors[id].cell;
  return ids.length;
}

export type MapTransform = 'horizontal' | 'vertical' | 'rotate';
export function transformMap(m: CustomMapData, kind: MapTransform): void {
  const flipX=kind!=='vertical',flipY=kind!=='horizontal';
  const cell=(i:number)=> (flipY?m.h-1-Math.floor(i/m.w):Math.floor(i/m.w))*m.w+(flipX?m.w-1-i%m.w:i%m.w);
  const grid=(data:Int16Array|Uint8Array)=>{const old=data.slice();for(let i=0;i<data.length;i++)data[cell(i)]=old[i];};
  grid(m.cells);if(m.biomes)grid(m.biomes);if(m.mountains)grid(m.mountains);if(m.roads)grid(m.roads);
  m.countries.forEach(c=>{if(c.capital!==undefined)c.capital=cell(c.capital);});
  for(const r of m.rivers??[]){r.points=r.points.map(([x,y])=>[flipX?m.w-x:x,flipY?m.h-y:y]);r.fords=r.fords.map(cell);}
  for(const b of m.bridgesCustom??[]){b.a=cell(b.a);b.b=cell(b.b);}
  for(const list of [m.cities,m.forts,m.sites])list?.forEach(c=>{c.cell=cell(c.cell);});
  // Transformed geography no longer matches its original geographic projection.
  delete m.template;
}

export function arenaMap(m: CustomMapData, players: number): void {
  const cx=(m.w-1)/2,cy=(m.h-1)/2,r=Math.min(m.w,m.h)*0.42;
  const ids=Array.from({length:players},(_,k)=>addCountry(m,{name: `Nation ${k+1}`}));
  for(let y=0;y<m.h;y++)for(let x=0;x<m.w;x++){
    const dx=x-cx,dy=y-cy,d=Math.hypot(dx,dy),i=y*m.w+x;
    if(d>r){m.cells[i]=SEA_CELL;continue;}
    const sector=Math.floor(((Math.atan2(dy,dx)+Math.PI*2+Math.PI/players)%(Math.PI*2))/(Math.PI*2)*players);
    m.cells[i]=d<r*0.12?NEUTRAL:ids[sector];
  }
  countryAnchors(m).forEach((a,i)=>{if(a.cell>=0)m.countries[i].capital=a.cell;});
}

/** A road consumes two thirds of the ordinary land-march budget, never making water passable. */
export const roadCost = (roads: Uint8Array | undefined, cell: number) => roads?.[cell] ? 2/3 : 1;
