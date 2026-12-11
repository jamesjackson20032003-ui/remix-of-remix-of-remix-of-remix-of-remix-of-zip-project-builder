import { proposeTreaty, breakTreaty, treatyKind } from '@/game/alliances';
import { sendSubsidy } from '@/game/factions';
import { canInvade, isAtWar, openWar } from '@/game/state';
import { z } from 'zod';
import { launch, overseasAttack, reinforceOffensive, setCombatMode, setOrder, spectate, withdrawOffensive, type GameState } from '@/game/state';
import { splitDivision } from '@/game/tokens';
import { buildForts, foundTown } from '@/game/warfare';
import { buildBank } from '@/game/treasury';
import { buildAirport, setAirPatrol } from '@/game/air';
import { buildSam, buildSilo, launchMissile, launchNuke, launchVoidNuke, setAutoMissiles } from '@/game/missiles';
import { setChaosMode } from '@/game/chaos';
import { setReserve } from '@/game/state';
import { proposePeace } from '@/game/alliances';
import { orderLeader, orderRuler, orderRulerToFront, setMarshalAuto, setMarshalFront } from '@/game/leaders';
import { pickFlag } from '@/game/flags';
import { CONFIG } from '@/game/config';
import { PEACE_TERMS, signPeace } from '@/game/peace';
import { executeDevCommand } from '@/game/devCommands';
import { directTrade, marketOrder } from '@/game/goods';
import { buyEquipment, sellEquipment, useEquipment } from '@/game/equipmentMarket';
export const MAX_PLAYERS = 10;
export const actionSchema = z.object({ type: z.enum(['airport','airPatrol','bank','peaceConference','fightOn','attack','expand','fort','city','sam','silo','missile','nuke','peace','hold','treaty','subsidy','endTreaty','peaceTo','war','reserve','autoMissiles','court','rulerFront','marshalFront','marshalAuto','leaderMove','flag','armyOrder','reinforce','withdraw','split','tools','market','goodsTrade','equipmentBuy','equipmentUse','equipmentSell','voidNuke']), offer: z.string().max(80).optional(), item: z.string().max(80).optional(), payment: z.enum(['cash','bullion','bonds']).optional(), terms: z.array(z.enum(PEACE_TERMS)).max(7).optional(), army: z.number().int().nonnegative().optional(), unit: z.number().int().nonnegative().optional(), order: z.enum(['advance','hold']).optional(), flagPick: z.string().max(120).optional(), command: z.string().max(240).optional(), leader: z.object({ kind: z.enum(['ruler','marshal']), id: z.number().int().nonnegative() }).optional(), marshal: z.number().int().nonnegative().optional(), front: z.number().int().min(-1).optional(), value: z.number().min(0).max(0.4).optional(), on: z.boolean().optional(), target: z.number().int().nonnegative().optional(), kind: z.enum(['nap','defensive','alliance']).optional(), cell: z.number().int().nonnegative().optional(), via: z.enum(['border','spot','sea']).optional(), good: z.enum(['arms','fuel','steel']).optional(), side: z.enum(['buy','sell']).optional(), amount: z.number().int().min(1).max(1000000).optional(), price: z.number().min(0).max(100000000).optional(), share: z.number().min(0.05).max(1).default(0.25) });
export type Action = z.input<typeof actionSchema>;
export function canStart(players: { country_id: number | null; ready: boolean }[]) {
  return players.length >= 1 && players.length <= MAX_PLAYERS && players.every(p => p.ready && p.country_id !== null) && new Set(players.map(p => p.country_id)).size === players.length;
}
export type HostRules = { rebellions: boolean; chaos: boolean; missiles: boolean; globe?: boolean; troops?: number; combat?: 'tokens' | 'fronts'; speed?: number };
export const TROOP_CHOICES = [0.5, 1, 1.5, 2] as const;
export const SPEED_CHOICES = [1, 1.5, 2] as const;
export const DEFAULT_RULES: Required<HostRules> = { rebellions: true, chaos: false, missiles: true, globe: false, troops: 1, combat: 'tokens', speed: 1 };
const rulesSchema = z.object({ rebellions: z.boolean().catch(true), chaos: z.boolean().catch(false), missiles: z.boolean().catch(true), globe: z.boolean().catch(false), troops: z.number().catch(1), combat: z.enum(['tokens','fronts']).catch('tokens'), speed: z.number().catch(1) });
/** Reads host rules stored on the room, falling back to defaults for missing or tampered values. */
export function readRules(raw: unknown): Required<HostRules> {
  const r = rulesSchema.parse({ ...DEFAULT_RULES, ...(raw && typeof raw === 'object' ? raw : {}) });
  return { ...r, troops: (TROOP_CHOICES as readonly number[]).includes(r.troops) ? r.troops : 1, speed: (SPEED_CHOICES as readonly number[]).includes(r.speed) ? r.speed : 1 };
}
export function startWorld(s: GameState, ids: number[], rules?: HostRules) {
  if (ids.length < 1 || ids.length > MAX_PLAYERS || new Set(ids).size !== ids.length || ids.some(id => !s.empires[id]?.alive || !s.empires[id]?.cells)) throw new Error('Choose different living countries');
  const r = readRules(rules);
  spectate(s); s.godMode = false; setCombatMode(s, r.combat);
  for (const e of s.empires) { e.isPlayer = ids.includes(e.id); e.troops *= r.troops; }
  s.culturesOn = r.rebellions; setChaosMode(s, r.chaos); s.noMissiles = !r.missiles; s.globeView = r.globe;
}
export function applyAction(s: GameState, id: number, raw: unknown): string {
  const parsed = actionSchema.safeParse(raw), e = s.empires[id];
  if (!parsed.success || !e?.alive || !e.isPlayer || s.phase !== 'play') return 'Order unavailable';
  const a = parsed.data;
  if (s.noMissiles && (a.type === 'sam' || a.type === 'silo' || a.type === 'missile' || a.type === 'nuke')) return 'Missiles are off in this game';
  if (a.cell !== undefined && a.cell >= s.owner.length) return 'Invalid location';
  const target = a.cell === undefined ? undefined : s.owner[a.cell];
  switch(a.type) {
    case 'tools': {
      if (!a.command?.startsWith('/')) return 'Invalid Tools command';
      if (s.noMissiles && /^\/(?:nuke|missile|bombard)(?:\s|$)/i.test(a.command)) return 'Missiles are off in this game';
      return executeDevCommand(s, id, a.command, { online: true }).text;
    }
    case 'peaceConference': return a.target === undefined || !a.terms ? 'Choose peace terms' : signPeace(s, id, a.target, a.terms);
    case 'fightOn': {
      if (s.pendingTreaty?.victor !== id || s.pendingTreaty.loser !== a.target) return 'No peace offer';
      delete s.pendingTreaty; return 'The war continues';
    }
    case 'attack': {
      if (target === undefined || target < 0 || target === id) return 'Choose another country';
      if (!canInvade(s, id, target)) return 'Cannot attack this country';
      if (e.troops * a.share < CONFIG.minOffensiveTroops) return 'Not enough troops for an offensive';
      if (a.via === 'sea') return overseasAttack(s,id,a.cell!,e.troops*a.share,undefined,true) ?? 'Landing ordered';
      launch(s,id,target,e.troops*a.share,{focus:a.cell,sector:a.via==='spot'?a.cell:undefined}); return 'Attack ordered';
    }
    case 'court': return a.cell === undefined ? 'Choose a city' : orderRuler(s, id, a.cell);
    case 'rulerFront': return a.target === undefined ? 'Choose a front' : orderRulerToFront(s, id, a.target);
    case 'marshalFront': case 'marshalAuto': {
      const m = s.leaders?.marshals.find(m => m.id === a.marshal && m.empire === id);
      if (!m) return 'Choose one of your generals';
      if (a.type === 'marshalFront') return a.front === undefined ? 'Choose a front' : setMarshalFront(s, m.id, a.front);
      if (a.on === undefined) return 'Choose automatic orders on or off';
      setMarshalAuto(s, m.id, a.on); return a.on ? 'Automatic orders on' : 'Automatic orders off';
    }
    case 'leaderMove': {
      const ref = a.leader;
      if (!ref || a.cell === undefined) return 'Choose a leader and destination';
      const owner = ref.kind === 'ruler' ? ref.id : s.leaders?.marshals.find(m => m.id === ref.id)?.empire;
      if (owner !== id) return 'Choose one of your leaders';
      return orderLeader(s, ref, a.cell);
    }
    case 'expand': launch(s,id,-1,e.troops*a.share); return 'Expansion ordered';
    case 'reserve': setReserve(s, a.value ?? 0.2, id); return 'Reserve set';
    case 'autoMissiles': if (s.noMissiles) return 'Missiles are off in this game'; setAutoMissiles(s, id, a.on === true); return a.on ? 'Auto-missiles on' : 'Auto-missiles off';
    case 'hold': for (const o of s.offensives) if(o.from===id) o.order='hold'; return s.combatMode==='tokens'?'Divisions holding':'Fronts holding';
    case 'fort': return buildForts(s,id) ? 'Border fortified' : 'Cannot fortify';
    case 'city': return foundTown(s,id) ?? 'Cannot build a city';
    case 'airport': { const r = buildAirport(s, id, a.cell); return typeof r === 'string' ? r : 'Airport built'; }
    case 'airPatrol': return setAirPatrol(s, id, a.cell ?? -1);
    case 'bank': { const r = buildBank(s, id); return typeof r === 'string' ? r : `Bank built · ${r} banks`; }
    case 'sam': { const r=buildSam(s,id); return typeof r==='string'?r:'SAM built'; }
    case 'silo': { const r=buildSilo(s,id); return typeof r==='string'?r:'Silo built'; }
    case 'missile': { if(a.cell===undefined)return 'Choose a target';const r=launchMissile(s,id,a.cell);return typeof r==='string'?r:'Missile launched'; }
    case 'nuke': { if(a.cell===undefined)return 'Choose a target';const r=launchNuke(s,id,a.cell);return typeof r==='string'?r:'Nuke launched'; }
    case 'equipmentBuy': return a.offer ? buyEquipment(s, id, a.offer, a.payment ?? 'cash') : 'Choose an offer';
    case 'equipmentUse': return a.item ? useEquipment(s, id, a.item) : 'Choose equipment';
    case 'equipmentSell': return a.item && a.target !== undefined && a.amount && a.price !== undefined ? sellEquipment(s, id, a.target, a.item, a.amount, a.price) : 'Choose equipment and a buyer';
    case 'voidNuke': { if (a.cell === undefined) return 'Choose a target'; const r = launchVoidNuke(s, id, a.cell); return typeof r === 'string' ? r : 'Void Nuke launched'; }
    case 'market': return a.good && a.amount && a.side ? marketOrder(s, id, a.good, a.amount, a.side) : 'Choose a good, amount and side';
    case 'goodsTrade': return a.target !== undefined && a.good && a.amount && a.price !== undefined ? directTrade(s, id, a.target, a.good, a.amount, a.price) : 'Choose a buyer, good, amount and price';
    case 'treaty': case 'subsidy': case 'endTreaty': case 'peaceTo': case 'war': {
      const t = a.target; if (t === undefined || t === id || !s.empires[t]?.alive) return 'Choose another country';
      if (a.type === 'treaty') return a.kind ? proposeTreaty(s, id, t, a.kind) : 'Choose a treaty';
      if (a.type === 'subsidy') return sendSubsidy(s, id, t, treatyKind(s, id, t) !== 'none');
      if (a.type === 'endTreaty') return breakTreaty(s, id, t);
      if (a.type === 'peaceTo') return proposePeace(s, id, t);
      if (!isAtWar(s, id, t)) { if (!canInvade(s, id, t)) return 'Cannot declare war'; openWar(s, id, t); }
      return isAtWar(s, id, t) ? 'At war' : 'Cannot declare war';
    }
    case 'peace': return target===undefined?'Choose a country':proposePeace(s,id,target);
    case 'armyOrder': case 'reinforce': case 'withdraw': case 'split': {
      const o = s.offensives.find(x => x.id === a.army && x.from === id);
      if (!o) return 'Choose one of your armies';
      if (a.type === 'armyOrder') return a.order ? setOrder(s, o.id, a.order, id) : 'Choose advance or hold';
      if (a.type === 'reinforce') return reinforceOffensive(s, o.id, e.troops * a.share, id);
      if (a.type === 'withdraw') return withdrawOffensive(s, o.id, id);
      if (s.combatMode !== 'tokens') return 'Splitting needs Tokens combat';
      const units = s.tokens?.divisions.filter(d => d.army === o.id) ?? [];
      const pick = units.find(d => d.id === a.unit) ?? [...units].sort((p, q) => q.strength - p.strength)[0];
      return pick && splitDivision(s, pick.id) ? 'Division split in half' : 'Division too small to split';
    }
    case 'flag': return a.flagPick && pickFlag(e, a.flagPick) ? 'Flag updated' : 'Flag unavailable';
  }
}
