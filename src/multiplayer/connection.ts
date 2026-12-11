import { supabase } from '@/integrations/supabase/client';
export type BinaryPacketKind = 'keyframe' | 'delta';
export interface Peer { send(value: unknown): void; sendEncoded(bytes: Uint8Array, kind?: BinaryPacketKind): void; close(): void; }
const ORDER_RETRY_MS = 350, ORDER_TRIES = 6;
// Paired WebSocket broadcast channel: compact binary deltas and chunked keyframes from the host, acknowledged orders from guests.
export async function connectPeer(room:string,me:string,other:string,initiator:boolean,receive:(value:unknown)=>void,status:(connected:boolean)=>void):Promise<Peer>{
 let closed=false,seq=0;const buffers=new Map<string,Map<number,Uint8Array>>();const seen=new Set<string>();
 const pending=new Map<string,{value:unknown;sent:number;tries:number}>();
 const pair=[me,other].sort().join('-');
 const channel=supabase.channel(`game-world-${room}-${pair}`,{config:{broadcast:{ack:false,self:false}}});
 // Direct WebRTC DataChannel (signaled over this broadcast channel); everything falls back to broadcast while it is not open.
 let pc:RTCPeerConnection|null=null,dc:RTCDataChannel|null=null;const rtcOk=typeof RTCPeerConnection!=='undefined';
 const dcOpen=()=>!!dc&&dc.readyState==='open';
 const dcBufs=new Map<number,{kind:BinaryPacketKind;total:number;parts:Map<number,Uint8Array>}>();
 const signal=(data:unknown)=>{void channel.send({type:'broadcast',event:'rtc',payload:{from:me,to:other,data}});};
 const takeOrder=(id:unknown,value:unknown,ack:(id:string)=>void)=>{
  if(typeof id==='string')ack(id);
  if(typeof id==='string'){if(seen.has(id))return;seen.add(id);if(seen.size>1000){const first=seen.values().next().value;if(first)seen.delete(first);}}
  receive(value);
 };
 const onDc=(ev:MessageEvent)=>{
  if(closed)return;
  if(typeof ev.data==='string'){let m:{t?:string;id?:unknown;value?:unknown};try{m=JSON.parse(ev.data);}catch{return;}
   if(initiator&&m.t==='o')takeOrder(m.id,m.value,id=>{if(dcOpen())dc!.send(JSON.stringify({t:'a',id}));});
   else if(!initiator&&m.t==='a'&&typeof m.id==='string')pending.delete(m.id);
   else if(!initiator&&m.t==='v')receive(m.value);
   return;}
  if(initiator||!(ev.data instanceof ArrayBuffer)||ev.data.byteLength<9)return;
  const v=new DataView(ev.data),kind:BinaryPacketKind=v.getUint8(0)===1?'delta':'keyframe',id=v.getUint32(1),index=v.getUint16(5),total=v.getUint16(7);
  if(total<1||index>=total||total>2000)return;
  let b=dcBufs.get(id);if(!b){b={kind,total,parts:new Map()};dcBufs.set(id,b);if(dcBufs.size>6)dcBufs.delete(dcBufs.keys().next().value as number);}
  b.parts.set(index,new Uint8Array(ev.data,9));
  if(b.parts.size===b.total){dcBufs.delete(id);const size=[...b.parts.values()].reduce((n,c)=>n+c.length,0);if(size>16000000)return;const bytes=new Uint8Array(size);let off=0;for(let i=0;i<b.total;i++){const c=b.parts.get(i);if(!c)return;bytes.set(c,off);off+=c.length;}receive({kind:b.kind,bytes});}
 };
 const setupDc=(c:RTCDataChannel)=>{dc=c;c.binaryType='arraybuffer';c.onmessage=onDc;c.onopen=()=>{if(!initiator)for(const [id,p] of pending){c.send(JSON.stringify({t:'o',id,value:p.value}));p.sent=Date.now();}};};
 const newPc=()=>{pc?.close();dc=null;const c=new RTCPeerConnection({iceServers:[{urls:['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302']}]});pc=c;
  c.onicecandidate=e=>{if(e.candidate&&pc===c)signal({ice:e.candidate.toJSON()});};
  c.ondatachannel=e=>{if(pc===c)setupDc(e.channel);};
  return c;};
 const startRtc=async()=>{if(!rtcOk||closed)return;try{const c=newPc();setupDc(c.createDataChannel('game',{ordered:true}));const offer=await c.createOffer();await c.setLocalDescription(offer);if(pc===c)signal({sdp:c.localDescription?.toJSON()});}catch{/* broadcast fallback */}};
 const onSignal=async(data:{hello?:boolean;sdp?:RTCSessionDescriptionInit;ice?:RTCIceCandidateInit})=>{if(!rtcOk||closed||!data)return;try{
  if(initiator&&data.hello){await startRtc();return;}
  if(data.sdp?.type==='offer'&&!initiator){const c=newPc();await c.setRemoteDescription(data.sdp);const ans=await c.createAnswer();await c.setLocalDescription(ans);signal({sdp:c.localDescription?.toJSON()});return;}
  if(data.sdp?.type==='answer'&&initiator&&pc){await pc.setRemoteDescription(data.sdp);return;}
  if(data.ice&&pc)await pc.addIceCandidate(data.ice);
 }catch{/* broadcast fallback */}};
 const sendOrder=(id:string,value:unknown)=>{if(dcOpen()){dc!.send(JSON.stringify({t:'o',id,value}));return;}void channel.send({type:'broadcast',event:'order',payload:{from:me,to:other,id,value}});};
 channel.on('broadcast',{event:'world'},({payload})=>{
  if(initiator||payload.to!==me)return;
  if(closed)return;
  if(payload.kind!=='chunk'){receive(payload.value);return;}
  if(!Number.isInteger(payload.total)||payload.total<1||payload.total>334||!Number.isInteger(payload.index)||payload.index<0||payload.index>=payload.total||typeof payload.data!=='string'||payload.data.length>64000)return;
  // Keep several messages in flight: a large map must not be wiped by the next small snapshot.
  let chunks=buffers.get(payload.seq);if(!chunks){chunks=new Map();buffers.set(payload.seq,chunks);if(buffers.size>6)buffers.delete(buffers.keys().next().value as string);}
  let text:string;try{text=atob(payload.data);}catch{return;}chunks.set(payload.index,Uint8Array.from(text,c=>c.charCodeAt(0)));
  if(chunks.size===payload.total){buffers.delete(payload.seq);const size=[...chunks.values()].reduce((n,c)=>n+c.length,0);if(size>16000000)return;const bytes=new Uint8Array(size);let offset=0;for(let i=0;i<payload.total;i++){const c=chunks.get(i);if(!c)return;bytes.set(c,offset);offset+=c.length;}
   receive({kind:payload.packetKind==='delta'?'delta':'keyframe',bytes});}
 }).on('broadcast',{event:'order'},({payload})=>{
  if(!initiator||closed||payload.to!==me||payload.from!==other)return;
  // Always confirm, even duplicates: the guest keeps resending until it hears back.
  takeOrder(payload.id,payload.value,id=>{void channel.send({type:'broadcast',event:'ack',payload:{from:me,to:other,id}});});
 }).on('broadcast',{event:'rtc'},({payload})=>{
  if(closed||payload.to!==me||payload.from!==other)return;void onSignal(payload.data);
 }).on('broadcast',{event:'ack'},({payload})=>{
  if(initiator||closed||payload.to!==me||payload.from!==other||typeof payload.id!=='string')return;
  pending.delete(payload.id);
 });
 channel.subscribe(s=>{if(s==='SUBSCRIBED'){status(true);if(!initiator&&!dcOpen())signal({hello:true});for(const [id,p] of pending){sendOrder(id,p.value);p.sent=Date.now();}}if(s==='CHANNEL_ERROR'||s==='TIMED_OUT')status(false);});
 // Unconfirmed orders are resent so a dropped message never silently loses a decision.
 const retry=initiator?undefined:setInterval(()=>{const now=Date.now();for(const [id,p] of pending){if(now-p.sent<ORDER_RETRY_MS)continue;if(p.tries>=ORDER_TRIES){pending.delete(id);continue;}p.tries++;p.sent=now;sendOrder(id,p.value);}},100);
 const sendEncoded=(bytes:Uint8Array,packetKind:BinaryPacketKind='keyframe')=>{
 if(closed||!initiator)return;
 if(dcOpen()){const n=++seq>>>0,CH=16000,total=Math.max(1,Math.ceil(bytes.length/CH));for(let i=0;i<total;i++){const part=bytes.subarray(i*CH,(i+1)*CH),buf=new Uint8Array(9+part.length),v=new DataView(buf.buffer);v.setUint8(0,packetKind==='delta'?1:0);v.setUint32(1,n);v.setUint16(5,i);v.setUint16(7,total);buf.set(part,9);dc!.send(buf);}return;}
 const id=`${me}-${++seq}`,total=Math.ceil(bytes.length/48000);
 for(let i=0;i<total;i++){const part=bytes.subarray(i*48000,(i+1)*48000);let str='';for(let k=0;k<part.length;k+=8192)str+=String.fromCharCode(...part.subarray(k,k+8192));void channel.send({type:'broadcast',event:'world',payload:{to:other,kind:'chunk',packetKind,seq:id,index:i,total,data:btoa(str)}});}
 };
 return {send(value){if(closed)return;if(!initiator){const id=`${me}-${Date.now().toString(36)}-${++seq}`;pending.set(id,{value,sent:Date.now(),tries:1});sendOrder(id,value);return;}
 if(dcOpen()){dc!.send(JSON.stringify({t:'v',value}));return;}
 void channel.send({type:'broadcast',event:'world',payload:{to:other,value}});
 },sendEncoded,close(){closed=true;if(retry)clearInterval(retry);pending.clear();pc?.close();pc=null;dc=null;void supabase.removeChannel(channel);}};
}
