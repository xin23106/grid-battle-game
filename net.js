/* =========================================================================
 * net.js —— 在线对战客户端（WebSocket）
 * -------------------------------------------------------------------------
 * 连接 server/server.js（默认同主机 3000 端口）。
 * 服务器是权威：客户端只提交行动请求，收到 {type:"state"} 后整体替换本地棋盘。
 * 若未启动服务器，则 NET.available=false，在线模式会提示未连接（不影响单机/AI）。
 * ========================================================================= */
(function () {
  const KEY = "herochess.net.url";
  const CLOUD_SERVER = "wss://grid-battle-online.2954313801.workers.dev";
  const directOrigin=CLOUD_SERVER.replace("wss:","https:");
  const direct=location.origin===directOrigin;
  let lastFailure="";
  function updateDirect(code){
    const link=window.document?.getElementById("direct-play");
    if(!link)return;
    link.hidden=direct||!cloud();
    link.href=directOrigin+"/play/"+(/^[A-Z2-9]{8}$/.test(code)?"?room="+code:"");
  }
  function defaultUrl() {
    const isLocal = /^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)$/.test(location.hostname || "");
    // 只有「HTTPS 公网页面」才使用独立的云隧道服务器；
    // HTTP 页面（localhost / 局域网 IP）直接用同主机的 3000 端口，保证局域网联机始终可用。
    if (CLOUD_SERVER && !isLocal && location.protocol === "https:") return normalizeUrl(CLOUD_SERVER);
    const proto = location.protocol === "https:" ? "wss://" : "ws://";
    return proto + (location.hostname || "localhost") + ":3000";
  }
  /* 规范化服务器地址：
   * - 允许填 https://… / http://…，自动换算成 wss://… / ws://…
   * - HTTPS 页面下必须用 wss://（浏览器会拦截 ws:// 混合内容），自动升级 */
  function normalizeUrl(u) {
    let s = (u || "").trim();
    if (!s) return "";
    if (/^https:\/\//i.test(s)) s = "wss://" + s.slice(8);
    else if (/^http:\/\//i.test(s)) s = "ws://" + s.slice(7);
    if (location.protocol === "https:" && /^ws:\/\//i.test(s)) s = "wss://" + s.slice(5);
    return s;
  }
  let SERVER_URL = "";
  try { SERVER_URL = localStorage.getItem(KEY) || ""; } catch (e) {}
  // 兼容修正：忽略早期版本存错的「本页主机:3000」地址（那并不是真正的联机服务器），改用默认值
  if (SERVER_URL) {
    try {
      const u = new URL(SERVER_URL);
      if (u.hostname === location.hostname && /:3000\/?$/.test(SERVER_URL)) SERVER_URL = "";
    } catch (e) {}
  }
  if (SERVER_URL === "wss://2adbbad648e58cc5-58-194-168-125.serveousercontent.com") {
    SERVER_URL = "";
    try { localStorage.removeItem(KEY); } catch {}
  }
  // 每次从公网主页进入优先使用固定云服，旧隧道地址不会影响房间号。
  if (!SERVER_URL || defaultUrl() === CLOUD_SERVER) SERVER_URL = defaultUrl();
  // Cloud rooms get their own WebSocket. Never put the seat token in a URL.
  const cloud = () => SERVER_URL === CLOUD_SERVER;
  const sessionKey = code => "grid.seat." + SERVER_URL + "/" + code;
  let handshake, retry, attempt=0, pending=null, heartbeat, deadline;
  let nextRelay=null, nextHttp=null, stableTimer, actionTimer, recoveryButton;
  const lastSeat="grid.lastSeat."+CLOUD_SERVER;
  function recentSeat(){
    try{
      const x=JSON.parse(localStorage.getItem(lastSeat));
      if(x && x.until>Date.now() && /^[A-Z2-9]{8}$/.test(x.code) && typeof x.token==="string")return x;
      if(x)localStorage.removeItem(lastSeat);
    }catch{}
    return null;
  }
  function refreshRecovery(){
    if(!recoveryButton)return;
    const x=recentSeat();
    recoveryButton.hidden=!cloud()||!x||!!pending;
    recoveryButton.style.display=recoveryButton.hidden?"none":"block";
    if(x)recoveryButton.textContent="恢复上次对局 · "+x.code+" · 玩家 "+x.player;
  }
  function rememberSeat(msg){
    try{sessionStorage.setItem(sessionKey(msg.code),msg.token)}catch{}
    try{localStorage.setItem(lastSeat,JSON.stringify({code:msg.code,token:msg.token,player:msg.player,until:Date.now()+86400000}))}catch{}
  }
  function invalidateSeat(){
    if(!pending?.token)return;
    try{
      const key=sessionKey(pending.code);
      if(sessionStorage.getItem(key)===pending.token)sessionStorage.removeItem(key);
    }catch{}
    try{if(recentSeat()?.token===pending.token)localStorage.removeItem(lastSeat)}catch{}
  }
  function stopTimers(){clearTimeout(heartbeat);clearTimeout(deadline);deadline=null}
  function stopConnectionTimers(){
    stopTimers();clearTimeout(stableTimer);clearTimeout(actionTimer);clearTimeout(handshake);
  }
  function watchAction(ws){
    clearTimeout(actionTimer);
    actionTimer=setTimeout(()=>{
      if(ws===NET._ws && NET.connected)ws.onclose({code:1006});
    },8500);
  }
  function feedback(text){
    const el=window.document?.getElementById("online-status");
    if(el&&!NET.code)el.textContent=text;
  }
  function probe(){
    const ws=NET._ws;
    if(!cloud()||!pending||window.document?.hidden)return;
    if(!ws)return openCloud();
    if(!NET.connected)return;
    if(ws.pollNow)return ws.pollNow();
    if(deadline)return;
    stopTimers();
    deadline=setTimeout(()=>{if(ws===NET._ws)ws.onclose({code:1006})},8500);
    try{ws.send('{"type":"ping"}')}catch{ws.onclose({code:1006})}
  }
  function arm(){
    stopTimers();
    if(window.document)heartbeat=setTimeout(probe,15000);
  }
  // 单次发送操作。响应丢失时恢复服务器快照，绝不重复执行行动。
  function httpTransport(url){
    let timer,abort,busy=false,rev=-1,queue=[],pollErrors=0;
    const socket={readyState:1,http:true,
      close(){this.readyState=3;clearTimeout(timer);abort?.abort();queue=[]},
      send(data){queue.push(JSON.parse(data));run()},
      pollNow(){if(!busy)run()}
    };
    async function run(){
      if(busy||socket.readyState!==1||NET._ws!==socket)return;
      clearTimeout(timer);busy=true;
      const msg=queue.shift()||{type:"poll"};
      abort=new AbortController();
      const timeout=setTimeout(()=>abort.abort(),10500);
      try{
        const res=await fetch(url.replace(/^wss:/,"https:"),{method:"POST",headers:{"Content-Type":"text/plain"},body:JSON.stringify({...msg,token:pending.token,rev}),signal:abort.signal,credentials:"omit",redirect:"error"});
        if(!res.ok){lastFailure="服务器返回 HTTP "+res.status;throw Error()}
        const answer=await res.json();
        if(!answer || !answer.type)throw new SyntaxError("Invalid room update");
        pollErrors=0;
        if(NET._ws!==socket)return;
        if(answer.rev!=null)rev=answer.rev;
        try{socket.onmessage({data:JSON.stringify(answer)})}
        catch(err){
          console.error("Room update failed",err);
          if(socket===NET._ws){resetRoom();window.onNetError?.("已收到房间数据，但页面处理失败，请刷新游戏。")}
        }
      }catch(err){
        if(NET._ws===socket){
          if(msg.type==="poll" && ++pollErrors===1 && NET.connected)return;
          if(err.name==="AbortError")lastFailure="HTTPS 请求超时";
          else if(err.name==="SyntaxError")lastFailure="云服返回的内容无法识别";
          else if(!lastFailure)lastFailure="浏览器未能完成 HTTPS 请求";
          socket.onclose({code:1006});
        }
      }finally{
        clearTimeout(timeout);busy=false;
        if(socket===NET._ws)timer=setTimeout(run,queue.length?0:pollErrors?350:window.document?.hidden?8500:NET.players===2?1250:1800);
      }
    }
    setTimeout(()=>{if(socket===NET._ws)socket.onopen()},0);
    return socket;
  }
  function resetRoom(){
    clearTimeout(retry);
    stopConnectionTimers();
    nextRelay=nextHttp=null;
    const old=NET._ws;
    NET._ws=null;
    if(old)old.close();
    pending=null;
    NET._queue.length=0;
    NET.myPlayer=0;NET.code=null;NET.players=0;NET.ready={1:false,2:false};
    NET.available=NET.connected=false;
    attempt=0;
    notifyStatus();
  }
  function enter(code,create,savedToken){
    if(!/^[A-Z2-9]{8}$/.test(code))return window.onNetError?.("请输入正确的 8 位房间号");
    if(pending&&!NET.code&&(create||pending.code===code))return;
    resetRoom();
    lastFailure="";
    updateDirect(create?"":code);
    let token=savedToken;
    try{if(!create&&!token)token=sessionStorage.getItem(sessionKey(code))}catch{}
    let claim=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,"0")).join("");
    const key=sessionKey(code)+".claim";
    try{claim=sessionStorage.getItem(key)||claim;sessionStorage.setItem(key,claim)}catch{}
    pending={code,type:create?"create":token?"resume":"join",token,claim:token?undefined:claim};
    refreshRecovery();
    NET.connect();
  }
  function openCloud(){
    if(!pending||NET._ws)return;
    clearTimeout(retry);
    const url=SERVER_URL+"/"+pending.code;
    let ws;
    const preferHttp=window.document?.getElementById("prefer-http")?.checked;
    const useHttp=nextHttp ?? (preferHttp || direct);
    // Both HTTPS routes resolve the same authoritative room and seat.
    const viaRelay=nextRelay ?? (preferHttp && !direct);
    nextRelay=nextHttp=null;
    const relay="https://xin23106-grid-rooms.pages.dev/"+pending.code;
    try{ws=useHttp?httpTransport(viaRelay?relay:url):new WebSocket(url)}
    catch{ws=httpTransport(relay);ws.relay=true}
    ws.relay=!!(ws.relay || (ws.http && viaRelay));
    NET._ws=ws;
    if(ws.http||attempt)feedback("房间 "+pending.code+(ws.relay?" · 正在连接移动线路…":ws.http?" · 正在尝试 HTTPS 直连…":" · 正在重新连接…"));
    const timer=handshake=setTimeout(()=>{if(NET._ws===ws&&!NET.connected)ws.onclose({code:1006})},ws.http?12000:5000);
    ws.onopen=()=>{
      if(ws!==NET._ws)return;
      try{ws.send(JSON.stringify(pending))}catch{ws.onclose({code:1006})}
    };
    ws.onmessage=e=>{
      if(ws!==NET._ws)return;
      let msg;
      try{msg=JSON.parse(e.data);if(!msg?.type)throw Error()}
      catch{ws.onclose({code:1006});return}
      if(["state","start","error"].includes(msg.type))clearTimeout(actionTimer);
      if(msg.terminal){
        if(/过期|席位无效|无法恢复/.test(msg.message))invalidateSeat();
        resetRoom();window.onNetError?.(msg.message);return;
      }
      if(msg.type==="joined"){
        clearTimeout(timer);lastFailure="";
        // A briefly successful handshake must not erase the failure history.
        stableTimer=setTimeout(()=>{if(ws===NET._ws)attempt=0},20000);
        pending={type:"resume",code:msg.code,token:msg.token};
        rememberSeat(msg);
        NET.connected=NET.available=true;
      }
      if(msg.ready)NET.ready=msg.ready;
      if(msg.players!=null)NET.players=msg.players;
      if(!ws.http&&NET.connected)arm();
      if(msg.type==="pong"){notifyStatus();return}
      NET._onMessage(msg);
      if(ws.http&&NET.connected){
        const badge=window.document?.getElementById("conn-badge");
        if(badge&&!badge.textContent.includes("HTTPS"))badge.textContent+=ws.relay?" · HTTPS 移动线路":" · HTTPS 直连";
      }
    };
    ws.onclose=e=>{
      clearTimeout(timer);
      if(ws!==NET._ws)return;
      stopConnectionTimers();
      nextRelay=!ws.http;
      nextHttp=nextRelay||ws.relay;
      NET.connected=NET.available=false;NET._ws=null;
      if(ws.readyState<2)ws.close();
      notifyStatus();
      if(e.code===4001||e.code===4004){if(e.code===4004)invalidateSeat();resetRoom();window.onNetError?.(e.code===4001?"房间已在其他页面打开":"房间已过期");return}
      if(!pending)return;
      if(!NET.code&&attempt>=3){
        const reason=lastFailure||"连接超时";
        resetRoom();
        window.onNetError?.(reason+"。"+(direct?"请换用系统浏览器或其他网络重试。":"请尝试下方直连入口。"));return;
      }
      const delay=Math.min(6500,250*2**Math.min(attempt++,5))+Math.floor(Math.random()*180);
      if(NET.code){
        const badge=window.document?.getElementById("conn-badge");
        if(badge)badge.textContent="房间 "+NET.code+" · 正在重连 · "+(nextRelay?"移动线路":nextHttp?"HTTPS 直连":"实时线路")+" · 第 "+attempt+" 次";
      }
      retry=setTimeout(openCloud,delay);
    };
  }
  window.addEventListener("online",probe);
  window.navigator?.connection?.addEventListener?.("change",probe);
  window.addEventListener("storage",e=>{if(e.key===lastSeat)refreshRecovery()});
  window.addEventListener("pageshow",probe);
  window.document?.addEventListener("visibilitychange",probe);


  const NET = {
    available: false,
    connected: false,
    code: null,
    myPlayer: 0,
    ready: { 1: false, 2: false },
    players: 0,
    addresses: [],          // 服务器报告的局域网地址
    _ws: null,
    _queue: [],

    get cloud(){return cloud()},
    leaveCloud(){if(cloud())resetRoom()},
    get serverUrl() { return SERVER_URL; },
    defaultUrl,
    /* 设置服务器地址（留空恢复默认）；会保存并在重连后生效 */
    setUrl(u) {
      resetRoom();
      const val = normalizeUrl(u);
      SERVER_URL = val || defaultUrl();
      try { localStorage.setItem(KEY, val); } catch (e) {}
      this.available = false;
      this.connected = false;
      this.code = null;
      this.myPlayer = 0;
      if (this._ws) { try { this._ws.close(); } catch (e) {} }
      this._ws = null;
      notifyStatus();
      this.connect();
      return SERVER_URL;
    },

    connect() {
      if(cloud())return openCloud();
      if (this._ws) return;
      try {
        const ws = new WebSocket(SERVER_URL);
        this._ws = ws;
        // 用守卫避免旧 socket 的回调干扰新连接的状态
        ws.onopen = () => { if (this._ws !== ws) return; this.connected = true; this.available = true; this._flush(); notifyStatus(); };
        ws.onclose = () => { if (this._ws !== ws) return; this.connected = false; this.available = false; this._ws = null; notifyStatus(); };
        ws.onerror = () => { if (this._ws !== ws) return; this.connected = false; this.available = false; };
        ws.onmessage = (ev) => {
          if (this._ws !== ws) return;
          let msg;
          try { msg = JSON.parse(ev.data); } catch (e) { return; }
          this._onMessage(msg);
        };
      } catch (e) {
        this.available = false;
      }
    },
    createRoom() {
      if(cloud()){
        const chars="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
        return enter(Array.from(crypto.getRandomValues(new Uint8Array(8)),v=>chars[v%32]).join(""),true);
      }
      this._send({ type: "create" }); },
    joinRoom(code) { if(cloud())return enter(code,false); this._send({ type: "join", code }); },
    markReady() { this._send({ type: "ready" }); },
    sendAction(action) { this._send({ type: "action", action }); },
    requestState() { this._send({ type: "state?" }); },

    _send(obj) {
      if(cloud()&&(!this.connected||this._ws?.readyState!==1)){
        window.onNetError?.("正在重连，请稍后重新操作");return;
      }
      if (cloud()) {
        const ws=this._ws;
        if(!ws.http && obj.type==="action")watchAction(ws);
        try {ws.send(JSON.stringify(obj))} catch {ws.onclose({code:1006})}
        return;
      }
      if (this._ws && this._ws.readyState === 1) this._ws.send(JSON.stringify(obj));
      else { this._queue.push(obj); this.connect(); }
    },
    _flush() {
      const q = this._queue.slice();
      this._queue.length = 0;
      q.forEach((o) => this._send(o));
    },
    _onMessage(msg) {
      if (msg.type === "hello") {
        this.addresses = msg.addresses || [];
        notifyStatus();
      } else if (msg.type === "joined") {
        this.code = msg.code;
        if (msg.player) this.myPlayer = msg.player; // 仅在服务端明确下发时更新，避免被广播消息清空
        this.ready = msg.ready || { 1: false, 2: false };
        this.players = msg.players || 1;
        if (window.onNetJoined) window.onNetJoined(); // 新房间/重连：重置日志去重游标，随后由 onNetState 按权威状态重建
        if (window.onNetState && msg.state) window.onNetState(msg.state);
        notifyStatus();
      } else if (msg.type === "peer") {
        this.players = msg.players || this.players;
        notifyStatus();
      } else if (msg.type === "state") {
        if (window.onNetState) window.onNetState(msg.state);
      } else if (msg.type === "start") {
        if (window.onNetState) window.onNetState(msg.state);
        if (window.onNetStart) window.onNetStart();
      } else if (msg.type === "error") {
        if (window.onNetError) window.onNetError(msg.message);
      } else if (msg.type === "notice") {
        if (window.onNetNotice) window.onNetNotice(msg.message);
      }
    },
  };

  function notifyStatus() {
    refreshRecovery();
    if (window.onNetStatus) window.onNetStatus(NET);
  }

  // 页面加载后尝试连接（连不上也不影响离线游玩）
  NET.connect();
  window.NET = NET;
  const createBtn=window.document?.getElementById("create-room");
  if(createBtn && window.document.createElement){
    recoveryButton=window.document.createElement("button");
    recoveryButton.type="button";
    recoveryButton.className="menu-mini";
    recoveryButton.style.cssText="width:100%;margin:10px auto;color:#ffe2a4;min-height:42px";
    recoveryButton.onclick=()=>{
      const x=recentSeat();
      if(!cloud()||!x||pending)return refreshRecovery();
      const error=window.document.getElementById("room-error");
      if(error)error.hidden=true;
      enter(x.code,false,x.token);
      feedback("正在恢复房间 "+x.code+" …");
    };
    createBtn.after(recoveryButton);
    refreshRecovery();
  }
  const input=window.document?.getElementById("room-input");
  if(input){
    input.addEventListener("input",()=>updateDirect(input.value.trim().toUpperCase()));
    updateDirect("");
  }
})();
