import rules from './rules.js';
const {createState,applyAction,PER_PLAYER}=rules;
const TTL=24*3600*1000;
const origin="https://xin23106.github.io";
export default {
  async fetch(req,env){
    const url=new URL(req.url);
    if(url.pathname==="/health") return Response.json({service:"grid-battle",version:1},{headers:{"Access-Control-Allow-Origin":origin,"Cache-Control":"no-store"}});
    if(req.headers.get("Origin")!==origin) return new Response("Forbidden",{status:403});
    if(req.headers.get("Upgrade")?.toLowerCase()!=="websocket" || !/^\/[A-Z2-9]{8}$/.test(url.pathname))return new Response("Room required",{status:400});
    return env.ROOMS.get(env.ROOMS.idFromName(url.pathname)).fetch(req);
  }
};
function view(s,p){
  const {_undo,...rest}=s;
  const v=structuredClone(rest), other=3-p;
  v.canUndo=s.phase==="battle"&&s.currentPlayer===p&&!s.undoLocked&&!!_undo?.length;
  v.placementDone={1:s.placed[1].length>=PER_PLAYER,2:s.placed[2].length>=PER_PLAYER};
  v.toPlace=PER_PLAYER-s.placed[p].length;
  for(const k of ["pools","cardSlots","wildcards"])v[k]={[p]:s[k][p]};
  v.talisman[other]=null;
  if(v.sceneState?.bonusTalismans) v.sceneState.bonusTalismans[other]=[];
  if(v.divineOffer?.player!==p)v.divineOffer=null;
  v.talismanChoicePending=s.phase==="battle"&&!!s.talismanChoice;
  if(v.talismanChoice?.player!==p||s.phase!=="battle")v.talismanChoice=null;
  v.log=v.log.filter(e=>(!e.only||e.only===p)&&!(e.text.includes("使用选将卡")&&!e.text.includes("玩家"+p)));
  if(s.phase==="placement") v.placed[other]=[];
  for(const row of v.board)row.forEach((u,i)=>{
    if(u?.player===other&&(s.phase==="placement"||u.stealth?.turns>0))row[i]=null;
  });
  return v;
}
const send=(ws,o)=>{try{ws.send(JSON.stringify(o))}catch{}};
export class BattleRoom{
  constructor(ctx){this.ctx=ctx}
  fetch(req){
    if(this.ctx.getWebSockets().length>=10)return new Response("Busy",{status:429});
    const [client,socket]=Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(socket);
    socket.serializeAttachment({code:new URL(req.url).pathname.slice(1)});
    return new Response(null,{status:101,webSocket:client});
  }
  peers(){return this.ctx.getWebSockets().filter(w=>w.readyState===1&&w.deserializeAttachment()?.player)}
  broadcast(room,type){
    const peers=this.peers();
    for(const ws of peers){
      const {player}=ws.deserializeAttachment();
      send(ws,{type,players:peers.length,ready:room.ready,code:room.code,player,state:type==="peer"?undefined:view(room.state,player)});
    }
  }
  async webSocketMessage(ws,raw){
    const fail=(message,terminal=false)=>send(ws,{type:"error",message,terminal});
    if(typeof raw!=="string"||raw.length>4096)return fail("消息过长");
    let m;try{m=JSON.parse(raw)}catch{return fail("消息格式错误")}
    if(!m||typeof m.type!=="string")return fail("消息格式错误");
    const {code,player}=ws.deserializeAttachment();
    const store=this.ctx.storage;
    let room=await store.get("room");
    if(room&&room.expiry<=Date.now())return fail("房间已过期，请重新创建",true);
    if(!player){
      if(!["create","join","resume"].includes(m.type))return fail("请先加入房间",true);
      if(m.type==="create"){
        if(room)return fail("房间号重复，请重新创建",true);
        room={code,state:createState(),tokens:{},ready:{1:false,2:false}};
      }
      if(!room)return fail("房间不存在或已过期",true);
      let p=m.type==="create"?1:2;
      if(m.type==="resume"){
        p=[1,2].find(i=>m.token&&room.tokens[i]===m.token);
        if(!p)return fail("无法恢复该席位",true);
        for(const old of this.peers())if(old.deserializeAttachment().player===p){
          old.serializeAttachment({code});old.close(4001,"Replaced");
        }
      }else if(room.tokens[p])return fail("房间已满",true);
      room.tokens[p] ||= crypto.randomUUID();
      ws.serializeAttachment({code,player:p});
      await this.save(room);
      send(ws,{type:"joined",code,player:p,token:room.tokens[p],players:this.peers().length,ready:room.ready,state:view(room.state,p)});
      this.broadcast(room,"peer");return;
    }
    if(!room)return fail("房间已过期",true);
    if(m.type==="state?")return send(ws,{type:"state",state:view(room.state,player)});
    if(m.type==="ready"){
      if(room.state.phase==="battle")return;
      room.ready[player]=true;
      if(room.ready[1]&&room.ready[2]&&room.state.phase==="over"){
        room.state=createState();room.ready={1:false,2:false};
        await this.save(room);this.broadcast(room,"start");return;
      }
      await this.save(room);this.broadcast(room,"peer");return;
    }
    if(m.type!=="action"||typeof m.action?.type!=="string")return fail("无效操作");
    let result;
    try{result=applyAction(room.state,player,m.action)}catch{return fail("操作无效，请重新选择")}
    if(!result.ok)return fail(result.error);
    room.state=result.state;
    if(room.state.phase!=="placement")room.ready={1:false,2:false};
    await this.save(room);
    this.broadcast(room,"state");
  }
  async save(room){
    room.expiry=Date.now()+TTL;
    await this.ctx.storage.put("room",room);
    if(!await this.ctx.storage.getAlarm())await this.ctx.storage.setAlarm(room.expiry);
  }
  async webSocketClose(ws,code,reason){
    try{ws.close(1000,"Closed")}catch{}
    const room=await this.ctx.storage.get("room");
    if(room)this.broadcast(room,"peer");
  }
  async alarm(){
    const room=await this.ctx.storage.get("room");
    if(room?.expiry>Date.now())return this.ctx.storage.setAlarm(room.expiry);
    for(const ws of this.ctx.getWebSockets())ws.close(4004,"Expired");
    await this.ctx.storage.deleteAll();
  }
}
