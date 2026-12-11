import { useCallback, useEffect, useRef, useState } from 'react';
import { Users, Copy, LogOut, Menu, MessageCircle, Send, Pause, Play, Crosshair, Shield, Castle, Building2, Rocket, Plus, BookOpen } from 'lucide-react';
import { listMaps } from '@/game/customMapStore';
import { customScenario, type CustomMapData } from '@/game/customMap';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CountryFlag } from '@/components/CountryFlag';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { ChoiceSelect } from '@/components/ui/choice-select';
import { SCENARIOS, BRITISH_ISLES } from '@/game/scenarios';
import { CONFIG } from '@/game/config';
import { generateTerrain, type Terrain } from '@/game/terrain';
import { createGame, spectate, computeLabels, type GameState } from '@/game/state';
import { attachSimWorker, type SimWorker } from '@/game/simWorkerClient';
import { buildBase, compose, drawLabels, drawOverlay, riverPaint, stepLabels, type LiveLabel, type View } from '@/game/render';
import { countryFlag } from '@/game/flags';
import { formatTroops } from '@/game/demographics';
import { canStart, readRules, SPEED_CHOICES, startWorld, TROOP_CHOICES, type Action, type HostRules } from '@/multiplayer/rules';
import type { OnlineSession } from '@/multiplayer/session';
import { DisplaySettingsPanel } from './DisplaySettingsPanel';
import { Switch } from './ui/switch';
import { loadDisplaySettings, saveDisplaySettings, type DisplaySettings } from '@/game/displaySettings';
import { connectPeer, type Peer } from '@/multiplayer/connection';
import { toast } from 'sonner';
import { DiplomacyModal } from './DiplomacyModal';
import { Toaster } from '@/components/ui/sonner';
import { SnapshotReader, playerLabel, type Snapshot } from '@/multiplayer/snapshots';
import type { SyncStats } from '@/multiplayer/sync';
import { findDevCommand, localDevCommand, normalizeDevInput } from '@/game/devCommands';
type Room = Database['public']['Tables']['game_rooms']['Row'];
type Member = Database['public']['Tables']['game_members']['Row'];
const scenarios = SCENARIOS.filter(s=>s.empires.length>=2);

export function Multiplayer({onClose,onGuide,onSession}:{onClose:()=>void;onGuide:()=>void;onSession:(session:OnlineSession|null)=>void}) {
  const [user,setUser]=useState<string|null>(null), [room,setRoom]=useState<Room|null>(null), [players,setPlayers]=useState<Member[]>([]);
  const [name,setName]=useState('Player'), [code,setCode]=useState(''), [scenarioId,setScenarioId]=useState(BRITISH_ISLES.id);
  const [busy,setBusy]=useState(false), [error,setError]=useState(''), [loading,setLoading]=useState(''), [,setRevision]=useState(0);
  const [connected,setConnected]=useState<Set<string>>(new Set()), [mode,setMode]=useState<Action['type']>('attack'), [share,setShare]=useState(0.25), [selected,setSelected]=useState<number|null>(null);
  const [maps,setMaps]=useState<CustomMapData[]>([]), [chat,setChat]=useState<{from:string;text:string}[]>([]), [draft,setDraft]=useState(''), [guestMap,setGuestMap]=useState<CustomMapData|null>(null), [menuOpen,setMenuOpen]=useState(false), [chatOpen,setChatOpen]=useState(false), [countryOpen,setCountryOpen]=useState<number|null>(null), [buildOpen,setBuildOpen]=useState(false), [display,setDisplay]=useState<DisplaySettings>(()=>loadDisplaySettings());
  const [showSync,setShowSync]=useState(false);
  const world=useRef<GameState|null>(null), peers=useRef(new Map<string,Peer>()), knownTerrain=useRef(new Set<string>()), terrainSent=useRef(new Map<string,number>()), resync=useRef(new Set<string>()), roster=useRef(players);
  const getWorld=useCallback(()=>world.current,[]);
  const simulation=useRef<Worker|null>(null), mapRevision=useRef(0), lastHud=useRef(0), syncStats=useRef<SyncStats>({role:'guest',serverTick:0,clientTick:0,ticksBehind:0,timeOffsetMs:0,packetsReceived:0,gameSpeed:1,status:'synced'});
  const getRevision=useCallback(()=>mapRevision.current,[]);
  const pendingDirty=useRef(new Set<number>()),fullRevision=useRef(0);
  const getFullRevision=useCallback(()=>fullRevision.current,[]);
  const getSyncStats=useCallback(()=>syncStats.current,[]);
  const refreshWorld=useCallback(()=>{mapRevision.current++;const now=performance.now();if(now-lastHud.current>=500){lastHud.current=now;setRevision(v=>v+1);}},[]);
  roster.current=players;
  const roomRef=useRef(room);roomRef.current=room;
  const host=!!room && room.host_id===user;
  const rules=readRules(room?.rules);
  const me=players.find(p=>p.user_id===user);
  const sid=room?.scenario_id??scenarioId, cm=maps.find(m=>`custom:${m.id}`===sid)??(guestMap&&`custom:${guestMap.id}`===sid?guestMap:undefined);
  const scenario=cm?customScenario(cm):scenarios.find(s=>s.id===sid)??BRITISH_ISLES;
  useEffect(()=>{void listMaps().then(setMaps).catch(()=>{});},[]);
  useEffect(()=>{const read=async()=>{const {data}=await supabase.auth.getUser();if(data.user){setUser(data.user.id);return;}const a=await supabase.auth.signInAnonymously();if(a.error)setError(a.error.message);else setUser(a.data.user?.id??null);};
    // One sign-in at a time: two overlapping guest sign-ins would swap this player's identity mid-lobby.
    let inflight:Promise<void>|null=null;const once=()=>{inflight??=read().finally(()=>{inflight=null;});};
    once();const {data}=supabase.auth.onAuthStateChange(()=>{once();});return()=>data.subscription.unsubscribe();},[]);
  useEffect(()=>{const invite=new URLSearchParams(window.location.search).get('room');if(invite)setCode(invite.toUpperCase());},[]);
  const run=async(task:()=>Promise<void>)=>{setBusy(true);setError('');try{await task();}catch(e){setError(e instanceof Error?e.message:String((e as {message?:string})?.message??e));}finally{setBusy(false);}};
  const refreshLobby=useRef<()=>void>(()=>{});
  const lobby=async(action:string,country?:number,ready=false,payload?:string)=>{
    // Show the player's own choice at once; the server answer and refresh confirm or correct it.
    if(action==='select'&&user)setPlayers(ps=>ps.map(p=>p.user_id===user?{...p,country_id:country??p.country_id,ready}:p));
    const {data,error}=await supabase.rpc('game_lobby',{action,room_code:room?.code??code,scenario:payload??scenarioId,player_name:name.trim()||'Player',...(country===undefined?{}:{country}),is_ready:ready});
    if(error)throw error;
    if(action==='leave'){setRoom(null);setPlayers([]);world.current=null;return;}
    if(action==='select'||action==='start'||action==='rules'){refreshLobby.current();return;}
    const {data:r,error:err}=await supabase.from('game_rooms').select('*').eq('id',data).single();if(err)throw err;setRoom(r);
  };
  useEffect(()=>{
    if(!room)return;
    let cancelled=false, pending=false, again=false;
    // A refresh asked for mid-flight runs right after, so no change waits for the next poll.
    const refresh=async():Promise<void>=>{if(pending){again=true;return;}pending=true;try{const [r,p]=await Promise.all([supabase.from('game_rooms').select('*').eq('id',room.id).single(),supabase.from('game_members').select('*').eq('room_id',room.id).order('user_id').limit(10)]);if(!cancelled){if(r.data)setRoom(r.data);if(p.data)setPlayers(p.data);}}finally{pending=false;if(again&&!cancelled){again=false;void refresh();}}};
    refreshLobby.current=()=>void refresh();void refresh();const ch=supabase.channel(`lobby-${room.id}-${user}-${Math.random().toString(36).slice(2)}`).on('postgres_changes',{event:'UPDATE',schema:'public',table:'game_rooms',filter:`id=eq.${room.id}`},()=>void refresh()).on('postgres_changes',{event:'INSERT',schema:'public',table:'game_members',filter:`room_id=eq.${room.id}`},()=>void refresh()).on('postgres_changes',{event:'UPDATE',schema:'public',table:'game_members',filter:`room_id=eq.${room.id}`},()=>void refresh()).subscribe();
    const timer=setInterval(()=>void refresh(),2000);
    return()=>{cancelled=true;clearInterval(timer);void supabase.removeChannel(ch);};
  },[room?.id,user]);
  useEffect(()=>{
    if(!room||!host)return;
    // A promoted host keeps the world it already mirrors instead of generating a new one.
    if(world.current&&roomRef.current?.status==='playing')return;
    let cancelled=false;setLoading('Preparing map');
    void generateTerrain(scenario,m=>{if(!cancelled)setLoading(m);},true).then(t=>{if(cancelled)return;const s=createGame(t,scenario);if(!t.initialOwner)spectate(s);world.current=s;setLoading('');setRevision(v=>v+1);}).catch(e=>{if(!cancelled){setLoading('');setError(e.message);}});
    return()=>{cancelled=true;world.current=null;};
  },[room?.id,host,scenario.id,!!cm]);
  // One recovery request per second at most, so a struggling guest never floods the host.
  const lastResync=useRef(0), simLoaded=useRef(false), myCountryRef=useRef<number|null>(null);
  myCountryRef.current=players.find(p=>p.user_id===user)?.country_id??null;
  const askResync=useCallback((terrain:boolean)=>{const now=Date.now();if(now-lastResync.current<1000)return;lastResync.current=now;peers.current.get(roomRef.current?.host_id??'')?.send({kind:'resync',terrain});},[]);
  useEffect(()=>{
    if(!room||!user)return;
    let cancelled=false;
    const waiting=new Set<string>();
    const receive=(other:string,raw:unknown)=>{
      if(!raw||typeof raw!=='object')return;
      const packet=raw as {kind:string; action?:unknown; text?:string};
      if(host){
        if(packet.kind==='chat'){const from=roster.current.find(p=>p.user_id===other)?.name??'Player',text=String(packet.text??'').slice(0,200);if(!text)return;setChat(c=>[...c.slice(-49),{from,text}]);for(const p of peers.current.values())p.send({kind:'chat-msg',from,text});return;}
        if(packet.kind==='terrain-ready'){knownTerrain.current.add(other);return;}
        if(packet.kind==='resync'){if((raw as {terrain?:unknown}).terrain===false)simulation.current?.postMessage({kind:'keyframe',terrain:false});else if(Date.now()-(terrainSent.current.get(other)??0)>3000)resync.current.add(other);return;}
        if(packet.kind==='deltas-from'){simulation.current?.postMessage({kind:'replay',from:(raw as {n?:unknown}).n,recipient:other});return;}
        if(packet.kind==='action'&&world.current&&roomRef.current?.status==='playing'){
          const member=roster.current.find(p=>p.user_id===other);if(member?.country_id===null||member?.country_id===undefined)return;
          simulation.current?.postMessage({kind:'action',countryId:member.country_id,action:packet.action});
        }
      }else if(other===room.host_id){
        if(packet.kind==='chat-msg'){const m=raw as {from:string;text:string};setChat(c=>[...c.slice(-49),{from:String(m.from),text:String(m.text).slice(0,200)}]);return;}
        // Authoritative deltas advance this guest's state strictly on arrival without local ticking.
        if(packet.kind==='delta'){const bytes=(raw as {bytes?:unknown}).bytes;if(bytes instanceof Uint8Array)simulation.current?.postMessage({kind:'delta',bytes},[bytes.buffer]);return;}
        if(packet.kind==='keyframe'){const bytes=(raw as {bytes?:unknown}).bytes;if(bytes instanceof Uint8Array)simulation.current?.postMessage({kind:'load',bytes},[bytes.buffer]);}
      }
    };
    const sync=()=>{
      const wanted=host?roster.current.filter(p=>p.user_id!==user).map(p=>p.user_id):[room.host_id];
      for(const [id,p]of peers.current)if(!wanted.includes(id)){p.close();peers.current.delete(id);knownTerrain.current.delete(id);terrainSent.current.delete(id);}
      for(const id of wanted){if(peers.current.has(id)||waiting.has(id))continue;waiting.add(id);void connectPeer(room.id,user,id,host,p=>receive(id,p),ok=>{if(cancelled)return;setConnected(old=>{if(old.has(id)===ok)return old;const next=new Set(old);if(ok)next.add(id);else next.delete(id);return next;});}).then(p=>{if(cancelled){p.close();return;}peers.current.set(id,p);
        // A guest introduces itself to its host (also a newly promoted one) and asks for the current world.
        if(!host){if(world.current)p.send({kind:'terrain-ready'});p.send({kind:'resync',terrain:!world.current});}
      }).catch(e=>{if(!cancelled)setError(`Connection failed: ${e.message}`);}).finally(()=>waiting.delete(id));}
    };
    sync();const timer=setInterval(sync,1000);
    return()=>{cancelled=true;clearInterval(timer);for(const p of peers.current.values())p.close();peers.current.clear();knownTerrain.current.clear();terrainSent.current.clear();resync.current.clear();setConnected(new Set());};
  },[room?.id,user,host,room?.host_id]);
  // Every player runs the simulation in a worker of their own; it outlives a change of host.
  useEffect(()=>{
    if(!room?.id||!user)return;
    const worker=new Worker(new URL('../multiplayer/sim.worker.ts',import.meta.url),{type:'module'}),reader=new SnapshotReader();
    simulation.current=worker;simLoaded.current=false;
    worker.onmessage=event=>{
      const message=event.data,hostId=roomRef.current?.host_id??'',hosting=hostId===user;
      if(message.kind==='error'){setError(`Multiplayer stopped: ${message.text}`);return;}
      if(message.kind==='notice'){if(message.countryId===myCountryRef.current){setChat(c=>[...c.slice(-49),{from:'System',text:message.text}]);toast(message.text);window.dispatchEvent(new CustomEvent('landgrab:tools-result',{detail:message.text}));}return;}
      if(message.kind==='sync'){syncStats.current=message.stats as SyncStats;return;}
      if(message.kind==='delta'){
        if(!hosting||!(message.bytes instanceof Uint8Array))return;
        if(message.recipient)peers.current.get(message.recipient)?.sendEncoded(message.bytes,'delta');
        else for(const p of peers.current.values())p.sendEncoded(message.bytes,'delta');
        return;
      }
      if(message.kind==='keyframe'){
        if(!hosting)return;
        // Everyone restarts from the same packed world, so all peers get every keyframe.
        for(const [id,p] of peers.current){p.sendEncoded(message.bytes,'keyframe');if(message.terrain){terrainSent.current.set(id,Date.now());resync.current.delete(id);}}
        return;
      }
      if(message.kind==='resync'){if(!hosting)askResync(message.terrain===true);return;}
      if(message.kind==='gap'){if(!hosting)peers.current.get(hostId)?.send({kind:'deltas-from',n:message.from});return;}
      if(message.kind!=='frame')return;
      const snapshot=message.snapshot as Snapshot,state=reader.apply(snapshot);
      if(!state){worker.postMessage({kind:'refresh',terrain:!world.current});return;}
      if(!world.current){
        if(!snapshot.terrain){worker.postMessage({kind:'refresh',terrain:true});return;}
        const sc=snapshot.map?customScenario(snapshot.map):scenarios.find(s=>s.id===roomRef.current?.scenario_id)??BRITISH_ISLES;
        if(snapshot.map)setGuestMap(snapshot.map);
        // The host's terrain also fixes procedural randomness and local map-size differences.
        world.current=createGame(snapshot.terrain,sc);
        if(!hosting)peers.current.get(hostId)?.send({kind:'terrain-ready'});
        setLoading('');
      }
      simLoaded.current=true;
      const ownerPatch=snapshot.base===0?undefined:snapshot.patches?.['owner'];
      Object.assign(world.current,state);
      // The worker rebuilds display-only border units; the drawing thread only receives the result.
      if(world.current.tokens&&snapshot.screenTokens){world.current.tokens.garrisons=snapshot.screenTokens.garrisons;if(snapshot.screenTokens.guards)world.current.tokens.guards=snapshot.screenTokens.guards;else delete world.current.tokens.guards;}
      // Changed owner cells feed the map's dirty set so only their tiles repaint; whole-map updates force one full repaint.
      const g=world.current,d=pendingDirty.current;
      if(!ownerPatch&&(snapshot.base===0||'owner' in snapshot.state))fullRevision.current++;
      else if(ownerPatch){const lim=g.t.w*g.t.h/4;if(ownerPatch.indices.length+d.size>lim){d.clear();fullRevision.current++;}else for(const i of ownerPatch.indices)d.add(i);}
      if(d.size>g.t.w*g.t.h/4){d.clear();fullRevision.current++;}
      if(g.flow&&g.flow.dirty!==d)g.flow.dirty=d;
      refreshWorld();
    };
    worker.onerror=()=>setError('Multiplayer simulation could not start');
    return()=>{worker.terminate();simulation.current=null;simLoaded.current=false;};
  },[room?.id,user]);
  useEffect(()=>{
    if(!room||!host)return;
    if(loading||!world.current)return;
    const worker=simulation.current;if(!worker)return;
    // A promoted guest already simulates the world and simply starts numbering the turns.
    if(simLoaded.current&&roomRef.current?.status==='playing')worker.postMessage({kind:'role'});
    else{const {sc,...state}=world.current;worker.postMessage({kind:'init',state,scenarioId:sc.id,...(cm?{map:cm}:{}),config:CONFIG});}
    const timer=setInterval(()=>{
      const need=[...peers.current.keys()].filter(id=>resync.current.has(id)||(!knownTerrain.current.has(id)&&Date.now()-(terrainSent.current.get(id)??0)>5000));
      if(!need.length)return;
      // Marked as sent at request time, so a guest's own request arriving a moment later does not trigger a second map.
      for(const id of need){terrainSent.current.set(id,Date.now());resync.current.delete(id);}
      worker.postMessage({kind:'keyframe',terrain:true});
    },1000);
    return()=>clearInterval(timer);
  },[room?.id,host,!!loading]);
  useEffect(()=>{
    if(!host)return;
    simulation.current?.postMessage({kind:'play',playing:room?.status==='playing',speed:rules.speed});
  },[host,room?.status,rules.speed,!!loading]);
  const playingNow=room?.status==='playing', myCountry=me?.country_id??null, worldReady=!!world.current&&!loading;
  // Spectators without a country watch through the largest living country; the host ignores their orders.
  const [watchId,setWatchId]=useState<number|null>(null), [deathSeen,setDeathSeen]=useState<number|null>(null);
  const viewId=myCountry??watchId;
  const playerIds=playingNow?players.flatMap(p=>p.country_id===null?[]:[p.country_id]).sort((a,b)=>a-b).join(','):'';
  useEffect(()=>{if(!host||!playingNow||loading||!world.current)return;simulation.current?.postMessage({kind:'players',ids:playerIds?playerIds.split(',').map(Number):[]});},[host,playerIds,!!loading]);
  const sessionApi=useRef({send:(_:Action)=>{},leave:()=>{},openHub:()=>{}});
  useEffect(()=>{
    if(!playingNow||viewId===null||!world.current||!worldReady){onSession(null);return;}
    const api=sessionApi.current;
    onSession({world:world.current,me:viewId,host,code:room?.code??'',playerCount:players.length,revision:getRevision,fullRevision:getFullRevision,send:a=>api.send(a),leave:()=>api.leave(),openHub:()=>api.openHub(),syncStats:getSyncStats});
  },[playingNow,viewId,worldReady,host,room?.code,players.length,onSession,getRevision,getFullRevision,getSyncStats]);
  useEffect(()=>()=>onSession(null),[onSession]);
  // Heartbeat lets the database tell who is still online, so a vanished host can be replaced.
  useEffect(()=>{
    if(!room?.code||!user)return;
    const roomCode=room.code;
    const ping=()=>void supabase.rpc('game_lobby',{action:'ping',room_code:roomCode}).then(()=>{});
    ping();const timer=setInterval(ping,5000);return()=>clearInterval(timer);
  },[room?.code,user]);
  const hostLostAt=useRef(0);
  useEffect(()=>{
    if(!playingNow||host||!room)return;
    const roomCode=room.code, hostId=room.host_id;hostLostAt.current=0;
    const timer=setInterval(()=>{
      if(connectedRef.current.has(hostId)){hostLostAt.current=0;return;}
      if(!hostLostAt.current){hostLostAt.current=Date.now();return;}
      if(Date.now()-hostLostAt.current<8000)return;
      void supabase.rpc('game_lobby',{action:'claim_host',room_code:roomCode}).then(({error})=>{if(!error)void supabase.from('game_rooms').select('*').eq('code',roomCode).single().then(({data})=>{if(data)setRoom(data);});});
    },3000);
    return()=>clearInterval(timer);
  },[playingNow,host,room?.code,room?.host_id]);
  const connectedRef=useRef(connected);connectedRef.current=connected;
  const lastHost=useRef<string|null>(null);
  useEffect(()=>{
    const id=room?.host_id??null;
    if(lastHost.current&&id&&lastHost.current!==id&&playingNow){const n=players.find(p=>p.user_id===id)?.name??'Another player';toast(id===user?'The host left — you are now hosting the game':`The host left — ${n} is now hosting`);}
    lastHost.current=id;
  },[room?.host_id]);
  const say=()=>{const text=draft.trim().slice(0,200);if(!text)return;setDraft('');
    if(text.startsWith('/')){
      const command=normalizeDevInput(text), local=localDevCommand(command,world.current);
      if(local?.clear){setChat([]);return;}
      setChat(c=>[...c.slice(-49),{from:'You',text:command}]);
      const def=findDevCommand(command.slice(1).split(/\s+/)[0]??'');
      const reply=local?.text??(!def?'Unknown command. Try /help.':def.soloOnly?`${def.usage} is solo-only in a shared match.`:!playingNow?'Start the match before using world commands.':myCountry===null?'Choose a country before issuing orders.':!simulation.current||(!host&&!connected.has(room?.host_id??''))?'Waiting for the host connection.':null);
      if(reply!==null){setChat(c=>[...c.slice(-49),{from:'System',text:reply}]);return;}
      send({type:'tools',command});return;
    }
    if(host){const from=me?.name??'Host';setChat(c=>[...c.slice(-49),{from,text}]);for(const p of peers.current.values())p.send({kind:'chat-msg',from,text});}else peers.current.get(room?.host_id??'')?.send({kind:'chat',text});};
  const send=(action:Action)=>{if(me?.country_id===null||me?.country_id===undefined)return;if(host&&world.current){simulation.current?.postMessage({kind:'action',countryId:me.country_id,action});}else peers.current.get(room?.host_id??'')?.send({kind:'action',action});};
  const click=(cell:number)=>{const s=world.current;if(!s)return;setSelected(cell);if(room?.status!=='playing')return;if(mode==='missile'){send({type:'missile',cell,share});setMode('attack');return;}const id=s.owner[cell];if(id!==undefined&&id>=0)setCountryOpen(id);};
  const leave=()=>void run(async()=>{if(room)await lobby('leave');onClose();});
  sessionApi.current={send,leave,openHub:()=>setChatOpen(true)};
  const copyCode=async()=>{if(!room)return;try{await navigator.clipboard.writeText(room.code);toast(`Room code ${room.code} copied`);}catch{toast.error('Could not copy room code');}};
  const playing=room?.status==='playing';
  const activeWorld=world.current;
  const own=me?.country_id===null||me?.country_id===undefined?undefined:activeWorld?.empires[me.country_id];
  const countries=(activeWorld?.empires??[]).filter(e=>e.alive&&e.cells>0&&!players.some(p=>p.user_id!==user&&p.country_id===e.id)).map(e=>({value:e.id,label:e.name}));
  const target=countryOpen===null?undefined:activeWorld?.empires[countryOpen];
  const date=new Date(`${scenario.startDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate()+(activeWorld?.tick??0));
  const dateLabel=Number.isNaN(date.getTime())?`Day ${activeWorld?.tick??0}`:date.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const invite=()=>void run(async()=>{if(!room)return;const url=new URL(window.location.href);url.searchParams.set('room',room.code);await navigator.clipboard.writeText(url.toString());toast('Invite link copied');});
  const setRule=(next:Partial<HostRules>)=>void run(()=>lobby('rules',undefined,false,JSON.stringify({...rules,...next})));
  const start=()=>void run(async()=>{if(!world.current)return;const ids=players.flatMap(p=>p.country_id===null?[]:[p.country_id]);startWorld(world.current,ids,rules);simulation.current?.postMessage({kind:'start',ids,rules});await lobby('start');setRevision(v=>v+1);});
  return <div className={playing?"contents":"absolute inset-0 z-40 bg-background text-foreground"}>
    <Toaster position="top-center" />
    {room&&room.status!=='closed'&&!playing&&<MultiplayerMap display={display} getGame={getWorld} getRevision={getRevision} players={players} onCell={click}/>}
    {playing?null:<section className="absolute inset-x-2 top-2 mx-auto flex max-h-[calc(100dvh-1rem)] max-w-lg flex-col overflow-y-auto rounded-lg border border-border bg-background/95 backdrop-blur-sm sm:top-6">
      <header className="flex items-center justify-between gap-2 border-b border-border p-3"><h2 className="flex items-center gap-2 font-semibold"><Users className="size-5 text-primary"/>LANDGRAB · Multiplayer</h2><Button size="icon" variant="ghost" title="Leave multiplayer" aria-label="Leave multiplayer" disabled={busy} onClick={leave}><LogOut/></Button></header>
      {error&&<p role="alert" className="break-words px-3 py-2 text-sm text-destructive">{error}</p>}
      {!user?<p className="p-5 text-sm text-muted-foreground">{error||'Connecting…'}</p>:!room?<div className="flex flex-col gap-4 p-5">
        <label className="space-y-1 text-sm">Player name<Input aria-label="Player name" maxLength={24} value={name} onChange={e=>setName(e.target.value)}/></label>
        <label className="space-y-1 text-sm">Maps<ChoiceSelect label="Multiplayer scenario" value={scenarioId} options={[...scenarios.map(s=>({value:s.id,label:s.name})),...maps.map(m=>({value:`custom:${m.id}`,label:`★ ${m.name}`}))]} onChange={setScenarioId} className="w-full"/></label>
        <Button disabled={busy} onClick={()=>void run(()=>lobby('create'))}><Plus/>Create room</Button><div className="border-t border-border"/>
        <label className="space-y-1 text-sm">Room code<Input aria-label="Room code" value={code} maxLength={10} onChange={e=>setCode(e.target.value.toUpperCase())}/></label><Button variant="outline" disabled={busy||!code.trim()} onClick={()=>void run(()=>lobby('join'))}><Users/>Join room</Button>
      </div>:room.status==='closed'?<div className="p-5 text-center"><h3 className="mb-3 text-lg">The host closed this room</h3><Button onClick={onClose}>Return to game</Button></div>:<div className="space-y-3 p-3">
        <div className="flex min-w-0 items-center justify-between gap-2"><span className="truncate text-sm">{scenario.name}</span><Button size="sm" variant="outline" aria-label="Copy room code" title="Copy room code" onClick={()=>void copyCode()}><span className="font-mono">{room.code}</span><Copy/></Button></div>
        <ul className="grid max-h-64 grid-cols-1 gap-x-3 overflow-y-auto sm:grid-cols-2">{players.map(p=><li key={p.user_id} className="flex min-w-0 items-center justify-between gap-2 py-2 text-sm"><div className="min-w-0"><div className="truncate font-medium">{p.name}{p.user_id===user?' (you)':''}</div><div className="truncate text-xs text-muted-foreground">{p.country_id===null?'Choosing country':activeWorld?.empires[p.country_id]?.name??'Loading country'}</div></div><span className="shrink-0 text-xs text-muted-foreground">{p.user_id!==user&&!connected.has(p.user_id)?'Connecting':p.ready?'Ready ✓':'Not ready'}</span></li>)}</ul>
        <ChoiceSelect label="Your country" value={me?.country_id??-1} placeholder="Choose country" options={countries} onChange={id=>void run(()=>lobby('select',id,false))} disabled={busy||!activeWorld} className="w-full"/>
        <fieldset className="space-y-1.5 rounded-md border border-border p-2 text-sm"><legend className="px-1 text-xs text-muted-foreground">Game settings{host?'':' (set by host)'}</legend>
          <label className="flex items-center justify-between gap-2">Starting troops<ChoiceSelect label="Starting troops" size="sm" className="w-24" disabled={!host||busy} value={rules.troops} onChange={v=>setRule({troops:v})} options={TROOP_CHOICES.map(v=>({value:v,label:`${v}×`}))}/></label>
          <label className="flex items-center justify-between gap-2">Game speed<ChoiceSelect label="Game speed" size="sm" className="w-24" disabled={!host||busy} value={rules.speed} onChange={v=>setRule({speed:v})} options={SPEED_CHOICES.map(v=>({value:v,label:`${v}×`}))}/></label>
          <label className="flex items-center justify-between gap-2">Combat<ChoiceSelect label="Combat" size="sm" className="w-24" disabled={!host||busy} value={rules.combat} onChange={v=>setRule({combat:v})} options={[{value:'tokens' as const,label:'Tokens'},{value:'fronts' as const,label:'Fronts'}]}/></label>
          {([['rebellions','Rebellions'],['chaos','Chaos mode'],['globe','Globe view'],['missiles','Missiles & SAMs']] as const).map(([k,l])=><label key={k} className="flex items-center justify-between gap-2">{l}<Switch aria-label={l} checked={rules[k]} disabled={!host||busy} onCheckedChange={v=>setRule({[k]:v})}/></label>)}
          <p className="text-xs text-muted-foreground">Map display settings stay personal — change them anytime from the in-game menu.</p></fieldset>
        <div className="flex flex-wrap gap-2"><Button className="flex-1" disabled={busy||me?.country_id===null||me?.country_id===undefined} variant={me?.ready?'default':'outline'} onClick={()=>void run(()=>lobby('select',me?.country_id??undefined,!me?.ready))}>{me?.ready?'Ready ✓':'Ready'}</Button>{host&&<Button className="flex-1" disabled={busy||!canStart(players)||connected.size!==players.length-1||!activeWorld} onClick={start}><Play/>Start</Button>}<Button size="icon" variant="outline" title="Copy invite link" aria-label="Copy invite link" onClick={invite}><Copy/></Button><Button size="icon" variant="outline" title="Chat" aria-label="Chat" onClick={()=>setChatOpen(true)}><MessageCircle/></Button></div>
        {loading&&<p role="status" className="break-words text-sm text-muted-foreground">{loading}</p>}
      </div>}
    </section>}
    {playing&&(()=>{
      const dead=!!own&&(!own.alive||own.cells<=0)&&deathSeen!==myCountry;
      if(!(myCountry===null&&watchId===null)&&!dead)return null;
      const live=countries.filter(c=>c.value!==myCountry);
      const watch=()=>{if(dead){setDeathSeen(myCountry);return;}const big=[...(activeWorld?.empires??[])].filter(e=>e.alive&&e.cells>0).sort((a,b)=>b.cells-a.cells)[0];if(big)setWatchId(big.id);};
      return <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/80 p-3 backdrop-blur-sm"><section role="dialog" aria-label="Choose how to play" className="flex max-h-[85dvh] w-full max-w-sm flex-col gap-3 rounded-lg border border-border bg-background p-4">
        <h2 className="text-lg font-semibold">{dead?`${own?.name??'Your country'} has fallen`:'Join the match'}</h2>
        <p className="text-sm text-muted-foreground">{dead?'Take over another country or keep watching.':'Pick a country to control, or watch the match.'}</p>
        {!activeWorld?<p role="status" className="text-sm text-muted-foreground">Loading match…</p>:<ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">{live.map(c=>{const e=activeWorld.empires[c.value];return <li key={c.value}><Button variant="outline" className="w-full justify-start" disabled={busy} onClick={()=>void run(async()=>{setWatchId(null);setDeathSeen(null);await lobby('select',c.value,true);})}>{e&&<CountryFlag flag={countryFlag(activeWorld,e)} empire={e}/>}<span className="truncate">{c.label}</span></Button></li>;})}{live.length===0&&<li className="text-sm text-muted-foreground">No free countries left</li>}</ul>}
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex gap-2"><Button className="flex-1" variant="secondary" disabled={!activeWorld} onClick={watch}>Spectate</Button><Button variant="ghost" onClick={leave}><LogOut/>Leave</Button></div>
      </section></div>;})()}
    <Dialog open={chatOpen} onOpenChange={setChatOpen}><DialogContent className="max-h-[85dvh] w-[calc(100%_-_1rem)] rounded-lg"><DialogHeader><DialogTitle>Multiplayer</DialogTitle><DialogDescription>Room {room?.code} · {players.length}/10 players · {scenario.name}</DialogDescription></DialogHeader><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={()=>void copyCode()}><Copy/>Room {room?.code}</Button><Button size="sm" variant="outline" onClick={invite}><Users/>Copy invite</Button>{playing&&<Button size="sm" variant={showSync?'default':'outline'} onClick={()=>setShowSync(v=>!v)}>Sync info</Button>}{playing&&<Button size="sm" variant="outline" disabled={busy} onClick={leave}><LogOut/>Leave game</Button>}</div>{playing&&showSync&&(()=>{const s=syncStats.current;return <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-md border border-border bg-muted/40 p-2 font-mono text-xs"><dt className="text-muted-foreground">Status</dt><dd className="text-right capitalize">{s.status} ({s.role})</dd><dt className="text-muted-foreground">Server tick</dt><dd className="text-right">{s.serverTick}</dd><dt className="text-muted-foreground">Client tick</dt><dd className="text-right">{s.clientTick}</dd><dt className="text-muted-foreground">Ticks behind</dt><dd className="text-right">{s.ticksBehind}</dd><dt className="text-muted-foreground">Time offset</dt><dd className="text-right">{s.timeOffsetMs} ms</dd><dt className="text-muted-foreground">Packets</dt><dd className="text-right">{s.packetsReceived} · {s.gameSpeed}×</dd></dl>;})()}<ul className="divide-y divide-border">{players.map(p=>{const e=p.country_id===null?undefined:activeWorld?.empires[p.country_id];return <li key={p.user_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-1.5 text-sm"><span className="min-w-0 truncate"><b>{p.name}</b>{p.user_id===user?' (you)':''} · {e?.name??'—'}</span><span className="text-xs text-muted-foreground">{p.user_id===room?.host_id?'Host · ':''}{p.user_id!==user&&(host||p.user_id===room?.host_id)&&!connected.has(p.user_id)?'Connecting · ':''}{e?(e.alive?`${e.cells} land`:'Defeated'):''}</span></li>;})}</ul>
      <div role="log" aria-live="polite" className="max-h-[40dvh] min-h-24 space-y-2 overflow-y-auto whitespace-pre-wrap break-words text-sm">{chat.length===0?<p className="text-muted-foreground">No messages yet</p>:chat.map((m,i)=><p key={i}><b>{m.from}:</b> {m.text}</p>)}</div><form className="flex min-w-0 gap-2" onSubmit={e=>{e.preventDefault();say();}}><Input aria-label="Chat message" placeholder="Message" maxLength={200} value={draft} onChange={e=>setDraft(e.target.value)} className="min-w-0"/><Button size="icon" type="submit" title="Send message" aria-label="Send message" disabled={!draft.trim()}><Send/></Button></form>
    </DialogContent></Dialog>
  </div>;
}

function MultiplayerMap({display,getGame,getRevision,players,onCell}:{display:DisplaySettings;getGame:()=>GameState|null;getRevision:()=>number;players:Member[];onCell:(cell:number)=>void}) {
  const game=getGame();
  const wrap=useRef<HTMLDivElement>(null), map=useRef<HTMLCanvasElement>(null), labels=useRef<HTMLCanvasElement>(null), overlay=useRef<HTMLCanvasElement>(null);
  const view=useRef<View>({scale:1,ox:0,oy:0}), terrain=useRef<Terrain|null>(null), base=useRef<Uint8ClampedArray>(new Uint8ClampedArray()), rivers=useRef<Uint8Array>(new Uint8Array()), live=useRef(new Map<number,LiveLabel>());
  const offscreen=useRef<HTMLCanvasElement|null>(null),image=useRef<ImageData|null>(null),composed=useRef(-1),dirty=useRef(true);
  const current=useRef({players,display});if(current.current.display!==display)composed.current=-1;current.current={players,display};
  const drag=useRef<{x:number;y:number;ox:number;oy:number;moved:boolean}|null>(null);
  const fit=useCallback(()=>{const g=getGame(),el=wrap.current;if(!g||!el)return;const w=el.clientWidth,h=el.clientHeight,scale=Math.min(w/g.t.w,h/g.t.h);view.current={scale,ox:(w-g.t.w*scale)/2,oy:(h-g.t.h*scale)/2};dirty.current=true;},[getGame]);
  useEffect(()=>{
    const el=wrap.current;if(!el)return;
    let frame=0,stopped=false,lastLabels=-Infinity,lastOverlay=-Infinity,labelRevision=-1,settle=0,lastRoster:Member[]=[];
    // Label geometry scans the whole grid: run it in the background worker, as normal play does.
    let labelWorker:SimWorker|null=null,labelGame:GameState|null=null,pendingLabels:ReturnType<typeof computeLabels>|null=null;
    const observer=new ResizeObserver(()=>{dirty.current=true;});observer.observe(el);
    const paint=(now:number)=>{
      if(stopped)return;
      frame=requestAnimationFrame(paint);
      const g=getGame(),mapCanvas=map.current,labelCanvas=labels.current,overCanvas=overlay.current;
      if(!g||!mapCanvas||!labelCanvas||!overCanvas)return;
      const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;
      if(labelGame!==g){labelWorker?.dispose();labelGame=g;pendingLabels=null;labelWorker=attachSimWorker(g,(next)=>{pendingLabels=next;});}
      if(terrain.current!==g.t){terrain.current=g.t;base.current=buildBase(g.t,'dark');rivers.current=riverPaint(g.t);live.current.clear();composed.current=-1;lastLabels=-Infinity;fit();}
      let off=offscreen.current;
      if(!off||off.width!==g.t.w||off.height!==g.t.h){off=document.createElement('canvas');off.width=g.t.w;off.height=g.t.h;offscreen.current=off;image.current=null;composed.current=-1;}
      const ctx=off.getContext('2d');if(!ctx)return;
      if(lastRoster!==current.current.players){lastRoster=current.current.players;dirty.current=true;}
      const revision=getRevision();
      if(composed.current!==revision){
        if(!image.current)image.current=ctx.createImageData(off.width,off.height);
        compose(g,base.current,rivers.current,image.current,'dark','national',undefined,current.current.display);ctx.putImageData(image.current,0,0);composed.current=revision;dirty.current=true;settle=20;
      }
      const dpr=Math.min(2,window.devicePixelRatio||1),cw=Math.round(w*dpr),ch=Math.round(h*dpr);
      for(const c of [mapCanvas,labelCanvas,overCanvas])if(c.width!==cw||c.height!==ch){c.width=cw;c.height=ch;dirty.current=true;}
      if(!dirty.current&&settle===0&&g.phase!=='play')return;
      const cameraDirty=dirty.current,paintLabels=dirty.current||settle>0;
      if(settle>0)settle--;
      if(dirty.current){
        const output=mapCanvas.getContext('2d');if(output){output.setTransform(dpr,0,0,dpr,0,0);output.clearRect(0,0,w,h);output.imageSmoothingEnabled=view.current.scale<1;output.drawImage(off,view.current.ox,view.current.oy,off.width*view.current.scale,off.height*view.current.scale);}
        dirty.current=false;
      }
      const flag=(id:number)=>{const e=g.empires[id];if(!e)return null;const f=countryFlag(g,e);return f.src?[f.src,...(f.fallbacks??[])]:null;};
      // Full-grid geometry is coalesced; camera movement never scans the world.
      if(labelRevision!==revision&&now-lastLabels>=1000){
        if(!labelWorker||!labelWorker.requestLabels(null))pendingLabels=computeLabels(g);
        labelRevision=revision;lastLabels=now;
      }
      stepLabels(live.current,pendingLabels);pendingLabels=null;
      const labelContext=labelCanvas.getContext('2d'),overContext=overCanvas.getContext('2d');
      if(labelContext&&paintLabels){labelContext.setTransform(dpr,0,0,dpr,0,0);labelContext.clearRect(0,0,w,h);drawLabels(labelContext,live.current,view.current,dpr,'dark',flag,()=>{dirty.current=true;},false,(id,name)=>playerLabel(name,id,current.current.players));}
      if(overContext&&(cameraDirty||now-lastOverlay>=33)){lastOverlay=now;overContext.setTransform(dpr,0,0,dpr,0,0);overContext.clearRect(0,0,w,h);drawOverlay(overContext,g,view.current,dpr,{route:null,port:-1,selected:null,layers:current.current.display},now,'dark',flag);}
    };
    frame=requestAnimationFrame(paint);
    return()=>{stopped=true;cancelAnimationFrame(frame);observer.disconnect();labelWorker?.dispose();};
  },[getGame,getRevision,fit]);
  const pts=useRef(new Map<number,{x:number;y:number}>()),pinch=useRef<{d:number;s:number}|null>(null);
  const zoomAt=(factor:number,cx:number,cy:number)=>{const v=view.current,s=Math.min(20,Math.max(0.05,v.scale*factor));v.ox=cx-(cx-v.ox)*s/v.scale;v.oy=cy-(cy-v.oy)*s/v.scale;v.scale=s;dirty.current=true;};
  return <div ref={wrap} className="absolute inset-0 overflow-hidden bg-muted" onWheel={e=>{const r=e.currentTarget.getBoundingClientRect();zoomAt(e.deltaY<0?1.15:1/1.15,e.clientX-r.left,e.clientY-r.top);}}>
    {!game&&<div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">Waiting for host map…</div>}
    <canvas ref={map} className="absolute inset-0 h-full w-full touch-none" aria-label="Multiplayer world map" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);pts.current.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pts.current.size===2){const [p1,p2]=[...pts.current.values()];pinch.current={d:Math.hypot(p1.x-p2.x,p1.y-p2.y),s:view.current.scale};drag.current=null;return;}drag.current={x:e.clientX,y:e.clientY,ox:view.current.ox,oy:view.current.oy,moved:false};}} onPointerMove={e=>{if(pts.current.has(e.pointerId))pts.current.set(e.pointerId,{x:e.clientX,y:e.clientY});const pc=pinch.current;if(pc&&pts.current.size===2){const [p1,p2]=[...pts.current.values()];const r=e.currentTarget.getBoundingClientRect();zoomAt(pc.s*Math.hypot(p1.x-p2.x,p1.y-p2.y)/pc.d/view.current.scale,(p1.x+p2.x)/2-r.left,(p1.y+p2.y)/2-r.top);return;}const d=drag.current;if(!d)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(Math.hypot(dx,dy)>5)d.moved=true;if(d.moved){view.current.ox=d.ox+dx;view.current.oy=d.oy+dy;dirty.current=true;}}} onPointerUp={e=>{pts.current.delete(e.pointerId);if(pinch.current){if(pts.current.size<2)pinch.current=null;drag.current=null;return;}const d=drag.current;drag.current=null;const g=getGame();if(!g||!d||d.moved)return;const r=e.currentTarget.getBoundingClientRect(),v=view.current,x=Math.floor((e.clientX-r.left-v.ox)/v.scale),y=Math.floor((e.clientY-r.top-v.oy)/v.scale);if(x>=0&&y>=0&&x<g.t.w&&y<g.t.h)onCell(y*g.t.w+x);}} onPointerCancel={e=>{pts.current.delete(e.pointerId);pinch.current=null;drag.current=null;}}/>
    <canvas ref={labels} className="pointer-events-none absolute inset-0 h-full w-full"/><canvas ref={overlay} className="pointer-events-none absolute inset-0 h-full w-full"/>
    
  </div>;
}
