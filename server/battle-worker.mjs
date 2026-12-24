import rules from './rules.js';
const {createState,applyAction,PER_PLAYER}=rules;
const TTL=24*3600*1000;
const origin="https://xin23106.github.io";
export default {
  async fetch(req,env){
    const url=new URL(req.url);
    if(url.pathname==="/health") return Response.json({service:"grid-battle",version:4},{headers:{"Access-Control-Allow-Origin":origin,"Cache-Control":"no-store"}});
    if(url.pathname==="/play/"&&req.method==="GET"){
      const base=origin+"/grid-battle-game/";
      const page=await fetch(base,{redirect:"error"});
      if(!page.ok)return new Response("游戏页面加载失败，请稍后刷新",{status:502});
      const html=(await page.text()).replace("<head>",'<head><base href="'+base+'">');
      return new Response(html,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer"}});
    }
    if(req.headers.get("Origin")!==origin && req.headers.get("Origin")!=="https://grid-battle-online.2954313801.workers.dev") return new Response("Forbidden",{status:403});
    const post=req.method==="POST" && req.headers.get("Content-Type")?.startsWith("text/plain");
    if((!post && req.headers.get("Upgrade")?.toLowerCase()!=="websocket") || !/^\/[A-Z2-9]{8}$/.test(url.pathname))return new Response("Room required",{status:400});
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
  constructor(ctx){this.ctx=ctx;this.lastPoll={}}
  count(){
    const seats=new Set(this.peers().map(w=>w.deserializeAttachment().player));
    for(const p of [1,2])if(this.lastPoll[p]>Date.now()-13000)seats.add(p);
    return seats.size;
  }
  async poll(req){
    const reply=msg=>Response.json(msg,{headers:{"Access-Control-Allow-Origin":origin,"Cache-Control":"no-store"}});
    const raw=await req.text();
    if(raw.length>4096)return reply({type:"error",message:"消息过长",terminal:true});
    let m;try{m=JSON.parse(raw)}catch{}
    if(!m||typeof m.type!=="string")return reply({type:"error",message:"无效请求",terminal:true});
    const code=new URL(req.url).pathname.slice(1);
    if(["create","join","resume"].includes(m.type)){
      let answer;
      const socket={deserializeAttachment:()=>({code}),serializeAttachment:({player})=>{this.lastPoll[player]=Date.now()},send:data=>{answer=JSON.parse(data)}};
      await this.webSocketMessage(socket,raw);
      return reply(answer);
    }
    const room=await this.ctx.storage.get("room");
    const player=[1,2].find(i=>m.token&&room?.tokens[i]===m.token);
    if(!player||room.expiry<=Date.now())return reply({type:"error",terminal:true,message:"房间已过期或席位无效"});
    if(this.peers().some(ws=>ws.deserializeAttachment().player===player))return reply({type:"error",terminal:true,message:"房间已在其他页面打开"});
    const returning=!(this.lastPoll[player]>Date.now()-13000);
    this.lastPoll[player]=Date.now();
    if(returning)this.broadcast(room,"peer");
    if(m.type!=="poll"){
      let error;
      const socket={deserializeAttachment:()=>({code,player}),send:data=>{error=JSON.parse(data)}};
      await this.handle(socket,m,room,player,code);
      if(error)return reply(error);
    }
    const rev=room.revision||0;
    return reply({type:m.rev===rev?"peer":"state",rev,players:this.count(),ready:room.ready,state:m.rev===rev?undefined:view(room.state,player)});
  }
  fetch(req){
    if(req.method==="POST")return this.poll(req);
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
      send(ws,{type,players:this.count(),ready:room.ready,code:room.code,player,state:type==="peer"?undefined:view(room.state,player)});
    }
  }
  async webSocketMessage(ws,raw){
    const fail=(message,terminal=false)=>send(ws,{type:"error",message,terminal});
    if(typeof raw!=="string"||raw.length>4096)return fail("消息过长");
    let m;try{m=JSON.parse(raw)}catch{return fail("消息格式错误")}
    if(!m||typeof m.type!=="string")return fail("消息格式错误");
    const {code,player}=ws.deserializeAttachment();
    if(player&&m.type==="ping")return send(ws,{type:"pong",players:this.count()});
    const store=this.ctx.storage;
    let room=await store.get("room");
    if(room&&room.expiry<=Date.now())return fail("房间已过期，请重新创建",true);
    return this.handle(ws,m,room,player,code);
  }
  async handle(ws,m,room,player,code){
    const fail=(message,terminal=false)=>send(ws,{type:"error",message,terminal});
    if(!player){
      if(!["create","join","resume"].includes(m.type))return fail("请先加入房间",true);
      if(m.type==="create"){
        if(room && (!m.claim||room.claims?.[1]!==m.claim))return fail("房间号重复，请重新创建",true);
        room ||= {code,state:createState(),tokens:{},ready:{1:false,2:false}};
      }
      if(!room)return fail("房间不存在或已过期",true);
      let p=m.type==="create"?1:2;
      const claim=typeof m.claim==="string"&&/^[0-9a-f]{32}$/.test(m.claim)?m.claim:null;
      const repeat=m.type!=="resume"&&claim&&room.claims?.[p]===claim;
      if(m.type==="resume"||repeat){
        if(!repeat)p=[1,2].find(i=>m.token&&room.tokens[i]===m.token);
        if(!p)return fail("无法恢复该席位",true);
        for(const old of this.peers())if(old.deserializeAttachment().player===p){
          old.serializeAttachment({code});old.close(4001,"Replaced");
        }
      }else if(room.tokens[p])return fail("房间已满",true);
      if(claim&&m.type!=="resume"){room.claims ||= {};room.claims[p]=claim}
      room.tokens[p] ||= crypto.randomUUID();
      ws.serializeAttachment({code,player:p});
      await this.save(room);
      send(ws,{type:"joined",code,player:p,token:room.tokens[p],players:this.count(),ready:room.ready,state:view(room.state,p)});
      this.broadcast(room,"peer");return;
    }
    if(!room)return fail("房间已过期",true);
    if(m.type==="state?")return send(ws,{type:"state",state:view(room.state,player)});
    if(m.type==="ready"){
      if(room.state.phase!=="over" || room.ready[player])return;
      room.ready[player]=true;
      if(room.ready[1]&&room.ready[2]&&room.state.phase==="over"){
        const previous=room.state.sceneId;
        room.state=createState();
        if(room.state.sceneId===previous){
          const choices=["starfall","ember","frost","nether"].filter(id=>id!==previous);
          room.state.sceneId=room.state.sceneState.id=choices[Math.floor(Math.random()*choices.length)];
        }
        room.ready={1:false,2:false};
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
    room.revision=(room.revision||0)+1;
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
