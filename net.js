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
  let retry, attempt=0, pending=null;
  function resetRoom(){
    clearTimeout(retry);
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
  function enter(code,create){
    if(!/^[A-Z2-9]{8}$/.test(code))return window.onNetError?.("请输入正确的 8 位房间号");
    resetRoom();
    let token;
    try{if(!create)token=sessionStorage.getItem(sessionKey(code))}catch{}
    pending={code,type:create?"create":token?"resume":"join",token};
    NET.connect();
  }
  function openCloud(){
    if(!pending||NET._ws)return;
    clearTimeout(retry);
    const ws=NET._ws=new WebSocket(SERVER_URL+"/"+pending.code);
    const timer=setTimeout(()=>{if(NET._ws===ws&&!NET.connected)ws.close()},12000);
    ws.onopen=()=>{if(ws===NET._ws)ws.send(JSON.stringify(pending))};
    ws.onmessage=e=>{
      if(ws!==NET._ws)return;
      const msg=JSON.parse(e.data);
      if(msg.terminal){
        try{sessionStorage.removeItem(sessionKey(pending.code))}catch{}
        resetRoom();window.onNetError?.(msg.message);return;
      }
      if(msg.type==="joined"){
        clearTimeout(timer);attempt=0;
        pending={type:"resume",code:msg.code,token:msg.token};
        try{sessionStorage.setItem(sessionKey(msg.code),msg.token)}catch{}
        NET.connected=NET.available=true;
      }
      if(msg.ready)NET.ready=msg.ready;
      if(msg.players!=null)NET.players=msg.players;
      NET._onMessage(msg);
    };
    ws.onclose=e=>{
      clearTimeout(timer);
      if(ws!==NET._ws)return;
      NET.connected=NET.available=false;NET._ws=null;notifyStatus();
      if(e.code===4001||e.code===4004){resetRoom();window.onNetError?.(e.code===4001?"房间已在其他页面打开":"房间已过期");return}
      if(!pending)return;
      if(!NET.code&&attempt>=2){resetRoom();window.onNetError?.("连接失败，请检查网络后重试");return}
      retry=setTimeout(openCloud,Math.min(15000,800*2**Math.min(attempt++,5)));
    };
  }
  window.addEventListener("online",()=>{if(cloud()&&pending&&!NET._ws)openCloud()});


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
      if(cloud()&&(!this.connected||this._ws?.readyState!==WebSocket.OPEN)){
        window.onNetError?.("正在重连，请稍后重新操作");return;
      }
      if (this._ws && this._ws.readyState === WebSocket.OPEN) this._ws.send(JSON.stringify(obj));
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
    if (window.onNetStatus) window.onNetStatus(NET);
  }

  // 页面加载后尝试连接（连不上也不影响离线游玩）
  NET.connect();
  window.NET = NET;
})();
