// Additional sandbox commands reuse ordinary state, city, population and missile systems.
import { capture, godAlly, godPeace, godWar, type Empire, type GameState } from './state';
import { civilianDeaths, moveCivilians, recordMilitaryLoss } from './demographics';
import { godSmite } from './god';
import { createLeaderState, legionTarget } from './leaders';
import { hexToRgb, PALETTE, recolorEmpire, renameEmpire } from './customize';
import { launchToolsMissiles } from './missiles';
import type { DevCommand, DevResult } from './devCommands';

export interface ToolsStatus { frozen?: boolean; mobilizeUntil?: number; rate?: number; plagueUntil?: number; famineUntil?: number; disorderUntil?: number }
export const EXTRA_DEV_COMMANDS: DevCommand[] = [
  { name:'missile', usage:'/missile <number> [country|x y]', description:'Launch 1–1000 free conventional missiles; without a target use an enemy, then another country.', example:'/missile 20 Training_Realm' },
  { name:'smite', usage:'/smite <country|capital>', description:'Strike the named country’s capital area; capital means your own capital.', example:'/smite France' },
  { name:'disarm', usage:'/disarm [country]', description:'Demobilize reserve, armies, fleets and legions into civilians; stop recruitment for 30 days.', example:'/disarm France' },
  { name:'mobilize', usage:'/mobilize <country> [rate]', description:'Boost recruitment 1–8× for 30 days (default 2×), with treasury and reputation costs.', example:'/mobilize France 2' },
  { name:'bombard', usage:'/bombard <country>', description:'Launch a free six-missile conventional barrage at its capital.', example:'/bombard France' },
  { name:'paratroop', usage:'/paratroop <country> [troops]', description:'Drop reserve troops onto an unfortified non-city cell; create an offensive behind the lines.', example:'/paratroop France 500' },
  { name:'pop', usage:'/pop <amount> [country]', description:'Add or remove real civilians; signed amounts and k/m suffixes work.', example:'/pop +5m France' },
  { name:'plague', usage:'/plague [country|global]', description:'Start a 30-day outbreak with civilian losses, impaired readiness and spread across neighbouring borders.', example:'/plague France' },
  { name:'famine', usage:'/famine <country>', description:'Cause 30 days of troop attrition and disrupted division supply.', example:'/famine France' },
  { name:'refugees', usage:'/refugees <from> <to>', description:'Move 10% of civilians across a shared land border into the destination.', example:'/refugees France Germany' },
  { name:'leader', usage:'/leader <spawn|kill> [country]', description:'Commission one general or remove the country’s highest-ranked general.', example:'/leader spawn France' },
  { name:'assassinate', usage:'/assassinate <country>', description:'Remove the ruler and hold current fronts for 30 days; succession follows the normal court cycle.', example:'/assassinate France' },
  { name:'traits', usage:'/traits <country> <aggressive|defensive|expansionist>', description:'Change the country’s AI personality.', example:'/traits France defensive' },
  { name:'cede', usage:'/cede <from> <to> [cells]', description:'Peacefully transfer border land (default 10 cells), excluding fortified cities.', example:'/cede France Germany 10' },
  { name:'dmz', usage:'/dmz <country>', description:'Disarm and remove border forts, then suspend recruitment for 365 days; ownership stays intact.', example:'/dmz France' },
  { name:'scorchedearth', usage:'/scorchedearth [country]', description:'Raze frontier forts, towns and supply bases; fortified historical cities keep their identity.', example:'/scorchedearth France' },
  { name:'rename', usage:'/rename <country> <new_name>', description:'Rename a country; underscores stand for spaces.', example:'/rename France Training_Realm' },
  { name:'color', usage:'/color <country> <hex|preset>', description:'Set a hex colour or preset: red, orange, yellow, lime, green, teal, blue, violet, purple, pink, brown, grey.', example:'/color France red' },
  { name:'coalition', usage:'/coalition <country>', description:'Ally the target’s land neighbours with each other and declare their wars against it.', example:'/coalition France' },
  { name:'trust', usage:'/trust <0-100> [country]', description:'Set diplomatic reputation to an exact value.', example:'/trust 100 France' },
  { name:'freeze', usage:'/freeze [country|all] [on|off]', description:'Toggle AI decisions for a country or all; existing movement and combat continue.', example:'/freeze all on' },
];
type Helpers = { one:(args:string[], actor:number)=>Empire|null; pair:(args:string[])=>[number,number]|null; number:(raw:string|undefined)=>number|null; capital:(id:number)=>number };
const neighbours = (s:GameState,c:number) => { const x=c%s.t.w; return [x>0?c-1:-1,x<s.t.w-1?c+1:-1,c>=s.t.w?c-s.t.w:-1,c+s.t.w<s.owner.length?c+s.t.w:-1].filter(n=>n>=0); };
const cellsOf = (s:GameState,id:number) => Array.from(s.owner.keys()).filter(c=>s.owner[c]===id);
function addPeople(s:GameState,e:Empire,amount:number) {
  const cells=cellsOf(s,e.id), d=s.demography;
  if (!d || !cells.length) return false;
  const total=cells.reduce((n,c)=>n+(d.people[c]??0),0), delta=Math.max(-total,amount/1e6);
  for (const c of cells) d.people[c]=(d.people[c]??0)+delta*(total>0?(d.people[c]??0)/total:1/cells.length);
  e.population=Math.max(0,(e.population??0)+delta); d.revision++; return true;
}
function demobilize(s:GameState,e:Empire) {
  let troops=e.troops; e.troops=0;
  for (const o of s.offensives) if(o.from===e.id) { troops+=o.troops; o.troops=0; }
  for (const f of s.fleets) if(f.empire===e.id) { troops+=f.troops; f.troops=0; if(f.coins) { s.treasury.coins[e.id]=(s.treasury.coins[e.id]??0)+f.coins; f.coins=0; } }
  s.offensives=s.offensives.filter(o=>o.from!==e.id); s.fleets=s.fleets.filter(f=>f.empire!==e.id);
  if(s.tokens) { s.tokens.divisions=s.tokens.divisions.filter(d=>d.empire!==e.id); s.tokens.garrisons=s.tokens.garrisons.filter(d=>d.empire!==e.id); if(s.tokens.guards)s.tokens.guards=s.tokens.guards.filter(d=>d.empire!==e.id); }
  const r=s.leaders?.rulers[e.id]; if(r)r.legion.strength=0;
  for(const m of s.leaders?.marshals??[])if(m.empire===e.id)m.legion.strength=0;
  addPeople(s,e,troops*1000); e.demilitarizedUntil=s.tick+30; e.troopCapFactor=0;
}
export function executeExtraDevCommand(s:GameState,actor:number,name:string,args:string[],h:Helpers):DevResult|null {
  const def=EXTRA_DEV_COMMANDS.find(c=>c.name===name); if(!def)return null;
  const bad=():DevResult=>({text:`Usage: ${def.usage}`,error:true});
  const done=(text:string):DevResult=>({text,effects:{refresh:true}});
  if(name==='missile'||name==='bombard') {
    if(s.noMissiles)return {text:'Missiles are off in this game',error:true};
    const count=name==='bombard'?6:h.number(args[0]), targetArgs=name==='bombard'?args:args.slice(1);
    if(count===null||!Number.isInteger(count)||count<1||count>1000)return bad();
    let target=-1;
    if(targetArgs.length===2 && targetArgs.every(a=>/^\d+$/.test(a))) { const x=Number(targetArgs[0]),y=Number(targetArgs[1]); if(x>=s.t.w||y>=s.t.h)return bad(); target=y*s.t.w+x; }
    else { const e=targetArgs.length?h.one(targetArgs,-1):s.empires.find(e=>e.alive&&e.cells>0&&e.id!==actor&&s.wars.has(Math.min(e.id,actor)*4096+Math.max(e.id,actor)))??s.empires.find(e=>e.alive&&e.cells>0&&e.id!==actor); if(e)target=h.capital(e.id); }
    if(target<0)return bad(); const r=launchToolsMissiles(s,actor,target,count); return typeof r==='string'?{text:r,error:true}:done(`Launched ${r.length} missiles.`);
  }
  if(name==='refugees'||name==='cede') {
    const count=name==='cede'&&args.length>2?h.number(args.at(-1)):10;
    const ids=h.pair(name==='cede'&&args.length>2?args.slice(0,-1):args); if(!ids||count===null||!Number.isInteger(count)||count<1||count>10000)return bad();
    const [from,to]=ids, border=cellsOf(s,from).flatMap(c=>neighbours(s,c).filter(n=>s.owner[n]===to).map(n=>({from:c,to:n})));
    if(!border.length)return {text:'These countries need a shared land border.',error:true};
    if(name==='refugees') { const d=s.demography; if(!d)return {text:'Population is unavailable.',error:true}; let moved=0;
      const sources=cellsOf(s,from);
      for(const c of sources){const amount=(d.people[c]??0)*0.1, dest=border.reduce((best,b)=>Math.hypot(b.from%s.t.w-c%s.t.w,Math.floor(b.from/s.t.w)-Math.floor(c/s.t.w))<Math.hypot(best.from%s.t.w-c%s.t.w,Math.floor(best.from/s.t.w)-Math.floor(c/s.t.w))?b:best,border[0]??{from:c,to:c});moveCivilians(s,c,dest.to,amount);moved+=amount;}
      d.revision++; return done(`${Math.round(moved*1e6).toLocaleString()} civilians crossed into sanctuary.`); }
    const queue=[...new Set(border.map(b=>b.from))],seen=new Set(queue);let n=0;
    for(let i=0;i<queue.length&&n<count;i++){const c=queue[i];if(c===undefined||s.owner[c]!==from||s.capitalAt[c]>=0||s.importantAt[c]>=0)continue;capture(s,c,to);n++;for(const nb of neighbours(s,c))if(s.owner[nb]===from&&!seen.has(nb)){seen.add(nb);queue.push(nb);}}
    return done(`Transferred ${n} border cells peacefully.`);
  }
  if(name==='freeze') { const last=args.at(-1),explicit=last==='on'||last==='off',pick=explicit?args.slice(0,-1):args;
    const es=pick[0]==='all'?s.empires.filter(e=>e.alive):[h.one(pick,actor)].filter((e):e is Empire=>!!e); if(!es.length)return bad();
    const on=explicit?last==='on':!es.every(e=>e.toolsStatus?.frozen);for(const e of es)(e.toolsStatus??={}).frozen=on;return done(`AI decisions ${on?'frozen':'resumed'} for ${es.length} countries.`); }
  const prefix=['pop','trust','leader'].includes(name),suffix=['mobilize','paratroop','traits','rename','color'].includes(name);
  const hasNumericSuffix=(name==='mobilize'||name==='paratroop')&&h.number(args.at(-1))!==null;
  const ea=prefix?args.slice(1):suffix&&(hasNumericSuffix||!['mobilize','paratroop'].includes(name))?args.slice(0,-1):args;
  const e=name==='smite'&&args[0]==='capital'?s.empires[actor]:h.one(ea,actor);
  if(name==='plague'&&args[0]==='global'){for(const e of s.empires)if(e.alive)(e.toolsStatus??={}).plagueUntil=s.tick+30;return done('Global outbreak started for 30 days.');}
  if(!e?.alive)return bad();const status=(e.toolsStatus??={});
  if(name==='pop'){const n=h.number(args[0]);if(n===null||!addPeople(s,e,n))return bad();return done(`${e.name}: population adjusted by ${n.toLocaleString()} civilians.`);}
  if(name==='trust'){const n=h.number(args[0]);if(n===null||n<0||n>100)return bad();(s.trust??=new Map()).set(e.id,n);return done(`${e.name}: reputation ${n}.`);}
  if(name==='smite'){godSmite(s,h.capital(e.id),actor);return done(`${e.name}: capital area struck.`);}
  if(name==='disarm'||name==='dmz'){demobilize(s,e);if(name==='dmz'){e.demilitarizedUntil=s.tick+365;for(const c of cellsOf(s,e.id))if(neighbours(s,c).some(n=>s.owner[n]!==e.id)&&s.fort)s.fort[c]=0;}return done(`${e.name}: ${name==='dmz'?'demilitarized for 365 days':'disarmed for 30 days'}.`);}
  if(name==='mobilize'){const rate=hasNumericSuffix?h.number(args.at(-1)):2;if(rate===null||rate<1||rate>8)return bad();status.mobilizeUntil=s.tick+30;status.rate=rate;(s.trust??=new Map()).set(e.id,Math.max(0,(s.trust?.get(e.id)??50)-5));return done(`${e.name}: ${rate}× recruitment for 30 days.`);}
  if(name==='plague'||name==='famine'){if(name==='plague')status.plagueUntil=s.tick+30;else status.famineUntil=s.tick+30;return done(`${e.name}: ${name} for 30 days.`);}
  if(name==='leader'){const action=args[0];if(action!=='spawn'&&action!=='kill')return bad();const l=(s.leaders??=createLeaderState(s)),ms=l.marshals.filter(m=>m.empire===e.id).sort((a,b)=>b.stars-a.stars);
    if(action==='kill'){const m=ms[0];if(!m)return {text:'No general to remove.',error:true};l.marshals=l.marshals.filter(x=>x.id!==m.id);return done(`${m.name} removed.`);}
    if(ms.length>=8)return {text:'Maximum eight generals per country.',error:true};const id=l.nextId++,cell=h.capital(e.id);l.marshals.push({id,empire:e.id,name:l.bench[e.id]?.shift()??`General ${id}`,stars:1,xp:0,front:-1,auto:true,cell,goal:-1,path:[],step:0,legion:{strength:legionTarget(s,e.id,{kind:'marshal',stars:1}),engaged:-1}});return done(`${e.name}: general commissioned.`);}
  if(name==='assassinate'){const l=(s.leaders??=createLeaderState(s));l.rulers[e.id]=null;status.disorderUntil=s.tick+30;return done(`${e.name}: ruler removed; fronts held for 30 days.`);}
  if(name==='traits'){const trait=args.at(-1);if(!['aggressive','defensive','expansionist'].includes(trait??''))return bad();e.personality={...e.personality,aggression:trait==='aggressive'?1:trait==='defensive'?0:0.5,expandBias:trait==='expansionist'?1:0.2};return done(`${e.name}: ${trait} personality.`);}
  if(name==='paratroop'){const n=hasNumericSuffix?h.number(args.at(-1)):Math.min(100,s.empires[actor]?.troops??0),by=s.empires[actor];if(n===null||n<=0||!by?.alive||by.id===e.id||by.troops<n)return bad();const cell=cellsOf(s,e.id).find(c=>!s.fort?.[c]&&s.capitalAt[c]<0&&s.importantAt[c]<0&&!s.t.river[c]);if(cell===undefined)return {text:'No unfortified landing cell.',error:true};godWar(s,actor,e.id);by.troops-=n;capture(s,cell,actor);s.offensives.push({id:s.nextId++,from:actor,target:e.id,troops:n,origin:cell,axis:null,focus:null,fronts:[],breakthrough:0,stalled:0,weakTicks:0,disorgUntil:s.tick+3,order:'advance',startTick:s.tick});return done(`${n.toLocaleString()} troops dropped behind ${e.name}’s lines.`);}
  if(name==='rename'){const error=renameEmpire(s,e.id,(args.at(-1)??'').replace(/_/g,' '));return error?{text:error,error:true}:done(`Renamed to ${e.name}.`);}
  if(name==='color'){const raw=args.at(-1)??'',presets=['red','orange','yellow','lime','green','teal','blue','violet','purple','pink','brown','grey'],col=hexToRgb(raw)??PALETTE[presets.indexOf(raw)];if(!col)return bad();const error=recolorEmpire(s,e.id,col);return error?{text:error,error:true}:done(`${e.name}: colour updated.`);}
  if(name==='coalition'){const ids=new Set<number>();for(const c of cellsOf(s,e.id))for(const n of neighbours(s,c)){const id=s.owner[n];if(id>=0&&id!==e.id&&s.empires[id]?.alive)ids.add(id);}const all=[...ids];for(let i=0;i<all.length;i++){const a=all[i];if(a===undefined)continue;godWar(s,a,e.id);for(const b of all.slice(i+1)){godPeace(s,a,b);godAlly(s,a,b);}}return done(`${all.length} neighbours joined the coalition.`);}
  if(name==='scorchedearth'){const border=new Set(cellsOf(s,e.id).filter(c=>neighbours(s,c).some(n=>s.owner[n]!==e.id)));for(const c of border)if(s.fort)s.fort[c]=0;if(s.towns){s.towns=s.towns.filter(t=>t.owner!==e.id||!border.has(t.cell));s.townAt?.fill(-1);s.towns.forEach((t,i)=>{if(s.townAt)s.townAt[t.cell]=i;});}if(s.tokens?.bases)s.tokens.bases=s.tokens.bases.filter(b=>b.empire!==e.id||!border.has(b.cell));return done(`${e.name}: frontier infrastructure razed.`);}
  return bad();
}

export function toolsRecruitment(s:GameState,e:Empire):number {const t=e.toolsStatus;return t?.disorderUntil!==undefined&&s.tick<=t.disorderUntil?0:t?.mobilizeUntil!==undefined&&s.tick<=t.mobilizeUntil?t.rate??2:1;}
export function toolsAiFrozen(s:GameState,e:Empire):boolean {return !!e.toolsStatus?.frozen||(e.toolsStatus?.disorderUntil??-1)>=s.tick;}
export function stepToolsStatuses(s:GameState) {
  for(const e of s.empires){const t=e.toolsStatus;if(!e.alive||!t)continue;
    if((t.mobilizeUntil??-1)>=s.tick)s.treasury.coins[e.id]=Math.max(0,(s.treasury.coins[e.id]??0)-1);
    if((t.famineUntil??-1)>=s.tick){let loss=e.troops*0.02;e.troops*=0.98;for(const o of s.offensives)if(o.from===e.id){loss+=o.troops*0.02;o.troops*=0.98;}for(const f of s.fleets)if(f.empire===e.id){loss+=f.troops*0.02;f.troops*=0.98;}recordMilitaryLoss(s,e.id,loss);}
    for(const d of s.tokens?.divisions??[])if(d.empire===e.id){if((t.plagueUntil??-1)>=s.tick)d.readiness=Math.min(d.readiness,0.5);if((t.famineUntil??-1)>=s.tick){d.supplied=false;d.readiness*=0.98;d.strength*=0.98;}}
    if((t.disorderUntil??-1)>=s.tick) { for(const o of s.offensives)if(o.from===e.id){if(o.order==='advance')o.toolsHeld=true;o.order='hold';} }
    else { for(const o of s.offensives)if(o.from===e.id&&o.toolsHeld){o.order='advance';delete o.toolsHeld;} }
  }
  // One bounded geographic sample, only while an outbreak exists; no recurring world scan per country.
  if(s.tick%2===0&&s.empires.some(e=>(e.toolsStatus?.plagueUntil??-1)>=s.tick)) {const stride=Math.max(1,Math.ceil(s.owner.length/240));for(let c=(s.tick*13)%stride;c<s.owner.length;c+=stride){const e=s.empires[s.owner[c]];if(!e|| (e.toolsStatus?.plagueUntil??-1)<s.tick)continue;civilianDeaths(s,c,Math.min(0.1,0.002*stride));for(const n of neighbours(s,c)){const other=s.empires[s.owner[n]];if(other?.alive&&other.id!==e.id&&Math.random()<0.02&&(other.toolsStatus?.plagueUntil??-1)<s.tick)(other.toolsStatus??={}).plagueUntil=s.tick+30;}}}
}
