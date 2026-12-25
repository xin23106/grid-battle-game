import rules from './rules.js';
const {createState,applyAction,PER_PLAYER}=rules;
const TTL=24*3600*1000;
const origin="https://xin23106.github.io";
export default {
  async fetch(req,env){
    const url=new URL(req.url);
    if(url.pathname==="/health") return Response.json({service:"grid-battle",version:12},{headers:{"Access-Control-Allow-Origin":origin,"Cache-Control":"no-store"}});
    if(url.pathname==="/play/"&&req.method==="GET"){
      return new Response(playPage,{headers:{"Content-Type":"text/html; charset=UTF-8","Cache-Control":"no-store","X-Frame-Options":"DENY"}});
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
  v.placementDone=s.deployReady||{1:s.placed[1].length>=PER_PLAYER,2:s.placed[2].length>=PER_PLAYER};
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
  v.tricks={[p]:v.tricks?.[p]||{}};
  function conceal(u){
    if(u?.player===other&&u.heroId==="trickster"){
      delete u.usesArr;delete u.usesLeft;delete u.skillTurnUsed;
      delete u.copiedUses;delete u.divineUses;
    }
  }
  for(const row of v.board)for(const u of row)conceal(u);
  for(const g of v.graveyard||[]){conceal(g);conceal(g.snapshot)}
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
      }else if(room.tokens[p]){
        if(p!==2||this.peers().some(w=>w.deserializeAttachment().player===p))
          return fail("玩家 2 已在线，请先关闭之前打开的游戏页面",true);
        const remaining=Math.ceil(((this.lastPoll[p]||0)+13000-Date.now())/1000);
        if(remaining>0)return fail("玩家 2 的页面仍在连接，请关闭旧页面，"+remaining+" 秒后重试",true);
        if(room.state.phase!=="placement"||room.state.placed[2].length||room.guestActed)
          return fail("玩家 2 已参与本局，请回到原来的游戏页面重连",true);
        // No active guest or guest actions. Revoke both old credentials before reassignment.
        delete room.tokens[2];
        if(room.claims)delete room.claims[2];
        room.ready[2]=false;
      }
      delete this.lastPoll[p];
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
    if(player===2)room.guestActed=true;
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


const playPage="<!DOCTYPE html>\n<html lang=\"zh-CN\">\n<head><base href=\"https://xin23106.github.io/grid-battle-game/\">\n  <meta charset=\"UTF-8\" />\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\" />\n  <title>英雄战棋 · 夹击战术</title>\n  <link rel=\"stylesheet\" href=\"style.css?v=47\" />\n  <link rel=\"stylesheet\" href=\"codex.css?v=5\" />\n  <link rel=\"stylesheet\" href=\"tutorial.css?v=2\" />\n  <link rel=\"stylesheet\" href=\"arena-ui.css?v=1\" />\n  <link rel=\"stylesheet\" href=\"combat-motion.css?v=1\" />\n  <link rel=\"stylesheet\" href=\"battle-polish.css?v=1\" />\n  <link rel=\"stylesheet\" href=\"hero-art-upgrade.css?v=1\" />\n  <link rel=\"stylesheet\" href=\"relics.css?v=1\" />\n  <link rel=\"stylesheet\" href=\"board-scenes.css?v=3\" />\n  <link rel=\"stylesheet\" href=\"scene-rules.css?v=2\" />\n  <link rel=\"stylesheet\" href=\"online-room.css?v=1\" />\n</head>\n<body>\n  <div class=\"app\">\n    <header class=\"topbar\">\n      <h1>英雄战棋 <span>6 × 6 · 夹击战术</span></h1>\n      <div class=\"top-actions\">\n        <span id=\"mode-badge\" class=\"mode-badge hidden\">本地双人</span>\n        <span id=\"conn-badge\" class=\"conn-badge hidden\">未连接</span>\n        <button id=\"codex-btn\" class=\"restart codex-open-btn\" title=\"星穹图鉴：查询全部英雄、锦囊、技能与机制（战斗中打开不会消耗行动）\">📖 图鉴</button>\n        <button id=\"menu-btn\" class=\"restart\">☰ 菜单</button>\n        <button id=\"bgm-btn\" class=\"bgm-btn\" title=\"背景音乐（内置原创中国风；若放入 bgm.mp3 则优先播放该文件）\">🎵 音乐</button>\n        <button id=\"restart\" class=\"restart\">重新开始</button>\n      </div>\n    </header>\n\n    <section id=\"tutorial-bar\" class=\"tutorial-bar hidden\" aria-live=\"polite\">\n      <div class=\"tutorial-bar-head\">\n        <div class=\"tutorial-kicker\">📘 新手教程</div>\n        <div id=\"tutorial-progress\" class=\"tutorial-progress-text\"></div>\n      </div>\n      <div class=\"tutorial-progress-track\"><div id=\"tutorial-progress-fill\"></div></div>\n      <div id=\"tutorial-text\" class=\"tutorial-text\"></div>\n      <div id=\"tutorial-hint\" class=\"tutorial-hint\"></div>\n      <div class=\"tutorial-actions\">\n        <button id=\"tutorial-prev\" class=\"menu-mini\">上一步</button>\n        <button id=\"tutorial-next\" class=\"menu-primary\">下一步</button>\n        <button id=\"tutorial-skip-step\" class=\"menu-mini\">跳过本步</button>\n        <button id=\"tutorial-exit-step\" class=\"menu-mini\">退出教程</button>\n      </div>\n    </section>\n\n    <main class=\"main\">\n      <!-- ===== 左栏：回合 / 数量 / 锦囊 / 日志 / 规则 ===== -->\n      <aside class=\"panel panel-left\">\n        <div id=\"turn-card\" class=\"turn-card\">\n          <div class=\"turn-label\">当前回合</div>\n          <div id=\"turn-player\" class=\"turn-player\">玩家 1</div>\n          <div id=\"turn-hint\" class=\"turn-hint\">请在左侧放置英雄</div>\n        </div>\n\n        <div class=\"score\">\n          <div class=\"score-row\">\n            <span class=\"dot p1\"></span>\n            <span class=\"score-name\">玩家 1 英雄</span>\n            <span id=\"p1-count\" class=\"score-count\">3</span>\n          </div>\n          <div class=\"score-row\">\n            <span class=\"dot p2\"></span>\n            <span class=\"score-name\">玩家 2 英雄</span>\n            <span id=\"p2-count\" class=\"score-count\">3</span>\n          </div>\n          <div id=\"battle-overview\" class=\"battle-overview\" hidden>\n            <div class=\"battle-overview-label\" title=\"根据棋盘显示的棋子生命值合计；镜像等特殊状态以棋盘表象为准。\">棋盘生命值</div>\n            <div class=\"team-health\" data-side=\"1\"><span class=\"team-name\">蓝方</span><div class=\"team-track\"><div class=\"team-fill\"></div></div><span class=\"team-hp\">—</span><span class=\"team-shield\"></span></div>\n            <div class=\"team-health\" data-side=\"2\"><span class=\"team-name\">红方</span><div class=\"team-track\"><div class=\"team-fill\"></div></div><span class=\"team-hp\">—</span><span class=\"team-shield\"></span></div>\n          </div>\n          <div id=\"ready-row\" class=\"ready-row hidden\">\n            <div id=\"room-tools\" class=\"hidden\">\n              <button type=\"button\" id=\"copy-code\" class=\"menu-mini\">复制房间号</button>\n              <button type=\"button\" id=\"invite-live\" class=\"menu-mini\">复制链接</button>\n            </div>\n            <span id=\"ready-p1\" class=\"ready-tag\">玩家1 未准备</span>\n            <span id=\"ready-p2\" class=\"ready-tag\">玩家2 未准备</span>\n          </div>\n        </div>\n\n        <div id=\"hero-roster\" class=\"hero-roster hidden\">\n          <div class=\"roster-title\">选择要放置的英雄（每方不可重复）</div>\n          <div id=\"roster-list\" class=\"roster-list\"></div>\n        </div>\n\n        <div id=\"talisman-card\" class=\"talisman-card\">\n          <div class=\"tz-title\">我的锦囊 <span id=\"tz-cat\" class=\"tz-cat\"></span></div>\n          <div class=\"tz-body\">\n            <span id=\"tz-icon\" class=\"tz-icon\">🎴</span>\n            <div class=\"tz-info\">\n              <div id=\"tz-name\" class=\"tz-name\">—</div>\n              <div id=\"tz-desc\" class=\"tz-desc\"></div>\n            </div>\n          </div>\n          <button id=\"talisman-btn\" class=\"talisman-btn\" disabled>使用锦囊</button>\n        </div>\n\n\n      </aside>\n\n      <!-- ===== 中栏：棋盘 ===== -->\n      <div class=\"board-wrap\">\n        <div class=\"side-tag left\">玩家 1</div>\n        <div class=\"side-tag right\">玩家 2</div>\n        <div id=\"board\" class=\"board\"></div>\n        <div class=\"legend\">\n          <span><i class=\"lg flank\"></i>夹击</span>\n          <span><i class=\"lg guarded\"></i>队友保护</span>\n          <span><i class=\"lg move\"></i>可移动</span>\n          <span><i class=\"lg atk\"></i>可攻击</span>\n          <span><i class=\"lg skill\"></i>技能范围</span>\n          <span><i class=\"lg sword\">🗡</i>剑刃</span>\n          <button id=\"board-coordinates\" class=\"board-coordinate-btn\" aria-pressed=\"false\">坐标</button><span id=\"selected-coordinate\"></span>\n        </div>\n      </div>\n\n      <!-- ===== 右栏：行动按钮（技能 / 结束回合）→ 英雄介绍 ===== -->\n      <aside class=\"panel panel-right\">\n        <!-- 行动优先：技能按钮与结束回合放在英雄介绍之上，避免介绍很长时按钮被挤到最底部 -->\n        <button type=\"button\" id=\"trick-release\" class=\"skip-btn hidden\" style=\"background:linear-gradient(120deg,#821d3f,#341b3c);color:#ffe4ad;border-color:#e7ad66;touch-action:manipulation;white-space:normal;position:relative;z-index:3\">反</button>\n        <div id=\"skill-bar\" class=\"skill-bar\"></div>\n        <button id=\"skip-btn\" class=\"skip-btn hidden\">结束回合</button>\n        <button id=\"undo-btn\" class=\"skip-btn undo-btn hidden\">悔棋 ◀</button>\n\n        <div id=\"hero-card\" class=\"hero-card empty\">\n          <div class=\"muted\">点击己方英雄查看属性与技能</div>\n        </div>\n\n        <div id=\"detail-card\" class=\"detail-card hidden\">\n          <button id=\"detail-close\" class=\"detail-close\" title=\"关闭\">✕</button>\n          <div class=\"dc-head\">\n            <span id=\"dc-icon\" class=\"dc-icon\">🎴</span>\n            <div>\n              <div id=\"dc-name\" class=\"dc-name\"></div>\n              <div id=\"dc-hp\" class=\"dc-hp\"></div>\n            </div>\n          </div>\n          <div id=\"dc-skills\" class=\"dc-skills\"></div>\n          <div id=\"dc-status\" class=\"dc-status\"></div>\n        </div>\n        <div class=\"log-card\">\n          <div class=\"log-title\">战斗日志</div>\n          <div class=\"log-tools\"><input id=\"log-search\" type=\"search\" placeholder=\"搜索英雄 / 技能\" aria-label=\"筛选战斗日志\"><button id=\"copy-battle-log\" type=\"button\">复制</button></div>\n          <div id=\"log-filter-result\" class=\"log-filter-result\" aria-live=\"polite\"></div>\n          <div id=\"log\" class=\"log\"></div>\n        </div>\n\n        <details class=\"rules\">\n          <summary>完整对战规则</summary>\n          <ul>\n            <li>双方各在自己的半场放置 <b>3</b> 名英雄，同一阵营不可重复选择同一名英雄。</li>\n            <li>生命值档位为 <b>5 / 6 / 7 / 8</b>，游戏开始时等于最大生命。</li>\n            <li>每回合操作 <b>一名</b> 己方英雄：先完成 <b>1 次正常行动</b>（移动一格 / 普通攻击 / 技能），<b>不能直接跳过回合</b>。</li>\n            <li>普通攻击基础 <b>1</b> 点；触发 <b>夹击</b> 时额外加伤。</li>\n            <li><b>夹击（只看上下左右）：</b>目标每个相邻敌人、以及紧贴的棋盘边界（墙）各算 1 个「夹击方向」；相邻至少 1 名敌人且方向总数 <b>≥ 2</b> 即触发（正相对、直角、靠墙都算）。</li>\n            <li><b>夹击加伤：</b>额外 =（夹击方向数 − 1）。2 个方向 <b>+1</b>、3 个 <b>+2</b>、4 个 <b>+3</b>。<b>技能不受夹击加成。</b></li>\n            <li><b>队友保护：</b>目标相邻存在未被夹击的队友时，夹击无效。</li>\n            <li>技能没有冷却，只有<b>释放次数</b>限制。</li>\n            <li><b>不耗步技能（阿修罗·剑圣）：</b>不占用本回合的正常行动——移动或普攻后，仍可在同一回合继续突进（每回合最多 2 次，前 3 格全为敌人时原地斩击）。<b>每次消耗 1 把剑，没有剑时无法发动。</b></li>\n            <li><b>阿修罗·锻剑：</b>阿修罗存活时，英雄阵亡处会留下剑刃；阿修罗踩上即可回收（携带剑数 +1）。</li>\n            <li>消灭对方全部英雄即获胜。</li>\n          </ul>\n        </details>\n      </aside>\n    </main>\n\n    <!-- 主菜单 -->\n    <div id=\"menu\" class=\"overlay\">\n      <div class=\"menu-card\">\n        <button id=\"menu-close\" class=\"menu-close\" title=\"关闭菜单（返回对局）\" aria-label=\"关闭菜单\">✕</button>\n        <div class=\"menu-title\">英雄战棋</div>\n        <div class=\"menu-sub\">夹击战术 · 双人对战 · 人机对战</div>\n\n        <div id=\"menu-home\">\n          <button class=\"menu-btn tutorial-menu-btn\" id=\"menu-tutorial-open\">📘　新手教程 <span class=\"tag-tutorial\">互动教学</span></button>\n          <div id=\"tutorial-first-hint\" class=\"tutorial-first-hint hidden\">\n            第一次玩？<button id=\"tutorial-hint-open\" type=\"button\">用几分钟完成互动新手教程 →</button>\n          </div>\n          <button class=\"menu-btn\" data-mode=\"local\">👥　本地双人对战</button>\n          <button class=\"menu-btn\" id=\"menu-ai-open\">🤖　AI 人机对战</button>\n          <button class=\"menu-btn\" id=\"menu-online-open\"><svg viewBox=\"0 0 24 24\" width=\"22\" height=\"22\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M3 3l4 1 11 12-2 2L4 7zM14 20l6-6m-3 3 4 4M14 8l3-4 4-1-1 4-4 4M9 15l-3 3M4 14l6 6m-3-3-4 4\"/></svg>在线真人对战<span>联机</span></button>\n          <button class=\"menu-btn\" id=\"menu-codex-open\">📖　英雄 · 锦囊 · 机制图鉴</button>\n          <button class=\"menu-btn\" id=\"menu-settings-open\">⚙️　游戏设置</button>\n        </div>\n\n        <div id=\"menu-ai\" class=\"menu-section hidden\">\n          <div class=\"menu-row\"><span class=\"menu-label\">难度</span>\n            <label><input type=\"radio\" name=\"ai-diff\" value=\"easy\"> 简单</label>\n            <label><input type=\"radio\" name=\"ai-diff\" value=\"normal\" checked> 普通</label>\n            <label><input type=\"radio\" name=\"ai-diff\" value=\"hard\"> 困难</label>\n          </div>\n          <div class=\"menu-row\"><span class=\"menu-label\">你的阵营</span>\n            <label><input type=\"radio\" name=\"ai-side\" value=\"1\" checked> 玩家1(左)</label>\n            <label><input type=\"radio\" name=\"ai-side\" value=\"2\"> 玩家2(右)</label>\n          </div>\n          <button id=\"ai-start\" class=\"menu-primary\">开始 AI 对战</button>\n          <button class=\"menu-mini menu-back\">返回</button>\n        </div>\n\n        <div id=\"menu-online\" class=\"menu-section hidden\">\n          <div class=\"duel-title\">好友对战</div>\n          <div id=\"online-status\" role=\"status\" aria-live=\"polite\">分享 8 位房间号即可对战，无需同一 Wi-Fi。</div>\n          <button id=\"create-room\" class=\"duel-action\"><svg viewBox=\"0 0 24 24\" width=\"22\" height=\"22\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 5v14M5 12h14\"/></svg>创建房间</button>\n          <label for=\"room-input\" class=\"duel-divider\">已有房间号</label>\n          <div class=\"join-line\">\n            <input id=\"room-input\" maxlength=\"1024\" autocapitalize=\"characters\" autocomplete=\"off\" spellcheck=\"false\" enterkeyhint=\"go\" placeholder=\"输入 8 位房间号\" />\n            <button id=\"join-room\" class=\"duel-action\">加入房间<svg viewBox=\"0 0 24 24\" width=\"22\" height=\"22\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M4 12h15m-6-6 6 6-6 6\"/></svg></button>\n          </div>\n          <div id=\"room-error\" role=\"alert\" hidden></div>\n          <a id=\"direct-play\" hidden style=\"color:#93d6ff;font-size:15px;line-height:2.5;text-decoration:underline\" href=\"https://grid-battle-online.2954313801.workers.dev/play/\">切换到联机直连入口 ↗</a>\n          <div class=\"menu-row hidden\" id=\"share-row\">\n            <input id=\"share-input\" class=\"menu-input\" readonly placeholder=\"分享链接（发给对方点开即可）\" />\n            <button id=\"share-copy\" class=\"menu-mini\">复制</button>\n          </div>\n          <div class=\"menu-row hidden\" id=\"share-host-row\">\n            <span class=\"menu-label\">分享地址</span>\n            <select id=\"share-host\" class=\"menu-input\"></select>\n          </div>\n          <div class=\"menu-note hidden\" id=\"share-hint\"></div>\n          <div class=\"menu-row hidden\" id=\"phone-row\">\n            <span class=\"menu-label\">手机打开</span>\n            <input id=\"phone-input\" class=\"menu-input\" readonly placeholder=\"手机浏览器里打开这个地址\" />\n            <button id=\"phone-copy\" class=\"menu-mini\">复制</button>\n          </div>\n          <div class=\"menu-note hidden\" id=\"phone-hint\"></div>\n          <button id=\"ready-btn\" class=\"menu-primary hidden\">我准备好了</button>\n          <div class=\"duel-footer\"><button type=\"button\" class=\"menu-mini menu-back\">‹　返回主菜单</button><details id=\"custom-host\"><summary>高级设置</summary>\n            <label style=\"display:block;padding:10px 0\"><input id=\"prefer-http\" type=\"checkbox\"> 优先使用 HTTPS 备用连接</label>\n          <div class=\"menu-row\">\n            <span class=\"menu-label\">服务器</span>\n            <input id=\"server-input\" class=\"menu-input\" placeholder=\"ws://主机:3000（留空=自动）\" />\n            <button id=\"server-connect\" class=\"menu-mini\">连接</button>\n          </div>\n          <div class=\"menu-row\"><span class=\"muted\" id=\"server-hint\"></span></div>\n          </details></div>\n        </div>\n\n        <div id=\"menu-settings\" class=\"menu-section hidden\">\n          <div class=\"menu-row\"><label><input type=\"checkbox\" id=\"set-sfx\" checked> 战斗音效</label></div>\n          <div class=\"menu-row\"><span class=\"menu-label\">音效音量</span><input type=\"range\" id=\"set-vol\" min=\"0\" max=\"100\" value=\"70\"></div>\n          <div class=\"menu-row\"><span class=\"menu-label\">主音量</span><input type=\"range\" id=\"set-master\" min=\"0\" max=\"100\" value=\"85\"></div>\n          <div class=\"menu-row\"><label><input type=\"checkbox\" id=\"set-skill-sfx\" checked> 技能音效</label></div>\n          <div class=\"menu-row\"><button id=\"set-sfx-test\" class=\"menu-mini\">试听音效</button></div>\n          <div class=\"combat-audition\">\n            <div class=\"combat-audition-title\">独立试听技能音效</div>\n            <div class=\"combat-audition-buttons\" id=\"combat-audition-buttons\">\n              <button type=\"button\" data-audition=\"steel\">剑刃</button><button type=\"button\" data-audition=\"heavy\">重击</button><button type=\"button\" data-audition=\"thunder\">雷电</button>\n              <button type=\"button\" data-audition=\"fire\">龙炎</button><button type=\"button\" data-audition=\"water\">水浪</button><button type=\"button\" data-audition=\"shield\">破盾</button>\n            </div>\n            <span id=\"combat-audition-status\" aria-live=\"polite\"></span>\n          </div>\n          <div class=\"menu-row\"><button id=\"set-sfx-reset\" class=\"menu-mini\">恢复默认音效</button></div>\n          <div class=\"menu-row\"><span class=\"muted\" id=\"sfx-state\">音效开启</span></div>\n\n          <div class=\"fx-sub\">战斗表现（只影响画面，不影响判定）</div>\n          <div class=\"fx-settings\">\n            <div class=\"menu-row\"><label><input type=\"checkbox\" id=\"set-fx\" checked> 技能特效</label></div>\n            <div class=\"menu-row\"><label><input type=\"checkbox\" id=\"set-fx-traces\" checked> 战场留痕</label></div>\n            <div class=\"menu-row\"><label><input type=\"checkbox\" id=\"set-fx-shake\" checked> 屏幕震动</label></div>\n<div class=\"menu-row\"><label><input type=\"checkbox\" id=\"set-fx-flash\" checked> 全屏闪光</label></div>\n            <div class=\"menu-row\"><label><input type=\"checkbox\" id=\"set-fx-reduce\"> 减少动态效果</label></div>\n            <div class=\"menu-row\">\n              <span class=\"menu-label\">动画速度</span>\n              <select id=\"set-fx-speed\" class=\"menu-input\">\n                <option value=\"0.6\">慢</option>\n                <option value=\"1\" selected>正常</option>\n                <option value=\"1.6\">快</option>\n              </select>\n            </div>\n          </div>\n          <div class=\"menu-row\"><span class=\"muted\" id=\"settings-hint\">设置会自动保存，刷新后保留。</span></div>\n          <button class=\"menu-mini menu-back\">返回</button>\n        </div>\n      </div>\n    </div>\n\n    <!-- 新手教程入口 -->\n    <div id=\"tutorial-intro\" class=\"overlay hidden\">\n      <div class=\"menu-card tutorial-intro-card\">\n        <button id=\"tutorial-intro-close\" class=\"menu-close\" title=\"关闭\" aria-label=\"关闭教程入口\">✕</button>\n        <div class=\"tutorial-kicker\">📘 新手教程</div>\n        <div class=\"menu-title\">从第一格开始</div>\n        <div class=\"menu-sub\">9 章互动教学 · 边看边操作 · 独立教学棋盘，不影响正式对局</div>\n        <div class=\"tutorial-chapter-grid\">\n          <div><b>01</b> 认识战场</div>\n          <div><b>02</b> 回合与行动</div>\n          <div><b>03</b> 移动与普通攻击</div>\n          <div><b>04</b> 夹击机制</div>\n          <div><b>05</b> 技能系统</div>\n          <div><b>06</b> 耗步 / 不耗步</div>\n          <div><b>07</b> 锦囊系统</div>\n          <div><b>08</b> 实战演练</div>\n          <div><b>09</b> 战场场景</div>\n        </div>\n        <button id=\"tutorial-continue\" class=\"menu-primary hidden\">继续教程 <span id=\"tutorial-progress-label\"></span></button>\n        <button id=\"tutorial-start\" class=\"menu-primary\">开始教程</button>\n        <div class=\"tutorial-intro-row\">\n          <button id=\"tutorial-restart\" class=\"menu-mini\">重新开始</button>\n          <button id=\"tutorial-skip\" class=\"menu-mini\">跳过教程</button>\n          <button id=\"tutorial-exit\" class=\"menu-mini\">退出教程</button>\n        </div>\n      </div>\n    </div>\n\n    <!-- 新手教程完成 -->\n    <div id=\"tutorial-complete\" class=\"overlay hidden\">\n      <div class=\"overlay-card tutorial-complete-card\">\n        <div class=\"tutorial-complete-icon\">🎉</div>\n        <div class=\"overlay-title\">恭喜你，已经掌握英雄战棋的基本玩法！</div>\n        <div class=\"overlay-sub\">你随时可以从主菜单重新进入新手教程。</div>\n        <button id=\"tutorial-again\" class=\"restart big\">再玩一次教程</button>\n        <button id=\"tutorial-back-menu\" class=\"restart big\">返回主界面</button>\n        <button id=\"tutorial-start-battle\" class=\"restart big\">开始正式对战</button>\n      </div>\n    </div>\n\n    <div id=\"overlay\" class=\"overlay hidden\">\n      <div class=\"overlay-card\">\n        <div id=\"overlay-title\" class=\"overlay-title\">玩家 1 获胜！</div>\n        <div id=\"overlay-sub\" class=\"overlay-sub\"></div>\n        <div id=\"overlay-stats\" class=\"overlay-stats\"></div>\n        <div id=\"rematch-status\" hidden role=\"status\" style=\"margin:12px 0;color:#f5d795;font-size:14px;line-height:1.6\"></div>\n        <button id=\"overlay-btn\" class=\"restart big\">再来一局</button>\n        <button id=\"overlay-menu\" class=\"restart big\">返回主菜单</button>\n      </div>\n    </div>\n\n    <button id=\"victory-skip\" class=\"victory-skip hidden\">跳过结算 ▸</button>\n  </div>\n\n  <!-- 背景音乐：优先播放本目录的 bgm.mp3；若无则播放 bgm.js 的原创合成音乐 -->\n  <audio id=\"bgm\" src=\"bgm.mp3\" loop preload=\"none\"></audio>\n\n  <script>\n  // Keep room startup independent of the large art and audio packs.\n  (function(){\n    if(navigator.maxTouchPoints>0 || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)){\n      document.getElementById(\"prefer-http\").checked=true;\n    }\n    var note=document.createElement(\"div\");\n    note.setAttribute(\"role\",\"status\");\n    note.style.cssText=\"position:fixed;left:5%;right:5%;top:6px;z-index:999999;background:#102136;color:white;padding:10px;text-align:center;border-radius:10px\";\n    function warn(text){\n      note.textContent=text+\" \";\n      var retry=document.createElement(\"button\");\n      retry.textContent=\"重新加载\";\n      retry.onclick=function(){location.reload()};\n      note.appendChild(retry);\n      document.body.appendChild(note);\n    }\n    var slow=setTimeout(function(){warn(\"游戏文件加载较慢，尚未连接房间。\")},10000);\n    window.addEventListener(\"error\",function(e){\n      if(e.target && e.target.tagName===\"SCRIPT\" && /\\/(heroes|talismans|net|game)\\.js/.test(e.target.src)){\n        clearTimeout(slow);\n        warn(\"游戏文件加载失败，\"+e.target.src.split(\"/\").pop());\n      }\n    },true);\n    window.finishRoomBoot=function(){\n      clearTimeout(slow);\n      if(!window.NET || typeof window.onNetError!==\"function\"){\n        warn(\"联机模块未启动，请用系统浏览器打开。\");return;\n      }\n      note.remove();\n      var report=window.onNetError;\n      window.onNetError=function(message){\n        report(message);\n        if(!window.NET.code && /HTTPS|连接超时|服务器返回 HTTP|云服返回/.test(message)){\n          document.getElementById(\"online-status\").textContent=\"房间服务连接失败，尚未确认房间号。\";\n        }\n      };\n    };\n  })();\n  // 先显示邀请，避免在英雄资源加载期间停留在主菜单。\n  window.readRoomInvite = function (url) {\n    for (const part of [url.search, url.hash.slice(1)]) {\n      for (const [key, value] of new URLSearchParams(part)) {\n        if (key.toLowerCase() === \"room\") return value.toUpperCase().replace(/[\\s-]/g, \"\");\n      }\n    }\n    return null;\n  };\n  (() => {\n    const code = window.readRoomInvite(location);\n    if (code === null) return;\n    const el = id => document.getElementById(id);\n    el(\"menu-home\").classList.add(\"hidden\");\n    el(\"menu-online\").classList.remove(\"hidden\");\n    el(\"room-input\").value = code.slice(0, 12);\n    el(\"online-status\").textContent = \"已收到对战邀请，正在加载游戏…\";\n    window.roomBootTimer = setTimeout(() => {\n      el(\"online-status\").textContent = \"加载较慢，请刷新或在系统浏览器打开完整邀请链接。\";\n    }, 15000);\n  })();\n  </script>\n  <script src=\"heroes.js?v=56\"></script>\n  <script src=\"herovisuals.js?v=34\"></script>\n  <script defer fetchpriority=\"low\" src=\"hero-art-data.js?v=1\"></script>\n  <script defer fetchpriority=\"low\" src=\"hero-art-upgrade.js?v=1\"></script>\n  <script src=\"talismans.js?v=7\"></script>\n  <script defer fetchpriority=\"low\" src=\"combat-audio-bank.js?v=1\"></script>\n  <script src=\"sfx.js?v=26\"></script>\n  <script src=\"bgm.js\"></script>\n  <script src=\"battlefx.js?v=46\"></script>\n  <script src=\"relics.js?v=1\"></script>\n  <script src=\"board-scenes.js?v=3\"></script>\n  <script src=\"net.js?v=38\"></script>\n  <script src=\"game.js?v=145\"></script>\n  <script>window.finishRoomBoot();</script>\n  <script src=\"scene-rules.js?v=3\"></script>\n  <script src=\"codex.js?v=30\"></script>\n  <script src=\"tutorial.js?v=3\"></script>\n  <script src=\"battle-polish.js?v=1\"></script>\n</body>\n</html>\n\n\n";
