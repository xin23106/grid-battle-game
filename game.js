if(!HEROES.some(h=>h.id==="zhouyu")) HEROES.push({
 id:"zhouyu",name:"周瑜",hp:5,icon:"🪭",tag:"火攻 · 连锁",sfx:"magic",desc:"羽扇引东风，铁锁连舟。先锁敌，再以火线封住去路。",
 skill:{name:"绽火",type:"zhouFire",uses:1,free:false,condition:"依次点选三格直线的两个端点",desc:"耗1步。在上、下、左、右任一方向紧邻的3×3区域选择完整一行、一列或对角线。贴边时范围沿边界向棋盘内侧平移，火线须完整占三格。接下来两个敌方回合开始时，火线上的敌人各受1点伤害。"},
 extraSkills:[{name:"铁锁",type:"zhouChain",uses:1,free:true,condition:"先选雷霆万钧范围内敌人，再选其相邻敌人（含斜向）",desc:"不耗步。连接两名敌方英雄，直到第二个敌方回合结束。每次一方受伤，另一方受到等同于实际掉血量的真实伤害，无视护盾、格挡、减伤、闪避。移动不断锁，传伤不再传导。"}]
});
function zhouPlans(k,u,p,type){
  const plans=[], seen=new Set();
  const inside=({r,c})=>r>=0&&r<6&&c>=0&&c<6;
  if(type==="zhouFire"){
    for(const [dr,dc] of DIRS){
      // 贴边时仅将横向跨度移入棋盘，前进方向仍从身前第一格起算。
      const center=n=>Math.max(1,Math.min(SIZE-2,n));
      const row=dc?center(p.r):p.r, col=dr?center(p.c):p.c;
      const point=(i,j)=>({r:row+dr*(i+1)+dc*j,c:col+dc*(i+1)+dr*j});
      function line(a,b){
        if(!inside(a)||!inside(b))return;
        const key=[a.r*6+a.c,b.r*6+b.c].sort().join("/");
        if(seen.has(key))return;
        seen.add(key);
        plans.push({a,b,cells:[a,{r:(a.r+b.r)/2,c:(a.c+b.c)/2},b]},{a:b,b:a,cells:[b,{r:(a.r+b.r)/2,c:(a.c+b.c)/2},a]});
      }
      for(let i=0;i<3;i++){
        line(point(i,-1),point(i,1));
        line(point(0,i-1),point(2,i-1));
      }
      line(point(0,-1),point(2,1));
      line(point(0,1),point(2,-1));
    }
  }else{
    const cells=[];
    for(let r=0;r<6;r++)for(let c=0;c<6;c++){
      const e=k.at(r,c);
      if(isUnit(e)&&e.player===3-u.player&&!e.isMinion&&e.heroId!=="minion"&&k.visible(e,u.player))cells.push({r,c,id:e.uid});
    }
    for(const a of cells){
      if(Math.abs(a.r-p.r)+Math.abs(a.c-p.c)>2)continue;
      for(const b of cells)if(b.id!==a.id&&Math.max(Math.abs(b.r-a.r),Math.abs(b.c-a.c))===1)
        plans.push({a,b,ids:[a.id,b.id]});
    }
  }
  return plans;
}
function zhouMatch(a,b){return a?.r===b?.r&&a?.c===b?.c}
function zhouCast(k,u,plan){
  if(plan.ids)k.list.splice(0,k.list.length,...k.list.filter(x=>!x.ids?.some(id=>plan.ids.includes(id))));
  k.list.push({owner:u.player,uid:u.uid,turns:2,ids:plan.ids,cells:plan.cells});
  k.log(plan.ids?"铁锁缠身 · 两个敌方回合内持续传伤":"绽火铺开 · 敌方回合开始时灼烧两次");
}
function zhouTick(k,player,start){
  const hit=new Set();
  for(const x of [...k.list]){
    if(x.owner===player||!!x.cells!==start)continue;
    if(start){
      const units=x.cells.map(p=>k.at(p.r,p.c));
      for(const e of units)if(isUnit(e)&&e.player===player&&!hit.has(e.uid)&&k.find(e.uid)){
        hit.add(e.uid);k.log("绽火 · "+heroDef(e.heroId).name+" 受到灼烧");
        k.burn(e,k.find(x.uid));
      }
    }
    if(--x.turns===0&&k.list.includes(x))k.list.splice(k.list.indexOf(x),1);
  }
}
function zhouShare(k,target,loss){
  if(!(loss>0))return;
  const link=k.list.find(x=>x.ids?.includes(target.uid));
  if(!link)return;
  const other=k.find(link.ids.find(id=>id!==target.uid));
  if(!other||other.hp<=0)return;
  const n=k.limit(other,loss),src=k.find(link.uid);
  if(n<=0)return;
  k.record(other,n,src);
  k.log("铁锁 · "+heroDef(other.heroId).name+" 受到 "+n+" 点真实伤害");
  k.credit(link.owner,Math.min(n,other.hp));
  other.hp-=n;
  if(other.hp<=0)k.kill(other,src);
  else k.awake(other);
}
function zhouUnlink(list,u){
  for(let i=list.length-1;i>=0;i--)if(list[i].ids?.includes(u.uid))list.splice(i,1);
}
let zhou=[];
function zhouLocal(){
 return {list:zhou,at:unitAt,visible:(e,p)=>!isMirror(e)&&!hiddenFrom(e,p),
 find:id=>board.flat().find(e=>isUnit(e)&&e.uid===id),log:addLog,
 burn:(e,u)=>applyDamage(e,1,"skill",u),limit:anchorLoss,
 record:(e,n,u)=>{cardsLocal().record(e,n,u);fx.push({...findPos(e),text:"铁锁 −"+n,kind:"skill"})},
 credit:(p,n)=>matchStats.damage[p]=(matchStats.damage[p]||0)+n,
 awake:checkDragonAwakening,kill:(e,u)=>handleUnitDeath(e,u,findPos(e))};
}
{
  const hero=HEROES.find(h=>h.id==="timewalker");
  if(hero){
    hero.passive={type:"passive",name:"时锚不灭",desc:"自己的时空锚点存在期间，时间行者受到伤害或失去生命时最低保留 1 点生命，可反复触发。当前生命不足 1 点时维持原值。锚点消失时保护立即结束，不会补扣伤害。"};
    for(const sk of [hero.skill,...(hero.extraSkills||[])]){
      sk.desc=sk.desc.replace("；若时间行者在回归前死亡，则不再回归","")+"锚点存在期间触发【时锚不灭】。";
    }
  }
}
if(!HEROES.some(h=>h.id==="trickster"))HEROES.push({ id:"trickster",name:"诡术师",icon:"🎭",hp:5,sfx:"magic",tag:"欺诈 · 反制",desc:"以假死诱敌，以纸牌收割。两项技能都不耗步，敌方只能看到受击结果。",
 passive:{type:"passive",name:"虚实",desc:"敌方看不到诡术师的剩余技能次数和反制状态。假死期间离开棋盘，敌方看到阵亡记录。"},
 skill:{name:"反",type:"trickReturn",uses:1,free:true,condition:"秘密开启，敌方回合结束后手动结算",desc:"不耗步。暗中记录敌方回合遭受的英雄伤害，下个己方回合再点一次，恢复实际损失并按攻击者分别返还伤害，含溢出伤害。环境伤害不计。致命一击可假死，原格被占则在最近空格复活，逾期未释放则阵亡。"},
 extraSkills:[{name:"假",type:"trickCard",uses:1,free:true,range:0,condition:"选择任意可见敌方英雄",desc:"不耗步。秘密造成 1 或 2 点伤害，可击杀。首次选 1 点可再发一次 1 点，可同回合更换目标。敌方仅见受伤结果。"}]}
);
/* =========================================================================
 * game.js —— 英雄战棋核心逻辑
 * -------------------------------------------------------------------------
 * 在原有“士兵棋”基础上做二次开发，保留：
 *   6×6 棋盘、左右半场、回合制（每回合操作 1 名己方单位、行动 1 次）、
 *   每方 3 名单位、移动 / 普通攻击 / 胜负判定等核心玩法。
 * 新增：
 *   · 英雄化改造（生命 5~8、专属技能、冷却、护盾、冰封）
 *   · 夹击机制（正交夹击 + 棋盘边界夹击 + 队友保护）
 *   · 技能系统、界面反馈、战斗日志
 * ========================================================================= */

/* ----------------------------- 常量 ----------------------------- */
const SIZE = 6;                    // 棋盘 6×6
const SIDE_COLS = 3;               // 玩家 1 占左侧 3 列
const SOLDIERS_PER_PLAYER = 3;     // 每方最多 3 名英雄
const BASE_ATTACK = 1;             // 普通攻击基础伤害
const FLANK_BONUS = 1;             // 夹击最小额外伤害（2 个夹击方向时 +1，方向更多则递增）

const DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
]; // 仅上下左右四个正交方向（不含斜对角）

const ELEMENTS = {
  thunder: { key: "thunder", name: "雷", skill: "雷罚", icon: "⚡", color: "#a78bfa", desc: "雷电之主同范围一名敌人受 0.5 伤并眩晕 1 回合。" },
  fire: { key: "fire", name: "火", skill: "火焰领域", icon: "🔥", color: "#fb923c", desc: "任意位置放置火焰 2 回合（可覆盖单位/障碍）；每回合灼烧九宫格内一名敌人 1 点。" },
  wood: { key: "wood", name: "木", skill: "木缚", icon: "🌿", color: "#4ade80", desc: "任意 2×2 区域：敌人受 0.5 伤并定身 2 回合。" },
  wind: { key: "wind", name: "风", skill: "风眼", icon: "🌪", color: "#a5f3fc", desc: "雷电之主同范围放置风眼 3 回合，每回合将 5×5 内敌人拉近 1 格；第一个碰到风眼的敌人额外受到 0.5 点伤害。" },
  water: { key: "water", name: "水", skill: "水之庇护", icon: "💧", color: "#60a5fa", desc: "保护一名友军 1 回合：无敌且不能行动；结束时九宫格反击 1 伤。" },
};
const ELEMENT_KEYS = Object.keys(ELEMENTS);

/* ----------------------------- DOM ----------------------------- */
const boardEl = document.getElementById("board");
const turnPlayerEl = document.getElementById("turn-player");
const turnHintEl = document.getElementById("turn-hint");
const p1CountEl = document.getElementById("p1-count");
const p2CountEl = document.getElementById("p2-count");
const overlayEl = document.getElementById("overlay");
const overlayTitleEl = document.getElementById("overlay-title");
const overlaySubEl = document.getElementById("overlay-sub");
const overlayStatsEl = document.getElementById("overlay-stats");
const overlayBtn = document.getElementById("overlay-btn");
const restartBtn = document.getElementById("restart");
const heroRosterEl = document.getElementById("hero-roster");
const rosterListEl = document.getElementById("roster-list");
const heroCardEl = document.getElementById("hero-card");
const skillBarEl = document.getElementById("skill-bar");
const skipBtn = document.getElementById("skip-btn");
const undoBtn = document.getElementById("undo-btn");
const logEl = document.getElementById("log");
const bgmEl = document.getElementById("bgm");
const bgmBtn = document.getElementById("bgm-btn");
const menuEl = document.getElementById("menu");
const menuHome = document.getElementById("menu-home");
const menuAi = document.getElementById("menu-ai");
const menuOnline = document.getElementById("menu-online");
const menuSettings = document.getElementById("menu-settings");
const menuBtn = document.getElementById("menu-btn");
const menuCloseEl = document.getElementById("menu-close");
const modeBadge = document.getElementById("mode-badge");
const connBadge = document.getElementById("conn-badge");
const readyRow = document.getElementById("ready-row");
const readyP1 = document.getElementById("ready-p1");
const readyP2 = document.getElementById("ready-p2");
const onlineStatus = document.getElementById("online-status");
const overlayMenuBtn = document.getElementById("overlay-menu");
const serverInputEl = document.getElementById("server-input");
const serverConnectEl = document.getElementById("server-connect");
const serverHintEl = document.getElementById("server-hint");
const shareRowEl = document.getElementById("share-row");
const shareInputEl = document.getElementById("share-input");
const shareHostRowEl = document.getElementById("share-host-row");
const shareHostSelEl = document.getElementById("share-host");
const shareHintEl = document.getElementById("share-hint");
const phoneRowEl = document.getElementById("phone-row");
const phoneInputEl = document.getElementById("phone-input");
const phoneHintEl = document.getElementById("phone-hint");
const talismanCardEl = document.getElementById("talisman-card");
const tzIconEl = document.getElementById("tz-icon");
const tzNameEl = document.getElementById("tz-name");
const tzDescEl = document.getElementById("tz-desc");
const talismanBtn = document.getElementById("talisman-btn");
const detailCardEl = document.getElementById("detail-card");
const dcIconEl = document.getElementById("dc-icon");
const dcNameEl = document.getElementById("dc-name");
const dcHpEl = document.getElementById("dc-hp");
const dcSkillsEl = document.getElementById("dc-skills");
const dcStatusEl = document.getElementById("dc-status");
const detailCloseEl = document.getElementById("detail-close");

/* ----------------------------- 状态 ----------------------------- */
let board = [];                    // board[r][c] = 单位对象 或 null
let mists = {};                    // "r_c" -> { turns, fresh, owner } 毒雾地形（不阻挡移动）
let blackFlames = {};              // "r_c" -> { turns, fresh, owner } 须佐·黑炎地形（不阻挡移动）
let meteors = [];                  // 天穹射手·天罚：尚未落下的陨星 [{id,r,c,owner,turns,damage,radius,...}]
let meteorSeq = 0;                 // 本地陨星事件序号
let crosses = [];                  // 亡灵之主·死亡十字架 [{id,r,c,player,heroId,deadUid}]
let crossSeq = 0;
let elementFields = [];             // 元素法师·火焰 / 风眼场地 [{id,kind,owner,r,c,turns}]
let elementFieldSeq = 0;
let elementCast = null;              // 五元/归一 当前待落点元素 { source, element, actorUid }
let timeAnchors = [];               // 时间行者·时空锚点 [{id,uid,owner,kind,r,c,castTurn,blastDone}]
let timeAnchorSeq = 0;
let holyDomains = [];                // 牧师·神圣加护领域 [{id,uid,owner,center,cells,turns}]
let holyDomainSeq = 0;
const SUMMON_DEFS = {
  minion: { id: "minion", name: "小亡灵", icon: "💀", hp: 2, tag: "亡灵召唤物", sfx: "undead",
    desc: "亡灵军团召唤物：2 点生命，普通攻击 1 点；可以移动、攻击、参与夹击，不能使用技能，死亡后直接移除且不再留下十字架。", skill: null },
  nether_lord: { id: "nether_lord", name: "幽冥领主", icon: "👹", hp: 4, tag: "中立领主", sfx: "undead", skill: null },
};
/* ---- 纯表现层：逻辑坐标与视觉坐标分离 ---- */
let visualPositions = new Map();   // uid -> { pos:{r,c}, snap:单位快照 }
let moveQueues = new Map();        // uid -> 排队中的移动 [{from,to,snap,heroId,player}]
let activeMoveUids = new Set();    // 正在播放移动动画的 uid
let unitFxQueue = [];              // 待播放的角色动作 {uid,type,delay}
let ghostLayerEl = null;           // 独立于棋盘重建的移动/死亡幽灵层
let visualFxToken = 0;             // 重开/重连时作废旧动画
let turnSerial = 0;                // 回合序号（用于记录潜行开始时间）
let phase = "placement";           // placement(布阵) / battle(对战) / over(结束)
let currentPlayer = 1;
let toPlace = SOLDIERS_PER_PLAYER;
let placedIds = { 1: [], 2: [] };  // 每方已选英雄 id（防重复）
let onlinePool = null;             // 联机随机选将：本人的候选英雄池（服务端下发，客户端不可指定）
let localPools = { 1: [], 2: [] };// 本地双人：每局随机抽取的候选英雄（每方 3 名）
let wildcards = { 1: 3, 2: 3 };    // 本地双人：每方 3 张选将卡（可任选英雄）
let onlineWildcards = 0;           // 联机：本人的选将卡剩余数量（服务端下发）
let onlineCardSlots = [];           // 联机：开局混合卡槽（英雄卡 / 选将卡，仅本人可见）
let onlineCanUndo = false;         // 联机：服务端是否允许本人悔棋（本回合且已有动作快照）
let wildcardMode = false;          // 选将卡：正在从全部英雄中任选
let pendingWildcard = false;       // 当前待放置英雄是否由选将卡指定
let history = [];                  // 悔棋：行动前快照栈
let historyBase = 0;               // 悔棋下界：当前回合开始时已有的快照数量（不能悔到上一回合）
let undoLocked = false;            // 本回合已出现龙魂判定，禁止悔棋重刷概率
let onlineLogSeq = 0;              // 联机：已合并的服务端日志最大 id（去重，避免重连/重复广播刷屏）
let bfxPrevSnap = null;            // 联机：上一份权威棋盘快照（用于派生表现事件，不改变任何状态）
let bfxPillarSnap = null;          // 联机：上一份石柱位置（用于升起 / 碎裂表现）
let bfxOnlineLogSeq = 0;           // 联机：表现层已消费的日志 id（横幅去重）
let onlinePlacementDone = { 1: false, 2: false }; // 联机布阵：双方是否已完成（仅状态，不含具体选择）
let pendingHero = null;            // 布阵阶段待放置的英雄 id
let selected = null;               // { r, c }
let moveTargets = [];
let attackTargets = [];
let skillTargets = [];
let skillMode = false;             // 是否处于“选择技能目标”状态
let winner = 0;
let logs = [];
let unitSeq = 1;
let fx = [];                       // 一次性飘字特效（渲染后清空）
let inputLockUntil = 0;            // 表现层输入锁（防止动画期间连点重复行动）
let turnFxExtra = false;           // 本次 beginTurn 是否是“行军令额外回合”
let turnFxSuppress = false;        // 自动跳过回合时抑制完整转场（避免动画连播）
/* 对局统计（真实数据，用于结算面板） */
let matchStats = { damage: { 1: 0, 2: 0 }, kills: { 1: 0, 2: 0 }, startedAt: 0, endedAt: 0, lastKiller: null };
/* 结算演出状态 */
let victorySeq = { active: false, played: false, resultShown: false, timers: [] };
let dashOptions = [];              // 阿修罗·剑圣：本次可选的突进方向

/* 游戏模式 / AI */
let gameMode = "local";            // "local" | "ai" | "online"
let aiPlayer = 2;                  // AI 控制的阵营
let aiDifficulty = "normal";       // "easy" | "normal" | "hard"
let aiThinking = false;
let netState = { connected: false, room: null, role: null }; // 联机状态（前端展示用）
let autoJoinRoom = "";             // 通过分享链接进入时待加入的房间号
let turnActionUsed = false;        // 本回合是否已使用“正常行动”（移动/普攻/普通技能）
let turnActionsMax = 1;            // 本回合行动上限（雷电之主强化时为 2）
let turnActionsLeft = 1;           // 本回合剩余行动机会
let turnActorUid = 0;              // 本回合可继续行动的英雄（强化时限定为该英雄）
let empowerTurnActive = false;     // 本回合是否为强化回合

/* ----------------------------- 锦囊系统状态 ----------------------------- */
let talisman = { 1: null, 2: null };   // 各自持有的锦囊 id（使用后置 null）
let talismanUsed = { 1: false, 2: false }; // 是否已使用
let talismanMode = null;               // 正在选择目标的锦囊 id
let talismanTargets = [];              // 当前锦囊的可选目标格
let omniPendingChoice = null;          // 全能锦囊等待目标选择时，已选中的普通锦囊 id
// Roll back the consumption cursor, never the revealed options.
let divineDraws = {1: [], 2: []};
let divineCursor = {1: 0, 2: 0};
let divineOffer = null;                // 请神令：{ player, options, choice }
let divineOfferDismissed = false;      // 请神令抽卡弹窗被主动关闭
let onlineTalismanChoice = null;       // 联机后手开局锦囊二选一：{ player, options }
let onlineTalismanChoicePending = false;
let talismanChoiceModal = null;        // 二选一弹窗 DOM
let talismanBuff = { assaultPlayer: 0, guardPlayer: 0, guardTurns: 0 }; // 猛攻令 / 坚守令 生效阵营与剩余对手回合
let extraMoves = 0;                    // （已废弃）行军令旧机制：本回合额外移动次数
let extraTurnPending = false;          // 行军令：本回合结束后，当前玩家额外获得一个完整回合
let graveyard = [];                    // 阵亡记录（供还魂令）
let reviveOptions = [];                // 还魂令：可复活的阵亡记录
let detailUnit = null;                 // 详情面板当前展示的英雄
let activeSkillIdx = 0;                // 当前选中英雄正在操作第几个技能
let skillSub = null;                    // 多段技能的子步骤（如“水调歌头”第一段的突进方向）
let chaseRefreshSeq = 0;               // 刺客·追猎：击杀刷新的序号（用于避免刷新被次数扣除覆盖）
let dragonMoveUnit = null;              // 龙胆：正在使用额外移动的龙人
let dragonMoveTargets = [];

/* ----------------------------- 工具 ----------------------------- */
function inBounds(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}
function territoryOf(c) {
  return c < SIDE_COLS ? 1 : 2;
}
function areaUnits(cells) {
  const units = new Set();
  for (const [r,c] of cells) {
    const v = unitAt(r,c);
    if (isUnit(v)) units.add(v);
  }
  return [...units];
}
function unitAt(r, c) {
  if (!inBounds(r, c)) return null;
  const cell = board[r][c];
  if (!cell) return null;
  if (cell.titanPart) return findUnitByUid(cell.ownerUid); // 2×2 泰坦的占位格，解析为锚点单位
  if (cell.pillar || cell.hammer) return null; // 石柱 / 战争之锤不是单位，不可被选中/攻击
  return cell;
}
function heroDef(id) {
  return getHeroById(id) || SUMMON_DEFS[id] || null;
}
function label(u) {
  if (!u) return "空格";
  if (isMirror(u)) return "玩家" + u.player + "·镜像";
  const d = heroDef(u.heroId);
  return "玩家" + u.player + "·" + ((d && d.name) || u.heroId || "单位");
}
function findPos(u) {
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++) if (board[r][c] === u) return { r, c };
  return null;
}
function unitsOf(player) {
  const list = [];
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++) {
      const u = board[r][c];
      if (u && u.player === player && !isMirror(u)) list.push(u);
    }
  return list;
}
function aliveCount(player) {
  return unitsOf(player).length;
}
function addLog(msg) {
  logs.push(msg);
  if (logs.length > 60) logs.shift();
}
function isTarget(list, r, c) {
  return list.some(([tr, tc]) => tr === r && tc === c);
}

/* ---------------- 阿修罗·锻剑：棋盘上的“剑刃”物体 ---------------- */
/* 剑刃是类似墙体的特殊物体：占据一格、阻挡移动、不可被攻击。
   只有阿修罗移动到该格时才会回收。 */
// Visual reactions never affect combat resolution or queued counterattacks.
function reactionFx(type, heroId, caster, target, extra) {
  if (!caster || !window.BFX || !window.BFX.cast) return;
  try { window.BFX.cast({ type, heroId, caster, target, ...extra }); }
  catch (err) { console.warn("Reaction animation", type, err); }
}
function isSword(cell) {
  return !!cell && cell.sword === true;
}
/* 石柱：独立临时地形对象（不是单位），阻挡移动/突进/传送/推击，不可被攻击 */
function isPillar(cell) {
  return !!cell && cell.pillar === true;
}
function isUnit(cell) {
  return !!cell && !cell.sword && !cell.pillar && !cell.hammer && !cell.titanPart;
}
function isHammer(cell) {
  return !!cell && cell.hammer === true;
}
function isTitanPart(cell) {
  return !!cell && cell.titanPart === true;
}
function isTitan(u) {
  return !!(u && !u.sword && u.size === 2);
}
function findUnitByUid(uid) {
  if (uid == null) return null;
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const u = board[r][c];
    if (u && u.uid === uid && isUnit(u)) return u;
  }
  return null;
}
function titanCellsForAnchor(tr, tc) {
  return [[tr, tc], [tr, tc + 1], [tr + 1, tc], [tr + 1, tc + 1]].filter(([r, c]) => inBounds(r, c));
}
function titanCells(u) {
  const p = findPos(u);
  return p && isTitan(u) ? titanCellsForAnchor(p.r, p.c) : (p ? [[p.r, p.c]] : []);
}
function titanPartAt(r, c, u) {
  const cell = inBounds(r, c) ? board[r][c] : null;
  return !!(cell && cell.titanPart && u && cell.ownerUid === u.uid);
}
function clearTitanFootprint(u) {
  if (!u) return;
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const cell = board[r][c];
    if (cell === u || (cell && cell.titanPart && cell.ownerUid === u.uid)) board[r][c] = null;
  }
}
function canTitanFit(u, tr, tc, pickOwnHammer) {
  if (!u) return false;
  for (const [r, c] of titanCellsForAnchor(tr, tc)) {
    if (!inBounds(r, c)) return false;
    const cell = board[r][c];
    if (cell === u || titanPartAt(r, c, u)) continue;
    if (!cell) continue;
    if (pickOwnHammer && isHammer(cell) && cell.owner === u.player) continue;
    return false;
  }
  return inBounds(tr, tc) && inBounds(tr + 1, tc + 1);
}
function placeTitanFootprint(u, tr, tc) {
  clearTitanFootprint(u);
  if (!u) return false;
  board[tr][tc] = u;
  for (const [r, c] of titanCellsForAnchor(tr, tc)) {
    if (r === tr && c === tc) continue;
    board[r][c] = { titanPart: true, ownerUid: u.uid };
  }
  return true;
}
function relocateUnitOnBoard(u, tr, tc) {
  if (!u || !inBounds(tr, tc)) return false;
  if (isTitan(u)) return placeTitanFootprint(u, tr, tc);
  const p = findPos(u);
  if (p) board[p.r][p.c] = null;
  board[tr][tc] = u;
  return true;
}
function endTitanForm(u, silent) {
  if (!u || !isTitan(u)) return;
  const p = findPos(u);
  clearTitanFootprint(u);
  u.size = 1;
  u.titanTurns = 0;
  if (p) {
    board[p.r][p.c] = u;
    if (!silent) addLog("🗿 " + label(u) + " 的泰坦之力结束，恢复 1×1 体型。");
    if (!silent && window.BFX) {
      try { window.BFX.cast({ type: "titanEnd", heroId: "hillking", caster: p }); } catch (e) { /* ignore */ }
    }
  }
}
function tickTitans(player) {
  for (const u of unitsOf(player)) {
    if (!isTitan(u) || isTimeStopped(u)) continue;
    u.titanTurns = Math.max(0, (u.titanTurns || 0) - 1);
    if (u.titanTurns <= 0) endTitanForm(u, false);
    else {
      const p = findPos(u);
      if (p) addLog("🗿 " + label(u) + " 的泰坦之力剩余 " + u.titanTurns + " 回合。");
    }
  }
}
/* ---------------- 元素法师·五元 / 归一 ---------------- */
function availableElements(u) {
  return ELEMENT_KEYS.filter((k) => !(u && Array.isArray(u.elementsUsed) && u.elementsUsed.includes(k)));
}
function closeElementPanel() {
  const el = document.querySelector(".element-overlay");
  if (el) el.remove();
}
function openElementPanel(u) {
  closeElementPanel();
  if (!u) return;
  const avail = availableElements(u);
  if (!avail.length) {
    addLog("五元：五种元素均已使用，无法继续选择。");
    return;
  }
  const ov = document.createElement("div");
  ov.className = "element-overlay";
  const cards = ELEMENT_KEYS.map((k) => {
    const e = ELEMENTS[k];
    const used = !avail.includes(k);
    return '<button class="element-card ' + (used ? "used" : "") + '" data-element="' + k + '" ' + (used ? "disabled" : "") + '>' +
      '<span class="element-icon" style="color:' + e.color + '">' + e.icon + "</span>" +
      '<span class="element-main"><b>' + e.name + " · " + e.skill + "</b><em>" + e.desc + "</em></span>" +
      (used ? '<small class="element-used">本局已使用</small>' : "") + "</button>";
  }).join("");
  ov.innerHTML = '<div class="element-panel" role="dialog" aria-modal="true">' +
    '<div class="element-head"><div><b>五元</b><span>选择本次释放的元素（已使用元素不可再选）</span></div><button class="element-cancel" type="button">取消</button></div>' +
    '<div class="element-grid">' + cards + "</div></div>";
  document.body.appendChild(ov);
  ov.querySelector(".element-cancel").addEventListener("click", () => { closeElementPanel(); render(); });
  ov.addEventListener("click", (ev) => { if (ev.target === ov) { closeElementPanel(); render(); } });
  ov.querySelectorAll(".element-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.disabled) return;
      const element = btn.getAttribute("data-element");
      closeElementPanel();
      beginElementTargeting(u, element, "mage");
    });
  });
}
function computeElementTargets(u, element) {
  const p = findPos(u);
  const out = [];
  if (!p) return out;
  if (element === "thunder") {
    for (const [rr, cc] of thunderRangeCells(p.r, p.c, true)) {
      const t = unitAt(rr, cc);
      if (t && t.player !== u.player && !hiddenFrom(t, u.player)) out.push([rr, cc]);
    }
  } else if (element === "fire") {
    // 火焰是独立场地，可以放在单位、石柱、锤子等实体所在的格子。
    for (let rr = 0; rr < SIZE; rr++) for (let cc = 0; cc < SIZE; cc++) out.push([rr, cc]);
  } else if (element === "wood") {
    for (let ar = 0; ar < SIZE - 1; ar++) for (let ac = 0; ac < SIZE - 1; ac++) {
      let has = false;
      for (const [rr, cc] of [[ar, ac], [ar, ac + 1], [ar + 1, ac], [ar + 1, ac + 1]]) {
        const t = unitAt(rr, cc);
        if (t && t.player !== u.player && !hiddenFrom(t, u.player)) { has = true; break; }
      }
      if (has) out.push([ar, ac]);
    }
  } else if (element === "wind") {
    for (const [rr, cc] of thunderRangeCells(p.r, p.c, true)) out.push([rr, cc]);
  } else if (element === "water") {
    for (const v of unitsOf(u.player)) {
      const vp = findPos(v);
      if (vp) out.push([vp.r, vp.c]);
    }
  }
  return out;
}
function beginElementTargeting(u, element, source) {
  if (!u || !ELEMENTS[element]) return false;
  if (source === "mage" && (u.elementsUsed || []).includes(element)) {
    addLog("五元：该元素本局已经使用过。");
    return false;
  }
  if (source === "inherited" && (u.inheritedElement !== element || u.inheritedElementUsed)) {
    addLog("归一元素：该元素已经使用或不存在。");
    return false;
  }
  const targets = computeElementTargets(u, element);
  if (!targets.length) {
    addLog("【" + ELEMENTS[element].skill + "】当前没有合法目标。");
    elementCast = null;
    skillMode = false;
    skillTargets = [];
    render();
    return false;
  }
  elementCast = { source, element, actorUid: u.uid };
  skillTargets = targets;
  dashOptions = [];
  skillMode = true;
  moveTargets = [];
  attackTargets = [];
  render();
  addLog("请选择【" + ELEMENTS[element].skill + "】的目标位置。");
  return true;
}
function activateInheritedElement(u) {
  if (!u || !u.inheritedElement || u.inheritedElementUsed) return;
  if (phase !== "battle" || u.player !== currentPlayer || isDisabled(u)) return;
  selected = findPos(u);
  activeSkillIdx = 0;
  beginElementTargeting(u, u.inheritedElement, "inherited");
}
function useElementEffect(u, tr, tc, cast) {
  if (!u || !cast || !findPos(u)) return false;
  const element = cast.element;
  const p = findPos(u);
  if (!ELEMENTS[element]) return false;
  const enemyAt = (r, c) => {
    const t = unitAt(r, c);
    return t && t !== u && t.player !== u.player ? t : null;
  };
  if (element === "thunder") {
    if (!inThunderRange(tr, tc, p.r, p.c)) { addLog("雷罚：目标不在范围内。"); render(); return false; }
    const t = enemyAt(tr, tc);
    if (!t || hiddenFrom(t, u.player)) { addLog("雷罚：请选择范围内的敌方英雄。"); render(); return false; }
    applyDamage(t, 0.5, "skill", u);
    if (findPos(t)) {
      const r = applyNegativeStatus(t, "stun", { turns: 1, label: "雷罚·眩晕" });
      addLog("⚡ 雷罚命中 " + label(t) + "，造成 0.5 点伤害" + (r.applied ? "并眩晕 1 回合。" : "（控制被抵抗）。"));
    } else addLog("⚡ 雷罚命中 " + label(t) + "，造成 0.5 点伤害。");
    if (window.BFX) {
      try { window.BFX.cast({ type: "elementThunder", heroId: "mage", caster: p, target: { r: tr, c: tc } }); } catch (e) { /* ignore */ }
    }
  } else if (element === "fire") {
    if (!inBounds(tr, tc)) { addLog("火焰领域：请选择棋盘上的合法位置。"); render(); return false; }
    const f = { id: ++elementFieldSeq, kind: "fire", owner: u.player, r: tr, c: tc, turns: 2 };
    elementFields.push(f);
    addLog("🔥 火焰领域生成于 (" + (tr + 1) + "," + (tc + 1) + ")，持续 2 回合。");
    if (window.BFX) {
      try { window.BFX.cast({ type: "elementFire", heroId: "mage", caster: { r: tr, c: tc } }); } catch (e) { /* ignore */ }
    }
  } else if (element === "wood") {
    if (!inBounds(tr, tc) || !inBounds(tr + 1, tc + 1)) { addLog("木缚：请选择合法 2×2 区域。"); render(); return false; }
    const cells = [[tr, tc], [tr, tc + 1], [tr + 1, tc], [tr + 1, tc + 1]];
    const victims = [];
    for (const [rr, cc] of cells) {
      const t = enemyAt(rr, cc);
      if (t && !victims.some((x) => x.uid === t.uid)) victims.push(t);
    }
    if (!victims.length) { addLog("木缚：该 2×2 区域没有敌人。"); render(); return false; }
    for (const t of victims) {
      applyDamage(t, 0.5, "skill", u);
      if (findPos(t)) applyNegativeStatus(t, "root", { turns: 2, label: "木缚·定身" });
    }
    addLog("🌿 木缚命中 " + victims.length + " 名敌人，造成 0.5 点伤害并定身 2 回合。");
    if (window.BFX) {
      try { window.BFX.cast({ type: "elementWood", heroId: "mage", caster: p, target: { r: tr, c: tc }, cells }); } catch (e) { /* ignore */ }
    }
  } else if (element === "wind") {
    if (!inThunderRange(tr, tc, p.r, p.c)) { addLog("风眼：落点不在范围内。"); render(); return false; }
    const f = { id: ++elementFieldSeq, kind: "wind", owner: u.player, r: tr, c: tc, turns: 3, triggered: false, hitUid: null };
    elementFields.push(f);
    addLog("🌪 风眼生成于 (" + (tr + 1) + "," + (tc + 1) + ")，持续 3 回合。");
    if (window.BFX) {
      try { window.BFX.cast({ type: "elementWind", heroId: "mage", caster: { r: tr, c: tc } }); } catch (e) { /* ignore */ }
    }
  } else if (element === "water") {
    const t = unitAt(tr, tc);
    if (!t || isMirror(t) || t.player !== u.player) { addLog("水之庇护：请选择己方存活英雄。"); render(); return false; }
    t.waterGuard = { casterUid: u.uid, casterPlayer: u.player };
    addLog("💧 " + label(u) + " 为 " + label(t) + " 施加【水之庇护】，持续到其下一回合开始。");
    if (window.BFX) {
      const tp = findPos(t);
      if (tp) {
        try { window.BFX.cast({ type: "elementWater", heroId: "mage", caster: p, target: tp }); } catch (e) { /* ignore */ }
      }
    }
  }
  if (cast.source === "mage") {
    u.elementsUsed = u.elementsUsed || [];
    if (!u.elementsUsed.includes(element)) u.elementsUsed.push(element);
    const cur = skillUsesLeft(u, 0);
    if (cur !== Infinity) setSkillUsesLeft(u, 0, Math.max(0, cur - 1));
    u.skillTurnUsed = u.skillTurnUsed || {};
    u.skillTurnUsed[0] = turnSerial;
  } else {
    u.inheritedElementUsed = true;
  }
  elementCast = null;
  afterAction(u, true);
  return true;
}

function triggerElementLegacy(u, pos) {
  if (!u || u.heroId !== "mage" || u.elementLegacyUsed) return;
  const allies = unitsOf(u.player).filter((v) => v !== u && findPos(v));
  if (!allies.length) {
    addLog("🔮 元素法师阵亡，但没有存活友军可继承元素，【归一】未触发。");
    return;
  }
  u.elementLegacyUsed = true;
  const element = ELEMENT_KEYS[Math.floor(Math.random() * ELEMENT_KEYS.length)];
  const target = allies[Math.floor(Math.random() * allies.length)];
  target.inheritedElement = element;
  target.inheritedElementUsed = false;
  addLog("🔮 归一触发：" + label(u) + " 的元素化为【" + ELEMENTS[element].name + "】，融入 " + label(target) + "。");
  if (window.BFX) {
    try {
      window.BFX.cast({ type: "elementLegacy", heroId: "mage", caster: pos, target: findPos(target), element });
    } catch (e) { /* ignore */ }
  }
}

/* ---------------- 元素法师·水之庇护 / 元素场地 ---------------- */
function resolveWaterGuard(u) {
  if (!u || !u.waterGuard) return;
  const p = findPos(u);
  u.waterGuard = null;
  if (!p) return;
  addLog("💧 " + label(u) + " 的水之庇护结束，水幕爆裂。");
  if (window.BFX) {
    try { window.BFX.cast({ type: "waterBurst", heroId: "mage", caster: p }); } catch (e) { /* ignore */ }
  }
  const hit = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const t = unitAt(p.r + dr, p.c + dc);
    if (t && t.player !== u.player && !hit.includes(t.uid)) {
      hit.push(t.uid);
      applyDamage(t, 1, "skill", u);
    }
  }
  addLog("💥 水之庇护反击：九宫格内命中 " + hit.length + " 名敌人。");
}
function resolveWaterGuards(player) {
  for (const u of unitsOf(player)) resolveWaterGuard(u);
}
function tickElementFields(player) {
  for (const f of elementFields.slice()) {
    if (f.owner !== player) continue;
    if (f.kind === "fire") {
      const cells = [];
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (inBounds(f.r + dr, f.c + dc)) cells.push([f.r + dr, f.c + dc]);
      }
      const foes = [];
      for (const [rr, cc] of cells) {
        const t = unitAt(rr, cc);
        if (t && t.player !== f.owner && !foes.some((x) => x.uid === t.uid)) foes.push(t);
      }
      foes.sort((a, b) => (a.hp - b.hp) || (a.uid - b.uid));
      if (foes.length) {
        const t = foes[0];
        applyDamage(t, 1, "skill", null);
        addLog("🔥 火焰领域灼烧 " + label(t) + "（1 点伤害）。");
      } else {
        addLog("🔥 火焰领域内没有敌人。");
      }
      f.turns -= 1;
      if (f.turns <= 0) {
        elementFields = elementFields.filter((x) => x.id !== f.id);
        addLog("🔥 火焰领域熄灭。");
      }
    } else if (f.kind === "wind") {
      const pulls = [];
      for (const u of unitsOf(f.owner === 1 ? 2 : 1)) {
        if (isWaterGuarded(u) || isTitan(u)) continue;
        const p = findPos(u);
        if (!p || Math.abs(p.r - f.r) > 2 || Math.abs(p.c - f.c) > 2) continue;
        const dr = Math.sign(f.r - p.r), dc = Math.sign(f.c - p.c);
        const opts = [[dr, dc], [dr, 0], [0, dc]].filter(([a, b]) => (a || b));
        let moved = false;
        for (const [a, b] of opts) {
          const nr = p.r + a, nc = p.c + b;
          if (!inBounds(nr, nc) || board[nr][nc]) continue;
          if (isTitan(u)) break;
          board[nr][nc] = u; board[p.r][p.c] = null; moved = true;
          u.statuses = u.statuses || {};
          u.statuses.windPull = { kind: "windPull", label: "风眼牵引", turns: 1 };
          pulls.push({ u, from: p, to: { r: nr, c: nc } });
          break;
        }
        if (!moved) { /* 被阻挡，保持原位 */ }
      }
      for (const q of pulls) {
        if (window.BFX) window.BFX.knockback({ from: q.from, to: q.to, color: window.BFX.heroColor(q.u.heroId) });
      }
      if (!f.triggered) {
        const center = unitAt(f.r, f.c);
        if (center && center.player !== f.owner && !isTitan(center)) {
          f.triggered = true;
          f.hitUid = center.uid;
          applyDamage(center, 0.5, "skill", null);
          addLog("🌪 风眼第一个接触者：" + label(center) + " 受到 0.5 点风压伤害。");
        }
      }
      f.turns -= 1;
      if (f.turns <= 0) {
        elementFields = elementFields.filter((x) => x.id !== f.id);
        addLog("🌪 风眼消散。");
      }
    }
  }
}

/* ---------------- 龙骑士·觉醒 / 直线龙息普攻 / 两种冲阵 ---------------- */
function isDragonknight(u) {
  return !!(u && u.heroId === "dragonknight");
}
function isDragonForm(u) {
  return isDragonknight(u) && (u.dragonForm === "ice" || u.dragonForm === "fire");
}
function isDragonIce(u) {
  return isDragonknight(u) && u.dragonForm === "ice";
}
function isDragonFire(u) {
  return isDragonknight(u) && u.dragonForm === "fire";
}
/* 人形态冲阵：撞到第一个英雄/障碍前停止；友军与障碍均阻挡。 */
function dragonChargePlans(u) {
  const p = findPos(u);
  if (!p) return [];
  const out = [];
  for (const [dr, dc] of DIRS) {
    let dest = { r: p.r, c: p.c }, hit = null;
    const path = [];
    for (let k = 1; k <= 3; k++) {
      const nr = p.r + dr * k, nc = p.c + dc * k;
      if (!inBounds(nr, nc)) break;
      const raw = board[nr][nc];
      const t = unitAt(nr, nc);
      if (t && t !== u) {
        if (t.player !== u.player) hit = { unit: t, r: nr, c: nc };
        break;
      }
      if (raw) break;
      dest = { r: nr, c: nc };
      path.push([nr, nc]);
    }
    if (hit || dest.r !== p.r || dest.c !== p.c) {
      out.push({ dir: [dr, dc], path, dest, hit, target: hit ? { r: hit.r, c: hit.c } : { r: dest.r, c: dest.c } });
    }
  }
  return out;
}
/* 龙形态冲阵：穿越一切；落点为 3 格内最远的合法空格。 */
function dragonBreachPlans(u) {
  const p = findPos(u);
  if (!p) return [];
  const out = [];
  for (const [dr, dc] of DIRS) {
    let landing = { r: p.r, c: p.c };
    let landingIdx = 0;
    const fullPath = [[p.r, p.c]];
    for (let k = 1; k <= 3; k++) {
      const nr = p.r + dr * k, nc = p.c + dc * k;
      if (!inBounds(nr, nc)) break;
      fullPath.push([nr, nc]);
      if (!board[nr][nc]) {
        landing = { r: nr, c: nc };
        landingIdx = fullPath.length - 1;
      }
    }
    if (landing.r === p.r && landing.c === p.c) continue;
    const path = fullPath.slice(0, landingIdx + 1);
    out.push({ dir: [dr, dc], path, dest: landing, hit: null, target: { r: landing.r, c: landing.c } });
  }
  return out;
}
function dragonBreachCells(from, to) {
  if (!from || !to) return [];
  const dr = Math.sign(to.r - from.r), dc = Math.sign(to.c - from.c);
  if (dr && dc) return [];
  const path = [];
  const steps = Math.abs(to.r - from.r) + Math.abs(to.c - from.c);
  for (let k = 0; k <= steps; k++) path.push([from.r + dr * k, from.c + dc * k]);
  const pdr = dr !== 0 ? 0 : 1, pdc = dr !== 0 ? 1 : 0;
  const cells = [];
  for (const [r, c] of path) {
    for (let o = -1; o <= 1; o++) {
      const rr = r + pdr * o, cc = c + pdc * o;
      if (inBounds(rr, cc)) cells.push([rr, cc]);
    }
  }
  return cells;
}

function applyDragonFormLocal(u, form, silent) {
  if (!u || !["ice", "fire"].includes(form)) return false;
  u.dragonForm = form;
  u.dragonAwakened = true;
  u.dragonPending = false;
  if (!silent) {
    addLog("🐉 " + label(u) + " 觉醒为" + (form === "ice" ? "【冰龙】" : "【火龙】") + "形态。");
    const p = findPos(u);
    if (p && window.BFX) {
      try { window.BFX.cast({ type: "dragonAwaken", heroId: "dragonknight", caster: p, form }); } catch (e) { /* ignore */ }
    }
    if (window.SFX) window.SFX.play("buffUp", { hero: "dragonknight" });
  }
  return true;
}
function chooseDragonFormAI(u) {
  if (!u || !u.dragonPending) return false;
  const foes = unitsOf(u.player === 1 ? 2 : 1).filter((v) => v && !v.sword);
  const p = findPos(u);
  let adjacent = 0, canBurnKill = 0;
  for (const v of foes) {
    const vp = findPos(v);
    if (!p || !vp) continue;
    const d = Math.abs(vp.r - p.r) + Math.abs(vp.c - p.c);
    if (d <= 1) adjacent++;
    if (v.hp <= 2 && d <= 3) canBurnKill++;
  }
  // 生存压力大时优先冰龙；能快速击杀或局面安全时选火龙。
  const form = (u.hp <= 2 || adjacent >= 2) && !(canBurnKill >= 2 && u.hp >= 3) ? "ice" : "fire";
  return applyDragonFormLocal(u, form, false);
}
function checkDragonAwakening(u) {
  if (!isDragonknight(u) || u.dragonAwakened || u.dragonPending || u.dragonForm !== "human") return false;
  if (!(u.hp > 0) || u.hp > 3) return false;
  u.dragonPending = true;
  addLog("🐉 " + label(u) + " 生命降至 3 点，龙魂觉醒！请选择冰龙或火龙形态。");
  if (gameMode === "ai" && u.player === aiPlayer) chooseDragonFormAI(u);
  return true;
}

/* ---------------- 满月狼王·双形态 / 穿越普攻 / 两段冲刺 ---------------- */
function isWolfking(u) {
  return !!(u && u.heroId === "wolfking");
}
function isWolfHuman(u) {
  return isWolfking(u) && u.wolfForm !== "wolf";
}
function wolfHumanLanding(u, target) {
  const p = findPos(u);
  if (!p || !target) return null;
  for (const [dr,dc] of DIRS) {
    let r = p.r + dr, c = p.c + dc;
    if (unitAt(r,c) !== target) continue;
    do { r += dr; c += dc; } while (unitAt(r,c) === target);
    if (inBounds(r,c) && !board[r][c]) return {r,c};
  }
  return null;
}
function wolfHumanCanAttack(u, target) {
  if (!isWolfHuman(u) || !target || target.player === u.player) return false;
  if (Array.isArray(u.wolfHumanTargets) && u.wolfHumanTargets.includes(target.uid)) return false;
  return !!wolfHumanLanding(u, target);
}
function wolfDashPlans(u) {
  const p = findPos(u);
  if (!p) return [];
  const out = [];
  for (const [dr, dc] of DIRS) {
    let dest = { r: p.r, c: p.c };
    let hit = null;
    const path = [];
    for (let k = 1; k <= 2; k++) {
      const nr = p.r + dr * k, nc = p.c + dc * k;
      if (!inBounds(nr, nc)) break;
      const cell = board[nr][nc];
      const target = unitAt(nr, nc);
      if (target && target !== u) {
        if (target.player === u.player) break;
        hit = { unit: target, r: nr, c: nc };
        break;
      }
      if (cell) break;
      dest = { r: nr, c: nc };
      path.push([nr, nc]);
    }
    if (hit || dest.r !== p.r || dest.c !== p.c) {
      out.push({
        dir: [dr, dc],
        path,
        dest,
        hit,
        target: hit ? { r: hit.r, c: hit.c } : { r: dest.r, c: dest.c },
      });
    }
  }
  return out;
}
function wolfSecondPlans(u) {
  const anchor = u && u.wolfDashAnchor;
  const p = findPos(u);
  if (!anchor || !p) return [];
  const out = [];
  for (const [dr, dc] of DIRS) {
    for (let k = 1; k <= 2; k++) {
      const rr = anchor.r + dr * k, cc = anchor.c + dc * k;
      if (!inBounds(rr, cc)) break;
      if (rr === p.r && cc === p.c) continue;
      const raw = board[rr][cc];
      const t = unitAt(rr, cc);
      let dest = null, hit = null;
      if (!raw) {
        dest = { r: rr, c: cc };
      } else if (t && t.player !== u.player) {
        // 选中十字架上的敌人：落到该臂上前一格（必要时留在原地）并造成第二段伤害。
        const prev = k === 1 ? anchor : { r: anchor.r + dr * (k - 1), c: anchor.c + dc * (k - 1) };
        if (prev.r === p.r && prev.c === p.c) dest = { r: p.r, c: p.c };
        else if (prev.r === anchor.r && prev.c === anchor.c) dest = { r: p.r, c: p.c };
        else if (!board[prev.r][prev.c]) dest = prev;
        else dest = { r: p.r, c: p.c };
        hit = { unit: t, r: rr, c: cc };
      } else {
        continue;
      }
      const path = [];
      for (let i = 0; i <= k; i++) path.push([anchor.r + dr * i, anchor.c + dc * i]);
      out.push({ dir: [dr, dc], path, dest, hit, target: { r: rr, c: cc }, anchor: { r: anchor.r, c: anchor.c } });
    }
  }
  return out;
}
function wolfDashPlanForTarget(u, tr, tc, stage) {
  const plans = stage === 1 ? wolfSecondPlans(u) : wolfDashPlans(u);
  return plans.find((p) => p.target.r === tr && p.target.c === tc) ||
    plans.find((p) => (p.hit && p.hit.r === tr && p.hit.c === tc) || (p.dest.r === tr && p.dest.c === tc)) || null;
}

/* ---------------- 护卫·舍身守护 / 命运羁绊 ---------------- */
function bondGuardianFor(target) {
  return target && target.bondGuardianUid != null ? findUnitByUid(target.bondGuardianUid) : null;
}
function swapUnitPositions(a, b) {
  if (!a || !b || a === b || isTitan(a) || isTitan(b)) return false;
  const pa = findPos(a), pb = findPos(b);
  if (!pa || !pb) return false;
  if (pa.r === pb.r && pa.c === pb.c) return false;
  board[pa.r][pa.c] = b;
  board[pb.r][pb.c] = a;
  return true;
}
function clearGuardianEffectsForDeath(u) {
  if (!u) return;
  const deadUid = u.uid;
  for (const other of unitsOf(1).concat(unitsOf(2))) {
    if (other.guardMark && other.guardMark.guardianUid === deadUid) other.guardMark = null;
    if (other.bondGuardianUid === deadUid) other.bondGuardianUid = null;
    if (other.bondTargetUid === deadUid) other.bondTargetUid = null;
  }
  const g = findUnitByUid(u.bondGuardianUid);
  if (g && g.bondTargetUid === deadUid) g.bondTargetUid = null;
  const t = u.bondTargetUid != null ? findUnitByUid(u.bondTargetUid) : null;
  if (t && t.bondGuardianUid === deadUid) t.bondGuardianUid = null;
  u.guardMark = null;
  u.bondTargetUid = null;
  u.bondGuardianUid = null;
}
function tickGuardianMarks() {
  for (const u of unitsOf(1).concat(unitsOf(2))) {
    if (!u.guardMark) continue;
    if (u.guardMark.untilTurn != null && turnSerial >= u.guardMark.untilTurn) {
      u.guardMark = null;
      addLog("🛡 " + label(u) + " 的【守护标记】到期消失。");
    }
  }
}

/* ---------------- 山丘之王·战争之锤实体 ---------------- */
function hammerAt(r, c) {
  const cell = inBounds(r, c) ? board[r][c] : null;
  return isHammer(cell) ? cell : null;
}
function findHammer(owner) {
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const cell = board[r][c];
    if (isHammer(cell) && (owner == null || cell.owner === owner)) return { r, c, cell };
  }
  return null;
}
function removeHammer(owner) {
  const h = findHammer(owner);
  if (!h || !hammerAt(h.r, h.c)) return false;
  board[h.r][h.c] = null;
  return true;
}
function placeHammer(owner, ownerUid, r, c) {
  if (!inBounds(r, c) || board[r][c]) return false;
  board[r][c] = { hammer: true, owner, ownerUid, uid: unitSeq++ };
  return true;
}
function pickupHammerAt(u, cells) {
  if (!u || u.heroId !== "hillking") return false;
  const check = cells && cells.length ? cells : [[findPos(u)?.r, findPos(u)?.c]];
  for (const [r, c] of check) {
    const h = hammerAt(r, c);
    if (!h || h.owner !== u.player) continue;
    board[r][c] = null;
    u.hammerBuff = true;
    addLog("🔨 " + label(u) + " 捡起战争之锤，下一次普通攻击 +1。");
    if (window.SFX) window.SFX.play("heavy", { hero: "hillking" });
    if (window.BFX) {
      try {
        const p = findPos(u);
        if (p) window.BFX.cast({ type: "hammerPickup", heroId: "hillking", caster: p, target: { r, c } });
      } catch (e) { /* ignore */ }
    }
    return true;
  }
  return false;
}
function pushUnitToAdjacent(tgt) {
  if (!tgt || isFormImmune(tgt) || !findPos(tgt)) return null;
  const p = findPos(tgt);
  const dirs = DIRS.slice().sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  for (const [dr, dc] of dirs) {
    const nr = p.r + dr, nc = p.c + dc;
    if (!inBounds(nr, nc) || board[nr][nc]) continue;
    if (isTitan(tgt)) {
      if (!canTitanFit(tgt, nr, nc, false)) continue;
      placeTitanFootprint(tgt, nr, nc);
    } else {
      board[nr][nc] = tgt; board[p.r][p.c] = null;
    }
    if (window.BFX) window.BFX.knockback({ from: p, to: { r: nr, c: nc }, color: window.BFX.heroColor(tgt.heroId) });
    return { r: nr, c: nc };
  }
  return null;
}
function hammerCrossCells(r, c) {
  return [[r, c], ...DIRS.map(([dr, dc]) => [r + dr, c + dc])].filter(([rr, cc]) => inBounds(rr, cc));
}
function hammerLandingLegal(r, c, player) {
  if (!inBounds(r, c)) return false;
  const cell = board[r][c];
  if (!cell) return true;
  if (isUnit(cell) && cell.player !== player && !isTitan(cell)) return !!findAdjacentFreeFor(cell, r, c);
  return false;
}
function findAdjacentFreeFor(unit, r, c) {
  const p = findPos(unit) || { r, c };
  for (const [dr, dc] of DIRS) {
    const nr = p.r + dr, nc = p.c + dc;
    if (!inBounds(nr, nc) || board[nr][nc]) continue;
    if (isTitan(unit) && !canTitanFit(unit, nr, nc, false)) continue;
    return { r: nr, c: nc };
  }
  return null;
}
function hasSwordPassive(u) {
  return !!(u && !u.sword && hasPassiveEffect(u, "asura", "锻剑"));
}
function hasAsuraAlive() {
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++) {
      const u = board[r][c];
      if (hasSwordPassive(u)) return true;
    }
  return false;
}
function spawnSword(r, c) {
  // 拥有【锻剑】被动的英雄存活时才生成；同一格只能有一个物体
  if (!hasAsuraAlive()) return false;
  if (!inBounds(r, c) || board[r][c]) return false;
  board[r][c] = { sword: true, uid: unitSeq++ };
  if (window.BFX) window.BFX.swordSpawn(r, c);
  return true;
}
function collectSwordAt(r, c, unit) {
  if (hasSwordPassive(unit) && isSword(board[r][c])) {
    unit.swords = (unit.swords || 0) + 1;
    return true;
  }
  return false;
}
function sfxOf(u) {
  const d = u && heroDef(u.heroId);
  return (d && d.sfx) || "sword";
}
/* 「不耗步」技能判定：perTurn（如剑圣）或 free:true（如骑士横扫 / 守卫铁壁）不占用行动机会 */
function isFreeSkill(s) {
  return !!(s && (s.perTurn || s.free));
}
function heroHasFreeUses(u) {
  // 仅“每回合型”（剑圣）会让回合在行动后继续保持开放
  if (!u || u.sword) return false;
  const skills = unitSkills(u);
  return skills.some((s, i) => s.perTurn && skillUsesLeft(u, i) > 0);
}
/* 技能是否消耗“剑”，以及是否支付得起 */
function skillSwordCost(s) {
  return (s && s.costSwords) || 0;
}
function canPaySwords(u, s) {
  const c = skillSwordCost(s);
  return c === 0 || (u && (u.swords || 0) >= c);
}

/* ---------------- 霸体 / 负面状态 / 孤胆 ---------------- */
function isPassiveSkill(s) {
  return !!(s && s.type === "passive");
}
/* 英雄的全部可配置技能（含 extraSkills） */
function heroSkills(def) {
  if (!def) return [];
  return [def.skill, ...(def.extraSkills || [])].filter(Boolean);
}
/* 单位实际拥有的技能：英雄原始技能 + 窃神复制技能（追加在末尾，索引稳定） */
function unitSkills(u) {
  const def = u ? heroDef(u.heroId) : null;
  const base = heroSkills(def);
  if (!u) return base;
  const extra = [];
  if (u.copiedSkill) extra.push(u.copiedSkill);
  if (u.divineSkill) extra.push(u.divineSkill);
  return extra.length ? base.concat(extra) : base;
}
/* 当前正在操作的技能（默认为第 0 个） */
function activeSkillOf(u) {
  if (!u) return null;
  const skills = unitSkills(u);
  return skills[activeSkillIdx] || skills[0] || null;
}
/* 英雄原始被动技能列表（支持多个） */
function heroPassives(def) {
  if (!def) return [];
  if (def.passives && def.passives.length) return def.passives;
  return def.passive ? [def.passive] : [];
}
function normalizePassiveSkill(p) {
  if (!p) return null;
  return Object.assign({ uses: 0 }, p, { type: "passive", passive: true });
}
/* 单位实际拥有的被动：原始被动 + 复制到的被动 */
function heroPassivesForUnit(u) {
  if (!u) return [];
  const out = heroPassives(heroDef(u.heroId)).slice();
  for (const cp of [u.copiedSkill, u.divineSkill]) {
    if (cp && isPassiveSkill(cp)) {
      if (!out.some((p) => p && p.name === cp.name)) out.push(cp);
    }
  }
  return out;
}
/* 窃取权柄的可复制列表：主动/额外技能 + 被动；去重并保持稳定顺序 */
function copyableSkills(u) {
  if(u?.heroId==="trickster")return [];
  if (!u) return [];
  const out = unitSkills(u).slice();
  for (const p of heroPassivesForUnit(u)) {
    const np = normalizePassiveSkill(p);
    if (!np) continue;
    if (!out.some((sk) => sk && sk.type === "passive" && sk.name === np.name)) out.push(np);
  }
  return out;
}
/* 联机复制的技能只携带服务端精简数据：从本地英雄定义补齐描述/条件，不改次数 */
function hydrateCopiedSkill(u) {
  if (!u || !u.copiedSkill || !u.copiedFrom) return;
  if (u.copiedSkill.desc && u.copiedSkill.condition) return;
  const src = heroDef(u.copiedFrom.heroId);
  if (!src) return;
  const pool = [src.skill].concat(src.extraSkills || []);
  for (const p of (src.passives && src.passives.length ? src.passives : (src.passive ? [src.passive] : []))) pool.push(normalizePassiveSkill(p));
  const found = pool.find((sk) => sk && sk.name === u.copiedSkill.name);
  if (!found) return;
  if (!u.copiedSkill.desc && found.desc) u.copiedSkill.desc = found.desc;
  if (!u.copiedSkill.condition && found.condition) u.copiedSkill.condition = found.condition;
  if (!u.copiedSkill.type && found.type) u.copiedSkill.type = found.type;
}
function hydrateDivineSkill(u) {
  if (!u || !u.divineSkill || !u.divineFrom) return;
  if (u.divineSkill.desc && u.divineSkill.condition) return;
  const src = heroDef(u.divineFrom.heroId);
  if (!src) return;
  const pool = [src.skill].concat(src.extraSkills || []);
  for (const p of (src.passives && src.passives.length ? src.passives : (src.passive ? [src.passive] : []))) pool.push(normalizePassiveSkill(p));
  const found = pool.find((sk) => sk && sk.name === u.divineSkill.name);
  if (!found) return;
  if (!u.divineSkill.desc && found.desc) u.divineSkill.desc = found.desc;
  if (!u.divineSkill.condition && found.condition) u.divineSkill.condition = found.condition;
  if (!u.divineSkill.type && found.type) u.divineSkill.type = found.type;
}
/* ---------------- 请神令：未登场英雄技能池 / 技能赋予 ---------------- */
const DIVINE_BLOCKED_TYPES = new Set(["wolfshift", "wolfhunter", "wolffullmoon", "dragoncharge", "steal"]);
const DIVINE_PASSIVE_NAMES = new Set(["锻剑", "龙魂", "龙胆", "孤胆", "狂化", "暗杀", "鬼雄", "天眼"]);
function divineSkillKey(heroId, name) {
  return String(heroId || "") + "::" + String(name || "");
}
function divineSeenHeroIds() {
  const seen = new Set();
  for (const p of [1, 2]) for (const id of (placedIds[p] || [])) seen.add(id);
  for (const u of unitsOf(1).concat(unitsOf(2))) seen.add(u.heroId);
  for (const g of graveyard) seen.add(g.heroId);
  return seen;
}
function divineExistingKeys() {
  const keys = new Set();
  for (const u of unitsOf(1).concat(unitsOf(2))) {
    if (u.copiedSkill && u.copiedFrom) keys.add(divineSkillKey(u.copiedFrom.heroId, u.copiedSkill.name));
    if (u.divineSkill && u.divineFrom) keys.add(divineSkillKey(u.divineFrom.heroId, u.divineSkill.name));
  }
  return keys;
}
function divineSkillPool(player) {
  const seen = divineSeenHeroIds();
  const existing = divineExistingKeys();
  const pool = [];
  for (const h of HEROES) {
    if (!h || h.id==="trickster" || seen.has(h.id)) continue;
    const skills = heroSkills(h).slice();
    for (const p of heroPassives(h)) {
      const np = normalizePassiveSkill(p);
      if (np) skills.push(np);
    }
    for (const sk of skills) {
      if (!sk || !sk.type) continue;
      if (DIVINE_BLOCKED_TYPES.has(sk.type)) continue;
      if (sk.type === "passive" && !DIVINE_PASSIVE_NAMES.has(sk.name)) continue;
      if (existing.has(divineSkillKey(h.id, sk.name))) continue;
      pool.push({
        skill: JSON.parse(JSON.stringify(sk)),
        sourceHeroId: h.id,
        sourceHeroName: h.name,
        sourceHeroIcon: h.icon,
        skillName: sk.name,
        passive: sk.type === "passive",
      });
    }
  }
  return pool;
}
function hydrateDivineOption(opt) {
  if (!opt || !opt.skill) return opt;
  const src = heroDef(opt.sourceHeroId);
  if (!src) return opt;
  const pool = [src.skill].concat(src.extraSkills || []);
  for (const p of (src.passives && src.passives.length ? src.passives : (src.passive ? [src.passive] : []))) pool.push(normalizePassiveSkill(p));
  const found = pool.find((sk) => sk && sk.name === (opt.skillName || opt.skill.name));
  if (!found) return opt;
  if (!opt.skill.desc && found.desc) opt.skill.desc = found.desc;
  if (!opt.skill.condition && found.condition) opt.skill.condition = found.condition;
  if (!opt.skill.type && found.type) opt.skill.type = found.type;
  if (!opt.skillName) opt.skillName = found.name;
  return opt;
}
function drawDivineOffer(player) {
  const index = divineCursor[player];
  const saved = divineDraws[player][index];
  if (saved) return {player, options:JSON.parse(saved), choice:null, omni:false};
  const pool = divineSkillPool(player);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  if (pool.length) divineDraws[player][index] = JSON.stringify(pool.slice(0, 2));
  return { player, options: pool.slice(0, 2), choice: null, omni: false };
}
function grantDivineSkill(u, opt) {
  if (!u || !opt || !opt.skill) return false;
  const sk = JSON.parse(JSON.stringify(opt.skill));
  if (!sk.type) sk.type = "passive";
  u.divineSkill = sk;
  u.divineUses = sk.uses == null ? Infinity : sk.uses;
  u.divineFrom = {
    heroId: opt.sourceHeroId,
    name: opt.sourceHeroName || opt.sourceHeroId,
    skillName: sk.name,
    passive: sk.type === "passive",
  };
  hydrateDivineSkill(u);
  return true;
}

/* 是否拥有某个来源的被动效果（支持窃取；被沉默时失效） */
function hasPassiveEffect(u, heroId, passiveName) {
  if (!u || u.sword || isSilenced(u)) return false;
  // 时间停止：被动全部停摆；西楚霸王的鬼雄例外，仍需触发锁血，但反击会进入延迟队列。
  if (isTimeStopped(u) && !(heroId === "xiangyu" && passiveName === "鬼雄")) return false;
  if (u.heroId === heroId) {
    const ps = heroPassives(heroDef(u.heroId));
    const known = {
      lone: ["孤胆"], xiangyu: ["鬼雄"], assassin: ["暗杀"], asura: ["锻剑"],
      longren: ["龙魂", "龙胆"], yangjian: ["天眼"],
    }[heroId] || [];
    return ps.some((p) => !passiveName || (p && p.name === passiveName)) ||
      (!passiveName ? known.length > 0 : known.indexOf(passiveName) >= 0);
  }
  for (const [cp, from] of [[u.copiedSkill, u.copiedFrom], [u.divineSkill, u.divineFrom]]) {
    if (!cp || !isPassiveSkill(cp)) continue;
    if (from && from.heroId === heroId && (!passiveName || cp.name === passiveName)) return true;
  }
  return false;
}
/* 龙魂闪避概率（1/2），可注入用于测试 */
let dodgeRoller = Math.random;
function dragonDodged() {
  return dodgeRoller() < 1 / 2;
}
/* 龙胆：每次成功闪避获得 1 次额外移动机会 */
function grantDragonMove(u) {
  if (!hasPassiveEffect(u, "longren", "龙魂")) return;
  u.dragonMoves = (u.dragonMoves || 0) + 1;
  addLog("🐉 龙胆触发：" + label(u) + " 获得 1 次额外移动机会（当前 " + u.dragonMoves + " 次）。");
}
/* 龙息区域：沿方向 2 格 × 垂直方向 3 格（居中在英雄所在轴线两侧） */
function dragonBreathArea(u, r, c, dr, dc) {
  const out = [];
  for (let k = 1; k <= 2; k++) {
    for (const o of [-1, 0, 1]) {
      const rr = r + dr * k + (dr === 0 ? o : 0);
      const cc = c + dc * k + (dc === 0 ? o : 0);
      if (inBounds(rr, cc)) out.push([rr, cc]);
    }
  }
  return out;
}
/* 该英雄第 idx 个技能的剩余次数（uses==null 视为无限） */
function skillUsesLeft(u, idx) {
  const skills = unitSkills(u);
  const s = skills[idx];
  if (!s) return 0;
  if (s.type === "dragoncharge" && isDragonknight(u)) {
    const v = isDragonForm(u) ? u.dragonDragonUses : u.dragonHumanUses;
    return v == null ? 1 : v;
  }
  if (s.uses == null) return Infinity;
  if (u && u.divineSkill && s === u.divineSkill) {
    const v = u.divineUses != null ? u.divineUses : s.uses;
    return v >= 9999 ? Infinity : v;
  }
  if (u && u.copiedSkill && s === u.copiedSkill) {
    return u.copiedUses != null ? u.copiedUses : s.uses;
  }
  // A lone native skill keeps its counter when a divine or copied skill is appended.
  if (idx === 0 && heroSkills(heroDef(u.heroId)).length === 1 && u.usesLeft != null) return u.usesLeft;
  return u.usesArr && u.usesArr[idx] != null ? u.usesArr[idx] : s.uses;
}
function skillUsedThisTurn(u, idx) {
  return !!(u && u.skillTurnUsed && u.skillTurnUsed[idx] === turnSerial);
}
function setSkillUsesLeft(u, idx, v) {
  if(u.heroId==="trickster"&&idx<2&&v>0&&u.usesArr?.[idx]===0)return;
  const skills = unitSkills(u);
  const sk0 = skills[idx];
  if (sk0 && sk0.type === "dragoncharge" && isDragonknight(u)) {
    if (isDragonForm(u)) u.dragonDragonUses = v;
    else u.dragonHumanUses = v;
    return;
  }
  if (sk0 && u && u.divineSkill && sk0 === u.divineSkill) {
    u.divineUses = v;
    return;
  }
  if (sk0 && u && u.copiedSkill && sk0 === u.copiedSkill) {
    u.copiedUses = v;
    return;
  }
  u.usesArr = u.usesArr || [];
  u.usesArr[idx] = v;
  if (idx === 0) u.usesLeft = v; // 兼容：主技能次数镜像到 usesLeft（供 hasAnyAction 等读取）
}
function initUnitUses(u, def) {
  u.usesLeft = def.skill && def.skill.uses != null ? def.skill.uses : Infinity;
  const skills = heroSkills(def);
  if (skills.length > 1) u.usesArr = skills.map((s) => (s.uses == null ? Infinity : s.uses));
}
/* 统一突进路径：可穿过友军（不伤害友军）；敌人造成伤害且不停顿；墙 / 边界停止。
 * 返回 { dir, dest, hits }：dest=最远合法落点，hits=沿途敌人。 */
function computeDashPath(u, r, c, dr, dc, maxSteps) {
  const hits = [];
  const seen = new Set();
  let dest = null;
  for (let k = 1; k <= maxSteps; k++) {
    const rr = r + dr * k;
    const cc = c + dc * k;
    if (!inBounds(rr, cc)) break;                 // 墙 / 棋盘边界
    const cell = board[rr][cc];
    if (!cell) { dest = { r: rr, c: cc }; continue; }
    if (isSword(cell)) { dest = { r: rr, c: cc }; continue; }
    if (isPillar(cell)) break;
    if (isHammer(cell)) continue; // 贯穿型突进不在锤上落脚
    const hitTarget = isTitanPart(cell) ? unitAt(rr, cc) : cell;
    if (!hitTarget) continue;
    if (hitTarget.player === u.player) continue;  // 友军：穿过，不挡不伤
    if (!seen.has(hitTarget.uid)) { seen.add(hitTarget.uid); hits.push({ r: rr, c: cc }); }
  }
  return { dir: [dr, dc], dest, hits };
}

/* ---------------- 刺客·追猎 / 暗杀 ---------------- */
/* 追猎第一段：从 (r,c) 沿 (dr,dc) 贯穿到棋盘边界的整条线。
 * 飞镖穿过一切（友军 / 剑刃 / 敌人）直到边界；记录路径格与命中的敌人。 */
function computeChaseLine(u, r, c, dr, dc) {
  const path = [];
  const hits = [];
  const seen = new Set();
  let rr = r + dr;
  let cc = c + dc;
  while (inBounds(rr, cc)) {
    path.push([rr, cc]);
    const cell = board[rr][cc];
    const hitTarget = isTitanPart(cell) ? unitAt(rr, cc) : cell;
    if (isUnit(hitTarget) && hitTarget.player !== u.player && !seen.has(hitTarget.uid)) {
      seen.add(hitTarget.uid);
      hits.push({ r: rr, c: cc });
    }
    rr += dr;
    cc += dc;
  }
  return { dir: [dr, dc], path, hits };
}
/* 该刺客当前可执行的第二段目标：被「自己」标记、且仍存活的敌方英雄 */
function chaseTargetsOf(a) {
  if (!a || a.sword) return [];
  const out = [];
  for (const v of unitsOf(a.player === 1 ? 2 : 1)) if (v.chaseMark === a.uid) out.push(v);
  return out;
}
/* 清除某个刺客遗留的所有追猎标记 */
function clearChaseMarks(uid) {
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++) {
      const v = board[r][c];
      if (v && !v.sword && v.chaseMark === uid) v.chaseMark = 0;
    }
}
/* 结束本次追猎连招：清除本次产生的标记 + 退出待释放状态 */
function endChase(a) {
  if (!a) return;
  clearChaseMarks(a.uid);
  a.chaseStage = 0;
  skillSub = null;
}
/* 单位击杀任意敌人 → 刷新其标记了 refreshOnKill 的技能（刺客·追猎）。
 * 标记 refreshOnlyOnSkillKill 的技能（吸血鬼·血崩）不在此处刷新，只由“技能自身击杀”触发。
 * 同一次击杀只刷新一次（技能次数已满时不再重复触发）。返回是否真的刷新。 */
function refreshSkillOnKill(a) {
  if (!a || a.sword) return false;
  const skills = unitSkills(a);
  let refreshed = false;
  let name = "";
  for (let i = 0; i < skills.length; i++) {
    const sk = skills[i];
    if (!sk || !sk.refreshOnKill) continue;
    if (sk.refreshOnlyOnSkillKill) continue; // 仅“技能击杀”才刷新的技能，普攻击杀不刷新
    const max = sk.uses == null ? Infinity : sk.uses;
    const cur = skillUsesLeft(a, i);
    if (cur === Infinity || cur >= max) continue; // 已满 → 不重复触发刷新事件
    setSkillUsesLeft(a, i, max);
    refreshed = true;
    name = sk.name;
  }
  if (refreshed) {
    chaseRefreshSeq++; // 记录一次刷新，供“先结算后扣次数”的流程校正
    addLog("♻ " + label(a) + " 击杀了敌人，【" + name + "】使用次数已刷新。");
    const p = findPos(a);
    if (p) fx.push({ r: p.r, c: p.c, text: "刷新!", kind: "skill" });
  }
  return refreshed;
}
/* 技能自身击杀 → 刷新标记 refreshOnlyOnSkillKill 的技能（吸血鬼·血崩）。
 * 仅当该技能真的把敌人打死时调用；返回是否真的刷新。 */
function refreshSkillOnSkillKill(a, idx) {
  if (!a || a.sword) return false;
  const skills = unitSkills(a);
  const sk = skills[idx];
  if (!sk || !sk.refreshOnlyOnSkillKill) return false;
  const max = sk.uses == null ? Infinity : sk.uses;
  const cur = skillUsesLeft(a, idx);
  if (cur === Infinity || cur >= max) return false;
  setSkillUsesLeft(a, idx, max);
  chaseRefreshSeq++; // 与“先扣次数后结算”的流程保持一致
  const p = findPos(a);
  if (p) fx.push({ r: p.r, c: p.c, text: "刷新!", kind: "skill" });
  return true;
}
/* 兼容旧名（刺客·追猎） */
function refreshChase(a) { return refreshSkillOnKill(a); }
/* 「不耗步」判定（含英雄上下文）：追猎第二段不消耗行动机会，第一段正常消耗 */
function skillFreeFor(u, s) {
  if (!s) return false;
  if (s.type === "chase") return !!(u && (u.chaseStage || 0) === 1);
  // 鹰佐·雷鸣刀第三段：不消耗普通行动
  if (s.type === "thunderblade") return !!(u && (u.rbStage || 0) === 2);
  return isFreeSkill(s);
}
/* 追猎第二段：目标四周的合法闪身落点（越界 / 被占用 / 剑刃所在都不可进入） */
function chaseBlinkCells(tr, tc) {
  const out = [];
  for (const [dr, dc] of DIRS) {
    const nr = tr + dr;
    const nc = tc + dc;
    if (!inBounds(nr, nc)) continue;
    if (board[nr][nc]) continue; // 被占用的格子（含友军/敌人/剑刃）不可进入
    out.push([nr, nc]);
  }
  return out;
}

/* ---------------- 玉皇大帝：紫薇神步 / 放逐 / 天威 ---------------- */
/* 某格九宫格（3×3）内的敌方英雄（不含剑刃、不含友军） */
function enemiesInBox3(r, c, player) {
  const out = [];
  const seen = new Set();
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const v = unitAt(r + dr, c + dc);
      if (v && !v.sword && v.player !== player && !seen.has(v.uid)) { seen.add(v.uid); out.push(v); }
    }
  }
  return out;
}
/* 四个墙角及其对应的 2×2 四宫格（含墙角格本身） */
const BOARD_CORNERS = [
  { corner: { r: 0, c: 0 }, cells: [[0, 0], [0, 1], [1, 0], [1, 1]] },
  { corner: { r: 0, c: 5 }, cells: [[0, 4], [0, 5], [1, 4], [1, 5]] },
  { corner: { r: 5, c: 0 }, cells: [[4, 0], [4, 1], [5, 0], [5, 1]] },
  { corner: { r: 5, c: 5 }, cells: [[4, 4], [4, 5], [5, 4], [5, 5]] },
];
/* 该墙角是否可用于放逐：四宫格内没有任何英雄，且墙角格本身为空 */
function cornerExileOk(cn) {
  if (!cn || !cn.cells.every(([r, c]) => !board[r][c])) return false;
  const cr = cn.corner.r, cc = cn.corner.c;
  return inBounds(cr, cc) && !board[cr][cc];
}
/* 将单位击飞出 (boxR,boxC) 的九宫格：移到九宫格以外的最近合法空格；无解返回 null */
function knockOutOfBox3(v, boxR, boxC) {
  if (isFormImmune(v)) return null;
  const p = findPos(v);
  if (!p) return null;
  const inBox = (r, c) => Math.abs(r - boxR) <= 1 && Math.abs(c - boxC) <= 1;
  const cand = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (inBox(r, c)) continue;
      if (board[r][c]) continue;
      if (isTitan(v) && (!canTitanFit(v,r,c,false) || titanCellsForAnchor(r,c).some(([rr,cc])=>inBox(rr,cc)))) continue;
      cand.push({ r, c, d: Math.abs(r - p.r) + Math.abs(c - p.c) });
    }
  }
  if (!cand.length) return null;
  cand.sort((A, B) => A.d - B.d || A.r - B.r || A.c - B.c);
  const dest = cand[0];
  if (isTitan(v)) {
    placeTitanFootprint(v, dest.r, dest.c);
  } else {
    board[dest.r][dest.c] = v;
    board[p.r][p.c] = null;
  }
  if (window.BFX) window.BFX.knockback({ from: p, to: dest, color: window.BFX.heroColor(v.heroId) });
  if (window.SFX) window.SFX.play("knockback", { hero: v.heroId });
  return dest;
}
/* ---------------- 天道超：神罗天征 / 万象天引 ---------------- */
/* 按棋盘位置排序（多目标逐个结算，保证顺序固定、不重叠） */
function sortUnitsByPos(list) {
  return list.slice().sort((x, y) => {
    const px = findPos(x), py = findPos(y);
    if (!px) return 1;
    if (!py) return -1;
    return (px.r - py.r) || (px.c - py.c);
  });
}
/* 神罗天征：把目标击退出 (boxR,boxC) 九宫格；优先沿远离 (fromR,fromC) 的方向 */
function knockOutBoxAway(t, boxR, boxC, fromR, fromC) {
  if (isFormImmune(t)) return null;
  const p = findPos(t);
  if (!p) return null;
  const inBox = (r, c) => Math.abs(r - boxR) <= 1 && Math.abs(c - boxC) <= 1;
  const ok = (r, c) => inBounds(r, c) && !board[r][c] && !inBox(r, c) && !(r === fromR && c === fromC);
  const dirs = [];
  const sx = p.r === fromR ? 0 : (p.r > fromR ? 1 : -1);
  const sy = p.c === fromC ? 0 : (p.c > fromC ? 1 : -1);
  if (sx || sy) dirs.push([sx, sy]);            // 首选：远离方向
  for (const d of DIRS) if (!dirs.some((q) => q[0] === d[0] && q[1] === d[1])) dirs.push(d);
  for (const d of dirs) {
    const nr = p.r + d[0], nc = p.c + d[1];
    if (!ok(nr, nc)) continue;
    if (isTitan(t) && !canTitanFit(t, nr, nc, false)) continue;
    if (isTitan(t)) placeTitanFootprint(t, nr, nc);
    else { board[nr][nc] = t; board[p.r][p.c] = null; }
    if (window.BFX) window.BFX.knockback({ from: p, to: { r: nr, c: nc }, color: window.BFX.heroColor(t.heroId) });
    if (window.SFX) window.SFX.play("knockback", { hero: t.heroId });
    return { r: nr, c: nc };
  }
  const far = [];
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    if (!ok(r, c)) continue;
    if (isTitan(t) && !canTitanFit(t, r, c, false)) continue;
    far.push({ r, c, d: Math.abs(r - p.r) + Math.abs(c - p.c) });
  }
  if (!far.length) return null;
  far.sort((A, B) => A.d - B.d || A.r - B.r || A.c - B.c);
  const dest = far[0];
  if (isTitan(t)) placeTitanFootprint(t, dest.r, dest.c);
  else { board[dest.r][dest.c] = t; board[p.r][p.c] = null; }
  if (window.BFX) window.BFX.knockback({ from: p, to: dest, color: window.BFX.heroColor(t.heroId) });
  if (window.SFX) window.SFX.play("knockback", { hero: t.heroId });
  return dest;
}
/* 万象天引第三段：沿远离 (fromR,fromC) 的方向击退 1 格 */
function pushAwayOne(t, fromR, fromC) {
  if (isFormImmune(t)) return null;
  const p = findPos(t);
  if (!p) return null;
  const ok = (r, c) => inBounds(r, c) && !board[r][c] && !(r === fromR && c === fromC);
  const dirs = [];
  const sx = p.r === fromR ? 0 : (p.r > fromR ? 1 : -1);
  const sy = p.c === fromC ? 0 : (p.c > fromC ? 1 : -1);
  if (sx || sy) dirs.push([sx, sy]);
  for (const d of DIRS) if (!dirs.some((q) => q[0] === d[0] && q[1] === d[1])) dirs.push(d);
  for (const d of dirs) {
    const nr = p.r + d[0], nc = p.c + d[1];
    if (!ok(nr, nc)) continue;
    if (isTitan(t) && !canTitanFit(t, nr, nc, false)) continue;
    if (isTitan(t)) placeTitanFootprint(t, nr, nc);
    else { board[nr][nc] = t; board[p.r][p.c] = null; }
    if (window.BFX) window.BFX.knockback({ from: p, to: { r: nr, c: nc }, color: window.BFX.heroColor(t.heroId) });
    if (window.SFX) window.SFX.play("knockback", { hero: t.heroId });
    return { r: nr, c: nc };
  }
  return null;
}
/* 万象天引某阶段的合法目标格：
 * stage 0 = 前方九宫格（中心为正前方一格）；stage 1 = 龙息范围（复用同一算法）；stage 2 = 普攻相邻 */
function wxtStageTargets(u, r, c, dr, dc, stage) {
  const out = [];
  if (stage === 2) {
    for (const d of DIRS) {
      const t = unitAt(r + d[0], c + d[1]);
      if (t && !t.sword && t.player !== u.player) out.push([r + d[0], c + d[1]]);
    }
    return out;
  }
  if (stage === 0) {
    const cr = r + dr, cc = c + dc;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const t = unitAt(cr + i, cc + j);
      if (t && !t.sword && t.player !== u.player) out.push([cr + i, cc + j]);
    }
    return out;
  }
  for (const [rr, cc] of dragonBreathArea(u, r, c, dr, dc)) {
    const t = unitAt(rr, cc);
    if (t && !t.sword && t.player !== u.player) out.push([rr, cc]);
  }
  return out;
}
/* 孤胆侠九宫格内的存活友军（不含自己、不含剑刃） */
function alliesIn3x3(u) {
  const p = findPos(u);
  if (!p) return [];
  const res = [];
  const seen = new Set();
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const v = unitAt(p.r + dr, p.c + dc);
      if (v && v !== u && !v.sword && !isMirror(v) && v.player === u.player && !seen.has(v.uid)) { seen.add(v.uid); res.push(v); }
    }
  }
  return res;
}
/* 孤胆：九宫格内没有友军 → 生效（实时判定） */
function isLoneActive(u) {
  return !!(u && !u.sword && hasPassiveEffect(u, "lone", "孤胆") && alliesIn3x3(u).length === 0);
}
/* 狂战士·狂化：按当前实际生命值动态计算阶段（护盾不参与）。
 * 0 = 未强化，1 = ≤4 普攻+1，2 = ≤3 霸体，3 = ≤2 格挡，4 = ≤1 普攻再+1。 */
function berserkerStage(u) {
  if (!u || u.sword) return 0;
  if (!hasPassiveEffect(u, "berserker", "狂化")) return 0;
  const hp = Number(u.hp);
  if (!Number.isFinite(hp)) return 0;
  if (hp <= 1) return 4;
  if (hp <= 2) return 3;
  if (hp <= 3) return 2;
  if (hp <= 4) return 1;
  return 0;
}
function berserkerNormalBonus(u) {
  const stage = berserkerStage(u);
  if (stage <= 0) return 0;
  return (stage >= 1 ? 1 : 0) + (stage >= 4 ? 1 : 0);
}
function berserkerBlock(u) {
  return berserkerStage(u) >= 3;
}
/* 霸体：孤胆侠·孤胆；或狂战士·狂化生命≤3。 */
function hasSuperArmor(u) {
  return isLoneActive(u) || berserkerStage(u) >= 2;
}
/* 夹击免疫：孤胆侠激活时、山丘之王泰坦形态期间免疫夹击加成。 */
function flankImmune(u) {
  return isLoneActive(u) || isTitan(u) || !!(u && u.heroId === "thunder" && (u.empowerTurns || 0) > 0);
}
/* 攻击方伤害加成：猛攻令 +1 / 孤胆（无友军）+1；狂化只加普通攻击，故不放在这里。 */
function attackerBonus(u) {
  if (!u || u.sword) return 0;
  return assaultBonus(u.player) + (isLoneActive(u) ? 1 : 0);
}
function soulAttackPenalty(u) {
  return u && u.statuses && u.statuses.soulMark && u.statuses.soulMark.turns > 0 ? 0.5 : 0;
}
/* 技能是否被负面状态禁止（抓取 / 眩晕；定身只禁止位移类技能） */
function isWaterGuarded(u) {
  return !!(u && u.waterGuard);
}
function skillBlockedByStatus(u) {
  return isTimeStopped(u) || isWaterGuarded(u) || !!(u && u.statuses && ((u.statuses.grab && u.statuses.grab.turns > 0) || (u.statuses.stun && u.statuses.stun.turns > 0) || (u.statuses.silence && u.statuses.silence.turns > 0)));
}
/* 被抓取：该单位在其回合内不能做任何动作（移动 / 普攻 / 技能） */
function isGrabbed(u) {
  return !!(u && u.statuses && u.statuses.grab && u.statuses.grab.turns > 0);
}
/* 被眩晕：不能移动 / 普攻 / 使用技能；按目标自身行动回合计时 */
function isStunned(u) {
  return !!(u && u.statuses && u.statuses.stun && u.statuses.stun.turns > 0);
}
/* 被定身：不能移动 / 位移技能；仍可普通攻击 / 非位移技能；按目标自身行动回合计时 */
function isRooted(u) {
  return !!(u && u.statuses && u.statuses.root && u.statuses.root.turns > 0);
}
/* 被沉默：主动/被动技能全部失效；仍可移动（除非同时定身）与普通攻击 */
function isSilenced(u) {
  return !!(u && u.statuses && u.statuses.silence && u.statuses.silence.turns > 0);
}
function isDisabled(u) {
  return isGrabbed(u) || isStunned(u) || isTimeStopped(u) || isWaterGuarded(u);
}
/* 定身：不能移动 / 主动位移，但仍可普通攻击与非位移技能 */
const SELF_MOVE_SKILLS = ["dash", "blink", "ziwei", "tianwei", "shuidiao", "duanlang", "thunder", "mistdash", "stealth", "thunderblade", "susano_dash", "push", "crosstep", "voidstep", "dragoncharge"];
function isSelfMoveSkill(u, s) {
  if (!s) return false;
  if (SELF_MOVE_SKILLS.indexOf(s.type) >= 0) return true;
  if (s.type === "chase" && (u.chaseStage || 0) === 1) return true; // 追猎第二段需要闪身
  return false;
}
function actionBlockReason(u) {
  if (isWaterGuarded(u)) return "水之庇护";
  if (isTimeStopped(u)) return "时间停止";
  if (isGrabbed(u)) return "抓取";
  if (isStunned(u)) return "眩晕";
  if (isSilenced(u)) return "沉默";
  if (isRooted(u)) return "定身";
  return "";
}
/* 雷电之主：本方的强化英雄（empowerTurns>0） */
function empoweredActorFor(player) {
  for (const u of unitsOf(player)) {
    if (isTimeStopped(u)) continue;
    if (u.heroId === "thunder" && (u.empowerTurns || 0) > 0) return u;
  }
  return null;
}
/* 本回合该单位是否还能行动（强化回合内限定同一英雄连续行动） */
function canActNow(u) {
  if (turnActionUsed) return false;
  if (turnActionsLeft < turnActionsMax && turnActorUid && u && u.uid !== turnActorUid) return false;
  return true;
}
/* 施加负面状态：伤害先进入统一结算（不受霸体影响），负面状态本身受霸体免疫。
 * 返回 { applied, immune, damage, dead } —— 便于测试与联机验证。 */
function applyNegativeStatus(target, kind, opts) {
  opts = opts || {};
  let dmg = 0;
  if (opts.damage) dmg = applyDamage(target, opts.damage, opts.fxKind || "skill");
  const alive = !!findPos(target);
  if (!alive) return { applied: false, immune: false, damage: dmg, dead: true };
  if (isWaterGuarded(target)) {
    addLog("💧 水之庇护：" + label(target) + " 免疫了【" + (opts.label || kind) + "】。");
    return { applied: false, immune: true, damage: dmg };
  }
  if (isFormImmune(target)) {
    const crow = isCrowForm(target);
    addLog(crow ? "🪶 鸦天狗：免疫了【" + (opts.label || kind) + "】。" : "🛡 禅坐：免疫了【" + (opts.label || kind) + "】。");
    const p = findPos(target);
    if (p && window.BFX) window.BFX.cast({ type: crow ? "crowGuard" : "meditateGuard", heroId: target.heroId, caster: p });
    return { applied: false, immune: true, damage: dmg };
  }
  if (!opts.ignoreSuperArmor && hasSuperArmor(target)) {
    addLog("🛡 霸体：抵抗了【" + (opts.label || kind) + "】的负面效果（伤害仍已结算）。");
    const p = findPos(target);
    if (p) fx.push({ r: p.r, c: p.c, text: "霸体", kind: "shield" });
    if (p && window.BFX) window.BFX.immune({ r: p.r, c: p.c, text: "霸体·抵抗" });
    return { applied: false, immune: true, damage: dmg };
  }
  target.statuses = target.statuses || {};
  const prev = target.statuses[kind];
  const next = Object.assign({ kind, label: opts.label || kind }, opts);
  if (prev && prev.turns != null && next.turns != null) next.turns = Math.max(prev.turns, next.turns);
  target.statuses[kind] = next;
  if (!opts.silent) addLog(label(target) + " 被施加【" + (opts.label || kind) + "】（持续 " + (opts.turns != null ? opts.turns : 1) + " 个其回合）。");
  {
    const p = findPos(target);
    if (p && window.BFX) {
      window.BFX.grab({ from: opts.from || p, to: p, color: kind === "grab" ? "#38bdf8" : "#a5f3fc" });
    }
    if (window.SFX && kind === "grab") window.SFX.play("grab", { hero: target.heroId });
  }
  return { applied: true, immune: false, damage: dmg };
}
/* 回合结束时递减负面状态；到期结算尾段伤害并解除 */
function tickStatuses(player) {
  for (const u of unitsOf(player)) {
    // 时间停止：本回合只推进时停自身，其他所有回合计时暂停。
    if (isTimeStopped(u)) {
      u.timeStop.turns -= 1;
      if (u.timeStop.turns <= 0) endTimeStop(u);
      continue;
    }
    if (!u.statuses) continue;
    for (const k of Object.keys(u.statuses)) {
      const st = u.statuses[k];
      if (st.turns == null) continue;
      st.turns -= 1;
      if (st.turns <= 0) {
        if (st.endDamage) {
          addLog("⛓ 【" + (st.label || k) + "】结束，" + label(u) + " 受到 " + st.endDamage + " 点伤害。");
          applyDamage(u, st.endDamage, "skill");
        }
        if (k === "silence" || k === "root") {
          const p = findPos(u);
          if (p && window.BFX) {
            try { window.BFX.cast({ type: "soulsealBreak", heroId: "thiefgod", caster: p }); } catch (e) { /* ignore */ }
          }
        }
        delete u.statuses[k];
      }
    }
  }
}
/* ---------------- 锦囊辅助 ---------------- */
function assaultBonus(player) {
  return talismanBuff.assaultPlayer === player ? 1 : 0;
}
function guardOn(player) {
  return talismanBuff.guardPlayer === player && (talismanBuff.guardTurns || 0) > 0;
}
function drawTalismanId() {
  return TALISMANS[Math.floor(Math.random() * TALISMANS.length)].id;
}
/* 还魂令落点：优先原位置；若被占据（例如击杀者已站上目标格），退回最近的空格 */
function reviveCellFor(g) {
  if (!g) return null;
  if (inBounds(g.r, g.c) && !board[g.r][g.c]) return { r: g.r, c: g.c };
  let best = null;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c]) continue;
      const d = Math.abs(r - g.r) + Math.abs(c - g.c);
      if (!best || d < best.d || (d === best.d && (r < best.r || (r === best.r && c < best.c)))) {
        best = { r, c, d };
      }
    }
  }
  return best ? { r: best.r, c: best.c } : null;
}

/* ============================ 时间行者：锚点 / 时间停止 ============================ */
function isTimeStopped(u) {
  return !!(u && u.timeStop && (u.timeStop.turns || 0) > 0);
}
function findUnitByUid(uid) {
  if (uid == null) return null;
  for (const u of unitsOf(1).concat(unitsOf(2))) if (u && u.uid === uid) return u;
  return null;
}
function anchorLoss(u, amount) {
  if(amount<=0 || amount<=u.hp-1 || u.heroId!=="timewalker" || !timeAnchorFor(u))return amount;
  const loss=Math.max(0,u.hp-1);
  addLog("⏳ "+label(u)+" 触发【时锚不灭】，保留 "+(u.hp-loss)+" 点生命。");
  const p=findPos(u);
  if(p)fx.push({...p,text:"时锚不灭",kind:"shield"});
  return loss;
}
function timeAnchorFor(u) {
  return u ? timeAnchors.find((a) => a.uid === u.uid) || null : null;
}
function nearestTimeReturnCell(r, c) {
  if (inBounds(r, c) && !board[r][c]) return { r, c };
  let best = null;
  for (let rr = 0; rr < SIZE; rr++) {
    for (let cc = 0; cc < SIZE; cc++) {
      if (board[rr][cc]) continue;
      const d = Math.abs(rr - r) + Math.abs(cc - c);
      if (!best || d < best.d || (d === best.d && (rr < best.r || (rr === best.r && cc < best.c)))) {
        best = { r: rr, c: cc, d };
      }
    }
  }
  return best ? { r: best.r, c: best.c } : null;
}
function thunderRangeCells(r, c, includeCenter) {
  const out = [];
  const seen = new Set();
  const add = (rr, cc) => {
    if (!inBounds(rr, cc)) return;
    if (!includeCenter && rr === r && cc === c) return;
    const k = rr + "_" + cc;
    if (seen.has(k)) return;
    seen.add(k);
    out.push([rr, cc]);
  };
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) add(r + dr, c + dc);
  for (const [dr, dc] of DIRS) add(r + dr * 2, c + dc * 2);
  return out;
}
function inThunderRange(r, c, tr, tc) {
  const dr = r - tr, dc = c - tc;
  if (Math.abs(dr) <= 1 && Math.abs(dc) <= 1) return true;
  return (dr === 0 || dc === 0) && Math.abs(dr) + Math.abs(dc) <= 2;
}
function addHolyDomain(u, center) {
  if (!u || !center || holyDomains.some((d) => d.owner === u.player)) return null;
  const cells = thunderRangeCells(center.r, center.c, true);
  const d = {
    id: ++holyDomainSeq,
    uid: u.uid,
    owner: u.player,
    center: { r: center.r, c: center.c },
    cells,
    turns: 3,
    castTurn: turnSerial,
  };
  holyDomains.push(d);
  addLog("✨ " + label(u) + " 在 (" + (center.r + 1) + "," + (center.c + 1) + ") 展开【神圣加护】，持续 3 回合。");
  if (window.BFX) {
    try { window.BFX.cast({ type: "holyDomain", heroId: "cleric", caster: center, cells }); } catch (e) { /* ignore */ }
  }
  return d;
}
function holyDomainAt(u) {
  if (!u) return null;
  const p = findPos(u);
  if (!p) return null;
  const cells = isTitan(u) ? titanCells(u) : [[p.r, p.c]];
  return holyDomains.find((d) => d.owner === u.player && d.cells.some(([r, c]) => cells.some(([ur, uc]) => ur === r && uc === c))) || null;
}
function unitBlockSource(u) {
  if (isDragonIce(u)) return "冰龙·霜鳞";
  if (berserkerBlock(u)) return "狂化";
  if (holyDomainAt(u)) return "神圣加护";
  return "";
}
function tickHolyDomains() {
  for (const d of holyDomains.slice()) {
    d.turns -= 1;
    if (d.turns <= 0) {
      holyDomains = holyDomains.filter((x) => x.id !== d.id);
      addLog("✨ 神圣加护领域消散。");
      if (window.BFX) {
        try { window.BFX.cast({ type: "holyDomainFade", heroId: "cleric", caster: d.center, cells: d.cells }); } catch (e) { /* ignore */ }
      }
    }
  }
}
function addTimeAnchor(u, kind, r, c) {
  if (!u || timeAnchorFor(u)) return null;
  const a = {
    id: ++timeAnchorSeq,
    uid: u.uid,
    owner: u.player,
    heroId: u.heroId,
    kind,
    r, c,
    castTurn: turnSerial,
    blastDone: false,
    createdAt: Date.now(),
  };
  timeAnchors.push(a);
  addLog("🌌 " + label(u) + " 在 (" + (r + 1) + "," + (c + 1) + ") 留下时空锚点。");
  if (window.BFX) {
    try { window.BFX.cast({ type: "timeAnchor", heroId: "timewalker", caster: { r, c }, anchorKind: kind }); } catch (e) { /* ignore */ }
  }
  return a;
}
function removeTimeAnchor(anchor, reason) {
  if (!anchor) return;
  const idx = timeAnchors.findIndex((a) => a.id === anchor.id);
  if (idx >= 0) timeAnchors.splice(idx, 1);
  if (window.BFX && reason !== "silent") {
    try { window.BFX.cast({ type: "timeAnchorFade", heroId: "timewalker", caster: { r: anchor.r, c: anchor.c } }); } catch (e) { /* ignore */ }
  }
}
function removeTimeAnchorsFor(uid) {
  for (const a of timeAnchors.slice()) if (a.uid === uid) removeTimeAnchor(a, "silent");
}
function applyTimeStop(target, source, skillName) {
  if (!target || !findPos(target) || isFormImmune(target) || isWaterGuarded(target)) return false;
  if (target.timeStop) {
    target.timeStop.turns = Math.max(target.timeStop.turns || 1, 1);
    return true;
  }
  target.timeStop = {
    turns: 1,
    label: "时间停止",
    sourceUid: source ? source.uid : 0,
    sourcePlayer: source ? source.player : 0,
    skill: skillName || "",
    castTurn: turnSerial,
  };
  target.timeStopPending = target.timeStopPending || [];
  addLog("⏳ " + label(target) + " 被【时间停止】：下个目标行动回合无法行动，所有回合计时暂停。");
  const p = findPos(target);
  if (p && window.BFX) {
    try { window.BFX.cast({ type: "timeStop", heroId: "timewalker", caster: p, target: p }); } catch (e) { /* ignore */ }
  }
  if (window.SFX) window.SFX.play("timeStop", { hero: "timewalker" });
  return true;
}
function queueTimeStopEffect(target, effect) {
  if (!target || !effect) return;
  target.timeStopPending = target.timeStopPending || [];
  target.timeStopPending.push(effect);
}
function endTimeStop(target) {
  if (!target) return;
  target.timeStop = null;
  const pending = Array.isArray(target.timeStopPending) ? target.timeStopPending.slice() : [];
  target.timeStopPending = [];
  addLog("⏳ " + label(target) + " 的【时间停止】结束，状态计时恢复。");
  const p = findPos(target);
  if (p && window.BFX) {
    try { window.BFX.cast({ type: "timeResume", heroId: "timewalker", caster: p }); } catch (e) { /* ignore */ }
  }
  for (const eff of pending) {
    if (!findPos(target)) break;
    if (eff.kind === "guixiong") {
      const victims = (eff.victimUids || []).map(findUnitByUid).filter((v) => v && findPos(v));
      reactionFx("retaliate","xiangyu",findPos(target),null,{cells:victims.map(v=>findPos(v)).filter(Boolean)});
      let hit = 0;
      for (const v of victims) {
        applyDamage(v, eff.damage || 2, "skill", target);
        hit++;
      }
      addLog("👹 延迟结算·鬼雄反击：对九宫格内 " + hit + " 名敌人各造成 " + (eff.damage || 2) + " 点伤害。");
    }
  }
}
function processTimeAnchorsStart(player) {
  for (const anchor of timeAnchors.slice()) {
    if (anchor.owner !== player) continue;
    if (turnSerial <= (anchor.castTurn || 0)) continue;
    const caster = findUnitByUid(anchor.uid);
    if (!caster || !findPos(caster)) {
      removeTimeAnchor(anchor, "silent");
      continue;
    }
    if (anchor.kind !== "void" || anchor.blastDone) continue;
    const p = findPos(caster);
    const cells = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const rr = p.r + dr, cc = p.c + dc;
      if (inBounds(rr, cc)) cells.push([rr, cc]);
    }
    addLog("🌌 破空·延迟时空爆发：" + label(caster) + " 当前所在位置九宫格开始塌缩。");
    if (window.BFX) {
      try { window.BFX.cast({ type: "timeBlast", heroId: "timewalker", caster: p, cells }); } catch (e) { /* ignore */ }
    }
    for (const t of areaUnits(cells)) {
      if (t && !t.sword && t.player !== caster.player) {
        const nominal = 2;
        const dealt = applyDamage(t, nominal, "skill", caster);
        addLog("🌌 时空爆发：" + label(t) + " 受到 " + nominal + " 点伤害" + (dealt > 0 ? "（实际扣血 " + dealt + "）" : "（未造成生命伤害）") + "。");
      }
    }
    anchor.blastDone = true;
    if (checkVictory()) return;
  }
}
function processTimeAnchorsEnd(player) {
  for (const anchor of timeAnchors.slice()) {
    if (anchor.owner !== player) continue;
    if (turnSerial <= (anchor.castTurn || 0)) continue;
    const caster = findUnitByUid(anchor.uid);
    if (!caster || !findPos(caster)) {
      removeTimeAnchor(anchor, "silent");
      continue;
    }
    const from = findPos(caster);
    const dest = (from && from.r === anchor.r && from.c === anchor.c)
      ? { r: from.r, c: from.c }
      : nearestTimeReturnCell(anchor.r, anchor.c);
    if (dest && from) {
      if (from.r !== dest.r || from.c !== dest.c) {
        board[dest.r][dest.c] = caster;
        board[from.r][from.c] = null;
      }
      if (window.BFX) {
        try { window.BFX.cast({ type: "timeReturn", heroId: "timewalker", caster: from, target: dest, stay: from.r === dest.r && from.c === dest.c }); } catch (e) { /* ignore */ }
      }
      addLog("🌌 " + label(caster) + " " + (from.r === dest.r && from.c === dest.c ? "仍停留在时空锚点原位" : "沿时空锚点回到 (" + (dest.r + 1) + "," + (dest.c + 1) + ")") + (dest.r === anchor.r && dest.c === anchor.c ? "。" : "（锚点被占据，改在最近空格）。"));
    } else {
      addLog("🌌 " + label(caster) + " 的时空锚点没有合法回归落点，位置保持不变。");
    }
    removeTimeAnchor(anchor, "return");
  }
}
/* 某锦囊对某玩家的合法目标格 */
function talismanTargetsFor(id, player) {
  const t = getTalismanById(id);
  const res = [];
  if (!t) return res;
  if (t.target === "allyWounded") {
    for (const u of unitsOf(player)) {
      if (u.hp < u.maxHp) {
        const p = findPos(u);
        if (p) res.push([p.r, p.c]);
      }
    }
  } else if (t.target === "allyAlive") {
    for (const u of unitsOf(player)) {
      if (t.effect === "refresh" && !talismanCanRefreshUnit(u)) continue;
      const p = findPos(u);
      if (p) res.push([p.r, p.c]);
    }
  } else if (t.target === "deadAlly") {
    for (const g of graveyard) {
      if (g.player !== player) continue;
      const cell = reviveCellFor(g);
      if (cell && !res.some(([r, c]) => r === cell.r && c === cell.c)) res.push([cell.r, cell.c]);
    }
  } else if (t.target === "divine") {
    for (const u of unitsOf(player)) {
      if (u.divineSkill) continue; // 不覆盖已经通过请神令获得的技能
      const p = findPos(u);
      if (p) res.push([p.r, p.c]);
    }
  }
  return res;
}
/* 全能锦囊：普通锦囊列表与可用性判断（omni 自身永不出现在可选项中） */
function ordinaryTalismans() {
  return TALISMANS.filter((t) => t && t.id !== "omni" && t.effect !== "omni");
}
function talismanCanRefreshUnit(u) {
  if (!u || u.sword) return false;
  return unitSkills(u).some((sk, i) => {
    if (!sk || isPassiveSkill(sk) || sk.uses == null) return false;
    const max = sk.perTurn ? sk.perTurn : sk.uses;
    return skillUsesLeft(u, i) < max;
  });
}
function talismanAvailableFor(id, player) {
  const t = getTalismanById(id);
  if (!t || t.effect === "omni") return { ok: false, reason: "全能锦囊不能选择自身", targets: [] };
  const targets = talismanTargetsFor(id, player);
  if (t.target === "allyWounded") {
    if (!targets.length) return { ok: false, reason: "没有生命未满的己方英雄", targets };
  } else if (t.target === "deadAlly") {
    if (!targets.length) return { ok: false, reason: "没有可复活的己方阵亡英雄（或原位置被占用）", targets };
  } else if (t.target === "allyAlive") {
    if (!unitsOf(player).some((u) => talismanCanRefreshUnit(u))) return { ok: false, reason: "没有可刷新技能次数的己方英雄", targets };
  } else if (t.target === "divine") {
    if (!targets.length) return { ok: false, reason: "没有可接受神技的己方英雄", targets };
  }
  return { ok: true, reason: "", targets };
}
/* 当前玩家是否还有任何可执行的行动（用于“不能直接跳过回合”的兜底） */
function hasAnyAction(player) {
  if(tricks[player]?.counter?.ready)return true;
  for (const u of unitsOf(player)) {
    if (u.frozen > 0) continue;
    if (isDisabled(u)) continue; // 被抓取 / 眩晕：本回合无法行动
    if (isMeditating(u)) continue; // 禅坐：本回合无法行动
    if (isCrowForm(u)) continue; // 鸦天狗：本回合无法行动
    const pos = findPos(u);
    if (!pos) continue;
    const s = heroDef(u.heroId).skill;
    const silenced = isSilenced(u);
    const canMove = !isRooted(u); // 定身：不能移动，但仍可攻击 / 非位移技能
    if (!silenced && !turnActionUsed && s && u.usesLeft > 0 && !(isRooted(u) && isSelfMoveSkill(u, s))) return true; // 仍可用普通技能
    // 鹰佐：雷鸣刀第三段不耗行动；第二段仍需行动
    if (!silenced && !isRooted(u) && (u.rbStage || 0) === 2) return true;
    if (!silenced && !turnActionUsed && !isRooted(u) && (u.rbStage || 0) === 1) return true;
    if (!turnActionUsed && isTitan(u) && titanAttackPairs(u).some(pair => pair.some(([r, c]) => {
      const v = unitAt(r, c);
      return v && v.player !== player;
    }))) return true;
    for (const [dr, dc] of DIRS) {
      const nr = pos.r + dr;
      const nc = pos.c + dc;
      if (!inBounds(nr, nc)) continue;
      const t = unitAt(nr, nc) || board[nr][nc];
      if (!t) { if (canMove && !turnActionUsed) return true; continue; }
      if (t.sword) { if (hasSwordPassive(u) && canMove && !turnActionUsed) return true; continue; }
      if (isPillar(t)) continue; // 石柱不可攻击、不可进入
      if (t.player !== player && !turnActionUsed) return true;
    }
    // 天穹射手：普攻仅直线 2 格（同一行/列）
    if ((u.heroId === "ranger" || isDragonForm(u)) && !turnActionUsed) {
      for (const [rr, cc] of cellsWithin(pos.r, pos.c, 2, false)) {
        if (Math.abs(rr - pos.r) + Math.abs(cc - pos.c) !== 2) continue;
        if (rr !== pos.r && cc !== pos.c) continue;
        const t = unitAt(rr, cc);
        if (t && t.player !== player) return true;
      }
    }
    if (!silenced && heroHasFreeUses(u)) return true; // 剑圣仍可使用
    // 不耗行动步数的主动技能（金元素等）：即使本回合已行动也可用
    if (!silenced) {
      const skills = unitSkills(u);
      for (let i = 0; i < skills.length; i++) {
        const sk = skills[i];
        if (!sk || isPassiveSkill(sk)) continue;
        if (sk.free && skillUsesLeft(u, i) > 0 && !(isRooted(u) && isSelfMoveSkill(u, sk))) return true;
      }
    }
  }
  return false;
}
/* 是否还有合法“移动”可做（定身 / 冰封 / 被抓 / 眩晕、四周被占或石柱均不算） */
function hasAnyMove(player) {
  for (const u of unitsOf(player)) {
    if (u.frozen > 0) continue;
    if (isDisabled(u) || isRooted(u)) continue;
    const pos = findPos(u);
    if (!pos) continue;
    for (const [dr, dc] of DIRS) {
      const nr = pos.r + dr, nc = pos.c + dc;
      if (!inBounds(nr, nc)) continue;
      const t = board[nr][nc];
      if (!t) return true;
      if (t.sword && hasSwordPassive(u)) return true;
    }
  }
  return false;
}
function dirName(dir) {
  if (dir[0] === -1) return "上";
  if (dir[0] === 1) return "下";
  if (dir[1] === -1) return "左";
  return "右";
}

/* ========================= 夹击判定（核心） =========================
 * 判定流程（严格分三步，避免递归）：
 *   第 1 步：根据“单位位置 / 阵营 / 棋盘边界”计算每名英雄的【基础夹击】
 *   第 2 步：对处于基础夹击的英雄，检查是否有【未被基础夹击的相邻队友】提供保护
 *   第 3 步：最终夹击 = 基础夹击 且 未被保护
 * 注意：保护者是否“自身被夹击”只参考其【基础夹击】，不再考虑它是否被保护，
 *       因此不会出现递归或循环判定。
 * ================================================================== */

/* 统计某格在四个正交方向上的“夹击方向数”：
 *   每有一名相邻敌人 → +1
 *   每有一侧紧贴棋盘边界、石柱或雪峰→ +1
 * 直角相邻（如 左+上）、斜对角不额外限制；同方向的队友/空格不计。
 * 返回 { enemy, wall, total }。 */
document.querySelectorAll(".rules li").forEach(item => {
  if (item.textContent.startsWith("夹击（")) {
    item.append(" 石柱和霜月雪峰按墙计算，阿修罗掉落的剑不计入夹击。");
  }
});
function flankCountAt(r, c) {
  const u = board[r][c];
  if (!isUnit(u) || isMirror(u) || u.neutralNoFlank) return { enemy: 0, wall: 0, total: 0 };
  const f = u.player;
  let enemy = 0;
  let wall = 0;
  const seen = new Set();
  for (const [dr, dc] of DIRS) {
    const nr = r + dr;
    const nc = c + dc;
    if (!inBounds(nr, nc) || board[nr][nc]?.pillar) {
      wall++; // 棋盘边界、石柱和雪峰各算 1 个夹击方向
      continue;
    }
    const t = unitAt(nr, nc);
    if (t && !t.sword && !isMirror(t) && !t.neutralNoFlank && t.player !== f && !seen.has(t.uid)) { seen.add(t.uid); enemy++; } // 同一 2×2 实体只算一个夹击方向
  }
  return { enemy, wall, total: enemy + wall };
}

/* 基础夹击：至少相邻 1 名敌人，且夹击方向总数 ≥ 2（敌人 + 墙）。
 * 例：两名敌人（正相对或直角）→ 触发；一名敌人 + 一侧墙 → 触发；
 *     一名敌人且四周无墙 → 不触发。 */
function baseFlankedAt(r, c) {
  const fc = flankCountAt(r, c);
  return fc.enemy >= 1 && fc.total >= 2;
}

/* 计算全体英雄的夹击信息：Map<uid, {base, protected, flanked}> */
function computeFlankInfo() {
  const info = new Map();

  // 第 1 步：基础夹击 + 夹击方向数
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++) {
      const u = board[r][c];
      if (!isUnit(u) || isMirror(u)) continue;
      const fc = flankCountAt(r, c);
      info.set(u.uid, {
        enemy: fc.enemy,
        wall: fc.wall,
        count: fc.total,
        base: fc.enemy >= 1 && fc.total >= 2,
        protected: false,
        flanked: false,
        bonus: 0,
      });
    }

  // 第 2 步：队友保护（仅相邻正交的、自身【基础】未被夹击的队友才有资格保护）
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++) {
      const u = board[r][c];
      if (!isUnit(u) || isMirror(u)) continue;
      const d = info.get(u.uid);
      if (!d || !d.base) continue;
      for (const [dr, dc] of DIRS) {
        const v = unitAt(r + dr, c + dc);
        if (v && !isMirror(v) && v.player === u.player && info.get(v.uid) && !info.get(v.uid).base) {
          d.protected = true;
          break;
        }
      }
    }

  // 第 3 步：最终夹击 + 额外伤害（孤胆侠·孤胆激活时【免疫夹击加成】）
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++) {
      const u = board[r][c];
      if (!isUnit(u) || isMirror(u)) continue;
      const d = info.get(u.uid);
      if (!d) continue;
      d.immune = flankImmune(u);                       // 免疫夹击（孤胆侠·孤胆生效）
      d.flanked = d.base && !d.protected && !d.immune; // 免疫时不算夹击
      d.bonus = d.flanked ? d.count - 1 : 0;
    }

  return info;
}

/* 刺客·暗杀：刺客是否参与了针对 target 的夹击。
 * 包含两种情况：攻击者本身是刺客；或目标相邻存在「与攻击者同阵营」的刺客（协助夹击）。 */
function assassinInFlank(attacker, target) {
  if (!attacker || attacker.sword || isSilenced(attacker)) return false;
  const p = findPos(target);
  if (!p) return false;
  for (const [dr, dc] of DIRS) {
    const v = unitAt(p.r + dr, p.c + dc);
    if (v && !v.sword && v.player === attacker.player && hasPassiveEffect(v, "assassin", "暗杀")) return true;
  }
  return false;
}

/* ---------------- 西楚霸王·鬼雄 ---------------- */
/* 鬼雄是否已触发（触发后进入「绝境」：普通攻击伤害永久 +1） */
function isGuixiongActive(u) {
  return !!(u && !u.sword && hasPassiveEffect(u, "xiangyu", "鬼雄") && u.guixiongUsed);
}
/* 鬼雄触发时的九宫格反击：对周围 8 格内所有敌方英雄各造成 2 点伤害（走统一伤害结算） */
function guixiongVictims(u) {
  const pos = u ? findPos(u) : null;
  if (!pos) return [];
  const victims = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const t = unitAt(pos.r + dr, pos.c + dc);
      if (isUnit(t) && t.player !== u.player && !victims.includes(t)) victims.push(t);
    }
  }
  return victims;
}
function guixiongCounter(u, readyVictims) {
  if (!u || !findPos(u)) return 0;
  const victims = readyVictims || guixiongVictims(u);
  reactionFx("retaliate","xiangyu",findPos(u),null,{cells:victims.map(v=>findPos(v)).filter(Boolean)});
  let hit = 0;
  for (const t of victims) {
    if (!findPos(t)) continue;
    applyDamage(t, 2, "skill", u); // 统一结算：护盾 / 闪避 / 阵亡 / 被动均生效
    hit++;
  }
  return hit;
}

/* 普通攻击伤害结算（纯计算，不产生副作用，便于测试）：
 * 基础伤害 1；若目标被夹击，额外 =（夹击方向数 − 1）。
 * 例：2 个方向 +1（共 2 点）、3 个方向 +2（共 3 点）、4 个方向 +3（共 4 点）。
 * 【刺客·暗杀】：刺客参与本次夹击时，夹击额外 +1（同一次夹击最多 +1）。
 * 【西楚霸王·绝境】：鬼雄触发后，普通攻击额外 +1（永久，仅普攻）。 */
function resolveNormalAttack(attacker, target) {
  const info = computeFlankInfo();
  const d = info.get(target.uid) || { base: false, protected: false, flanked: false, count: 0, bonus: 0 };
  const assassin = d.flanked && assassinInFlank(attacker, target) ? 1 : 0;
  const guixiong = isGuixiongActive(attacker) ? 1 : 0;
  const berserker = berserkerNormalBonus(attacker);
  const dragon = isDragonFire(attacker) ? 1 : 0;
  return {
    base: d.base,
    protected: d.protected,
    count: d.count,
    flank: d.flanked,
    bonus: d.bonus,
    assassin,
    guixiong,
    berserker,
    dragon,
    damage: BASE_ATTACK + d.bonus + assassin + guixiong + berserker + dragon,
  };
}

/* ============================ 初始化 / 布阵 ============================ */
function drawLocalPools() {
  const ids = HEROES.map((h) => h.id);
  const sh = ids.slice();
  for (let i = sh.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = sh[i]; sh[i] = sh[j]; sh[j] = t;
  }
  localPools = { 1: sh.slice(0, 3), 2: sh.slice(3, 6) };
  wildcards = { 1: 3, 2: 3 };
  wildcardMode = false;
  pendingWildcard = false;
}

function firstAvailableHero(player) {
  const used = placedIds[player] || [];
  let list;
  if (gameMode === "online" && onlinePool && onlinePool.length) {
    list = onlinePool.map((id) => heroDef(id)).filter(Boolean);
  } else if (gameMode === "local" && localPools[player] && localPools[player].length) {
    list = localPools[player].map((id) => heroDef(id)).filter(Boolean);
  } else {
    list = HEROES;
  }
  const h = list.find((x) => !used.includes(x.id));
  return h ? h.id : null;
}

/* ============================ 悔棋（本地 / AI） ============================ */
function pushHistory() {
  if (gameMode === "online") return;
  try {
    history.push(JSON.stringify({
      zhou,tricks, board, phase, currentPlayer, winner, unitSeq, toPlace, placedIds,
      divineCursor, talisman, talismanUsed, talismanBuff, extraMoves, graveyard, reviveOptions,
      logs, turnActionUsed, turnActionsLeft, turnActionsMax, turnActorUid,
      empowerTurnActive, mists, blackFlames, meteors, meteorSeq, crosses, crossSeq, elementFields, elementFieldSeq,
      timeAnchors, timeAnchorSeq, holyDomains, holyDomainSeq, pendingHero, wildcards, localPools,
      wildcardMode, pendingWildcard, onlineWildcards, turnSerial, matchStats,
      sceneState: window.BattlefieldScenes ? window.BattlefieldScenes.getState() : null,
    }));
    if (history.length > 40) history.shift();
  } catch (e) { /* 快照失败不影响对局 */ }
}
function applyHistorySnapshot(s) {
  zhou=s.zhou||[];tricks=s.tricks||{};
  divineCursor = s.divineCursor || {1:0, 2:0};
  divineOffer = null;
  divineOfferDismissed = false;
  omniPendingChoice = null;
  closeDivinePanel();
  board = s.board || [];
  phase = s.phase || "placement";
  currentPlayer = s.currentPlayer || 1;
  winner = s.winner || 0;
  unitSeq = s.unitSeq || unitSeq;
  toPlace = s.toPlace != null ? s.toPlace : toPlace;
  placedIds = s.placedIds || { 1: [], 2: [] };
  talisman = s.talisman || talisman;
  talismanUsed = s.talismanUsed || talismanUsed;
  talismanBuff = s.talismanBuff || { assaultPlayer: 0, guardPlayer: 0, guardTurns: 0 };
  extraMoves = s.extraMoves || 0;
  graveyard = s.graveyard || [];
  reviveOptions = [];
  logs = s.logs || [];
  turnActionUsed = !!s.turnActionUsed;
  turnActionsLeft = s.turnActionsLeft != null ? s.turnActionsLeft : 1;
  turnActionsMax = s.turnActionsMax != null ? s.turnActionsMax : 1;
  turnActorUid = s.turnActorUid || 0;
  empowerTurnActive = !!s.empowerTurnActive;
  mists = s.mists || {};
  blackFlames = s.blackFlames || {};
  meteors = Array.isArray(s.meteors) ? JSON.parse(JSON.stringify(s.meteors)) : [];
  meteorSeq = s.meteorSeq || meteors.reduce((mx, m) => Math.max(mx, m.id || 0), 0);
  crosses = Array.isArray(s.crosses) ? JSON.parse(JSON.stringify(s.crosses)) : [];
  crossSeq = s.crossSeq || crosses.reduce((mx, x) => Math.max(mx, x.id || 0), 0);
  elementFields = Array.isArray(s.elementFields) ? JSON.parse(JSON.stringify(s.elementFields)) : [];
  elementFieldSeq = s.elementFieldSeq || elementFields.reduce((mx, f) => Math.max(mx, f.id || 0), 0);
  timeAnchors = Array.isArray(s.timeAnchors) ? JSON.parse(JSON.stringify(s.timeAnchors)) : [];
  timeAnchorSeq = s.timeAnchorSeq || timeAnchors.reduce((mx, a) => Math.max(mx, a.id || 0), 0);
  holyDomains = Array.isArray(s.holyDomains) ? JSON.parse(JSON.stringify(s.holyDomains)) : [];
  holyDomainSeq = s.holyDomainSeq || holyDomains.reduce((mx, d) => Math.max(mx, d.id || 0), 0);
  if (window.BattlefieldScenes && s.sceneState) window.BattlefieldScenes.importState(s.sceneState, s.sceneState.id);
  pendingHero = s.pendingHero || null;
  wildcards = s.wildcards || { 1: 0, 2: 0 };
  localPools = s.localPools || { 1: [], 2: [] };
  wildcardMode = !!s.wildcardMode;
  pendingWildcard = !!s.pendingWildcard;
  onlineWildcards = s.onlineWildcards || 0;
  turnSerial = s.turnSerial || 0;
  matchStats = s.matchStats || matchStats;
}
function clearVictoryUi() {
  clearVictoryTimers();
  victorySeq = { active: false, played: false, resultShown: false, timers: [] };
  if (window.BFX) window.BFX.victoryHide();
  overlayEl.classList.add("hidden");
  const skip = document.getElementById("victory-skip");
  if (skip) skip.classList.add("hidden");
}
function undoStep() {
  if (gameMode === "online") { addLog("联机对局由服务器结算，不能悔棋。"); render(); return; }
  if (undoLocked) { addLog("本回合已触发不可悔棋的行动（龙魂判定 / 猎人心流等），不能悔棋。"); render(); return; }
  if (history.length <= historyBase) { addLog("已经回到本回合的第一步，无法再悔棋。"); render(); return; }
  applyHistorySnapshot(JSON.parse(history.pop()));
  // AI 模式：继续回退到本回合的起点，避免刚悔棋 AI 立刻又行动
  if (gameMode === "ai") {
    let guard = 0;
    while (currentPlayer === aiPlayer && history.length > historyBase && guard++ < 8) {
      applyHistorySnapshot(JSON.parse(history.pop()));
    }
  }
  clearVictoryUi();
  selected = null;
  moveTargets = [];
  attackTargets = [];
  skillTargets = [];
  skillMode = false;
  skillSub = null;
  dashOptions = [];
  talismanMode = null;
  talismanTargets = [];
  fx = [];
  inputLockUntil = 0;
  if (window.BFX) window.BFX.clear();
  if(phase==="placement"){
    wildcardMode=false;
    addLog("↩ 已撤销上一名英雄的部署，可重新放置。");
  }else addLog("↩ 悔棋：已回退到上一步。");
  render();
}

function init() {
  zhou=[];tricks={};lastCardSeq=0;
  divineDraws = {1: [], 2: []};
  divineCursor = {1: 0, 2: 0};
  pickedTalisman = null;
  if (window.BoardScenes) window.BoardScenes.next();
  board = [];
  clearVisualFx();
  for (let r = 0; r < SIZE; r++) {
    const row = [];
    for (let c = 0; c < SIZE; c++) row.push(null);
    board.push(row);
  }
  phase = "placement";
  currentPlayer = 1;
  toPlace = SOLDIERS_PER_PLAYER;
  placedIds = { 1: [], 2: [] };
  // 本地双人：每局重新抽取候选英雄；其它模式不抽
  if (gameMode === "local") drawLocalPools();
  else { localPools = { 1: [], 2: [] }; wildcards = { 1: 0, 2: 0 }; wildcardMode = false; pendingWildcard = false; }
  onlineWildcards = 0;
  onlineCardSlots = [];
  undoLocked = false;
  history = [];
  historyBase = 0;
  pendingHero = firstAvailableHero(1);
  selected = null;
  moveTargets = [];
  attackTargets = [];
  skillTargets = [];
  skillMode = false;
  winner = 0;
  logs = [];
  if (window.BFX) window.BFX.clear(); // 新开一局：清空上一局的战场痕迹与粒子
  if (window.SFX) window.SFX.stopAll(); // 清理上一局可能残留的持续音
  inputLockUntil = 0;
  unitSeq = 1;
  fx = [];
  // 锦囊：重新随机抽取，并清空所有临时效果
  talisman = { 1: drawTalismanId(), 2: drawTalismanId() };
  talismanUsed = { 1: false, 2: false };
  talismanMode = null;
  talismanTargets = [];
  divineOffer = null;
  divineOfferDismissed = false;
  talismanBuff = { assaultPlayer: 0, guardPlayer: 0, guardTurns: 0 };
  extraMoves = 0;
  graveyard = [];
  reviveOptions = [];
  mists = {};
  blackFlames = {};
  elementFields = [];
  elementFieldSeq = 0;
  meteors = [];
  meteorSeq = 0;
  crosses = [];
  crossSeq = 0;
  timeAnchors = [];
  timeAnchorSeq = 0;
  holyDomains = [];
  holyDomainSeq = 0;
  // 对局统计 & 结算演出：重置
  matchStats = { damage: { 1: 0, 2: 0 }, kills: { 1: 0, 2: 0 }, startedAt: Date.now(), endedAt: 0, lastKiller: null };
  clearVictoryTimers();
  victorySeq = { active: false, played: false, resultShown: false, timers: [] };
  if (window.BFX) window.BFX.victoryHide();
  const _skip0 = document.getElementById("victory-skip");
  if (_skip0) _skip0.classList.add("hidden");
  if (overlayStatsEl) overlayStatsEl.innerHTML = "";
  overlayEl.classList.add("hidden");
  addLog("对局开始：双方各自选择并放置 3 名英雄。");
  addLog("🎴 双方各抽取了一张锦囊（见右侧「我的锦囊」）。");
  render();
  aiKick();
}

function handlePlacement(r, c) {
  if (phase!=="placement"||placedIds[mySide()]?.length>=SOLDIERS_PER_PLAYER)return;
  if (gameMode === "online") {
    const me = mySide();
    if (territoryOf(c) !== me) { addLog("只能在自己的半场放置英雄。"); render(); return; }
    if (!pendingHero) { addLog("请先选择一名候选英雄。"); render(); return; }
    if (onlinePool && onlinePool.length && onlinePool.indexOf(pendingHero) < 0 && !(pendingWildcard && onlineWildcards > 0)) {
      addLog("只能部署候选池中的英雄（可使用选将卡任选）。");
      render();
      return;
    }
    if (board[r][c]) { addLog("该格已被占用。"); render(); return; }
    onlineForward({ type: "place", heroId: pendingHero, r, c, manualReady:!!window.NET?.cloud });
    wildcardMode = false;
    pendingWildcard = false;
    return;
  }
  if (territoryOf(c) !== currentPlayer) {
    addLog("只能在自己的半场放置英雄。");
    render();
    return;
  }
  if (board[r][c]) return;
  if (!pendingHero) {
    addLog("请先在右侧选择一名英雄。");
    render();
    return;
  }
  if (placedIds[currentPlayer].includes(pendingHero)) {
    addLog("同一阵营不能重复选择同一名英雄。");
    render();
    return;
  }
  if (gameMode === "local" && !pendingWildcard && localPools[currentPlayer] && localPools[currentPlayer].length && localPools[currentPlayer].indexOf(pendingHero) < 0) {
    addLog("该英雄不在本局抽取的候选池中；可使用「选将卡」任选一名英雄。");
    render();
    return;
  }
  pushHistory();
  const def = heroDef(pendingHero);
  const unit = {
    uid: unitSeq++,
    heroId: def.id,
    player: currentPlayer,
    hp: def.hp,
    maxHp: def.hp,
    shield: 0,
    shieldLayers: [],           // 限时护盾层：{ amount, turns, label }
    frozen: 0,
    swords: def.blades || 0,    // 阿修罗：携带剑数
    statuses: {},               // 负面状态（抓取等）
    lockUsed: false,            // 孤胆侠：致命伤锁血是否已用
    sdStage: 0,                 // 沧·水调歌头阶段（0=未开始 / 1=第二段待释放）
    dragonMoves: 0,             // 龙人·龙胆：额外移动机会
    empowerTurns: 0,            // 雷电之主·强化剩余自身回合
    chaseStage: 0,              // 刺客·追猎阶段（0=未开始 / 1=第二段待释放）
    chaseMark: 0,               // 被哪个刺客（uid）附加了追猎标记，0=无
    guixiongUsed: false,        // 西楚霸王·鬼雄：首次致命锁血是否已触发
    wxtStage: 0,                // 天道超·万象天引：连招阶段（0=第一段可用 / 1=第二段待执行 / 2=第三段待执行）
    stealth: null,              // 渡鸦·潜行：{ turns, fresh, startTurn, reason, broken }
    ravenBuff: false,           // 渡鸦·影袭强化：下一次主动攻击 +1
    ravenDouble: false,         // 渡鸦·潜行双动：本次潜行是否还有一次双动机会
    ravenDoubleUsed: false,     // 双动的第一次「走」是否已使用
    metalBuff: false,           // 金元素·金属强化：下一次普通攻击 +1 并定身
    metalTide: 0,               // 金元素·金属狂潮：剩余自身行动回合（受伤减半）
    meditate: null,             // 金蝉·禅坐：{ turns, dealt, healed, castTurn }
    timeStop: null,             // 时间行者：时间停止 { turns, sourceUid, ... }
    timeStopPending: [],        // 时停结束时才结算的延迟效果
    skillTurnUsed: {},          // 本回合已使用的 oncePerTurn 技能索引
    wolfForm: "human", wolfHumanTargets: [], wolfAttackChain: false, wolfActionsLeft: 0,
    wolfDashStage: 0, wolfShiftGrantTurn: 0, wolfExtraUsed: false, wolfKillRefresh: false, wolfDashAnchor: null,
    dragonForm: "human",        // 龙骑士：human / ice / fire
    dragonPending: false,       // 龙骑士：已觉醒，等待玩家选择冰/火
    dragonAwakened: false,      // 龙骑士：是否已选择龙形态
    dragonHumanUses: 1,         // 人形态冲阵独立次数
    dragonDragonUses: 1,        // 龙形态龙之冲阵独立次数
    facing: currentPlayer === 1 ? [0, 1] : [0, -1], // 鹰佐等：当前朝向 [dr,dc]
    rbStage: 0,                 // 鹰佐·雷鸣刀：0=未开始 / 1=第二段待执行 / 2=第三段待执行
    rbBlade: null,              // 鹰佐·雷鸣刀：雷刀位置 { r, c }（不占格）
    rbDir: null,                // 鹰佐·雷鸣刀：第一段选择的突进方向 [dr,dc]
    crowForm: null,             // 须佐·鸦天狗：{ turns, dir:[dr,dc], castTurn }
    copiedSkill: null,          // 窃神·窃取权柄：复制的技能对象
    copiedUses: 0,              // 复制技能独立次数
    copiedFrom: null,           // 复制来源 { uid, player, heroId, name, skillName }
    divineSkill: null,          // 请神令：额外获得的技能
    divineUses: 0,
    divineFrom: null,           // 请神令来源 { heroId, name, skillName, passive }
  };
  initUnitUses(unit, def);
  board[r][c] = unit;
  placedIds[currentPlayer].push(def.id);
  if (gameMode === "local" && pendingWildcard) {
    wildcards[currentPlayer] = Math.max(0, wildcards[currentPlayer] - 1);
    addLog("🎟 选将卡已使用（玩家" + currentPlayer + " 剩余 " + wildcards[currentPlayer] + " 张）。");
  }
  pendingWildcard = false;
  wildcardMode = false;
  toPlace -= 1;
  addLog("玩家" + currentPlayer + " 放置了 " + def.name + "（" + def.hp + " 血）。");

  if(toPlace===0){
    pendingHero=null;
    if((gameMode==="ai"&&currentPlayer===aiPlayer)||window.GameTutorial?.active) finishPlacement();
  }else pendingHero=firstAvailableHero(currentPlayer);
  render();
}
function finishPlacement(){
    if(phase!=="placement"||toPlace!==0||gameMode==="online")return;
    if (currentPlayer === 1) {
      currentPlayer = 2;
      toPlace = SOLDIERS_PER_PLAYER;
      history.length = 0; // 布阵换人后不能撤销对方的布阵
      historyBase = 0;
      wildcardMode = false; pendingWildcard = false;
      pendingHero = firstAvailableHero(2);
    } else {
      phase = "battle";
      currentPlayer = 1;
      wildcardMode = false; pendingWildcard = false;
      if (window.BattlefieldScenes) window.BattlefieldScenes.start();
      beginTurn();
    }
}

/* ============================ 回合 / 选择 ============================ */
function clearSelection() {
  selected = null;
  moveTargets = [];
  attackTargets = [];
  skillTargets = [];
  skillMode = false;
  dashOptions = [];
  talismanMode = null;
  talismanTargets = [];
  omniPendingChoice = null;
  closeOmniPanel();
  closeStealPanel();
  closeMirrorSwapPanel();
  closeElementPanel();
  elementCast = null;
  skillSub = null;
  // 龙胆选点与普通选择互斥；换回合 / 执行其它行动时一并取消
  dragonMoveUnit = null;
  dragonMoveTargets = [];
}

/* 一方的回合开始：恢复“每回合型”技能次数（如阿修罗·剑圣），并清空选中 */
// One state machine for local play, AI simulation and authoritative rooms.
function cardKit(ctx){
  const {board,packs,emit,hit,spot,log,graveyard,spend}=ctx;
  const player=ctx.player;
  const pack=p=>packs[p]||(packs[p]={});
  const live=p=>board.flat().find(u=>u?.heroId==="trickster"&&u.player===p&&!u.titanPart);
  function begin(){
    for(const p of [1,2]){
      const a=packs[p]?.counter;
      if(!a)continue;
      if(player!==p)a.watching=true;
      else if(a.watching){a.ready=true;a.watching=false}
    }
  }
  function record(u,dmg,src){
    if(u.heroId!=="trickster"||!(dmg>0)||!src?.uid||src.player!==3-u.player||src.player!==player)return;
    const a=packs[u.player]?.counter;
    if(!a?.watching||a.uid!==u.uid)return;
    a.loss+=Math.min(Math.max(0,u.hp),dmg);
    a.hits[src.uid]=(a.hits[src.uid]||0)+dmg;
    if(u.hp<=dmg)a.fatal=true;
  }
  function vanish(u,pos){
    const a=packs[u.player]?.counter;
    if(!a?.fatal||a.uid!==u.uid||a.ghost)return false;
    a.ghost={unit:u,r:pos.r,c:pos.c};
    board[pos.r][pos.c]=null;
    log((ctx.prefix||"")+"玩家"+u.player+"·诡术师 阵亡！");
    return true;
  }
  function expire(){
    const a=packs[player]?.counter;
    if(!a?.ready)return;
    if(a.ghost){
      const {unit:u,r,c}=a.ghost;
      graveyard.push({player,heroId:u.heroId,deadUid:u.uid,r,c,usesLeft:0,usesArr:u.usesArr.slice(),snapshot:JSON.parse(JSON.stringify(u))});
      ctx.kill(3-player);
    }
    delete packs[player].counter;
  }
  function cast(u,n,to){
    if(!u||u.heroId!=="trickster"||u.player!==player)return "请选择诡术师";
    const t=pack(player);
    if(n===0){
      if(t.spent||t.counter)return "本局已使用反";
      spend(u,0,0);t.spent=true;
      t.counter={uid:u.uid,loss:0,hits:{}};
    }else if(n===1||n===2){
      const enemy=board.flat().find(e=>e?.uid===to&&e.player===3-player&&!e.isMinion&&!e.sword&&!e.pillar&&!e.hammer&&!e.titanPart&&!e.isMirror&&e.heroId&&!(e.stealth?.turns>0));
      if(!enemy||!ctx.target(enemy))return "请选择可见的敌方英雄";
      if(t.points>=2||t.points===1&&n!==1)return "剩余牌数不足";
      t.points=(t.points||0)+n;
      spend(u,1,t.points===1?1:0);
      emit("hit",ctx.pos(enemy));hit(enemy,n,u);
    }else return "无效点数";
  }
  function release(){
    const t=packs[player],a=t?.counter;
    if(!a?.ready)return "还未到反制回合";
    const u=a.ghost?.unit||live(player);
    if(!u||u.uid!==a.uid)return "诡术师已阵亡";
    if(a.ghost){
      const cell=spot(a.ghost);
      if(!cell)return "棋盘没有复活空格";
      board[cell.r][cell.c]=u;
      emit("return",cell);
      log("🎭 诡术师重返战场");
    }
    delete t.counter;
    u.hp=Math.min(u.maxHp,Math.max(0,u.hp)+a.loss);
    for(const [id,n] of Object.entries(a.hits)){
      const target=board.flat().find(e=>e?.uid===Number(id)&&e.player===3-player&&!e.titanPart);
      if(target){emit("hit",ctx.pos(target));hit(target,n,u)}
    }
  }
  return {begin,record,vanish,expire,cast,release};
}
let tricks={},lastCardSeq=0;
function trickHidden(u){
  return u.heroId==="trickster"&&u.player!==(gameMode==="ai"?3-aiPlayer:mySide());
}
function cardsLocal(){
  return cardKit({board,packs:tricks,player:currentPlayer,graveyard,pos:findPos,
    target:u=>isUnit(u)&&!isMirror(u),spend:setSkillUsesLeft,spot:reviveCellFor,
    hit:(u,n,src)=>applyDamage(u,n,"skill",src),log:addLog,
    kill:p=>matchStats.kills[p]++,emit:cardFX});
}
function playCard(u,n,target){
  if(phase!=="battle"||onlineBlocked()||dragonPendingFor(currentPlayer))return false;
  const release=n===-1;
  if(!release&&(!u||!findPos(u)||u.player!==currentPlayer||u.frozen>0||skillBlockedByStatus(u)||isDisabled(u)||!skillUsesLeft(u,n?1:0)))return false;
  if(onlineForward(release?{type:"trickRelease"}:{type:"skill",from:findPos(u),idx:n?1:0,points:n,targetUid:target?.uid}))return true;
  pushHistory();
  const issue=release?cardsLocal().release():cardsLocal().cast(u,n,target?.uid);
  if(issue){history.pop();addLog(issue);render();return false}
  clearSelection();
  if(!checkVictory())render();
  return true;
}
function cardButton(text,fn,disabled=false,active=false){
  const b=document.createElement("button");
  b.type="button";b.className="skill-btn"+(active?" active":"");b.textContent=text;b.disabled=disabled;
  b.style.background=active?"linear-gradient(120deg,#a52344,#6e143b)":"linear-gradient(120deg,#48152c,#24172e 70%,#4c2d21)";
  b.style.color="#ffe4ad";b.style.borderColor=active?"#fff1cc":"#bc8557";
  b.onclick=fn;skillBarEl.appendChild(b);
}
function chooseCard(u,n){
  if(onlineBlocked()||dragonPendingFor(currentPlayer))return;
  if(skillMode&&skillSub?.points===n){clearSelection();render();return}
  clearSelection();selected=findPos(u);if(!selected)return;
  activeSkillIdx=1;skillMode=true;skillSub={kind:"cards",points:n};computeSkillTargets();render();
}
function trickButtons(u,i){
  const t=tricks[u.player]||{},a=t.counter;
  const blocked=u.frozen>0||skillBlockedByStatus(u)||isDisabled(u)||!skillUsesLeft(u,i);
  if(!i){
    if(!a?.ready)cardButton(a?"♠ 反 · 已设伏":t.spent?"♠ 反 · 已用尽":"♠ 反 · 暗中设伏",()=>playCard(u,0),blocked||t.spent);
    return;
  }
  for(const n of t.points?[1]:[1,2]){
    const on=skillMode&&skillSub?.points===n;
    cardButton(on?"取消 · 选择敌方英雄":"♦ 假 · "+n+" 点"+(t.points===2?" · 已用尽":n===1&&!t.points?" · 可再发":""),()=>chooseCard(u,n),blocked||t.points===2,on);
  }
}
function cardFX(kind,pos){
  if(!pos||typeof requestAnimationFrame!=="function"||visualReduce())return;
  requestAnimationFrame(()=>{
    const cell=boardEl.querySelectorAll(".cell")[pos.r*SIZE+pos.c];
    if(!cell||!cell.animate)return;
    const rect=cell.getBoundingClientRect(),w=rect.width,x=rect.left+w/2,y=rect.top+w/2;
    const strike=kind==="hit",reverse=kind==="return",count=strike?5:10;
    for(let i=0;i<count;i++){
      const a=i*2.4,red=i%2===0;
      const el=document.createElement("span");
      el.setAttribute("aria-hidden","true");
      el.style.cssText="position:fixed;pointer-events:none;z-index:9998;display:grid;place-items:center;background:linear-gradient(135deg,#fffdf1,#e9c894);border:1px solid #fec66a;box-shadow:0 0 9px #ef22468a,inset 0 0 0 2px #432032;border-radius:9%;font:bold "+w*.17+"px Georgia;color:"+(red?"#bc113b":"#25142e")+";width:"+w*.225+"px;height:"+w*.32+"px;left:"+(x-w*.112)+"px;top:"+(y-w*.16)+"px";
      el.textContent="♦♠♥♣"[i%4];document.body.appendChild(el);
      const frame=(dx,dy,rot,k,opacity)=>({transform:"perspective(320px) translate("+dx*w+"px,"+dy*w+"px) rotate("+rot+"deg) rotateY("+k+"deg)",opacity});
      const frames=strike?[frame(-.85,.52-i*.13,-85,76,0),frame(-.39,.28-i*.1,25,9,1),frame(0,0,135,0,1),frame(.72,-.6+i*.16,300,85,0)]:
        [frame(0,0,i*20,90,0),frame(.34*Math.cos(a),.34*Math.sin(a),i*45,12,1),frame(.76*Math.cos(a),.66*Math.sin(a)-.26,i*80,210,0)];
      const anim=el.animate(frames,{duration:strike?480:620,delay:i*(strike?38:17),direction:reverse?"reverse":"normal",easing:"cubic-bezier(.21,.63,.42,1)",fill:"both"});
      anim.onfinish=anim.oncancel=()=>el.remove();
    }
    if(strike)cell.animate([{filter:"brightness(1)"},{filter:"brightness(2.1) saturate(.7)",transform:"translateX(3%)"},{filter:"brightness(1)",transform:"translateX(0)"}],{duration:260,delay:125});
  });
}
function cardArt(){
  const v=window.HeroVisuals;if(!v)return;
  const icon=v.skillIcon;
  v.skillIcon=type=>type==="zhouFire"?"🔥":type==="zhouChain"?"⛓️":type==="trickReturn"||type==="trickCard"?'<span aria-hidden="true" style="display:inline-grid;place-items:center;height:1.32em;width:.96em;background:#ffe6b0;box-shadow:0 0 .36em #c8954244;border-radius:.12em;transform:rotate(-12deg);line-height:1;color:'+(type==="trickCard"?"#a31539":"#251630")+'">'+(type==="trickCard"?"♦":"♠")+"</span>":icon(type);
  for(const key of ["visualHTML","portraitHTML"]){
    const original=v[key];
    v[key]=function(id,cls,form){
      if(id!=="trickster"&&id!=="zhouyu")return original.call(v,id,cls,form);
      const full=key==="visualHTML";
      return '<span class="'+(full?'hero-figure-wrap':'hero-art-wrap hero-art-premium')+' '+(cls||'')+'"><img alt="'+(id==="zhouyu"?"周瑜":"诡术师")+'" draggable="false" style="object-fit:contain;width:100%;height:100%" class="'+(full?'hero-figure hero-sprite-image':'hero-art-img')+'" src="'+id+'.png"></span>';
    };
  }
}
cardArt();

function beginTurn() {
  cardsLocal().begin();
  if(gameMode==="ai"&&currentPlayer!==aiPlayer){
    inputLockUntil=0;
    clearSelection();
    hideUnitDetail();
  }
  turnSerial += 1;
  const isExtraTurn = !!turnFxExtra; // 行军令额外回合：不按真实自身回合结算鸦天狗
  // 旧回合不可撤销。清空旧快照，避免达到 40 条上限后下界一直卡在 40。
  history.length = 0;
  historyBase = 0;
  undoLocked = false; // 新回合重置龙魂悔棋锁
  // 时间行者：破空的延迟爆发在自身下一回合开始时触发
  zhouTick(zhouLocal(),currentPlayer,true);if(checkVictory())return;
  processTimeAnchorsStart(currentPlayer);
  if (checkVictory()) return;
  // 金蝉·禅坐：自身行动回合开始时结算九宫格（开启当回合不结算）
  resolveMeditateTurn(currentPlayer);
  if (checkVictory()) return;
  // 须佐·鸦天狗：自身行动回合开始时对前方九宫格结算 0.5（开启当回合不结算；额外回合不推进）
  if (!isExtraTurn) resolveCrowTurn(currentPlayer);
  if (checkVictory()) return;
  // 元素法师·水之庇护：目标下一次自身回合开始时结束并反击
  if (!isExtraTurn) { resolveWaterGuards(currentPlayer); if (checkVictory()) return; }
  // 杨戬等临时护盾：按自身真实行动回合倒计时，额外回合不推进
  if (!isExtraTurn) tickShieldLayers(currentPlayer);
  for (const u of unitsOf(currentPlayer)) {
    u.skillTurnUsed = {};
    if (isWolfking(u)) {
      u.wolfHumanTargets = [];
      u.wolfAttackChain = false;
      u.wolfDashStage = 0;
      u.wolfDashAnchor = null;
      u.wolfShiftGrantTurn = 0;
      u.wolfExtraUsed = false;
      u.wolfKillRefresh = false;
      u.wolfActionsLeft = u.wolfForm === "wolf" ? 2 : 0;
    }
    if (isDragonknight(u)) checkDragonAwakening(u);
    const skills = unitSkills(u);
    skills.forEach((s, i) => {
      if (s && s.perTurn) setSkillUsesLeft(u, i, s.perTurn);
    });
  }
  turnActionUsed = false;
  // 雷电之主：强化回合 → 每回合 2 次行动（仅限该英雄）
  const emp = empoweredActorFor(currentPlayer);
  empowerTurnActive = !!emp;
  const tdef = heroDef("thunder");
  turnActionsMax = emp ? ((tdef && tdef.skill && tdef.skill.empowerActions) || 2) : 1;
  turnActionsLeft = turnActionsMax;
  turnActorUid = emp ? emp.uid : 0;
  extraMoves = 0;
  // 锦囊：清理只为上一方生效的临时效果
  if (talismanBuff.assaultPlayer && talismanBuff.assaultPlayer !== currentPlayer) talismanBuff.assaultPlayer = 0;
  // 坚守令：在受保护方每个真实回合开始时扣减，持续到对手接下来的两个回合结束。
  if (!isExtraTurn && talismanBuff.guardPlayer === currentPlayer && (talismanBuff.guardTurns || 0) > 0) {
    talismanBuff.guardTurns -= 1;
    if (talismanBuff.guardTurns <= 0) { talismanBuff.guardTurns = 0; talismanBuff.guardPlayer = 0; }
  }
  clearSelection();
  if (window.SFX) window.SFX.unlock();
  if (phase === "battle") {
    if (!turnFxSuppress && window.BFX) {
      let title;
      if (gameMode === "online" && window.NET && window.NET.myPlayer) {
        title = currentPlayer === window.NET.myPlayer ? "你的回合" : "对手回合";
      } else if (gameMode === "ai") {
        title = currentPlayer === aiPlayer ? "对手回合" : "你的回合";
      } else {
        title = "玩家 " + currentPlayer + " 的回合";
      }
      const extra = turnFxExtra;
      try {
        window.BFX.turnTransition({
          player: currentPlayer,
          extra,
          title: extra ? "额外回合" : title,
          sub: extra
            ? "玩家 " + currentPlayer + " 继续行动 · 技能次数不刷新"
            : "玩家 " + currentPlayer + (gameMode === "ai" && currentPlayer === aiPlayer ? " · AI" : ""),
        });
      } catch (e) { /* 表现层失败不影响回合 */ }
      // 转场期间短暂锁输入（0.45s，远短于演出本身，不会卡住操作）
      inputLockUntil = Math.max(inputLockUntil, Date.now() + 450);
    } else if (window.BFX && turnFxSuppress) {
      // 自动跳过：只更新回合提示，不播完整转场
      window.BFX.banner("玩家 " + currentPlayer + " 的回合", "");
    }
  }
  turnFxExtra = false;
}

/* 结束当前玩家回合并交给对手（含行军令额外回合）。不含“自动跳过无行动玩家”。 */
function endTurnOnce() {
  cardsLocal().expire();
  if(checkVictory())return;
  if (window.BattlefieldScenes) window.BattlefieldScenes.beforeTurnEnd(currentPlayer);
  // 毒雾：当前玩家位于毒雾格的英雄各受 0.5（在回合结束、离开判定后结算）
  applyMistPoison(currentPlayer);
  applyBlackFlame(currentPlayer);
  zhouTick(zhouLocal(),currentPlayer,false);
  if (checkVictory()) return;
  // 临时石柱：每完成一个完整回合结束衰减一次（生成当回合不扣）
  tickPillars();
  // 神圣加护：释放回合计为第 1 回合，此后每个回合结束递减。
  tickHolyDomains();
  // 泰坦之力：按自身行动回合计时，结束立即恢复 1×1。
  tickTitans(currentPlayer);
  // 舍身守护：标记持续一个完整回合（施放回合结束后才开始计时）。
  tickGuardianMarks();
  // 元素场地：火焰每回合灼烧一名敌人，风眼每回合牵引敌人。
  tickElementFields(currentPlayer);
  for (const u of unitsOf(currentPlayer)) {
    if (!isTimeStopped(u) && u.frozen > 0) u.frozen -= 1;
  }
  tickStatuses(currentPlayer); // 负面状态（如抓取）在本回合结束时递减/结算
  // 雷电之主：强化按“自身回合”计算，本回合若为强化回合则递减；归零时清除护盾
  if (empowerTurnActive) {
    for (const u of unitsOf(currentPlayer)) {
      if (isTimeStopped(u)) continue;
      if (u.heroId === "thunder" && (u.empowerTurns || 0) > 0) {
        u.empowerTurns -= 1;
        if (u.empowerTurns <= 0) {
          u.shield = 0;
          addLog("⚡ 雷电之主的强化状态结束（剩余护盾清除）。");
          if (window.SFX) {
            window.SFX.play("buffDown", { hero: "thunder" });
            window.SFX.stopLoop("empower");
          }
          if (window.BFX) {
            const pp = findPos(u);
            if (pp) window.BFX.cast({ type: "passive", heroId: "thunder", caster: { r: pp.r, c: pp.c } });
          }
        }
      }
    }
  }
  empowerTurnActive = false;
  // 行军令：若本回合附加了「额外回合」，则不交给对方，而是让当前玩家再获得一个完整回合
  const samePlayer = extraTurnPending;
  extraTurnPending = false;
  // 渡鸦：潜行时长只在真实回合交接时推进（行军令额外回合不缩短）；双动机会在回合结束时作废
  tickRavenTurn(currentPlayer, !samePlayer);
  // 金元素·金属狂潮：按自己的行动回合计时（本回合使用后跨 3 个自身回合）
  tickMetalTurn(currentPlayer);
  // 时间行者：裂空斩 / 破空在下一回合结束时回归锚点
  processTimeAnchorsEnd(currentPlayer);
  if (checkVictory()) { render(); return; }
  // 毒雾 / 黑炎 / 天罚：只在真实回合交接时推进（额外回合不缩短）
  if (!samePlayer) {
    tickMists();
    tickBlackFlames();
    tickMeteors(currentPlayer, true);
    if (checkVictory()) { render(); return; }
    if (window.BattlefieldScenes) window.BattlefieldScenes.afterTurnEnd(currentPlayer);
    if (checkVictory()) { render(); return; }
    currentPlayer = currentPlayer === 1 ? 2 : 1;
  }
  turnFxExtra = samePlayer;
  // 阶段 A：当前回合收束（短促低频；与技能音效分离）
  if (!turnFxSuppress && window.SFX) window.SFX.play("turnEnd", {});
  beginTurn();
  if (samePlayer) addLog("🐎 行军令：玩家" + currentPlayer + " 获得一个额外回合（行动已刷新）。");
  render();
  // 回合交接后触发 AI（此前 AI 依赖“行动时自动结束回合”的棋盘点击回调，改为手动结束后必须在这里补上）
  aiKick();
}

/* 统一结束回合：结束当前玩家回合；若接手的一方没有任何合法行动（全被冰封 / 被抓取等），
 * 自动继续推进（带上限防止双方连续无行动时死循环）。联机由服务端权威处理，客户端只在单机 / AI 执行。 */
function endTurn() {
  if (dragonPendingFor(currentPlayer)) {
    addLog("请先选择龙魂觉醒形态（冰龙 / 火龙）。");
    render();
    return;
  }
  endTurnOnce();
  settleStuckTurns();
}
function settleStuckTurns() {
  if (gameMode === "online") return;
  let guard = 0;
  while (guard++ < 4 && phase === "battle" && !hasAnyAction(currentPlayer)) {
    addLog("⏭ 玩家" + currentPlayer + " 没有可执行的行动（被冰封 / 抓取等），自动结束回合。");
    // 自动跳过时抑制完整转场，避免双方连续无行动时动画连播
    const prevSuppress = turnFxSuppress;
    turnFxSuppress = true;
    endTurnOnce();
    turnFxSuppress = prevSuppress;
  }
}

/* 一次行动后的收尾。
 * 回合不再自动结束：行动完成后仍停留在当前回合，玩家可继续使用锦囊 /
 * 「不耗步」技能 / 行军令的额外移动，最后手动点「结束回合」交给对方。
 * - isFree=true（不耗步技能）不消耗行动机会；
 * - 普通行动消耗 1 次行动机会（雷电之主强化回合为 2 次）。 */
function afterAction(actor, isFree, keepOpen, normalAttack = false) {
  inputLockUntil = Date.now() + 160; // 表现层：极短输入锁，防止连点造成重复行动（规则本身也会校验）
  const wolfHumanChain = !!(actor && isWolfHuman(actor) && actor.wolfAttackChain);
  const wolfActions = !!(actor && isWolfking(actor) && actor.wolfForm === "wolf");
  clearSelection();
  if (checkVictory()) return;
  if (!isFree) {
    turnActionsLeft -= 1;
    turnActionUsed = turnActionsLeft <= 0;
    if (wolfActions) {
      if (actor.wolfKillRefresh) {
        actor.wolfKillRefresh = false;
        actor.wolfActionsLeft = 2;
        turnActionUsed = false;
        turnActionsLeft = 0;
        turnActorUid = actor.uid;
        actor.wolfExtraUsed = true;
      } else {
        // 满月：非击杀普攻结束本轮连动，只有先移动才有第二步。
        if (normalAttack) {
          actor.wolfActionsLeft = 0;
          turnActionsLeft = 0;
          turnActionUsed = true;
        } else {
          actor.wolfActionsLeft = Math.max(0, (actor.wolfActionsLeft || 0) - 1);
        }
        if (actor.wolfActionsLeft > 0) {
          turnActionUsed = false;
          turnActionsLeft = 0;
          turnActorUid = actor.uid;
          actor.wolfExtraUsed = true;
        }
      }
    }
    if (wolfHumanChain) {
      // 刷新的是“普攻机会”，不是完整行动：不耗步技能仍可用，普通技能与移动仍不可用。
      turnActionUsed = true;
      turnActionsLeft = 0;
      turnActorUid = actor.uid;
    }
  } else if (wolfActions && actor.wolfKillRefresh) {
    actor.wolfKillRefresh = false;
  }
  render();
}

function checkVictory() {
  if (window.GameTutorial && window.GameTutorial.active) return false;
  if (phase !== "battle") return false;
  const p1 = aliveCount(1)||tricks[1]?.counter?.ghost||0;
  const p2 = aliveCount(2)||tricks[2]?.counter?.ghost||0;
  if (p1 === 0 || p2 === 0) {
    phase = "over";
    winner = p1 === 0 ? 2 : 1;
    // 对局结束：清理临时地形与潜行相关状态
    mists = {};
    blackFlames = {};
    elementFields = [];
    meteors = [];
    crosses = [];
    for (const u of unitsOf(1).concat(unitsOf(2))) { clearRavenStealth(u); resetThunderblade(u); resetCrowForm(u); }
    // 对局结束：清理临时石柱及其计时状态
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (isPillar(board[r][c]) || isMirror(board[r][c])) board[r][c] = null;
    if (!matchStats.endedAt) matchStats.endedAt = Date.now();
    if (!matchStats.startedAt) matchStats.startedAt = matchStats.endedAt;
    addLog("玩家" + winner + " 获胜！");
    clearSelection();
    render();
    startVictorySequence();
    return true;
  }
  return false;
}

/* ============================ 胜负结算演出 ============================ */
/* 本地视角的结果类型：胜利 / 失败 / 平局（本地双人视为“胜利方展示”） */
function resultKind() {
  if (winner === 0) return "draw";
  if (gameMode === "ai") return winner === aiPlayer ? "lose" : "win";
  if (gameMode === "online" && window.NET && window.NET.myPlayer) return winner === window.NET.myPlayer ? "win" : "lose";
  return "win";
}
function clearVictoryTimers() {
  for (const t of victorySeq.timers) clearTimeout(t);
  victorySeq.timers = [];
}
/* 结算主角：优先“最后击杀者”，否则胜利方存活英雄 */
function victoryHeroPick() {
  const side = winner === 1 ? 1 : 2;
  let heroId = "";
  if (matchStats.lastKiller && matchStats.lastKiller.player === side) heroId = matchStats.lastKiller.heroId;
  let cell = null;
  if (heroId) {
    for (const u of unitsOf(side)) {
      if (u.heroId === heroId) { cell = findPos(u); break; }
    }
  }
  if (!cell) {
    const alive = unitsOf(side);
    if (alive.length) { heroId = alive[0].heroId; cell = findPos(alive[0]); }
  }
  return { heroId, cell };
}
/* 结算演出：最后一击余韵 → 胜负氛围 → 标题 → 结算面板；可跳过 */
function startVictorySequence(opts) {
  opts = opts || {};
  if (victorySeq.played) { showResultPanel(); return; }
  victorySeq.played = true;
  victorySeq.active = true;
  victorySeq.resultShown = false;
  clearVictoryTimers();

  const kind = resultKind();
  const fast = !!(window.BFX && window.BFX.options.reduce);
  const tBurst = fast ? 60 : 620;
  const tTitle = fast ? 220 : 1250;
  const tPanel = fast ? 560 : 2350;
  const pick = victoryHeroPick();
  const side = winner === 2 ? 2 : 1;

  const skip = document.getElementById("victory-skip");
  if (skip) skip.classList.toggle("hidden", !!opts.noSkip);

  // 第一阶段：最后一击的余韵（只有真实击杀才停顿/轻闪）
  if (matchStats.lastKiller && window.BFX && !fast) {
    window.BFX.hitstop(140);
    window.BFX.shake(3);
    window.BFX.flash(kind === "lose" ? "#7f1d1d" : "#fde68a", 0.1);
  }

  // 第二阶段：胜负氛围 + 主角专属姿态
  victorySeq.timers.push(setTimeout(() => {
    if (window.BFX) window.BFX.victoryBurst({ kind, side, heroId: pick.heroId, cell: pick.cell });
    if (window.SFX) {
      window.SFX.stopAll();
      window.SFX.play(kind === "win" ? "win" : kind === "lose" ? "lose" : "draw", { hero: pick.heroId });
    }
  }, tBurst));

  // 第三阶段：标题
  victorySeq.timers.push(setTimeout(() => {
    const title = kind === "win" ? "胜利！" : kind === "lose" ? "失败" : "平局";
    const sub = kind === "win"
      ? (gameMode === "local" ? "玩家 " + winner + " 获胜 · 剩余英雄 " + aliveCount(winner) + " 名" : "本场对决，你赢了！")
      : kind === "lose" ? "再接再厉，下一局赢回来" : "势均力敌";
    if (window.BFX) window.BFX.victoryTitle({ kind, title, sub });
  }, tTitle));

  // 第四阶段：结算面板
  victorySeq.timers.push(setTimeout(showResultPanel, tPanel));
}
/* 跳过 / 演出结束：直接展示结算面板（不影响服务端已判定的结果） */
function showResultPanel() {
  clearVictoryTimers();
  victorySeq.active = false;
  victorySeq.resultShown = true;
  const skip = document.getElementById("victory-skip");
  if (skip) skip.classList.add("hidden");
  if (window.BFX) window.BFX.victoryHide();
  updatePanel();
}
/* 重连 / 已结束对局：直接显示面板，不重播整段动画 */
function showResultPanelImmediate() {
  victorySeq.played = true;
  showResultPanel();
}

/* 泰坦形态：与 2×2 四条边相邻的“连续两格”攻击区 */
function titanAttackPairs(u) {
  const p = findPos(u);
  if (!p || !isTitan(u)) return [];
  const sides = [
    [[p.r - 1, p.c], [p.r - 1, p.c + 1]],
    [[p.r + 2, p.c], [p.r + 2, p.c + 1]],
    [[p.r, p.c - 1], [p.r + 1, p.c - 1]],
    [[p.r, p.c + 2], [p.r + 1, p.c + 2]],
  ];
  return sides.filter((pair) => pair.every(([r, c]) => inBounds(r, c)));
}
function titanPairFor(u, r, c) {
  return titanAttackPairs(u).find((pair) => pair.some(([rr, cc]) => rr === r && cc === c)) || null;
}
/* 泰坦变身可选的四格：2×2 必须包含山丘之王当前格，四个候选锚点对应四种包住当前格的方式。 */
function titanPlacementAnchors(u) {
  const p = findPos(u);
  if (!p || isTitan(u)) return [];
  const cand = [
    { r: p.r, c: p.c },
    { r: p.r - 1, c: p.c },
    { r: p.r, c: p.c - 1 },
    { r: p.r - 1, c: p.c - 1 },
  ];
  const seen = new Set();
  const out = [];
  for (const a of cand) {
    const k = a.r + "_" + a.c;
    if (seen.has(k)) continue;
    seen.add(k);
    if (!inBounds(a.r, a.c) || !inBounds(a.r + 1, a.c + 1)) continue;
    if (p.r < a.r || p.r > a.r + 1 || p.c < a.c || p.c > a.c + 1) continue;
    if (canTitanFit(u, a.r, a.c, u.heroId === "hillking")) out.push(a);
  }
  return out;
}
function titanAnchorForClick(u, tr, tc) {
  const anchors = titanPlacementAnchors(u);
  const exact = anchors.find((a) => a.r === tr && a.c === tc);
  if (exact) return exact;
  return anchors.find((a) => tr >= a.r && tr <= a.r + 1 && tc >= a.c && tc <= a.c + 1) || null;
}
function titanPlacementCells(anchor) {
  return [[anchor.r, anchor.c], [anchor.r, anchor.c + 1], [anchor.r + 1, anchor.c], [anchor.r + 1, anchor.c + 1]];
}
function computeTitanTargets(u, pos) {
  if (!isRooted(u)) {
    for (const [dr, dc] of DIRS) {
      const nr = pos.r + dr, nc = pos.c + dc;
      if (!canTitanFit(u, nr, nc, true)) continue;
      moveTargets.push([nr, nc]);
    }
  }
  for (const pair of titanAttackPairs(u)) {
    for (const [r, c] of pair) {
      const t = unitAt(r, c);
      if (t && t !== u && t.player !== u.player) attackTargets.push([r, c]);
    }
  }
}

function computeTargets() {
  moveTargets = [];
  attackTargets = [];
  if (!selected) return;
  const u = board[selected.r][selected.c];
  if (!isUnit(u)) return;
  if (isDisabled(u)) return; // 被抓取 / 眩晕：不能移动或攻击
  if (isMeditating(u)) return; // 禅坐：不能移动或攻击
  if (isCrowForm(u)) return; // 鸦天狗：不能移动或攻击
  if (isTitan(u)) { computeTitanTargets(u, selected); return; }
  const canMove = !isRooted(u) && !(isWolfking(u) && u.wolfAttackChain); // 定身 / 猎人心流刷新期间：不能移动，但仍可攻击
  for (const [dr, dc] of DIRS) {
    const nr = selected.r + dr;
    const nc = selected.c + dc;
    if (!inBounds(nr, nc)) continue;
    const raw = board[nr][nc];
    const t = unitAt(nr, nc);
    if (!raw) { if (canMove) moveTargets.push([nr, nc]); }
    else if (isHammer(raw)) {
      if (raw.owner === u.player && u.heroId === "hillking" && canMove) moveTargets.push([nr, nc]);
    } else if (raw.sword) {
      if (hasSwordPassive(u) && canMove) moveTargets.push([nr, nc]); // 锻剑被动可进入并回收剑
    } else if (isPillar(raw)) {
      // 石柱：阻挡移动，也不能被普通攻击
    } else if (isTitanPart(raw)) {
      // 泰坦占位：可攻击敌方泰坦（解析到 2×2 锚点），但仍阻挡进入
      if (isUnit(t) && t !== u && t.player !== u.player && (!isWolfHuman(u) || wolfHumanCanAttack(u,t))) attackTargets.push([nr, nc]);
    } else if (t && t !== u && t.player !== u.player) {
      if (isWolfHuman(u) && !wolfHumanCanAttack(u, t)) continue;
      attackTargets.push([nr, nc]);
    }
  }
  // 天穹射手 / 龙骑士龙形态：普通攻击可打相邻或同一行/列 2 格；可越过中间单位/石柱
  if (u.heroId === "ranger" || isDragonForm(u)) {
    for (const [rr, cc] of cellsWithin(selected.r, selected.c, 2, false)) {
      if (Math.abs(rr - selected.r) + Math.abs(cc - selected.c) !== 2) continue;
      if (rr !== selected.r && cc !== selected.c) continue; // 禁止斜向/折线 2 格
      const t = unitAt(rr, cc);
      if (isUnit(t) && t.player !== u.player) attackTargets.push([rr, cc]);
    }
  }
}

/* 游侠技能范围：前后左右 range 格（同一行/列）+ 以自身为中心的九宫格 */
function rangerSkillRangeOk(dr, dc, range) {
  if (!dr && !dc) return false;
  if (Math.abs(dr) <= 1 && Math.abs(dc) <= 1) return true; // 九宫格（含四个斜角）
  return (dr === 0 || dc === 0) && Math.abs(dr) + Math.abs(dc) <= (range || 4);
}

/* 天穹射手·穿云箭：沿一个直线方向飞行，返回路径、第一个命中的敌人和阻挡信息。
 * 石柱 / 边界阻挡；其他英雄（友军或敌军）也会让箭矢停止，但只有敌人受伤。 */
function skyarrowPlan(u, r, c, dr, dc) {
  if (!u || (!dr && !dc) || (dr !== 0 && dc !== 0)) return null;
  const path = [];
  for (let k = 1; k < SIZE; k++) {
    const rr = r + dr * k, cc = c + dc * k;
    if (!inBounds(rr, cc)) return { path, hit: null, blocked: "edge", target: null, dir: [dr, dc] };
    const cell = board[rr][cc];
    path.push([rr, cc]);
    if (isPillar(cell) || isHammer(cell)) return { path, hit: null, blocked: "pillar", target: null, dir: [dr, dc] };
    if (isTitanPart(cell)) {
      const t = unitAt(rr, cc);
      return { path, hit: t && t.player !== u.player ? t : null, blocked: t && t.player === u.player ? "ally" : "enemy", target: { r: rr, c: cc }, dir: [dr, dc] };
    }
    if (isUnit(cell)) {
      return { path, hit: cell.player !== u.player ? cell : null, blocked: cell.player === u.player ? "ally" : "enemy", target: { r: rr, c: cc }, dir: [dr, dc] };
    }
  }
  return { path, hit: null, blocked: "edge", target: null, dir: [dr, dc] };
}

/* 天罚：以落点为中心的 3×3 九宫格 */
function meteorCells(r, c, radius) {
  const out = [];
  const rad = radius == null ? 1 : radius;
  for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad; dc <= rad; dc++) {
    const rr = r + dr, cc = c + dc;
    if (inBounds(rr, cc)) out.push([rr, cc]);
  }
  return out;
}
function addMeteor(a, r, c, s) {
  if (!a || !inBounds(r, c)) return null;
  const m = {
    id: ++meteorSeq,
    r, c,
    owner: a.player,
    casterUid: a.uid,
    casterHeroId: a.heroId,
    turns: s.delayTurns == null ? 2 : s.delayTurns,
    damage: s.damage == null ? 2 : s.damage,
    radius: s.radius == null ? 1 : s.radius,
  };
  meteors.push(m);
  return m;
}
function removeMeteor(id) {
  meteors = meteors.filter((m) => m.id !== id);
}
function meteorCaster(m) {
  for (const u of unitsOf(m.owner)) if (u.uid === m.casterUid) return u;
  return { uid: -1, heroId: m.casterHeroId || "ranger", player: m.owner };
}
/* 对方真实回合结束时推进陨星；达到 0 后立即落地结算（权威层也可以是服务端，客户端只镜像） */
function tickMeteors(endedPlayer, realTurn) {
  if (!realTurn || !meteors.length) return;
  const due = [];
  for (const m of meteors) {
    if (m.owner === endedPlayer) continue;
    m.turns -= 1;
    const casterName = "玩家" + m.owner + "·天穹射手";
    if (m.turns > 0) {
      addLog("☄ 天罚倒计时：" + casterName + " 的陨星还有 " + m.turns + " 个完整对手回合坠落（落点 (" +
        (m.r + 1) + "," + (m.c + 1) + ")）。");
    } else {
      addLog("☄ 天罚倒计时结束：" + casterName + " 的陨星锁定落点 (" + (m.r + 1) + "," + (m.c + 1) + ")，即将坠落。");
      due.push(m);
    }
  }
  for (const m of due) {
    resolveMeteor(m);
    removeMeteor(m.id);
  }
}
function resolveMeteor(m) {
  if (!m) return;
  const cells = meteorCells(m.r, m.c, m.radius);
  addLog("☄ 天罚降临！陨星坠落在 (" + (m.r + 1) + "," + (m.c + 1) + ")，3×3 范围内的敌方英雄受到 " + m.damage + " 点伤害。");
  if (window.BFX && window.BFX.meteorImpact) {
    try { window.BFX.meteorImpact({ r: m.r, c: m.c, cells, owner: m.owner }); } catch (e) { /* 表现层失败不影响结算 */ }
  }
  if (window.SFX) window.SFX.play("meteorFall", { hero: "ranger" });
  const src = meteorCaster(m);
  let hit = 0;
  for (const v of areaUnits(cells)) {
    if (!v || v.sword || isPillar(v) || v.player === m.owner) continue;
    const contact = findPos(v);
    const dealt = applyDamage(v, m.damage, "skill", src);
    hit++;
    addLog("☄ 天罚命中：" + label(v) + " 受到 " + m.damage + " 点伤害" +
      (dealt > 0 ? "（实际扣血 " + dealt + "）" : "（护盾 / 闪避 / 减伤后未造成生命伤害）") + "。");
    if (contact && dealt > 0) fx.push({ ...contact, text: "-" + dealt, kind: "skill" });
  }
  if (!hit) addLog("☄ 天罚落点范围内没有敌方英雄，未造成伤害。");
  checkVictory();
}

/* 镜影·镜像分身：与雷电之主·雷霆万钧完全相同的范围（九宫格 8 格 + 四方向第 2 格） */
function mirrorSummonCells(u, r, c) {
  const cand = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (dr === 0 && dc === 0) continue;
    cand.push([r + dr, c + dc]);
  }
  for (const [dr, dc] of DIRS) cand.push([r + dr * 2, c + dc * 2]);
  const seen = new Set();
  const out = [];
  for (const [rr, cc] of cand) {
    if (!inBounds(rr, cc)) continue;
    const key = rr + "_" + cc;
    if (seen.has(key)) continue;
    seen.add(key);
    if (board[rr][cc]) continue;
    out.push([rr, cc]);
  }
  return out;
}
function isMirror(cell) {
  return !!(cell && cell.mirror === true);
}
function mirrorsOf(player) {
  const out = [];
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const v = board[r][c];
    if (isMirror(v) && v.player === player) out.push(v);
  }
  return out;
}
/* 观察者视角：本地/AI 取当前操作方，联机取本人；敌方镜像伪装成镜影本体 */
function mirrorViewerSide() {
  if (gameMode === "online" && window.NET && window.NET.myPlayer) return window.NET.myPlayer;
  if (gameMode === "ai") return aiPlayer === 2 ? 1 : 2;
  return currentPlayer === 2 ? 2 : 1;
}
function isMirrorDisguised(u) {
  return isMirror(u) && u.player !== mirrorViewerSide();
}
function mirrorViewUnit(u) {
  const owner = unitsOf(u.player).find((v) => v.heroId === "mirror");
  return Object.assign({}, u, {
    mirror: false,
    heroId: "mirror",
    hp: owner ? owner.hp : 5,
    maxHp: owner ? owner.maxHp : 5,
    shield: 0,
    shieldLayers: [],
    statuses: {},
    frozen: 0,
    swords: 0,
  });
}
/* 亡灵之主·死亡十字架：不占格的死亡印记 */
function crossesAt(r, c) {
  return crosses.filter((x) => x.r === r && x.c === c);
}
function addDeathCross(target, pos) {
  if (!target || !pos || target.isMinion || target.mirror) return null;
  const m = {
    id: ++crossSeq,
    r: pos.r, c: pos.c,
    player: target.player,
    heroId: target.heroId,
    deadUid: target.uid,
  };
  crosses.push(m);
  return m;
}
function removeCrossesForDead(deadUid) {
  if (!deadUid) return;
  crosses = crosses.filter((x) => x.deadUid !== deadUid);
}
function removeCross(id) {
  crosses = crosses.filter((x) => x.id !== id);
}
/* 亡灵军团落点：优先十字架原格，其次最近空格；避开已有单位/镜像/石柱/剑刃 */
function reviveAllyFromGrave(rec, tr, tc, hp) {
  if (!rec) return null;
  const def = heroDef(rec.heroId);
  if (!def) return null;
  const snap = rec.snapshot ? JSON.parse(JSON.stringify(rec.snapshot)) : null;
  const revived = snap ? Object.assign({}, snap, { uid: unitSeq++, heroId: def.id, player: rec.player, hp: Math.min(hp, def.hp), maxHp: def.hp })
    : { uid: unitSeq++, heroId: def.id, player: rec.player, hp: Math.min(hp, def.hp), maxHp: def.hp,
        shield: 0, shieldLayers: [], frozen: 0, swords: rec.swords || 0, usesLeft: rec.usesLeft || 0,
        usesArr: rec.usesArr && rec.usesArr.length ? rec.usesArr.slice() : undefined, statuses: {},
        lockUsed: !!rec.lockUsed, guixiongUsed: !!rec.guixiongUsed, sdStage: 0, dragonMoves: 0, empowerTurns: 0,
        chaseStage: 0, chaseMark: 0, wxtStage: 0, stealth: null, ravenBuff: false, ravenDouble: false, ravenDoubleUsed: false,
        metalBuff: false, metalTide: 0, meditate: null, facing: rec.player === 1 ? [0, 1] : [0, -1], rbStage: 0, rbBlade: null,
        rbDir: null, crowForm: null, copiedSkill: null, copiedUses: 0, copiedFrom: null,
        divineSkill: null, divineUses: 0, divineFrom: null,
        dragonForm: "human", dragonPending: false, dragonAwakened: false, dragonHumanUses: 1, dragonDragonUses: 1 };
  if (!revived.statuses) revived.statuses = {};
  revived.rbStage = 0; revived.rbBlade = null; revived.rbDir = null; revived.crowForm = null;
  removeCrossesForDead(rec.deadUid || (rec.snapshot && rec.snapshot.uid));
  board[tr][tc] = revived;
  if (revived.hp > 0) checkDragonAwakening(revived);
  graveyard = graveyard.filter((g) => g !== rec);
  addLog("💜 亡语：" + label(revived) + " 在 (" + (tr + 1) + "," + (tc + 1) + ") 复活（" + revived.hp + " 点生命）。");
  if (window.BFX) window.BFX.cast({ type: "soulRevive", heroId: "undead", caster: { r: tr, c: tc } });
  if (window.SFX) window.SFX.play("revive", { hero: def.id });
  return revived;
}
function undeadSpawnCell(cross, reserved) {
  if (!cross) return null;
  const ok = (r, c) => inBounds(r, c) && !board[r][c] && !reserved.has(r + "_" + c);
  if (ok(cross.r, cross.c)) return { r: cross.r, c: cross.c };
  let best = null;
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    if (!ok(r, c)) continue;
    const d = Math.abs(r - cross.r) + Math.abs(c - cross.c);
    if (!best || d < best.d || (d === best.d && (r < best.r || (r === best.r && c < best.c)))) best = { r, c, d };
  }
  return best ? { r: best.r, c: best.c } : null;
}

/* 曼哈顿距离内的所有格子（includeSelf 决定是否含自身格） */
function cellsWithin(r, c, range, includeSelf) {
  const res = [];
  for (let rr = 0; rr < SIZE; rr++)
    for (let cc = 0; cc < SIZE; cc++) {
      const d = Math.abs(rr - r) + Math.abs(cc - c);
      if (d === 0) {
        if (includeSelf) res.push([rr, cc]);
        continue;
      }
      if (d <= range) res.push([rr, cc]);
    }
  return res;
}

/* 剑圣穿过英雄和战争之锤；无落点时可原地斩击。 */
function computeDash(u, r, c, dr, dc) {
  return computeDashPath(u, r, c, dr, dc, 3);
}

/* 依据技能类型计算可选目标格 */
function riftVictims(u, r, c) {
  return DIRS.map(([dr, dc]) => [r + dr, c + dc]).filter(([rr, cc]) => {
    const t = unitAt(rr, cc);
    return t && !t.sword && !isMirror(t) && t.player !== u.player && !hiddenFrom(t, u.player);
  });
}
function computeSkillTargets() {
  skillTargets = [];
  dashOptions = [];
  if (!selected) return;
  const u = board[selected.r][selected.c];
  if (!u || u.sword) return;
  const s = activeSkillOf(u);
  const { r, c } = selected;

  switch (s.type) {
    case "zhouChain":
    case "zhouFire":{
      for(const x of zhouPlans(zhouLocal(),u,selected,s.type)){
        if(skillSub?.kind==="zhou"&&!zhouMatch(x.a,skillSub))continue;
        const p=skillSub?.kind==="zhou"?x.b:x.a;
        if(!isTarget(skillTargets,p.r,p.c))skillTargets.push([p.r,p.c]);
      }
      break;
    }
    case "trickCard":
      for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){
        const e=unitAt(y,x);
        if(isUnit(e)&&e.player===3-u.player&&!e.isMinion&&!isMirror(e)&&!isStealthed(e))skillTargets.push([y,x]);
      }
      break;
    case "damage_single":
    case "freeze":
      for (const [rr, cc] of cellsWithin(r, c, s.range, false)) {
        const t = unitAt(rr, cc);
        if (t && !t.sword && t.player !== u.player) skillTargets.push([rr, cc]);
      }
      break;

    case "heal": {
      const cells = s.range === "thunder" ? thunderRangeCells(r, c, true) : cellsWithin(r, c, s.range, true);
      for (const [rr, cc] of cells) {
        const t = unitAt(rr, cc);
        if (t && !t.sword && t.player === u.player && t.hp < t.maxHp) skillTargets.push([rr, cc]);
      }
      break;
    }

    case "holyguard": {
      if (holyDomains.some((d) => d.owner === u.player)) break;
      for (const [rr, cc] of thunderRangeCells(r, c, true)) skillTargets.push([rr, cc]);
      break;
    }

    case "warhammer": {
      if (findHammer(u.player)) break;
      for (const [rr, cc] of thunderRangeCells(r, c, true)) {
        if (hammerLandingLegal(rr, cc, u.player)) skillTargets.push([rr, cc]);
      }
      break;
    }

    case "titan": {
      if (isTitan(u)) break;
      const anchors = titanPlacementAnchors(u);
      const seen = new Set();
      for (const a of anchors) {
        const cells = titanPlacementCells(a);
        for (const [rr, cc] of cells) {
          const k = rr + "_" + cc;
          if (seen.has(k)) continue;
          seen.add(k);
          skillTargets.push([rr, cc]);
        }
        dashOptions.push({ kind: "titan-placement", path: cells, anchor: { r: a.r, c: a.c } });
      }
      break;
    }

    case "guardianmark": {
      for (const [rr, cc] of thunderRangeCells(r, c, true)) {
        const t = unitAt(rr, cc);
        if (t && t.player === u.player) skillTargets.push([rr, cc]);
      }
      break;
    }

    case "soulbrand": {
      for (const [rr, cc] of thunderRangeCells(r, c, true)) {
        const t = unitAt(rr, cc);
        if (t && t.player !== u.player && !hiddenFrom(t, u.player)) skillTargets.push([rr, cc]);
      }
      break;
    }

    case "soulclear": {
      for (const v of unitsOf(u.player === 1 ? 2 : 1)) {
        if (!(v.soulDebt > 0) || hiddenFrom(v, u.player)) continue;
        const p = findPos(v);
        if (p) skillTargets.push(...titanCells(v));
      }
      break;
    }

    case "dragoncharge": {
      const plans = isDragonForm(u) ? dragonBreachPlans(u) : dragonChargePlans(u);
      for (const plan of plans) {
        if (!skillTargets.some(([rr, cc]) => rr === plan.target.r && cc === plan.target.c)) {
          skillTargets.push([plan.target.r, plan.target.c]);
        }
        dashOptions.push({ kind: "dragoncharge", form: u.dragonForm, dir: plan.dir, path: plan.path, dest: plan.dest, hit: plan.hit || null, target: plan.target });
      }
      break;
    }

    case "wolfhunter": {
      if (u.wolfForm !== "wolf") break;
      const stage = u.wolfDashStage || 0;
      const plans = stage === 1 ? wolfSecondPlans(u) : wolfDashPlans(u);
      for (const plan of plans) {
        if (!skillTargets.some(([rr, cc]) => rr === plan.target.r && cc === plan.target.c)) {
          skillTargets.push([plan.target.r, plan.target.c]);
        }
        dashOptions.push({ kind: "wolfdash", stage, dir: plan.dir, path: plan.path, dest: plan.dest, hit: plan.hit, target: plan.target, anchor: plan.anchor || null });
      }
      break;
    }

    case "wolffullmoon": {
      if (u.wolfForm === "wolf") break;
      skillTargets.push([r, c]);
      break;
    }

    case "destinybond": {
      if (u.bondTargetUid != null) break;
      for (const v of unitsOf(u.player)) {
        const p = findPos(v);
        if (!p || v === u || v.bondGuardianUid != null) continue;
        skillTargets.push(...titanCells(v));
      }
      break;
    }

    case "damage_adjacent_all":
      for (const [dr, dc] of DIRS) {
        const t = unitAt(r + dr, c + dc);
        if (t && !t.sword && t.player !== u.player) skillTargets.push([r + dr, c + dc]);
      }
      break;

    case "damage_line":
      // 旧游侠兼容分支（当前英雄已重做，保留通用处理以防旧存档）
      for (let rr = 0; rr < SIZE; rr++) {
        for (let cc = 0; cc < SIZE; cc++) {
          if (!rangerSkillRangeOk(rr - r, cc - c, s.range)) continue;
          const t = unitAt(rr, cc);
          if (t && t.player !== u.player) skillTargets.push([rr, cc]);
        }
      }
      break;

    case "skyarrow": {
      // 天穹射手：每个直线方向只显示第一个可命中的敌人
      for (const [dr, dc] of DIRS) {
        const plan = skyarrowPlan(u, r, c, dr, dc);
        if (!plan || !plan.hit) continue;
        const p = plan.target;
        if (!p) continue;
        skillTargets.push([p.r, p.c]);
        dashOptions.push({ kind: "skyarrow-dir", dir: [dr, dc], path: plan.path, target: p });
      }
      break;
    }

    case "meteor":
      // 天罚：全棋盘任意合法落点（含石柱 / 地形所在格；爆炸按九宫格结算）
      for (let rr = 0; rr < SIZE; rr++) for (let cc = 0; cc < SIZE; cc++) skillTargets.push([rr, cc]);
      break;

    case "soulrevive": {
      for (const g of graveyard) {
        if (g.player !== u.player) continue;
        const cell = reviveCellFor(g);
        if (cell) skillTargets.push([cell.r, cell.c]);
      }
      break;
    }

    case "undeadarmy": {
      if (crosses.length) skillTargets.push([r, c]);
      break;
    }

    case "mirrorclone": {
      for (const [rr, cc] of mirrorSummonCells(u, r, c)) skillTargets.push([rr, cc]);
      break;
    }

    case "mirrorshift": {
      for (const m of mirrorsOf(u.player)) {
        const p = findPos(m);
        if (p) skillTargets.push([p.r, p.c]);
      }
      break;
    }

    case "steal": {
      // 窃取权柄：指定一名可见敌方英雄，再选择其一个主动/被动技能
      for (let rr = 0; rr < SIZE; rr++) for (let cc = 0; cc < SIZE; cc++) {
        const v = unitAt(rr, cc);
        if (v && !v.sword && !isMirror(v) && v.player !== u.player && !hiddenFrom(v, u.player)) skillTargets.push([rr, cc]);
      }
      break;
    }

    case "soulsteal": {
      // 窃魂：全体敌人；技能按钮以自身格作为可点击入口
      const enemies = unitsOf(u.player === 1 ? 2 : 1).filter((v) => v && !v.sword);
      if (enemies.length) skillTargets.push([r, c]);
      break;
    }

    case "shield_self":
      skillTargets.push([r, c]);
      break;

    case "blink":
      for (const [rr, cc] of cellsWithin(r, c, s.range, false)) {
        if (!board[rr][cc]) skillTargets.push([rr, cc]);
      }
      break;

    case "crosstep":
      // 狂战士·狂徒：只能沿上下左右位移 1 格，落点必须为空。
      for (const [dr, dc] of DIRS) {
        const rr = r + dr, cc = c + dc;
        if (!inBounds(rr, cc)) continue;
        if (!board[rr][cc]) skillTargets.push([rr, cc]);
      }
      break;

    case "riftslash": {
      if (timeAnchorFor(u)) break;
      if (skillSub && skillSub.kind === "rift-landing") {
        skillTargets = riftVictims(u, skillSub.r, skillSub.c);
        break;
      }
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc;
        if (!inBounds(rr, cc) || ((dr || dc) && (isRooted(u) || board[rr][cc]))) continue;
        const victims = riftVictims(u, rr, cc);
        if (!victims.length) continue;
        skillTargets.push([rr, cc]);
        if (!dr && !dc) skillTargets.push(...victims);
      }
      break;
    }

    case "voidstep": {
      if (timeAnchorFor(u)) break;
      // 第二阶段：全棋盘任意合法空格（不含当前格）
      for (let rr = 0; rr < SIZE; rr++) for (let cc = 0; cc < SIZE; cc++) {
        if (rr === r && cc === c) continue;
        if (!board[rr][cc]) skillTargets.push([rr, cc]);
      }
      break;
    }

    case "dash":
      for (const [dr, dc] of DIRS) {
        const opt = computeDash(u, r, c, dr, dc);
        // 有落点则点落点；无落点时，只要命中了敌人也允许发动
        const target = opt.dest || (opt.hits.length ? opt.hits[0] : null);
        if (target) {
          opt.target = target;
          skillTargets.push([target.r, target.c]);
          dashOptions.push(opt);
        }
      }
      break;

    case "duanlang":
      // 原地劈砍，或向四个方向前进一格的合法空落点
      skillTargets.push([r, c]);
      for (const [dr, dc] of DIRS) {
        const rr = r + dr;
        const cc = c + dc;
        if (!inBounds(rr, cc)) continue;
        if (!board[rr][cc]) skillTargets.push([rr, cc]);
      }
      break;

    case "shuidiao":
      if ((u.sdStage || 0) === 1) {
        // 第二段：向前突进 2 格
        for (const [dr, dc] of DIRS) {
          const opt = computeDashPath(u, r, c, dr, dc, 2);
          const tgt = opt.dest || (opt.hits.length ? opt.hits[0] : null);
          if (tgt) {
            opt.target = tgt;
            opt.stage = 2;
            skillTargets.push([tgt.r, tgt.c]);
            dashOptions.push(opt);
          }
        }
      } else if (skillSub && skillSub.kind === "sd1-dash") {
        // 第一段第 2 步：位移后向前突进 3 格
        for (const [dr, dc] of DIRS) {
          const opt = computeDashPath(u, r, c, dr, dc, 3);
          const tgt = opt.dest || (opt.hits.length ? opt.hits[0] : null);
          if (tgt) {
            opt.target = tgt;
            opt.stage = 1;
            skillTargets.push([tgt.r, tgt.c]);
            dashOptions.push(opt);
          }
        }
      } else {
        // 第一段第 1 步：九宫格内的位移落点（空格，含自身格）
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const rr = r + dr;
            const cc = c + dc;
            if (!inBounds(rr, cc)) continue;
            if (dr === 0 && dc === 0) {
              skillTargets.push([rr, cc]);
            } else if (!board[rr][cc]) {
              skillTargets.push([rr, cc]);
            }
          }
        }
      }
      break;

    case "dragonbreath": {
      // 4 个方向的 3×2 区域并集（点击区域内任意格发动）
      const seen = new Set();
      for (const [dr, dc] of DIRS) {
        for (const [rr, cc] of dragonBreathArea(u, r, c, dr, dc)) {
          const key = rr + "_" + cc;
          if (seen.has(key)) continue;
          seen.add(key);
          skillTargets.push([rr, cc]);
        }
      }
      break;
    }

    case "thunder": {
      // 目标：自身九宫格（不含自身格） + 四方向第 2 格；须为空格或敌方格
      const cand = [];
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          cand.push([r + dr, c + dc]);
        }
      }
      for (const [dr, dc] of DIRS) cand.push([r + dr * 2, c + dc * 2]);
      const seen = new Set();
      for (const [rr, cc] of cand) {
        if (!inBounds(rr, cc)) continue;
        const key = rr + "_" + cc;
        if (seen.has(key)) continue;
        seen.add(key);
        const t = unitAt(rr, cc) || board[rr][cc];
        if (t && (!isUnit(t) || t.player === u.player)) continue; // 剑刃/友军不可
        skillTargets.push([rr, cc]);
      }
      break;
    }

    case "shield_ally": {
      // 全地图：所有己方存活英雄
      for (const v of unitsOf(u.player)) {
        const p = findPos(v);
        if (p) skillTargets.push(...titanCells(v));
      }
      break;
    }

    case "chase": {
      if ((u.chaseStage || 0) === 1) {
        // 第二段：高亮所有被自己标记的存活敌方英雄
        for (const v of chaseTargetsOf(u)) {
          const p = findPos(v);
          if (p) skillTargets.push(...titanCells(v));
        }
      } else {
        // 第一段：四个方向的整条线（贯穿到棋盘边界，穿过一切）
        for (const [dr, dc] of DIRS) {
          const opt = computeChaseLine(u, r, c, dr, dc);
          if (!opt.path.length) continue;
          opt.kind = "chase-line";
          opt.target = opt.path[opt.path.length - 1];
          for (const [rr, cc] of opt.path) skillTargets.push([rr, cc]);
          dashOptions.push(opt);
        }
      }
      break;
    }

    case "bloodburst": {
      // 以自身为中心的九宫格：高亮范围内的敌方英雄；没有敌人时也可释放（点击自身格）
      skillTargets.push([r, c]);
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const t = unitAt(r + dr, c + dc);
          if (t && !t.sword && t.player !== u.player) skillTargets.push([r + dr, c + dc]);
        }
      }
      break;
    }

    case "ziwei": {
      // 与雷霆万钧同范围：九宫格 8 格 + 四方向第 2 格；落点必须完全为空
      const cand = [];
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        cand.push([r + dr, c + dc]);
      }
      for (const [dr, dc] of DIRS) cand.push([r + dr * 2, c + dc * 2]);
      const seenZ = new Set();
      for (const [rr, cc] of cand) {
        if (!inBounds(rr, cc)) continue;
        const key = rr + "_" + cc;
        if (seenZ.has(key)) continue;
        seenZ.add(key);
        if (board[rr][cc]) continue; // 落点必须为空（任何英雄/剑刃）
        skillTargets.push([rr, cc]);
      }
      break;
    }

    case "exile": {
      if (skillSub && skillSub.kind === "exile-target") {
        // 第 2 步：可选的墙角（四宫格全空的墙角）
        for (const cn of BOARD_CORNERS) {
          if (cornerExileOk(cn)) skillTargets.push([cn.corner.r, cn.corner.c]);
        }
      } else {
        // 第 1 步：全图存活敌方英雄
        for (const v of unitsOf(u.player === 1 ? 2 : 1)) {
          const p = findPos(v);
          if (p) skillTargets.push(...titanCells(v));
        }
      }
      break;
    }

    case "tianwei": {
      // 全图任意空格落点
      for (let rr = 0; rr < SIZE; rr++) for (let cc = 0; cc < SIZE; cc++) {
        if (!board[rr][cc]) skillTargets.push([rr, cc]);
      }
      break;
    }

    case "shenluo": {
      // 九宫格内敌人；没有敌人时也可释放（点击自身格）
      for (const d of DIRS) {
        const t = unitAt(r + d[0], c + d[1]);
        if (t && !t.sword && t.player !== u.player) skillTargets.push([r + d[0], c + d[1]]);
      }
      skillTargets.push([r, c]);
      break;
    }

    case "wxt": {
      const stage = u.wxtStage || 0;
      if (stage === 2) {
        // 第三段：普通攻击范围（相邻）内的敌人
        for (const [rr, cc] of wxtStageTargets(u, r, c, 0, 0, 2)) skillTargets.push([rr, cc]);
      } else if (!(skillSub && skillSub.kind === "wxt-dir-set")) {
        // 第 0 步：选择方向（高亮上下左右四格）
        for (const d of DIRS) {
          const rr = r + d[0], cc = c + d[1];
          if (!inBounds(rr, cc)) continue;
          skillTargets.push([rr, cc]);
          dashOptions.push({ kind: "wxt-dir", dir: [d[0], d[1]], dest: { r: rr, c: cc }, path: [[rr, cc]] });
        }
      } else {
        const [dr, dc] = skillSub.dir;
        for (const [rr, cc] of wxtStageTargets(u, r, c, dr, dc, stage)) skillTargets.push([rr, cc]);
        // 预览落点（第一段=正前方两格；第二段=正前方一格）
        const lr = stage === 0 ? r + dr * 2 : r + dr;
        const lc = stage === 0 ? c + dc * 2 : c + dc;
        if (inBounds(lr, lc) && !board[lr][lc]) dashOptions.push({ kind: "wxt-landing", path: [[lr, lc]] });
      }
      break;
    }

    case "metalpierce": {
      for (const [dr, dc] of DIRS) {
        if (metalPierceInfo(u, r, c, dr, dc).length) {
          skillTargets.push([r + dr, c + dc]);
        }
      }
      break;
    }

    case "metalarmor":
    case "metaltide":
      skillTargets.push([r, c]);
      break;

    case "meditate":
      skillTargets.push([r, c]);
      break;

    case "divinepalm":
      for (const [dr, dc] of DIRS) {
        const t = unitAt(r + dr, c + dc);
        if (t && t.player !== u.player) skillTargets.push([r + dr, c + dc]);
      }
      break;

    case "raikiri": {
      for (const [dr, dc] of DIRS) {
        const info = raikiriDirInfo(u, r, c, dr, dc);
        if (!info) continue;
        skillTargets.push([r + dr, c + dc]);
        dashOptions.push({ kind: "raikiri", dir: [dr, dc], path: [[r + dr, c + dc], [r + dr * 2, c + dc * 2]] });
      }
      break;
    }

    case "thunderblade": {
      const stage = u.rbStage || 0;
      if (stage === 0) {
        // 第一段：可原地释放，或十字位移 1 格；只展示「释放后能攻击到敌人」的落点
        const stayHasTarget = DIRS.some(([er, ec]) => {
          const t = unitAt(r + er, c + ec);
          return t && t.player !== u.player && !hiddenFrom(t, u.player);
        });
        if (stayHasTarget) {
          skillTargets.push([r, c]);
          const fd = faceDir(u);
          dashOptions.push({ kind: "rb-move", dir: [fd[0], fd[1]], dest: { r, c }, path: [[r, c]], stay: true });
        }
        for (const [dr, dc] of DIRS) {
          const mr = r + dr, mc = c + dc;
          if (!inBounds(mr, mc) || board[mr][mc]) continue;
          const hasTarget = DIRS.some(([er, ec]) => {
            const t = unitAt(mr + er, mc + ec);
            return t && t.player !== u.player && !hiddenFrom(t, u.player);
          });
          if (!hasTarget) continue;
          skillTargets.push([mr, mc]);
          dashOptions.push({ kind: "rb-move", dir: [dr, dc], dest: { r: mr, c: mc }, path: [[mr, mc]] });
        }
      } else if (stage === 1) {
        // 第二段：在普攻范围（相邻一格）插刀 → 反方向后撤一格 → 对刀的位置吐火
        for (const [dr, dc] of DIRS) {
          const br = r + dr, bc = c + dc;
          if (!inBounds(br, bc)) continue;
          const bcell = board[br][bc];
          if (isPillar(bcell) || isSword(bcell)) continue;
          skillTargets.push([br, bc]);
          dashOptions.push({ kind: "rb-stage2", dir: [dr, dc], blade: { r: br, c: bc }, path: [[br, bc]] });
        }
      } else if (stage === 2) {
        // 第三段：3×3 内除自身外的合法空格
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const rr = r + dr, cc = c + dc;
          if (!inBounds(rr, cc) || board[rr][cc]) continue;
          skillTargets.push([rr, cc]);
        }
      }
      break;
    }

    case "qiankun": {
      if (qiankunTargets(u).length) skillTargets.push([r, c]);
      break;
    }

    case "susano_dash": {
      for (const [dr, dc] of SUSANO_DIAG) {
        const plan = susanoDashPlan(u, r, c, dr, dc);
        if (!plan) continue;
        skillTargets.push([plan.second.r, plan.second.c]);
        dashOptions.push({ kind: "susano-dash", dir: [dr, dc], path: [[plan.first.r, plan.first.c], [plan.second.r, plan.second.c]] });
      }
      break;
    }

    case "susano_pull": {
      for (const [dr, dc] of DIRS) {
        const plan = susanoPullPlan(u, r, c, dr, dc);
        if (!plan) continue;
        skillTargets.push([plan.from.r, plan.from.c]);
        dashOptions.push({ kind: "susano-pull", dir: [dr, dc], path: plan.landing ? [[plan.from.r, plan.from.c], [plan.landing.r, plan.landing.c]] : [[plan.from.r, plan.from.c]] });
      }
      break;
    }

    case "susano_arrow": {
      for (const [dr, dc] of DIRS) {
        const plan = susanoArrowPlan(u, r, c, dr, dc);
        if (!plan) continue;
        skillTargets.push([r + dr, c + dc]);
        dashOptions.push({ kind: "susano-arrow", dir: [dr, dc], path: [[plan.first.r, plan.first.c], [plan.second.r, plan.second.c]] });
      }
      break;
    }

    case "susano_crow": {
      for (const [dr, dc] of DIRS) {
        const cr = r + dr, cc = c + dc;
        if (!inBounds(cr, cc)) continue;
        skillTargets.push([cr, cc]);
        const path = cellsAround3(cr, cc);
        dashOptions.push({ kind: "susano-crow", dir: [dr, dc], path });
      }
      break;
    }

    case "stealth": {
      // 雷霆万钧范围：3×3 + 上下左右 2 格；空格或原地
      for (let rr = 0; rr < SIZE; rr++) {
        for (let cc = 0; cc < SIZE; cc++) {
          if (!stealthRangeOk(rr - r, cc - c)) continue;
          if (rr === r && cc === c) { skillTargets.push([rr, cc]); continue; }
          if (!board[rr][cc]) skillTargets.push([rr, cc]);
        }
      }
      break;
    }

    case "mistdash": {
      for (const [dr, dc] of DIRS) {
        const o = mistDashPath(u, r, c, dr, dc, s.range || 3);
        if (!o.dest) continue;
        skillTargets.push([r + dr, c + dc]); // 点击相邻方向格
        dashOptions.push({ kind: "mistdash", dir: [dr, dc], path: o.path, dest: o.dest });
      }
      break;
    }

    case "shadowfang": {
      for (const [dr, dc] of DIRS) {
        const t = unitAt(r + dr, c + dc);
        if (t && t.player !== u.player) skillTargets.push([r + dr, c + dc]);
      }
      break;
    }

    case "push": {
      const rooted = isRooted(u);
      const stepping = skillSub && skillSub.kind === "push-step";
      if (!rooted && !stepping) {
        // 第一步：十字位移（原地 / 上下左右 1 格）
        skillTargets.push([r, c]); // 原地推山
        dashOptions.push({ kind: "push-move", path: [[r, c]], stay: true });
        for (const [dr, dc] of DIRS) {
          const rr = r + dr, cc = c + dc;
          if (!inBounds(rr, cc)) continue;
          if (board[rr][cc]) continue; // 被英雄 / 剑刃 / 石柱占据
          skillTargets.push([rr, cc]);
          dashOptions.push({ kind: "push-move", path: [[rr, cc]] });
        }
        break;
      }
      // 第二步：从（即将到达的）位置推山
      const baseR = stepping ? skillSub.r : r;
      const baseC = stepping ? skillSub.c : c;
      const ignore = stepping && (baseR !== r || baseC !== c) ? { r, c } : null;
      for (const [dr, dc] of DIRS) {
        const info = pushDirInfo(u, baseR, baseC, dr, dc, ignore);
        if (!info) continue;
        skillTargets.push([info.r, info.c]);
        const line = [[info.r, info.c]];
        const destR = baseR + dr * 2, destC = baseC + dc * 2;
        if (inBounds(destR, destC)) line.push([destR, destC]);
        dashOptions.push({ kind: "push-line", path: line });
      }
      break;
    }

    case "charge": {
      // 目标：普通攻击范围（相邻）内的敌方英雄；冲锋/击退方向 = 由自身指向目标
      for (const [rr, cc] of chargeTargets(u, r, c)) {
        skillTargets.push([rr, cc]);
        // 预览：目标身后最多两格（预计击退方向）
        const dr = rr - r, dc = cc - c;
        const path = [];
        for (let st = 1; st <= 2; st++) {
          const nr = rr + dr * st, nc = cc + dc * st;
          if (!inBounds(nr, nc)) break;
          path.push([nr, nc]);
        }
        if (path.length) dashOptions.push({ kind: "charge-preview", path });
      }
      break;
    }
  }
}

/* ============================ 行动执行 ============================ */
function moveHero(r, c) {
  if (gameMode === "online") {
    onlineForward({ type: "move", from: { r: selected.r, c: selected.c }, to: { r, c } });
    return;
  }
  const { r: fr, c: fc } = selected;
  const u = board[fr][fc];
  if (u && dragonPendingFor(u.player)) {
    addLog("请先选择龙魂觉醒形态（冰龙 / 火龙）。");
    clearSelection();
    render();
    return;
  }
  if (isWolfking(u) && u.wolfAttackChain) {
    addLog("猎人心流：本回合只能继续普通攻击或转换形态，不能移动或使用其他技能。");
    clearSelection();
    render();
    return;
  }
  if (isDisabled(u)) {
    addLog(label(u) + " 处于【" + actionBlockReason(u) + "】状态，无法移动。");
    clearSelection();
    render();
    return;
  }
  if (isMeditating(u)) {
    addLog(label(u) + " 正在【禅坐】，无法移动。");
    clearSelection();
    render();
    return;
  }
  if (isCrowForm(u)) {
    addLog(label(u) + " 处于【鸦天狗】形态，无法移动。");
    clearSelection();
    render();
    return;
  }
  if (isRooted(u)) {
    addLog(label(u) + " 处于【定身】状态，无法移动（仍可攻击或使用非位移技能）。");
    clearSelection();
    render();
    return;
  }
  const isExtra = !canActNow(u);             // 本回合行动已用尽 → 需消耗一次“额外移动”
  if (isExtra && extraMoves <= 0) {
    addLog("本回合已经行动过了（不耗步技能 / 行军令除外）。");
    clearSelection();
    render();
    return;
  }
  if (isTitan(u)) {
    if (Math.abs(r - fr) + Math.abs(c - fc) !== 1) {
      addLog("泰坦形态只能整体向上下左右移动 1 格。");
      clearSelection();
      render();
      return;
    }
    if (!canTitanFit(u, r, c, true)) {
      addLog("泰坦形态无法移动到该位置：2×2 占据区域被阻挡。");
      clearSelection();
      render();
      return;
    }
    pushHistory();
    const newCells = titanCellsForAnchor(r, c);
    const oldPos = findPos(u);
    if (window.BFX) window.BFX.move({ from: oldPos || { r: fr, c: fc }, to: { r, c }, color: window.BFX.heroColor(u.heroId) });
    pickupHammerAt(u, newCells);
    placeTitanFootprint(u, r, c);
    addLog("🗿 " + label(u) + " 整体移动到 (" + (r + 1) + "," + (c + 1) + ")，占据 2×2。");
    if (isExtra) {
      extraMoves -= 1;
      addLog("🐎 行军令：额外移动一次（剩余 " + extraMoves + " 次）。");
      clearSelection();
      if (checkVictory()) return;
      render();
      return;
    }
    turnActionUsed = true;
    afterAction(u);
    return;
  }
  pushHistory();
  // 渡鸦·潜行双动：隐身期间第一次「走」不消耗行动，之后还可再走一次或普通攻击
  const isDoubleFirst = !isExtra && !turnActionUsed && isStealthed(u) && u.ravenDouble && !u.ravenDoubleUsed;
  const isDoubleSecond = !isExtra && !turnActionUsed && u.ravenDoubleUsed;
  const picked = collectSwordAt(r, c, u); // 阿修罗进入剑格：回收
  if (window.BFX) {
    window.BFX.move({
      from: { r: fr, c: fc }, to: { r, c },
      color: window.BFX.heroColor(u.heroId),
      dash: hasSwordPassive(u),
    });
  }
  pickupHammerAt(u, [[r, c]]);
  board[r][c] = u;
  board[fr][fc] = null;
  setFace(u, Math.sign(r - fr), Math.sign(c - fc));
  if (picked) {
    reactionFx("reclaim","asura",{r,c});
    addLog("⚔ " + label(u) + " 回收了一把剑（携带 " + u.swords + " 把）。");
    if (window.SFX) window.SFX.play("swordPickup", { hero: "asura" });
  }
  addLog(label(u) + " 移动到 (" + (r + 1) + "," + (c + 1) + ")。");
  if (isDoubleFirst) {
    u.ravenDoubleUsed = true;
    addLog("🌑 潜行双动：移动完成，还可再进行一次移动或普通攻击。");
    clearSelection();
    render();
    return;
  }
  if (isDoubleSecond) {
    u.ravenDouble = false;
    u.ravenDoubleUsed = false;
    addLog("🌑 潜行双动：第二次移动完成。");
  }
  if (isExtra) {
    extraMoves -= 1;
    addLog("🐎 行军令：额外移动一次（剩余 " + extraMoves + " 次）。");
    clearSelection();
    if (checkVictory()) return;
    render(); // 不自动结束回合：仍可继续用锦囊/不耗步技能，或手动结束
    return;
  }
  turnActionUsed = true;
  afterAction(u);
}

/* 单位阵亡统一处理（伤害 / 生命代价共用）：记录、移除、音画、锻剑、击杀刷新、战绩 */
function handleUnitDeath(target, source, pos) {
  zhouUnlink(zhou,target);
  if(target?.heroId==="trickster"&&cardsLocal().vanish(target,pos))return;
  if(target?.heroId==="trickster") { const t=tricks?.[target.player]; if(t?.counter?.uid===target.uid)delete t.counter; }
  if (!target || !pos) return;
  if (window.BattlefieldScenes && window.BattlefieldScenes.onDeath(target, source, pos)) return;
  // 小亡灵：独立召唤物，死亡直接移除，不进入墓地、不留十字架/剑刃
  if (target.isMinion) {
    board[pos.r][pos.c] = null;
    addLog("💀 " + label(target) + " 消散（小亡灵死亡不再留下十字架）。");
    if (window.SFX) window.SFX.play("death", { hero: "minion" });
    if (window.BFX) window.BFX.death({ r: pos.r, c: pos.c, color: "#a78bfa" });
    if (source && !source.sword && source.player !== target.player) {
      matchStats.kills[source.player] = (matchStats.kills[source.player] || 0) + 1;
      matchStats.lastKiller = { player: source.player, heroId: source.heroId };
    }
    return;
  }
  // 鹰佐：阵亡立即终止雷鸣刀连招并移除雷刀标记（复活快照不保留残留连招）
  resetThunderblade(target);
  // 山丘之王：泰坦 2×2 占位与未回收锤子必须清理，复活快照恢复 1×1
  const titanSnapshot = JSON.parse(JSON.stringify(target));
  titanSnapshot.size = 1;
  titanSnapshot.titanTurns = 0;
  titanSnapshot.guardMark = null;
  titanSnapshot.soulDebt = 0;
  titanSnapshot.bondTargetUid = null;
  titanSnapshot.bondGuardianUid = null;
  if (isTitan(target)) clearTitanFootprint(target);
  if (target.heroId === "hillking") removeHammer(target.player);
  if (target.heroId === "mage") triggerElementLegacy(target, pos);
  target.soulDebt = 0;
  clearGuardianEffectsForDeath(target);
  // 须佐：阵亡立即清除鸦天狗形态
  resetCrowForm(target);
  // 追猎标记清理：目标阵亡 → 清除其标记；若阵亡者是刺客本人 → 清除其遗留的全部标记
  target.chaseMark = 0;
  if (target.heroId === "assassin") clearChaseMarks(target.uid);
  // 时间行者：死亡时清除未结束的锚点；时停状态不进入复活快照
  removeTimeAnchorsFor(target.uid);
  target.timeStop = null;
  target.timeStopPending = [];
  // 记录阵亡（供还魂令），必须在生成剑刃之前、清空棋盘之前
  graveyard.push({
    player: target.player,
    heroId: target.heroId,
    name: heroDef(target.heroId).name,
    r: pos.r,
    c: pos.c,
    deadUid: target.uid,
    usesLeft: target.usesLeft || 0,
    usesArr: target.usesArr ? target.usesArr.slice() : null,
    swords: target.swords || 0,
    lockUsed: !!target.lockUsed,
    guixiongUsed: !!target.guixiongUsed,
    snapshot: titanSnapshot, // 复活时恢复阵亡瞬间状态（泰坦体型强制恢复 1×1）
  });
  if (isTitan(target)) clearTitanFootprint(target);
  else board[pos.r][pos.c] = null;
  addLog(label(target) + " 阵亡！");
  const cr = addDeathCross(target, pos);
  if (cr) {
    addLog("💀 " + label(target) + " 的阵亡处留下了死亡十字架。");
    if (window.BFX) {
      try { window.BFX.cast({ type: "deathCross", heroId: "undead", caster: pos }); } catch (e) { /* ignore */ }
    }
  }
  if (window.SFX) window.SFX.play("death", { hero: target.heroId });
  if (window.SFX && target.heroId === "thunder") window.SFX.stopLoop("empower");
  if (window.BFX) window.BFX.death({ r: pos.r, c: pos.c, color: window.BFX.heroColor(target.heroId) });
  // 阿修罗·锻剑：阿修罗存活时，阵亡位置留下一把剑
  if (spawnSword(pos.r, pos.c)) {
    addLog("⚔ 锻剑：" + label(target) + " 的阵亡处留下了一把剑。");
    if (window.SFX) window.SFX.play("swordSpawn", { hero: "asura" });
  }
  // 击杀刷新：刺客·追猎 / 吸血鬼·血崩（同一次击杀只刷新一次）
  if (source && !source.sword && source.player !== target.player && findPos(source)) {
    refreshSkillOnKill(source);
  }
  // 满月·狼形态：击杀敌方英雄后只刷新满月狼王自己的步数。
  if (source && isWolfking(source) && source.wolfForm === "wolf" && source.player !== target.player) {
    source.wolfActionsLeft = 2;
    source.wolfKillRefresh = true;
    // 击杀刷新只锁定给满月狼王本人：队友不能使用这次刷新出来的行动。
    turnActionsLeft = 0;
    turnActorUid = source.uid;
    turnActionUsed = false;
    addLog("🌕 满月：击杀刷新 " + label(source) + " 自己的步数。");
    const sp = findPos(source);
    if (sp && window.BFX) {
      try { window.BFX.cast({ type: "moonRefresh", heroId: "wolfking", caster: sp }); } catch (e) { /* ignore */ }
    }
  }
  // 真实战绩：击杀数 + 最后击杀者（用于结算演出主角与面板）
  if (source && !source.sword && source.player !== target.player) {
    matchStats.kills[source.player] = (matchStats.kills[source.player] || 0) + 1;
    matchStats.lastKiller = { player: source.player, heroId: source.heroId };
  }
}

/* 金元素：主动支付生命值（不吃护盾/闪避/减伤），归零立即按正常阵亡流程处理 */
function payHpCost(u, amount, reason) {
  if (!u) return false;
  // 金属狂潮期间：技能的生命代价同样减半
  const cost = anchorLoss(u, u.metalTide > 0 ? amount * 0.5 : amount);
  u.hp -= cost;
  addLog("💢 " + label(u) + " 失去 " + cost + " 点生命值（" + (reason || "技能代价") + (cost !== amount ? "·金属狂潮减半" : "") + "）。");
  if (window.SFX) window.SFX.play("cost", { hero: u.heroId });
  const p = findPos(u);
  if (p && window.BFX) window.BFX.cast({ type: "metalCost", heroId: u.heroId, caster: p, amount: cost });
  if (u.hp <= 0 && p) {
    handleUnitDeath(u, null, p);
    return false;
  }
  checkDragonAwakening(u);
  return true;
}

/* 伤害应用：先扣护盾，再扣生命；生命归零立即从棋盘移除 */
/* ============================ 临时护盾层（杨戬·逆转乾坤） ============================ */
function addTimedShield(u, amount, turns, labelText) {
  if (!u || amount <= 0) return 0;
  u.shieldLayers = u.shieldLayers || [];
  u.shieldLayers.push({ amount, turns: turns == null ? 2 : turns, label: labelText || "临时护盾" });
  u.shield = (u.shield || 0) + amount;
  addLog("🛡 " + label(u) + " 获得 " + amount + " 点临时护盾（持续 " + (turns == null ? 2 : turns) + " 个自身行动回合）。");
  const p = findPos(u);
  if (p && window.BFX) window.BFX.shield({ r: p.r, c: p.c, amount });
  if (window.SFX) window.SFX.play("shield", { hero: u.heroId });
  return amount;
}
/* 伤害先消耗护盾总值；这里同步扣减各层，保证之后到期只移除剩余部分 */
function consumeShieldLayers(target, absorbed) {
  if (!target || absorbed <= 0) return;
  const layers = target.shieldLayers || [];
  let left = absorbed;
  for (const layer of layers) {
    if (left <= 0) break;
    const take = Math.min(layer.amount, left);
    layer.amount -= take;
    left -= take;
  }
  target.shieldLayers = layers.filter((l) => l.amount > 0.0001);
}
/* 每名英雄自己的行动回合开始：临时护盾倒计时；额外回合不推进 */
function tickShieldLayers(player) {
  for (const u of unitsOf(player)) {
    if (isTimeStopped(u)) continue;
    const layers = u.shieldLayers || [];
    if (!layers.length) continue;
    const expired = [];
    for (const layer of layers) {
      if (layer.turns == null) continue;
      layer.turns -= 1;
      if (layer.turns <= 0) expired.push(layer);
    }
    for (const layer of expired) {
      const idx = layers.indexOf(layer);
      if (idx >= 0) layers.splice(idx, 1);
      u.shield = Math.max(0, (u.shield || 0) - layer.amount);
      addLog("🛡 " + label(u) + " 的 " + layer.label + " 到期，剩余 " + layer.amount + " 点护盾消失。");
    }
    u.shieldLayers = layers;
  }
}

function tryDestinyBond(target, dmg, kind, source) {
  if (!target || dmg <= 0 || target.hp - dmg > 0) return false;
  const guardian = bondGuardianFor(target);
  if (!guardian || !findPos(guardian) || guardian === target || isTitan(guardian) || isTitan(target)) return false;
  if (!swapUnitPositions(guardian, target)) return false;
  target.bondGuardianUid = null;
  guardian.bondTargetUid = null;
  addLog("💫 命运羁绊触发：" + label(guardian) + " 与 " + label(target) + " 瞬间换位，替其承担 " + dmg + " 点伤害。");
  if (window.BFX) {
    try { window.BFX.cast({ type: "bondTrigger", heroId: "guardian", caster: findPos(guardian), target: findPos(target) }); } catch (e) { /* ignore */ }
  }
  const dealt = applyDamage(guardian, dmg, kind, source, { skipProtection: true });
  addLog("🛡 命运羁绊结算：" + label(guardian) + (dealt > 0 ? " 实际承担 " + dealt + " 点伤害" : " 的护盾/减伤完全吸收了本次伤害") + "。");
  return true;
}

function applyDamage(target, amount, kind, source, opts) {
  opts = opts || {};
  if (window.BattlefieldScenes) window.BattlefieldScenes.onDamage(target, source);
  const pos = findPos(target);
  // 镜影·镜像：1 点生命，受到任意正伤害立即破碎；破碎反伤由独立被动结算
  if (isMirror(target)) {
    if (!pos || amount <= 0) return 0;
    if (!undoLocked) addLog("🪞 镜影分身受到伤害：本回合悔棋已锁定。");
    undoLocked = true;
    board[pos.r][pos.c] = null;
    addLog("🪞 " + label(target) + " 破碎（受到任意伤害立即消失）。");
    fx.push({ r: pos.r, c: pos.c, text: "破碎", kind: "skill" });
    if (window.BFX) {
      try { window.BFX.cast({ type: "mirrorBreak", heroId: "mirror", caster: pos }); } catch (e) { /* ignore */ }
    }
    if (window.SFX) window.SFX.play("mirrorBreak", { hero: "mirror" });
    if (source && !source.sword && !isMirror(source) && source.player !== target.player && findPos(source)) {
      addLog("🪞 镜像反射：" + label(source) + " 击败镜像，受到 0.5 点反伤。");
      const dealt = applyDamage(source, 0.5, "passive", null); // 不把反伤再作为镜像击杀源，避免连锁
      addLog("🪞 镜像反射结算：" + label(source) + (dealt > 0 ? " 实际扣血 " + dealt : " 未造成生命伤害") + "。");
    }
    return 1;
  }
  // 水之庇护：持续期间完全无敌。
  if (isWaterGuarded(target)) {
    addLog("💧 水之庇护：" + label(target) + " 处于无敌状态，免疫本次伤害。");
    if (pos && window.BFX) window.BFX.cast({ type: "waterGuard", heroId: "mage", caster: pos });
    return 0;
  }
  // 镜影本体受到伤害：本回合禁止悔棋重开伤害结算。
  if (amount > 0 && target && target.heroId === "mirror") {
    if (!undoLocked) addLog("🪞 镜影受到伤害：本回合悔棋已锁定。");
    undoLocked = true;
  }
  // 禅坐 / 鸦天狗：完全免疫伤害（含黑炎、毒雾等持续伤害）
  if (isFormImmune(target)) {
    const crow = isCrowForm(target);
    addLog(crow ? "🪶 鸦天狗·无敌：" + label(target) + " 免疫了本次伤害。" : "🛡 禅坐·无敌：" + label(target) + " 免疫了本次伤害。");
    if (pos && window.BFX) window.BFX.cast({ type: crow ? "crowGuard" : "meditateGuard", heroId: target.heroId, caster: pos });
    if (window.SFX) window.SFX.play(crow ? "crowGuard" : "meditateGuard", { hero: target.heroId });
    return 0;
  }
  // 灵魂烙印：被烙印英雄造成的所有伤害 -0.5（统一在伤害入口结算）。
  if (!opts.skipProtection && amount > 0 && source && soulAttackPenalty(source) > 0) {
    amount = Math.max(0, amount - soulAttackPenalty(source));
  }
  // 舍身守护：优先于命运羁绊，拦截目标下一次独立伤害事件。
  if (!opts.skipProtection && amount > 0 && target.guardMark) {
    const mark = target.guardMark;
    target.guardMark = null;
    const guardian = findUnitByUid(mark.guardianUid);
    if (guardian && guardian !== target && findPos(guardian)) {
      addLog("🛡 舍身守护触发：" + label(guardian) + " 冲上前替 " + label(target) + " 承担本次伤害。");
      if (window.BFX) {
        try { window.BFX.cast({ type: "guardianIntercept", heroId: "guardian", caster: findPos(guardian), target: pos }); } catch (e) { /* ignore */ }
      }
      const dealt = applyDamage(guardian, amount, kind, source, { skipProtection: true });
      if (findPos(guardian)) {
        const beforeHeal = guardian.hp;
        guardian.hp = Math.min(guardian.maxHp, guardian.hp + 0.5);
        addLog("💚 舍身守护成功：护卫恢复 " + (guardian.hp - beforeHeal) + " 点生命（" + guardian.hp + "/" + guardian.maxHp + "）。");
        if (guardian.hp > beforeHeal && window.BFX) {
          const gp = findPos(guardian);
          if (gp) window.BFX.cast({ type: "heal", heroId: "guardian", caster: gp, target: gp, amount: guardian.hp - beforeHeal });
        }
      } else {
        addLog("💀 护卫为守护队友倒下，但 " + label(target) + " 不承受本次伤害。");
      }
      return 0;
    }
    // 保护自己/护卫已阵亡：标记消耗，但伤害正常结算，且不触发治疗。
  }
  let dmg = amount;

  // 坚守令：己方英雄受到的每次伤害 -1（最低 0）
  if (guardOn(target.player) && dmg > 0) {
    dmg = Math.max(0, dmg - 1);
    addLog("🛡 坚守令为 " + label(target) + " 减免 1 点伤害。");
  }

  // 金属狂潮：受到的伤害减半（只在此处结算一次；之后仍可被护盾/闪避等正常处理）
  if (dmg > 0 && target.metalTide > 0) {
    reactionFx("metalGuard","metal",pos);
    const beforeHalf = dmg;
    dmg = dmg * 0.5;
    addLog("🛡 金属狂潮：" + label(target) + " 受到的伤害减半（" + beforeHalf + " → " + dmg + "）。");
    if (pos) fx.push({ r: pos.r, c: pos.c, text: "减伤50%", kind: "shield" });
    if (window.SFX) window.SFX.play("metalGuard", { hero: "metal" });
  }

  // 山丘之王·泰坦之力：形态期间受到的所有伤害减少 50%（最低 0），不影响控制。
  if (dmg > 0 && isTitan(target)) {
    const beforeTitan = dmg;
    dmg = Math.max(0, dmg * 0.5);
    addLog("🗿 泰坦减伤：" + label(target) + " 受到的伤害减少 50%（" + beforeTitan + " → " + dmg + "）。");
    if (pos) fx.push({ r: pos.r, c: pos.c, text: "泰坦减伤50%", kind: "shield" });
    if (window.BFX) {
      try { window.BFX.cast({ type: "titanGuard", heroId: "hillking", caster: pos }); } catch (e) { /* ignore */ }
    }
  }
  // 统一格挡：狂化 / 神圣加护等来源只取一次 0.5，避免重复叠加。
  const blockSource = unitBlockSource(target);
  if (dmg > 0 && blockSource) {
    const beforeBlock = dmg;
    dmg = Math.max(0, dmg - 0.5);
    addLog("🛡 " + blockSource + "·格挡：" + label(target) + " 抵消 0.5 点伤害（" + beforeBlock + " → " + dmg + "）。");
    if (pos) {
      fx.push({ r: pos.r, c: pos.c, text: "格挡 -0.5", kind: "shield" });
      if (window.BFX && window.BFX.shieldAbsorb) {
        try { window.BFX.shieldAbsorb({ r: pos.r, c: pos.c, amount: beforeBlock - dmg, uid: target.uid }); } catch (e) { /* ignore */ }
      }
    }
    if (window.SFX) window.SFX.play("shieldHit", { hero: target.heroId });
  }

  const shieldBefore = target.shield;
  let absorbedTotal = 0;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, dmg);
    target.shield -= absorbed;
    dmg -= absorbed;
    absorbedTotal += absorbed;
    consumeShieldLayers(target, absorbed);
    if (absorbed > 0) addLog(label(target) + " 的护盾抵挡了 " + absorbed + " 点伤害。");
  }
  // 命运羁绊：目标护盾结算后仍会受到致命伤害时，换位并由护卫承担剩余伤害。
  if (!opts.skipProtection && dmg > 0 && tryDestinyBond(target, dmg, kind, source)) return 0;
  // 孤胆侠·霸体：首次致命伤害 → 锁血到 1（每局一次，规则层判定，非致命伤害不消耗）
  if (dmg > 0 && target.hp - dmg <= 0 && hasPassiveEffect(target, "lone", "孤胆") && hasSuperArmor(target) && !target.lockUsed) {
    reactionFx("ironWill","lone",pos);
    target.lockUsed = true;
    dmg = Math.max(0, target.hp - 1);
    addLog("🛡 孤胆侠·霸体：抵挡本次致命伤害，生命锁定为 1 点（本局一次）。");
    if (window.SFX) window.SFX.play("buffUp", { hero: "lone" });
    if (pos) fx.push({ r: pos.r, c: pos.c, text: "锁血!", kind: "shield" });
  }
  // 龙魂：龙人受到实际伤害前有 1/2（50%）概率闪避（护盾等前置减伤处理之后；完全抵消则不触发）
  // 每次伤害事件只判定一次；一旦进行判定，本回合禁止悔棋，防止反复重开刷概率。
  let dodged = false;
  if (dmg > 0 && hasPassiveEffect(target, "longren", "龙魂")) {
    if (!undoLocked) addLog("🐉 龙魂判定触发：本回合悔棋已锁定。");
    undoLocked = true;
    if (dragonDodged()) {
      dodged = true;
      dmg = 0;
      addLog("🐉 龙魂：龙人闪避了本次伤害（0 点）。");
      reactionFx("evadeDragon","longren",pos);
      grantDragonMove(target);
    }
  }
  // 西楚霸王·鬼雄：首次致命伤害 → 锁血到 1（每局一次），随后反击九宫格内敌人并进入绝境强化
  let guixiongTriggered = false;
  if (dmg > 0 && target.hp - dmg <= 0 && hasPassiveEffect(target, "xiangyu", "鬼雄") && !target.guixiongUsed) {
    reactionFx("lastStand","xiangyu",pos);
    target.guixiongUsed = true;
    guixiongTriggered = true;
    dmg = Math.max(0, target.hp - 1);
    addLog("👹 西楚霸王·鬼雄：锁定生命为 1 点，免于阵亡（本局一次）！");
    if (window.SFX) window.SFX.play("buffUp", { hero: "xiangyu" });
    if (pos) fx.push({ r: pos.r, c: pos.c, text: "鬼雄!", kind: "skill" });
  }
  const furyBefore = dmg > 0 ? berserkerStage(target) : 0;
  dmg = anchorLoss(target, dmg);
  const hpBeforeSoul = target.hp;
  if(target.heroId==="trickster")cardsLocal().record(target,dmg,source);
  if(dmg>0)zhouShare(zhouLocal(),target,Math.min(target.hp,dmg));
  if (dmg > 0) target.hp -= dmg;
  if (dmg > 0 && target.hp > 0 && berserkerStage(target) > furyBefore)
    reactionFx("rage","berserker",pos,null,{stage:berserkerStage(target)});
  if (target.hp > 0) checkDragonAwakening(target);
  // 灵魂烙印：把本次实际损失的生命记录为灵魂债务（最多 3 点）。
  if (dmg > 0 && target.statuses && target.statuses.soulMark && target.statuses.soulMark.turns > 0) {
    const actualLoss = Math.max(0, Math.min(dmg, hpBeforeSoul));
    if (actualLoss > 0) {
      const beforeDebt = target.soulDebt || 0;
      target.soulDebt = Math.min(3, beforeDebt + actualLoss);
      addLog("🔗 灵魂烙印记录 " + label(target) + " 的实际伤害 " + actualLoss + "，灵魂债务 " + target.soulDebt + "/3。");
      if (window.BFX) {
        try { window.BFX.cast({ type: "soulDebt", heroId: "warlock", caster: findPos(target), amount: actualLoss }); } catch (e) { /* ignore */ }
      }
    }
  }

  // 鬼雄的反击在「锁血生效之后」执行：对九宫格内所有敌人各 2 点（走统一结算）
  // 若西楚霸王正处于时间停止，反击进入待结算队列，等时停结束后再执行。
  if (guixiongTriggered && findPos(target)) {
    if (isTimeStopped(target)) {
      const victims = guixiongVictims(target);
      queueTimeStopEffect(target, {
        kind: "guixiong",
        victimUids: victims.map((v) => v.uid),
        damage: 2,
      });
      addLog("👹 鬼雄反击已触发，但目标处于【时间停止】：反击延迟到时停结束后结算。");
    } else {
      const hit = guixiongCounter(target);
      addLog("👹 鬼雄反击：对九宫格内 " + hit + " 名敌人各造成 2 点伤害。");
    }
    addLog("👹 西楚霸王进入【绝境】：此后普通攻击伤害 +1（持续到本局结束）。");
  }

  if (pos) fx.push({ r: pos.r, c: pos.c, text: dodged ? "闪避" : (dmg > 0 ? "-" + dmg : "格挡"), kind: kind || "normal" });

  // 命中音效：只在真实结果上播放（闪避 / 护盾 / 命中 / 重击各有独立配方）
  if (window.SFX) {
    const atkHero = (source && !source.sword) ? source.heroId : target.heroId;
    if (dodged) {
      window.SFX.play("dodge", { hero: target.heroId });
    } else if (absorbedTotal > 0) {
      if (shieldBefore > 0 && target.shield <= 0) window.SFX.play("shieldBreak", { hero: target.heroId });
      else window.SFX.play("shieldHit", { hero: target.heroId });
    } else if (dmg > 0) {
      window.SFX.play(kind === "skill" ? "skillHit" : "hit", {
        hero: atkHero, amount: dmg, heavy: dmg >= 3 || kind === "flank",
      });
      if (dmg >= 3) window.SFX.play("hurt", { hero: target.heroId });
    }
  }

  // 表现层：护盾吸收 / 闪避 / 命中（纯视觉，不影响结算）
  if (pos && window.BFX) {
    const hcol = window.BFX.heroColor(target.heroId);
    if (dodged) {
      window.BFX.dodge({ r: pos.r, c: pos.c, heroId: target.heroId, uid: target.uid });
    } else {
      if (absorbedTotal > 0) window.BFX.shieldAbsorb({ r: pos.r, c: pos.c, amount: absorbedTotal, uid: target.uid });
      if (dmg > 0) window.BFX.hit({
        r: pos.r, c: pos.c, amount: dmg, kind: kind || "normal",
        color: hcol, heroId: (source && !source.sword) ? source.heroId : target.heroId,
        uid: target.uid,
      });
    }
    if (dmg >= 3 || kind === "flank") window.BFX.hitstop(60);
  }

  if (target.hp <= 0 && pos) handleUnitDeath(target, source, pos);
  // 真实战绩：实际造成的生命伤害（护盾/闪避/减伤后的净值）
  if (dmg > 0 && source && !source.sword && source.player !== target.player) {
    matchStats.damage[source.player] = (matchStats.damage[source.player] || 0) + dmg;
  }
  return dmg;
}

function titanNormalAttack(attacker, target, tp = findPos(target)) {
  const pair = tp ? titanPairFor(attacker, tp.r, tp.c) : null;
  if (!pair) {
    addLog("泰坦普攻：请选择与泰坦相邻的连续两格区域。");
    clearSelection();
    render();
    return;
  }
  const victims = pair.map(([r, c]) => unitAt(r, c)).filter((v, i, arr) => isUnit(v) && v !== attacker && v.player !== attacker.player && arr.indexOf(v) === i);
  if (!victims.length) {
    addLog("泰坦普攻：该两格区域内没有敌方英雄。");
    clearSelection();
    render();
    return;
  }
  pushHistory();
  queueUnitFx(attacker.uid, "attack", 0, window.HeroVisuals ? window.HeroVisuals.attackPose(attacker.heroId) : "slash");
  const aBonus = attackerBonus(attacker);
  const ravenBuff = attacker.ravenBuff ? 1 : 0;
  const metalBuff = attacker.metalBuff ? 1 : 0;
  const hammerBuff = attacker.hammerBuff ? 1 : 0;
  if (window.SFX) window.SFX.play("attack", { hero: attacker.heroId, heavy: true });
  if (window.BFX) {
    try { window.BFX.cast({ type: "titanSmash", heroId: "hillking", caster: findPos(attacker), cells: pair }); } catch (e) { /* ignore */ }
  }
  for (const v of victims) {
    if (!findPos(v)) continue;
    const res = resolveNormalAttack(attacker, v);
    const total = res.damage + aBonus + ravenBuff + metalBuff + hammerBuff;
    addLog("🗿 泰坦普攻：连续两格内的 " + label(v) + " 受到 " + total + " 点伤害" +
      (hammerBuff ? "（战争之锤强化 +1）" : "") + "。");
    applyDamage(v, total, res.flank ? "flank" : "normal", attacker);
  }
  if (hammerBuff) {
    attacker.hammerBuff = false;
    addLog("🔨 战争之锤强化已消耗。");
  }
  turnActionUsed = true;
  afterAction(attacker);
}

function normalAttack(attacker, target, contact) {
  const hitCell = contact && unitAt(contact.r, contact.c) === target ? contact : (target ? findPos(target) : null);
  if (attacker && dragonPendingFor(attacker.player)) {
    addLog("请先选择龙魂觉醒形态（冰龙 / 火龙）。");
    render();
    return;
  }
  if (gameMode === "online") {
    const a = attacker ? findPos(attacker) : null;
    const t = hitCell;
    if (a && t) onlineForward({ type: "attack", from: a, to: t });
    return;
  }
  if (!attacker || !target) {
    clearSelection();
    render();
    return;
  }
  if (!canActNow(attacker) && !(isWolfHuman(attacker) && attacker.wolfAttackChain)) {
    addLog("本回合已经行动过了（不耗步技能除外）。");
    clearSelection();
    render();
    return;
  }
  if (isDisabled(attacker)) {
    addLog(label(attacker) + " 处于【" + actionBlockReason(attacker) + "】状态，无法攻击。");
    clearSelection();
    render();
    return;
  }
  if (isMeditating(attacker)) {
    addLog(label(attacker) + " 正在【禅坐】，无法普通攻击。");
    clearSelection();
    render();
    return;
  }
  if (isCrowForm(attacker)) {
    addLog(label(attacker) + " 处于【鸦天狗】形态，无法普通攻击。");
    clearSelection();
    render();
    return;
  }
  // 天穹射手 / 龙骑士龙形态：普攻可以打相邻或同一直线 2 格，禁止斜向/折线
  if (attacker.heroId === "ranger" || isDragonForm(attacker)) {
    const ap = findPos(attacker), tp = hitCell;
    if (ap && tp) {
      const d = Math.abs(ap.r - tp.r) + Math.abs(ap.c - tp.c);
      if (d > 2 || (d === 2 && ap.r !== tp.r && ap.c !== tp.c)) {
        addLog((isDragonForm(attacker) ? "龙形态" : "天穹射手") + "普通攻击只能沿同一行/列直线攻击 1–2 格。");
        clearSelection();
        render();
        return;
      }
    }
  }
  if (isTitan(attacker)) {
    titanNormalAttack(attacker, target, hitCell);
    return;
  }
  let wolfLanding = null;
  const wolfCross = isWolfHuman(attacker);
  if (wolfCross && !wolfHumanCanAttack(attacker, target)) {
    addLog("猎人心流：目标本回合已攻击过，或敌人另一侧没有合法落点。");
    clearSelection();
    render();
    return;
  }
  if (wolfCross) wolfLanding = wolfHumanLanding(attacker, target);
  // 先记录悔棋快照，再写入本回合普攻目标；这样悔棋后可重新攻击同一目标。
  pushHistory();
  if (wolfCross) {
    attacker.wolfHumanTargets = attacker.wolfHumanTargets || [];
    if (!attacker.wolfHumanTargets.includes(target.uid)) attacker.wolfHumanTargets.push(target.uid);
    attacker.wolfAttackChain = true;
  }
  queueUnitFx(attacker.uid, "attack", 0, window.HeroVisuals ? window.HeroVisuals.attackPose(attacker.heroId) : "slash");
  // 记录攻击前的位置：普通攻击若最终击杀目标，攻击者需占据目标原先所在的格子
  const atkBefore = findPos(attacker);
  const tgtBefore = hitCell;
  const res = resolveNormalAttack(attacker, target);
  const aBonus = attackerBonus(attacker); // 猛攻令 +1 / 孤胆 +1
  const ravenBuff = attacker.ravenBuff ? 1 : 0; // 渡鸦·影袭强化 +1
  const metalBuff = attacker.metalBuff ? 1 : 0; // 金元素·金属强化 +1
  const hammerBuff = attacker.hammerBuff ? 1 : 0; // 战争之锤强化 +1
  const total = res.damage + aBonus + ravenBuff + metalBuff + hammerBuff;

  const furyTxt = res.berserker ? (res.berserker >= 2 ? "狂化 +2" : "狂化 +1") : "";
  if (res.flank) {
    addLog("【夹击×" + res.count + "】" + label(attacker) + " 攻击 " + label(target) + "，额外伤害 +" + res.bonus +
      (res.assassin ? "，刺客·暗杀 +1" : "") + (res.guixiong ? "，鬼雄·绝境 +1" : "") + (furyTxt ? "，" + furyTxt : "") + (aBonus ? "，猛攻令 +1" : "") + (ravenBuff ? "，影袭 +1" : "") + (metalBuff ? "，金属强化 +1" : "") + "（共 " + total + " 点）。");
    if (res.assassin) addLog("🗡 刺客·暗杀触发：本次夹击额外 +1 点伤害。");
  } else if (res.base && res.protected) {
    addLog("【队友保护，夹击无效】" + label(attacker) + " 攻击 " + label(target) + "，造成 " + total + " 点伤害" + (res.guixiong ? "（鬼雄·绝境 +1）" : "") + (furyTxt ? "（" + furyTxt + "）" : "") + (aBonus ? "（猛攻令 +1）" : "") + (ravenBuff ? "（影袭 +1）" : "") + (metalBuff ? "（金属强化 +1）" : "") + "。");
  } else {
    addLog(label(attacker) + " 攻击 " + label(target) + "，造成 " + total + " 点伤害" + (res.guixiong ? "（鬼雄·绝境 +1）" : "") + (furyTxt ? "（" + furyTxt + "）" : "") + (aBonus ? "（猛攻令 +1）" : "") + (ravenBuff ? "（影袭 +1）" : "") + (metalBuff ? "（金属强化 +1）" : "") + "。");
  }

  if (window.SFX) {
    const _heavy = /^(berserker|xiangyu|guardian|knight|jade|lone)$/.test(attacker.heroId);
    window.SFX.play("attack", { hero: attacker.heroId, heavy: _heavy });
  }
  if (res.flank && window.SFX) window.SFX.play("flank", { hero: attacker.heroId });
  // 表现层：突进 + 挥击轨迹（近战手感；不改变结算）
  if (window.BFX && atkBefore && tgtBefore) {
    if (res.assassin) reactionFx("execute","assassin",tgtBefore);
    if (res.guixiong) reactionFx("desperate","xiangyu",atkBefore,tgtBefore);
    if (res.berserker) reactionFx("rageStrike","berserker",atkBefore,tgtBefore,{stage:berserkerStage(attacker)});
    if (isLoneActive(attacker)) reactionFx("loneStrike","lone",atkBefore,tgtBefore);
    window.BFX.attack({
      from: atkBefore, to: tgtBefore, flank: !!res.flank,
      color: window.BFX.heroColor(attacker.heroId), heroId: attacker.heroId,
    });
    if (window.BFX.weaponTrail) {
      const _id = attacker.heroId;
      const _kind = /^(thunder|eagle|susanoo|tiandao)$/.test(_id) ? "lightning"
        : /^(longren|vampire|berserker|lone)$/.test(_id) ? "fire" : "blade";
      window.BFX.weaponTrail({ heroId: _id, from: atkBefore, to: tgtBefore, color: window.BFX.heroColor(_id), kind: _kind });
    }
  }
  applyDamage(target, total, res.flank ? "flank" : "normal", attacker);
  // 杨戬·天眼（被动，可被窃取）：仅普通攻击触发，按原始目标位置 3×3 金色溅射
  if (hasPassiveEffect(attacker, "yangjian", "天眼") && tgtBefore) {
    const splashCells = [];
    const splashTargets = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const rr = tgtBefore.r + dr, cc = tgtBefore.c + dc;
      if (!inBounds(rr, cc)) continue;
      splashCells.push([rr, cc]);
      const v = unitAt(rr, cc);
      if (!isUnit(v) || splashTargets.includes(v) || v === target || v.player === attacker.player) continue;
      splashTargets.push(v);
    }
    addLog("👁 杨戬发动【天眼】：" + label(target) + " 为中心，金光向周围扩散。");
    for (const v of splashTargets) {
      if (!findPos(v)) continue;
      const dealt = applyDamage(v, 0.5, "skill", attacker);
      addLog("✨ 天眼溅射：" + label(v) + " 受到 0.5 点伤害" +
        (dealt > 0 ? "（实际扣血 " + dealt + "）" : "（护盾 / 闪避 / 减伤后未造成生命伤害）") + "。");
    }
    if (!splashTargets.length) addLog("✨ 天眼溅射范围内没有其他敌方英雄。");
    if (window.BFX) {
      try {
        window.BFX.cast({ type: "tianyan", heroId: "yangjian", caster: atkBefore, target: tgtBefore, cells: splashCells });
      } catch (e) { /* 表现层失败不影响结算 */ }
    }
  }
  if (hammerBuff) {
    attacker.hammerBuff = false;
    addLog("🔨 战争之锤强化：本次普通攻击额外 +1，强化已消耗。");
  }
  // 渡鸦：主动攻击成功执行 → 立刻破隐并消耗影袭强化
  if (attacker.heroId === "raven" || attacker.ravenBuff || attacker.stealth) consumeRavenAttackState(attacker);
  // 金元素·金属强化：伤害 +1 已计入；成功执行后消耗，目标存活则定身 1 回合
  if (metalBuff) {
    attacker.metalBuff = false;
    addLog("🛡 金元素的强化攻击造成额外 1 点伤害。");
    if (findPos(target) && target.hp > 0) {
      const rt = applyNegativeStatus(target, "root", { damage: 0, turns: 1, label: "定身", silent: true });
      if (rt.applied) {
        addLog("⛓ " + label(target) + " 被定身 1 回合！");
        const rp = findPos(target);
        if (rp && window.BFX) window.BFX.cast({ type: "root", heroId: "metal", caster: rp });
        if (window.SFX) window.SFX.play("root", { hero: target.heroId });
      }
    }
  }
  // 猎人心流：人形态普攻穿过目标，落到目标另一侧。
  if (wolfCross && wolfLanding) {
    const ap = findPos(attacker);
    if (ap && !board[wolfLanding.r][wolfLanding.c]) {
      board[ap.r][ap.c] = null;
      board[wolfLanding.r][wolfLanding.c] = attacker;
      addLog("🌙 " + label(attacker) + " 穿过 " + label(target) + "，落在另一侧。");
      if (window.BFX) window.BFX.move({ from: ap, to: wolfLanding, dash: true, color: window.BFX.heroColor(attacker.heroId) });
    }
  }
  // 普通攻击击杀 → 攻击者占据目标原先所在的格子（仅限相邻攻击；远程游侠不位移）
  // 仅在「伤害 / 护盾 / 闪避 / 锁血 / 死亡」全部结算完成后判定；夹击击杀同样生效
  const atkAdjacent = !!atkBefore && !!tgtBefore && (Math.abs(atkBefore.r - tgtBefore.r) + Math.abs(atkBefore.c - tgtBefore.c) === 1);
  if (!wolfCross && atkAdjacent && !isTitan(target) && target.hp <= 0 && !findPos(target) && !board[tgtBefore.r][tgtBefore.c]) {
    const ap = findPos(attacker);
    if (ap && ap.r === atkBefore.r && ap.c === atkBefore.c) {
      board[ap.r][ap.c] = null;
      board[tgtBefore.r][tgtBefore.c] = attacker;
      addLog("➡ " + label(attacker) + " 击败目标后占据 (" + (tgtBefore.r + 1) + "," + (tgtBefore.c + 1) + ")。");
      if (window.BFX) {
        window.BFX.move({ from: atkBefore, to: tgtBefore, dash: true, color: window.BFX.heroColor(attacker.heroId) });
        window.BFX.mark("sword", tgtBefore.r, tgtBefore.c, window.BFX.heroColor(attacker.heroId), 12000);
        window.BFX.hitstop(90);
      }
    }
  }
  turnActionUsed = true;
  afterAction(attacker, false, false, true);
}

/* 技能伤害结算：技能【不享受】夹击加成；但享受「猛攻令」/「孤胆」+1 */
function resolveSkillDamage(attacker, target, skill) {
  const ab = attackerBonus(attacker);
  return { damage: skill.damage + ab, assault: ab };
}

/* 多段技能的阶段文案（仅用于战斗表现层，不影响规则） */
function skillStageLabel(a, s) {
  if (!s) return "";
  if (s.type === "shuidiao") return (a.sdStage || 0) === 1 ? "第二段" : "第一段 → 第二段";
  if (s.type === "wxt") return ["第一段 → 第二段", "第二段 → 第三段", "第三段"][a.wxtStage || 0] || "";
  if (s.type === "chase") return (a.chaseStage || 0) === 1 ? "第二段·闪身" : "第一段 → 第二段";
  if (s.type === "thunderblade") return ["第一段·雷斩", "第二段·火遁反斩", "第三段·雷遁终结"][a.rbStage || 0] || "";
  if (s.type === "raikiri") return "选择朝向";
  if (s.type === "skyarrow") return "选择直线方向";
  if (s.type === "crosstep") return "选择十字方向";
  if (s.type === "riftslash") return skillSub && skillSub.kind === "rift-landing" ? "选择斩击目标" : "选择九宫格落点";
  if (s.type === "voidstep") return "选择穿梭落点";
  if (s.type === "heal" && s.range === "thunder") return "选择范围内友军";
  if (s.type === "holyguard") return "选择领域中心";
  if (s.type === "warhammer") return "选择投掷落点";
  if (s.type === "titan") return "确认巨大化位置";
  if (s.type === "guardianmark") return "选择守护目标";
  if (s.type === "destinybond") return "选择羁绊目标";
  if (s.type === "soulbrand") return "选择烙印目标";
  if (s.type === "soulclear") return "选择清算目标";
  if (s.type === "meteor") return "选择陨星落点";
  return "";
}
/* 全屏演出的强度分级：普通技能 2，终结/大范围 3，位移/治疗/防御 1 */
function screenTierFor(a, s) {
  if (!s) return 1;
  if (s.type === "thunderblade") return (a.rbStage || 0) >= 2 ? 3 : 2;
  if (s.type === "susano_arrow" || s.type === "susano_crow" || s.type === "meditate" || s.type === "qiankun") return 3;
  if (s.type === "meteor") return 1; // 预警阶段不闪光；真正坠落时由 BFX.meteorImpact 播放 3 级
  if (s.type === "soulsteal") return 3;
  if (s.type === "undeadarmy") return 3;
  if (s.type === "soulrevive") return 1;
  if (s.type === "steal") return 2;
  if (s.type === "wxt") return (a.wxtStage || 0) >= 2 ? 3 : 2;
  if (s.type === "riftslash" || s.type === "voidstep") return 3;
  if (/^(thunder|shenluo|bloodburst|charge|tianwei|raikiri|dragonbreath|metaltide)$/.test(s.type)) return 3;
  if (/^(heal|shield_self|shield_ally|metalarmor|stealth|blink|ziwei|duanlang|exile|crosstep)$/.test(s.type)) return 1;
  return 2;
}

/* ============================ 花木兰·所向披靡 ============================ */
/* 所向披靡：目标必须是花木兰「普通攻击范围（相邻）」内的敌方英雄 */
function chargeTargets(u, r, c) {
  const out = [];
  for (const [dr, dc] of DIRS) {
    const t = unitAt(r + dr, c + dc);
    if (t && !t.sword && t.player !== u.player) out.push([r + dr, c + dc]);
  }
  return out;
}
/* 击退最多 2 格；路径上的英雄向侧方推开。
 * 返回 { moved, pushed, stun }：纯棋盘结算，伤害/眩晕/表现由调用方按实际事件处理。 */
function chargeKnockback(tgt, dr, dc) {
  if (isFormImmune(tgt)) return { moved: 0, pushed: [], stun: false };
  const pushed = [];
  let moved = 0;
  for (let step = 0; step < 2; step++) {
    const p = findPos(tgt);
    if (!p) break;
    const nr = p.r + dr, nc = p.c + dc;
    if (!inBounds(nr, nc)) break;              // 棋盘边界 = 墙
    if (isTitan(tgt)) {
      if (!canTitanFit(tgt, nr, nc, false)) break;
      placeTitanFootprint(tgt, nr, nc); moved++;
      continue;
    }
    const cell = board[nr][nc];
    if (!cell) {
      board[nr][nc] = tgt; board[p.r][p.c] = null; moved++;
      continue;
    }
    if (cell.sword || isPillar(cell) || isHammer(cell)) break;  // 剑刃 / 石柱 / 战争之锤阻挡
    // 垂直于击退方向的两侧（左/右相对冲锋方向）
    const perp = [[-dc, dr], [dc, -dr]];
    const opts = [];
    for (const [pr, pc] of perp) {
      const sr = nr + pr, sc = nc + pc;
      if (inBounds(sr, sc) && !board[sr][sc]) opts.push({ r: sr, c: sc });
    }
    if (!opts.length) break;                   // 两侧都无法推开 → 直线被阻挡
    const dest = opts[Math.floor(Math.random() * opts.length)];
    board[dest.r][dest.c] = cell;
    board[nr][nc] = null;
    pushed.push({ unit: cell, from: { r: nr, c: nc }, to: dest });
    const p2 = findPos(tgt);
    if (!p2) break;
    board[nr][nc] = tgt; board[p2.r][p2.c] = null; moved++;
  }
  return { moved, pushed, stun: moved < 2 };
}
/* AI 预估（只读棋盘）：最多 2 格击退的落点、侧推数量、是否撞墙 */
function chargePreview(u, tr, tc, dr, dc) {
  let moved = 0, sidePush = 0;
  let r = tr, c = tc;
  for (let step = 0; step < 2; step++) {
    const nr = r + dr, nc = c + dc;
    if (!inBounds(nr, nc)) break;
    const cell = board[nr][nc];
    if (!cell) { r = nr; c = nc; moved++; continue; }
    if (cell.sword || isPillar(cell) || isHammer(cell)) break;
    if (isFormImmune(cell)) break; // 禅坐 / 鸦天狗敌人不可被侧推
    const perp = [[-dc, dr], [dc, -dr]];
    let ok = false;
    for (const [pr, pc] of perp) {
      const sr = nr + pr, sc = nc + pc;
      if (inBounds(sr, sc) && !board[sr][sc]) { ok = true; break; }
    }
    if (!ok) break;
    if (cell.player !== u.player) sidePush++;
    r = nr; c = nc; moved++;
  }
  return { moved, sidePush, stun: moved < 2 };
}

/* ============================ 山丘之王·推山 / 石柱 ============================ */
const PILLAR_TURNS = 3; // 生成当回合结束不扣；之后每个完整回合结束 -1（对齐需求示例）

/* 该方向上“第一个”可推击的敌方英雄（第一格为友军/障碍时被阻挡，不能越过） */
function pushDirInfo(u, r, c, dr, dc, ignoreCell) {
  const r1 = r + dr, c1 = c + dc;
  if (!inBounds(r1, c1)) return null;
  const a = (ignoreCell && ignoreCell.r === r1 && ignoreCell.c === c1) ? null : board[r1][c1];
  if (a) {
    if (!isUnit(a)) return null;                 // 剑刃 / 石柱 / 障碍
    if (a.player === u.player) return null;      // 友军挡路
    return { r: r1, c: c1, unit: a, dist: 1 };
  }
  const r2 = r + dr * 2, c2 = c + dc * 2;
  if (!inBounds(r2, c2)) return null;
  const b = (ignoreCell && ignoreCell.r === r2 && ignoreCell.c === c2) ? null : board[r2][c2];
  if (isUnit(b) && b.player !== u.player) return { r: r2, c: c2, unit: b, dist: 2 };
  return null;
}
/* 向前推最多 steps 格；遇英雄 / 剑刃 / 石柱 / 边界立刻停下 */
function pushUnitForward(tgt, dr, dc, steps) {
  if (isFormImmune(tgt)) return 0; // 禅坐 / 鸦天狗：免疫强制位移
  let moved = 0;
  for (let i = 0; i < steps; i++) {
    const p = findPos(tgt);
    if (!p) break;
    const nr = p.r + dr, nc = p.c + dc;
    if (!inBounds(nr, nc)) break;
    if (isTitan(tgt)) {
      if (!canTitanFit(tgt, nr, nc, false)) break;
      placeTitanFootprint(tgt, nr, nc);
      moved++;
      continue;
    }
    if (board[nr][nc]) break;
    board[nr][nc] = tgt; board[p.r][p.c] = null; moved++;
  }
  return moved;
}
/* 强制挤开：占据石柱格的英雄被沿“远离目标”的方向推开；无解则移到最近空格（与天威一致） */
function squeezeOutOfCell(unit, cr, cc, nr, nc) {
  if (isFormImmune(unit)) return null;
  const p = findPos(unit);
  if (!p) return null;
  const ok = (r, c) => inBounds(r, c) && !board[r][c] && !(r === cr && c === cc);
  const dr = Math.sign(nr - cr), dc = Math.sign(nc - cc);
  const dirs = [[dr, dc]].concat(DIRS.filter((d) => !(d[0] === dr && d[1] === dc)));
  for (const [rr, cc2] of dirs) {
    const tr = p.r + rr, tc = p.c + cc2;
    if (!ok(tr, tc)) continue;
    if (isTitan(unit)) {
      if (!canTitanFit(unit, tr, tc, false)) continue;
      placeTitanFootprint(unit, tr, tc);
    } else {
      board[tr][tc] = unit; board[p.r][p.c] = null;
    }
    if (window.BFX) window.BFX.knockback({ from: p, to: { r: tr, c: tc }, color: window.BFX.heroColor(unit.heroId) });
    if (window.SFX) window.SFX.play("knockback", { hero: unit.heroId });
    return { r: tr, c: tc };
  }
  let best = null;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (!ok(r, c)) continue;
      if (isTitan(unit) && !canTitanFit(unit, r, c, false)) continue;
      const d = Math.abs(r - p.r) + Math.abs(c - p.c);
      if (!best || d < best.d || (d === best.d && (r < best.r || (r === best.r && c < best.c)))) best = { r, c, d };
    }
  }
  if (!best) return null;
  if (isTitan(unit)) placeTitanFootprint(unit, best.r, best.c);
  else { board[best.r][best.c] = unit; board[p.r][p.c] = null; }
  if (window.BFX) window.BFX.knockback({ from: p, to: { r: best.r, c: best.c }, color: window.BFX.heroColor(unit.heroId) });
  if (window.SFX) window.SFX.play("knockback", { hero: unit.heroId });
  return { r: best.r, c: best.c };
}
/* 目标四周（上下左右）升起石柱；相邻格有英雄时强制挤开，只跳过剑刃/已有石柱/越界 */
function createPillarsAround(r, c, owner) {
  const cells = [];
  const squeezed = [];
  for (const [dr, dc] of DIRS) {
    const rr = r + dr, cc = c + dc;
    if (!inBounds(rr, cc)) continue;
    const cell = board[rr][cc];
    if (cell) {
      if (!isUnit(cell)) continue;                 // 剑刃 / 已有石柱：不挤、不生成
      const dest = squeezeOutOfCell(cell, r, c, rr, cc);
      if (!dest) continue;                         // 无处可去：该格不生成
      squeezed.push({ unit: cell, to: dest });
    }
    if (board[rr][cc]) continue;
    board[rr][cc] = { pillar: true, uid: unitSeq++, owner, turns: PILLAR_TURNS, fresh: true };
    cells.push([rr, cc]);
  }
  return { cells, squeezed };
}
/* 每个完整回合结束：先跳过“生成当回合”，之后 -1，归零碎裂 */
function tickPillars() {
  const broken = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const p = board[r][c];
      if (!isPillar(p)) continue;
      if (p.scenePillar) continue;                 // 霜月场景墙体永久存在
      if (p.fresh) { p.fresh = false; continue; }
      p.turns = (p.turns || 0) - 1;
      if (p.turns <= 0) { board[r][c] = null; broken.push([r, c]); }
    }
  }
  if (broken.length) {
    addLog("🪨 临时石柱已经消失（" + broken.length + " 根）。");
    if (window.BFX) window.BFX.pillars(broken, "break");
    if (window.SFX) window.SFX.play("pillarBreak");
  }
}

/* ============================ 渡鸦：潜行 / 雾冲 / 影牙 / 毒雾 ============================ */
const RAVEN_STEALTH_TURNS = 3;
const MIST_TURNS = 3;

function isStealthed(u) {
  return !!(u && u.stealth && (u.stealth.turns || 0) > 0);
}
/* 对 viewer 是否不可见（隐身只对敌方隐藏） */
function hiddenFrom(u, viewer) {
  return !!(u && viewer !== u.player && isStealthed(u));
}
/* 潜行落点：以自身为中心 3×3 + 上下左右各 2 格（复用雷霆万钧范围） */
function stealthRangeOk(dr, dc) {
  if (!dr && !dc) return true; // 原地潜行
  const box3 = Math.abs(dr) <= 1 && Math.abs(dc) <= 1;
  const line2 = (dr === 0 || dc === 0) && Math.abs(dr) + Math.abs(dc) <= 2;
  return box3 || line2;
}
/* 雾冲：沿方向突进最多 maxSteps 格，返回实际路径（不含起点）与落点 */
function mistDashPath(u, r, c, dr, dc, maxSteps) {
  const path = [];
  let dest = null;
  for (let k = 1; k <= (maxSteps || 3); k++) {
    const rr = r + dr * k, cc = c + dc * k;
    if (!inBounds(rr, cc)) break;
    const cell = board[rr][cc];
    if (isPillar(cell)) break; // 贯穿锤子，石柱阻挡
    path.push([rr, cc]);                    // 经过的格（英雄/剑刃可穿过）
    if (!cell) dest = { r: rr, c: cc };     // 最远合法空落点
  }
  if (!dest) return { path: [], dest: null, dir: [dr, dc] };
  const steps = Math.abs(dest.r - r) + Math.abs(dest.c - c);
  return { path: path.slice(0, steps), dest, dir: [dr, dc] };
}
function mistKey(r, c) { return r + "_" + c; }
function mistAt(r, c) { return mists[mistKey(r, c)] || null; }
function addMistAt(r, c, owner) {
  const key = mistKey(r, c);
  if (mists[key]) return false;             // 已有毒雾：不叠加、不延长
  mists[key] = { turns: MIST_TURNS, fresh: true, owner };
  return true;
}
/* 每个真实回合结束衰减一次（额外回合不缩短），生成当回合不扣 */
function tickMists() {
  const gone = [];
  for (const key of Object.keys(mists)) {
    const m = mists[key];
    if (m.fresh) { m.fresh = false; continue; }
    m.turns -= 1;
    if (m.turns <= 0) {
      delete mists[key];
      const q = key.split("_");
      gone.push([Number(q[0]), Number(q[1])]);
    }
  }
  if (gone.length) {
    addLog("🌫 毒雾消散（" + gone.length + " 格）。");
    if (window.BFX) window.BFX.mist(gone, "fade");
  }
}
/* 回合结束：当前玩家位于毒雾格的英雄各受 0.5 点伤害（每格只结算一次；己方毒雾不伤己方） */
function applyMistPoison(player) {
  for (const u of unitsOf(player).slice()) {
    if (isTimeStopped(u)) continue;
    const p = findPos(u);
    if (!p) continue;
    const m = titanCells(u).map(([r,c])=>mistAt(r,c)).find(v=>v && v.owner!==u.player);
    if (!m) continue;
    if (m.owner === u.player) continue; // 己方施放的毒雾不会伤害己方单位
    const dealt = applyDamage(u, 0.5, "poison", null);
    if (dealt > 0) addLog("☠ 毒雾： " + label(u) + " 受到 0.5 点伤害（余 " + u.hp + "）。");
    if (findPos(u) && window.SFX) window.SFX.play("poison", { hero: u.heroId });
  }
}
/* 毒雾刚生成：立即对站在雾格上的敌方单位结算一次 0.5（每个单位一次，己方免疫） */
function mistBurst(cells, owner) {
  const seen = new Set();
  for (const [r, c] of cells) {
    const u = unitAt(r, c);
    if (!u || u.player === owner || seen.has(u.uid)) continue;
    seen.add(u.uid);
    const dealt = applyDamage(u, 0.5, "poison", null);
    if (dealt > 0) addLog("☠ 毒雾瞬间侵蚀： " + label(u) + " 受到 0.5 点伤害（余 " + u.hp + "）。");
  }
}
function clearRavenStealth(u) {
  if (!u) return;
  u.stealth = null;
  u.ravenBuff = false;
  u.ravenDouble = false;
  u.ravenDoubleUsed = false;
}
/* 主动攻击成功执行：立即破隐并消耗影袭强化 */
function consumeRavenAttackState(u) {
  if (!u) return;
  const wasStealth = isStealthed(u);
  if (wasStealth) {
    u.stealthLog = { reason: "主动攻击", broken: true, at: Date.now() };
    addLog("🌑 " + label(u) + " 出手攻击，隐身在瞬间破除。");
    const p = findPos(u);
    if (p && window.BFX) window.BFX.cast({ type: "stealthBreak", heroId: "raven", caster: p });
    if (window.SFX) window.SFX.play("stealthEnd", { hero: "raven" });
  }
  u.ravenBuff = false;
  u.ravenDouble = false;
  u.ravenDoubleUsed = false;
  u.stealth = null;
}
/* 渡鸦自己的回合结束：潜行与双动计时（额外回合不缩短隐身） */
function tickRavenTurn(player, countDuration) {
  if (countDuration) {
    for (const u of unitsOf(player)) {
      if (isTimeStopped(u)) continue;
      if (!u.stealth) continue;
      if (u.stealth.fresh) { u.stealth.fresh = false; continue; }
      u.stealth.turns -= 1;
      if (u.stealth.turns <= 0) {
        addLog("🌑 " + label(u) + " 的潜行结束（持续时间结束）。");
        if (window.BFX) { const p = findPos(u); if (p) window.BFX.cast({ type: "stealthBreak", heroId: "raven", caster: p }); }
        clearRavenStealth(u);
      }
    }
  }
  for (const u of unitsOf(player)) {
    if (isTimeStopped(u)) continue;
    // 回合结束仍未完成的双动机会作废（本次潜行只给一次）
    if (u.ravenDoubleUsed) { u.ravenDouble = false; u.ravenDoubleUsed = false; }
  }
}

/* ============================ 金元素：金属穿刺 / 装甲 / 狂潮 ============================ */
/* 金属穿刺：正前方 1–2 格；敌人逐格命中，友军 / 石柱 / 剑刃 / 边界阻挡后续格 */
function metalPierceInfo(u, r, c, dr, dc) {
  const out = [];
  for (let k = 1; k <= 2; k++) {
    const rr = r + dr * k, cc = c + dc * k;
    if (!inBounds(rr, cc)) break;
    const cell = unitAt(rr,cc) || board[rr][cc];
    if (isPillar(cell) || isSword(cell)) break;     // 障碍阻挡
    if (!cell) continue;
    if (cell.player === u.player) break;            // 友军阻挡（不伤害、不可越过）
    if (!isUnit(cell) || out.some(v=>v.unit===cell)) continue;
    out.push({ r: rr, c: cc, unit: cell });
  }
  return out;
}
/* 金属狂潮：按“自己的行动回合”计时（本回合、下回合、下下回合；额外回合也按真实回合计） */
function tickMetalTurn(player) {
  for (const u of unitsOf(player)) {
    if (isTimeStopped(u)) continue;
    if (!u.metalTide || u.metalTide <= 0) continue;
    u.metalTide -= 1;
    if (u.metalTide <= 0) {
      u.metalTide = 0;
      addLog("🛡 " + label(u) + " 的【金属狂潮】结束，受到的伤害恢复正常。");
    }
  }
}

/* ============================ 金蝉：禅坐 / 神掌 ============================ */
function isMeditating(u) {
  return !!(u && u.meditate);
}
/* 自身行动回合开始：结算一次九宫格（开启当回合不结算） */
function resolveMeditateTurn(player) {
  for (const u of unitsOf(player)) {
    if (isTimeStopped(u)) continue;
    const md = u.meditate;
    if (!md) continue;
    if (turnSerial <= (md.castTurn || 0)) continue;
    meditatePulse(u);
    md.turns -= 1;
    if (md.turns <= 0) endMeditate(u);
  }
}
function meditatePulse(u) {
  const p = findPos(u);
  if (!p) return;
  const md = u.meditate;
  const cells = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const rr = p.r + dr, cc = p.c + dc;
    if (inBounds(rr, cc)) cells.push([rr, cc]);
  }
  let remD = Math.max(0, 3 - (md.dealt || 0));
  let remH = Math.max(0, 3 - (md.healed || 0));
  const enemies = areaUnits(cells).filter(t=>t.player !== u.player);
  enemies.sort((a, b) => { const pa = findPos(a), pb = findPos(b); return (pa.r - pb.r) || (pa.c - pb.c); });
  let hitCount = 0;
  for (const e of enemies) {
    if (remD <= 0) break;
    if (!findPos(e)) continue;
    const dealt = applyDamage(e, Math.min(1, remD), "skill", u);
    if (dealt > 0) { remD -= dealt; md.dealt = (md.dealt || 0) + dealt; hitCount++; }
  }
  const allies = cells.map(([r, c]) => unitAt(r, c)).filter((t) => t && t !== u && t.player === u.player);
  allies.sort((a, b) => { const pa = findPos(a), pb = findPos(b); return (pa.r - pb.r) || (pa.c - pb.c); });
  let healCount = 0;
  for (const a of allies) {
    if (remH <= 0) break;
    if (!findPos(a) || a.hp >= a.maxHp) continue;
    const healed = Math.min(1, remH, a.maxHp - a.hp);
    if (healed <= 0) continue;
    a.hp += healed; remH -= healed; md.healed = (md.healed || 0) + healed; healCount++;
  }
  addLog("🧘 禅坐·佛光：" + hitCount + " 名敌人受到冲击，" + healCount + " 名友军恢复生命（累计伤害 " + md.dealt + "/3，治疗 " + md.healed + "/3）。");
  if (window.BFX) window.BFX.cast({ type: "meditatePulse", heroId: "cicada", caster: p, cells });
  if (window.SFX) window.SFX.play("meditatePulse", { hero: "cicada" });
}
function endMeditate(u) {
  if (!u || !u.meditate) return;
  const md = u.meditate;
  u.meditate = null;
  const healed = Math.max(0, Math.min(2, u.maxHp - u.hp));
  if (healed > 0) u.hp += healed;
  addLog("🪷 禅坐结束：" + label(u) + " 恢复 " + healed + " 点生命（累计伤害 " + md.dealt + "/3，治疗 " + md.healed + "/3）。");
  const p = findPos(u);
  if (p && window.BFX) window.BFX.cast({ type: "meditateEnd", heroId: "cicada", caster: p });
  if (window.SFX) window.SFX.play("meditateEnd", { hero: "cicada" });
}

/* ============================ 鹰佐：雷劈 / 雷鸣刀 ============================ */
const FACE_NAME = { "0,1": "右", "0,-1": "左", "1,0": "下", "-1,0": "上" };
function faceDir(u) {
  if (!u || !Array.isArray(u.facing) || u.facing.length !== 2) return u && u.player === 2 ? [0, -1] : [0, 1];
  return u.facing;
}
function faceName(u) { return FACE_NAME[faceDir(u).join(",")] || "右"; }
function setFace(u, dr, dc) { u.facing = [dr, dc]; }
/* 雷劈：检查某方向前两格；返回 { hits:[{r,c,dmg}] } 或 null。
 * 英雄 / 石柱 / 剑刃 / 边界都会阻挡后方，不穿透。 */
function raikiriDirInfo(u, r, c, dr, dc) {
  const r1 = r + dr, c1 = c + dc;
  if (!inBounds(r1, c1)) return null;
  const cell1 = unitAt(r1,c1) || board[r1][c1];
  if (isPillar(cell1) || isSword(cell1)) return null;
  if (isUnit(cell1)) {
    // 第一格有英雄：无论敌友都会挡住第二格；友军不受伤 → 该方向无有效目标
    if (cell1.player === u.player) return null;
    return { hits: [{ r: r1, c: c1, dmg: 1 }] };
  }
  const r2 = r + dr * 2, c2 = c + dc * 2;
  if (!inBounds(r2, c2)) return null;
  const cell2 = unitAt(r2,c2) || board[r2][c2];
  if (isPillar(cell2) || isSword(cell2)) return null;
  if (isUnit(cell2) && cell2.player !== u.player) return { hits: [{ r: r2, c: c2, dmg: 2 }] };
  return null;
}
/* 雷鸣刀第二段：沿朝向可突进 1 格，并在突进后的身前一格插入雷刀。
 * 突进格必须为空；插刀格必须在棋盘内，且不能是石柱 / 剑刃（英雄可共存，雷刀不占格）。 */
function tbForwardInfo(u, r, c) {
  const [dr, dc] = faceDir(u);
  const mr = r + dr, mc = c + dc;
  if (!inBounds(mr, mc) || board[mr][mc]) return null;
  const br = r + dr * 2, bc = c + dc * 2;
  if (!inBounds(br, bc)) return null;
  const bcell = board[br][bc];
  if (isPillar(bcell) || isSword(bcell)) return null;
  return { dir: [dr, dc], r: mr, c: mc, br, bc };
}
/* 两点之间的横 / 竖 / 斜直线格（含两端）；不共线返回 null */
function tbLineCells(a, b) {
  if (!a || !b) return null;
  const dr = Math.sign(b.r - a.r), dc = Math.sign(b.c - a.c);
  const adr = Math.abs(b.r - a.r), adc = Math.abs(b.c - a.c);
  if (!(adr === 0 || adc === 0 || adr === adc)) return null;
  const n = Math.max(adr, adc);
  if (n === 0) return [{ r: a.r, c: a.c }];
  const out = [];
  for (let k = 0; k <= n; k++) out.push({ r: a.r + dr * k, c: a.c + dc * k });
  return out;
}
/* 清除雷鸣刀连招与雷刀标记（死亡 / 重整 / 新一局） */
function resetThunderblade(u) {
  if (!u) return;
  u.rbStage = 0;
  u.rbBlade = null;
  u.rbDir = null;
}

/* ============================ 须佐：黑炎 / 鸦天狗 ============================ */
const BLACK_FLAME_TURNS = 3;
const CROW_FORM_TURNS = 3;
function isCrowForm(u) { return !!(u && u.crowForm); }
/* 所有伤害 / 控制 / 强制位移免疫的形态（禅坐 + 鸦天狗） */
function isFormImmune(u) { return isMeditating(u) || isCrowForm(u) || isWaterGuarded(u); }
function resetCrowForm(u) { if (u) u.crowForm = null; }
function blackFlameKey(r, c) { return r + "_" + c; }
function blackFlameAt(r, c) { return blackFlames[blackFlameKey(r, c)] || null; }
/* 同一格不重复生成独立伤害实例；已有黑炎时只刷新持续时间 */
function addBlackFlameAt(r, c, owner) {
  if (!inBounds(r, c)) return false;
  const key = blackFlameKey(r, c);
  if (blackFlames[key]) { blackFlames[key].turns = BLACK_FLAME_TURNS; return false; }
  blackFlames[key] = { turns: BLACK_FLAME_TURNS, fresh: true, owner };
  return true;
}
/* 每个真实回合交接衰减一次；生成当回合不扣；额外回合不缩短 */
function tickBlackFlames() {
  const gone = [];
  for (const key of Object.keys(blackFlames)) {
    const f = blackFlames[key];
    if (f.fresh) { f.fresh = false; continue; }
    f.turns -= 1;
    if (f.turns <= 0) {
      delete blackFlames[key];
      const q = key.split("_");
      gone.push([Number(q[0]), Number(q[1])]);
    }
  }
  if (gone.length) {
    addLog("🔥 黑炎熄灭（" + gone.length + " 格）。");
    if (window.BFX) window.BFX.cast({ type: "blackflame", heroId: "susanoo", mode: "fade", cells: gone });
    if (window.SFX) window.SFX.play("blackflameFade", { hero: "susanoo" });
  }
}
/* 回合结束：当前玩家站在黑炎上的英雄各受 0.5（每个单位一次；敌我都受伤） */
function applyBlackFlame(player) {
  for (const u of unitsOf(player).slice()) {
    if (isTimeStopped(u)) continue;
    const p = findPos(u);
    if (!p) continue;
    const f = titanCells(u).map(([r,c])=>blackFlameAt(r,c)).find(v=>v && v.owner!==u.player);
    if (!f) continue;
    if (f.owner === u.player) continue; // 黑炎不伤害施放者一方
    const dealt = applyDamage(u, 0.5, "blackflame", null);
    if (dealt > 0) addLog("🔥 黑炎： " + label(u) + " 受到 0.5 点伤害（余 " + u.hp + "）。");
    if (findPos(u) && window.SFX) window.SFX.play("blackflameTick", { hero: u.heroId });
  }
}
function crowDirOf(u) {
  const f = u && u.crowForm;
  if (f && Array.isArray(f.dir)) return f.dir;
  return faceDir(u);
}
function crowCenter(u) {
  const p = findPos(u);
  if (!p) return null;
  const d = crowDirOf(u);
  const r = p.r + d[0], c = p.c + d[1];
  return inBounds(r, c) ? { r, c } : null;
}
function crowArea(u) {
  const center = crowCenter(u);
  if (!center) return [];
  const cells = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const rr = center.r + dr, cc = center.c + dc;
    if (inBounds(rr, cc)) cells.push([rr, cc]);
  }
  return cells;
}
function crowPulse(u) {
  const cells = crowArea(u);
  if (!cells.length) return;
  let hit = 0;
  for (const e of areaUnits(cells)) {
    if (!e || e.player === u.player || e === u) continue;
    const dealt = applyDamage(e, 0.5, "skill", u);
    if (dealt > 0) hit++;
  }
  addLog("🪶 鸦天狗·风压：正前方九宫格内 " + hit + " 名敌人各受到 0.5 点伤害。");
  if (window.BFX) window.BFX.cast({ type: "crowPulse", heroId: u.heroId, caster: findPos(u), cells });
  if (window.SFX) window.SFX.play("crowPulse", { hero: "susanoo" });
}
function endCrowForm(u) {
  if (!u || !u.crowForm) return;
  u.crowForm = null;
  addLog("🪶 鸦天狗形态结束：" + label(u) + " 解除无敌与行动限制。");
  const p = findPos(u);
  if (p && window.BFX) window.BFX.cast({ type: "crowEnd", heroId: u.heroId, caster: p });
  if (window.SFX) window.SFX.play("crowEnd", { hero: "susanoo" });
}
/* 自身行动回合开始：每个须佐自己的回合结算一次（开启当回合不结算） */
function resolveCrowTurn(player) {
  for (const u of unitsOf(player)) {
    if (isTimeStopped(u)) continue;
    const f = u.crowForm;
    if (!f) continue;
    if (turnSerial <= (f.castTurn || 0)) continue;
    crowPulse(u);
    f.turns -= 1;
    if (f.turns <= 0) endCrowForm(u);
  }
}

/* 须佐：3×3 区域 / 技能规划 */
function cellsAround3(r, c) {
  const out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const rr = r + dr, cc = c + dc;
    if (inBounds(rr, cc)) out.push([rr, cc]);
  }
  return out;
}
const SUSANO_DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
/* 雷刀：斜向两格；第一格可为英雄（敌人受伤），第二格必须为空且不是障碍 */
function susanoDashPlan(u, r, c, dr, dc) {
  const r1 = r + dr, c1 = c + dc, r2 = r + dr * 2, c2 = c + dc * 2;
  if (!inBounds(r1, c1) || !inBounds(r2, c2)) return null;
  const first = unitAt(r1,c1) || board[r1][c1];
  if (isPillar(first) || isSword(first)) return null;
  if (board[r2][c2]) return null;
  const hit = isUnit(first) && first.player !== u.player ? first : null;
  return { first: { r: r1, c: c1 }, second: { r: r2, c: c2 }, target: hit };
}
/* 雷鸣：相邻敌人合法即可命中；击退落点独立判定。 */
function susanoPullPlan(u, r, c, dr, dc) {
  const r1 = r + dr, c1 = c + dc, r2 = r + dr * 2, c2 = c + dc * 2;
  if (!inBounds(r1, c1)) return null;
  const t = unitAt(r1, c1);
  if (!isUnit(t) || t.player === u.player || hiddenFrom(t, u.player)) return null;
  const landing = inBounds(r2, c2) && !board[r2][c2] ? { r: r2, c: c2 } : null;
  return { target: t, from: { r: r1, c: c1 }, landing };
}
/* 须佐箭：第二格被英雄占据时仍爆炸；第一格有敌人且第二格为地形/边界时在第一格爆炸。 */
function susanoArrowPlan(u, r, c, dr, dc) {
  const r1 = r + dr, c1 = c + dc, r2 = r + dr * 2, c2 = c + dc * 2;
  if (!inBounds(r1, c1)) return null;
  const first = board[r1][c1], hit = unitAt(r1, c1);
  const secondIn = inBounds(r2, c2), second = secondIn ? board[r2][c2] : null;
  const firstPos = { r: r1, c: c1 }, secondPos = { r: r2, c: c2 };
  if (first && !isUnit(hit)) return null;
  if (hit && hit.player === u.player) return null;
  const blocked = !secondIn || (second && !isUnit(unitAt(r2, c2)));
  if (blocked) return hit ? { mode: "blocked", first: firstPos, second: firstPos, target: hit } : null;
  if (hit) return { mode: second ? "blocked" : "pull", first: firstPos, second: secondPos, target: hit };
  return { mode: "explode", first: firstPos, second: secondPos };
}

/* ============================ 杨戬：逆转乾坤 ============================ */
function qiankunTargets(u) {
  const p = findPos(u);
  if (!p) return [];
  const out = [];
  for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
    if (dr === 0 && dc === 0) continue;
    const rr = p.r + dr, cc = p.c + dc;
    if (!inBounds(rr, cc)) continue;
    const v = unitAt(rr, cc);
    if (v && v !== u && v.player !== u.player) if (isUnit(v) && !out.includes(v)) out.push(v);
  }
  return out;
}
/* 基于释放时棋盘的占位集合，计算拉近一格；落点被占/越界/被其他牵引预留则不动 */
function qiankunPullDest(u, from, occupied, reserved) {
  const p = findPos(u);
  if (!p) return null;
  const dist = Math.abs(from.r - p.r) + Math.abs(from.c - p.c);
  if (dist <= 1) return null;
  const cand = [];
  for (const [dr, dc] of DIRS) {
    const nr = from.r + dr, nc = from.c + dc;
    if (!inBounds(nr, nc)) continue;
    if (nr === p.r && nc === p.c) continue;
    const key = nr + "_" + nc;
    if (occupied.has(key) || reserved.has(key)) continue;
    const nd = Math.abs(nr - p.r) + Math.abs(nc - p.c);
    if (nd >= dist) continue;
    cand.push({ r: nr, c: nc, d: nd, axis: Math.abs(from.r - p.r) >= Math.abs(from.c - p.c) ? 0 : 1 });
  }
  if (!cand.length) return null;
  cand.sort((a, b) => a.d - b.d || a.axis - b.axis || a.r - b.r || a.c - b.c);
  return { r: cand[0].r, c: cand[0].c };
}

/* 窃取权柄：选择目标后弹出其全部可复制技能 */
function closeStealPanel() {
  const el = document.querySelector(".steal-overlay");
  if (el) el.remove();
}
function openStealPanel(tgt) {
  closeStealPanel();
  if (!tgt) return;
  const list = copyableSkills(tgt);
  const ov = document.createElement("div");
  ov.className = "steal-overlay";
  const source = heroDef(tgt.heroId);
  const rows = list.map((sk, i) => {
    const passive = isPassiveSkill(sk);
    const uses = passive ? "被动" : (skillUsesLeft(tgt, i) === Infinity ? "∞" : "剩 " + skillUsesLeft(tgt, i));
    const icon = window.HeroVisuals ? window.HeroVisuals.skillIcon(sk.type) : "";
    return '<button class="steal-skill" data-idx="' + i + '">' +
      '<span class="steal-skill-icon">' + icon + "</span>" +
      '<span class="steal-skill-main"><b>【' + sk.name + "】</b><small>" + (passive ? "被动" : "主动") + " · " + uses + "</small>" +
      '<em>' + (sk.desc || "") + "</em></span></button>";
  }).join("");
  ov.innerHTML = '<div class="steal-panel" role="dialog" aria-modal="true">' +
    '<div class="steal-head"><div><b>窃取权柄</b><span>目标：' + (source ? source.name : "敌方英雄") + '</span></div>' +
    '<button class="steal-cancel" type="button">取消</button></div>' +
    '<div class="steal-sub">选择一个技能完整复制（主动 / 被动均可）</div>' +
    '<div class="steal-list">' + (rows || '<div class="muted">目标没有可复制技能</div>') + "</div></div>";
  document.body.appendChild(ov);
  ov.querySelector(".steal-cancel").addEventListener("click", () => { closeStealPanel(); render(); });
  ov.addEventListener("click", (ev) => { if (ev.target === ov) { closeStealPanel(); render(); } });
  ov.querySelectorAll(".steal-skill").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = parseInt(btn.getAttribute("data-idx"), 10);
      const p = findPos(tgt);
      closeStealPanel();
      if (p) useSkill(p.r, p.c, idx);
    });
  });
}

function closeMirrorSwapPanel() {
  const el = document.querySelector(".mirror-swap-overlay");
  if (el) el.remove();
}
function openMirrorSwapPanel(tgt) {
  closeMirrorSwapPanel();
  if (!tgt) return;
  const ov = document.createElement("div");
  ov.className = "steal-overlay mirror-swap-overlay";
  ov.innerHTML = '<div class="steal-panel mirror-swap-panel" role="dialog" aria-modal="true">' +
    '<div class="steal-head"><div><b>镜像分身</b><span>落点：(' + (tgt.r + 1) + "," + (tgt.c + 1) + ")</span></div>" +
    '<button class="steal-cancel" type="button">取消</button></div>' +
    '<div class="steal-sub">是否与新镜像交换位置？</div>' +
    '<div class="mirror-swap-actions">' +
    '<button class="steal-skill mirror-stay" type="button">留在原地召唤</button>' +
    '<button class="steal-skill mirror-change" type="button">与镜像交换位置</button>' +
    "</div></div>";
  document.body.appendChild(ov);
  ov.querySelector(".steal-cancel").addEventListener("click", () => { closeMirrorSwapPanel(); render(); });
  ov.addEventListener("click", (e) => { if (e.target === ov) { closeMirrorSwapPanel(); render(); } });
  ov.querySelector(".mirror-stay").addEventListener("click", () => {
    closeMirrorSwapPanel();
    useSkill(tgt.r, tgt.c, undefined, false);
  });
  ov.querySelector(".mirror-change").addEventListener("click", () => {
    closeMirrorSwapPanel();
    useSkill(tgt.r, tgt.c, undefined, true);
  });
}

function useSkill(tr, tc, copyIdx, mirrorSwap) {
  const { r, c } = selected;
  const a = board[r][c];
  if (!a) { clearSelection(); render(); return; }
  if (dragonPendingFor(a.player)) {
    addLog("请先选择龙魂觉醒形态（冰龙 / 火龙）。");
    render();
    return;
  }
  const s = activeSkillOf(a);
  if (!s) { clearSelection(); render(); return; }
  let zPlan;
  if(s.type==="zhouChain"||s.type==="zhouFire"){
    const plans=zhouPlans(zhouLocal(),a,selected,s.type),p={r:tr,c:tc};
    if(skillSub?.kind!=="zhou"){
      if(!plans.some(x=>zhouMatch(x.a,p)))return;
      skillSub={kind:"zhou",...p};computeSkillTargets();
      addLog(s.type==="zhouFire"?"绽火 · 请选择火线另一端":"铁锁 · 请选择相邻的第二名敌人");render();return;
    }
    zPlan=plans.find(x=>zhouMatch(x.a,skillSub)&&zhouMatch(x.b,p));
    if(!zPlan)return;
  }
  if(s.type==="trickCard"){playCard(a,skillSub?.points,unitAt(tr,tc));return}
  if (s.type === "wolfshift") { activateSkill(activeSkillIdx); return; }
  if (elementCast) {
    if (elementCast.actorUid !== a.uid) { elementCast = null; clearSelection(); render(); return; }
    if (gameMode === "online") {
      onlineForward({
        type: elementCast.source === "inherited" ? "inheritedElement" : "skill",
        from: { r, c },
        to: { r: tr, c: tc },
        idx: activeSkillIdx,
        element: elementCast.element,
      });
      return;
    }
    useElementEffect(a, tr, tc, elementCast);
    return;
  }
  if (isCrowForm(a)) {
    addLog(label(a) + " 处于【鸦天狗】形态，无法使用其它技能。");
    render();
    return;
  }
  // 窃取权柄：先选目标，再在面板中选择具体复制技能
  if (s.type === "steal" && copyIdx == null) {
    const tgt = unitAt(tr, tc);
    if (!tgt || tgt.sword || isMirror(tgt) || tgt.player === a.player || hiddenFrom(tgt, a.player)) {
      addLog("窃取权柄：请选择一名可见的敌方英雄。");
      render();
      return;
    }
    openStealPanel(tgt);
    return;
  }
  // 镜像分身：选空位后询问是否与镜像交换位置
  if (s.type === "mirrorclone" && mirrorSwap == null) {
    const valid = mirrorSummonCells(a, r, c).some(([rr, cc]) => rr === tr && cc === tc);
    if (!valid) {
      addLog("镜像分身：请选择雷霆万钧同范围内的合法空格。");
      render();
      return;
    }
    openMirrorSwapPanel({ r: tr, c: tc });
    return;
  }

  // 沧·水调歌头 第一段：第 1 步先选“位移落点”（本地选择，不消耗行动）
  if (s.type === "shuidiao" && (a.sdStage || 0) === 0 && !(skillSub && skillSub.kind === "sd1-dash")) {
    if (Math.abs(tr - r) > 1 || Math.abs(tc - c) > 1) {
      addLog("位移落点必须在九宫格内。");
      render();
      return;
    }
    if (!(tr === r && tc === c) && board[tr][tc]) {
      addLog("该格已被占用，无法位移。");
      render();
      return;
    }
    skillSub = { kind: "sd1-dash", r: tr, c: tc };
    skillTargets = [];
    dashOptions = [];
    for (const [dr, dc] of DIRS) {
      const o = computeDashPath(a, tr, tc, dr, dc, 3);
      const tgt = o.dest || (o.hits.length ? o.hits[0] : null);
      if (tgt) {
        o.target = tgt;
        o.stage = 1;
        o.reposition = { r: tr, c: tc };
        skillTargets.push([tgt.r, tgt.c]);
        dashOptions.push(o);
      }
    }
    if (skillTargets.length === 0) {
      addLog("位移后没有可突进的方向。");
      skillSub = null;
      clearSelection();
      render();
      return;
    }
    render();
    addLog("🌊 已选择位移落点，请选择水调歌头·第一段的突进方向。");
    return; // 尚未消耗行动，等待突进方向
  }

  // 刺客·追猎 第二段：第 1 步先选“带标记的目标”（本地选择，不消耗行动）
  if (s.type === "chase" && (a.chaseStage || 0) === 1 && !(skillSub && skillSub.kind === "chase-blink")) {
    const ct = unitAt(tr, tc);
    if (!ct || ct.sword || ct.player === a.player || ct.chaseMark !== a.uid) {
      addLog("追猎·第二段只能选择带【追猎标记】的存活敌人。");
      render();
      return;
    }
    const dests = chaseBlinkCells(tr, tc);
    if (!dests.length) {
      addLog("追猎·闪身：" + label(ct) + " 四周没有合法落点，无法闪身（不消耗任何行动机会）。");
      render();
      return; // 保持第二段待释放状态，可改选其它目标
    }
    skillSub = { kind: "chase-blink", tUid: ct.uid, tR: tr, tC: tc };
    skillTargets = dests.slice();
    dashOptions = dests.map(([rr, cc]) => ({ kind: "chase-blink", dest: { r: rr, c: cc } }));
    render();
    addLog("🗡 已锁定 " + label(ct) + "，请选择闪身落点（第二段不消耗普通行动机会）。");
    return; // 尚未结算，等待落点
  }

  // 玉皇大帝·放逐：第 1 步先选“被放逐的敌人”（本地选择，不消耗行动）
  if (s.type === "exile" && !(skillSub && skillSub.kind === "exile-target")) {
    const et = unitAt(tr, tc);
    if (!et || et.sword || et.player === a.player) {
      addLog("放逐：请选择一名存活的敌方英雄。");
      render();
      return;
    }
    const legal = BOARD_CORNERS.filter(cornerExileOk);
    if (!legal.length) {
      addLog("放逐：四个墙角对应的四宫格内都已有英雄，无法释放（不消耗次数）。");
      render();
      return;
    }
    skillSub = { kind: "exile-target", tUid: et.uid, tR: tr, tC: tc };
    skillTargets = legal.map((cn) => [cn.corner.r, cn.corner.c]);
    render();
    addLog("👑 已锁定 " + label(et) + "，请选择放逐的墙角（高亮为四宫格全空的墙角；不消耗行动）。");
    return; // 尚未结算，等待墙角
  }

  // 天道超·万象天引：第一/二段先选方向（本地选择，不消耗行动）
  if (s.type === "wxt" && (a.wxtStage || 0) < 2 && !(skillSub && skillSub.kind === "wxt-dir-set")) {
    const fd = DIRS.find((d) => r + d[0] === tr && c + d[1] === tc);
    if (!fd) {
      addLog("万象天引：请先点击上/下/左/右选择一个【前方】方向。");
      render();
      return;
    }
    const stageNow = a.wxtStage || 0;
    if (!wxtStageTargets(a, r, c, fd[0], fd[1], stageNow).length) {
      addLog("万象天引：该方向没有可牵引的敌方英雄，请换一个方向。");
      render();
      return;
    }
    skillSub = { kind: "wxt-dir-set", dir: [fd[0], fd[1]] };
    computeSkillTargets();
    render();
    addLog("🌀 已选择方向，请点击目标释放【" + s.name + "·" + (stageNow === 0 ? "第一段" : "第二段") + "】。");
    return; // 尚未结算，等待目标
  }

  // 山丘之王·推山：第一步先选择十字位移落点（本地选择，不消耗行动/次数）
  if (s.type === "push" && !isRooted(a) && !(skillSub && skillSub.kind === "push-step")) {
    const mdr = tr - r, mdc = tc - c;
    const mdist = Math.abs(mdr) + Math.abs(mdc);
    const stay = mdr === 0 && mdc === 0;
    if (!stay && ((mdr !== 0 && mdc !== 0) || mdist !== 1)) {
      addLog("推山：位移只能选择原地或上下左右 1 格。");
      render();
      return;
    }
    if (!stay && (!inBounds(tr, tc) || board[tr][tc])) {
      addLog("推山：位移落点必须是空格。");
      render();
      return;
    }
    skillSub = { kind: "push-step", r: stay ? r : tr, c: stay ? c : tc };
    computeSkillTargets();
    if (skillTargets.length === 0) {
      skillSub = null;
      computeSkillTargets();
      addLog("推山：该位置前方没有可推击的敌人，请重新选择落点。");
      render();
      return;
    }
    addLog(stay ? "⛰ 已选择原地推山，请点击正前方目标。" : "⛰ 已选择位移到 (" + (tr + 1) + "," + (tc + 1) + ")，请点击正前方目标推山。");
    render();
    return;
  }

  // 鹰佐·雷鸣刀 第一段：第 1 步先选原地释放或十字位移落点（本地选择，不消耗行动/次数）
  if (s.type === "thunderblade" && (a.rbStage || 0) === 0 && !(skillSub && skillSub.kind === "rb-step1")) {
    const mdr = tr - r, mdc = tc - c;
    const stay = tr === r && tc === c;
    if (!stay && ((mdr !== 0 && mdc !== 0) || Math.abs(mdr) + Math.abs(mdc) !== 1)) {
      addLog("雷鸣刀·第一段：可以选择原地释放，或向上/下/左/右移动 1 格。");
      render();
      return;
    }
    if (!stay && (!inBounds(tr, tc) || board[tr][tc])) {
      addLog("雷鸣刀·第一段：位移落点必须是空格。");
      render();
      return;
    }
    const mr = stay ? r : tr, mc = stay ? c : tc;
    const hasTarget = DIRS.some(([er, ec]) => {
      const t = unitAt(mr + er, mc + ec);
      return t && t.player !== a.player && !hiddenFrom(t, a.player);
    });
    if (!hasTarget) {
      addLog(stay ? "雷鸣刀·第一段：原地周围没有可攻击的敌人（不消耗行动）。" : "雷鸣刀·第一段：该落点周围没有可攻击的敌人，请换一个方向或原地释放（不消耗行动）。");
      render();
      return;
    }
    const fd = faceDir(a);
    const dir = stay ? [fd[0], fd[1]] : [mdr, mdc];
    skillSub = { kind: "rb-step1", r: mr, c: mc, dir, stay };
    skillTargets = [];
    dashOptions = [];
    for (const [er, ec] of DIRS) {
      const t = unitAt(mr + er, mc + ec);
      if (t && t.player !== a.player && !hiddenFrom(t, a.player)) skillTargets.push([mr + er, mc + ec]);
    }
    render();
    addLog(stay ? "⚡ 已选择原地释放雷鸣刀·第一段，请选择相邻敌人发动雷斩。" : "⚡ 已选择十字位移到 (" + (mr + 1) + "," + (mc + 1) + ")，请选择普通攻击范围内的敌人发动雷斩。");
    return; // 尚未结算，等待攻击目标
  }

  // 选落点只是预览。等目标确定，再记录悔棋、播放特效或发送联机请求。
  if (s.type === "riftslash") {
    if (timeAnchorFor(a)) { addLog("裂空斩：请等待时空锚点回归。"); render(); return; }
    if (skillSub?.kind !== "rift-landing") {
      if (isTarget(riftVictims(a, r, c), tr, tc)) {
        skillSub = { kind: "rift-landing", r, c };
      } else {
        if (!isTarget(skillTargets, tr, tc)) return;
        skillSub = { kind: "rift-landing", r: tr, c: tc };
        computeSkillTargets();
        addLog("裂空斩：已选落点，请点击与落点相邻的敌人。");
        render();
        return;
      }
    }
    const { r: lr, c: lc } = skillSub;
    const stay = lr === r && lc === c;
    if (!inBounds(lr, lc) || Math.max(Math.abs(lr-r), Math.abs(lc-c)) > 1 ||
        (!stay && (isRooted(a) || board[lr][lc])) || !isTarget(riftVictims(a, lr, lc), tr, tc)) {
      skillSub = null;
      computeSkillTargets();
      addLog("裂空斩：落点或目标已失效，请重新选择。");
      render();
      return;
    }
  }
  if (gameMode === "online") {
    onlineForward({
      type: "skill",
      from: { r, c },
      to: { r: tr, c: tc },
      idx: activeSkillIdx,
      zhouFirst:zPlan?.a,
      moveTo: s.type === "push" && skillSub && skillSub.kind === "push-step" ? { r: skillSub.r, c: skillSub.c }
        : s.type === "thunderblade" && skillSub && skillSub.kind === "rb-step1" ? { r: skillSub.r, c: skillSub.c } : undefined,
      rbStage: s.type === "thunderblade" ? (a.rbStage || 0) : undefined,
      reposition: (s.type === "shuidiao" || s.type === "riftslash") && skillSub ? { r: skillSub.r, c: skillSub.c } : undefined,
      chaseTarget: s.type === "chase" && skillSub && skillSub.kind === "chase-blink" ? { r: skillSub.tR, c: skillSub.tC } : undefined,
      exileTarget: s.type === "exile" && skillSub && skillSub.kind === "exile-target" ? { r: skillSub.tR, c: skillSub.tC } : undefined,
      wxtDir: s.type === "wxt" && skillSub && skillSub.kind === "wxt-dir-set" ? { dr: skillSub.dir[0], dc: skillSub.dir[1] } : undefined,
      copyIdx: s.type === "steal" ? copyIdx : undefined,
      swap: s.type === "mirrorclone" ? !!mirrorSwap : undefined,
      wolfStage: s.type === "wolfhunter" ? (a.wolfDashStage || 0) : undefined,
    });
    return;
  }

  if (isPassiveSkill(s)) {
    clearSelection();
    render();
    return;
  }
  if (skillBlockedByStatus(a)) {
    addLog(label(a) + " 处于【" + actionBlockReason(a) + "】状态，无法使用技能。");
    clearSelection();
    render();
    return;
  }
  if (s.oncePerTurn && skillUsedThisTurn(a, activeSkillIdx)) {
    addLog("【" + s.name + "】每个回合最多使用 1 次。");
    clearSelection();
    render();
    return;
  }
  if (!skillFreeFor(a, s) && !canActNow(a)) {
    addLog("本回合已经行动过了（不耗步技能除外）。");
    clearSelection();
    render();
    return;
  }
  if (!canPaySwords(a, s)) {
    addLog("没有剑可用，【" + s.name + "】无法发动。");
    clearSelection();
    render();
    return;
  }
  const target = unitAt(tr, tc);
  // 技能音效在“结算成功后”统一播放（失败/取消会提前 return，不会误播）
  const sfxStage = s.type === "shuidiao" ? (a.sdStage || 0)
    : s.type === "wxt" ? (a.wxtStage || 0)
      : s.type === "chase" ? (a.chaseStage || 0)
        : s.type === "thunderblade" ? (a.rbStage || 0) : 0;
  const sfxType = s.type;
  const sfxHero = a.heroId;
  const sd2 = s.type === "shuidiao" && (a.sdStage || 0) === 1; // 水调歌头第二段（同一套的延续）
  const chase2 = s.type === "chase" && (a.chaseStage || 0) === 1; // 追猎第二段（不消耗次数、不消耗行动）
  const wxtCombo = s.type === "wxt" && (a.wxtStage || 0) >= 1; // 万象天引第二/三段（只消耗行动，不重复消耗整套次数）
  const tbCombo = s.type === "thunderblade" && (a.rbStage || 0) > 0; // 雷鸣刀第二/三段（共享整套次数）
  // 是否消耗行动机会必须在结算前判定：追猎结算会改动 chaseStage，若放到最后判定会翻转结果
  const freeAction = skillFreeFor(a, s);
  let consumedHere = false; // 追猎第一段在分支内「先扣次数再结算」，避免击杀刷新被尾部扣次数覆盖

  // 表现层：技能发动横幅 + 阶段提示（仅在校验通过后播放，失败/取消不会触发）
  if (window.BFX) {
    window.BFX.banner(heroDef(a.heroId).name, s.name, skillStageLabel(a, s));
  }

  // 猎人心流第二段沿用第一段之前的悔棋快照：悔棋后整套技能次数一并恢复。
  if (!(s.type === "wolfhunter" && (a.wolfDashStage || 0) === 1)) pushHistory();
  queueUnitFx(a.uid, "cast", 0, window.HeroVisuals ? window.HeroVisuals.poseFor(a.heroId, s, a.rbStage || a.sdStage || a.wxtStage || a.chaseStage || 0) : "channel");
  switch (s.type) {
    case "damage_single": {
      const rd = resolveSkillDamage(a, target, s);
      addLog(label(a) + " 释放【" + s.name + "】，对 " + label(target) + " 造成 " + rd.damage + " 点伤害" + (rd.assault ? "（猛攻令 +1）" : "") + "。");
      if (window.BFX) window.BFX.cast({ type: "damage_single", heroId: a.heroId, caster: { r, c }, target: { r: tr, c: tc } });
      applyDamage(target, rd.damage, "skill", a);
      break;
    }

    case "freeze": {
      const rd = resolveSkillDamage(a, target, s);
      addLog(label(a) + " 释放【" + s.name + "】，对 " + label(target) + " 造成 " + rd.damage + " 点伤害" + (rd.assault ? "（猛攻令 +1）" : "") + "。");
      if (window.BFX) window.BFX.cast({ type: "freeze", heroId: a.heroId, caster: { r, c }, target: { r: tr, c: tc } });
      applyDamage(target, rd.damage, "skill", a);
      if (findPos(target)) {
        if (isWaterGuarded(target)) {
          addLog("💧 水之庇护：" + label(target) + " 免疫了【冰封】。");
        } else if (hasSuperArmor(target)) {
          // 孤胆侠·霸体：抵抗冰封（伤害仍已正常结算）
          addLog("🛡 霸体：" + label(target) + " 抵抗了【冰封】（伤害仍已结算）。");
          fx.push({ r: tr, c: tc, text: "霸体", kind: "shield" });
        } else {
          target.frozen = Math.max(target.frozen, s.freeze || 1);
          addLog("❄ " + label(target) + " 被冰封，将跳过其下一个回合。");
        }
      }
      break;
    }

    case "heal": {
      const inRange = s.range === "thunder"
        ? inThunderRange(tr, tc, r, c)
        : Math.abs(tr - r) + Math.abs(tc - c) <= s.range;
      if (!target || !inRange || target.player !== a.player || target.hp >= target.maxHp) {
        addLog("圣光：请选择范围内的己方受伤英雄（可以选择自己）。");
        render();
        return;
      }
      const healed = Math.max(0, Math.min(s.heal, target.maxHp - target.hp));
      target.hp += healed;
      addLog("✨ " + label(a) + " 释放【" + s.name + "】，为 " + label(target) + " 恢复 " + healed + " 点生命（" + target.hp + "/" + target.maxHp + "）。");
      if (window.BFX) window.BFX.cast({ type: "heal", heroId: a.heroId, caster: { r, c }, target: { r: tr, c: tc }, amount: healed });
      fx.push({ r: tr, c: tc, text: "+" + healed, kind: "heal" });
      break;
    }

    case "holyguard": {
      if (!inThunderRange(tr, tc, r, c)) {
        addLog("神圣加护：请选择雷电之主范围内的一个位置。");
        render();
        return;
      }
      if (holyDomains.some((d) => d.owner === a.player)) {
        addLog("神圣加护：当前领域尚未结束，不能叠加新的领域。");
        render();
        return;
      }
      const d = addHolyDomain(a, { r: tr, c: tc });
      if (!d) {
        addLog("神圣加护：无法展开领域。");
        render();
        return;
      }
      break;
    }

    case "warhammer": {
      if (!inThunderRange(tr, tc, r, c)) {
        addLog("战争之锤：请选择雷电之主同范围内的落点。");
        render();
        return;
      }
      if (findHammer(a.player)) {
        addLog("战争之锤：场上已有未回收的锤子。");
        render();
        return;
      }
      const landing = board[tr][tc];
      let pushed = null;
      if (landing) {
        if (!isUnit(landing) || landing.player === a.player || isTitan(landing)) {
          addLog("战争之锤：落点被实体或友军占据，无法投掷。");
          render();
          return;
        }
        pushed = pushUnitToAdjacent(landing);
        if (!pushed) {
          addLog("战争之锤：无法挤开落点上的敌人（没有合法相邻空格）。");
          render();
          return;
        }
        addLog("🔨 战争之锤挤开了 " + label(landing) + "，将其推到 (" + (pushed.r + 1) + "," + (pushed.c + 1) + ")。");
        const pp = findPos(landing);
        if (pp && window.BFX) window.BFX.knockback({ from: { r: tr, c: tc }, to: pp, color: window.BFX.heroColor(landing.heroId) });
      }
      if (!placeHammer(a.player, a.uid, tr, tc)) {
        addLog("战争之锤：无法落在该位置。");
        render();
        return;
      }
      const victims = [];
      for (const [rr, cc] of hammerCrossCells(tr, tc)) {
        const v = unitAt(rr, cc);
        if (v && v.player !== a.player && !victims.some((x) => x.uid === v.uid)) victims.push(v);
      }
      for (const v of victims) {
        if (!findPos(v)) continue;
        applyDamage(v, s.damage || 1, "skill", a);
      }
      addLog("🔨 " + label(a) + " 投掷战争之锤到 (" + (tr + 1) + "," + (tc + 1) + ")，落点十字范围命中 " + victims.length + " 名敌人。");
      if (window.BFX) {
        try {
          window.BFX.cast({ type: "warhammer", heroId: "hillking", caster: { r, c }, target: { r: tr, c: tc }, cells: hammerCrossCells(tr, tc) });
        } catch (e) { /* ignore */ }
      }
      if (window.SFX) window.SFX.play("heavy", { hero: "hillking" });
      break;
    }

    case "titan": {
      if (isTitan(a)) {
        addLog("泰坦之力已经生效。");
        render();
        return;
      }
      const anchor = titanAnchorForClick(a, tr, tc);
      if (!anchor) {
        addLog("泰坦之力：请选择包含山丘之王的合法 2×2 四格区域。");
        render();
        return;
      }
      pickupHammerAt(a, titanPlacementCells(anchor));
      a.size = 2;
      a.titanTurns = s.duration || 4;
      placeTitanFootprint(a, anchor.r, anchor.c);
      addLog("🗿 " + label(a) + " 释放【泰坦之力】，选择占据 (" + (anchor.r + 1) + "," + (anchor.c + 1) + ") 为左上角的 2×2 区域，持续 " + a.titanTurns + " 回合。");
      if (window.BFX) {
        try { window.BFX.cast({ type: "titanStart", heroId: "hillking", caster: anchor, cells: titanPlacementCells(anchor) }); } catch (e) { /* ignore */ }
      }
      if (window.SFX) window.SFX.play("buffUp", { hero: "hillking" });
      break;
    }

    case "guardianmark": {
      if (!inThunderRange(tr, tc, r, c)) {
        addLog("舍身守护：请选择雷电之主同范围内的己方英雄。");
        render();
        return;
      }
      if (!target || isMirror(target) || target.player !== a.player || !findPos(target)) {
        addLog("舍身守护：目标必须是己方存活英雄（可选中自己）。");
        render();
        return;
      }
      target.guardMark = {
        guardianUid: a.uid,
        guardianPlayer: a.player,
        untilTurn: turnSerial + 1,
        self: target === a,
      };
      addLog("🛡 " + label(a) + " 对 " + label(target) + " 施加【守护标记】（持续一个完整回合）。");
      if (window.BFX) {
        try { window.BFX.cast({ type: "guardianMark", heroId: "guardian", caster: { r, c }, target: { r: tr, c: tc } }); } catch (e) { /* ignore */ }
      }
      if (window.SFX) window.SFX.play("shield", { hero: "guardian" });
      break;
    }

    case "soulbrand": {
      if (!inThunderRange(tr, tc, r, c)) {
        addLog("灵魂烙印：目标不在雷电之主同范围内。");
        render();
        return;
      }
      if (!target || target.player === a.player || isMirror(target) || !findPos(target)) {
        addLog("灵魂烙印：请选择范围内的敌方英雄。");
        render();
        return;
      }
      if (isWaterGuarded(target)) {
        addLog("💧 水之庇护：目标免疫【灵魂烙印】。");
        render();
        return;
      }
      target.statuses = target.statuses || {};
      target.statuses.soulMark = { kind: "soulMark", label: "灵魂烙印", turns: 2, ownerUid: a.uid, ownerPlayer: a.player };
      addLog("🔗 " + label(a) + " 对 " + label(target) + " 施加【灵魂烙印】（2 回合，攻击 -0.5）。");
      if (window.BFX) {
        try { window.BFX.cast({ type: "soulBrand", heroId: "warlock", caster: { r, c }, target: { r: tr, c: tc } }); } catch (e) { /* ignore */ }
      }
      break;
    }

    case "zhouChain":
    case "zhouFire":zhouCast(zhouLocal(),a,zPlan);break;
    case "dragoncharge": {
      const start = findPos(a);
      if (!start) { addLog("龙骑士不在棋盘上。"); render(); return; }
      if (isDragonForm(a)) {
        const plan = dragonBreachPlans(a).find((p) => p.target.r === tr && p.target.c === tc);
        if (!plan) { addLog("龙之冲阵：该方向没有合法落点。"); render(); return; }
        setFace(a, plan.dir[0], plan.dir[1]);
        board[start.r][start.c] = null;
        board[plan.dest.r][plan.dest.c] = a;
        const cells = dragonBreachCells(start, plan.dest);
        const seen = new Set();
        let hit = 0;
        for (const [rr, cc] of cells) {
          const t = unitAt(rr, cc);
          if (!t || t.player === a.player || seen.has(t.uid)) continue;
          seen.add(t.uid);
          applyDamage(t, 2, "skill", a);
          hit++;
        }
        addLog("🐉 " + label(a) + " 发动【龙之冲阵】，路径范围命中 " + hit + " 名敌人，各造成 2 点伤害。");
        if (window.BFX) {
          try { window.BFX.cast({ type: "dragonBreach", heroId: "dragonknight", form: a.dragonForm, caster: start, target: plan.dest, path: plan.path, cells }); } catch (e) { /* ignore */ }
        }
        if (window.SFX) window.SFX.play("dragonBreath", { hero: "dragonknight" });
      } else {
        const plan = dragonChargePlans(a).find((p) => p.target.r === tr && p.target.c === tc);
        if (!plan) { addLog("冲阵：该方向没有合法落点。"); render(); return; }
        setFace(a, plan.dir[0], plan.dir[1]);
        if (plan.hit) {
          applyDamage(plan.hit.unit, 1, "skill", a);
          if (findPos(plan.hit.unit)) {
            const st = applyNegativeStatus(plan.hit.unit, "stun", { damage: 0, turns: 1, label: "冲阵眩晕" });
            if (st.applied) addLog("💫 " + label(plan.hit.unit) + " 被冲阵眩晕 1 回合。");
          }
          addLog("🐉 " + label(a) + " 冲阵撞到 " + label(plan.hit.unit) + "，造成 1 点伤害。");
        }
        board[start.r][start.c] = null;
        board[plan.dest.r][plan.dest.c] = a;
        addTimedShield(a, 1, 2, "冲阵护盾");
        if (window.BFX) {
          try { window.BFX.cast({ type: "dragonCharge", heroId: "dragonknight", caster: start, target: plan.target, path: plan.path, hit: !!plan.hit }); } catch (e) { /* ignore */ }
        }
      }
      break;
    }

    case "wolfhunter": {
      if (a.wolfForm !== "wolf") {
        addLog("猎人心流（人形态）是被动技能，无需释放。");
        render();
        return;
      }
      const stage = a.wolfDashStage || 0;
      const plan = stage === 1 ? wolfSecondPlans(a).find((p) => p.target.r === tr && p.target.c === tc) : wolfDashPlanForTarget(a, tr, tc);
      if (!plan) {
        addLog("猎人心流：该方向没有合法冲刺落点。");
        render();
        return;
      }
      if (stage === 0) {
        const cur = skillUsesLeft(a, activeSkillIdx);
        if (cur !== Infinity) setSkillUsesLeft(a, activeSkillIdx, Math.max(0, cur - 1));
      }
      consumedHere = true;
      if (stage === 1) {
        const seen = new Set();
        const anchorUid = a.wolfDashAnchor ? a.wolfDashAnchor.uid : null;
        let hitCount = 0;
        for (const [rr, cc] of plan.path) {
          const v = unitAt(rr, cc);
          if (!v || v === a || v.player === a.player || seen.has(v.uid)) continue;
          if (anchorUid != null && v.uid === anchorUid) continue; // 当踏板的敌人不受第二段伤害
          seen.add(v.uid);
          applyDamage(v, 1, "skill", a);
          hitCount++;
        }
        addLog("🐺 猎人心流第二段沿敌人十字架冲刺，命中 " + hitCount + " 名敌人，各造成 1 点伤害；作为踏板的敌人不受伤害。");
      } else if (plan.hit) {
        applyDamage(plan.hit.unit, 1, "skill", a);
        addLog("🐺 猎人心流第一段命中 " + label(plan.hit.unit) + "，造成 1 点伤害。");
      }
      const old = findPos(a);
      if (old && (old.r !== plan.dest.r || old.c !== plan.dest.c)) {
        board[old.r][old.c] = null;
        board[plan.dest.r][plan.dest.c] = a;
      }
      if (window.BFX) {
        try { window.BFX.cast({ type: "wolfDash", heroId: "wolfking", caster: old || { r, c }, target: plan.target, path: plan.path, hit: !!plan.hit || stage === 1, stage: stage + 1 }); } catch (e) { /* ignore */ }
      }
      if (stage === 0 && plan.hit) {
        a.wolfDashStage = 1;
        a.wolfDashAnchor = { r: plan.hit.r, c: plan.hit.c, uid: plan.hit.unit ? plan.hit.unit.uid : null };
        // 第一段命中距离 2 的敌人时，狼王会先落到中间的格子；必须把
        // selected 同步到落点，否则 computeSkillTargets 会从旧格（已空）
        // 计算，误判为“没有可用的第二段方向”，直接把二段清掉。
        selected = { r: plan.dest.r, c: plan.dest.c };
        skillTargets = [];
        dashOptions = [];
        computeSkillTargets();
        if (skillTargets.length) {
          skillMode = true;
          addLog("🐺 以命中的敌人为中心，选择十字架方向进行第二段冲刺。");
          render();
          return;
        }
        a.wolfDashStage = 0;
        a.wolfDashAnchor = null;
        addLog("🐺 第一段命中后没有可用的第二段方向。");
      } else {
        a.wolfDashStage = 0;
        a.wolfDashAnchor = null;
        addLog("🐺 猎人心流冲刺结束。");
      }
      break;
    }

    case "wolffullmoon": {
      if (a.wolfForm === "wolf") {
        addLog("满月（狼形态）是被动技能，无需释放。");
        render();
        return;
      }
      let hit = 0;
      const seen = new Set();
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const t = unitAt(r + dr, c + dc);
        if (t && t.player !== a.player && !seen.has(t.uid)) {
          seen.add(t.uid);
          applyDamage(t, 1, "skill", a);
          hit++;
        }
      }
      addLog("🌕 " + label(a) + " 释放【满月】，九宫格命中 " + hit + " 名敌人。");
      if (window.BFX) {
        try { window.BFX.cast({ type: "fullMoon", heroId: "wolfking", caster: { r, c } }); } catch (e) { /* ignore */ }
      }
      break;
    }

    case "soulclear": {
      if (!target || target.player === a.player || isMirror(target) || !findPos(target) || !(target.soulDebt > 0)) {
        addLog("灵魂清算：请选择一名拥有灵魂债务的敌人。");
        render();
        return;
      }
      const debt = anchorLoss(target, Math.min(3, target.soulDebt || 0));
      const actual = Math.min(debt, Math.max(0, target.hp));
      target.soulDebt = 0;
      cardsLocal().record(target,debt,a);
      target.hp = Math.max(0, target.hp - debt);
      zhouShare(zhouLocal(),target,actual);
      if (target.hp > 0) checkDragonAwakening(target);
      addLog("⛓ 灵魂清算：" + label(a) + " 对 " + label(target) + " 造成 " + actual + " 点真实伤害，灵魂债务归零。");
      if (actual > 0) {
        const before = a.hp;
        a.hp = Math.min(a.maxHp, a.hp + actual * 0.5);
        addLog("💜 灵魂清算回复：" + label(a) + " 恢复 " + (a.hp - before) + " 点生命（" + a.hp + "/" + a.maxHp + "）。");
      }
      if (actual > 0) matchStats.damage[a.player] = (matchStats.damage[a.player] || 0) + actual;
      if (window.BFX) {
        try { window.BFX.cast({ type: "soulClear", heroId: "warlock", caster: { r, c }, target: { r: tr, c: tc } }); } catch (e) { /* ignore */ }
      }
      if (target.hp <= 0) handleUnitDeath(target, a, { r: tr, c: tc });
      break;
    }

    case "destinybond": {
      if (!target || isMirror(target) || target.player !== a.player || target === a || !findPos(target)) {
        addLog("命运羁绊：请选择一名其他己方存活英雄。");
        render();
        return;
      }
      if (a.bondTargetUid != null) {
        addLog("命运羁绊：当前已经拥有一条尚未解除的羁绊。");
        render();
        return;
      }
      if (target.bondGuardianUid != null) {
        addLog("命运羁绊：目标已经处于另一条命运羁绊中。");
        render();
        return;
      }
      a.bondTargetUid = target.uid;
      target.bondGuardianUid = a.uid;
      target.shield = (target.shield || 0) + (s.shield || 2);
      addLog("💫 " + label(a) + " 与 " + label(target) + " 建立【命运羁绊】，目标获得 2 点护盾。");
      if (window.BFX) {
        try { window.BFX.cast({ type: "bondLink", heroId: "guardian", caster: { r, c }, target: { r: tr, c: tc } }); } catch (e) { /* ignore */ }
      }
      if (window.SFX) window.SFX.play("shield", { hero: "guardian" });
      break;
    }

    case "damage_adjacent_all": {
      let hit = 0;
      let assault = 0;
      if (window.BFX) window.BFX.cast({ type: "damage_adjacent_all", heroId: a.heroId, caster: { r, c } });
      for (const [dr, dc] of DIRS) {
        const t = unitAt(r + dr, c + dc);
        if (t && !t.sword && t.player !== a.player) {
          const rd = resolveSkillDamage(a, t, s);
          if (rd.assault) assault = rd.assault;
          applyDamage(t, rd.damage, "skill", a);
          hit++;
        }
      }
      addLog(label(a) + " 释放【" + s.name + "】，横扫相邻敌人，命中 " + hit + " 名" + (assault ? "（猛攻令 +1）" : "") + "。");
      break;
    }

    case "damage_line": {
      if (!target || target.player === a.player || !rangerSkillRangeOk(tr - r, tc - c, s.range)) {
        addLog("穿透射击：目标必须在正前/后/左/右 4 格或自身九宫格内。");
        clearSelection();
        render();
        return;
      }
      const rd = resolveSkillDamage(a, target, s);
      addLog(label(a) + " 释放【" + s.name + "】，射击 " + label(target) + "，造成 " + rd.damage + " 点伤害" + (rd.assault ? "（猛攻令 +1）" : "") + "。");
      if (window.BFX) window.BFX.cast({ type: "damage_line", heroId: a.heroId, caster: { r, c }, target: { r: tr, c: tc } });
      applyDamage(target, rd.damage, "skill", a);
      break;
    }

    case "skyarrow": {
      const dr = Math.sign(tr - r), dc = Math.sign(tc - c);
      if ((!dr && !dc) || (dr !== 0 && dc !== 0)) {
        addLog("穿云箭：请选择一个上/下/左/右的直线方向。");
        render();
        return;
      }
      const plan = skyarrowPlan(a, r, c, dr, dc);
      if (!plan) {
        addLog("穿云箭：该方向无法射击。");
        render();
        return;
      }
      const nominal = s.damage + attackerBonus(a);
      if (window.BFX) {
        try { window.BFX.cast({ type: "skyarrow", heroId: a.heroId, caster: { r, c }, target: plan.target || { r: tr, c: tc }, path: plan.path, dir: [dr, dc] }); } catch (e) { /* 表现层失败不影响规则 */ }
      }
      addLog("🏹 " + label(a) + " 向【" + FACE_NAME[[dr, dc].join(",")] + "】射出穿云箭，沿直线飞行。");
      if (plan.hit && findPos(plan.hit)) {
        const dealt = applyDamage(plan.hit, nominal, "skill", a);
        const hp = findPos(plan.hit);
        addLog("☄ 穿云箭命中 " + label(plan.hit) + "，造成 " + nominal + " 点伤害" +
          (dealt > 0 ? "（实际扣血 " + dealt + "）" : "（护盾 / 闪避 / 减伤后未造成生命伤害）") + "。");
        if (hp) fx.push({ r: hp.r, c: hp.c, text: "-" + nominal, kind: "skill" });
      } else if (plan.blocked === "enemy") {
        addLog("穿云箭：目标已不在路径上，箭矢未造成伤害。");
      } else if (plan.blocked === "ally") {
        addLog("🛡 穿云箭被友军挡住，友军不会受伤，后方敌人也不会被命中。");
      } else if (plan.blocked === "pillar") {
        addLog("🧱 穿云箭命中石柱后停止，未造成伤害。");
      } else {
        addLog("穿云箭飞出棋盘边界，未命中敌人。");
      }
      break;
    }

    case "meteor": {
      if (!inBounds(tr, tc)) {
        addLog("天罚：请选择棋盘内的合法落点。");
        render();
        return;
      }
      const m = addMeteor(a, tr, tc, s);
      if (!m) {
        addLog("天罚：落点不合法。");
        render();
        return;
      }
      const cells = meteorCells(tr, tc, m.radius);
      addLog("☄ " + label(a) + " 发动【天罚】，在 (" + (tr + 1) + "," + (tc + 1) + ") 标记 3×3 陨星区域；" +
        m.turns + " 个完整对手回合后坠落。");
      if (window.BFX) {
        try { window.BFX.cast({ type: "meteor", heroId: a.heroId, caster: { r, c }, target: { r: tr, c: tc }, cells }); } catch (e) { /* 表现层失败不影响规则 */ }
      }
      fx.push({ r: tr, c: tc, text: "天罚", kind: "skill" });
      break;
    }

    case "soulrevive": {
      const rec = graveyard.find((g) => {
        if (g.player !== a.player) return false;
        const cell = reviveCellFor(g);
        return cell && cell.r === tr && cell.c === tc;
      });
      if (!rec) {
        addLog("亡语：该位置没有可复活的己方阵亡英雄（不消耗次数）。");
        render();
        return;
      }
      if (!inBounds(tr, tc) || board[tr][tc]) {
        addLog("亡语：复活位置已被占用（不消耗次数）。");
        render();
        return;
      }
      reviveAllyFromGrave(rec, tr, tc, 2);
      break;
    }

    case "undeadarmy": {
      if (!crosses.length) {
        addLog("亡灵军团：场上没有死亡十字架（不消耗次数）。");
        render();
        return;
      }
      const list = crosses.slice();
      const reserved = new Set();
      let spawned = 0;
      const spawnCells = [];
      for (const cr of list) {
        const cell = undeadSpawnCell(cr, reserved);
        if (!cell) continue;
        const m = {
          uid: unitSeq++, heroId: "minion", isMinion: true, player: a.player,
          hp: 2, maxHp: 2, shield: 0, shieldLayers: [], frozen: 0, swords: 0, statuses: {},
          usesLeft: 0, usesArr: [], facing: a.player === 1 ? [0, 1] : [0, -1],
          lockUsed: false, guixiongUsed: false, sdStage: 0, dragonMoves: 0, empowerTurns: 0, chaseStage: 0,
          chaseMark: 0, wxtStage: 0, stealth: null, ravenBuff: false, ravenDouble: false, ravenDoubleUsed: false,
          metalBuff: false, metalTide: 0, meditate: null, rbStage: 0, rbBlade: null, rbDir: null, crowForm: null,
          copiedSkill: null, copiedUses: 0, copiedFrom: null,
        };
        board[cell.r][cell.c] = m;
        reserved.add(cell.r + "_" + cell.c);
        removeCross(cr.id);
        spawnCells.push([cell.r,cell.c]);
        spawned++;
      }
      addLog("💀 " + label(a) + " 释放【亡灵军团】：" + spawned + " 个死亡十字架转化为小亡灵。");
      if (window.BFX) window.BFX.cast({ type: "undeadArmy", heroId: "undead", caster: { r, c }, count: spawned, cells: spawnCells });
      if (window.SFX) window.SFX.play("undeadArmy", { hero: "undead" });
      break;
    }

    case "mirrorclone": {
      const valid = mirrorSummonCells(a, r, c).some(([rr, cc]) => rr === tr && cc === tc);
      if (!valid) {
        addLog("镜像分身：该位置不是合法空格（不消耗次数）。");
        render();
        return;
      }
      const m = { mirror: true, uid: unitSeq++, player: a.player, heroId: "mirror", hp: 1, maxHp: 1 };
      if (mirrorSwap) {
        board[tr][tc] = a;
        board[r][c] = m;
        addLog("🪞 " + label(a) + " 在 (" + (tr + 1) + "," + (tc + 1) + ") 召唤镜像并交换位置。");
        if (window.BFX) {
          window.BFX.cast({ type: "mirrorShift", heroId: "mirror", caster: { r, c }, target: { r: tr, c: tc } });
          window.BFX.move({ from: { r, c }, to: { r: tr, c: tc }, color: window.BFX.heroColor("mirror"), dash: true });
          window.BFX.move({ from: { r: tr, c: tc }, to: { r, c }, color: "#c4b5fd", blink: true });
        }
      } else {
        board[tr][tc] = m;
        addLog("🪞 " + label(a) + " 在 (" + (tr + 1) + "," + (tc + 1) + ") 召唤镜像。");
        if (window.BFX) window.BFX.cast({ type: "mirrorSummon", heroId: "mirror", caster: { r: tr, c: tc } });
      }
      if (window.SFX) window.SFX.play("mirrorSummon", { hero: "mirror" });
      fx.push({ r: tr, c: tc, text: "镜像", kind: "skill" });
      break;
    }

    case "mirrorshift": {
      const m = unitAt(tr, tc);
      if (!isMirror(m) || m.player !== a.player) {
        addLog("镜面折射：请选择一个己方镜像。");
        render();
        return;
      }
      board[r][c] = m;
      board[tr][tc] = a;
      addLog("🪞 " + label(a) + " 与镜像交换位置：(" + (r + 1) + "," + (c + 1) + ") ↔ (" + (tr + 1) + "," + (tc + 1) + ")。");
      if (window.BFX) {
        window.BFX.move({ from: { r, c }, to: { r: tr, c: tc }, color: window.BFX.heroColor("mirror"), blink: true });
        window.BFX.move({ from: { r: tr, c: tc }, to: { r, c }, color: "#c4b5fd", blink: true });
        window.BFX.cast({ type: "mirrorShift", heroId: "mirror", caster: { r, c }, target: { r: tr, c: tc } });
      }
      if (window.SFX) window.SFX.play("mirrorShift", { hero: "mirror" });
      break;
    }

    case "steal": {
      const tgt = unitAt(tr, tc);
      if (!tgt || tgt.sword || tgt.player === a.player || hiddenFrom(tgt, a.player)) {
        addLog("窃取权柄：请选择一名可见的敌方英雄（不消耗次数）。");
        render();
        return;
      }
      const choices = copyableSkills(tgt);
      const ci = copyIdx == null ? -1 : (copyIdx | 0);
      if (ci < 0 || ci >= choices.length) {
        addLog("窃取权柄：请选择一个可复制的技能。");
        openStealPanel(tgt);
        return;
      }
      const chosen = JSON.parse(JSON.stringify(choices[ci]));
      if (!chosen.type) chosen.type = "passive";
      if (chosen.type === "passive") chosen.isPassiveCopied = true;
      a.copiedSkill = chosen;
      a.copiedUses = chosen.uses == null ? Infinity : chosen.uses;
      a.copiedFrom = {
        uid: tgt.uid, player: tgt.player, heroId: tgt.heroId,
        name: (heroDef(tgt.heroId) || {}).name || tgt.heroId,
        skillName: chosen.name,
        passive: chosen.type === "passive",
      };
      addLog("👑 " + label(a) + " 释放【窃取权柄】，从 " + label(tgt) + " 复制了【" + chosen.name + "】" +
        (chosen.type === "passive" ? "（被动）" : "（主动）") + "；双方次数独立，原英雄不受影响。");
      if (window.BFX) window.BFX.cast({ type: "steal", heroId: a.heroId, caster: { r, c }, target: { r: tr, c: tc } });
      fx.push({ r, c, text: "窃取", kind: "skill" });
      break;
    }

    case "soulsteal": {
      const foes = unitsOf(a.player === 1 ? 2 : 1).filter((v) => v && !v.sword);
      if (!foes.length) {
        addLog("窃魂：场上没有敌方英雄（不消耗次数）。");
        render();
        return;
      }
      addLog("👑 " + label(a) + " 释放【窃魂】：黑金封印扩散，对全体敌人施加定身与沉默，持续 1 个完整敌方回合。");
      let rootCount = 0, silenceCount = 0;
      const targets = [];
      for (const v of foes) {
        if (!findPos(v)) continue;
        const p = findPos(v);
        targets.push(p);
        const r1 = applyNegativeStatus(v, "root", { turns: 1, label: "窃魂·定身", ignoreSuperArmor: true, silent: true });
        const r2 = applyNegativeStatus(v, "silence", { turns: 1, label: "窃魂·沉默", ignoreSuperArmor: true, silent: true });
        if (r1.applied) rootCount++;
        if (r2.applied) silenceCount++;
        if (p) {
          fx.push({ r: p.r, c: p.c, text: "封印", kind: "skill" });
          if (window.BFX) {
            try {
              window.BFX.cast({ type: "soulsteal", heroId: a.heroId, caster: { r, c }, target: p });
              window.BFX.mark("impact", p.r, p.c, "#fbbf24", 10000);
            } catch (e) { /* ignore */ }
          }
        }
      }
      addLog("🔒 窃魂结算：定身 " + rootCount + " 名、沉默 " + silenceCount + " 名敌人。");
      if (window.BFX) window.BFX.cast({ type: "soulstealWave", heroId: a.heroId, caster: { r, c }, targets });
      break;
    }

    case "shield_self":
      a.shield += s.shield;
      addLog("🛡 " + label(a) + " 释放【" + s.name + "】，获得 " + s.shield + " 点护盾。");
      if (window.BFX) window.BFX.cast({ type: "shield_self", heroId: a.heroId, caster: { r, c }, amount: s.shield });
      fx.push({ r, c, text: "+" + s.shield, kind: "shield" });
      break;

    case "blink":
      if (board[tr][tc]) {
        addLog("瞬移落点被实体占据。");
        render();
        return;
      }
      if (window.BFX) window.BFX.cast({ type: "blink", heroId: a.heroId, caster: { r, c }, target: { r: tr, c: tc } });
      board[tr][tc] = a;
      board[r][c] = null;
      addLog(label(a) + " 释放【" + s.name + "】，瞬移到 (" + (tr + 1) + "," + (tc + 1) + ")。");
      break;

    case "crosstep": {
      if (!inBounds(tr, tc) || Math.abs(tr - r) + Math.abs(tc - c) !== 1 || board[tr][tc]) {
        addLog("狂徒：只能沿上 / 下 / 左 / 右位移到相邻空格。");
        render();
        return;
      }
      const [ddr, ddc] = [tr - r, tc - c];
      if (window.BFX) window.BFX.cast({ type: "crosstep", heroId: a.heroId, caster: { r, c }, from: { r, c }, to: { r: tr, c: tc } });
      setFace(a, ddr, ddc);
      board[tr][tc] = a;
      board[r][c] = null;
      addLog("🪓 " + label(a) + " 释放【" + s.name + "】，向" + dirName([ddr, ddc]) + "位移到 (" + (tr + 1) + "," + (tc + 1) + ")。");
      break;
    }

    case "riftslash": {
      const lr = skillSub.r, lc = skillSub.c;
      const target = unitAt(tr, tc);
      const anchor = addTimeAnchor(a, "rift", r, c);
      if (!anchor) {
        addLog("裂空斩：无法建立时空锚点。");
        render();
        return;
      }
      const stay = lr === r && lc === c;
      if (window.BFX) window.BFX.cast({ type: "riftslash", heroId: a.heroId, caster: { r, c }, target: { r: lr, c: lc }, from: { r, c }, to: { r: lr, c: lc }, stay });
      if (!stay) {
        board[lr][lc] = a;
        board[r][c] = null;
        if (lr !== r) setFace(a, lr > r ? 1 : -1, 0);
        else setFace(a, 0, lc > c ? 1 : -1);
      }
      const nominal = s.damage == null ? 1.5 : s.damage;
      // 先挂时停再结算伤害：西楚霸王等“受伤触发”的被动会进入时停延迟队列，
      // 不会在裂空斩的时停生效前提前反击。
      if (findPos(target)) applyTimeStop(target, a, s.name);
      const dealt = applyDamage(target, nominal, "skill", a);
      addLog("🌌 " + label(a) + " 释放【裂空斩】，" + (stay ? "原地劈击" : "在锚点九宫格内位移到 (" + (lr + 1) + "," + (lc + 1) + ")") + "，对 " + label(target) + " 造成 " + nominal + " 点伤害" + (dealt > 0 ? "（实际扣血 " + dealt + "）" : "（未造成生命伤害）") + "。");
      skillSub = null;
      break;
    }

    case "voidstep": {
      if (timeAnchorFor(a)) {
        addLog("破空：当前已有时空锚点，必须等待它回归后才能再次建立。");
        render();
        return;
      }
      if (!inBounds(tr, tc) || (tr === r && tc === c) || board[tr][tc]) {
        addLog("破空：请选择棋盘内一个未被占据的合法空格。");
        render();
        return;
      }
      const anchor = addTimeAnchor(a, "void", r, c);
      if (!anchor) {
        addLog("破空：无法建立时空锚点。");
        render();
        return;
      }
      if (window.BFX) window.BFX.cast({ type: "voidstep", heroId: a.heroId, caster: { r, c }, from: { r, c }, to: { r: tr, c: tc } });
      board[tr][tc] = a;
      board[r][c] = null;
      if (tr !== r || tc !== c) setFace(a, tr === r ? 0 : (tr > r ? 1 : -1), tc === c ? 0 : (tc > c ? 1 : -1));
      addLog("🌌 " + label(a) + " 释放【破空】，穿梭到 (" + (tr + 1) + "," + (tc + 1) + ")，将在下一回合开始时于当前位置引爆九宫格。");
      break;
    }

    case "dash": {
      const opt = dashOptions.find((o) => o.target && o.target.r === tr && o.target.c === tc);
      if (!opt) {
        // 目标选择错误 / 路径不合法：不消耗次数
        addLog("突进方向无效。");
        clearSelection();
        render();
        return;
      }
      const dashDmg = s.damage + attackerBonus(a); // 剑圣伤害 + 猛攻令/孤胆
      const fr = computeDash(a, r, c, opt.dir[0], opt.dir[1]); // 按实际路径重新判定
      if (window.BFX) window.BFX.cast({ type: "dash", heroId: a.heroId, caster: { r, c }, from: { r, c }, target: fr.hits.at(-1) || fr.dest, to: fr.dest || { r, c } });
      let hitCount = 0;
      for (const h of fr.hits) {
        const t = unitAt(h.r, h.c);
        if (t && !t.sword && t.player !== a.player) {
          applyDamage(t, dashDmg, "skill", a); // 阿修罗·剑圣的伤害（技能，不吃夹击加成）
          hitCount++;
        }
      }
      let pickedCount = 0;
      let moved = 0;
      if (fr.dest) {
        // 有落点：移动到最远可落点，并回收沿途剑刃
        const dest = fr.dest;
        moved = Math.abs(dest.r - r) + Math.abs(dest.c - c);
        const [ddr, ddc] = opt.dir;
        for (let k = 1; k <= moved; k++) {
          const rr = r + ddr * k;
          const cc = c + ddc * k;
          if (isSword(board[rr][cc]) && hasSwordPassive(a)) {
            a.swords = (a.swords || 0) + 1;
            board[rr][cc] = null;
            reactionFx("reclaim","asura",{r:rr,c:cc},dest);
            pickedCount++;
          }
        }
        board[dest.r][dest.c] = a;
        board[r][c] = null;
      }
      // 无落点（前方全是敌人）时，阿修罗原地发动，仅造成沿途伤害
      addLog(
        "🔱 " + label(a) + " 释放【" + s.name + "】，向" + dirName(opt.dir) +
        (moved ? "突进 " + moved + " 格" : "原地斩击") + "，剑刃命中 " + hitCount + " 次" +
        (pickedCount ? "，并回收了 " + pickedCount + " 把剑（携带 " + a.swords + " 把）" : "") + "。"
      );
      if (pickedCount && window.SFX) window.SFX.play("swordPickup", { hero: "asura" });
      break;
    }

    case "duanlang": {
      // 断浪：原地劈砍或前进一格，然后对九宫格范围内敌人各造成 1 点伤害
      const stay = tr === r && tc === c;
      if ((!stay && Math.abs(tr - r) + Math.abs(tc - c) !== 1) || (!stay && board[tr][tc])) {
        addLog("断浪的方向无效。");
        clearSelection();
        render();
        return;
      }
      const ddest = { r: tr, c: tc };
      if (window.BFX) window.BFX.cast({ type: "duanlang", heroId: a.heroId, caster: { r, c }, target: ddest });
      if (!stay) {
        board[ddest.r][ddest.c] = a;
        board[r][c] = null;
      }
      let dhit = 0;
      const dseen = new Set();
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const t = unitAt(ddest.r + dr, ddest.c + dc);
          if (t && !t.sword && t.player !== a.player && !dseen.has(t.uid)) {
            dseen.add(t.uid);
            applyDamage(t, s.damage + attackerBonus(a), "skill", a);
            dhit++;
          }
        }
      }
      addLog("🌊 " + label(a) + " 释放【" + s.name + "】，" + (stay ? "原地劈砍" : "前进到 (" + (ddest.r + 1) + "," + (ddest.c + 1) + ")") + "，九宫格命中 " + dhit + " 名敌人。");
      break;
    }

    case "metalpierce": {
      const fd = DIRS.find((d) => r + d[0] === tr && c + d[1] === tc);
      if (!fd) {
        addLog("金属穿刺：请点击上/下/左/右选择一个方向。");
        clearSelection();
        render();
        return;
      }
      const targets = metalPierceInfo(a, r, c, fd[0], fd[1]);
      if (!targets.length) {
        addLog("金属穿刺：该方向没有可命中的敌人（友军 / 障碍会阻挡）。");
        clearSelection();
        render();
        return;
      }
      addLog("⚙ " + label(a) + " 发动【金属穿刺】！");
      if (!payHpCost(a, s.costHp || 1, "金属穿刺")) {
        addLog("💥 金元素因生命代价倒下，金属穿刺中止，未造成伤害。");
        break;
      }
      if (window.BFX) window.BFX.cast({ type: "metalpierce", heroId: a.heroId, caster: { r, c }, dir: [fd[0], fd[1]], cells: targets.map((t) => [t.r, t.c]) });
      let hit = 0;
      for (const t of targets) {
        if (!findPos(t.unit)) continue;
        applyDamage(t.unit, s.damage, "skill", a);
        hit++;
      }
      addLog("⚙ 金属穿刺命中 " + hit + " 名敌方英雄，各造成 " + s.damage + " 点伤害。");
      break;
    }

    case "metalarmor": {
      addLog("⚙ " + label(a) + " 发动【金属装甲】！");
      if (!payHpCost(a, s.costHp || 1, "金属装甲")) {
        addLog("💥 金元素因生命代价倒下，金属装甲中止，未获得强化。");
        break;
      }
      a.metalBuff = true;
      addLog("🛡 金元素的下一次普通攻击已强化（伤害 +1，命中后定身目标 1 回合）。");
      if (window.BFX) window.BFX.cast({ type: "metalarmor", heroId: a.heroId, caster: { r, c } });
      break;
    }

    case "metaltide": {
      a.metalTide = 3;
      addLog("🛡 " + label(a) + " 发动【金属狂潮】：本回合及之后两个自身行动回合，受到的伤害减半。");
      if (window.BFX) window.BFX.cast({ type: "metaltide", heroId: a.heroId, caster: { r, c } });
      if (window.SFX) window.SFX.play("metalTide", { hero: "metal" });
      break;
    }

    case "meditate": {
      if (a.meditate) {
        addLog("金蝉已在禅坐中，无法重复开启。");
        render();
        return;
      }
      a.meditate = { turns: 3, dealt: 0, healed: 0, castTurn: turnSerial };
      addLog("🪷 " + label(a) + " 进入【禅坐】：持续 3 个自身行动回合，期间无敌、无法行动。");
      if (window.BFX) window.BFX.cast({ type: "meditate", heroId: a.heroId, caster: { r, c } });
      if (window.SFX) window.SFX.play("meditateEnter", { hero: "cicada" });
      break;
    }

    case "divinepalm": {
      const tgt = unitAt(tr, tc);
      if (!tgt || tgt.player === a.player) {
        addLog("神掌：请选择普通攻击范围内的敌方英雄。");
        clearSelection();
        render();
        return;
      }
      if (Math.abs(tr - r) + Math.abs(tc - c) !== 1) {
        addLog("神掌：只能对相邻敌人发动。");
        clearSelection();
        render();
        return;
      }
      const dr = Math.sign(tr - r), dc = Math.sign(tc - c);
      addLog("🖐 " + label(a) + " 发动【神掌】，击向 " + label(tgt) + "。");
      if (window.BFX) window.BFX.cast({ type: "divinepalm", heroId: a.heroId, caster: { r, c }, target: { r: tr, c: tc }, dir: [dr, dc] });
      applyDamage(tgt, s.damage, "skill", a);
      if (!findPos(tgt)) {
        addLog("💥 " + label(tgt) + " 被神掌击倒，未发生击退。");
        break;
      }
      const moved = pushUnitForward(tgt, dr, dc, s.push || 3);
      const np = findPos(tgt);
      if (moved > 0 && np) {
        if (window.BFX) window.BFX.move({ from: { r: tr, c: tc }, to: { r: np.r, c: np.c }, color: window.BFX.heroColor(tgt.heroId) });
        addLog("➡ " + label(tgt) + " 被击退 " + moved + " 格到 (" + (np.r + 1) + "," + (np.c + 1) + ")。");
      } else if (isFormImmune(tgt)) {
        addLog("🛡 " + label(tgt) + " 处于禅坐 / 鸦天狗，未被击退。");
      } else {
        addLog("🖐 " + label(tgt) + " 前方受阻，未被击退。");
      }
      break;
    }

    case "raikiri": {
      const dr = tr - r, dc = tc - c;
      if (!DIRS.some(([a1, b1]) => a1 === dr && b1 === dc)) {
        addLog("雷劈：请选择上 / 下 / 左 / 右一个方向。");
        render();
        return;
      }
      const info = raikiriDirInfo(a, r, c, dr, dc);
      if (!info) {
        addLog("雷劈：该方向没有可命中的敌人（不消耗次数与行动）。");
        render();
        return;
      }
      setFace(a, dr, dc);
      addLog("⚡ " + label(a) + " 发动【雷劈】，朝向【" + faceName(a) + "】。");
      if (window.BFX) window.BFX.cast({ type: "raikiri", heroId: a.heroId, caster: { r, c }, dir: [dr, dc], hits: info.hits.map((h) => ({ r: h.r, c: h.c, hitDmg: h.dmg })) });
      const rkBonus = attackerBonus(a);
      for (const hit of info.hits) {
        const t = unitAt(hit.r, hit.c);
        if (!t) continue;
        const nominal = hit.dmg + rkBonus;
        const dealt = applyDamage(t, nominal, "skill", a);
        addLog("⚡ 雷劈·" + (hit.dmg === 1 ? "第一格" : "第二格") + "：" + label(t) + " 受到 " + nominal +
          " 点雷电伤害" + (dealt > 0 ? "（实际扣血 " + dealt + "）" : "（护盾 / 闪避 / 减伤后未造成生命伤害）") + "。");
        fx.push({ r: hit.r, c: hit.c, text: "雷劈 -" + hit.dmg, kind: "skill" });
      }
      break;
    }

    case "thunderblade": {
      const tbStage = a.rbStage || 0;
      if (tbStage === 0) {
        if (!(skillSub && skillSub.kind === "rb-step1")) {
          addLog("雷鸣刀·第一段：请先选择十字位移落点。");
          render();
          return;
        }
        const mr = skillSub.r, mc = skillSub.c;
        const stay = !!skillSub.stay || (mr === r && mc === c);
        const [ddr, ddc] = skillSub.dir;
        const t = unitAt(tr, tc);
        if (!t || t.player === a.player || hiddenFrom(t, a.player) || Math.abs(tr - mr) + Math.abs(tc - mc) !== 1) {
          addLog("雷鸣刀·第一段：攻击目标不合法，请重新选择（不消耗行动）。");
          render();
          return; // 保留位移选择，可改选其它相邻敌人
        }
        if (!stay && (!inBounds(mr, mc) || board[mr][mc])) {
          addLog("雷鸣刀·第一段：位移落点已不可用（不消耗行动）。");
          skillSub = null;
          computeSkillTargets();
          render();
          return;
        }
        if (!stay) {
          if (window.BFX) window.BFX.move({ from: { r, c }, to: { r: mr, c: mc }, color: window.BFX.heroColor(a.heroId), dash: true });
          board[mr][mc] = a;
          board[r][c] = null;
          setFace(a, ddr, ddc);
        }
        a.rbDir = stay ? faceDir(a).slice() : [ddr, ddc];
        addLog(stay
          ? "⚡ " + label(a) + " 发动【雷鸣刀·第一段·原地雷斩】，留在 (" + (mr + 1) + "," + (mc + 1) + ")，朝向【" + faceName(a) + "】。"
          : "⚡ " + label(a) + " 发动【雷鸣刀·第一段·十字突进·雷斩】，十字位移到 (" + (mr + 1) + "," + (mc + 1) + ")，朝向【" + faceName(a) + "】。");
        if (window.BFX) window.BFX.cast({ type: "thunderblade", heroId: a.heroId, stage: 1, caster: { r: mr, c: mc }, from: { r, c }, target: { r: tr, c: tc }, dir: a.rbDir, stay });
        const nominal = s.damage + attackerBonus(a);
        const dealt = applyDamage(t, nominal, "skill", a);
        addLog("🗡 雷斩：" + label(t) + " 受到 " + nominal + " 点伤害" +
          (dealt > 0 ? "（实际扣血 " + dealt + "）" : "（护盾 / 闪避 / 减伤后未造成生命伤害）") + "。");
        a.rbStage = 1;
        skillSub = null;
        addLog("🔪 雷鸣刀·第一段完成，【第二段·火遁反斩】已就绪（可跨回合继续）。");
        break; // 尾部消耗整套次数 1 次 + 本段 1 个行动
      }

      if (tbStage === 1) {
        const dr = tr - r, dc = tc - c;
        if (!DIRS.some(([a1, b1]) => a1 === dr && b1 === dc)) {
          addLog("雷鸣刀·第二段：请在上 / 下 / 左 / 右普攻范围内选择插刀位置。");
          render();
          return;
        }
        const br = tr, bc = tc;
        const bcell = board[br][bc];
        if (!inBounds(br, bc) || isPillar(bcell) || isSword(bcell)) {
          addLog("雷鸣刀·第二段：插刀位置不能是石柱 / 剑刃 / 棋盘外（不消耗行动）。");
          render();
          return;
        }
        // 先插刀
        a.rbBlade = { r: br, c: bc };
        setFace(a, dr, dc);
        a.rbDir = [dr, dc];
        addLog("🔪 " + label(a) + " 在普攻范围内的 (" + (br + 1) + "," + (bc + 1) + ") 插下【雷刀】（不占格、不阻挡）。");
        // 再向反方向后撤一格（被阻挡则留在原地）
        const sr = r - dr, sc = c - dc;
        let backstep = false;
        if (inBounds(sr, sc) && !board[sr][sc]) {
          board[sr][sc] = a;
          board[r][c] = null;
          backstep = true;
        }
        const nowR = backstep ? sr : r, nowC = backstep ? sc : c;
        if (window.BFX) window.BFX.cast({ type: "thunderblade", heroId: a.heroId, stage: 2, caster: { r: nowR, c: nowC }, from: { r, c }, dir: [dr, dc], blade: { r: br, c: bc } });
        addLog(backstep ? "💨 鹰佐向反方向后撤一格到 (" + (sr + 1) + "," + (sc + 1) + ")。" : "💨 后撤方向被阻挡，鹰佐留在原地。");
        // 最后对雷刀所在格吐火
        const ft = unitAt(br, bc);
        if (ft && ft.player !== a.player) {
          const fdmg = (s.fire || 1) + attackerBonus(a);
          const dealt = applyDamage(ft, fdmg, "skill", a);
          addLog("🔥 鹰佐对雷刀所在格吐火：" + label(ft) + " 受到 " + fdmg + " 点火焰伤害" +
            (dealt > 0 ? "（实际扣血 " + dealt + "）" : "（未造成生命伤害）") + "。");
        } else {
          addLog("🔥 吐火：雷刀所在格没有敌方英雄，未造成伤害。");
        }
        a.rbStage = 2;
        addLog("🔪 雷鸣刀·第二段完成，【第三段·雷遁·终结】已就绪（可跨回合继续）。");
        break; // 尾部只消耗本段 1 个行动，不重复扣次数
      }

      if (tbStage === 2) {
        const dr = tr - r, dc = tc - c;
        if (!inBounds(tr, tc) || board[tr][tc] || Math.abs(dr) > 1 || Math.abs(dc) > 1 || (dr === 0 && dc === 0)) {
          addLog("雷鸣刀·第三段：请选择九宫格内的其他合法空格（不消耗行动）。");
          render();
          return;
        }
        const blade = a.rbBlade ? { r: a.rbBlade.r, c: a.rbBlade.c } : null;
        if (window.BFX) window.BFX.move({ from: { r, c }, to: { r: tr, c: tc }, color: window.BFX.heroColor(a.heroId), dash: true });
        board[tr][tc] = a;
        board[r][c] = null;
        addLog("🌩 " + label(a) + " 发动【雷鸣刀·第三段·雷遁·终结】，瞬移到 (" + (tr + 1) + "," + (tc + 1) + ")。");
        let hitCount = 0;
        if (blade) {
          const line = tbLineCells({ r: tr, c: tc }, blade);
          if (line) {
            addLog("⚡ 雷刀与鹰佐形成直线，雷击路径：" + line.map((p) => "(" + (p.r + 1) + "," + (p.c + 1) + ")").join(" → ") + "。");
            const struck = new Set();
            for (const p of line) {
              if (p.r === tr && p.c === tc) continue;
              const cell = unitAt(p.r,p.c) || board[p.r][p.c];
              if (struck.has(cell)) continue;
              struck.add(cell);
              if (isPillar(cell)) { addLog("🧱 路径被石柱阻挡，雷击在石柱前停止。"); break; }
              if (!isUnit(cell) || cell.player === a.player) continue;
              const ldmg = (s.line || 1) + attackerBonus(a);
              const dealt = applyDamage(cell, ldmg, "skill", a);
              hitCount++;
              addLog("⚡ 直线雷击：" + label(cell) + " 受到 " + ldmg + " 点雷电伤害" +
                (dealt > 0 ? "（实际扣血 " + dealt + "）" : "（未造成生命伤害）") + "。");
            }
            if (!hitCount) addLog("⚡ 直线雷击：路径上没有敌方英雄。");
          } else {
            addLog("⚡ 雷刀与鹰佐未处于同一行 / 列 / 对角线，未形成直线雷击。");
          }
        }
        if (window.BFX) window.BFX.cast({ type: "thunderblade", heroId: a.heroId, stage: 3, caster: { r: tr, c: tc }, from: { r, c }, blade: blade, hits: hitCount });
        resetThunderblade(a);
        addLog("🔚 雷鸣刀·第三段完成，整套连招结束（雷刀已移除）。");
        break; // 尾部不重复扣次数
      }
      break;
    }

    case "qiankun": {
      const targets = qiankunTargets(a);
      if (!targets.length) {
        addLog("逆转乾坤：5×5 范围内没有敌方英雄。");
        clearSelection();
        render();
        return;
      }
      const yp = findPos(a);
      if (!yp) { clearSelection(); render(); return; }
      // 释放瞬间的占位快照：所有牵引落点都按此快照判断，后移动不会改变后续合法性
      const occupied = new Set();
      for (let rr = 0; rr < SIZE; rr++) for (let cc = 0; cc < SIZE; cc++) if (board[rr][cc]) occupied.add(rr + "_" + cc);
      const list = [];
      for (const v of targets) {
        const from = findPos(v);
        if (!from) continue;
        list.push({ v, from, outer: Math.max(Math.abs(from.r - yp.r), Math.abs(from.c - yp.c)) === 2 });
      }
      list.sort((A, B) => (Math.abs(A.from.r - yp.r) + Math.abs(A.from.c - yp.c)) - (Math.abs(B.from.r - yp.r) + Math.abs(B.from.c - yp.c)) || A.from.r - B.from.r || A.from.c - B.from.c);
      const reserved = new Set();
      const plans = [];
      for (const it of list) {
        const to = qiankunPullDest(a, it.from, occupied, reserved);
        if (to) reserved.add(to.r + "_" + to.c);
        plans.push(Object.assign({}, it, { to }));
      }
      const cells5 = [];
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
        if (dr === 0 && dc === 0) continue;
        const rr = yp.r + dr, cc = yp.c + dc;
        if (inBounds(rr, cc)) cells5.push([rr, cc]);
      }
      addLog("👁 杨戬发动【逆转乾坤】：5×5 范围内锁定 " + plans.length + " 名敌人。");
      if (window.BFX) {
        try {
          window.BFX.cast({ type: "qiankun", heroId: "yangjian", caster: yp, targets: plans.map((p) => p.from), cells: cells5 });
        } catch (e) { /* 表现层失败不影响结算 */ }
      }
      // 先执行所有牵引（基于释放时快照）
      for (const p of plans) {
        if (!p.to) continue;
        if (!findPos(p.v)) continue;
        if (board[p.to.r][p.to.c]) continue;
        if (isTitan(p.v)) {
          if (!canTitanFit(p.v, p.to.r, p.to.c, false)) continue;
          placeTitanFootprint(p.v, p.to.r, p.to.c);
        } else {
          board[p.to.r][p.to.c] = p.v;
          board[p.from.r][p.from.c] = null;
        }
        addLog("🌀 逆转乾坤·牵引：" + label(p.v) + " 被拉近到 (" + (p.to.r + 1) + "," + (p.to.c + 1) + ")。");
        if (window.BFX) {
          try { window.BFX.grab({ from: p.from, to: p.to, color: "#fbbf24" }); } catch (e) { /* ignore */ }
        }
      }
      // 再结算伤害，并累加实际造成的生命伤害
      let totalDealt = 0;
      for (const p of plans) {
        if (!findPos(p.v)) continue;
        const dealt = applyDamage(p.v, s.damage, "skill", a);
        totalDealt += dealt;
        addLog("💥 逆转乾坤：" + label(p.v) + " 受到 " + s.damage + " 点伤害" +
          (dealt > 0 ? "（实际扣血 " + dealt + "）" : "（护盾 / 闪避 / 减伤后未造成生命伤害）") + "。");
      }
      if (totalDealt > 0) addTimedShield(a, totalDealt, s.shieldTurns || 2, "逆转乾坤护盾");
      else addLog("🛡 逆转乾坤未造成实际生命伤害，未获得护盾。");
      // 最后施加外围眩晕（按释放时是否处于最外圈判断）
      for (const p of plans) {
        if (!p.outer || !findPos(p.v)) continue;
        const res = applyNegativeStatus(p.v, "stun", { damage: 0, turns: s.stun || 1, label: "逆转乾坤·眩晕" });
        if (res.applied) {
          addLog("💫 逆转乾坤·外围眩晕：" + label(p.v) + " 被眩晕 " + (s.stun || 1) + " 回合。");
          const vp = findPos(p.v);
          if (vp && window.BFX) {
            try { window.BFX.mark("shock", vp.r, vp.c, "#fbbf24", 9000); window.BFX.cast({ type: "stun", heroId: p.v.heroId, caster: vp }); } catch (e) { /* ignore */ }
          }
        } else {
          addLog("🛡 " + label(p.v) + " 抵抗了逆转乾坤的眩晕。");
        }
      }
      break;
    }

    case "susano_dash": {
      const dr = tr - r, dc = tc - c;
      if (Math.abs(dr) !== 2 || Math.abs(dc) !== 2 || !SUSANO_DIAG.some(([a1, b1]) => a1 === Math.sign(dr) && b1 === Math.sign(dc))) {
        addLog("雷刀：请选择左上 / 右上 / 左下 / 右下斜向第二格。");
        render();
        return;
      }
      const plan = susanoDashPlan(a, r, c, Math.sign(dr), Math.sign(dc));
      if (!plan) {
        addLog("雷刀：第二格不是合法空格，或路径被石柱 / 剑刃 / 边界阻挡（不消耗次数）。");
        render();
        return;
      }
      if (window.BFX) window.BFX.cast({ type: "susano_dash", heroId: a.heroId, caster: { r, c }, from: { r, c }, target: plan.target ? { r: plan.first.r, c: plan.first.c } : null, to: plan.second, dir: [Math.sign(dr), Math.sign(dc)] });
      if (plan.target) {
        const dealt = applyDamage(plan.target, s.damage + attackerBonus(a), "skill", a);
        addLog("⚡ 雷刀路径：" + label(plan.target) + " 受到 " + (s.damage + attackerBonus(a)) + " 点雷电伤害" +
          (dealt > 0 ? "（实际扣血 " + dealt + "）" : "（未造成生命伤害）") + "。");
      } else {
        addLog("⚡ 雷刀路径第一格没有敌人。");
      }
      board[plan.second.r][plan.second.c] = a;
      board[r][c] = null;
      addLog("🌀 " + label(a) + " 使用【雷刀】斜向闪现到 (" + (plan.second.r + 1) + "," + (plan.second.c + 1) + ")（不消耗行动）。");
      break;
    }

    case "susano_pull": {
      const dr = tr - r, dc = tc - c;
      const t = unitAt(tr, tc);
      if (!t || t.player === a.player || hiddenFrom(t, a.player) || Math.abs(dr) + Math.abs(dc) !== 1) {
        addLog("雷鸣：请选择上 / 下 / 左 / 右相邻的敌方英雄。");
        render();
        return;
      }
      const plan = susanoPullPlan(a, r, c, dr, dc);
      if (!plan) {
        addLog("雷鸣：请选择合法相邻敌人。");
        render();
        return;
      }
      addLog("⚡ " + label(a) + " 发动【雷鸣】，雷电抓取 " + label(t) + "。");
      if (window.BFX) window.BFX.cast({ type: "susano_pull", heroId: a.heroId, caster: { r, c }, target: { r: tr, c: tc }, landing: plan.landing });
      const dealt = applyDamage(t, s.damage + attackerBonus(a), "skill", a);
      addLog("⚡ 雷鸣：" + label(t) + " 受到 " + (s.damage + attackerBonus(a)) + " 点雷电伤害" +
        (dealt > 0 ? "（实际扣血 " + dealt + "）" : "（未造成生命伤害）") + "。");
      if (findPos(t)) {
        if (isFormImmune(t)) {
          addLog("🛡 " + label(t) + " 处于无敌形态，未被拉动。");
        } else if (hasSuperArmor(t)) {
          addLog("🛡 霸体：" + label(t) + " 抵抗了雷鸣的抓取，未被拉动（伤害已结算）。");
        } else if (!plan.landing || board[plan.landing.r][plan.landing.c]) {
          addLog("⚡ 雷鸣：目标身后受阻，仅结算伤害，停留原位。");
        } else if (isTitan(t) && !canTitanFit(t, plan.landing.r, plan.landing.c, false)) {
          addLog("🛡 " + label(t) + " 的 2×2 体型无法被完全拉入该格，停留原位。");
        } else {
          relocateUnitOnBoard(t, plan.landing.r, plan.landing.c);
          if (window.BFX) window.BFX.move({ from: { r: tr, c: tc }, to: plan.landing, color: window.BFX.heroColor(t.heroId) });
          addLog("➡ " + label(t) + " 被拉到 (" + (plan.landing.r + 1) + "," + (plan.landing.c + 1) + ")。");
        }
      } else {
        addLog("💥 " + label(t) + " 被雷鸣击倒，不再移动。");
      }
      break;
    }

    case "susano_arrow": {
      const dr = tr - r, dc = tc - c;
      if (!DIRS.some(([a1, b1]) => a1 === dr && b1 === dc)) {
        addLog("须佐箭：请选择上 / 下 / 左 / 右方向。");
        render();
        return;
      }
      const plan = susanoArrowPlan(a, r, c, dr, dc);
      if (!plan) {
        addLog("须佐箭：前方第二格不合法或被石柱 / 剑刃 / 英雄阻挡（不消耗次数与行动）。");
        render();
        return;
      }
      setFace(a, dr, dc);
      addLog("🏹 " + label(a) + " 化身为须佐形态，向【" + faceName(a) + "】射出【须佐箭】。");
      if (window.BFX) window.BFX.cast({ type: "susano_arrow", heroId: a.heroId, caster: { r, c }, dir: [dr, dc], first: plan.first, second: plan.second, mode: plan.mode });
      const center = plan.second;
      if (plan.mode === "blocked") addLog("🏹 须佐箭：目标无法被牵引，仍正常引爆。");
      if (plan.mode === "pull" && findPos(plan.target)) {
        if (isFormImmune(plan.target)) {
          addLog("🛡 " + label(plan.target) + " 处于无敌形态，未被牵引。");
        } else if (hasSuperArmor(plan.target)) {
          addLog("🛡 霸体：" + label(plan.target) + " 抵抗了牵引，停留在第一格。");
        } else if (isTitan(plan.target) && !canTitanFit(plan.target, center.r, center.c, false)) {
          addLog("🛡 " + label(plan.target) + " 的 2×2 体型无法被完全拉入该格，停留原位。");
        } else {
          relocateUnitOnBoard(plan.target, center.r, center.c);
          if (window.BFX) window.BFX.move({ from: plan.first, to: center, color: window.BFX.heroColor(plan.target.heroId) });
          addLog("⚡ 须佐箭牵引：" + label(plan.target) + " 被拉到第二格 (" + (center.r + 1) + "," + (center.c + 1) + ")。");
        }
      }
      // 3×3 爆炸
      const victims = [...new Set(cellsAround3(center.r, center.c)
        .map(([rr, cc]) => unitAt(rr, cc))
        .filter((v) => isUnit(v) && v !== a && v.player !== a.player))];
      victims.sort((x, y) => { const px = findPos(x), py = findPos(y); return (px.r - py.r) || (px.c - py.c); });
      let hit = 0;
      for (const v of victims) {
        if (!findPos(v)) continue;
        const dmg = s.damage + attackerBonus(a);
        const dealt = applyDamage(v, dmg, "skill", a);
        hit++;
        addLog("💥 须佐箭爆炸：" + label(v) + " 受到 " + dmg + " 点伤害" +
          (dealt > 0 ? "（实际扣血 " + dealt + "）" : "（未造成生命伤害）") + "。");
      }
      addLog("💥 须佐箭在 (" + (center.r + 1) + "," + (center.c + 1) + ") 引爆九宫格，命中 " + hit + " 名敌人。");
      // 黑炎：中心格 + 上下左右
      const flames = [];
      if (addBlackFlameAt(center.r, center.c, a.player)) flames.push([center.r, center.c]);
      for (const [ddr, ddc] of DIRS) {
        const rr = center.r + ddr, cc = center.c + ddc;
        if (addBlackFlameAt(rr, cc, a.player)) flames.push([rr, cc]);
      }
      if (flames.length) {
        addLog("🔥 黑炎在 " + flames.map(([rr, cc]) => "(" + (rr + 1) + "," + (cc + 1) + ")").join("、") + " 生成（持续 3 个完整回合）。");
        if (window.BFX) window.BFX.cast({ type: "blackflame", heroId: a.heroId, mode: "rise", cells: flames });
        if (window.SFX) window.SFX.play("blackflameRise", { hero: "susanoo" });
      }
      break;
    }

    case "susano_crow": {
      const dr = tr - r, dc = tc - c;
      if (!DIRS.some(([a1, b1]) => a1 === dr && b1 === dc) || !inBounds(tr, tc)) {
        addLog("鸦天狗：请选择上 / 下 / 左 / 右方向（正前方一格须在棋盘内）。");
        render();
        return;
      }
      setFace(a, dr, dc);
      const area = cellsAround3(tr, tc);
      addLog("🪶 " + label(a) + " 发动【鸦天狗】，前方九宫格爆发冲击。");
      if (window.BFX) window.BFX.cast({ type: "susano_crow", heroId: a.heroId, caster: { r, c }, center: { r: tr, c: tc }, dir: [dr, dc] });
      let hit = 0;
      const victims = areaUnits(area).filter((v) => v && v !== a && v.player !== a.player);
      victims.sort((x, y) => { const px = findPos(x), py = findPos(y); return (px.r - py.r) || (px.c - py.c); });
      for (const v of victims) {
        if (!findPos(v)) continue;
        const dmg = s.damage + attackerBonus(a);
        const dealt = applyDamage(v, dmg, "skill", a);
        hit++;
        addLog("💥 鸦天狗冲击：" + label(v) + " 受到 " + dmg + " 点伤害" +
          (dealt > 0 ? "（实际扣血 " + dealt + "）" : "（未造成生命伤害）") + "。");
      }
      a.crowForm = { turns: CROW_FORM_TURNS, dir: [dr, dc], castTurn: turnSerial };
      addLog("🪶 " + label(a) + " 进入【鸦天狗】形态：无敌、无法行动，持续 3 个自身行动回合；命中 " + hit + " 名敌人。");
      if (window.SFX) window.SFX.play("crowEnter", { hero: "susanoo" });
      break;
    }

    case "stealth": {
      if (!stealthRangeOk(tr - r, tc - c)) {
        addLog("潜行：落点必须在自身九宫格或上下左右 2 格内。");
        clearSelection();
        render();
        return;
      }
      if (!(tr === r && tc === c) && board[tr][tc]) {
        addLog("潜行：落点必须是空格。");
        clearSelection();
        render();
        return;
      }
      if (!(tr === r && tc === c)) {
        if (window.BFX) window.BFX.cast({ type: "stealth", heroId: a.heroId, caster: { r, c }, target: { r: tr, c: tc }, from: { r, c } });
        board[tr][tc] = a;
        board[r][c] = null;
      } else if (window.BFX) {
        window.BFX.cast({ type: "stealth", heroId: a.heroId, caster: { r, c }, target: { r, c } });
      }
      a.stealth = { turns: RAVEN_STEALTH_TURNS, fresh: true, startTurn: turnSerial, reason: "", broken: false };
      a.ravenBuff = true;
      a.ravenDouble = true;
      a.ravenDoubleUsed = false;
      addLog("🌑 " + label(a) + " 使用【潜行】，进入隐身（" + RAVEN_STEALTH_TURNS + " 个完整回合），并获得【影袭强化】与一次【潜行双动】。");
      if (window.SFX) window.SFX.play("stealthEnter", { hero: "raven" });
      break;
    }

    case "mistdash": {
      const fd = DIRS.find((d) => r + d[0] === tr && c + d[1] === tc);
      if (!fd) {
        addLog("雾冲：请点击上/下/左/右选择一个突进方向。");
        clearSelection();
        render();
        return;
      }
      const o = mistDashPath(a, r, c, fd[0], fd[1], s.range || 3);
      if (!o.dest) {
        addLog("雾冲：该方向无法突进（第一格被石柱/边界阻挡）。");
        clearSelection();
        render();
        return;
      }
      if (window.BFX) window.BFX.cast({ type: "mistdash", heroId: a.heroId, caster: { r, c }, from: { r, c }, to: o.dest, path: o.path, dir: [fd[0], fd[1]] });
      // 路径伤害：每个敌人最多一次 0.5
      const seen = new Set();
      let hit = 0;
      for (const [rr, cc] of o.path) {
        const t = unitAt(rr, cc);
        if (!t || t.player === a.player || seen.has(t.uid)) continue;
        seen.add(t.uid);
        const dealt = applyDamage(t, s.damage + attackerBonus(a), "skill", a);
        if (dealt > 0) hit++;
      }
      // 位移到最远合法空格
      board[o.dest.r][o.dest.c] = a;
      board[r][c] = null;
      // 实际经过的路径格生成毒雾（持续 3 回合）
      const mistCells = [];
      for (const [rr, cc] of o.path) if (addMistAt(rr, cc, a.player)) mistCells.push([rr, cc]);
      if (window.BFX && mistCells.length) window.BFX.mist(mistCells, "rise");
      if (window.SFX) window.SFX.play("mist", { hero: "raven" });
      // 毒雾生成瞬间：站在雾格上的敌人立即受到 0.5（己方单位免疫）
      if (mistCells.length) mistBurst(mistCells, a.player);
      addLog("🌫 " + label(a) + " 使用【雾冲】，突进到 (" + (o.dest.r + 1) + "," + (o.dest.c + 1) + ")，路径命中 " + hit + " 名敌人，留下 " + o.path.length + " 格毒雾。");
      break;
    }

    case "shadowfang": {
      const tgt = unitAt(tr, tc);
      if (!tgt || tgt.sword || tgt.player === a.player) {
        addLog("影牙：请选择普通攻击范围内的敌方英雄。");
        clearSelection();
        render();
        return;
      }
      if (Math.abs(tr - r) + Math.abs(tc - c) !== 1) {
        addLog("影牙：只能对相邻敌人发动。");
        clearSelection();
        render();
        return;
      }
      const buff = a.ravenBuff ? 1 : 0;
      const dmg = s.damage + attackerBonus(a) + buff;
      addLog("🖤 " + label(a) + " 发动【影牙】！" + (buff ? "（影袭强化 +1）" : ""));
      // 先扣次数：确保击杀刷新不被尾部扣次数覆盖
      consumedHere = true;
      {
        const cur = skillUsesLeft(a, activeSkillIdx);
        if (cur !== Infinity) setSkillUsesLeft(a, activeSkillIdx, cur - 1);
      }
      if (window.BFX) window.BFX.cast({ type: "shadowfang", heroId: a.heroId, caster: { r, c }, target: { r: tr, c: tc } });
      applyDamage(tgt, dmg, "skill", a);
      if (!findPos(tgt)) {
        if (skillUsesLeft(a, activeSkillIdx) < 1) setSkillUsesLeft(a, activeSkillIdx, 1);
        addLog("🗡 影牙击败目标，技能次数已刷新！");
        if (window.BFX) window.BFX.cast({ type: "refresh", heroId: a.heroId, caster: { r, c } });
        if (window.SFX) window.SFX.play("refresh", { hero: "raven" });
      }
      consumeRavenAttackState(a);
      break;
    }

    case "push": {
      const baseR = skillSub && skillSub.kind === "push-step" ? skillSub.r : r;
      const baseC = skillSub && skillSub.kind === "push-step" ? skillSub.c : c;
      const tgt = unitAt(tr, tc);
      if (!tgt || tgt.sword || tgt.player === a.player) {
        addLog("推山：请选择正前方 2 格内的敌方英雄。");
        render();
        return;
      }
      const dr = Math.sign(tr - baseR), dc = Math.sign(tc - baseC);
      const dist = Math.abs(tr - baseR) + Math.abs(tc - baseC);
      if ((dr !== 0 && dc !== 0) || dist < 1 || dist > 2) {
        addLog("推山：目标必须在正前方 1–2 格内。");
        render();
        return;
      }
      const info = pushDirInfo(a, baseR, baseC, dr, dc);
      if (!info || info.unit !== tgt) {
        addLog("推山：只能推击正前方 2 格内的第一个敌人（友军或障碍会挡住路径）。");
        render();
        return;
      }
      // 先完成十字位移，再推山
      if (baseR !== r || baseC !== c) {
        if (window.BFX) window.BFX.move({ from: { r, c }, to: { r: baseR, c: baseC }, color: window.BFX.heroColor(a.heroId) });
        board[baseR][baseC] = a;
        board[r][c] = null;
        addLog("⛰ " + label(a) + " 踏步到 (" + (baseR + 1) + "," + (baseC + 1) + ")。");
      }
      addLog("⛰ " + label(a) + " 发动【推山】，向" + dirName([dr, dc]) + "推击 " + label(tgt) + "。");
      if (window.BFX) {
        window.BFX.cast({ type: "push", heroId: a.heroId, caster: { r: baseR, c: baseC }, target: { r: info.r, c: info.c }, dir: [dr, dc] });
      }
      const pushDmg = s.damage + attackerBonus(a);
      applyDamage(tgt, pushDmg, "skill", a);
      if (!findPos(tgt)) {
        addLog("💥 " + label(tgt) + " 被推山击倒，未发生推动与石柱。");
        break;
      }
      const pushed = Math.max(0, 2 - info.dist); // 目标最终停在离自己 2 格处
      const moved = pushUnitForward(tgt, dr, dc, pushed);
      const np = findPos(tgt);
      if (moved > 0 && np) {
        if (window.BFX) window.BFX.move({ from: { r: info.r, c: info.c }, to: { r: np.r, c: np.c }, color: window.BFX.heroColor(tgt.heroId) });
        addLog("➡ " + label(tgt) + " 被推击到 (" + (np.r + 1) + "," + (np.c + 1) + ")，距山丘之王 2 格。");
      } else if (info.dist === 2) {
        addLog("⛰ " + label(tgt) + " 已在正前方第二格，未再推动。");
      } else {
        addLog("⛰ " + label(tgt) + " 前方受阻，停留在原地。");
      }
      if (np) {
        const made = createPillarsAround(np.r, np.c, a.player);
        for (const sq of made.squeezed) {
          addLog("↔ 石柱将 " + label(sq.unit) + " 挤开到 (" + (sq.to.r + 1) + "," + (sq.to.c + 1) + ")。");
        }
        if (made.cells.length) {
          addLog("🪨 石柱升起，封锁了 " + label(tgt) + " 四周（" + made.cells.length + " 根）。");
          if (window.BFX) window.BFX.pillars(made.cells, "rise");
          if (window.SFX) window.SFX.play("pillarRise");
        }
      }
      break;
    }

    case "charge": {
      const tgt = unitAt(tr, tc);
      if (!tgt || tgt.sword || tgt.player === a.player) {
        addLog("所向披靡：请选择普通攻击范围内的敌方目标。");
        render();
        return;
      }
      const dr = tr - r, dc = tc - c;
      if (Math.abs(dr) + Math.abs(dc) !== 1) {
        addLog("所向披靡：只能对相邻（普通攻击范围）的敌人释放。");
        render();
        return;
      }
      const dirTxt = dr === -1 ? "上" : dr === 1 ? "下" : dc === -1 ? "左" : "右";
      addLog("🌺 " + label(a) + " 发动【" + s.name + "】，向" + dirTxt + "冲锋，目标 " + label(tgt) + "。");
      if (window.BFX) {
        window.BFX.cast({
          type: "charge", heroId: a.heroId,
          caster: { r, c }, target: { r: tr, c: tc }, dir: [dr, dc],
          distance: Math.max(0, Math.abs(tr - r) + Math.abs(tc - c)),
        });
      }
      const before = findPos(tgt);
      const cdmg = s.damage + attackerBonus(a);
      applyDamage(tgt, cdmg, "skill", a); // 统一伤害结算（护盾 / 闪避 / 锁血 / 阵亡）
      if (!findPos(tgt)) {
        addLog("💥 " + label(tgt) + " 被冲锋击倒，未发生击退与眩晕。");
        break;
      }
      const res = chargeKnockback(tgt, dr, dc);
      // 路径上的英雄被侧向推开：先移动，再按实际位置结算伤害
      for (const p of res.pushed) {
        if (window.BFX) window.BFX.knockback({ from: p.from, to: p.to, color: window.BFX.heroColor(p.unit.heroId) });
        if (window.SFX) window.SFX.play("knockback", { hero: p.unit.heroId });
        addLog("↔ " + label(p.unit) + " 被向侧方推开到 (" + (p.to.r + 1) + "," + (p.to.c + 1) + ")，受到 " + cdmg + " 点伤害。");
        applyDamage(p.unit, cdmg, "skill", a);
      }
      const np = findPos(tgt);
      if (res.moved > 0 && np) {
        addLog("➡ " + label(tgt) + " 被击退 " + res.moved + " 格到 (" + (np.r + 1) + "," + (np.c + 1) + ")。");
        if (window.BFX && before) window.BFX.knockback({ from: before, to: np, color: window.BFX.heroColor(tgt.heroId) });
      }
      if (res.stun && findPos(tgt)) {
        const st = applyNegativeStatus(tgt, "stun", { damage: 0, turns: 2, label: "眩晕", silent: true });
        if (st.applied) {
          if (window.BFX) window.BFX.cast({ type: "stun", heroId: a.heroId, caster: np || { r: tr, c: tc }, target: np || { r: tr, c: tc } });
          if (window.SFX) window.SFX.play("stun", { hero: a.heroId });
          addLog("💫 " + label(tgt) + " 撞上阻挡，被眩晕 2 个自身行动回合。");
        } else {
          addLog("🛡 " + label(tgt) + " 抵抗了眩晕。");
        }
      }
      break;
    }

    case "shuidiao": {
      if ((a.sdStage || 0) === 1) {
        // 第二段：突进 2 格，擒拿沿途第一个敌人（按实际路径重新判定）
        const opt2 = dashOptions.find((o) => o.stage === 2 && o.target && o.target.r === tr && o.target.c === tc);
        if (!opt2) { addLog("突进方向无效。"); clearSelection(); render(); return; }
        const fr = computeDashPath(a, r, c, opt2.dir[0], opt2.dir[1], 2);
        if (window.BFX) window.BFX.cast({ type: "shuidiao", heroId: a.heroId, caster: { r, c }, from: { r, c }, to: fr.dest || { r, c }, stage: 1 });
        let grabbed = null;
        for (const h of fr.hits) {
          const t = unitAt(h.r, h.c);
          if (t && !t.sword && t.player !== a.player) { grabbed = t; break; }
        }
        if (fr.dest) { board[fr.dest.r][fr.dest.c] = a; board[r][c] = null; }
        if (grabbed) {
          const gres = applyNegativeStatus(grabbed, "grab", { damage: 0, turns: 1, endDamage: s.grabDamage || 2, label: "擒拿", source: "水调歌头", from: { r, c } });
          addLog("🌊 " + label(a) + " 水调歌头·第二段：擒拿 " + label(grabbed) +
            (gres.applied ? "（其下回合不能使用技能；结束时受 " + (s.grabDamage || 2) + " 点伤害）" : "——被霸体抵抗") + "。");
        } else {
          addLog("🌊 " + label(a) + " 水调歌头·第二段：路径上没有敌人，未擒拿。");
        }
        a.sdStage = 0; // 组合结束
        break;
      } else {
        // 第一段第 2 步：先位移到 skillSub 记录的落点，再突进 3 格（按实际路径重新判定）
        const opt1 = dashOptions.find((o) => o.stage === 1 && o.target && o.target.r === tr && o.target.c === tc);
        if (!opt1) { addLog("突进方向无效。"); skillSub = null; clearSelection(); render(); return; }
        const rp = opt1.reposition || { r, c };
        if (!(rp.r === r && rp.c === c)) {
          board[rp.r][rp.c] = a;
          board[r][c] = null;
        }
        const fr = computeDashPath(a, rp.r, rp.c, opt1.dir[0], opt1.dir[1], 3);
        if (window.BFX) window.BFX.cast({ type: "shuidiao", heroId: a.heroId, caster: { r: rp.r, c: rp.c }, from: { r: rp.r, c: rp.c }, to: fr.dest || { r: rp.r, c: rp.c }, stage: 0 });
        let hit1 = 0;
        for (const h of fr.hits) {
          const t = unitAt(h.r, h.c);
          if (t && !t.sword && t.player !== a.player) { applyDamage(t, s.damage + attackerBonus(a), "skill", a); hit1++; }
        }
        const dist1 = fr.dest ? Math.abs(fr.dest.r - rp.r) + Math.abs(fr.dest.c - rp.c) : 0;
        if (fr.dest) { board[fr.dest.r][fr.dest.c] = a; board[rp.r][rp.c] = null; }
        a.sdStage = 1; // 第二段待释放（可跨回合保留）
        skillSub = null;
        addLog("🌊 " + label(a) + " 水调歌头·第一段：位移到 (" + (rp.r + 1) + "," + (rp.c + 1) + ") 后突进 " + dist1 + " 格，命中 " + hit1 + " 名（第二段待释放，可跨回合保留）。");
        break;
      }
    }

    case "dragonbreath": {
      // 确定方向（包含点击格的方向）
      let brDir = null;
      for (const [dr, dc] of DIRS) {
        if (dragonBreathArea(a, r, c, dr, dc).some(([rr, cc]) => rr === tr && cc === tc)) { brDir = [dr, dc]; break; }
      }
      if (!brDir) { addLog("龙息方向无效。"); clearSelection(); render(); return; }
      if (window.BFX) {
        const _seen = new Set(); const _cells = [];
        for (const [rr, cc] of dragonBreathArea(a, r, c, brDir[0], brDir[1])) {
          const k = rr + "_" + cc;
          if (!_seen.has(k)) { _seen.add(k); _cells.push([rr, cc]); }
        }
        window.BFX.cast({ type: "dragonbreath", heroId: a.heroId, caster: { r, c }, cells: _cells, dir: brDir });
      }
      let bhit = 0;
      for (const t of areaUnits(dragonBreathArea(a, r, c, brDir[0], brDir[1]))) {
        if (t && !t.sword && t.player !== a.player) { applyDamage(t, s.damage + attackerBonus(a), "skill", a); bhit++; }
      }
      addLog("🐉 " + label(a) + " 释放【" + s.name + "】，向" + dirName(brDir) + "喷吐 3×2 区域，命中 " + bhit + " 名敌人。");
      break;
    }

    case "thunder": {
      // 目标合法性：九宫格内(不含自身) 或 四方向第 2 格
      const inRange = (Math.abs(tr - r) <= 1 && Math.abs(tc - c) <= 1 && !(tr === r && tc === c)) ||
        (Math.abs(tr - r) + Math.abs(tc - c) === 2 && (tr === r || tc === c));
      if (!inRange || !inBounds(tr, tc)) {
        addLog("雷霆万钧目标不合法。");
        clearSelection();
        render();
        return;
      }
      const tt = unitAt(tr, tc);
      if ((board[tr][tc] && !tt) || (tt && (tt.sword || tt.player === a.player))) {
        addLog("目标格不可选（有友军或剑刃）。");
        clearSelection();
        render();
        return;
      }
      if (window.BFX) window.BFX.cast({ type: "thunder", heroId: a.heroId, caster: { r, c }, target: { r: tr, c: tc }, moved: false });
      if (tt && !tt.sword && tt.player !== a.player) {
        // 敌人：先造成伤害
        applyDamage(tt, s.damage + attackerBonus(a), "skill", a);
        if (findPos(tt)) {
          // 未阵亡 → 随机击退
          const kb = randomKnockback(tt);
          if (kb) addLog("⚡ 击退 " + label(tt) + " 到 (" + (kb.r + 1) + "," + (kb.c + 1) + ")。");
          else addLog("⚡ " + label(tt) + " 四周没有合法位置，未被击退。");
        }
      }
      // 目标格空出后，雷电之主位移进去
      let moved = false;
      if (!board[tr][tc]) {
        board[tr][tc] = a;
        board[r][c] = null;
        moved = true;
      }
      addLog("⚡ " + label(a) + " 释放【" + s.name + "】" +
        (moved ? "，位移到 (" + (tr + 1) + "," + (tc + 1) + ")" : "（目标格未空出，原地发动）") + "。");
      // 进入强化（已在强化时不叠加）
      if ((a.empowerTurns || 0) <= 0) {
        a.empowerTurns = s.empowerTurns || 3;
        a.shield += s.empowerShield || 2;
        addLog("⚡ 雷电之主进入【强化】：获得 " + (s.empowerShield || 2) + " 点护盾，持续 " + (s.empowerTurns || 3) + " 个自身回合（每回合 2 次行动）。");
        if (window.SFX) {
          window.SFX.play("buffUp", { hero: "thunder" });
          window.SFX.startLoop("empower");
        }
      } else {
        addLog("⚡ 雷电之主已处于强化状态，刷新无效（不叠加护盾/时间）。");
      }
      break;
    }

    case "shield_ally": {
      const ally = unitAt(tr, tc);
      if (!ally || ally.sword || ally.player !== a.player) {
        addLog("目标不合法（需选择一名己方存活英雄）。");
        clearSelection();
        render();
        return;
      }
      ally.shield += s.shield; // 进入现有护盾系统，可与已有护盾叠加
      addLog("🛡 " + label(a) + " 释放【" + s.name + "】，为 " + label(ally) + " 增加 " + s.shield + " 点护盾（当前护盾 " + ally.shield + "）。");
      if (window.BFX) window.BFX.cast({ type: "shield_ally", heroId: a.heroId, caster: { r, c }, target: { r: tr, c: tc }, amount: s.shield });
      fx.push({ r: tr, c: tc, text: "+" + s.shield, kind: "shield" });
      break;
    }

    case "chase": {
      if (chase2) {
        // ============ 第二段：闪身追击（第 1 步「选择目标」已在前面本地处理） ============
        const opt = skillSub && skillSub.kind === "chase-blink"
          ? dashOptions.find((o) => o.kind === "chase-blink" && o.dest && o.dest.r === tr && o.dest.c === tc)
          : null;
        const tgt = skillSub ? unitAt(skillSub.tR, skillSub.tC) : null;
        if (!opt || !tgt || tgt.chaseMark !== a.uid) {
          addLog("闪身落点或目标已失效，请重新选择。");
          skillSub = null;
          render();
          return;
        }
        board[tr][tc] = a;
        board[r][c] = null;
        if (window.BFX) window.BFX.cast({ type: "chase", heroId: a.heroId, caster: { r, c }, from: { r, c }, to: { r: tr, c: tc }, target: { r: skillSub.tR, c: skillSub.tC }, stage: 1 });
        fx.push({ r: tr, c: tc, text: "闪身", kind: "skill" });
        addLog("🗡 " + label(a) + " 追猎·闪身到 (" + (tr + 1) + "," + (tc + 1) + ")，对 " + label(tgt) + " 造成 " + (s.damage + attackerBonus(a)) + " 点伤害。");
        applyDamage(tgt, s.damage + attackerBonus(a), "skill", a); // 统一伤害结算（击杀 → 触发追猎刷新）
        endChase(a); // 结束连招并清除本次产生的全部标记
        break;
      }

      // ============ 第一段：飞镖贯穿 ============
      const opt = dashOptions.find((o) => o.kind === "chase-line" && (o.path || []).some((p) => p[0] === tr && p[1] === tc));
      if (!opt) {
        addLog("追猎方向无效。");
        clearSelection();
        render();
        return;
      }
      const hitUnits = [];
      if (window.BFX) window.BFX.cast({ type: "chase", heroId: a.heroId, caster: { r, c }, path: opt.path || [], stage: 0 });
      for (const h of opt.hits) {
        const t = unitAt(h.r, h.c);
        if (!t || t.sword || t.player === a.player) continue;
        t.chaseMark = a.uid; // 先附加追猎标记（真实状态）
        hitUnits.push(t);
      }
      // 先扣除本次释放次数，再做伤害结算：确保「击杀刷新追猎」不会被尾部的次数扣除覆盖
      consumedHere = true;
      {
        const curU = skillUsesLeft(a, activeSkillIdx);
        if (curU !== Infinity) setSkillUsesLeft(a, activeSkillIdx, curU - 1);
      }
      for (const t of hitUnits) applyDamage(t, s.damage + attackerBonus(a), "skill", a); // 全部结算（逐个判定，不只命中第一个）
      const marked = hitUnits.filter((t) => findPos(t)).length;
      a.chaseStage = 1; // 进入第二段待释放状态
      if (window.SFX && marked > 0) window.SFX.play("mark", { hero: a.heroId });
      addLog("🗡 " + label(a) + " 释放【" + s.name + "】，向" + dirName(opt.dir) + "投出飞镖，贯穿 " + opt.path.length + " 格，命中 " + hitUnits.length + " 名敌人" + (marked ? "（" + marked + " 个【追猎标记】）" : "（无标记）") + "。");
      break;
    }

    case "bloodburst": {
      // 先扣次数再做伤害结算：确保「击杀刷新血崩」不被尾部的次数扣除覆盖
      consumedHere = true;
      {
        const curU = skillUsesLeft(a, activeSkillIdx);
        if (curU !== Infinity) setSkillUsesLeft(a, activeSkillIdx, curU - 1);
      }
      // 以自身为中心九宫格内的所有敌方英雄
      const victims = [];
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const t = unitAt(r + dr, c + dc);
          if (isUnit(t) && t.player !== a.player && !victims.includes(t)) victims.push(t);
        }
      }
      let totalDealt = 0;
      let kills = 0;
      if (window.BFX) window.BFX.cast({ type: "bloodburst", heroId: a.heroId, caster: { r, c } });
      for (const t of victims) {
        const aliveBefore = !!findPos(t);
        // 统一伤害结算：护盾吸收 / 减伤 / 闪避 / 阵亡都在 applyDamage 内完成；
        // 返回值 = 实际扣掉的生命值（被护盾完全吸收或闪避时为 0）
        const dealt = applyDamage(t, s.damage + attackerBonus(a), "skill", a);
        if (dealt > 0) totalDealt += dealt;
        if (window.BFX && dealt > 0) {
          const vp = findPos(t);
          if (vp) window.BFX.drain({ from: vp, to: { r, c }, color: "#e11d48" });
        }
        if (aliveBefore && !findPos(t)) kills++;
      }
      fx.push({ r, c, text: "血崩", kind: "skill" });
      if (totalDealt > 0) {
        // 吸血鬼专属：按实际总伤害回血，且【不】受 maxHp 限制（可超过 5 点）
        a.hp += totalDealt;
        addLog("🩸 " + label(a) + " 释放【" + s.name + "】，命中 " + victims.length + " 名敌人，实际造成 " + totalDealt +
          " 点伤害，汲取 " + totalDealt + " 点生命（当前生命 " + a.hp + "/" + a.maxHp + "）。");
        fx.push({ r, c, text: "+" + totalDealt, kind: "heal" });
      } else {
        addLog("🩸 " + label(a) + " 释放【" + s.name + "】，命中 " + victims.length + " 名敌人，但没有造成实际伤害，未回血。");
      }
      if (kills > 0) {
        // 只有“血崩自身击杀”才刷新（普攻击杀不刷新）
        const refreshed = refreshSkillOnSkillKill(a, activeSkillIdx);
        const nowUses = skillUsesLeft(a, activeSkillIdx);
        if (refreshed) addLog("🩸 " + label(a) + " 使用【" + s.name + "】击杀 " + kills + " 名敌人，使用次数已刷新（当前 " + nowUses + " 次）。");
      }
      break;
    }

    case "ziwei": {
      // 范围：九宫格 或 四方向第 2 格（与雷霆万钧一致）；落点必须完全为空
      const okPos = (Math.abs(tr - r) <= 1 && Math.abs(tc - c) <= 1 && !(tr === r && tc === c)) ||
        (Math.abs(tr - r) + Math.abs(tc - c) === 2 && (tr === r || tc === c));
      if (!inBounds(tr, tc) || board[tr][tc] || !okPos) {
        addLog("紫薇神步：落点不合法（必须为空且在九宫格 / 四方向第 2 格内）。");
        clearSelection();
        render();
        return;
      }
      if (window.BFX) window.BFX.cast({ type: "ziwei", heroId: a.heroId, caster: { r, c }, target: { r: tr, c: tc } });
      const beforeU = enemiesInBox3(r, c, a.player);   // 位移前的九宫格
      board[tr][tc] = a;
      board[r][c] = null;
      const afterU = enemiesInBox3(tr, tc, a.player);  // 位移后的九宫格
      let zHit = 0;
      for (const t of beforeU) { if (!findPos(t)) continue; applyDamage(t, s.damage + attackerBonus(a), "skill", a); zHit++; }
      for (const t of afterU) { if (!findPos(t)) continue; applyDamage(t, s.damage + attackerBonus(a), "skill", a); zHit++; } // 重叠区域再结算一次
      addLog("👑 " + label(a) + " 释放【" + s.name + "】，瞬移到 (" + (tr + 1) + "," + (tc + 1) + ")，位移前后共结算 " + zHit + " 次伤害（重叠区域分别计算）。");
      fx.push({ r: tr, c: tc, text: "神步", kind: "skill" });
      break;
    }

    case "exile": {
      const sub = skillSub && skillSub.kind === "exile-target" ? skillSub : null;
      const tgt = sub ? unitAt(sub.tR, sub.tC) : null;
      if (!sub || !tgt || tgt.sword || tgt.uid !== sub.tUid || !findPos(tgt)) {
        addLog("放逐：目标已失效，请重新选择。");
        skillSub = null;
        clearSelection();
        render();
        return;
      }
      const cn = BOARD_CORNERS.find((x) => x.corner.r === tr && x.corner.c === tc);
      if (!cn || !cornerExileOk(cn)) {
        addLog("放逐：该墙角当前不可选（其 2×2 四宫格内已有英雄）。");
        render();
        return;
      }
      if (isFormImmune(tgt)) {
        addLog("🛡 禅坐：免疫放逐。");
        skillSub = null;
        clearSelection();
        render();
        return;
      }
      const from = findPos(tgt);
      if (window.BFX) window.BFX.cast({ type: "exile", heroId: a.heroId, caster: { r, c }, target: { r: from.r, c: from.c }, from: { r: from.r, c: from.c }, to: { r: cn.corner.r, c: cn.corner.c } });
      if (isTitan(tgt)) {
        placeTitanFootprint(tgt, Math.min(cn.corner.r,SIZE-2), Math.min(cn.corner.c,SIZE-2));
      } else {
        board[cn.corner.r][cn.corner.c] = tgt;
        board[from.r][from.c] = null;
      }
      skillSub = null;
      addLog("👑 " + label(a) + " 释放【" + s.name + "】，将 " + label(tgt) + " 放逐到墙角 (" + (cn.corner.r + 1) + "," + (cn.corner.c + 1) + ")。");
      fx.push({ r: cn.corner.r, c: cn.corner.c, text: "放逐", kind: "skill" });
      break;
    }

    case "tianwei": {
      if (!inBounds(tr, tc) || board[tr][tc]) {
        addLog("天威：落点必须是空格。");
        clearSelection();
        render();
        return;
      }
      if (window.BFX) window.BFX.cast({ type: "tianwei", heroId: a.heroId, caster: { r, c }, target: { r: tr, c: tc } });
      board[tr][tc] = a;
      board[r][c] = null;
      // 落点九宫格内的敌人：按位置排序，逐个「1 伤 + 尝试击飞出九宫格」
      const victims = enemiesInBox3(tr, tc, a.player).slice().sort((x, y) => {
        const px = findPos(x), py = findPos(y);
        if (!px) return 1;
        if (!py) return -1;
        return (px.r - py.r) || (px.c - py.c);
      });
      let tHit = 0, tKnock = 0;
      for (const t of victims) {
        if (!findPos(t)) continue;
        applyDamage(t, s.damage + attackerBonus(a), "skill", a); // 每名敌人最多结算一次
        tHit++;
        if (findPos(t) && knockOutOfBox3(t, tr, tc)) tKnock++;
      }
      addLog("👑 " + label(a) + " 释放【" + s.name + "】，降临 (" + (tr + 1) + "," + (tc + 1) + ")，命中 " + tHit + " 名敌人，击飞 " + tKnock + " 名。");
      fx.push({ r: tr, c: tc, text: "天威", kind: "skill" });
      break;
    }

    case "shenluo": {
      const victims = sortUnitsByPos(enemiesInBox3(r, c, a.player));
      if (window.BFX) window.BFX.cast({ type: "shenluo", heroId: a.heroId, caster: { r, c } });
      let sHit = 0, sPushed = 0;
      for (const t of victims) {
        if (!findPos(t)) continue;
        applyDamage(t, s.damage + attackerBonus(a), "skill", a);              // 先伤害
        sHit++;
        if (findPos(t) && knockOutBoxAway(t, r, c, r, c)) sPushed++; // 再尝试击退出九宫格
      }
      fx.push({ r, c, text: "神罗", kind: "skill" });
      addLog("🌀 " + label(a) + " 释放【" + s.name + "】，命中 " + sHit + " 名敌人，击退 " + sPushed + " 名。");
      break;
    }

    case "wxt": {
      const stage = a.wxtStage || 0;
      const wt = unitAt(tr, tc);
      if (!wt || wt.sword || wt.player === a.player) {
        addLog("万象天引：请选择一名存活的敌方英雄。");
        render();
        return;
      }
      if (stage === 2) {
        // 第三段·引力弹射：普攻范围（相邻），1 伤 + 远离方向击退 1 格
        if (Math.abs(tr - r) + Math.abs(tc - c) !== 1) {
          addLog("万象天引·第三段：只能选择相邻的敌方英雄。");
          render();
          return;
        }
        if (window.BFX) window.BFX.cast({ type: "wxt", heroId: a.heroId, caster: { r, c }, target: { r: tr, c: tc }, stage: 2 });
        applyDamage(wt, s.damage + attackerBonus(a), "skill", a);
        let pushed = false;
        if (findPos(wt)) pushed = !!pushAwayOne(wt, r, c);
        a.wxtStage = 0; // 连招结束
        fx.push({ r: tr, c: tc, text: "弹射", kind: "skill" });
        addLog("🌀 " + label(a) + " 释放【" + s.name + "·第三段·引力弹射】，对 " + label(wt) + " 造成 " + (s.damage + attackerBonus(a)) +
          " 点伤害" + (pushed ? "并沿远离方向击退 1 格" : "（无合法击退位置，仅受伤）") + "，连招结束。");
        break;
      }
      const sub = skillSub && skillSub.kind === "wxt-dir-set" ? skillSub : null;
      if (!sub) {
        addLog("万象天引：请先选择方向。");
        render();
        return;
      }
      const [dr, dc] = sub.dir;
      const inRange = wxtStageTargets(a, r, c, dr, dc, stage).some((p) => p[0] === tr && p[1] === tc);
      if (!inRange) {
        addLog("万象天引：目标不在该段的合法范围内。");
        render();
        return;
      }
      // 第一/二段：强制牵引和伤害分开，受阻时原地结算。
      const distance = stage === 0 ? 2 : 1;
      const lr = r + dr * distance, lc = c + dc * distance;
      const from = findPos(wt);
      const canPull = inBounds(lr, lc) && (!board[lr][lc] || unitAt(lr, lc) === wt)
        && !isFormImmune(wt) && !hasSuperArmor(wt)
        && (!isTitan(wt) || canTitanFit(wt, lr, lc, false));
      if (canPull && (from.r !== lr || from.c !== lc)) relocateUnitOnBoard(wt, lr, lc);
      const impact = findPos(wt);
      if (window.BFX) window.BFX.cast({ type: "wxt", heroId: a.heroId, caster: { r, c }, target: impact, stage, pullFrom: from });
      applyDamage(wt, s.damage + attackerBonus(a), "skill", a);
      const grabbed = stage === 1 && findPos(wt)
        ? applyNegativeStatus(wt, "grab", { damage: 0, turns: 1, label: "万象天引·抓取", from: { r, c } }).applied : false;
      a.wxtStage = stage + 1;
      fx.push({ r: impact.r, c: impact.c, text: stage === 0 ? "引力" : "引渡", kind: "skill" });
      addLog("🌀 " + label(a) + " 释放【" + s.name + (stage === 0 ? "·第一段·引力汇聚" : "·第二段·万象引渡") +
        "】，" + label(wt) + (canPull ? "牵引至 (" + (lr + 1) + "," + (lc + 1) + ")" : "牵引受阻或免疫，停留原位") +
        "，结算 " + (s.damage + attackerBonus(a)) + " 点伤害" + (grabbed ? "，施加【抓取 1 回合】" : "") + "（下一段待执行）。");
      break;
    }
  }

  // 全屏电影反馈：等技能真实结算完成后再播放（不修改伤害/位置）
  if (window.BFX && window.BFX.screenFX) {
    try {
      const _fxColor = a.heroId === "yangjian" || a.heroId === "thiefgod" ? "#fbbf24" : /^(thunder|eagle|susanoo|tiandao)$/.test(a.heroId) ? "#dbeafe" : window.BFX.heroColor(a.heroId);
      window.BFX.screenFX({ tier: screenTierFor(a, s), color: _fxColor, r: tr, c: tc });
    } catch (e) { /* 表现层失败不影响规则 */ }
  }

  // 消耗一次释放次数（无限次技能不减少；水调歌头 / 追猎第二段不额外消耗；追猎第一段已在分支内提前扣除）
  if (!sd2 && !chase2 && !wxtCombo && !tbCombo && !consumedHere) {
    const curUses = skillUsesLeft(a, activeSkillIdx);
    if (curUses !== Infinity) setSkillUsesLeft(a, activeSkillIdx, curUses - 1);
  }
  if (s.oncePerTurn) {
    a.skillTurnUsed = a.skillTurnUsed || {};
    a.skillTurnUsed[activeSkillIdx] = turnSerial;
  }
  if (s.costSwords) {
    a.swords = Math.max(0, (a.swords || 0) - s.costSwords);
    addLog("⚔ " + label(a) + " 消耗 " + s.costSwords + " 把剑（剩余 " + a.swords + " 把）。");
  }
  const isFree = freeAction;                  // 不消耗行动机会的技能（剑圣 / 骑士横扫 / 守卫铁壁 / 追猎第二段）
  const keepOpen = !!(s.free && !s.perTurn);  // free 型技能使用后不结束回合
  if (!isFree) turnActionUsed = true;
  clearSelection();
  // 技能音效：只有在真正结算完成（未提前 return）后才播放，失败/取消不会误播
  if (window.SFX && window.SFX.playSkill) {
    window.SFX.playSkill(sfxType, { hero: sfxHero, stage: sfxStage });
  }
  afterAction(a, isFree, keepOpen);
}

function activateSkill(idx) {
  if (phase !== "battle" || !selected) return;
  const u = board[selected.r][selected.c];
  if (!u || u.player !== currentPlayer) return;
  if (dragonPendingFor(u.player)) {
    addLog("请先选择龙魂觉醒形态（冰龙 / 火龙）。");
    render();
    return;
  }
  const skills = unitSkills(u);
  const s = skills[idx] || skills[0];
  if (!s) return;

  // 已在选择目标：先取消当前选择
  if (skillMode) {
    const same = activeSkillIdx === idx;
    skillMode = false;
    skillTargets = [];
    dashOptions = [];
    skillSub = null;
    elementCast = null;
    computeTargets();
    if (same) {
      render();
      return;
    }
  }

  activeSkillIdx = idx;
  if (isWolfking(u) && (u.wolfDashStage || 0) === 1 && s.type !== "wolfhunter" && s.type !== "wolfshift") {
    addLog("请先完成猎人心流第二段冲刺，或转换形态结束本次冲刺。");
    render();
    return;
  }
  if (s.type === "wolfshift") {
    if (gameMode === "online") {
      onlineForward({ type: "skill", from: { r: selected.r, c: selected.c }, idx, wolfShift: true, wolfForm: u.wolfForm });
      return;
    }
    const nextForm = u.wolfForm === "wolf" ? "human" : "wolf";
    const fromHumanChain = isWolfHuman(u) && !!u.wolfAttackChain;
    u.wolfForm = nextForm;
    u.wolfDashStage = 0;
    u.wolfDashAnchor = null;
    // 人形态普攻记录 / 刷新机会跨形态保留；切回人形态仍不能改打移动或其他技能。
    if (nextForm === "human") {
      if (u.wolfExtraUsed && !turnActionUsed && turnActorUid === u.uid) {
        turnActionUsed = true;
        turnActionsLeft = 0;
        turnActorUid = 0;
      }
      u.wolfActionsLeft = 0;
      u.wolfExtraUsed = false;
    } else {
      u.wolfExtraUsed = false;
      if (fromHumanChain) u.wolfActionsLeft = 0;
    }
    if (nextForm === "wolf" && !fromHumanChain && !turnActionUsed && (u.wolfActionsLeft || 0) === 0 && u.wolfShiftGrantTurn !== turnSerial) {
      u.wolfActionsLeft = 2;
      u.wolfShiftGrantTurn = turnSerial;
    }
    addLog("🌙 " + label(u) + " 转换为" + (nextForm === "wolf" ? "【狼形态】" : "【人形态】") + "。");
    if (window.BFX) {
      const p = findPos(u);
      if (p) {
        try { window.BFX.cast({ type: "wolfShift", heroId: "wolfking", caster: p, form: nextForm }); } catch (e) { /* ignore */ }
      }
    }
    if (window.SFX) window.SFX.play("buffUp", { hero: "wolfking" });
    render();
    return;
  }
  if (s.type === "wolfhunter" && isWolfHuman(u)) {
    addLog("猎人心流（人形态）：普攻穿过敌人并刷新普攻机会，无需主动释放。");
    render();
    return;
  }
  if (s.type === "wolffullmoon" && u.wolfForm === "wolf") {
    addLog("满月（狼形态）：被动提供走走 / 走A 与击杀刷新，无需主动释放。");
    render();
    return;
  }
  if (isPassiveSkill(s)) {
    addLog("【" + s.name + "】是被动技能，无需释放。");
    render();
    return;
  }
  // 渡鸦·潜行双动进行中：第二次行动只能是「移动」或「普通攻击」
  if (isStealthed(u) && u.ravenDoubleUsed && !turnActionUsed) {
    addLog("🌑 潜行双动：第一次移动后只能再进行一次移动或普通攻击。");
    render();
    return;
  }
  if (isMeditating(u)) {
    addLog(label(u) + " 正在【禅坐】，无法使用其它技能。");
    render();
    return;
  }
  if (isCrowForm(u)) {
    addLog(label(u) + " 处于【鸦天狗】形态，无法使用其它技能。");
    render();
    return;
  }
  if (skillBlockedByStatus(u)) {
    addLog(label(u) + " 处于【" + actionBlockReason(u) + "】状态，无法使用技能。");
    render();
    return;
  }
  if (isRooted(u) && isSelfMoveSkill(u, s)) {
    addLog(label(u) + " 处于【定身】状态，无法使用位移技能（普通攻击与非位移技能仍可用）。");
    render();
    return;
  }
  if (!skillFreeFor(u, s) && !canActNow(u)) {
    addLog("本回合已经行动过了（不耗步技能除外）。");
    render();
    return;
  }
  // 追猎：若处于「第二段待释放」但已无有效标记目标（目标阵亡/标记已清）→ 结束连招，回到第一段
  if (s.type === "chase" && (u.chaseStage || 0) === 1 && chaseTargetsOf(u).length === 0) {
    endChase(u);
    addLog("🗡 追猎：已无可用的标记目标，连招结束（回到第一段）。");
  }
  const isSd2 = s.type === "shuidiao" && (u.sdStage || 0) === 1; // 第二段同属一套，不额外占次数
  const isChase2 = s.type === "chase" && (u.chaseStage || 0) === 1; // 追猎第二段不额外占次数
  const isWxtCombo = s.type === "wxt" && (u.wxtStage || 0) >= 1; // 万象天引第二/三段不重复占整套次数
  const isTbCombo = s.type === "thunderblade" && (u.rbStage || 0) > 0; // 雷鸣刀第二/三段不重复占整套次数
  const sl = skillUsesLeft(u, idx);
  if (!isSd2 && !isChase2 && !isWxtCombo && !isTbCombo && sl !== Infinity && sl <= 0) {
    addLog("【" + s.name + "】释放次数已用尽。");
    render();
    return;
  }
  if (s.oncePerTurn && skillUsedThisTurn(u, idx)) {
    addLog("【" + s.name + "】每个回合最多使用 1 次。");
    render();
    return;
  }
  if (!canPaySwords(u, s)) {
    addLog("没有剑可用，【" + s.name + "】无法发动。");
    render();
    return;
  }
  if (s.type === "fiveelements") {
    openElementPanel(u);
    return;
  }

  skillSub = null;
  if(s.type==="zhouFire")addLog("绽火 · 点选三格直线的起点和终点");
  if(s.type==="zhouChain")addLog("铁锁 · 先选近处敌人，再选其身旁的敌人");
  computeSkillTargets();
  if (skillTargets.length === 0) {
    if ((s.type === "riftslash" || s.type === "voidstep") && timeAnchorFor(u)) addLog("时空锚点尚未回归，回归后才可再次施法。");
    else if (s.type === "riftslash") addLog(isRooted(u) ? "定身时只能原地斩击，上下左右没有可攻击的敌人。" : "裂空斩：九宫格内没有紧邻可见敌人的合法落点。");
    else addLog("【" + s.name + "】当前没有可用目标。");
    render();
    return;
  }
  skillMode = true;
  moveTargets = [];
  attackTargets = [];
  render();
}

/* ============================ 锦囊：使用 ============================ */
function startTalismanUse(id) {
  if (gameMode === "ai" && currentPlayer === aiPlayer) return; // AI 由 AI 逻辑使用
  if (phase !== "battle") {
    addLog("锦囊只能在联机 / 对战阶段使用。");
    render();
    return;
  }
  const tid = id || talisman[currentPlayer];
  if (!tid) return;
  if (talismanUsed[currentPlayer]) {
    addLog("本局锦囊已经使用过了。");
    render();
    return;
  }
  const t = getTalismanById(tid);
  if (!t) return;

  if (talismanMode === tid) { // 再次点击 → 取消
    clearSelection();
    render();
    return;
  }

  if (t.effect === "divine") {
    if (gameMode === "online" && divineOffer && divineOffer.player !== currentPlayer) {
      addLog("另一名玩家的请神令尚未完成，请先完成选择。");
      render();
      return;
    }
    divineOfferDismissed = false;
    if (gameMode === "online") { onlineForward({ type: "talisman", id: tid }); return; }
    divineOffer = drawDivineOffer(currentPlayer);
    if (!divineOffer.options || !divineOffer.options.length) {
      addLog("请神令：当前没有可抽取的未登场英雄技能。");
      divineOffer = null;
      render();
      return;
    }
    addLog("📜 请神令：从尚未登场的英雄中抽取了 " + divineOffer.options.map((o) => "【" + o.skillName + "】").join(" / ") + "，请选择。");
    openDivinePanel();
    return;
  }

  if (t.effect === "omni") {
    openOmniPanel();
    return;
  }

  if (t.target === "none") {
    if (gameMode === "online") { onlineForward({ type: "talisman", id: tid }); return; }
    useTalismanEffect(tid, null, null);
    return;
  }

  // 需要选择目标
  const targets = talismanTargetsFor(tid, currentPlayer);
  if (targets.length === 0) {
    addLog("【" + t.name + "】没有合法目标" +
      (t.target === "deadAlly" ? "（没有可复活的阵亡英雄，或其位置已被占用）。" : "（没有生命未满的己方英雄）。"));
    render();
    return;
  }
  talismanMode = tid;
  talismanTargets = targets;
  skillMode = false;
  skillTargets = [];
  moveTargets = [];
  attackTargets = [];
  render();
  addLog("🎴 请选择【" + t.name + "】的目标（点击高亮格子；再次点按钮可取消）。");
}

function closeOmniPanel() {
  const el = document.querySelector(".omni-overlay");
  if (el) el.remove();
}
function openOmniPanel() {
  closeOmniPanel();
  const options = ordinaryTalismans();
  const cards = options.map((t) => {
    const av = talismanAvailableFor(t.id, currentPlayer);
    return '<button class="omni-card ' + (av.ok ? "" : "disabled") + '" data-id="' + t.id + '" ' + (av.ok ? "" : "disabled") + '>' +
      '<span class="omni-icon">' + t.icon + "</span>" +
      '<span class="omni-main"><b>' + t.name + "</b><em>" + t.desc + "</em>" +
      (av.ok ? "" : '<small class="omni-reason">不可用：' + av.reason + "</small>") +
      "</span></button>";
  }).join("");
  const ov = document.createElement("div");
  ov.className = "omni-overlay";
  ov.innerHTML = '<div class="omni-panel" role="dialog" aria-modal="true">' +
    '<div class="omni-head"><div><b>全能锦囊</b><span>选择一张普通锦囊进行转化</span></div>' +
    '<button class="omni-cancel" type="button">取消</button></div>' +
    '<div class="omni-list">' + cards + "</div></div>";
  document.body.appendChild(ov);
  ov.querySelector(".omni-cancel").addEventListener("click", () => { closeOmniPanel(); render(); });
  ov.addEventListener("click", (e) => { if (e.target === ov) { closeOmniPanel(); render(); } });
  ov.querySelectorAll(".omni-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-id");
      const av = talismanAvailableFor(id, currentPlayer);
      if (!av.ok) { addLog("全能锦囊：" + av.reason + "，无法选择【" + (getTalismanById(id) || {}).name + "】。"); return; }
      const t = getTalismanById(id);
      closeOmniPanel();
      if (t.effect === "divine") {
        divineOfferDismissed = false;
        if (gameMode === "online") {
          onlineForward({ type: "talisman", id: "omni", choice: "divine" });
          return;
        }
        divineOffer = drawDivineOffer(currentPlayer);
        divineOffer.omni = true;
        if (!divineOffer.options || !divineOffer.options.length) {
          addLog("全能锦囊·请神令：当前没有可抽取的未登场英雄技能。");
          divineOffer = null;
          render();
          return;
        }
        addLog("🌈 全能锦囊转化为【请神令】，抽取了 " + divineOffer.options.map((o) => "【" + o.skillName + "】").join(" / ") + "。");
        openDivinePanel();
        return;
      }
      if (t.target === "none") {
        if (gameMode === "online") onlineForward({ type: "talisman", id: "omni", choice: id });
        else useTalismanEffect("omni", null, null, id);
        return;
      }
      omniPendingChoice = id;
      talismanMode = "omni";
      talismanTargets = av.targets;
      skillMode = false;
      skillTargets = [];
      moveTargets = [];
      attackTargets = [];
      render();
      addLog("🌈 全能锦囊已转化为【" + t.name + "】，请选择目标。");
    });
  });
}

function closeDivinePanel() {
  const el = document.querySelector(".divine-overlay");
  if (el) el.remove();
}
function openDivinePanel() {
  closeDivinePanel();
  const offer = divineOffer;
  if (!offer || !Array.isArray(offer.options)) return;
  offer.options.forEach(hydrateDivineOption);
  const cards = offer.options.map((opt, i) => {
    const sk = opt.skill || {};
    const passive = sk.type === "passive";
    const uses = passive ? "被动" : (sk.uses == null ? "∞" : sk.uses + " 次");
    const icon = window.HeroVisuals ? window.HeroVisuals.skillIcon(sk.type) : "";
    const sourcePortrait = window.HeroVisuals
      ? window.HeroVisuals.portraitHTML(opt.sourceHeroId, "divine-source-portrait")
      : '<b>' + (opt.sourceHeroIcon || "✦") + "</b>";
    return '<button class="divine-card" data-idx="' + i + '">' +
      '<span class="divine-card-source">' + sourcePortrait + "<em>" + (opt.sourceHeroName || opt.sourceHeroId || "") + "</em></span>" +
      '<span class="divine-card-icon">' + icon + "</span>" +
      '<span class="divine-card-main"><strong>【' + (opt.skillName || sk.name || "神技") + "】</strong>" +
      '<small>' + (passive ? "被动" : (sk.free ? "主动 · 不耗步" : "主动 · 消耗行动")) + " · " + uses + "</small>" +
      "<em>" + (sk.desc || "神技降临，效果按原技能规则结算。") + "</em></span></button>";
  }).join("");
  const ov = document.createElement("div");
  ov.className = "divine-overlay";
  ov.innerHTML = '<div class="divine-panel" role="dialog" aria-modal="true">' +
    '<div class="divine-head"><div><b>请神令</b><span>从尚未登场的英雄技能中抽取</span></div>' +
    '<button class="divine-cancel" type="button">取消</button></div>' +
    '<div class="divine-sub">二选一，另一个神技会自动消散；随后选择一名己方存活英雄。</div>' +
    '<div class="divine-list">' + (cards || '<div class="muted">当前没有可抽取的技能。</div>') + "</div></div>";
  document.body.appendChild(ov);
  ov.querySelector(".divine-cancel").addEventListener("click", () => { divineOfferDismissed = true; closeDivinePanel(); render(); });
  ov.addEventListener("click", (ev) => { if (ev.target === ov) { divineOfferDismissed = true; closeDivinePanel(); render(); } });
  ov.querySelectorAll(".divine-card").forEach((btn) => {
    btn.addEventListener("click", () => selectDivineOption(parseInt(btn.getAttribute("data-idx"), 10)));
  });
}
function selectDivineOption(idx) {
  const offer = divineOffer;
  if (!offer || !offer.options || !offer.options[idx]) return;
  offer.choice = idx;
  divineOfferDismissed = false;
  closeDivinePanel();
  talismanMode = "divine";
  talismanTargets = talismanTargetsFor("divine", offer.player);
  skillMode = false;
  skillTargets = [];
  moveTargets = [];
  attackTargets = [];
  addLog("📜 请神令：选择了【" + (offer.options[idx].skillName || offer.options[idx].skill.name) + "】，请选择一名己方存活英雄。");
  render();
}
function syncDivineOfferPanel() {
  if (phase !== "battle" || !divineOffer || divineOffer.player !== currentPlayer || divineOffer.choice != null || divineOfferDismissed) { closeDivinePanel(); return; }
  if (gameMode === "online" && divineOffer.player !== mySide()) { closeDivinePanel(); return; }
  if (gameMode === "ai" && divineOffer.player === aiPlayer) { closeDivinePanel(); return; }
  if (document.querySelector(".divine-overlay")) return;
  openDivinePanel();
}
function handleTalismanClick(r, c) {
  const tid = talismanMode;
  if (!tid) {
    clearSelection();
    render();
    return;
  }
  if (!isTarget(talismanTargets, r, c)) {
    addLog("该目标不合法，请重新选择。");
    render();
    return; // 保持选择状态，允许重新选择
  }
  if (tid === "divine") {
    const choice = divineOffer ? divineOffer.choice : null;
    if (choice == null) { addLog("请神令：请先选择一个神技。"); render(); return; }
    if (gameMode === "online") {
      if (divineOffer && divineOffer.omni) {
        onlineForward({ type: "talisman", id: "omni", choice: "divine", divineChoice: choice, to: { r, c } });
      } else {
        onlineForward({ type: "talisman", id: "divine", choice, to: { r, c } });
      }
      return;
    }
    if (divineOffer && divineOffer.omni) useTalismanEffect("omni", r, c, "divine", choice);
    else useTalismanEffect("divine", r, c, null, choice);
    return;
  }
  if (tid === "omni") {
    const choice = omniPendingChoice;
    if (!choice) { addLog("全能锦囊：尚未选择要转化的普通锦囊。"); render(); return; }
    if (gameMode === "online") {
      onlineForward({ type: "talisman", id: "omni", choice, to: { r, c } });
      return;
    }
    useTalismanEffect("omni", r, c, choice);
    return;
  }
  if (gameMode === "online") {
    onlineForward({ type: "talisman", id: tid, to: { r, c } });
    return;
  }
  useTalismanEffect(tid, r, c);
}

/* 执行锦囊效果。tr/tc 为目标格（可空）。非法目标不消耗锦囊。
 * 当 id==="omni" 时，choiceId 指定被模拟的普通锦囊。 */
function useTalismanEffect(id, tr, tc, choiceId, divineChoice) {
  let t = getTalismanById(id);
  if (!t) return false;
  let omniUsed = false;
  if (t.effect === "omni") {
    const chosen = getTalismanById(choiceId);
    if (!chosen || chosen.effect === "omni") return false;
    const av = talismanAvailableFor(chosen.id, currentPlayer);
    if (!av.ok) { addLog("全能锦囊：" + av.reason + "。"); return false; }
    t = chosen;
    omniUsed = true;
  }
  pushHistory();
  const player = currentPlayer;
  let ok = true;
  switch (t.effect) {
    case "divine": {
      const offer = divineOffer;
      const pick = divineChoice != null ? divineChoice : choiceId;
      const opt = offer && Array.isArray(offer.options) ? offer.options[pick] : null;
      const u = tr != null ? board[tr][tc] : null;
      if (!offer || !opt || !u || u.sword || u.player !== player || u.divineSkill) {
        addLog("请神令：请选择一名尚未获得神技的己方存活英雄。");
        ok = false;
        break;
      }
      if (!grantDivineSkill(u, opt)) { ok = false; break; }
      divineCursor[player]++;
      const sk = u.divineSkill;
      addLog("📜 请神令：从 " + opt.sourceHeroName + " 抽取【" + opt.skillName + "】并赋予 " + label(u) +
        "（" + (sk.type === "passive" ? "被动" : "独立次数 " + (u.divineUses === Infinity ? "∞" : u.divineUses)) + "）。");
      if (window.BFX) {
        try { window.BFX.cast({ type: "divineGrant", heroId: u.heroId, caster: { r: tr, c: tc }, skillType: sk.type }); } catch (e) { /* ignore */ }
      }
      if (window.SFX) window.SFX.play("buffUp", { hero: u.heroId });
      divineOffer = null;
      break;
    }
    case "assault":
      talismanBuff.assaultPlayer = player;
      addLog("🔥 玩家" + player + " 使用【猛攻令】：本回合己方造成的伤害 +1（普攻 / 技能 / 剑圣）。");
      break;
    case "march":
      extraTurnPending = true;
      addLog("🐎 玩家" + player + " 使用【行军令】：本回合结束后获得一个【额外回合】（完整行动，结束后才轮到对手）。");
      break;
    case "refresh": {
      const u = tr != null ? board[tr][tc] : null;
      if (!u || u.sword || u.player !== player) {
        addLog("请选择一名己方存活英雄。");
        ok = false;
        break;
      }
      let n = 0;
      unitSkills(u).forEach((sk, i) => {
        if (isPassiveSkill(sk) || sk.uses == null) return; // 不处理被动 / 无限次技能
        const max = sk.perTurn ? sk.perTurn : sk.uses;
        if (skillUsesLeft(u, i) !== max) {
          setSkillUsesLeft(u, i, max);
          n++;
        }
      });
      if (n === 0) {
        addLog("【" + label(u) + "】没有可刷新的技能次数。");
        ok = false;
        break;
      }
      // 鹰佐：技能重整刷新雷鸣刀时，清除上一次未完成连招与旧雷刀
      if (u.heroId === "eagle") resetThunderblade(u);
      addLog("♻️ 玩家" + player + " 使用【技能重整令】：仅刷新 " + label(u) + " 的技能次数（" + n + " 项）。");
      break;
    }
    case "guard":
      talismanBuff.guardPlayer = player;
      talismanBuff.guardTurns = 2;
      addLog("🛡 玩家" + player + " 使用【坚守令】：己方英雄在对手接下来的两个回合受到的每次伤害 -1。");
      break;
    case "heal": {
      const u = tr != null ? board[tr][tc] : null;
      if (!u || u.sword || u.player !== player || u.hp >= u.maxHp) {
        addLog("目标不合法，【战地急救令】未消耗。");
        ok = false;
        break;
      }
      const healed = Math.max(0, Math.min(t.heal || 2, u.maxHp - u.hp));
      u.hp += healed;
      if (window.SFX) window.SFX.play("heal", { hero: u.heroId });
      if (window.BFX) window.BFX.heal({ r: tr, c: tc, amount: healed });
      fx.push({ r: tr, c: tc, text: "+" + healed, kind: "heal" });
      addLog("➕ 玩家" + player + " 使用【战地急救令】：" + label(u) + " 恢复 " + healed + " 点生命（" + u.hp + "/" + u.maxHp + "）。");
      break;
    }
    case "revive": {
      // 落点：原位置优先；若被占据（例如击杀者已占据目标格），使用最近的空格
      let rec = null;
      let recAtOrigin = false;
      for (const g of graveyard) {
        if (g.player !== player) continue;
        const cell = reviveCellFor(g);
        if (cell && cell.r === tr && cell.c === tc) {
          rec = g;
          recAtOrigin = (g.r === tr && g.c === tc);
          break;
        }
      }
      if (!rec) { addLog("该位置没有可复活的己方阵亡英雄。"); ok = false; break; }
      if (!inBounds(tr, tc) || board[tr][tc]) { addLog("该位置已被占用，无法复活。"); ok = false; break; }
      removeCrossesForDead(rec.deadUid || (rec.snapshot && rec.snapshot.uid));
      const def = heroDef(rec.heroId);
      // 复活 = 恢复阵亡瞬间的全部状态，仅生命值变为 3
      const snap = rec.snapshot ? JSON.parse(JSON.stringify(rec.snapshot)) : null;
      const revived = snap ? Object.assign({}, snap, { uid: unitSeq++, heroId: def.id, player, hp: Math.min(3, def.hp), maxHp: def.hp }) : {
        uid: unitSeq++,
        heroId: def.id,
        player,
        hp: Math.min(3, def.hp),
        maxHp: def.hp,
        shield: 0,
        shieldLayers: [],
        frozen: 0,
        swords: rec.swords || 0,
        usesLeft: rec.usesLeft || 0,
        usesArr: rec.usesArr && rec.usesArr.length ? rec.usesArr.slice() : undefined,
        statuses: {},
        lockUsed: !!rec.lockUsed,
        guixiongUsed: !!rec.guixiongUsed,
        wxtStage: 0,
        sdStage: 0,
        dragonMoves: 0,
        empowerTurns: 0,
        chaseStage: 0,
        chaseMark: 0,
        stealth: null,
        ravenBuff: false,
        ravenDouble: false,
        ravenDoubleUsed: false,
        metalBuff: false,
        metalTide: 0,
        meditate: null,
        facing: player === 1 ? [0, 1] : [0, -1],
        rbStage: 0,
        rbBlade: null,
        rbDir: null,
        crowForm: null,
        copiedSkill: rec.copiedSkill ? JSON.parse(JSON.stringify(rec.copiedSkill)) : null,
        copiedUses: rec.copiedUses != null ? rec.copiedUses : 0,
        copiedFrom: rec.copiedFrom ? JSON.parse(JSON.stringify(rec.copiedFrom)) : null,
        dragonForm: "human", dragonPending: false, dragonAwakened: false, dragonHumanUses: 1, dragonDragonUses: 1,
        divineSkill: rec.divineSkill ? JSON.parse(JSON.stringify(rec.divineSkill)) : null,
        divineUses: rec.divineUses != null ? rec.divineUses : 0,
        divineFrom: rec.divineFrom ? JSON.parse(JSON.stringify(rec.divineFrom)) : null,
      };
      if (!revived.statuses) revived.statuses = {};
      // 鹰佐：阵亡时连招与雷刀已清空；复活后不恢复未完成连招
      revived.rbStage = 0;
      revived.rbBlade = null;
      revived.rbDir = null;
      revived.crowForm = null;
      board[tr][tc] = revived;
      if (revived.hp > 0) checkDragonAwakening(revived);
      graveyard = graveyard.filter((g) => g !== rec);
      if (window.SFX) window.SFX.play("revive", { hero: def.id });
      if (window.BFX) window.BFX.revive({ r: tr, c: tc });
      fx.push({ r: tr, c: tc, text: "复活", kind: "heal" });
      addLog("💫 玩家" + player + " 使用【还魂令】：" + def.name + " 在 (" + (tr + 1) + "," + (tc + 1) + ") 复活" +
        (recAtOrigin ? "" : "（原位置已被占据，改在最近的空格）") +
        "，恢复至 3 点生命（保留阵亡时的技能次数 / 护盾 / 状态 / 强化阶段）。");
      break;
    }
    default:
      ok = false;
  }
  if (!ok) { render(); return false; }            // 非法：不消耗锦囊
  if (omniUsed) {
    addLog("🌈 使用全能锦囊，转化为【" + t.name + "】。");
    omniPendingChoice = null;
  }
  consumeHeldCard(player, id);
  // 锦囊演出：卡牌飞向目标 → 展开 → 专属效果（纯视觉，状态已在上面结算完成）
  let tzPlayed = false;
  try {
    if (window.BFX && window.BFX.talismanCast) {
      tzPlayed = window.BFX.talismanCast({
        id: t.id,
        name: t.name,
        icon: t.icon,
        omni: omniUsed,
        sourceName: omniUsed ? "全能锦囊" : "",
        target: (tr != null && tc != null) ? { r: tr, c: tc } : null,
        caster: player,
      });
    }
  } catch (e) { tzPlayed = false; }
  if (!tzPlayed && window.SFX && window.SFX.playTalisman) window.SFX.playTalisman(t.id, {});
  // 动画期间限制重复点击（0.62s，短于整套演出，不会卡住操作）
  inputLockUntil = Math.max(inputLockUntil, Date.now() + 620);
  clearSelection();
  if (checkVictory()) return true;
  render();
  return true;
}

/* ============================ 点击入口 ============================ */
function handleBattle(r, c) {
  // 技能选择模式
  if (skillMode) {
    if (isTarget(skillTargets, r, c)) {
      useSkill(r, c);
      return;
    }
    // 点击非目标 → 取消技能
    skillMode = false;
    skillSub = null;
    elementCast = null;
    computeTargets();
    render();
    return;
  }

  const clicked = unitAt(r, c);
  const clickedPos = clicked ? findPos(clicked) : { r, c };
  // 已选单位的目标格优先：泰坦的移动/攻击目标可能是自身 2×2 的占位格。
  if (selected && isTarget(moveTargets, r, c)) {
    moveHero(r, c);
    return;
  }
  if (selected && isTarget(attackTargets, r, c)) {
    normalAttack(board[selected.r][selected.c], clicked, {r,c});
    return;
  }

  // 镜影·镜像不是英雄：不能选中/控制；敌方镜像作为普通攻击目标由下方 selected 分支处理
  if (isMirror(clicked)) {
    if (clicked.player === currentPlayer) {
      addLog("🪞 镜像不能移动、攻击或释放技能。");
      render();
      return;
    }
    if (!selected || !isTarget(attackTargets, r, c)) {
      clearSelection();
      render();
      return;
    }
  }

  // 点击己方英雄 → 选中 / 取消选中（判断是否被冰封）
  if (clicked && !isMirror(clicked) && clicked.player === currentPlayer) {
    if (clicked.frozen > 0) {
      addLog(label(clicked) + " 处于冰封状态，无法行动。");
      render();
      return;
    }
    if (isDisabled(clicked)) {
      addLog(label(clicked) + " 处于【" + actionBlockReason(clicked) + "】状态，本回合无法行动。");
      render();
      return;
    }
    if (selected && selected.r === clickedPos.r && selected.c === clickedPos.c) {
      clearSelection();
      render();
      return;
    }
    selected = { r: clickedPos.r, c: clickedPos.c };
    activeSkillIdx = 0;
    skillSub = null;
    computeTargets();
    render();
    return;
  }

  // 已有选中单位 → 执行移动 / 普通攻击
  if (selected) {
    if (isTarget(moveTargets, r, c)) {
      moveHero(r, c);
      return;
    }
    if (isTarget(attackTargets, r, c)) {
      normalAttack(board[selected.r][selected.c], clicked, {r,c});
      return;
    }
  }

  clearSelection();
  render();
}

/* ============================ 龙胆：额外移动 ============================ */
function canControlForDragonMove(u) {
  if (gameMode === "ai") return u.player !== aiPlayer;
  if (gameMode === "online") return !window.NET || !window.NET.myPlayer || u.player === window.NET.myPlayer;
  return true;
}
/* 龙胆：只能由「己方玩家」在「自己的回合」通过按钮使用 */
function canUseDragonMoveNow(u) {
  if (!u || u.sword) return false;
  if (phase !== "battle") return false;
  if (u.player !== currentPlayer) return false; // 只能自己回合
  if (!hasPassiveEffect(u, "longren", "龙胆")) return false; // 被动被沉默/未复制时不可用
  if (isRooted(u) || isSilenced(u)) return false;
  return canControlForDragonMove(u);            // 只能控制自己的单位
}
function selectDragonMove(u, r, c) {
  dragonMoveUnit = u;
  selected = { r, c };
  dragonMoveTargets = [];
  for (const [dr, dc] of DIRS) {
    const nr = r + dr;
    const nc = c + dc;
    if (!inBounds(nr, nc)) continue;
    if (!board[nr][nc]) dragonMoveTargets.push([nr, nc]);
  }
  skillMode = false;
  skillTargets = [];
  moveTargets = [];
  attackTargets = [];
  render();
  addLog("🐉 龙胆：" + label(u) + " 有 " + (u.dragonMoves || 0) + " 次额外移动机会，请选择移动方向。");
}
/* 龙胆（主动）：点击按钮进入额外移动选格；再次点击取消。
 * 规则：只能在自己的回合、通过按钮释放（不再支持回合外点击棋子触发）。 */
function activateDragonMove(u) {
  if (!u || u.sword) return;
  if (dragonMoveUnit === u) { // 取消（任何时候都允许）
    dragonMoveUnit = null;
    dragonMoveTargets = [];
    clearSelection();
    render();
    return;
  }
  if (!canUseDragonMoveNow(u)) {
    addLog("🐉【龙胆】只能在自己回合通过按钮使用（对手回合闪避积累的次数保留到你的下个回合）。");
    render();
    return;
  }
  if ((u.dragonMoves || 0) <= 0) {
    addLog("🐉 龙胆：尚未积累额外移动次数（需【龙魂】成功闪避）。");
    render();
    return;
  }
  const p = findPos(u);
  if (!p) return;
  selectDragonMove(u, p.r, p.c);
}
function performDragonMove(r, c) {
  const u = dragonMoveUnit;
  if (!u || !findPos(u)) { dragonMoveUnit = null; dragonMoveTargets = []; render(); return; }
  if (isTimeStopped(u) || isSilenced(u) || isRooted(u)) { addLog("当前状态无法使用龙胆额外移动。"); dragonMoveUnit = null; dragonMoveTargets = []; render(); return; }
  if (!isTarget(dragonMoveTargets, r, c)) { addLog("该方向不能额外移动。"); render(); return; }
  const from = findPos(u);
  if (gameMode === "online") {
    onlineForward({ type: "dragonmove", from: { r: from.r, c: from.c }, to: { r, c } });
    dragonMoveUnit = null;
    dragonMoveTargets = [];
    return;
  }
  board[r][c] = u;
  board[from.r][from.c] = null;
  u.dragonMoves = Math.max(0, (u.dragonMoves || 0) - 1);
  addLog("🐉 龙胆：" + label(u) + " 额外移动到 (" + (r + 1) + "," + (c + 1) + ")（剩余 " + u.dragonMoves + " 次）。");
  dragonMoveUnit = null;
  dragonMoveTargets = [];
  selected = null;
  if (window.SFX) window.SFX.play("swordPickup", { hero: u.heroId });
  if (checkVictory()) return;
  render();
}

/* 雷电之主：将目标随机击退到其四周一个合法格（棋盘内、非墙、无单位） */
function randomKnockback(t) {
  if (isFormImmune(t)) return null;
  const p = findPos(t);
  if (!p) return null;
  const opts = [];
  for (const [dr, dc] of DIRS) {
    const nr = p.r + dr;
    const nc = p.c + dc;
    if (!inBounds(nr, nc)) continue;
    if (board[nr][nc]) continue;
    if (isTitan(t) && !canTitanFit(t, nr, nc, false)) continue;
    opts.push({ r: nr, c: nc });
  }
  if (!opts.length) return null;
  const pick = opts[Math.floor(Math.random() * opts.length)];
  if (isTitan(t)) placeTitanFootprint(t, pick.r, pick.c);
  else { board[pick.r][pick.c] = t; board[p.r][p.c] = null; }
  if (window.BFX) window.BFX.knockback({ from: p, to: pick, color: window.BFX.heroColor(t.heroId) });
  if (window.SFX) window.SFX.play("knockback", { hero: t.heroId });
  return pick;
}

function onCellClick(r, c) {
  // 表现层保护：刚完成一次行动后的极短输入锁，防止连续点击重复施法/重复攻击（不影响规则与 AI）
  if (Date.now() < inputLockUntil && !mayReturn()) return;
  if (window.GameTutorial && window.GameTutorial.beforeClick && window.GameTutorial.beforeClick(r, c) === false) return;
  // 龙胆选点中：只处理选点（该模式只能由己方回合的按钮开启）
  if (dragonMoveUnit) {
    performDragonMove(r, c);
    return;
  }
  // AI 模式下：轮到电脑行动时忽略人类点击
  if (gameMode === "ai" && currentPlayer === aiPlayer && phase !== "over") return;
  // 联机模式下：非本方回合忽略点击
  if (onlineBlocked()) return;
  // 锦囊选择目标：拦截点击，避免误触移动/攻击
  if (talismanMode) {
    handleTalismanClick(r, c);
    return;
  }
  // 点击英雄 → 显示技能详情（不影响选中/移动/攻击/回合流程）
  const clickedUnit = unitAt(r, c);
  if (clickedUnit && !isMirror(clickedUnit)) showUnitDetail(clickedUnit);
  else if (clickedUnit && isMirrorDisguised(clickedUnit)) showUnitDetail(mirrorViewUnit(clickedUnit));
  if (phase === "placement") handlePlacement(r, c);
  else if (phase === "battle") handleBattle(r, c);
  aiKick();
}

/* ============================ 渲染 ============================ */
function buildMirrorObj(u) {
  const el = document.createElement("div");
  el.className = "mirror-token p" + u.player;
  el.title = label(u) + " · 1 点生命 · 占据格子、阻挡移动；不能移动/攻击/使用技能；被任意伤害击中立即破碎";
  el.innerHTML = '<span class="mirror-glass">🪞</span><span class="mirror-hp">1</span>';
  return el;
}

function buildUnit(u) {
  const def = heroDef(u.heroId);
  const el = document.createElement("div");
  el.className = "unit p" + u.player;
  el.dataset.uid = u.uid;
  el.dataset.hero = u.heroId;
  if (window.HeroVisuals) window.HeroVisuals.applyVars(el, u.heroId, u.wolfForm || u.dragonForm);
  el.title =
    def.name +
    " · 生命 " +
    u.hp +
    "/" +
    u.maxHp +
    (u.shield ? " · 护盾 " + u.shield : "") +
    (u.frozen ? " · 冰封 " + u.frozen : "");

  // 状态换装层：鸦天狗骨翼 / 禅坐莲花盾 / 潜行 / 金属装甲 / 护盾
  const overlays = [];
  if (isCrowForm(u)) overlays.push('<span class="state-layer state-crow"><span class="crow-wing left"></span><span class="crow-wing right"></span><span class="crow-ring"></span></span>');
  if (isMeditating(u)) overlays.push('<span class="state-layer state-lotus"><span class="lotus-ring"></span><span class="lotus-petal p1"></span><span class="lotus-petal p2"></span><span class="lotus-petal p3"></span><span class="lotus-petal p4"></span><span class="lotus-core"></span></span>');
  if (isStealthed(u)) { overlays.push('<span class="state-layer state-stealth"></span>'); el.classList.add("state-stealth"); }
  if (u.metalBuff || u.metalTide > 0) overlays.push('<span class="state-layer state-metal"><span class="metal-plate a"></span><span class="metal-plate b"></span><span class="metal-plate c"></span></span>');
  if (u.shield > 0) overlays.push('<span class="state-layer state-shield"></span>');
  if (isRooted(u) || isSilenced(u)) overlays.push('<span class="state-layer state-soulseal"><span class="soulseal-ring"></span><span class="soulseal-chain a"></span><span class="soulseal-chain b"></span></span>');
  if (overlays.length) el.insertAdjacentHTML("afterbegin", overlays.join(""));

  // 角色主体 + 专属光环 / 环绕粒子（装饰层不接收点击）
  if (window.HeroVisuals) {
    el.insertAdjacentHTML("afterbegin", window.HeroVisuals.visualHTML(u.heroId, "", u.wolfForm || u.dragonForm));
  } else {
    const icon = document.createElement("div");
    icon.className = "unit-icon";
    icon.textContent = def.icon;
    el.appendChild(icon);
  }

  const name = document.createElement("div");
  name.className = "unit-name";
  name.textContent = def.name;
  el.appendChild(name);

  const hp = document.createElement("span");
  hp.className = "unit-hp";
  hp.textContent = u.hp;
  el.appendChild(hp);

  const bar = document.createElement("div");
  bar.className = "hp-bar";
  const fill = document.createElement("div");
  fill.className = "hp-fill";
  // 吸血鬼·血崩可让生命值超过 maxHp：进度条最多铺满，数字显示真实值
  fill.style.width = Math.min(100, Math.max(0, (u.hp / u.maxHp) * 100)) + "%";
  bar.appendChild(fill);
  el.appendChild(bar);

  if (u.shield > 0) {
    const b = document.createElement("span");
    b.className = "badge shield";
    b.textContent = "🛡" + u.shield;
    if (u.shieldLayers && u.shieldLayers.length) b.title = "临时护盾：" + u.shieldLayers.map((l) => l.amount + "（剩 " + l.turns + " 回合）").join("、");
    el.appendChild(b);
  }
  if (u.frozen > 0) {
    const b = document.createElement("span");
    b.className = "badge frozen";
    b.textContent = "❄";
    el.appendChild(b);
  }
  if (isRooted(u)) {
    const b = document.createElement("span");
    b.className = "badge rooted";
    b.title = "定身：不能移动 / 位移技能（剩余 " + (u.statuses.root.turns || 1) + " 个其回合）";
    b.textContent = "🔒";
    el.appendChild(b);
  }
  if (isSilenced(u)) {
    const b = document.createElement("span");
    b.className = "badge silenced";
    b.title = "沉默：所有主动 / 被动技能失效（剩余 " + (u.statuses.silence.turns || 1) + " 个其回合）";
    b.textContent = "🤐";
    el.appendChild(b);
  }
  if (u.hp > u.maxHp) {
    // 吸血鬼·血崩可突破生命上限：显示超出的部分
    const b = document.createElement("span");
    b.className = "badge overheal";
    b.title = "超出生命上限 " + (u.hp - u.maxHp);
    b.textContent = "+" + (u.hp - u.maxHp);
    el.appendChild(b);
  }
  if (u.chaseMark) {
    const b = document.createElement("span");
    b.className = "badge chase";
    b.title = "追猎标记";
    b.textContent = "🎯";
    el.appendChild(b);
  }
  if (u.guixiongUsed) {
    const b = document.createElement("span");
    b.className = "badge guixiong";
    b.title = "鬼雄已触发：生命锁定 1 · 普通攻击伤害 +1（绝境）";
    b.textContent = "👹";
    el.appendChild(b);
  }
  if (isStunned(u)) {
    const b = document.createElement("span");
    b.className = "badge stun";
    b.title = "眩晕：无法移动 / 攻击 / 使用技能（剩余 " + (u.statuses.stun.turns || 1) + " 个自身回合）";
    b.textContent = "💫";
    el.appendChild(b);
  }
  return el;
}

function buildSwordObj() {
  const el = document.createElement("div");
  el.className = "sword-obj";
  el.title = "地上的剑刃（阿修罗踩上可回收）";
  el.textContent = "🗡";
  return el;
}

/* 渡鸦·毒雾：地面层（不阻挡移动），显示剩余回合 */
function buildMistObj(m) {
  const el = document.createElement("div");
  el.className = "mist-obj";
  const t = document.createElement("span");
  t.className = "mist-turns";
  t.textContent = String(Math.max(0, m.turns || 0));
  el.appendChild(t);
  el.title = "毒雾：位于此格的英雄在其回合结束时受到 0.5 点伤害（剩余 " + Math.max(0, m.turns || 0) + " 回合）";
  return el;
}

/* 须佐·黑炎：地面层（不阻挡移动），显示剩余回合 */
function buildBlackFlameObj(bf) {
  const el = document.createElement("div");
  el.className = "blackflame-obj";
  const t = document.createElement("span");
  t.className = "blackflame-turns";
  t.textContent = String(Math.max(0, bf.turns || 0));
  el.appendChild(t);
  el.title = "黑炎：位于此格的敌方英雄在其回合结束时受到 0.5 点伤害（剩余 " + Math.max(0, bf.turns || 0) + " 回合；只伤害施放者的敌方，己方免疫）";
  return el;
}

/* 山丘之王·石柱：独立临时地形，显示剩余回合；阻挡移动 / 突进 / 传送 / 推击 */
function buildHammerObj(h) {
  const el = document.createElement("span");
  el.className = "hammer-obj";
  el.title = "战争之锤：独立实体，占据该格，阻挡移动/位移/击退，贯穿型突进可穿过但不能停留；只有山丘之王移动到此格才能捡起";
  el.innerHTML = '<i class="hammer-head">🔨</i><i class="hammer-glow"></i>';
  return el;
}
function buildPillarObj(p) {
  const el = document.createElement("div");
  el.className = "pillar-obj";
  if (p.scenePillar) {
    el.title = "霜月雪峰 · 永久墙体，可形成夹击，阻挡移动、突进、传送和推击";
    el.setAttribute("role","img");
    el.setAttribute("aria-label",el.title);
    el.style.cssText = "animation:none;z-index:1;border-radius:8px;background:linear-gradient(165deg,#426b9166,#142849bb)";
    const ice = "frost" + p.uid;
    el.innerHTML = `<svg viewBox="0 0 120 120" width="100%" height="100%" aria-hidden="true">
      <defs><linearGradient id="${ice}" x2=".3" y2="1"><stop stop-color="#fff"/><stop offset=".53" stop-color="#caf4ff"/><stop offset="1" stop-color="#599aca"/></linearGradient></defs>
      <ellipse cx="60" cy="99" rx="55" ry="12" fill="#10223e" opacity=".68"/>
      <path fill="#6084aa" d="M5 91L19 55 27 45 42 62 85 48 94 32 115 88Z"/>
      <path fill="#d5eeff" d="M14 69L19 55 27 45 40 62 28 55 24 62 21 60ZM78 58L94 32 107 66 96 53 93 58 90 49Z"/>
      <path fill="#25385a" d="M6 97L31 66 41 43 51 35 62 10 77 34 82 54 93 66 100 83 116 98 69 107 41 106Z"/>
      <path fill="#7396bd" d="M6 97L31 66 41 43 51 35 62 10 55 55 38 83 41 69 25 91Z"/>
      <path fill="#415e88" d="M62 10L77 34 82 54 93 66 100 83 116 98 91 91 76 63 79 85 66 67Z"/>
      <path fill="url(#${ice})" d="M9 95L31 66 41 43 51 35 62 10 60 36 49 56 48 47 37 69 32 68ZM62 10L77 34 82 54 71 39 72 52 60 36ZM56 49L50 75 32 97 43 78ZM63 60L66 81 60 98 58 80Z"/>
      <path fill="#fff" d="M36 54L41 43 51 35 62 10 56 36 43 47 45 41ZM62 10L77 34 65 24 66 32Z"/>
      <path fill="#8cbfe0" d="M76 49L91 67 98 84 88 73 89 81ZM20 95L28 78 30 84 40 80 31 95Z"/>
      <path fill="url(#${ice})" d="M3 97L21 89 35 93 46 85 60 98 74 88 83 94 97 90 117 98 92 104 65 109 31 106Z"/>
      <path fill="#fff" d="M3 97L21 89 35 93 17 94 24 96ZM35 93L46 85 60 98 45 91ZM76 98L97 90 111 96 97 94Z"/>
      <g fill="#eafaff"><circle cx="22" cy="26" r="1.6"/><circle cx="10" cy="49" r="1"/><circle cx="105" cy="19" r="1.3"/><path d="M83 9L84 15 89 16 84 17 83 23 82 17 77 16 82 15Z"/></g>
    </svg>`;
    return el;
  }
  const rock = document.createElement("div");
  rock.className = "pillar-rock";
  rock.textContent = "⛰";
  el.appendChild(rock);
  const turns = document.createElement("span");
  turns.className = "pillar-turns";
  turns.textContent = String(Math.max(0, p.turns || 0));
  el.appendChild(turns);
  el.title = "临时石柱：可形成夹击，阻挡移动 / 突进 / 传送 / 推击，剩余 " + Math.max(0, p.turns || 0) + " 个完整回合";
  return el;
}

/* ============================ 角色视觉动画（逻辑与视觉分离） ============================ */
function visualSnapshot(u) {
  try { return JSON.parse(JSON.stringify(u)); } catch (e) { return Object.assign({}, u); }
}
function visualReduce() {
  const o = window.BFX && window.BFX.options;
  return !!(o && (o.reduce || !o.enabled));
}
function getGhostLayer() {
  if (ghostLayerEl && document.body.contains(ghostLayerEl)) return ghostLayerEl;
  ghostLayerEl = document.createElement("div");
  ghostLayerEl.id = "unit-ghost-layer";
  ghostLayerEl.setAttribute("aria-hidden", "true");
  document.body.appendChild(ghostLayerEl);
  return ghostLayerEl;
}
function clearVisualFx() {
  visualFxToken++;
  visualPositions = new Map();
  moveQueues = new Map();
  activeMoveUids = new Set();
  unitFxQueue = [];
  if (ghostLayerEl) ghostLayerEl.innerHTML = "";
  document.querySelectorAll(".unit-ghost-hidden").forEach((el) => el.classList.remove("unit-ghost-hidden"));
  document.querySelectorAll(".cell-ghosted").forEach((el) => el.classList.remove("cell-ghosted"));
  document.querySelectorAll(".unit-anim-attack,.unit-anim-cast,.unit-anim-hit,.unit-anim-guard,.unit-anim-heal").forEach((el) => {
    el.classList.remove("unit-anim-attack", "unit-anim-cast", "unit-anim-hit", "unit-anim-guard", "unit-anim-heal");
  });
}
function hideVisualUnit(uid) {
  boardEl.querySelectorAll('.unit[data-uid="' + uid + '"]').forEach((el) => {
    el.classList.add("unit-ghost-hidden");
    if (el.parentElement) el.parentElement.classList.add("cell-ghosted");
  });
}
function showVisualUnit(uid) {
  boardEl.querySelectorAll('.unit[data-uid="' + uid + '"]').forEach((el) => {
    el.classList.remove("unit-ghost-hidden");
    if (el.parentElement) el.parentElement.classList.remove("cell-ghosted");
  });
}
function applyGhostedState() {
  const ids = new Set([...activeMoveUids, ...moveQueues.keys()]);
  ids.forEach((uid) => hideVisualUnit(uid));
}
function queueUnitFx(uid, type, delay, pose) {
  if (!uid || visualReduce()) return;
  unitFxQueue.push({ uid, type, delay: delay || 0, pose: pose || "" });
}
function flushUnitFxQueue() {
  if (!unitFxQueue.length || visualReduce()) { unitFxQueue = []; return; }
  const list = unitFxQueue.splice(0);
  for (const ev of list) {
    const run = () => {
      const el = boardEl.querySelector('.unit[data-uid="' + ev.uid + '"]');
      if (!el) return;
      const cls = "unit-anim-" + ev.type;
      const poseCls = ev.pose ? "unit-pose-" + ev.pose : "";
      el.classList.remove("unit-anim-attack", "unit-anim-cast", "unit-anim-hit", "unit-anim-guard", "unit-anim-heal");
      Array.from(el.classList).filter((c) => c.indexOf("unit-pose-") === 0).forEach((c) => el.classList.remove(c));
      void el.offsetWidth;
      el.classList.add(cls);
      if (poseCls) el.classList.add(poseCls);
      setTimeout(() => { el.classList.remove(cls); if (poseCls) el.classList.remove(poseCls); }, 560);
    };
    if (ev.delay) setTimeout(run, ev.delay); else run();
  }
}
function movePathCells(from, to) {
  const dr = Math.sign(to.r - from.r), dc = Math.sign(to.c - from.c);
  const adr = Math.abs(to.r - from.r), adc = Math.abs(to.c - from.c);
  const aligned = adr === 0 || adc === 0 || adr === adc;
  const max = Math.max(adr, adc);
  if (!aligned || max > 4 || max === 0) return { cells: [from, to], blink: true };
  const cells = [];
  for (let k = 0; k <= max; k++) cells.push({ r: from.r + dr * k, c: from.c + dc * k });
  return { cells, blink: false };
}
function detectVisualDeltas() {
  const now = new Map();
  for (const u of unitsOf(1).concat(unitsOf(2))) {
    const p = findPos(u);
    if (p) now.set(u.uid, { pos: p, snap: visualSnapshot(u) });
  }
  if (phase === "placement" || visualPositions.size === 0) {
    visualPositions = now;
    return;
  }
  for (const [uid, prev] of visualPositions) {
    const cur = now.get(uid);
    if (!cur) {
      spawnDeathGhost(prev);
      continue;
    }
    if (cur.pos.r !== prev.pos.r || cur.pos.c !== prev.pos.c) {
      enqueueMove(uid, prev.pos, cur.pos, cur.snap);
    }
    if (cur.snap.hp < prev.snap.hp) queueUnitFx(uid, cur.snap.hp <= 0 ? "hit" : "hit");
    else if (cur.snap.hp > prev.snap.hp) queueUnitFx(uid, "heal");
    else if ((cur.snap.shield || 0) < (prev.snap.shield || 0)) queueUnitFx(uid, "guard");
  }
  visualPositions = now;
}
function enqueueMove(uid, from, to, snap) {
  if(snap?.heroId==="trickster"){cardFX("scatter",from);cardFX("return",to)}
  const q = moveQueues.get(uid) || [];
  q.push({ from, to, snap });
  while (q.length > 4) q.shift();
  moveQueues.set(uid, q);
  if (!activeMoveUids.has(uid)) startNextMove(uid);
}
function startNextMove(uid) {
  const q = moveQueues.get(uid);
  if (!q || !q.length) {
    activeMoveUids.delete(uid);
    moveQueues.delete(uid);
    showVisualUnit(uid);
    return;
  }
  activeMoveUids.add(uid);
  const mv = q.shift();
  if (!q.length) moveQueues.delete(uid);
  hideVisualUnit(uid);
  if (visualReduce()) {
    activeMoveUids.delete(uid);
    showVisualUnit(uid);
    return;
  }
  const cells = boardEl.querySelectorAll(".cell");
  const aCell = cells[mv.from.r * SIZE + mv.from.c];
  const bCell = cells[mv.to.r * SIZE + mv.to.c];
  if (!aCell || !bCell) {
    setTimeout(() => startNextMove(uid), 0);
    return;
  }
  const ar = aCell.getBoundingClientRect();
  const br = bCell.getBoundingClientRect();
  const style = window.HeroVisuals ? window.HeroVisuals.moveStyle(mv.snap.heroId) : { color: "#93c5fd", dur: 320, tilt: 4, dash: false };
  const path = movePathCells(mv.from, mv.to);
  const ghost = buildUnit(mv.snap);
  ghost.classList.add("unit-move-ghost");
  ghost.style.position = "fixed";
  ghost.style.left = ar.left + "px";
  ghost.style.top = ar.top + "px";
  ghost.style.width = ar.width + "px";
  ghost.style.height = ar.height + "px";
  ghost.style.margin = "0";
  ghost.style.zIndex = "40";
  getGhostLayer().appendChild(ghost);
  const token = visualFxToken;
  const anims = [];
  const n = path.cells.length;
  for (let i = 0; i < n; i++) {
    const p = path.cells[i];
    const cCell = cells[p.r * SIZE + p.c];
    if (!cCell) continue;
    const cr = cCell.getBoundingClientRect();
    const dx = cr.left - ar.left, dy = cr.top - ar.top;
    const t = n > 1 ? i / (n - 1) : 0;
    const mid = t > 0 && t < 1;
    const dxDir = Math.sign(mv.to.c - mv.from.c);
    const rot = path.blink ? 0 : (dxDir !== 0 ? dxDir * style.tilt * 0.5 : 0);
    let frame = { offset: t, transform: "translate3d(" + dx + "px," + dy + "px,0) rotate(" + rot + "deg) scale(" + (mid ? 0.96 : 1) + ")", opacity: 1, easing: "cubic-bezier(.2,.8,.25,1)" };
    if (path.blink && n === 2) {
      if (i === 0) frame = { offset: 0, transform: "translate3d(0,0,0) scale(1)", opacity: 1 };
      else frame = { offset: 1, transform: "translate3d(" + dx + "px," + dy + "px,0) scale(1)", opacity: 1 };
    }
    anims.push(frame);
  }
  if (path.blink && anims.length === 2) {
    anims.splice(1, 0, { offset: 0.45, opacity: 0.05, transform: "translate3d(" + ((br.left - ar.left) * 0.45) + "px," + ((br.top - ar.top) * 0.45) + "px,0) scale(.82)" });
    anims.splice(2, 0, { offset: 0.55, opacity: 1, transform: "translate3d(" + ((br.left - ar.left) * 0.55) + "px," + ((br.top - ar.top) * 0.55) + "px,0) scale(.9)" });
  }
  if (window.BFX) {
    try {
      const fn = window.BFX.heroMove || window.BFX.move;
      fn({ from: mv.from, to: mv.to, color: style.color, dash: style.dash, blink: path.blink, heroId: mv.snap.heroId });
    } catch (e) { /* 表现层失败不影响逻辑 */ }
  }
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (ghost.parentNode) ghost.parentNode.removeChild(ghost);
    if (token !== visualFxToken) { showVisualUnit(uid); return; }
    if (!path.blink) {
      bCell.classList.add("cell-move-land");
      setTimeout(() => bCell.classList.remove("cell-move-land"), 320);
      if (window.BFX && style.dur >= 400) { try { window.BFX.shake(2); } catch (e) { /* ignore */ } }
    }
    if (moveQueues.has(uid) && moveQueues.get(uid).length) setTimeout(() => startNextMove(uid), 24);
    else {
      activeMoveUids.delete(uid);
      showVisualUnit(uid);
    }
  };
  try {
    const anim = ghost.animate(anims, { duration: style.dur, easing: "cubic-bezier(.22,.8,.28,1)", fill: "forwards" });
    anim.onfinish = finish;
    anim.oncancel = finish;
    setTimeout(() => { if (!finished) finish(); }, style.dur + 420);
  } catch (e) {
    finish();
  }
}
function spawnDeathGhost(prev) {
  if(prev?.snap?.heroId==="trickster")cardFX("scatter",prev.pos);
  if (!prev || !prev.snap || visualReduce()) return;
  const cells = boardEl.querySelectorAll(".cell");
  const cell = cells[prev.pos.r * SIZE + prev.pos.c];
  if (!cell) return;
  const r = cell.getBoundingClientRect();
  const ghost = buildUnit(prev.snap);
  ghost.classList.add("unit-death-ghost");
  ghost.style.position = "fixed";
  ghost.style.left = r.left + "px";
  ghost.style.top = r.top + "px";
  ghost.style.width = r.width + "px";
  ghost.style.height = r.height + "px";
  ghost.style.margin = "0";
  ghost.style.zIndex = "41";
  getGhostLayer().appendChild(ghost);
  try {
    const anim = ghost.animate([
      { opacity: 1, transform: "translateY(0) scale(1) rotate(0deg)", filter: "blur(0)" },
      { opacity: 0.7, transform: "translateY(-6px) scale(1.04) rotate(-2deg)", filter: "blur(0)" },
      { opacity: 0, transform: "translateY(-16px) scale(.55) rotate(5deg)", filter: "blur(2px)" },
    ], { duration: 620, easing: "ease-out", fill: "forwards" });
    anim.onfinish = () => { if (ghost.parentNode) ghost.parentNode.removeChild(ghost); };
    anim.oncancel = () => { if (ghost.parentNode) ghost.parentNode.removeChild(ghost); };
  } catch (e) {
    if (ghost.parentNode) ghost.parentNode.removeChild(ghost);
  }
}

function render() {
  detectVisualDeltas();
  const info = computeFlankInfo();
  boardEl.classList.toggle("turn-p1", phase === "battle" && currentPlayer === 1);
  boardEl.classList.toggle("turn-p2", phase === "battle" && currentPlayer === 2);
  const allUnits = unitsOf(1).concat(unitsOf(2));
  boardEl.innerHTML = "";
  boardEl.style.setProperty("--cols", SIZE);

  // 阿修罗·剑圣：预计算待突进的路径格与命中格（用于高亮）
  const dashPaths = new Set();
  const dashHits = new Set();
  if (skillMode && dashOptions.length) {
    for (const o of dashOptions) {
      if (Array.isArray(o.path)) {
        // 追猎第一段：高亮整条飞镖路径（贯穿到边界）
        for (const [rr, cc] of o.path) dashPaths.add(rr + "_" + cc);
      } else if (o.dir && selected) {
        const [dr, dc] = o.dir;
        for (let k = 1; k <= 3; k++) {
          const rr = selected.r + dr * k;
          const cc = selected.c + dc * k;
          if (!inBounds(rr, cc) || isPillar(board[rr][cc])) break;
          dashPaths.add(rr + "_" + cc);
          if (o.dest && rr === o.dest.r && cc === o.dest.c) break;
        }
      }
      for (const h of (o.hits || [])) dashHits.add(h.r + "_" + h.c);
    }
  }

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const cell = document.createElement("div");
      cell.className = "cell territory-p" + territoryOf(c);

      if (phase === "placement" && territoryOf(c) === mySide() && !board[r][c]) {
        cell.classList.add("selectable");
      }
      if (selected && selected.r === r && selected.c === c) cell.classList.add("selected");

      const isMove = isTarget(moveTargets, r, c);
      const isAtk = isTarget(attackTargets, r, c);
      const isSkill = skillMode && isTarget(skillTargets, r, c);
      if (isMove) cell.classList.add("move-target");
      if (isAtk) cell.classList.add("attack-target");
      if (isSkill) cell.classList.add("skill-target");
      if (dashPaths.has(r + "_" + c)) cell.classList.add("dash-path");
      if (dashHits.has(r + "_" + c)) cell.classList.add("dash-hit");
      if (talismanMode && isTarget(talismanTargets, r, c)) cell.classList.add("tz-target");
      if (dragonMoveUnit && isTarget(dragonMoveTargets, r, c)) cell.classList.add("move-target");

      // 鹰佐·雷鸣刀：雷刀是不占格的独立战场标记（绘制在棋子下方，不阻挡任何东西）
      const bladeOwner = allUnits.find((v) => v.rbBlade && v.rbBlade.r === r && v.rbBlade.c === c);
      if (bladeOwner) {
        cell.classList.add("rb-blade-cell");
        const bo = document.createElement("div");
        bo.className = "rb-blade-obj";
        bo.title = "雷刀：不占格、不阻挡；雷鸣刀第三段会从鹰佐位置向此格引雷";
        bo.textContent = "⚡";
        cell.appendChild(bo);
      }

      const u = board[r][c];
      // 毒雾是地面层（不阻挡棋子，先绘制，棋子在其上方）
      const mm = mistAt(r, c);
      if (mm) {
        cell.classList.add("mist-cell");
        cell.appendChild(buildMistObj(mm));
      }
      const bf = blackFlameAt(r, c);
      if (bf) {
        cell.classList.add("blackflame-cell");
        cell.appendChild(buildBlackFlameObj(bf));
      }
      // 牧师·神圣加护：金色领域地面层，不阻挡单位
      const holyD = holyDomains.find((d) => d.cells.some(([hr, hc]) => hr === r && hc === c));
      if (holyD) {
        cell.classList.add("holy-domain-cell");
        if (holyD.center.r === r && holyD.center.c === c) cell.classList.add("holy-domain-center");
        const hd = document.createElement("span");
        hd.className = "holy-domain-layer";
        hd.title = "神圣加护领域：己方英雄获得 0.5 格挡，剩余 " + holyD.turns + " 回合";
        hd.innerHTML = '<i class="holy-rune">✦</i><i class="holy-ring"></i>';
        cell.appendChild(hd);
      }
      // 元素法师：火焰 / 风眼场地（不占格、不阻挡）
      const eField = elementFields.find((f) => f.r === r && f.c === c);
      if (eField) {
        cell.classList.add("element-field-cell", eField.kind === "fire" ? "fire-field-cell" : "wind-field-cell");
        const ef = document.createElement("span");
        ef.className = "element-field-obj " + eField.kind;
        ef.title = (eField.kind === "fire" ? "火焰领域" : "风眼") + "：剩余 " + eField.turns + " 回合";
        ef.innerHTML = '<i>' + (eField.kind === "fire" ? "🔥" : "🌪") + '</i><b>' + eField.turns + "</b>";
        cell.appendChild(ef);
      }
      // 亡灵之主：死亡十字架是地面层，不占格、不阻挡
      const deathCrosses = crossesAt(r, c);
      if (deathCrosses.length) {
        cell.classList.add("death-cross-cell");
        const cl = document.createElement("span");
        cl.className = "death-cross-layer";
        cl.innerHTML = deathCrosses.map(() => '<i class="death-cross">✝</i>').join("");
        cl.title = "死亡十字架：不占格、不阻挡；可被亡语复活移除，或被亡灵军团转化为小亡灵";
        cell.appendChild(cl);
      }
      // 时间行者：时空锚点不占格、不阻挡；即使格子上有单位也显示在棋子下方
      const timeAnchor = timeAnchors.find((a) => a.r === r && a.c === c);
      if (timeAnchor) {
        cell.classList.add("time-anchor-cell");
        const ta = document.createElement("span");
        ta.className = "time-anchor-mark " + (timeAnchor.kind === "void" ? "anchor-void" : "anchor-rift");
        ta.title = "时空锚点：不占格、不阻挡。锚点存在时，时间行者不会死亡，回归后保护解除。";
        ta.innerHTML = '<i class="anchor-ring"></i><b class="anchor-core">✦</b><em class="anchor-label">' + (timeAnchor.kind === "void" ? "破空" : "裂空") + "</em>";
        cell.appendChild(ta);
      }
      // 天罚：双方可见的金色 3×3 预警法阵与倒计时
      const meteorZones = meteors.filter((m) => Math.abs(r - m.r) <= (m.radius == null ? 1 : m.radius) && Math.abs(c - m.c) <= (m.radius == null ? 1 : m.radius));
      if (meteorZones.length) {
        cell.classList.add("meteor-zone");
        const mz = document.createElement("span");
        mz.className = "meteor-zone-mark";
        mz.setAttribute("aria-hidden", "true");
        cell.appendChild(mz);
      }
      const centerMeteor = meteors.find((m) => m.r === r && m.c === c);
      if (centerMeteor) {
        cell.classList.add("meteor-center");
        const mw = document.createElement("span");
        mw.className = "meteor-warn";
        mw.title = "天罚预警：陨星将在 " + centerMeteor.turns + " 个完整对手回合后坠落，3×3 范围内敌人受到 " + centerMeteor.damage + " 点伤害";
        mw.innerHTML = '<i class="meteor-star">☄</i><b class="meteor-count">' + centerMeteor.turns + "</b>";
        cell.appendChild(mw);
      }
      if (isHammer(u)) {
        cell.classList.add("hammer-cell");
        cell.appendChild(buildHammerObj(u));
      } else if (isTitanPart(u)) {
        cell.classList.add("titan-part-cell");
        // Keep legal contact cells visible above the 2x2 portrait.
        if (isAtk || isSkill || isMove) {
          cell.style.zIndex = "7";
          cell.style.background = "transparent";
        }
      } else if (isSword(u)) {
        cell.classList.add("sword-cell");
        cell.appendChild(buildSwordObj());
      } else if (isPillar(u)) {
        cell.classList.add("pillar-cell");
        cell.appendChild(buildPillarObj(u));
      } else if (isMirror(u)) {
        if (isMirrorDisguised(u)) {
          cell.classList.add("mirror-disguised-cell");
          cell.appendChild(buildUnit(mirrorViewUnit(u)));
        } else {
          cell.classList.add("mirror-cell");
          cell.appendChild(buildMirrorObj(u));
        }
      } else if (u) {
        if (phase === "battle" && u.player === currentPlayer && u.frozen <= 0 && !isTimeStopped(u)) {
          cell.classList.add("selectable");
        }
        const d = info.get(u.uid);
        if (d && d.flanked) cell.classList.add("flanked");
        else if (d && d.base && d.protected) cell.classList.add("protected-unit");
        if (hasSuperArmor(u)) cell.classList.add("superarmor");
        if (holyDomainAt(u)) cell.classList.add("unit-blocked");
        const bzStage = berserkerStage(u);
        if (bzStage > 0) cell.classList.add("berserk-stage-" + bzStage);
        if (isTitan(u)) cell.classList.add("titan-anchor-cell", "titan-mode");
        if (u.hammerBuff) cell.classList.add("hammer-buffed");
        if (u.guardMark) cell.classList.add("guard-marked");
        if (u.bondGuardianUid != null || u.bondTargetUid != null) cell.classList.add("bonded");
        if (u.waterGuard) cell.classList.add("water-guarded");
        if (u.inheritedElement) cell.classList.add("element-inherited");
        if (u.statuses && u.statuses.soulMark && u.statuses.soulMark.turns > 0) cell.classList.add("soul-marked");
        if (u.soulDebt > 0) cell.classList.add("soul-debt");
        if (isWolfking(u)) cell.classList.add(u.wolfForm === "wolf" ? "wolf-form" : "wolf-human-form");
        if (isDragonknight(u)) cell.classList.add(u.dragonForm === "ice" ? "dragon-ice" : u.dragonForm === "fire" ? "dragon-fire" : "dragon-human");
        if (u.chaseMark) cell.classList.add("chase-marked");
        if (isStealthed(u)) cell.classList.add("stealth-unit");
        if (u.ravenBuff) cell.classList.add("raven-buffed");
        if (u.metalBuff) cell.classList.add("metal-buffed");
        if (u.metalTide > 0) cell.classList.add("metal-tide");
        if (isRooted(u)) cell.classList.add("rooted");
        if (isMeditating(u)) cell.classList.add("meditating");
        if (isCrowForm(u)) cell.classList.add("crow-form");
        if (isTimeStopped(u)) cell.classList.add("time-stopped");

        cell.appendChild(buildUnit(u));
        if (isTimeStopped(u)) {
          const tm = document.createElement("span");
          tm.className = "time-stop-mark";
          tm.title = "时间停止：本回合无法行动，所有回合计时暂停";
          tm.innerHTML = '<span class="time-stop-clock">⏳</span><span class="time-stop-text">时停</span>';
          cell.appendChild(tm);
        }
        // 鹰佐：朝向指示（上/下/左/右）
        if (u.heroId === "eagle" || u.heroId === "susanoo") {
          const fd = faceDir(u);
          const arrow = fd[0] === 1 ? "↓" : fd[0] === -1 ? "↑" : fd[1] === 1 ? "→" : "←";
          const fa = document.createElement("span");
          fa.className = "facing-arrow";
          fa.title = "鹰佐当前朝向：" + faceName(u);
          fa.textContent = arrow;
          cell.appendChild(fa);
        }

        // 夹击 / 保护 徽标
        if (d && d.flanked) {
          const b = document.createElement("span");
          b.className = "badge-cell flank";
          b.textContent = "夹击×" + d.count;
          cell.appendChild(b);
        } else if (d && d.base && d.protected) {
          const b = document.createElement("span");
          b.className = "badge-cell guarded";
          b.textContent = "护";
          cell.appendChild(b);
        }
        if ((u.dragonMoves || 0) > 0) {
          const b = document.createElement("span");
          b.className = "badge-cell dragon";
          b.textContent = "龙胆" + u.dragonMoves;
          cell.appendChild(b);
        }
        if ((u.empowerTurns || 0) > 0) {
          const b = document.createElement("span");
          b.className = "badge-cell empower";
          b.textContent = "强化" + u.empowerTurns;
          cell.appendChild(b);
        }
        if (isTitan(u)) {
          const b = document.createElement("span");
          b.className = "badge-cell titan";
          b.textContent = "泰坦 " + (u.titanTurns || 0);
          cell.appendChild(b);
        }
        if (u.hammerBuff) {
          const b = document.createElement("span");
          b.className = "badge-cell hammer";
          b.textContent = "锤击+1";
          cell.appendChild(b);
        }
        if (u.guardMark) {
          const b = document.createElement("span");
          b.className = "guard-mark-glyph";
          b.title = "舍身守护：下一次伤害由护卫承担";
          b.textContent = "🛡";
          cell.appendChild(b);
        }
        if (u.bondGuardianUid != null || u.bondTargetUid != null) {
          const b = document.createElement("span");
          b.className = "bond-glyph";
          b.title = "命运羁绊";
          b.textContent = "💫";
          cell.appendChild(b);
        }
        if (u.waterGuard) {
          const b = document.createElement("span");
          b.className = "water-guard-glyph";
          b.title = "水之庇护：无敌且无法行动";
          b.textContent = "💧";
          cell.appendChild(b);
        }
        if (u.inheritedElement && ELEMENTS[u.inheritedElement]) {
          const b = document.createElement("span");
          b.className = "element-glyph";
          b.title = "归一·" + ELEMENTS[u.inheritedElement].name;
          b.textContent = ELEMENTS[u.inheritedElement].icon;
          cell.appendChild(b);
        }
        if (u.statuses && u.statuses.soulMark && u.statuses.soulMark.turns > 0) {
          const b = document.createElement("span");
          b.className = "soul-mark-glyph";
          b.title = "灵魂烙印：攻击 -0.5";
          b.textContent = "🔗";
          cell.appendChild(b);
        }
        if (u.soulDebt > 0) {
          const b = document.createElement("span");
          b.className = "soul-debt-glyph";
          b.title = "灵魂债务 " + u.soulDebt + "/3";
          b.textContent = "🔮" + u.soulDebt;
          cell.appendChild(b);
        }
        if (isWolfking(u)) {
          const b = document.createElement("span");
          b.className = "wolf-form-glyph";
          b.title = u.wolfForm === "wolf" ? "狼形态" : "人形态";
          b.textContent = u.wolfForm === "wolf" ? "🐺" : "🌙";
          cell.appendChild(b);
        }
        if (isDragonknight(u)) {
          const b = document.createElement("span");
          b.className = "dragon-form-glyph";
          b.title = u.dragonPending ? "龙魂待选择" : u.dragonForm === "ice" ? "冰龙形态" : u.dragonForm === "fire" ? "火龙形态" : "人形态";
          b.textContent = u.dragonPending ? "🐉" : u.dragonForm === "ice" ? "❄️" : u.dragonForm === "fire" ? "🔥" : "🐉";
          cell.appendChild(b);
        }
        if (u.divineSkill) {
          const b = document.createElement("span");
          b.className = "divine-skill-glyph";
          b.title = "请神令：" + (u.divineFrom ? u.divineFrom.name + "·" : "") + u.divineSkill.name;
          b.innerHTML = window.HeroVisuals ? window.HeroVisuals.skillIcon(u.divineSkill.type) : "✦";
          cell.appendChild(b);
        }
      }

      // 目标高亮覆盖层（盖在单位之上，保证可见）
      if (isMove || isAtk || isSkill) {
        const ov = document.createElement("div");
        ov.className = "target-overlay " + (isSkill ? "ov-skill" : isAtk ? "ov-atk" : "ov-move");
        if (!unitAt(r, c) && !isHammer(u)) ov.classList.add("ov-empty");
        cell.appendChild(ov);
      }

      // 普通攻击预览：显示本次攻击的伤害与是否夹击（2×2 目标按锚点计算）
      if (isAtk) {
        const atkU = unitAt(r, c);
        if (!atkU) { /* 目标格无单位 */ }
        else {
          const d = info.get(atkU.uid);
          const prev = document.createElement("span");
          prev.className = "atk-preview";
          if (isTitan(atkU)) {
            prev.textContent = "减伤50%";
          } else if (d && d.flanked) {
            prev.classList.add("flank");
            prev.textContent = "夹击×" + d.count + " -" + (BASE_ATTACK + d.bonus);
          } else if (d && d.base && d.protected) {
            prev.classList.add("guard");
            prev.textContent = "护 -" + BASE_ATTACK;
          } else {
            prev.textContent = "-" + BASE_ATTACK;
          }
          cell.appendChild(prev);
        }
      }

      // 飘字特效
      const f = fx.find((item) => item.r === r && item.c === c);
      if (f) {
        const fe = document.createElement("span");
        fe.className = "fx " + f.kind;
        fe.textContent = f.text;
        cell.appendChild(fe);
      }

      cell.addEventListener("click", () => onCellClick(r, c));
      if(zhou.length||skillSub?.kind==="zhou"){
        const mark=(txt,style)=>{
          const tag=document.createElement("span");
          tag.style.cssText="position:absolute;pointer-events:none;z-index:12;color:#fff4c5;font:bold 12px sans-serif;text-shadow:0 1px 3px black;"+style;
          tag.textContent=txt;cell.appendChild(tag);return tag;
        };
        for(const x of zhou){
          if(x.cells?.some(p=>zhouMatch(p,{r,c}))){
            mark("","inset:0;box-shadow:inset 0 -10px 18px #fb4706bb,inset 0 0 3px 2px #ffa34b;border-radius:8px");
            for(let i=0;i<7;i++){
              const f=mark("","bottom:4%;width:15%;left:"+i*14+"%;height:"+(i%2?28:42)+"%;background:linear-gradient(#d2110400,#fa3e03 48%,#ffc22e 80%,#fff4ac);clip-path:polygon(0 100%,9% 50%,38% 64%,29% 0,95% 56%,100% 100%);opacity:.78;transform-origin:bottom");
              if(!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)f.animate?.([{transform:"scaleY(.52) skewX(9deg)"},{transform:"scaleY(1.35) skewX(-12deg)"}],{duration:370+i*37,delay:-231*i,iterations:Infinity,direction:"alternate"});
            }
            mark("🔥"+x.turns,"right:3%;top:3%;background:#681907dc;border-radius:5px;padding:2px");
          }
          if(x.ids?.includes(board[r][c]?.uid)&&!hiddenFrom(board[r][c],mySide())){
            mark("⛓️"+x.turns,"right:2%;top:28%;padding:3px;border:1px solid #eab66d;border-radius:6px;background:#381519");
            for(let i=0;i<8;i++)mark("","top:"+(36+3*i)+"%;left:"+i*12+"%;width:16%;height:7%;border:2px solid "+(i%2?"#c28b54":"#e6e0cd")+";border-radius:45%;transform:rotate(14deg);box-shadow:0 1px 3px #341200");
          }
        }
        if(skillSub?.kind==="zhou"&&zhouMatch(skillSub,{r,c}))mark("①","inset:0;border:3px solid #ffd366;font-size:22px;border-radius:9px");
      }
      boardEl.appendChild(cell);
    }
  }

  for(const x of zhou)if(x.ids){
    const pair=x.ids.map(id=>zhouLocal().find(id));
    if(pair.some(e=>!e||hiddenFrom(e,mySide())))continue;
    const [a,b]=pair.map(e=>findPos(e));
    const dx=b.c-a.c,dy=b.r-a.r,len=Math.hypot(dx,dy);
    const cord=document.createElement("span");
    cord.style.cssText="position:absolute;pointer-events:none;z-index:10;left:"+((a.c+.5)*100/6)+"%;top:"+((a.r+.5)*100/6)+"%;width:"+(len*100/6)+"%;height:6px;transform-origin:0 50%;transform:rotate("+Math.atan2(dy,dx)+"rad);background:repeating-linear-gradient(90deg,#351519 0 2px,#ffe4ab 2px 4px,#966338 4px 9px,#fff6d4 9px 11px);box-shadow:0 0 6px #f43;opacity:.85;border-radius:5px";
    boardEl.appendChild(cord);
  }
  fx = []; // 飘字为一次性特效，渲染后清空
  updatePanel(info);
  // 表现层：棋盘重建后校正画布尺寸/坐标（仅尺寸变化时才真正重置，不会打断正在播放的特效）
  if (window.BFX) {
    window.BFX.sync();
    // 正在选目标 / 显示可操作范围时，让战场印记进一步变淡，避免盖住高亮
    window.BFX.setTargeting(!!(selected && (skillMode || talismanMode ||
      moveTargets.length || attackTargets.length || skillTargets.length)));
  }
  // 逻辑坐标已更新：隐藏正在做视觉移动的真实棋子，并播放角色动作
  applyGhostedState();
  flushUnitFxQueue();
  document.body.classList.toggle("reduce-visuals", visualReduce());
  syncDragonChoiceModal();
  syncDivineOfferPanel();
  if (window.BattlefieldScenes) window.BattlefieldScenes.decorate();
  if (window.GameTutorial && window.GameTutorial.afterRender) window.GameTutorial.afterRender();
}

function updateRoster() {
  if (phase !== "placement") {
    heroRosterEl.classList.add("hidden");
    return;
  }
  heroRosterEl.classList.remove("hidden");
  const online = gameMode === "online";
  const local = gameMode === "local";
  const me = mySide();
  const used = placedIds[me] || [];
  // 联机混合卡槽：英雄池 + 3 张选将卡中抽出 3 个槽位，按抽到的顺序展示。
  if (online && onlineCardSlots.length && !wildcardMode) {
    const titleEl0 = heroRosterEl.querySelector(".roster-title");
    if (titleEl0) titleEl0.textContent = "开局随机卡槽：英雄卡 / 选将卡（选将卡剩余 " + onlineWildcards + " 张）";
    rosterListEl.innerHTML = "";
    for (const slot of onlineCardSlots) {
      if (slot.type === "hero") {
        const h = heroDef(slot.heroId);
        if (!h) continue;
        const card = document.createElement("button");
        card.type = "button";
        card.className = "hero-option";
        card.dataset.hero = h.id;
        if (window.HeroVisuals) window.HeroVisuals.applyVars(card, h.id);
        const isUsed = slot.used || used.includes(h.id);
        if (isUsed) card.classList.add("used");
        if (pendingHero === h.id) card.classList.add("active");
        card.disabled = isUsed;
        card.title = h.name + "｜" + h.tag + "\n技能【" + h.skill.name + "】：" + h.skill.desc;
        card.innerHTML =
          '<span class="ho-portrait">' + (window.HeroVisuals ? window.HeroVisuals.portraitHTML(h.id, "mini") : h.icon) + "</span>" +
          '<span class="ho-name">' + h.name + "</span>" +
          '<span class="ho-hp">♥ ' + h.hp + "</span>";
        card.addEventListener("click", () => {
          if (isUsed) return;
          pendingHero = h.id;
          pendingWildcard = false;
          wildcardMode = false;
          render();
        });
        rosterListEl.appendChild(card);
      } else if (slot.type === "wildcard") {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "hero-option wildcard-card";
        if (slot.used) card.classList.add("used");
        card.disabled = !!slot.used;
        card.innerHTML =
          '<span class="ho-icon">🎟</span>' +
          '<span class="ho-name">选将卡</span>' +
          '<span class="ho-hp">' + (slot.used ? "已用" : "任选") + "</span>";
        card.title = slot.used ? "该选将卡已使用" : "选将卡：从全部英雄中任选一名";
        card.addEventListener("click", () => {
          if (slot.used) return;
          wildcardMode = true;
          pendingWildcard = false;
          render();
        });
        rosterListEl.appendChild(card);
      }
    }
    return;
  }
  let list;
  let wildCount = 0;
  if (online) {
    list = (wildcardMode
      ? HEROES
      : (onlinePool && onlinePool.length ? onlinePool.map((id) => heroDef(id)).filter(Boolean) : HEROES));
    wildCount = onlineWildcards;
  } else if (local) {
    wildCount = wildcards[me] || 0;
    list = wildcardMode ? HEROES : (localPools[me] || []).map((id) => heroDef(id)).filter(Boolean);
  } else {
    list = HEROES;
  }
  const titleEl = heroRosterEl.querySelector(".roster-title");
  if (titleEl) {
    if (online) titleEl.textContent = wildcardMode
      ? "🎟 选将卡：点击任意英雄直接选择（剩余 " + wildCount + " 张）"
      : "你的候选英雄（服务器随机）+ 选将卡 ×" + wildCount + "（可任选英雄）";
    else if (local) titleEl.textContent = wildcardMode
      ? "🎟 选将卡：点击任意英雄直接选择（剩余 " + wildCount + " 张）"
      : "本局抽取的候选英雄（每方 3 名）+ 选将卡 ×" + wildCount;
    else titleEl.textContent = "选择要放置的英雄（每方不可重复）";
  }
  rosterListEl.innerHTML = "";
  for (const h of list) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "hero-option";
    card.dataset.hero = h.id;
    if (window.HeroVisuals) window.HeroVisuals.applyVars(card, h.id);
    const isUsed = used.includes(h.id);
    if (isUsed) card.classList.add("used");
    if (pendingHero === h.id) card.classList.add("active");
    card.disabled = isUsed;
    card.title = h.name + "｜" + h.tag + "\n技能【" + h.skill.name + "】：" + h.skill.desc;
    card.innerHTML =
      '<span class="ho-portrait">' + (window.HeroVisuals ? window.HeroVisuals.portraitHTML(h.id, "mini") : h.icon) + "</span>" +
      '<span class="ho-name">' + h.name + "</span>" +
      '<span class="ho-hp">♥ ' + h.hp + "</span>";
    card.addEventListener("click", () => {
      pendingHero = h.id;
      pendingWildcard = wildcardMode; // 从选将卡模式选中 → 放置时消耗一张
      wildcardMode = false;
      render();
    });
    rosterListEl.appendChild(card);
  }
  // 选将卡：本地双人 / 联机都可用（任选一名英雄）
  if (local || online) {
    for (let i = 0; i < 3; i++) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "hero-option wildcard-card";
      if (wildcardMode) card.classList.add("active");
      card.disabled = wildCount <= 0;
      card.innerHTML =
        '<span class="ho-icon">🎟</span>' +
        '<span class="ho-name">选将卡</span>' +
        '<span class="ho-hp">×' + wildCount + "</span>";
      card.title = "选将卡：任选一名英雄（剩余 " + wildCount + " 张）";
      card.addEventListener("click", () => {
        if (wildCount <= 0) return;
        wildcardMode = !wildcardMode;
        pendingWildcard = false;
        render();
      });
      rosterListEl.appendChild(card);
    }
  }
}

function updateHeroCard() {
  const u = selected ? board[selected.r][selected.c] : null;
  if (!u) {
    heroCardEl.className = "hero-card empty";
    heroCardEl.innerHTML = '<div class="muted">点击己方英雄查看属性与技能</div>';
    return;
  }
  const def = heroDef(u.heroId);
  heroCardEl.className = "hero-card p" + u.player;
  const skillHtml = unitSkills(u).map((sk, i) => {
    const isP = isPassiveSkill(sk);
    const isCopied = u.copiedSkill && sk === u.copiedSkill;
    const isDivine = u.divineSkill && sk === u.divineSkill;
    const sl = skillUsesLeft(u, i);
    const onceUsed = sk.oncePerTurn && skillUsedThisTurn(u, i);
    const cd = trickHidden(u)?"虚实 · 保密":isP ? "被动" : (onceUsed ? "本回合已用" : (sl === Infinity ? "∞" : (sl > 0 ? "剩 " + sl : "已用尽")));
    const meta = trickHidden(u)?"虚实 · 剩余次数不可见":(isCopied && u.copiedFrom
      ? "窃取来源：" + u.copiedFrom.name + " · 独立次数 · "
      : "") + (isDivine && u.divineFrom
      ? "请神来源：" + u.divineFrom.name + " · 独立次数 · "
      : "") + (isP
      ? "被动（常驻）"
      : ((sk.perTurn || sk.oncePerTurn)
          ? "每回合 " + (sk.perTurn || 1) + " 次" + (onceUsed ? "（本回合已用）" : "") + " · 本局剩余 " + (sl === Infinity ? "∞" : sl + " / " + sk.uses) + " 次"
          : "本局剩余 " + (sl === Infinity ? "∞" : sl + " / " + sk.uses) + " 次")) +
        (sk.free ? " · 不消耗行动" : "") +
        (sk.costSwords ? " · 消耗剑 " + sk.costSwords : "") + " · 释放条件：" + (sk.condition || "无");
    return '<div class="hc-skill">' +
      '<div class="hc-skill-name">' + (window.HeroVisuals ? window.HeroVisuals.skillIcon(sk.type) : "") + '【' + sk.name + '】 <span class="hc-cd ' + (trickHidden(u)||isP || sl === Infinity || sl > 0 ? "ready" : "cool") + '">' + cd + "</span></div>" +
      '<div class="hc-skill-desc">' + sk.desc + "</div>" +
      '<div class="hc-skill-meta">' + meta + "</div></div>";
  }).join("");
  const chips = [];
  if (u.heroId === "lone") {
    chips.push(isLoneActive(u)
      ? '<span class="chip lone">🐺 孤胆生效：伤害 +1 · 霸体 · 免疫夹击</span>'
      : '<span class="chip">🐺 孤胆未生效（九宫格内有友军）</span>');
    chips.push('<span class="chip ' + (u.lockUsed ? "" : "lone") + '">' + (u.lockUsed ? "锁血：已使用" : "锁血：可用") + "</span>");
  }
  const bStage = berserkerStage(u);
  if (bStage > 0) {
    const fx = [];
    if (bStage >= 1) fx.push("普攻 +1");
    if (bStage >= 2) fx.push("霸体");
    if (bStage >= 3) fx.push("格挡 0.5");
    if (bStage >= 4) fx.push("普攻再 +1");
    chips.push('<span class="chip berserk">🪓 狂化：' + fx.join(" · ") + "</span>");
  } else if (u.heroId === "berserker") {
    chips.push('<span class="chip">🪓 狂化未触发（生命 > 4）</span>');
  }
  if (holyDomainAt(u)) chips.push('<span class="chip holy">✨ 神圣加护：格挡 0.5</span>');
  if (isTitan(u)) chips.push('<span class="chip">🗿 泰坦形态：2×2 · 减伤 50% · 免疫夹击 · 剩 ' + (u.titanTurns || 0) + ' 回合</span>');
  if (u.hammerBuff) chips.push('<span class="chip">🔨 战争之锤强化：下一次普攻 +1</span>');
  if (u.guardMark) chips.push('<span class="chip">🛡 舍身守护：下一次伤害转移给护卫（剩余 ' + Math.max(1, (u.guardMark.untilTurn || turnSerial + 1) - turnSerial) + ' 回合）</span>');
  if (u.bondGuardianUid != null) chips.push('<span class="chip">💫 命运羁绊：致命伤害时与护卫换位</span>');
  if (u.bondTargetUid != null) chips.push('<span class="chip">💫 命运羁绊：守护着另一名友军</span>');
  if (u.inheritedElement && ELEMENTS[u.inheritedElement]) chips.push('<span class="chip">' + ELEMENTS[u.inheritedElement].icon + ' 归一·' + ELEMENTS[u.inheritedElement].name + (u.inheritedElementUsed ? "（已使用）" : "（1 次）") + '</span>');
  if (u.waterGuard) chips.push('<span class="chip">💧 水之庇护：无敌 · 无法行动 · 下回合开始时反击</span>');
  if (u.statuses && u.statuses.soulMark && u.statuses.soulMark.turns > 0) chips.push('<span class="chip">🔗 灵魂烙印：攻击 -0.5 · 剩 ' + u.statuses.soulMark.turns + ' 回合</span>');
  if (u.soulDebt > 0) chips.push('<span class="chip">🔮 灵魂债务：' + u.soulDebt.toFixed(1).replace(/\.0$/, "") + ' / 3</span>');
  if (isWolfking(u)) {
    chips.push('<span class="chip">' + (u.wolfForm === "wolf" ? "🐺 狼形态" : "🌙 人形态") + '</span>');
    if (u.wolfForm === "human" && u.wolfHumanTargets?.length) chips.push('<span class="chip">本回合已穿越：' + u.wolfHumanTargets.length + ' 名敌人</span>');
    if (u.wolfForm === "wolf") chips.push('<span class="chip">狼形态行动次数：' + (u.wolfActionsLeft || 0) + '</span>');
  }
  if (isDragonknight(u)) {
    chips.push('<span class="chip">🐉 ' + (u.dragonPending ? "龙魂待选择" : u.dragonForm === "ice" ? "冰龙形态" : u.dragonForm === "fire" ? "火龙形态" : "人形态") + '</span>');
    if (isDragonForm(u)) chips.push('<span class="chip">龙形态普攻：正前方直线 2 格</span>');
  }
  if (u.divineSkill) {
    chips.push('<span class="chip divine-skill">📜 请神：' + (u.divineFrom ? u.divineFrom.name + "·" : "") + u.divineSkill.name + (u.divineSkill.type === "passive" ? "（被动）" : "（剩 " + (u.divineUses === Infinity ? "∞" : u.divineUses) + "）") + '</span>');
  }
  if (u.heroId === "mage" && u.elementsUsed && u.elementsUsed.length) chips.push('<span class="chip">五元已用：' + u.elementsUsed.map((k) => ELEMENTS[k] ? ELEMENTS[k].name : k).join(" / ") + '</span>');
  if (u.heroId === "hillking") {
    const hm = findHammer(u.player);
    if (hm) chips.push('<span class="chip">🔨 战争之锤位于 (' + (hm.r + 1) + "," + (hm.c + 1) + ')</span>');
  }
  if (u.heroId === "cleric") {
    const d = holyDomains.find((x) => x.owner === u.player);
    if (d) chips.push('<span class="chip holy">✨ 神圣加护领域：剩 ' + d.turns + " 回合</span>");
  }
  if (u.heroId === "timewalker") {
    const ta = timeAnchorFor(u);
    if (ta) {
      chips.push('<span class="chip timewalker">🌌 时空锚点：(' + (ta.r + 1) + "," + (ta.c + 1) + ") · " + (ta.kind === "void" ? "破空" : "裂空") + " · 时锚不灭生效中</span>");
    }
  }
  if (isTimeStopped(u)) chips.push('<span class="chip time-stop">⏳ 时间停止：无法行动 · 回合计时暂停</span>');
  if (u.heroId === "xiangyu") {
    chips.push(u.guixiongUsed
      ? '<span class="chip guixiong">👹 鬼雄已触发：生命锁定 1 · 普通攻击伤害 +1（绝境）</span>'
      : '<span class="chip">👹 鬼雄：未触发（首次致命伤锁血为 1，并反击九宫格 2 点）</span>');
  }
  if (u.heroId === "tiandao") {
    const wst = u.wxtStage || 0;
    chips.push('<span class="chip' + (wst ? " guixiong" : "") + '">🌀 万象天引：' +
      (wst === 0 ? "第一段待执行" : wst === 1 ? "第二段待执行（已引力汇聚）" : "第三段待执行（已万象引渡）") + "</span>");
  }
  if (u.statuses) {
    for (const k of Object.keys(u.statuses)) {
      chips.push('<span class="chip frozen">⛓ ' + (u.statuses[k].label || k) + (u.statuses[k].turns != null ? " 剩 " + u.statuses[k].turns : "") + "</span>");
    }
  }
  if (u.heroId === "asura") chips.push('<span class="chip blade">🗡 携带剑 ' + (u.swords || 0) + " 把</span>");
  if (u.heroId === "ranger") {
    const mine = meteors.filter((m) => m.owner === u.player);
    if (mine.length) {
      chips.push('<span class="chip guixiong">☄ 天罚预警 ' + mine.length + " 处：" +
        mine.map((m) => "(" + (m.r + 1) + "," + (m.c + 1) + ") " + m.turns + " 回合").join("；") + "</span>");
    }
  }
  if (u.shield > 0) chips.push('<span class="chip shield">🛡 护盾 ' + u.shield + "</span>");
  if (u.frozen > 0) chips.push('<span class="chip frozen">❄ 冰封 ' + u.frozen + "</span>");
  const passiveHtml = heroPassivesForUnit(u).filter((p) => !unitSkills(u).some((sk) => isPassiveSkill(sk) && sk.name === p.name)).map((p) =>
    '<div class="hc-skill hc-passive">' +
      '<div class="hc-skill-name">【' + p.name + '】 <span class="hc-cd ready">被动</span></div>' +
      '<div class="hc-skill-desc">' + p.desc + "</div>" +
    "</div>").join("");
  if (window.HeroVisuals) window.HeroVisuals.applyVars(heroCardEl, u.heroId, u.wolfForm || u.dragonForm);
  heroCardEl.innerHTML =
    '<div class="hc-head">' +
      '<span class="hc-icon">' + (window.HeroVisuals ? window.HeroVisuals.portraitHTML(def.id, "hc-portrait", u.wolfForm || u.dragonForm) : def.icon) + "</span>" +
      '<div class="hc-title">' +
        '<div class="hc-name">' + def.name + "</div>" +
        '<div class="hc-tag">' + def.tag + "</div>" +
      "</div>" +
      '<div class="hc-hp">' + u.hp + "/" + u.maxHp + "</div>" +
    "</div>" +
    '<div class="hc-desc">' + def.desc + "</div>" +
    '<div class="hc-row"><b>普通攻击</b> ' + BASE_ATTACK + " 点；夹击时额外 =（夹击方向数 − 1）。技能不受夹击加成。</div>" +
    skillHtml +
    passiveHtml +
    (chips.length ? '<div class="hc-chips">' + chips.join("") + "</div>" : "");
}

const returnBtn=document.getElementById("trick-release");
function mayReturn(){
  return phase==="battle"&&!onlineBlocked()&&!(gameMode==="ai"&&currentPlayer===aiPlayer)&&!!tricks[currentPlayer]?.counter?.ready;
}
returnBtn?.addEventListener("click",()=>{
  if(!mayReturn())return;
  if(dragonPendingFor(currentPlayer)){syncDragonChoiceModal();return}
  playCard(null,-1);
});
function updateSkillBar() {
  if (!skillBarEl) return;
  skillBarEl.innerHTML = "";
  const a=tricks[currentPlayer]?.counter;
  const owned=phase==="battle"&&!onlineBlocked()&&!(gameMode==="ai"&&aiPlayer===currentPlayer);
  if(returnBtn){
    const show=mayReturn();
    returnBtn.classList.toggle("hidden",!show);
    returnBtn.disabled=!show;
    if(show)returnBtn.textContent="♠ 反 · "+(a.ghost?"复活并":"")+"返还 "+Object.values(a.hits).reduce((x,y)=>x+y,0)+" 点";
  }
  const u = selected ? board[selected.r][selected.c] : null;
  if (phase !== "battle" || !u || u.player !== currentPlayer) {
    if(owned&&a?.ready)return;
    const b = document.createElement("button");
    b.className = "skill-btn";
    b.disabled = true;
    b.textContent = "释放技能";
    skillBarEl.appendChild(b);
    return;
  }
  const skills = unitSkills(u);
  skills.forEach((s, i) => {
    const b = document.createElement("button");
    b.className = "skill-btn";
    if(u.heroId==="trickster"&&i<2){if(owned)trickButtons(u,i);return}
    b.dataset.skillIdx = String(i);
    b.dataset.skillType = s.type || "";
    const isCopied = u.copiedSkill && s === u.copiedSkill;
    const isDivine = u.divineSkill && s === u.divineSkill;
    let label = "【" + s.name + "】" + (isCopied ? "·窃取" : "") + (isDivine ? "·请神" : "");
    let disabled = false;
    if (isCopied) b.title = "复制自 " + ((u.copiedFrom && u.copiedFrom.name) || "敌方") + "；使用次数独立计算";
    if (isDivine) b.title = "请神令来自 " + ((u.divineFrom && u.divineFrom.name) || "未登场英雄") + "；使用次数独立计算";
    if (isDragonknight(u) && s.type === "passive") {
      disabled = true;
      label = "被动：龙魂觉醒 · " + (u.dragonPending ? "等待选择冰/火" : isDragonForm(u) ? (u.dragonForm === "ice" ? "冰龙" : "火龙") : "未觉醒");
    } else if (isDragonknight(u) && s.type === "dragoncharge") {
      label += u.dragonPending ? " · 请先选择龙魂形态" : (isDragonForm(u) ? (u.dragonForm === "ice" ? "·冰龙·龙之冲阵" : "·火龙·龙之冲阵") : "·人形态");
      if (u.dragonPending) disabled = true;
      else if (skillBlockedByStatus(u)) { disabled = true; label += " 被【" + (actionBlockReason(u) || "控制") + "】"; }
      else if (turnActionUsed && !skillFreeFor(u, s)) { disabled = true; label += " 本回合已行动"; }
      else if (skillUsesLeft(u, i) !== Infinity && skillUsesLeft(u, i) <= 0) { disabled = true; label += " 已用尽"; }
      else label += "（剩 " + skillUsesLeft(u, i) + "）";
    } else if (isWolfking(u) && s.type === "wolfshift") {
      label += "（" + (u.wolfForm === "wolf" ? "狼→人" : "人→狼") + "）";
    } else if (isWolfking(u) && s.type === "wolfhunter" && u.wolfForm !== "wolf") {
      disabled = true;
      label += " · 人形态被动（普攻穿越）";
    } else if (isWolfking(u) && s.type === "wolffullmoon" && u.wolfForm === "wolf") {
      disabled = true;
      label += " · 狼形态被动（走走/走A·击杀刷新）";
    } else if (isPassiveSkill(s)) {
      disabled = true;
      label = "被动：" + s.name;
    } else if (skillBlockedByStatus(u)) {
      disabled = true;
      label += " 被【" + (actionBlockReason(u) || "控制") + "】";
    } else if (isCrowForm(u)) {
      disabled = true;
      label += " 鸦天狗形态";
    } else if (turnActionUsed && !skillFreeFor(u, s)) {
      disabled = true;
      label += " 本回合已行动";
    } else if (s.oncePerTurn && skillUsedThisTurn(u, i)) {
      disabled = true;
      label += " 本回合已使用";
    } else {
      const isSd2 = s.type === "shuidiao" && (u.sdStage || 0) === 1;
      const isChase2 = s.type === "chase" && (u.chaseStage || 0) === 1;
      const isWxtCombo = s.type === "wxt" && (u.wxtStage || 0) >= 1;
      const isTbCombo = s.type === "thunderblade" && (u.rbStage || 0) > 0;
      const sl = skillUsesLeft(u, i);
      if (!isSd2 && !isChase2 && !isWxtCombo && !isTbCombo && sl !== Infinity && sl <= 0) {
        disabled = true;
        label += " 已用尽";
      } else if ((s.type === "riftslash" || s.type === "voidstep") && timeAnchorFor(u)) {
        disabled = true;
        label += " · 等待锚点回归";
      } else if (s.type === "voidstep" && isRooted(u)) {
        disabled = true;
        label += " · 定身中";
      } else if (!canPaySwords(u, s)) {
        disabled = true;
        label += " 无剑可用";
      } else {
        if (s.type === "shuidiao") label += (u.sdStage || 0) === 1 ? "·第二段待释放" : "·第一段";
        if (s.type === "duanlang") label += "·原地/前进1格+九宫格";
        if (s.type === "wxt") {
          const wst = u.wxtStage || 0;
          label += wst === 0 ? "·第一段待执行" : wst === 1 ? "·第二段待执行" : "·第三段待执行";
        }
        if (s.type === "thunderblade") {
          const tst = u.rbStage || 0;
          label += tst === 0 ? "·第一段待执行" : tst === 1 ? "·第二段待执行" : "·第三段待执行";
        }
        if (s.type === "titan") label += " · 不耗步";
        if (s.type === "riftslash") label += skillMode && activeSkillIdx === i && skillSub?.kind === "rift-landing" ? " · 选相邻敌人" : isRooted(u) ? " · 仅原地斩" : " · 选落点或相邻敌人";
        if (s.type === "raikiri") label += "·选择方向";
        if (s.type === "chase") {
          // 追猎状态：可用 / 选择方向 / 选择标记目标 / 选择闪身位置
          let st;
          if (isChase2) st = (skillSub && skillSub.kind === "chase-blink") ? "选择闪身位置" : "选择标记目标";
          else st = (skillMode && activeSkillIdx === i) ? "选择方向" : "可用";
          label += "·" + st + (isChase2 ? "（不耗行动）" : "");
        }
        if (!isChase2 && !isWxtCombo && !isTbCombo && sl !== Infinity) label += "（剩 " + sl + "）";
        if (skillMode && activeSkillIdx === i) {
          label = (skillSub && (skillSub.kind === "chase-blink" || skillSub.kind === "wxt-dir-set") ? "✖ 取消选点 " : "✖ 取消 ") + label;
        }
      }
    }
    b.disabled = disabled;
    b.innerHTML = (window.HeroVisuals ? window.HeroVisuals.skillIcon(s.type) : "") + label;
    if (skillMode && activeSkillIdx === i) b.classList.add("active");
    b.addEventListener("click", () => activateSkill(i));
    skillBarEl.appendChild(b);
  });

  // 元素法师·归一：被授予元素的友军拥有独立的一次性元素技能
  if (u.inheritedElement && ELEMENTS[u.inheritedElement]) {
    const e = ELEMENTS[u.inheritedElement];
    const b = document.createElement("button");
    b.className = "skill-btn inherited-element-btn";
    const active = elementCast && elementCast.source === "inherited" && elementCast.actorUid === u.uid;
    b.disabled = u.inheritedElementUsed || skillBlockedByStatus(u) || isCrowForm(u);
    b.innerHTML = (window.HeroVisuals ? window.HeroVisuals.skillIcon(u.inheritedElement) : e.icon) +
      "【归一·" + e.name + "】" + (u.inheritedElementUsed ? " 已使用" : " " + e.skill + "（1 次）");
    b.title = e.desc;
    if (active) b.classList.add("active");
    b.addEventListener("click", () => {
      if (active) { clearSelection(); render(); return; }
      activateInheritedElement(u);
    });
    skillBarEl.appendChild(b);
  }

  // 龙人·龙胆：主动「额外移动」按钮（仅在“自己的回合”可用）
  if (hasPassiveEffect(u, "longren", "龙胆")) {
    const b = document.createElement("button");
    b.className = "skill-btn dragon-btn";
    const dm = u.dragonMoves || 0;
    const canNow = canUseDragonMoveNow(u);
    b.disabled = dm <= 0 || (!canNow && dragonMoveUnit !== u);
    b.textContent = dragonMoveUnit === u
      ? "✖ 取消 【龙胆】选择移动方向"
      : "【龙胆】额外移动 ×" + dm +
        (dm > 0 ? (canNow ? "" : "（仅自己回合可用）") : "（无次数）");
    if (dragonMoveUnit === u) b.classList.add("active");
    b.addEventListener("click", () => activateDragonMove(u));
    skillBarEl.appendChild(b);
  }
}

/* ---------------- 英雄详情面板（点击英雄查看技能介绍） ---------------- */
function showUnitDetail(u) {
  if (!u || u.sword) return;
  detailUnit = u;
  renderDetailCard();
}
function hideUnitDetail() {
  detailUnit = null;
  if (detailCardEl) detailCardEl.classList.add("hidden");
}
function renderDetailCard() {
  if (!detailCardEl) return;
  if (!detailUnit || !findPos(detailUnit)) {
    detailCardEl.classList.add("hidden");
    return;
  }
  const u = detailUnit;
  const def = heroDef(u.heroId);
  const s = def.skill;
  detailCardEl.classList.remove("hidden");
  dcIconEl.textContent = isWolfking(u) ? (u.wolfForm === "wolf" ? "🐺" : "🌙")
    : isDragonknight(u) ? (u.dragonForm === "ice" ? "❄️" : u.dragonForm === "fire" ? "🔥" : "🐉") : def.icon;
  dcNameEl.textContent = def.name +
    (isWolfking(u) ? (u.wolfForm === "wolf" ? "·狼形态" : "·人形态") : "") +
    (isDragonknight(u) ? (u.dragonPending ? "·龙魂待选择" : u.dragonForm === "ice" ? "·冰龙" : u.dragonForm === "fire" ? "·火龙" : "·人形态") : "") +
    "（玩家" + u.player + "）";
  dcHpEl.textContent = "生命 " + u.hp + "/" + u.maxHp + (u.shield ? " · 护盾 " + u.shield : "") +
    (u.heroId === "asura" ? " · 携带剑 " + (u.swords || 0) : "");
  let html = "";
  unitSkills(u).forEach((sk, i) => {
    const isP = isPassiveSkill(sk);
    const sl = skillUsesLeft(u, i);
    if(trickHidden(u)){html+='<div class="dc-skill"><b>'+sk.name+'</b><div>'+sk.desc+'</div><small>虚实 · 剩余次数不可见</small></div>';return}
    html += '<div class="dc-skill"><b>' + (isP ? "被动 · " : "主动 · ") + sk.name + "</b><div>" + sk.desc + "</div>" +
      (isP ? "" : '<div class="dc-meta">' + (sk.perTurn ? "每回合 " + sk.perTurn + " 次" : "剩余次数 " + (sl === Infinity ? "∞" : sl + " / " + sk.uses)) +
        (sk.costSwords ? " · 每次消耗剑 " + sk.costSwords : "") + " · 释放条件：" + (sk.condition || "无") + "</div>") +
      "</div>";
  });
  heroPassivesForUnit(u).filter((p) => !unitSkills(u).some((sk) => isPassiveSkill(sk) && sk.name === p.name)).forEach((p) => {
    html += '<div class="dc-skill"><b>被动 · ' + p.name + "</b><div>" + p.desc + "</div></div>";
  });
  if (u.heroId === "cang") {
    html += '<div class="dc-meta">水调歌头：' + ((u.sdStage || 0) === 1 ? "第二段待释放（可跨回合保留）" : "未进入第二段") + "</div>";
  }
  dcSkillsEl.innerHTML = html;
  const st = [];
  if (u.heroId === "lone") {
    st.push(isLoneActive(u) ? "孤胆生效（伤害 +1、霸体、免疫夹击）" : "孤胆未生效（九宫格内有友军）");
    st.push(u.lockUsed ? "锁血：已使用" : "锁血：可用");
  }
  const bStage = berserkerStage(u);
  if (bStage > 0) {
    const bfx = [];
    if (bStage >= 1) bfx.push("普通攻击 +1");
    if (bStage >= 2) bfx.push("霸体（免疫控制）");
    if (bStage >= 3) bfx.push("每次受伤格挡 0.5");
    if (bStage >= 4) bfx.push("普通攻击再 +1");
    st.push("狂化阶段 " + bStage + "：" + bfx.join("、"));
  }
  if (hasSuperArmor(u)) st.push("霸体：免疫抓取等负面效果");
  if (u.heroId === "xiangyu") {
    st.push(u.guixiongUsed ? "鬼雄已触发：生命锁定 1，普通攻击伤害 +1（绝境）" : "鬼雄：未触发（首次致命伤锁血为 1 并反击九宫格 2 点）");
  }
  if (u.heroId === "tiandao") {
    const wst = u.wxtStage || 0;
    st.push("万象天引：" + (wst === 0 ? "第一段待执行" : wst === 1 ? "第二段待执行（已引力汇聚）" : "第三段待执行（已万象引渡）"));
  }
  if (u.heroId === "ranger") st.push("普攻射程：相邻或同一直线 2 格（可越过中间单位与石柱，不能斜向）");
  if (u.heroId === "timewalker") {
    const ta = timeAnchorFor(u);
    if (ta) st.push("时空锚点：(" + (ta.r + 1) + "," + (ta.c + 1) + ") · " + (ta.kind === "void" ? "破空" : "裂空") + " · 时锚不灭生效中 · 下一回合结束回归");
  }
  if (holyDomainAt(u)) st.push("神圣加护：处于己方领域，获得 0.5 格挡");
  if (isTitan(u)) st.push("泰坦形态：占据 2×2，受伤 -50%，免疫夹击，剩余 " + (u.titanTurns || 0) + " 回合");
  if (u.hammerBuff) st.push("战争之锤强化：下一次普通攻击 +1");
  if (u.guardMark) st.push("舍身守护：下一次受到的独立伤害由护卫承担，仅触发一次");
  if (u.bondGuardianUid != null) st.push("命运羁绊：受到致命伤害时与护卫换位，由护卫承担剩余伤害");
  if (u.bondTargetUid != null) st.push("命运羁绊：正在守护羁绊目标");
  if (u.inheritedElement && ELEMENTS[u.inheritedElement]) st.push("归一元素：" + ELEMENTS[u.inheritedElement].name + "（" + ELEMENTS[u.inheritedElement].skill + "，剩余 " + (u.inheritedElementUsed ? 0 : 1) + " 次）");
  if (u.waterGuard) st.push("水之庇护：无敌且无法行动，下回合开始时结束并造成九宫格 1 点反击");
  if (u.statuses && u.statuses.soulMark && u.statuses.soulMark.turns > 0) st.push("灵魂烙印：攻击 -0.5，剩余 " + u.statuses.soulMark.turns + " 回合；受到实际伤害会转化为灵魂债务");
  if (u.soulDebt > 0) st.push("灵魂债务：当前 " + u.soulDebt + " / 3，等待术士清算");
  if (isDragonknight(u)) {
    st.push("龙骑士形态：" + (u.dragonPending ? "龙魂待选择" : u.dragonForm === "ice" ? "冰龙" : u.dragonForm === "fire" ? "火龙" : "人形态"));
    st.push("人形态冲阵剩余 " + (u.dragonHumanUses != null ? u.dragonHumanUses : 1) + " 次；龙形态龙之冲阵剩余 " + (u.dragonDragonUses != null ? u.dragonDragonUses : 1) + " 次。");
    if (u.dragonForm === "ice") st.push("冰龙：每次独立伤害事件格挡 0.5。");
    if (u.dragonForm === "fire") st.push("火龙：普通攻击伤害 +1。");
    if (isDragonForm(u)) st.push("龙形态普通攻击范围为自身正前方直线 2 格。");
  }
  if (isWolfking(u)) {
    st.push("满月狼王形态：" + (u.wolfForm === "wolf" ? "狼形态" : "人形态"));
    if (u.wolfForm === "human") st.push("人形态猎人心流：本回合已穿越 " + (u.wolfHumanTargets || []).length + " 名敌人；同目标不可重复。");
    else st.push("狼形态：可走走或走A，普攻后结束连动。剩余行动 " + (u.wolfActionsLeft || 0) + " 次；击杀会刷新自己的步数。");
  }
  if (u.heroId === "mage" && u.elementsUsed && u.elementsUsed.length) st.push("五元已使用元素：" + u.elementsUsed.map((k) => ELEMENTS[k] ? ELEMENTS[k].name : k).join(" / "));
  if (u.heroId === "hillking") {
    const hm = findHammer(u.player);
    if (hm) st.push("战争之锤：位于 (" + (hm.r + 1) + "," + (hm.c + 1) + ")，移动到该格可回收");
  }
  if (u.heroId === "cleric") {
    const d = holyDomains.find((x) => x.owner === u.player);
    if (d) st.push("神圣加护领域：中心 (" + (d.center.r + 1) + "," + (d.center.c + 1) + ") · 剩余 " + d.turns + " 回合 · 己方 0.5 格挡");
  }
  if (isTimeStopped(u)) st.push("时间停止：无法移动 / 攻击 / 使用技能，所有回合计时暂停；结束时结算延迟效果");
  if (u.heroId === "raven") {
    if (isStealthed(u)) st.push("隐身：剩余 " + u.stealth.turns + " 回合");
    if (u.ravenBuff) st.push("影袭强化：下一次普通攻击 / 影牙 +1");
    if (u.ravenDouble) st.push(u.ravenDoubleUsed ? "潜行双动：已走一步，还可移动或普通攻击" : "潜行双动：可用（走+普攻 / 走+走）");
  }
  if (u.heroId === "metal") {
    if (u.metalTide > 0) st.push("金属狂潮：剩余 " + u.metalTide + " 个自身行动回合（受到伤害减半）");
    if (u.metalBuff) st.push("金属强化：下一次普通攻击 +1 并定身目标 1 回合");
  }
  if (u.heroId === "cicada") {
    if (isMeditating(u)) st.push("禅坐：无敌 · 剩余 " + u.meditate.turns + " 个自身回合 · 累计伤害 " + (u.meditate.dealt || 0) + "/3 · 累计治疗 " + (u.meditate.healed || 0) + "/3");
  }
  if (u.heroId === "eagle") {
    st.push("朝向：【" + faceName(u) + "】");
    const tst = u.rbStage || 0;
    if (tst === 1) st.push("雷鸣刀：第二段待执行（可跨回合继续）");
    else if (tst === 2) st.push("雷鸣刀：第三段待执行 · 雷刀在 " + (u.rbBlade ? "(" + (u.rbBlade.r + 1) + "," + (u.rbBlade.c + 1) + ")" : "未知位置"));
    else st.push("雷鸣刀：未开始或已结束");
  }
  if (u.heroId === "susanoo") {
    st.push("朝向：【" + faceName(u) + "】");
    if (isCrowForm(u)) st.push("鸦天狗：无敌 · 剩余 " + (u.crowForm.turns || 0) + " 个自身回合（无法移动 / 普攻 / 使用技能）");
    if (Object.keys(blackFlames).length) st.push("黑炎地形：" + Object.keys(blackFlames).length + " 格");
  }
  if (u.heroId === "yangjian") {
    st.push("天眼：普通攻击附带以目标为中心的 3×3 金色溅射（其他敌人各 0.5）");
    if (u.shieldLayers && u.shieldLayers.length) {
      st.push("临时护盾：" + (u.shield || 0) + "（" + u.shieldLayers.map((l) => l.amount + " × 剩 " + l.turns + " 回合").join("、") + "）");
    }
  }
  if (flankImmune(u)) st.push("免疫夹击加成");
  if (u.frozen > 0) st.push("冰封：跳过 " + u.frozen + " 个回合");
  if (u.statuses) for (const k of Object.keys(u.statuses)) st.push((u.statuses[k].label || k) + "（剩 " + (u.statuses[k].turns != null ? u.statuses[k].turns : 1) + "）");
  dcStatusEl.textContent = st.length ? "当前状态：" + st.join(" · ") : "当前状态：无";
}

let pickedTalisman = null;
function heldCards(side) {
  const first = talisman[side];
  if (!first || talismanUsed[side]) return [first];
  return [first, ...(window.BattlefieldScenes?.getState()?.bonusTalismans?.[side] || [])];
}
function heldIndex(side, hand) {
  return pickedTalisman?.side === side && pickedTalisman.key === hand.join("|")
    ? pickedTalisman.index : 0;
}
function consumeHeldCard(side, id) {
  pickedTalisman = null;
  const scene = window.BattlefieldScenes?.getState();
  const queue = scene?.bonusTalismans?.[side];
  if (!queue?.length) { talismanUsed[side] = true; return; }
  if (id === talisman[side]) talisman[side] = queue.shift();
  else {
    const index = queue.indexOf(id);
    if (index < 0) return;
    queue.splice(index, 1);
  }
  window.BattlefieldScenes.importState(scene);
}
function showHeldCards(side, hand, selected) {
  let row = document.getElementById("tz-hand");
  if (hand.length < 2 || phase !== "battle") { row?.remove(); return; }
  if (!row) {
    row = document.createElement("div");
    row.id = "tz-hand";
    row.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;margin:8px 0;position:relative;z-index:1";
    talismanCardEl.querySelector(".tz-body").before(row);
  }
  const locked = side !== currentPlayer || (gameMode === "ai" && side === aiPlayer);
  const key = hand.join("|");
  const signature = [side,key,selected,locked].join(":");
  if (row.dataset.signature === signature) return;
  row.dataset.signature = signature;
  row.textContent = "";
  hand.forEach((id,index) => {
    const def = getTalismanById(id);
    const active = selected === index;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.disabled = locked;
    btn.setAttribute("aria-pressed", String(active));
    btn.textContent = def.icon + " " + def.name;
    btn.title = def.desc;
    btn.style.cssText = "flex:1 1 85px;min-height:42px;padding:6px 4px;border-radius:8px;font-size:13px;font-weight:bold;border:1px solid #90754b;" +
      (active ? "background:#ffdd91;color:#30200d" : "background:#162036;color:#f5deb4");
    btn.onclick = () => {
      if (locked || active || side !== currentPlayer || heldCards(side).join("|") !== key) return;
      clearSelection();
      omniPendingChoice = null;
      pickedTalisman = {side,key,index};
      render();
    };
    row.appendChild(btn);
  });
}
function updateTalismanUI() {
  if (!talismanCardEl) return;
  // 联机：面板始终显示【本人】的锦囊（对手玩家的锦囊对本人不可见，服务端也不会下发）
  const cardSide = gameMode === "online" ? mySide() : currentPlayer;
  const hand = heldCards(cardSide);
  const selected = heldIndex(cardSide, hand);
  showHeldCards(cardSide, hand, selected);
  const id = hand[selected];
  const t = id ? getTalismanById(id) : null;
  const isAI = gameMode === "ai" && currentPlayer === aiPlayer;
  const CAT = { assault: "atk", revive: "life", march: "march", refresh: "arcane", guard: "guard", heal: "life", divine: "divine", omni: "omni" };
  const CAT_NAME = { atk: "攻击强化", life: "生命", march: "额外回合", arcane: "技能", guard: "防御", divine: "请神", omni: "万能转化" };
  const used = talismanUsed[cardSide];
  const cat = t ? (CAT[t.effect] || "atk") : "";
  // 卡面分类（颜色 + 图案 + 已使用印章）；整串重设，避免残留旧分类
  talismanCardEl.className = "talisman-card" + (cat ? " cat-" + cat : "") +
    (used ? " used" : "") + (talismanMode === id && !used ? " active" : "");
  const catEl = document.getElementById("tz-cat");
  if (catEl) catEl.textContent = t ? (CAT_NAME[cat] || "") : "";
  tzIconEl.textContent = t ? t.icon : "🎴";
  tzNameEl.textContent = t ? t.name : (gameMode === "online" && cardSide !== currentPlayer ? "（对手的锦囊：不可见）" : "（无）");
  tzDescEl.textContent = t ? t.desc : (gameMode === "online" && cardSide !== currentPlayer ? "对手的锦囊信息在开局前与对方回合中均不可见。" : "本局没有锦囊。");
  if (!t) {
    talismanBtn.disabled = true;
    talismanBtn.textContent = "无锦囊";
    return;
  }
  if (used) {
    talismanBtn.disabled = true;
    talismanBtn.textContent = "已使用";
    return;
  }
  if (gameMode === "online" && currentPlayer !== cardSide) {
    talismanBtn.disabled = true;
    talismanBtn.textContent = "轮到你时才能使用";
    return;
  }
  if (phase !== "battle") {
    talismanBtn.disabled = true;
    talismanBtn.textContent = "开局后可使用的锦囊";
    return;
  }
  if (isAI) {
    talismanBtn.disabled = true;
    talismanBtn.textContent = "（AI 的锦囊）";
    return;
  }
  if (talismanMode) {
    talismanBtn.disabled = false;
    talismanBtn.textContent = "✖ 取消选择目标";
    return;
  }
  talismanBtn.disabled = false;
  talismanBtn.textContent = t.effect === "omni"
    ? (talismanMode === "omni" ? "✖ 取消全能锦囊目标选择" : "使用【全能锦囊】（选择普通锦囊）")
    : (t.target === "none" ? "使用【" + t.name + "】" : "使用【" + t.name + "】（选择目标）");
}

function updatePanel() {
  turnPlayerEl.className = "turn-player p" + currentPlayer;
  turnPlayerEl.textContent = "玩家 " + currentPlayer + (gameMode === "ai" && currentPlayer === aiPlayer ? "（AI）" : "");

  p1CountEl.textContent = aliveCount(1);
  p2CountEl.textContent = aliveCount(2);

  if (phase === "placement") {
    if (gameMode === "online") {
      const me = mySide();
      const opp = me === 1 ? 2 : 1;
      const mine = (placedIds[me] || []).length;
      turnPlayerEl.textContent = "你的部署";
      turnPlayerEl.className = "turn-player p" + me;
      turnHintEl.textContent = "请从你的候选英雄中部署 " + Math.max(0, 3 - mine) + " 名　·　对手：" +
        (onlinePlacementDone[opp] ? "已准备" : "部署中") + "（对手阵容保密）";
    } else {
      const side = currentPlayer === 1 ? "左" : "右";
      turnHintEl.textContent = "请在" + side + "侧放置英雄（还剩 " + toPlace + " 名）";
    }
  } else if (phase === "battle") {
    const actInfo = turnActionsMax > 1 ? "　【强化】剩余行动 " + turnActionsLeft + "/" + turnActionsMax : "";
    if (skillMode) {
      turnHintEl.textContent = "点击高亮的技能目标释放技能，再次点击按钮可取消" + actInfo;
    } else if (selected) {
      turnHintEl.textContent = "蓝圈：移动　橙圈：普通攻击　或使用下方技能" + actInfo;
    } else {
      const list = unitsOf(currentPlayer);
      const allFrozen = list.length > 0 && list.every((u) => u.frozen > 0);
      if (allFrozen) turnHintEl.textContent = "己方英雄全部被冰封，请结束回合";
      else if (turnActionsLeft < turnActionsMax) turnHintEl.textContent = "本回合已行动；还可用锦囊 / 不耗步技能 / 额外移动，完成后点『结束回合』" + actInfo;
      else turnHintEl.textContent = "点击己方英雄行动（行动后点『结束回合』结束本回合）" + actInfo;
    }
  } else {
    turnHintEl.textContent = "对局结束";
  }

  updateRoster();
  updateHeroCard();
  updateTalismanUI();
  renderDetailCard();
  updateSkillBar();
  const zySkill=skillMode&&selected&&board[selected.r][selected.c]&&activeSkillOf(board[selected.r][selected.c])?.type;
  if(zySkill==="zhouFire")turnHintEl.textContent=skillSub?.kind==="zhou"?"绽火 · 选择另一端，中间一格也会点燃":"绽火 · 先点三格直线的一端，再点另一端";
  else if(zySkill==="zhouChain")turnHintEl.textContent=skillSub?.kind==="zhou"?"铁锁 · 选择第一人身旁的另一名敌人":"铁锁 · 选择雷霆万钧范围内的敌人";
  else if(skillMode&&skillSub?.kind==="cards")turnHintEl.textContent="假 · 点选高亮的敌方英雄，造成 "+skillSub.points+" 点伤害";
  else if(phase==="battle"&&tricks[currentPlayer]?.counter?.ghost&&!(gameMode==="ai"&&aiPlayer===currentPlayer))turnHintEl.textContent="诡术师假死中，请在回合结束前点「反」复活";
  skipBtn.classList.toggle("hidden", phase !== "battle");
  if (undoBtn) {
    undoBtn.classList.toggle("hidden", phase === "over");
    undoBtn.disabled = gameMode === "online" ? !onlineCanUndo : (undoLocked || !history || !history.length || history.length <= historyBase);
    undoBtn.title = gameMode === "online"
      ? (onlineCanUndo ? "联机悔棋：回退本回合上一步" : "本回合已锁定悔棋")
      : (undoLocked ? "本回合已锁定悔棋" : "悔棋：回退到上一步");
  }
  const mustAct = phase === "battle" && turnActionsLeft === turnActionsMax && hasAnyAction(currentPlayer) && hasAnyMove(currentPlayer);
  skipBtn.disabled = mustAct || (gameMode === "ai" && currentPlayer === aiPlayer);
  if (gameMode === "ai" && currentPlayer === aiPlayer) {
    if (undoBtn) { undoBtn.disabled = true; undoBtn.title = "电脑行动中"; }
    if (phase === "battle") turnHintEl.textContent = "电脑行动中 · 金色为行动者，蓝色为落点，红色为目标";
  }
  const acted = phase === "battle" && turnActionsLeft < turnActionsMax;
  skipBtn.textContent = mustAct ? "结束回合（请先行动）" : acted ? "结束回合 ▶" : "结束回合";
  skipBtn.classList.toggle("ready", acted && !mustAct);

  if(undoBtn)undoBtn.textContent="悔棋 ◀";
  if(phase==="placement"&&!window.GameTutorial?.active){
    const me=mySide(), count=placedIds[me]?.length||0;
    const computer=gameMode==="ai"&&currentPlayer===aiPlayer;
    const online=gameMode==="online", ready=online&&onlinePlacementDone[me];
    const full=count===SOLDIERS_PER_PLAYER;
    const supported=!online||window.NET?.cloud;
    undoBtn.textContent="↶ 撤销部署";
    undoBtn.title="撤回己方最后放置的英雄，返还对应卡牌";
    undoBtn.disabled=computer||!count||!supported;
    skipBtn.classList.toggle("hidden",!full||computer||!supported);
    skipBtn.classList.toggle("ready",full&&!ready);
    skipBtn.disabled=!full||computer||ready;
    skipBtn.textContent=ready?"已确认 · 等待对方":"确认部署 ▶";
    if(full&&!computer&&supported){
      heroRosterEl.classList.add("hidden");
      turnHintEl.textContent=ready?"等待对方确认，开战前仍可撤销部署。":"已放满 3 名英雄，可以撤销或确认部署。";
    }
  }
  // 战斗日志
  logEl.innerHTML = "";
  for (const line of logs.slice(-30)) {
    const div = document.createElement("div");
    div.className = "log-line";
    if (line.indexOf("夹击") >= 0) div.classList.add("log-flank");
    else if (line.indexOf("阵亡") >= 0) div.classList.add("log-death");
    else if (line.indexOf("释放") >= 0) div.classList.add("log-skill");
    div.textContent = line;
    logEl.appendChild(div);
  }
  logEl.scrollTop = logEl.scrollHeight;

  if (phase === "over") {
    // 结算面板只在演出结束（或被跳过）后出现；演出期间保持隐藏
    if (!victorySeq.resultShown) {
      overlayEl.classList.add("hidden");
    } else {
      const kind = resultKind();
      let title = "玩家 " + winner + " 获胜！";
      let color = winner === 1 ? "var(--p1)" : "var(--p2)";
      let sub = "剩余英雄 " + aliveCount(winner) + " 名";
      if (kind === "win" && gameMode !== "local") { title = "胜利！"; color = "#fbbf24"; sub = "本场对决，你赢了！"; }
      else if (kind === "lose") { title = "失败"; color = "#94a3b8"; sub = "再接再厉，下一局赢回来"; }
      else if (kind === "draw") { title = "平局"; color = "#cbd5e1"; sub = "势均力敌"; }
      overlayTitleEl.textContent = title;
      overlayTitleEl.style.color = color;
      overlaySubEl.textContent = sub;
      if (overlayStatsEl) {
        const rows = [];
        const dur = matchStats.startedAt && matchStats.endedAt
          ? Math.max(0, Math.round((matchStats.endedAt - matchStats.startedAt) / 1000)) : 0;
        if (dur > 0) {
          rows.push('<div class="os-row"><span>对局时长</span><b>' + Math.floor(dur / 60) + ":" + String(dur % 60).padStart(2, "0") + "</b></div>");
        }
        const d1 = matchStats.damage[1] || 0, d2 = matchStats.damage[2] || 0;
        if (d1 + d2 > 0) rows.push('<div class="os-row"><span>总伤害 玩家1 / 玩家2</span><b>' + d1 + " / " + d2 + "</b></div>");
        const k1 = matchStats.kills[1] || 0, k2 = matchStats.kills[2] || 0;
        if (k1 + k2 > 0) rows.push('<div class="os-row"><span>击败英雄 玩家1 / 玩家2</span><b>' + k1 + " / " + k2 + "</b></div>");
        overlayStatsEl.innerHTML = rows.length ? '<div class="os-head">本局战绩</div>' + rows.join("") : "";
      }
      if (overlayMenuBtn) overlayMenuBtn.textContent = gameMode === "online" ? "退出对局" : "返回主菜单";
      updateRematch();
      overlayEl.classList.remove("hidden");
    }
  } else {
    overlayEl.classList.add("hidden");
  }
}

/* ============================ 游戏模式 / 主菜单 ============================ */
function showMenu(panel) {
  closeTalismanChoiceModal();
  menuEl.classList.remove("hidden");
  menuHome.classList.toggle("hidden", !!panel);
  menuAi.classList.toggle("hidden", panel !== "ai");
  menuOnline.classList.toggle("hidden", panel !== "online");
  menuSettings.classList.toggle("hidden", panel !== "settings");
  if(panel==="online"){
    document.getElementById("room-error").hidden=true;
    if(window.NET?.cloud) onlineStatus.textContent=window.NET.code ? "当前房间 "+window.NET.code+" · "+window.NET.players+"/2" : "分享 8 位房间号即可对战，无需同一 Wi-Fi。";
  }
  syncSettingsUI();
  syncServerInput();
}
function hideMenu() {
  menuEl.classList.add("hidden");
}
function updateModeBadge() {
  modeBadge.classList.remove("hidden");
  modeBadge.textContent =
    gameMode === "ai"
      ? "AI 对战 · " + ({ easy: "简单", normal: "普通", hard: "困难" }[aiDifficulty] || "普通") + " · 电脑=玩家" + aiPlayer
      : gameMode === "online"
      ? "在线对战"
      : gameMode === "tutorial" ? "📘 新手教程" : "本地双人";
}
function startLocal() {
  window.NET?.leaveCloud?.();
  gameMode = "local";
  hideMenu();
  updateModeBadge();
  init();
}
function startAI() {
  const diffEl = document.querySelector('input[name="ai-diff"]:checked');
  const sideEl = document.querySelector('input[name="ai-side"]:checked');
  aiDifficulty = (diffEl && diffEl.value) || "normal";
  const side = parseInt((sideEl && sideEl.value) || "1", 10);
  window.NET?.leaveCloud?.();
  gameMode = "ai";
  aiPlayer = side === 1 ? 2 : 1;
  hideMenu();
  updateModeBadge();
  init();
  aiKick();
}
function syncSettingsUI() {
  // 统一的音效设置同步（避免与旧字段 volume 冲突）
  if (typeof syncSfxUI === "function") { syncSfxUI(); return; }
  if (!window.SFX) return;
  const st = SFX.getSettings();
  const cb = document.getElementById("set-sfx");
  const vol = document.getElementById("set-vol");
  if (cb) cb.checked = st.enabled;
  if (vol) vol.value = Math.round((st.sfx == null ? 0.7 : st.sfx) * 100);
}
function syncServerInput() {
  if (!window.NET) return;
  let saved = "";
  try { saved = localStorage.getItem("herochess.net.url") || ""; } catch (e) {}
  if (serverInputEl) serverInputEl.value = window.NET.cloud ? "" : saved;
  if (serverHintEl) {
    serverHintEl.textContent = "当前：" + window.NET.serverUrl + (window.NET.connected ? "（已连接）" : window.NET.cloud ? "（开房时连接）" : "（未连接）");
  }
}
/* 可作为分享主机的候选地址：本页主机（非 localhost 时最可靠）+ 服务器探测到的局域网地址 */
let shareHostChoice = ""; // "" = 自动
function shareHostOptions() {
  const hn = location.hostname;
  const isLocal = hn === "localhost" || hn === "127.0.0.1";
  const list = [];
  const push = (h) => { if (h && list.indexOf(h) < 0) list.push(h); };
  if (!isLocal) push(hn);
  const addrs = (window.NET && window.NET.addresses) || [];
  for (const a of addrs) push(a);
  return list;
}
function pickShareHost() {
  const opts = shareHostOptions();
  if (shareHostChoice && opts.indexOf(shareHostChoice) >= 0) return shareHostChoice;
  const hn = location.hostname;
  if (hn && hn !== "localhost" && hn !== "127.0.0.1") return hn; // 本页主机优先
  return opts[0] || "";
}
/* 生成分享链接（始终带上 room 与 server，好友点开即可连上并进房） */
function buildShareLink(code) {
  const params = new URLSearchParams();
  params.set("room", code);
  if (window.NET?.cloud) return location.origin + location.pathname + "?" + params.toString();
  const host = pickShareHost();
  const wsProto = location.protocol === "https:" ? "wss://" : "ws://";
  let saved = "";
  try { saved = localStorage.getItem("herochess.net.url") || ""; } catch (e) {}
  // 优先使用「当前实际连接的服务器地址」（包含默认 CLOUD_SERVER），其次自定义地址，最后才回退到 本页主机:3000
  let server = (window.NET && window.NET.serverUrl) || saved || "";
  // 服务器地址里若含 localhost，换成可被好友访问的主机名
  if (server && host && (server.indexOf("localhost") >= 0 || server.indexOf("127.0.0.1") >= 0)) {
    server = server.split("localhost").join(host).split("127.0.0.1").join(host);
  }
  if (!server) server = wsProto + (host || location.hostname) + ":3000";
  params.set("server", server);
  // 网页地址：本机用 localhost 打开时，换成好友能访问到的地址
  const webHost = host || location.hostname;
  const origin = location.protocol + "//" + webHost + (location.port ? ":" + location.port : "");
  return origin + location.pathname + "?" + params.toString();
}
// Only publish the room code. Seat credentials stay in this tab.
let sharedRoomCode = "";
function syncRoomAddress(net) {
  if (net.cloud && net.code && /^[A-Z2-9]{8}$/.test(net.code)) {
    if (sharedRoomCode === net.code) return;
    sharedRoomCode = net.code;
    try { window.history.replaceState(window.history.state, "", buildShareLink(net.code)); } catch {}
  } else if (sharedRoomCode) {
    const old = sharedRoomCode;
    sharedRoomCode = "";
    try {
      const url = new URL(location.href);
      if (url.searchParams.get("room") === old) {
        url.searchParams.delete("room");
        window.history.replaceState(window.history.state, "", url.href);
      }
    } catch {}
  }
}
function updateShareLink() {
  if (!shareRowEl) return;
  const show = !!window.NET && !!window.NET.code && window.NET.myPlayer === 1;
  shareRowEl.classList.toggle("hidden", !show);
  document.getElementById("room-tools").classList.toggle("hidden", !window.NET?.code || !window.NET.cloud);
  document.getElementById("copy-code").textContent = window.NET?.code ? "复制房间号 " + window.NET.code : "复制房间号";
  document.getElementById("invite-live").classList.toggle("hidden", !show);
  const manual = document.getElementById("manual-invite");
  if (manual) manual.hidden = !show || !window.NET.cloud;
  if (window.NET?.cloud) {
    for (const el of [shareHostRowEl, phoneRowEl, shareHintEl]) el?.classList.add("hidden");
    if (show) shareInputEl.value = buildShareLink(window.NET.code);
    phoneHintEl.classList.toggle("hidden", !show);
    phoneHintEl.textContent = "好友可用手机或电脑直接打开邀请链接，无需连接同一 Wi-Fi。";
    return;
  }
  if (!show) {
    if (phoneRowEl) phoneRowEl.classList.add("hidden");
    if (phoneHintEl) phoneHintEl.classList.add("hidden");
  }

  // 分享地址选择器（局域网 IP / Radmin IP 等）
  const opts = shareHostOptions();
  if (shareHostRowEl) {
    shareHostRowEl.classList.toggle("hidden", !show || opts.length === 0);
    if (show && shareHostSelEl && opts.length) {
      shareHostSelEl.innerHTML = "";
      const oAuto = document.createElement("option");
      oAuto.value = "";
      oAuto.textContent = "自动（" + (pickShareHost() || "未知") + "）";
      shareHostSelEl.appendChild(oAuto);
      for (const a of opts) {
        const o = document.createElement("option");
        o.value = a;
        o.textContent = a + (a === location.hostname ? "（本页地址）" : "");
        if (a === shareHostChoice) o.selected = true;
        shareHostSelEl.appendChild(o);
      }
    }
  }

  if (show && shareInputEl) {
    const link = buildShareLink(window.NET.code);
    shareInputEl.value = link;
    const bad = /:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(link);
    if (shareHintEl) {
      shareHintEl.classList.toggle("hidden", !bad);
      if (bad) {
        shareHintEl.innerHTML = "⚠ 没能检测到可供好友访问的地址，链接仍是本机地址。请改用主机的<b>局域网 IP</b>打开游戏" +
          "（例如 <code>http://192.168.x.x:8765/index.html</code>）后再创建房间并分享；或在上方选择正确的「分享地址」。";
      }
    }
    // 手机/平板：需要连同一个 Wi-Fi，用这条链接直接打开即可
    if (phoneRowEl && phoneInputEl) {
      phoneRowEl.classList.toggle("hidden", false);
      phoneInputEl.value = link;
    }
    if (phoneHintEl) {
      const host = pickShareHost() || location.hostname;
      const isVpn = /^26\./.test(host); // Radmin VPN 网段
      phoneHintEl.classList.remove("hidden");
      phoneHintEl.innerHTML =
        "📱 <b>手机 / 平板加入</b>：让好友的手机连上<b>和电脑同一个 Wi‑Fi</b>，用手机浏览器直接打开上面的链接即可（不用装 App）。" +
        "<br>· 手机用<b>移动流量</b>或连别的 Wi‑Fi 都无法访问这个地址；" +
        "· <b>Radmin VPN 只有 Windows 版，手机用不了</b> —— 手机只能走同一 Wi‑Fi；" +
        (isVpn ? "<br>· ⚠ 当前分享地址像是 <b>Radmin/VPN</b> 网段，手机通常连不上，请在「分享地址」里改选 Wi‑Fi 的局域网 IP。" : "") +
        "<br>· 若同一个 Wi‑Fi 也打不开：多半是路由器开了「<b>AP 隔离 / 客户端隔离</b>」（校园网、公共 Wi‑Fi 常见），" +
        "或需要在电脑上放行 <b>8765 / 3000</b> 端口；这种情况建议改用内网穿透（cloudflared / ngrok）让手机走公网访问。";
    }
  }
}
/* 打开带 ?room=xxx 的分享链接时：自动设置服务器并加入房间 */
function handleUrlParams() {
  let params;
  try { params = new URLSearchParams(location.search); } catch (e) { return; }
  const room = window.readRoomInvite ? window.readRoomInvite(location) : params.get("room")?.toUpperCase();
  if (room != null && !params.get("server") && window.NET?.cloud) {
    showMenu("online");
    roomInput.value = room;
    if (!/^[A-Z2-9]{8}$/.test(room)) {
      roomError("邀请链接中的房间号不完整，请输入 8 位房间号。");
      return;
    }
    document.getElementById("join-room").click();
    return;
  }
  const server = params.get("server") || "";
  const wsProto = location.protocol === "https:" ? "wss://" : "ws://";
  // 服务器地址：优先用链接里带的；没带就用「打开本页的主机名」推导（好友从主机地址打开本页 → 必然可达）
  const want = server || window.NET?.defaultUrl() || (wsProto + location.hostname + ":3000");
  if (room || server) {
    if (window.NET && want && want !== window.NET.serverUrl) window.NET.setUrl(want);
    else if (window.NET) window.NET.connect();
  }
  if (server && !room) {
    // Opened from the one-click tunnel shortcut: show the online panel and
    // connect immediately instead of leaving the player on the main menu.
    showMenu("online");
    if (onlineStatus) onlineStatus.textContent = "正在连接服务器 " + want + " …";
  }
  if (room) {
    if(window.NET?.cloud){
      showMenu("online");
      onlineStatus.textContent="正在加入房间 "+room+" …";
      window.NET.joinRoom(room);
      return;
    }
    autoJoinRoom = room;
    showMenu("online");
    if (onlineStatus) onlineStatus.textContent = "正在连接服务器 " + want + " 并加入房间 " + room + " …";
    const started = Date.now();
    const iv = setInterval(() => {
      if (window.NET && window.NET.connected) {
        clearInterval(iv);
        window.NET.joinRoom(autoJoinRoom);
        autoJoinRoom = "";
        if (onlineStatus) onlineStatus.textContent = "已连接服务器，正在加入房间 " + room + " …";
      } else if (Date.now() - started > 8000) {
        clearInterval(iv);
        if (onlineStatus) {
          onlineStatus.textContent = "无法连接到 " + want + "，请检查网络或清空自定义地址后重试。";
        }
      }
    }, 200);
  }
}

/* ============================ AI 人机对战 ============================ */
const AI_DIFF = {
  easy: { noise: 8, dmgW: 8, killW: 55, flankW: 4, riskW: 3, healW: 5, swordW: 6, skillW: 0.7, distW: 2 },
  normal: { noise: 2, dmgW: 10, killW: 90, flankW: 8, riskW: 8, healW: 8, swordW: 10, skillW: 1.0, distW: 3 },
  hard: { noise: 0, dmgW: 12, killW: 130, flankW: 12, riskW: 10, healW: 11, swordW: 14, skillW: 1.2, distW: 4 },
};

function nearestEnemyDist(r, c, player) {
  let best = 99;
  for (let rr = 0; rr < SIZE; rr++)
    for (let cc = 0; cc < SIZE; cc++) {
      const u = board[rr][cc];
      if (isUnit(u) && u.player !== player && !hiddenFrom(u, player)) best = Math.min(best, Math.abs(rr - r) + Math.abs(cc - c));
    }
  return best;
}
function flankHypo(r, c, player) {
  let enemy = 0;
  let wall = 0;
  for (const [dr, dc] of DIRS) {
    const nr = r + dr;
    const nc = c + dc;
    if (!inBounds(nr, nc) || board[nr][nc]?.pillar) { wall++; continue; }
    const t = board[nr][nc];
    if (isUnit(t) && t.player !== player && !hiddenFrom(t, player)) enemy++;
  }
  return { enemy, wall, total: enemy + wall };
}
function dangerAt(r, c, u) {
  const f = flankHypo(r, c, u.player);
  let danger = f.enemy * 3;
  const bf = blackFlameAt(r, c);
  if (bf && bf.owner !== u.player) danger += 6; // 敌方黑炎：站上去会在回合结束受 0.5（己方黑炎不伤己方）
  if (f.enemy >= 1 && f.total >= 2) danger += 6; // 会被夹击
  for (const [dr, dc] of DIRS) {
    const t = unitAt(r + dr, c + dc);
    if (isUnit(t) && t.player !== u.player && !hiddenFrom(t,u.player)) {
      if (aiAttackPower(t, u) >= u.hp + (u.shield || 0)) danger += 20; // 可能被秒
    }
  }
  return danger;
}
function aiElementScore(u, element, rr, cc, w) {
  if (element === "thunder") {
    const t = unitAt(rr, cc);
    if (!t || t.player === u.player) return null;
    const dmg = 0.5;
    return w.dmgW * dmg + (t.hp <= dmg ? w.killW : 0) + 22;
  }
  if (element === "fire") {
    if (board[rr][cc]) return null;
    let n = 0, low = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const e = unitAt(rr + dr, cc + dc);
      if (e && e.player !== u.player) { n++; low += e.hp <= 2 ? 8 : 0; }
    }
    return 9 + n * 8 + low;
  }
  if (element === "wood") {
    const cells = [[rr, cc], [rr, cc + 1], [rr + 1, cc], [rr + 1, cc + 1]];
    let n = 0, score = 0;
    for (const [er, ec] of cells) {
      const e = unitAt(er, ec);
      if (e && e.player !== u.player) { n++; score += w.dmgW * 0.5 + 12; }
    }
    return n ? score : null;
  }
  if (element === "wind") {
    let n = 0;
    for (const v of unitsOf(u.player === 1 ? 2 : 1)) {
      const p = findPos(v);
      if (p && Math.abs(p.r - rr) <= 2 && Math.abs(p.c - cc) <= 2) n++;
    }
    return n ? 10 + n * 9 : null;
  }
  if (element === "water") {
    const t = unitAt(rr, cc);
    if (!t || t.player !== u.player) return null;
    return 18 + Math.max(0, t.maxHp - t.hp) * 5 + (t === u ? -6 : 4);
  }
  return null;
}

function aiSkillScore(u, s, pos, rr, cc, w) {
  const t = unitAt(rr, cc);
  if (t && hiddenFrom(t, u.player) && (s.type === "damage_single" || s.type === "freeze" || s.type === "damage_line" || s.type === "skyarrow")) return null;
  switch (s.type) {
    case "damage_single":
    case "damage_line": {
      if (!t || t.sword) return null;
      const kill = t.hp <= s.damage;
      return w.dmgW * s.damage + (kill ? w.killW : 0);
    }
    case "skyarrow": {
      if (!t || t.sword || t.player === u.player) return null;
      const kill = t.hp <= s.damage;
      return w.dmgW * s.damage + (kill ? w.killW : 0) + 5;
    }
    case "meteor": {
      // 延迟范围伤害：按当前可见敌人估算 3×3 收益，略微折价（目标可移动躲避）
      let sc = 0, hits = 0;
      for (const [ar, ac] of meteorCells(rr, cc, s.radius)) {
        const e = unitAt(ar, ac);
        if (!e || e.sword || e.player === u.player || hiddenFrom(e, u.player)) continue;
        hits++;
        sc += w.dmgW * s.damage + (e.hp <= s.damage ? w.killW : 0);
      }
      if (!hits) return null;
      return sc * 0.7 + hits * 4;
    }
    case "soulsteal": {
      const foes = unitsOf(u.player === 1 ? 2 : 1).filter((v) => v && !v.sword && !hiddenFrom(v, u.player));
      if (!foes.length) return null;
      return 24 + foes.length * 9; // 全体控制：即使无伤害也高价值
    }
    case "soulrevive": {
      const rec = graveyard.find((g) => {
        if (g.player !== u.player) return false;
        const cell = reviveCellFor(g);
        return cell && cell.r === rr && cell.c === cc;
      });
      if (!rec) return null;
      const def = heroDef(rec.heroId);
      return 30 + Math.min(12, (def ? def.hp : 5) * 2);
    }
    case "undeadarmy": {
      if (!crosses.length) return null;
      return 26 + crosses.length * 8;
    }
    case "steal":
      return null; // 窃取权柄由专门的目标 × 技能枚举处理
    case "freeze": {
      if (!t || t.sword) return null;
      const kill = t.hp <= s.damage;
      return w.dmgW * s.damage + (kill ? w.killW : 0) + 14; // 控制价值
    }
    case "damage_adjacent_all": {
      let sc = 0;
      let n = 0;
      for (const [dr, dc] of DIRS) {
        const e = unitAt(pos.r + dr, pos.c + dc);
        if (e && !e.sword && e.player !== u.player) {
          sc += w.dmgW * s.damage + (e.hp <= s.damage ? w.killW : 0);
          n++;
        }
      }
      return n ? sc : null;
    }
    case "heal": {
      if (!t || t.sword || t.player !== u.player) return null;
      const healed = Math.min(s.heal, t.maxHp - t.hp);
      if (healed <= 0) return null;
      return w.healW * healed + (t.hp <= 2 ? 12 : 0);
    }
    case "holyguard": {
      if (holyDomains.some((d) => d.owner === u.player)) return null;
      let score = 0, allies = 0;
      for (const [ar, ac] of thunderRangeCells(rr, cc, true)) {
        const e = unitAt(ar, ac);
        if (!e || e.sword || e.player !== u.player) continue;
        allies++;
        score += 8 + Math.max(0, e.maxHp - e.hp) * 5 + (e.hp <= 2 ? 12 : 0);
      }
      return allies ? score : null;
    }
    case "guardianmark": {
      if (!t || t.player !== u.player || t === u) return null;
      if (t.guardMark && t.guardMark.guardianUid === u.uid) return null;
      return 12 + Math.max(0, t.maxHp - t.hp) * 5 + (t.hp <= 2 ? 20 : 0) + 8;
    }
    case "destinybond": {
      if (!t || t.player !== u.player || t === u || t.bondGuardianUid != null || u.bondTargetUid != null) return null;
      return 22 + Math.max(0, t.maxHp - t.hp) * 3 + (t.hp <= 3 ? 18 : 0);
    }
    case "soulbrand": {
      if (!t || t.player === u.player) return null;
      return 12 + (t.soulDebt ? 6 : 0) + (t.hp <= 2 ? 14 : 0);
    }
    case "soulclear": {
      if (!t || t.player === u.player || !(t.soulDebt > 0)) return null;
      const debt = Math.min(3, t.soulDebt);
      return debt * (w.dmgW + w.healW * 0.5) + (t.hp <= debt ? w.killW : 0) + 12;
    }
    case "dragoncharge": {
      const plans = isDragonForm(u) ? dragonBreachPlans(u) : dragonChargePlans(u);
      const plan = plans.find((p) => p.target.r === rr && p.target.c === cc);
      if (!plan) return null;
      if (isDragonForm(u)) {
        const cells = dragonBreachCells(pos, plan.dest);
        const seen = new Set();
        let sc = 0, hits = 0;
        for (const [ar, ac] of cells) {
          const e = unitAt(ar, ac);
          if (!e || e.player === u.player || seen.has(e.uid) || hiddenFrom(e, u.player)) continue;
          seen.add(e.uid);
          hits++;
          sc += w.dmgW * 2 + (e.hp <= 2 ? w.killW : 0);
        }
        return hits ? sc + 10 : 2;
      }
      if (plan.hit) {
        const kill = plan.hit.unit.hp <= 1;
        return w.dmgW + (kill ? w.killW : 0) + 14 + 4; // 眩晕与后续护盾价值
      }
      return 2;
    }
    case "wolfshift": {
      if (u.wolfAiShiftTurn === turnSerial) return null;
      if (u.wolfForm === "wolf") {
        // 人形态满月还没用掉时，AI 更愿意切回去打范围伤害；否则留在狼形态连续行动。
        return skillUsesLeft(u, 2) > 0 ? 9 : 3;
      }
      let adjacent = 0;
      for (const [dr, dc] of DIRS) {
        const e = unitAt(pos.r + dr, pos.c + dc);
        if (e && e.player !== u.player && !hiddenFrom(e, u.player)) adjacent++;
      }
      return (skillUsesLeft(u, 2) > 0 ? 4 : 8) + adjacent * 3;
    }
    case "wolfhunter": {
      if (u.wolfForm !== "wolf") return null;
      const plan = wolfDashPlanForTarget(u, rr, cc, u.wolfDashStage || 0);
      if (!plan) return null;
      if (u.wolfDashStage === 1) {
        const hits = new Set(plan.path.map(([r,c])=>unitAt(r,c)).filter(t=>
          isUnit(t) && t.player!==u.player && t.uid!==u.wolfDashAnchor?.uid));
        return 5 + [...hits].reduce((n,t)=>n+w.dmgW+(t.hp+(t.shield||0)<=1?w.killW:0),0);
      }
      if (plan.hit) {
        const kill = plan.hit.unit.hp <= 1;
        return w.dmgW + (kill ? w.killW : 0) + 14;
      }
      return 4;
    }
    case "wolffullmoon": {
      if (u.wolfForm === "wolf") return null;
      let sc = 0, n = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const e = unitAt(pos.r + dr, pos.c + dc);
        if (e && e.player !== u.player) { n++; sc += w.dmgW + (e.hp <= 1 ? w.killW : 0); }
      }
      return n ? sc + 8 : null;
    }
    case "warhammer": {
      if (findHammer(u.player) || !hammerLandingLegal(rr, cc, u.player)) return null;
      const seen = new Set();
      let sc = 0;
      for (const [ar, ac] of hammerCrossCells(rr, cc)) {
        const e = unitAt(ar, ac);
        if (!e || e.player === u.player || seen.has(e.uid)) continue;
        seen.add(e.uid);
        sc += w.dmgW + (e.hp <= (s.damage || 1) ? w.killW : 0) + 4;
      }
      const landing = board[rr][cc];
      if (landing && isUnit(landing) && landing.player !== u.player && !isTitan(landing)) sc += 10;
      // 靠近当前山丘之王的前置落点更容易后续回收
      const p = findPos(u);
      if (p) sc += Math.max(0, 5 - (Math.abs(p.r - rr) + Math.abs(p.c - cc)));
      return sc > 0 ? sc : null;
    }
    case "titan": {
      if (isTitan(u)) return null;
      const anchor = titanAnchorForClick(u, rr, cc);
      if (!anchor) return null;
      let near = 0;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
        const e = unitAt(anchor.r + dr, anchor.c + dc);
        if (e && e.player !== u.player) near++;
      }
      if (!near) return null;
      return 18 + near * 12 + (u.hp <= 3 ? 18 : 0);
    }
    case "shield_self":
      return 10;
    case "ziwei": {
      // 位移前后两个九宫格分别计分（重叠区域按两次）
      const zb = enemiesInBox3(pos.r, pos.c, u.player);
      const za = enemiesInBox3(rr, cc, u.player);
      let sc = 0;
      for (const e of zb) sc += w.dmgW * s.damage + (e.hp <= s.damage ? w.killW : 0);
      for (const e of za) sc += w.dmgW * s.damage + (e.hp <= s.damage ? w.killW : 0);
      const zb0 = nearestEnemyDist(pos.r, pos.c, u.player);
      const za0 = nearestEnemyDist(rr, cc, u.player);
      sc += (zb0 - za0) * (w.distW / 2);
      return sc > 0 ? sc : 2; // 没命中也能位移走位
    }
    case "tianwei": {
      // 落点九宫格内的敌人（天威消耗行动，故只在能打到人时才使用）
      const es = enemiesInBox3(rr, cc, u.player);
      let sc = 0;
      for (const e of es) sc += w.dmgW * s.damage + (e.hp <= s.damage ? w.killW : 0) + 6;
      return sc > 0 ? sc : null;
    }
    case "shenluo": {
      // 神罗天征：以自身为中心九宫格内敌人（无敌人则不空放，省次数）
      const es = enemiesInBox3(pos.r, pos.c, u.player);
      let sc = 0;
      for (const e of es) sc += w.dmgW * s.damage + (e.hp <= s.damage ? w.killW : 0) + 6;
      return sc > 0 ? sc : null;
    }
    case "bloodburst": {
      // 以自身为中心九宫格：按命中的敌人数量与是否击杀打分；范围内没敌人就不使用
      let sc = 0;
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const e = unitAt(pos.r + dr, pos.c + dc);
          if (e && !e.sword && e.player !== u.player) sc += w.dmgW * s.damage + (e.hp <= s.damage ? w.killW : 0) + 4;
        }
      if (sc <= 0) return null; // 没有敌人：释放也是空放，不用
      if (u.hp < u.maxHp) sc += 4; // 残血时更有价值（吸血）
      return sc;
    }
    case "blink": {
      const before = nearestEnemyDist(pos.r, pos.c, u.player);
      const after = nearestEnemyDist(rr, cc, u.player);
      let sc = (before - after) * w.distW - dangerAt(rr, cc, u) * (w.riskW / 10);
      if (u.hp <= 2) sc += (after - before) * w.distW;
      return sc;
    }
    case "crosstep": {
      // 狂徒：可用它贴近目标或脱离包围；残血时更重视安全落点。
      const beforeDist = nearestEnemyDist(pos.r, pos.c, u.player);
      const afterDist = nearestEnemyDist(rr, cc, u.player);
      const beforeDanger = dangerAt(pos.r, pos.c, u);
      const afterDanger = dangerAt(rr, cc, u);
      let sc = (beforeDist - afterDist) * (w.distW / 2) - afterDanger * (w.riskW / 10);
      if (u.hp <= 3) sc += (beforeDanger - afterDanger) * (w.riskW / 8) + 3;
      return sc;
    }
    case "dash": {
      const opt = dashOptions.find((o) => o.dest && o.dest.r === rr && o.dest.c === cc);
      if (!opt) return null;
      let sc = 0;
      for (const h of opt.hits) {
        const e = unitAt(h.r, h.c);
        if (e && !e.sword && e.player !== u.player) {
          sc += w.dmgW * s.damage + (e.hp <= s.damage ? w.killW : 0);
        }
      }
      const dist = Math.abs(opt.dest.r - pos.r) + Math.abs(opt.dest.c - pos.c);
      for (let k = 1; k <= dist; k++) {
        if (isSword(board[pos.r + opt.dir[0] * k][pos.c + opt.dir[1] * k])) sc += w.swordW;
      }
      sc -= dangerAt(opt.dest.r, opt.dest.c, u) * (w.riskW / 10);
      const before = nearestEnemyDist(pos.r, pos.c, u.player);
      const after = nearestEnemyDist(opt.dest.r, opt.dest.c, u.player);
      sc += (before - after) * (w.distW / 2);
      return sc;
    }
    case "duanlang": {
      // 目标 = 前进一格后的落点；统计其九宫格内敌人
      let sc = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const e = unitAt(rr + dr, cc + dc);
        if (e && !e.sword && e.player !== u.player) sc += w.dmgW * s.damage + (e.hp <= s.damage ? w.killW : 0);
      }
      return sc > 0 ? sc : 2; // 没有命中也能推进走位
    }
    case "shuidiao": {
      if ((u.sdStage || 0) !== 1) return null; // 第一段为两段式，AI 暂不使用
      const opt = dashOptions.find((o) => o.stage === 2 && o.target && o.target.r === rr && o.target.c === cc);
      if (!opt) return null;
      let sc = 0;
      for (const h of opt.hits) {
        const e = unitAt(h.r, h.c);
        if (e && !e.sword && e.player !== u.player) {
          sc += 14 + (e.hp <= (s.grabDamage || 2) ? w.killW : 0); // 擒拿控制 + 结束时伤害
          break; // 只抓第一个
        }
      }
      return sc > 0 ? sc : 1;
    }
    case "dragonbreath": {
      let sc = null;
      for (const [dr, dc] of DIRS) {
        const area = dragonBreathArea(u, pos.r, pos.c, dr, dc);
        if (!area.some(([ar, ac]) => ar === rr && ac === cc)) continue;
        let s2 = 0;
        for (const [ar, ac] of area) {
          const e = unitAt(ar, ac);
          if (e && !e.sword && e.player !== u.player) s2 += w.dmgW * s.damage + (e.hp <= s.damage ? w.killW : 0);
        }
        sc = s2;
        break;
      }
      return sc;
    }
    case "thunder": {
      const e = unitAt(rr, cc);
      if (e && !e.sword && e.player !== u.player) {
        const kill = e.hp <= s.damage;
        return w.dmgW * s.damage + (kill ? w.killW : 0) + 8; // 伤害 + 击退扰动 + 进入强化
      }
      return 4; // 空格：位移走位
    }
    default:
      return null;
  }
}
/* 窃取权柄的 AI 估值：优先复制高价值被动/终结技，避免复制空技能 */
function aiCopiedSkillValue(sk) {
  if (!sk) return 0;
  if (isPassiveSkill(sk)) {
    const n = sk.name || "";
    if (/暗杀|孤胆|鬼雄|天眼|锻剑|龙魂|龙胆/.test(n)) return 34;
    return 10;
  }
  let sc = 12;
  if (sk.damage) sc += Number(sk.damage) * 10;
  if (sk.heal) sc += Number(sk.heal) * 5;
  if (sk.shield) sc += Number(sk.shield) * 4;
  if (sk.type === "soulsteal") sc += 30;
  if (sk.type === "steal") sc += 8;
  if (/thunder|shenluo|wxt|qiankun|meteor|charge|dragonbreath|dash|susano_arrow/.test(sk.type || "")) sc += 10;
  if (sk.free) sc += 3;
  return sc;
}

/* AI 消耗龙人的额外移动机会（龙胆） */
function aiDragonStep() {
  for (const u of unitsOf(aiPlayer)) {
    if (!hasPassiveEffect(u, "longren", "龙胆")) continue;
    if (isSilenced(u) || isRooted(u)) continue;
    if ((u.dragonMoves || 0) > 0) {
      const pos = findPos(u);
      if (!pos) continue;
      let best = null;
      for (const [dr, dc] of DIRS) {
        const nr = pos.r + dr;
        const nc = pos.c + dc;
        if (!inBounds(nr, nc) || board[nr][nc]) continue;
        const dist = nearestEnemyDist(nr, nc, aiPlayer);
        if (!best || dist < best.d) best = { r: nr, c: nc, d: dist };
      }
      if (!best) { u.dragonMoves = 0; continue; }
      return {type:"dragon",u,pos,target:best};
    }
  }
}

/* AI 判断是否使用自己的锦囊（返回是否使用） */
function aiHasDamageNow() {
  const options=aiEnumerate();
  if(options.some(a=>a.type==="attack")) return true;
  const root=aiSnapshot(window.BattlefieldScenes?.getState());
  const hp=s=>s.board.flat().reduce((n,u)=>n+(isUnit(u) && u.player===3-aiPlayer ? u.hp+(u.shield||0):0),0);
  const before=hp(root);
  return aiShortlist(options.filter(a=>a.type!=="move"),12).some(a=>{
    const after=aiTrial(root,a);
    return after && hp(after)<before;
  });
}
function aiUseOmniTalisman() {
  const options = ordinaryTalismans().filter((x) => talismanAvailableFor(x.id, aiPlayer).ok);
  if (!options.length) return false;
  let best = null;
  for (const choice of options) {
    let score = 0, target = null;
    if (choice.effect === "revive") {
      const targets = talismanTargetsFor(choice.id, aiPlayer);
      if (!targets.length) continue;
      score = 58 + unitsOf(aiPlayer).length * 2;
      target = targets[0];
    } else if (choice.effect === "heal") {
      for (const u of unitsOf(aiPlayer)) {
        if (u.hp >= u.maxHp) continue;
        const p = findPos(u);
        if (!p) continue;
        const val = Math.min(choice.heal || 2, u.maxHp - u.hp) * 8 + (u.hp <= 2 ? 10 : 0);
        if (!target || val > score) { score = val; target = [p.r, p.c]; }
      }
      if (!target) continue;
    } else if (choice.effect === "refresh") {
      let bestU = null;
      for (const u of unitsOf(aiPlayer)) {
        if (!talismanCanRefreshUnit(u)) continue;
        const p = findPos(u);
        if (!p) continue;
        if (!bestU || u.hp > bestU.hp) bestU = { u, p };
      }
      if (!bestU) continue;
      score = 26;
      target = [bestU.p.r, bestU.p.c];
    } else if (choice.effect === "assault") {
      if (!aiHasDamageNow()) continue;
      score = 34;
    } else if (choice.effect === "guard") {
      if (!unitsOf(aiPlayer).some((u) => u.hp < u.maxHp)) continue;
      score = 24;
    } else if (choice.effect === "march") {
      score = 20;
    }
    if (!best || score > best.score) best = { choice, score, target };
  }
  if (!best) return false;
  if (best.choice.effect === "divine") return aiUseDivineTalisman(true);
  const p = best.target;
  useTalismanEffect("omni", p ? p[0] : null, p ? p[1] : null, best.choice.id);
  return true;
}

function aiUseDivineTalisman(omni) {
  const offer = drawDivineOffer(aiPlayer);
  if (!offer.options.length) return false;
  offer.omni = !!omni;
  divineOffer = offer;
  divineOfferDismissed = false;
  let best = null;
  offer.options.forEach((opt, i) => {
    const sk = opt.skill || {};
    const sc = aiCopiedSkillValue(sk) + (sk.type === "passive" ? 4 : 0);
    if (!best || sc > best.sc) best = { i, sc, opt };
  });
  if (!best) { divineOffer = null; return false; }
  const targets = talismanTargetsFor("divine", aiPlayer);
  if (!targets.length) { divineOffer = null; return false; }
  const defensive = /heal|shield|holyguard|guardianmark|destinybond|meditate|stealth/.test(best.opt.skill.type || "") || best.opt.passive;
  let pick = targets[0];
  if (defensive) {
    let low = null;
    for (const [r, c] of targets) {
      const u = board[r][c];
      if (!u) continue;
      if (!low || u.hp < low.hp) low = { u, r, c, hp: u.hp };
    }
    if (low) pick = [low.r, low.c];
  } else {
    let high = null;
    for (const [r, c] of targets) {
      const u = board[r][c];
      if (!u) continue;
      if (!high || u.hp > high.hp) high = { u, r, c, hp: u.hp };
    }
    if (high) pick = [high.r, high.c];
  }
  if (omni) return useTalismanEffect("omni", pick[0], pick[1], "divine", best.i);
  return useTalismanEffect("divine", pick[0], pick[1], null, best.i);
}
function aiUseTalisman() {
  if (talismanUsed[aiPlayer] || !talisman[aiPlayer]) return false;
  const id = talisman[aiPlayer];
  const t = getTalismanById(id);
  if (!t) return false;
  if (t.effect === "divine") return aiUseDivineTalisman();
  if (t.effect === "omni") return aiUseOmniTalisman();
  if (t.effect === "revive") {
    const targets = talismanTargetsFor(id, aiPlayer);
    if (targets.length > 0) { useTalismanEffect(id, targets[0][0], targets[0][1]); return true; }
    return false;
  }
  if (t.effect === "heal") {
    let best = null;
    for (const u of unitsOf(aiPlayer)) {
      if (u.hp <= u.maxHp - 2) {
        const p = findPos(u);
        if (p && (!best || u.hp < best.hp)) best = { hp: u.hp, r: p.r, c: p.c };
      }
    }
    if (best) { useTalismanEffect(id, best.r, best.c); return true; }
    return false;
  }
  if (t.effect === "assault") {
    if (aiHasDamageNow()) { useTalismanEffect(id, null, null); return true; }
    return false;
  }
  if (t.effect === "refresh") {
    const ready=unitsOf(aiPlayer).filter(talismanCanRefreshUnit).map(u=>{
      const p=findPos(u);
      const missing=unitSkills(u).reduce((sum,sk,i)=>sum+
        (sk.uses!=null && !isPassiveSkill(sk) ? Math.max(0,(sk.perTurn||sk.uses)-skillUsesLeft(u,i)) : 0),0);
      return {p,score:missing*8+u.hp-nearestEnemyDist(p.r,p.c,u.player)*2-(isDisabled(u)?20:0)};
    }).sort((a,b)=>b.score-a.score);
    if(ready.length) return useTalismanEffect(id,ready[0].p.r,ready[0].p.c);
    return false;
  }
  if (t.effect === "guard") {
    if (unitsOf(aiPlayer).some((u) => u.hp < u.maxHp)) { useTalismanEffect(id, null, null); return true; }
    return false;
  }
  if (t.effect === "march") {
    if (aiHasDamageNow() || unitsOf(aiPlayer).some(u=>u.hp<=2)) return useTalismanEffect(id,null,null);
    return false;
  }
  return false;
}

/* 枚举 AI 所有合法行动（只使用与真人相同的规则接口） */
function aiEnumerate() {
  const acts = [];
  const w = AI_DIFF[aiDifficulty] || AI_DIFF.normal;
  for (const u of unitsOf(aiPlayer)) {
    if (u.frozen > 0) continue;
    if (isDisabled(u)) continue; // 被抓取 / 眩晕：本回合无法行动
    if (isMeditating(u)) continue; // 禅坐：本回合无法行动
    if (isCrowForm(u)) continue; // 鸦天狗：本回合无法行动
    if (turnActorUid && u.uid !== turnActorUid) continue; // 强化回合：只能由同一英雄行动
    const pos = findPos(u);
    if (!pos) continue;
    const rooted = isRooted(u);

    // 普通攻击（本回合若已行动则不可）
    if (!turnActionUsed || (isWolfHuman(u) && u.wolfAttackChain)) {
      if (isTitan(u)) {
        const seenPair = new Set();
        for (const pair of titanAttackPairs(u)) {
          const victims = pair.map(([r, c]) => unitAt(r, c)).filter((v, i, arr) => isUnit(v) && v.player !== u.player && !hiddenFrom(v, u.player) && arr.indexOf(v) === i);
          if (!victims.length) continue;
          const key = pair.map(([r, c]) => r + "_" + c).join("|");
          if (seenPair.has(key)) continue;
          seenPair.add(key);
          let sc = 0;
          for (const v of victims) {
            const res = resolveNormalAttack(u, v);
            const dmg = aiAttackPower(u,v);
            sc += w.dmgW * dmg + (v.hp + (v.shield || 0) <= dmg ? w.killW : 0) + 6;
          }
          const tgt = pair.find(([r, c]) => { const v = unitAt(r, c); return isUnit(v) && v.player !== u.player; }) || pair[0];
          acts.push({ type: "attack", u, pos, target: { r: tgt[0], c: tgt[1] }, score: sc });
        }
      } else {
      for (const [dr, dc] of DIRS) {
        const t = unitAt(pos.r + dr, pos.c + dc);
        if (t && !t.sword && t.player !== u.player && !hiddenFrom(t, u.player)) {
          if (isWolfHuman(u) && !wolfHumanCanAttack(u, t)) continue;
          const res = resolveNormalAttack(u, t);
          const dmg = aiAttackPower(u,t);
          const kill = t.hp + (t.shield || 0) <= dmg;
          let splashScore = 0;
          if (u.heroId === "yangjian") {
            const tr0 = pos.r + dr, tc0 = pos.c + dc;
            for (let sr = -1; sr <= 1; sr++) for (let sc2 = -1; sc2 <= 1; sc2++) {
              if (!sr && !sc2) continue;
              const e2 = unitAt(tr0 + sr, tc0 + sc2);
              if (e2 && e2 !== t && e2.player !== u.player && !hiddenFrom(e2, u.player)) {
                splashScore += 0.5 * w.dmgW + (e2.hp <= 0.5 ? w.killW : 0);
              }
            }
          }
          const furyAggro = berserkerStage(u) > 0 ? (u.hp <= 2 ? 10 : 4) : 0;
          acts.push({
            type: "attack", u, pos, target: { r: pos.r + dr, c: pos.c + dc },
            score: w.dmgW * dmg + (kill ? w.killW : 0) + (res.flank ? w.flankW : 0) + 6 + splashScore + furyAggro,
          });
        }
      }
      }
      // 天穹射手 / 龙骑士龙形态：2 格普攻只能沿同一行/列直线
      if (u.heroId === "ranger" || isDragonForm(u)) {
        for (const [rr, cc] of cellsWithin(pos.r, pos.c, 2, false)) {
          if (Math.abs(rr - pos.r) + Math.abs(cc - pos.c) !== 2) continue;
          if (rr !== pos.r && cc !== pos.c) continue;
          const t = unitAt(rr, cc);
          if (!isUnit(t) || t.player === u.player || hiddenFrom(t, u.player)) continue;
          const res = resolveNormalAttack(u, t);
          const dmg = aiAttackPower(u,t);
          const kill = t.hp + (t.shield || 0) <= dmg;
          acts.push({
            type: "attack", u, pos, target: { r: rr, c: cc },
            score: w.dmgW * dmg + (kill ? w.killW : 0) + (res.flank ? w.flankW : 0) + 6,
          });
        }
      }
    }

    // 技能（支持多技能；“不耗步”技能本回合已行动也能用；消耗剑的技能需有剑）
    if (!isSilenced(u)) { // 沉默：主动/被动技能全部失效，但仍可普攻/移动（定身另算）
    const skills = unitSkills(u);
    skills.forEach((s, si) => {
      if (isPassiveSkill(s)) return;
      if (s.type === "wolfshift" && u.wolfAiShiftTurn === turnSerial) return;
      const isSd2 = s.type === "shuidiao" && (u.sdStage || 0) === 1;
      const isChase2 = s.type === "chase" && (u.chaseStage || 0) === 1;
      const isWxtCombo = s.type === "wxt" && (u.wxtStage || 0) >= 1;
      const isTbCombo = s.type === "thunderblade" && (u.rbStage || 0) > 0;
      const isWolfSecond = s.type === "wolfhunter" && (u.wolfDashStage || 0) === 1;
      const sl = skillUsesLeft(u, si);
      if (!isWolfSecond && !isSd2 && !isChase2 && !isWxtCombo && !isTbCombo && sl !== Infinity && sl <= 0) return;
      if (s.oncePerTurn && skillUsedThisTurn(u, si)) return;
      if (!canPaySwords(u, s)) return;
      if (turnActionUsed && !skillFreeFor(u, s)) return;
      if (rooted && isSelfMoveSkill(u, s)) return; // 定身：不能用主动位移技能

      if (s.type === "wolfshift") {
        const sc = aiSkillScore(u, s, pos, pos.r, pos.c, w);
        if (sc != null) acts.push({ type: "skill", u, pos, target: { r: pos.r, c: pos.c }, skillIdx: si, score: sc * w.skillW });
        return;
      }

      // 镜影·镜像分身：空位 × 是否换位
      if (s.type === "mirrorclone") {
        for (const [rr, cc] of mirrorSummonCells(u, pos.r, pos.c)) {
          for (const swap of [false, true]) {
            let sc = 10;
            const before = nearestEnemyDist(pos.r, pos.c, u.player);
            const after = nearestEnemyDist(rr, cc, u.player);
            sc += (before - after) * (w.distW / 2);
            sc += dangerAt(rr, cc, u) * (w.riskW / 30);
            if (swap) sc += 3;
            acts.push({ type: "skill", u, pos, target: { r: rr, c: cc }, skillIdx: si, mirrorSwap: swap, score: sc * w.skillW });
          }
        }
        return;
      }
      // 镜影·镜面折射：与己方镜像换位
      if (s.type === "mirrorshift") {
        for (const m of mirrorsOf(u.player)) {
          const mp = findPos(m);
          if (!mp) continue;
          const before = nearestEnemyDist(pos.r, pos.c, u.player);
          const after = nearestEnemyDist(mp.r, mp.c, u.player);
          const sc = 12 + (before - after) * w.distW - dangerAt(mp.r, mp.c, u) * (w.riskW / 20);
          acts.push({ type: "skill", u, pos, target: { r: mp.r, c: mp.c }, skillIdx: si, score: sc * w.skillW });
        }
        return;
      }

      // 时间行者·裂空斩：落点 × 落点旁敌人联合枚举；评价伤害 + 时停控制
      if (s.type === "riftslash") {
        if (timeAnchorFor(u)) return;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          const stay = !dr && !dc;
          const lr = pos.r + dr, lc = pos.c + dc;
          if (!inBounds(lr, lc) || (!stay && (isRooted(u) || board[lr][lc]))) continue;
          for (const [rr, cc] of riftVictims(u, lr, lc)) {
            const e = unitAt(rr, cc);
            const kill = e.hp <= (s.damage == null ? 1.5 : s.damage);
            let sc = (s.damage || 1.5) * w.dmgW + (kill ? w.killW : 0) + 30 + (isTimeStopped(e) ? 0 : 18);
            sc -= dangerAt(lr, lc, u) * (w.riskW / 12);
            if (stay) sc += 2; // 原地劈更安全，AI 略偏好
            acts.push({ type: "skill", u, pos, target: { r: rr, c: cc }, skillIdx: si, reposition: { r: lr, c: lc }, score: sc * w.skillW });
          }
        }
        return;
      }
      // 时间行者·破空：全图落点；按下一回合落点九宫格可命中的敌人估值
      if (s.type === "voidstep") {
        if (timeAnchorFor(u)) return;
        for (let rr = 0; rr < SIZE; rr++) for (let cc = 0; cc < SIZE; cc++) {
          if ((rr === pos.r && cc === pos.c) || board[rr][cc]) continue;
          const es = enemiesInBox3(rr, cc, u.player);
          let sc = 0;
          for (const e of es) sc += (s.damage || 2) * w.dmgW * 0.65 + (e.hp <= (s.damage || 2) ? w.killW * 0.65 : 0);
          if (!es.length) sc = 1;
          const before = nearestEnemyDist(pos.r, pos.c, u.player);
          const after = nearestEnemyDist(rr, cc, u.player);
          sc += (before - after) * w.distW - dangerAt(rr, cc, u) * (w.riskW / 14);
          sc += 4;
          acts.push({ type: "skill", u, pos, target: { r: rr, c: cc }, skillIdx: si, score: sc * w.skillW });
        }
        return;
      }

      // 窃神·窃取权柄：目标 × 复制技能联合枚举
      if (s.type === "steal") {
        for (const e of unitsOf(u.player === 1 ? 2 : 1)) {
          if (!e || e.sword || hiddenFrom(e, u.player)) continue;
          const ep = findPos(e);
          if (!ep) continue;
          copyableSkills(e).forEach((ck, ci) => {
            const val = aiCopiedSkillValue(ck);
            acts.push({
              type: "skill", u, pos, target: { r: ep.r, c: ep.c }, skillIdx: si, copyIdx: ci,
              score: (val + 10) * w.skillW,
            });
          });
        }
        return;
      }

      // 刺客·追猎：两段式，需特殊枚举（第二段还要再选一个闪身落点）
      if (s.type === "chase") {
        if (isChase2) {
          for (const v of chaseTargetsOf(u)) {
            const tp = findPos(v);
            if (!tp) continue;
            for (const [lr, lc] of chaseBlinkCells(tp.r, tp.c)) {
              let sc = w.dmgW * s.damage + (v.hp <= s.damage ? w.killW : 0);
              sc -= dangerAt(lr, lc, u) * (w.riskW / 10);
              const before = nearestEnemyDist(pos.r, pos.c, u.player);
              const after = nearestEnemyDist(lr, lc, u.player);
              sc += (before - after) * (w.distW / 2);
              acts.push({ type: "skill", u, pos, target: { r: tp.r, c: tp.c }, landing: { r: lr, c: lc }, skillIdx: si, score: sc * w.skillW });
            }
          }
        } else {
          for (const [dr, dc] of DIRS) {
            const line = computeChaseLine(u, pos.r, pos.c, dr, dc);
            if (!line.path.length) continue;
            let sc = 0;
            for (const h of line.hits) {
              const e = board[h.r][h.c];
              if (e && !e.sword && e.player !== u.player && !hiddenFrom(e, u.player)) sc += w.dmgW * s.damage + (e.hp <= s.damage ? w.killW : 0) + 6;
            }
            const tgt = line.path[line.path.length - 1];
            acts.push({ type: "skill", u, pos, target: { r: tgt[0], c: tgt[1] }, skillIdx: si, score: (sc > 0 ? sc : 1) * w.skillW });
          }
        }
        return;
      }

      // 玉皇大帝·放逐：两步选择（先选敌人、再选墙角），此处直接枚举「敌人 × 合法墙角」组合
      if(s.type==="zhouChain"||s.type==="zhouFire"){
        for(const x of zhouPlans(zhouLocal(),u,pos,s.type)){
          let score=22;
          if(x.cells){
            if(x.a.r*6+x.a.c>x.b.r*6+x.b.c)continue;
            const victims=new Set(x.cells.map(q=>unitAt(q.r,q.c)).filter(e=>isUnit(e)&&e.player===3-u.player&&!hiddenFrom(e,u.player)));
            if(!victims.size)continue;
            score=victims.size*24+([...victims].some(e=>e.hp<=1)?36:0);
          }
          acts.push({type:"skill",u,pos,target:x.a,zhouEnd:x.b,skillIdx:si,score:score*w.skillW});
        }
        return;
      }
      if (s.type === "exile") {
        const legal = BOARD_CORNERS.filter(cornerExileOk);
        if (!legal.length) return;
        for (const v of unitsOf(aiPlayer === 1 ? 2 : 1)) {
          const vp = findPos(v);
          if (!vp || hiddenFrom(v, aiPlayer)) continue;
          for (const cn of legal) {
            // 打分：控制价值 + 残血目标优先（放逐本身不造成伤害）
            let sc = 10 + (v.hp <= 2 ? 14 : 0);
            acts.push({ type: "skill", u, pos, target: { r: vp.r, c: vp.c }, corner: { r: cn.corner.r, c: cn.corner.c }, skillIdx: si, score: sc * w.skillW });
          }
        }
        return;
      }

      // 天道超·万象天引：三阶段连招（第一/二段需先选方向；落点必须合法）
      if (s.type === "wxt") {
        const wstage = u.wxtStage || 0;
        if (wstage === 0 && sl !== Infinity && sl <= 0) return; // 整套次数已用尽
        const dirs = wstage === 2 ? [[0, 0]] : DIRS;
        for (const [dr, dc] of dirs) {
          // 牵引落点受阻不影响伤害，仍枚举范围内敌人。
          for (const [rr, cc] of wxtStageTargets(u, pos.r, pos.c, dr, dc, wstage)) {
            const e = board[rr][cc];
            if (!e || e.sword || e.player === u.player || hiddenFrom(e, u.player)) continue;
            let sc = w.dmgW * s.damage + (e.hp <= s.damage ? w.killW : 0) + 6;
            if (wstage === 1) sc += 8; // 抓取控制
            acts.push({ type: "skill", u, pos, target: { r: rr, c: cc }, wxtDir: wstage === 2 ? undefined : { dr, dc }, skillIdx: si, score: sc * w.skillW });
          }
        }
        return;
      }

      // 花木兰·所向披靡：只对相邻敌人释放；评估击退落点、撞墙眩晕与侧推收益
      if (s.type === "charge") {
        for (const [dr, dc] of DIRS) {
          const rr = pos.r + dr, cc = pos.c + dc;
          const e = inBounds(rr, cc) ? board[rr][cc] : null;
          if (!e || e.sword || e.player === u.player || hiddenFrom(e, u.player)) continue;
          const pv = chargePreview(u, e, rr, cc, dr, dc);
          let sc = w.dmgW * s.damage + (e.hp <= s.damage ? w.killW : 0) + 6;
          sc += pv.moved * (w.distW / 3);
          sc += pv.sidePush * (w.dmgW * s.damage);
          if (pv.stun) sc += 10; // 眩晕控制价值
          acts.push({ type: "skill", u, pos, target: { r: rr, c: cc }, skillIdx: si, score: sc * w.skillW });
        }
        return;
      }

      // 山丘之王·推山：可先十字位移 1 格，再推山；评估位移后的推击/石柱价值
      if (s.type === "push") {
        const spots = [{ r: pos.r, c: pos.c }];
        if (!rooted) {
          for (const [dr, dc] of DIRS) {
            const rr = pos.r + dr, cc = pos.c + dc;
            if (!inBounds(rr, cc) || board[rr][cc]) continue;
            spots.push({ r: rr, c: cc });
          }
        }
        for (const sp of spots) {
          const ignore = (sp.r !== pos.r || sp.c !== pos.c) ? { r: pos.r, c: pos.c } : null;
          for (const [dr, dc] of DIRS) {
            const info = pushDirInfo(u, sp.r, sp.c, dr, dc, ignore);
            if (!info || hiddenFrom(info.unit, u.player)) continue;
            const e = info.unit;
            let sc = w.dmgW * s.damage + (e.hp <= s.damage ? w.killW : 0) + 6;
            const from = findPos(e);
            if (from) {
              const maxSteps = Math.max(0, 2 - info.dist);
              let nr = from.r, nc = from.c, steps = 0;
              for (let k = 0; k < maxSteps; k++) {
                const tr2 = nr + dr, tc2 = nc + dc;
                if (!inBounds(tr2, tc2) || board[tr2][tc2]) break;
                nr = tr2; nc = tc2; steps++;
              }
              if (steps > 0) sc += 6 + steps * 2;
              let pillars = 0;
              for (const [ar, ac] of DIRS) {
                const rr = nr + ar, cc = nc + ac;
                if (inBounds(rr, cc) && !board[rr][cc]) pillars++;
              }
              sc += pillars * 2; // 石柱越多，越能限制敌方走位
              if (steps === maxSteps) sc += 2; // 完整推到距自己 2 格
            }
            if (sp.r !== pos.r || sp.c !== pos.c) sc -= dangerAt(sp.r, sp.c, u) * (w.riskW / 10); // 位移风险
            acts.push({ type: "skill", u, pos, target: { r: info.r, c: info.c }, moveTo: (sp.r !== pos.r || sp.c !== pos.c) ? { r: sp.r, c: sp.c } : undefined, skillIdx: si, score: sc * w.skillW });
          }
        }
        return;
      }

      // 金元素·金属穿刺：前方两格敌人 ×1 伤害，扣除 1 HP
      if (s.type === "metalpierce") {
        if (u.hp <= 1) return; // 支付代价会自灭且技能中止
        for (const [dr, dc] of DIRS) {
          const targets = metalPierceInfo(u, pos.r, pos.c, dr, dc);
          if (!targets.length) continue;
          let sc = 0;
          for (const t of targets) sc += w.dmgW * s.damage + (t.unit.hp <= s.damage ? w.killW : 0);
          sc -= 8; // 生命代价
          acts.push({ type: "skill", u, pos, target: { r: pos.r + dr, c: pos.c + dc }, skillIdx: si, score: sc * w.skillW });
        }
        return;
      }

      // 金元素·金属装甲：有相邻敌人且自身 HP > 1 时才强化
      if (s.type === "metalarmor") {
        if (u.hp <= 1 || u.metalBuff) return;
        let best = 0;
        for (const [dr, dc] of DIRS) {
          const e = unitAt(pos.r + dr, pos.c + dc);
          if (e && e.player !== u.player && !hiddenFrom(e, u.player)) {
            best = Math.max(best, w.dmgW + 10 + (e.hp <= w.dmgW + 1 ? w.killW : 0));
          }
        }
        if (best > 0) acts.push({ type: "skill", u, pos, target: { r: pos.r, c: pos.c }, skillIdx: si, score: best * w.skillW });
        return;
      }

      // 金元素·金属狂潮：血量偏低或处于危险位置时开启
      if (s.type === "metaltide") {
        if (u.metalTide > 0) return;
        if (u.hp <= 4 || dangerAt(pos.r, pos.c, u) >= 6) {
          acts.push({ type: "skill", u, pos, target: { r: pos.r, c: pos.c }, skillIdx: si, score: 30 * w.skillW });
        }
        return;
      }

      // 金蝉·禅坐：血量低或被围时开启；离场无敌 + 佛光
      if (s.type === "meditate") {
        if (u.meditate) return;
        let nearE = 0, nearA = 0;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const rr = pos.r + dr, cc = pos.c + dc;
          if (!inBounds(rr, cc)) continue;
          const e = unitAt(rr, cc);
          if (e && e.player !== u.player) nearE++;
          if (e && e.player === u.player && e !== u) nearA++;
        }
        let sc = 18 + nearE * 12 + nearA * 6;
        if (u.hp <= 2) sc += 10;
        acts.push({ type: "skill", u, pos, target: { r: pos.r, c: pos.c }, skillIdx: si, score: sc * w.skillW });
        return;
      }

      // 金蝉·神掌：伤害 + 击退距离 / 击杀价值
      if (s.type === "divinepalm") {
        for (const [dr, dc] of DIRS) {
          const e = unitAt(pos.r + dr, pos.c + dc);
          if (!e || e.player === u.player || hiddenFrom(e, u.player)) continue;
          let sc = w.dmgW * s.damage + (e.hp <= s.damage ? w.killW : 0) + 8;
          let nr = pos.r + dr, nc = pos.c + dc, steps = 0;
          for (let k = 0; k < (s.push || 3); k++) {
            const tr2 = nr + dr, tc2 = nc + dc;
            if (!inBounds(tr2, tc2) || board[tr2][tc2]) break;
            nr = tr2; nc = tc2; steps++;
          }
          sc += steps * 3; // 击退越远越好
          acts.push({ type: "skill", u, pos, target: { r: pos.r + dr, c: pos.c + dc }, skillIdx: si, score: sc * w.skillW });
        }
        return;
      }

      // 鹰佐·雷劈：评估前两格伤害与击杀价值（不能穿透阻挡）
      if (s.type === "raikiri") {
        for (const [dr, dc] of DIRS) {
          const info = raikiriDirInfo(u, pos.r, pos.c, dr, dc);
          if (!info) continue;
          let sc = 0;
          for (const hit of info.hits) {
            const e = unitAt(hit.r, hit.c);
            if (!e || hiddenFrom(e, u.player)) continue;
            sc += w.dmgW * hit.dmg + (e.hp <= hit.dmg ? w.killW : 0) + 4;
          }
          if (sc > 0) acts.push({ type: "skill", u, pos, target: { r: pos.r + dr, c: pos.c + dc }, dir: [dr, dc], skillIdx: si, score: sc * w.skillW });
        }
        return;
      }

      // 鹰佐·雷鸣刀：按当前阶段枚举；第三段优先让雷刀直线覆盖更多敌人
      if (s.type === "thunderblade") {
        const tst = u.rbStage || 0;
        if (tst === 0) {
          // 原地释放：不移动，直接雷斩相邻敌人（更安全，避免踩进危险格）
          for (const [er, ec] of DIRS) {
            const e = unitAt(pos.r + er, pos.c + ec);
            if (!e || e.player === u.player || hiddenFrom(e, u.player)) continue;
            let sc = w.dmgW * (s.damage || 2) + (e.hp <= (s.damage || 2) ? w.killW : 0) + 7;
            sc -= dangerAt(pos.r, pos.c, u) * (w.riskW / 30);
            acts.push({ type: "skill", u, pos, moveTo: { r: pos.r, c: pos.c }, target: { r: pos.r + er, c: pos.c + ec }, skillIdx: si, score: sc * w.skillW });
          }
          for (const [dr, dc] of DIRS) {
            const mr = pos.r + dr, mc = pos.c + dc;
            if (!inBounds(mr, mc) || board[mr][mc]) continue;
            for (const [er, ec] of DIRS) {
              const e = unitAt(mr + er, mc + ec);
              if (!e || e.player === u.player || hiddenFrom(e, u.player)) continue;
              let sc = w.dmgW * (s.damage || 2) + (e.hp <= (s.damage || 2) ? w.killW : 0) + 8;
              sc -= dangerAt(mr, mc, u) * (w.riskW / 10);
              const before = nearestEnemyDist(pos.r, pos.c, u.player);
              const after = nearestEnemyDist(mr, mc, u.player);
              sc += (before - after) * (w.distW / 2);
              acts.push({ type: "skill", u, pos, moveTo: { r: mr, c: mc }, target: { r: mr + er, c: mc + ec }, skillIdx: si, score: sc * w.skillW });
            }
          }
        } else if (tst === 1) {
          // 第二段：相邻一格插刀 → 后撤一格 → 对刀的位置吐火
          for (const [dr, dc] of DIRS) {
            const br = pos.r + dr, bc = pos.c + dc;
            if (!inBounds(br, bc)) continue;
            const bcell = board[br][bc];
            if (isPillar(bcell) || isSword(bcell)) continue;
            let sc = 7 + 20; // 已完成第一段：优先延续连招
            if (isUnit(bcell) && bcell.player !== u.player && !hiddenFrom(bcell, u.player)) {
              sc += w.dmgW * (s.fire || 1) + (bcell.hp <= (s.fire || 1) ? w.killW : 0);
            }
            const sr = pos.r - dr, sc2 = pos.c - dc;
            const destOk = inBounds(sr, sc2) && !board[sr][sc2];
            const destR = destOk ? sr : pos.r, destC = destOk ? sc2 : pos.c;
            sc -= dangerAt(destR, destC, u) * (w.riskW / 20);
            // 第三段潜在直线：刀在 (br,bc)，看从后撤位置能否形成有效直线
            const line = tbLineCells({ r: destR, c: destC }, { r: br, c: bc });
            if (line) {
              for (const p of line) {
                const e = unitAt(p.r, p.c);
                if (e && e.player !== u.player && !hiddenFrom(e, u.player)) sc += 4;
              }
            }
            acts.push({ type: "skill", u, pos, target: { r: br, c: bc }, skillIdx: si, score: sc * w.skillW });
          }
        } else if (tst === 2) {
          const blade = u.rbBlade;
          if (!blade) { resetThunderblade(u); return; }
          for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
            if (!dr && !dc) continue;
            const rr = pos.r + dr, cc = pos.c + dc;
            if (!inBounds(rr, cc) || board[rr][cc]) continue;
            const line = tbLineCells({ r: rr, c: cc }, blade);
            let sc = 4 + 24; // 已完成第二段：优先收尾
            if (line) {
              for (const p of line) {
                if (p.r === rr && p.c === cc) continue;
                const cell = board[p.r][p.c];
                if (isPillar(cell)) break;
                if (isUnit(cell) && cell.player !== u.player && !hiddenFrom(cell, u.player)) {
                  sc += w.dmgW * (s.line || 1) + (cell.hp <= (s.line || 1) ? w.killW : 0);
                }
              }
            }
            sc -= dangerAt(rr, cc, u) * (w.riskW / 10);
            acts.push({ type: "skill", u, pos, target: { r: rr, c: cc }, skillIdx: si, score: sc * w.skillW });
          }
        }
        return;
      }

      // 须佐·雷刀：斜向两格，优先第一格有敌人的安全落点
      if (s.type === "susano_dash") {
        for (const [dr, dc] of SUSANO_DIAG) {
          const plan = susanoDashPlan(u, pos.r, pos.c, dr, dc);
          if (!plan) continue;
          let sc = 5;
          if (plan.target) sc += w.dmgW * s.damage + (plan.target.hp <= s.damage ? w.killW : 0) + 6;
          sc -= dangerAt(plan.second.r, plan.second.c, u) * (w.riskW / 12);
          const before = nearestEnemyDist(pos.r, pos.c, u.player);
          const after = nearestEnemyDist(plan.second.r, plan.second.c, u.player);
          sc += (before - after) * (w.distW / 2);
          acts.push({ type: "skill", u, pos, target: { r: plan.second.r, c: plan.second.c }, skillIdx: si, score: sc * w.skillW });
        }
        return;
      }

      // 须佐·雷鸣：2 点伤害 + 拉到第二格
      if (s.type === "susano_pull") {
        for (const [dr, dc] of DIRS) {
          const plan = susanoPullPlan(u, pos.r, pos.c, dr, dc);
          if (!plan) continue;
          let sc = w.dmgW * s.damage + (plan.target.hp <= s.damage ? w.killW : 0) + 8;
          if (plan.landing) sc += dangerAt(plan.landing.r, plan.landing.c, u) * (w.riskW / 30); // 把敌人拉到危险位置
          acts.push({ type: "skill", u, pos, target: { r: plan.from.r, c: plan.from.c }, skillIdx: si, score: sc * w.skillW });
        }
        return;
      }

      // 须佐·须佐箭：九宫格爆炸 + 黑炎（敌我均会踩）
      if (s.type === "susano_arrow") {
        for (const [dr, dc] of DIRS) {
          const plan = susanoArrowPlan(u, pos.r, pos.c, dr, dc);
          if (!plan) continue;
          const center = plan.second;
          let sc = 8;
          for (const [rr, cc] of cellsAround3(center.r, center.c)) {
            const e = unitAt(rr, cc);
            if (!e || e === u) continue;
            if (e.player !== u.player) {
              sc += w.dmgW * s.damage + (e.hp <= s.damage ? w.killW : 0);
              if (blackFlameAt(rr, cc)) sc += 2;
            }
            // 黑炎不再伤害己方，友军站在黑炎格不再扣分
          }
          if (plan.mode === "pull") sc += 5;
          // 黑炎四格对敌人的后续价值
          for (const [ddr, ddc] of DIRS) {
            const rr = center.r + ddr, cc = center.c + ddc;
            const e = unitAt(rr, cc);
            if (e && e.player !== u.player) sc += 4;
          }
          acts.push({ type: "skill", u, pos, target: { r: pos.r + dr, c: pos.c + dc }, skillIdx: si, score: sc * w.skillW });
        }
        return;
      }

      // 须佐·鸦天狗：前方九宫格伤害 + 无敌形态
      if (s.type === "susano_crow") {
        for (const [dr, dc] of DIRS) {
          const cr = pos.r + dr, cc = pos.c + dc;
          if (!inBounds(cr, cc)) continue;
          let hits = 0, sc = 6;
          for (const [rr, c2] of cellsAround3(cr, cc)) {
            const e = unitAt(rr, c2);
            if (!e || e === u || e.player === u.player) continue;
            hits++;
            sc += w.dmgW * s.damage + (e.hp <= s.damage ? w.killW : 0);
          }
          if (u.hp <= 3) sc += 12;
          sc += hits * 4; // 后续 3 个自身回合的持续风压
          acts.push({ type: "skill", u, pos, target: { r: cr, c: cc }, skillIdx: si, score: sc * w.skillW });
        }
        return;
      }

      // 杨戬·逆转乾坤：5×5 敌人数量 / 外圈眩晕 / 护盾收益
      if (s.type === "qiankun") {
        const targets = qiankunTargets(u);
        if (!targets.length) return;
        let sc = 10;
        for (const v of targets) {
          const p = findPos(v);
          if (!p) continue;
          const outer = Math.max(Math.abs(p.r - pos.r), Math.abs(p.c - pos.c)) === 2;
          sc += w.dmgW * s.damage + (v.hp <= s.damage ? w.killW : 0) + (outer ? 12 : 0);
        }
        sc += Math.min(4, targets.length) * 4; // 等额护盾
        acts.push({ type: "skill", u, pos, target: { r: pos.r, c: pos.c }, skillIdx: si, score: sc * w.skillW });
        return;
      }

      // 渡鸦·潜行：评估落点安全性 + 隐身 / 强化 / 双动价值
      if (s.type === "stealth") {
        for (let rr = 0; rr < SIZE; rr++) {
          for (let cc = 0; cc < SIZE; cc++) {
            if (!stealthRangeOk(rr - pos.r, cc - pos.c)) continue;
            if (!(rr === pos.r && cc === pos.c) && board[rr][cc]) continue;
            let sc = 26;
            sc -= dangerAt(rr, cc, u) * (w.riskW / 10);
            const before = nearestEnemyDist(pos.r, pos.c, u.player);
            const after = nearestEnemyDist(rr, cc, u.player);
            sc += (before - after) * (w.distW / 2);
            acts.push({ type: "skill", u, pos, target: { r: rr, c: cc }, skillIdx: si, score: sc * w.skillW });
          }
        }
        return;
      }

      // 渡鸦·雾冲：路径伤害 + 毒雾覆盖 + 落点安全性
      if (s.type === "mistdash") {
        for (const [dr, dc] of DIRS) {
          const o = mistDashPath(u, pos.r, pos.c, dr, dc, s.range || 3);
          if (!o.dest) continue;
          let sc = 0;
          const seen = new Set();
          for (const [rr, cc] of o.path) {
            const e = unitAt(rr, cc);
            if (!e || e.player === u.player || hiddenFrom(e, u.player) || seen.has(e.uid)) continue;
            seen.add(e.uid);
            sc += w.dmgW * (s.damage + attackerBonus(u)) + (e.hp <= s.damage + attackerBonus(u) ? w.killW : 0);
          }
          sc += o.path.length * 1.5; // 毒雾封锁
          sc -= dangerAt(o.dest.r, o.dest.c, u) * (w.riskW / 10);
          acts.push({ type: "skill", u, pos, target: { r: pos.r + dr, c: pos.c + dc }, skillIdx: si, score: (sc > 0 ? sc : 1) * w.skillW });
        }
        return;
      }

      // 渡鸦·影牙：优先击杀（刷新次数）
      if (s.type === "shadowfang") {
        const dmg = s.damage + attackerBonus(u) + (u.ravenBuff ? 1 : 0);
        for (const [dr, dc] of DIRS) {
          const e = unitAt(pos.r + dr, pos.c + dc);
          if (!e || e.player === u.player || hiddenFrom(e, u.player)) continue;
          const kill = e.hp <= dmg;
          let sc = w.dmgW * dmg + (kill ? w.killW + 14 : 0) + 6;
          acts.push({ type: "skill", u, pos, target: { r: pos.r + dr, c: pos.c + dc }, skillIdx: si, score: sc * w.skillW });
        }
        return;
      }

      if (s.type === "fiveelements") {
        if (s.oncePerTurn && skillUsedThisTurn(u, si)) return;
        for (const element of availableElements(u)) {
          const tg = computeElementTargets(u, element);
          for (const [rr, cc] of tg) {
            const sc = aiElementScore(u, element, rr, cc, w);
            if (sc == null) continue;
            acts.push({ type: "element", u, pos, target: { r: rr, c: cc }, element, skillIdx: si, score: sc * w.skillW });
          }
        }
        return;
      }

      activeSkillIdx = si;
      selected = { r: pos.r, c: pos.c };
      computeSkillTargets();
      const tg = skillTargets.slice();
      for (const [rr, cc] of tg) {
        const sc = aiSkillScore(u, s, pos, rr, cc, w);
        if (sc != null) acts.push({ type: "skill", u, pos, target: { r: rr, c: cc }, skillIdx: si, score: sc * w.skillW });
      }
    });
    }

    // 归一元素：被授予元素的一次性技能也由 AI 使用
    if (u.inheritedElement && !u.inheritedElementUsed && !isDisabled(u)) {
      const tg = computeElementTargets(u, u.inheritedElement);
      for (const [rr, cc] of tg) {
        const sc = aiElementScore(u, u.inheritedElement, rr, cc, w);
        if (sc != null) acts.push({ type: "inheritedElement", u, pos, target: { r: rr, c: cc }, element: u.inheritedElement, score: sc * w.skillW });
      }
    }

    // 移动（本回合若已行动则不可；行军令的额外移动次数可用；定身不能移动）
    if (!rooted && (!turnActionUsed || extraMoves > 0) && !(isWolfking(u) && u.wolfAttackChain)) {
      for (const [dr, dc] of DIRS) {
        const nr = pos.r + dr;
        const nc = pos.c + dc;
        if (!inBounds(nr, nc)) continue;
        const t = board[nr][nc];
        const canEnter = isTitan(u)
          ? canTitanFit(u, nr, nc, true)
          : (!t || (t.sword && hasSwordPassive(u)) || (isHammer(t) && t.owner === u.player && u.heroId === "hillking"));
        if (!canEnter) continue;
        const before = nearestEnemyDist(pos.r, pos.c, u.player);
        const after = nearestEnemyDist(nr, nc, u.player);
        let sc = (before - after) * w.distW - dangerAt(nr, nc, u) * (w.riskW / 10);
        const collect = !!t && t.sword;
        if (collect && hasSwordPassive(u)) sc += w.swordW;
        if (isHammer(t) && t.owner === u.player && u.heroId === "hillking") sc += 12;
        if (u.hp <= 2) sc -= dangerAt(nr, nc, u) * (w.riskW / 10);
        if (u._lastKey === nr + "_" + nc) sc -= 18; // 反来回踱步
        acts.push({ type: "move", u, pos, target: { r: nr, c: nc }, collect, score: sc });
      }
    }
  }
  return acts;
}
/* 执行一个 AI 行动（复用真人使用的行动函数，保证规则一致） */
function aiApplyAction(act) {
  const pos = act.pos;
  const mover = board[pos.r][pos.c];
  if (mover) mover._lastKey = pos.r + "_" + pos.c; // 记录行动前位置，用于反踱步
  if (mover && act.type === "skill") {
    const sk = unitSkills(mover)[act.skillIdx || 0];
    if (sk && sk.type === "wolfshift") mover.wolfAiShiftTurn = turnSerial;
  }
  selected = { r: pos.r, c: pos.c };
  if (act.type === "skill") {
    const skNow = unitSkills(mover)[act.skillIdx || 0];
    if (skNow && skNow.type === "wolfshift") { activateSkill(act.skillIdx || 0); return; }
  }
  if (act.type === "attack") {
    normalAttack(board[pos.r][pos.c], unitAt(act.target.r, act.target.c), act.target);
  } else if (act.type === "move") {
    moveHero(act.target.r, act.target.c);
  } else if (act.type === "element") {
    activeSkillIdx = act.skillIdx || 0;
    elementCast = { source: "mage", element: act.element, actorUid: mover.uid };
    useSkill(act.target.r, act.target.c);
  } else if (act.type === "inheritedElement") {
    activeSkillIdx = 0;
    elementCast = { source: "inherited", element: act.element, actorUid: mover.uid };
    useSkill(act.target.r, act.target.c);
  } else {
    activeSkillIdx = act.skillIdx || 0;
    skillSub = act.wxtDir ? { kind: "wxt-dir-set", dir: [act.wxtDir.dr, act.wxtDir.dc] } : null;
    if (mover && act.reposition) {
      const sk0 = unitSkills(mover)[activeSkillIdx];
      if (sk0 && sk0.type === "riftslash") skillSub = { kind: "rift-landing", r: act.reposition.r, c: act.reposition.c };
    }
    computeSkillTargets();
    if (mover && mover.heroId === "eagle" && (act.skillIdx || 0) === 1 && (mover.rbStage || 0) === 0 && act.moveTo) {
      // 鹰佐·雷鸣刀第一段：先本地选原位/位移落点，再对目标发动雷斩
      const stay = act.moveTo.r === pos.r && act.moveTo.c === pos.c;
      const fd = faceDir(mover);
      skillSub = { kind: "rb-step1", r: act.moveTo.r, c: act.moveTo.c, dir: stay ? [fd[0], fd[1]] : [act.moveTo.r - pos.r, act.moveTo.c - pos.c], stay };
      useSkill(act.target.r, act.target.c);
    } else if (mover && mover.heroId === "hillking" && (act.skillIdx || 0) === 0) {
      // 山丘之王·战争之锤：单个落点结算
      useSkill(act.target.r, act.target.c);
    } else {
      useSkill(act.target.r, act.target.c, act.copyIdx, act.mirrorSwap);
    }
    // 刺客·追猎第二段：第 2 步选择闪身落点
    if (act.landing) useSkill(act.landing.r, act.landing.c);
    // 玉皇大帝·放逐：第 2 步选择墙角
    if(act.zhouEnd)useSkill(act.zhouEnd.r,act.zhouEnd.c);
    if (act.corner) useSkill(act.corner.r, act.corner.c);
  }
}
/* AI 完成一次回合（可能包含多次「不结束回合」的剑圣突进） */
function aiAttackPower(u,t) {
  return resolveNormalAttack(u,t).damage + attackerBonus(u) +
    Number(!!u.ravenBuff) + Number(!!u.metalBuff) + Number(!!u.hammerBuff);
}

// Evaluate adjacent follow-ups and enemy replies on the proposed square.
function aiPositionValue(a, scene) {
  const {u,pos,target:{r,c}} = a;
  if (isTitan(u)) return 0;
  const saved = board[r][c];
  const on = p => p.r === r && p.c === c;
  const hazard = (scene?.lava?.some(on) ? .5 : 0) +
    (scene?.starWarnings?.some(on) ? 1 : 0);
  const hp = u.hp + (u.shield || 0);
  let reply = 0, follow = 0;
  try {
    board[pos.r][pos.c] = null;
    board[r][c] = u;
    const seen = new Set();
    for (const [dr,dc] of DIRS) for (const dist of [1,2]) {
      const t = unitAt(r+dr*dist,c+dc*dist);
      if (!isUnit(t) || t.player === u.player || seen.has(t.uid) || hiddenFrom(t,u.player)) continue;
      seen.add(t.uid);
      if (dist === 1 || u.heroId === "ranger" || isDragonForm(u)) {
        const dmg = aiAttackPower(u,t);
        const combo = (isWolfking(u) && u.wolfForm === "wolf" && u.wolfActionsLeft > 1) || turnActionsLeft > 1;
        const lethal = dmg >= t.hp + (t.shield || 0);
        follow = Math.max(follow, combo ? (lethal ? 132 : dmg*14+9) : (lethal ? 12 : dmg*3));
      }
      if ((dist === 1 || t.heroId === "ranger" || isDragonForm(t)) && !isDisabled(t) && !t.frozen) {
        reply = Math.max(reply,aiAttackPower(t,u));
      }
    }
  } finally {
    board[r][c] = saved;
    board[pos.r][pos.c] = u;
  }
  const risk = hazard >= hp ? 180 : hazard*26 + reply*3 + (reply+hazard >= hp ? 42 : 0);
  return (follow-risk) * (aiDifficulty === "hard" ? 1 : .72);
}

function aiPreview(a, note) {
  const bar = document.createElement("div");
  bar.setAttribute("role","status");
  bar.style.cssText = "position:fixed;top:max(9px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:9990;background:#101e34f5;color:#ffe5ae;border:1px solid #d2ae69;border-radius:12px;box-shadow:0 5px 20px #0006;padding:9px 15px;font:bold clamp(13px,2vw,16px)/1.5 system-ui;max-width:90vw;width:max-content;text-align:center;pointer-events:none";
  const markers = [];
  const mark = (p,color) => {
    const cell = boardEl.querySelectorAll(".cell")[p.r*SIZE+p.c];
    if (!cell) return;
    const m = document.createElement("div");
    m.style.cssText = "position:absolute;inset:2px;z-index:50;pointer-events:none;border-radius:9px;border:3px solid "+color+";box-shadow:inset 0 0 16px "+color+"88";
    cell.appendChild(m);
    markers.push(m);
  };
  if (a) {
    const t = unitAt(a.target.r,a.target.c);
    const moving = a.type === "move" || a.type === "dragon";
    const verb = a.type === "attack" ? "普攻" : moving ? (a.type === "dragon" ? "龙胆移动" : "移动") :
      "施放「"+(unitSkills(a.u)[a.skillIdx||0]?.name || "元素技")+"」";
    const who = x => heroDef(x.heroId)?.name || "单位";
    const target = isUnit(t) && !hiddenFrom(t,3-aiPlayer) ? who(t) : (a.target.r+1)+"行"+(a.target.c+1)+"列";
    note = hiddenFrom(a.u,3-aiPlayer) ? "潜行中" : who(a.u)+" · "+verb+(t === a.u ? "" : " → "+target);
    if (!hiddenFrom(a.u,3-aiPlayer)) mark(a.pos,"#ffda78");
    if (t !== a.u && !hiddenFrom(a.u,3-aiPlayer)) mark(a.target,moving ? "#62e4ff" : "#ff8278");
  }
  bar.textContent = "电脑  ·  "+note;
  document.body.appendChild(bar);
  return () => { bar.remove(); markers.forEach(m=>m.remove()); };
}

// Evaluate complete outcomes on isolated positions. Never execute a trial on the live board.
// Isolated browser simulator generated from server/rules.js @094aa4a.
// No networking, history writes or real random rolls in hypothetical branches.
const aiRules = (() => {
function zhouS(s){
 return {list:s.zhou??=[],at:(r,c)=>unitAtS(s,r,c),visible:(e,p)=>!isMirrorS(e)&&!hiddenFromS(e,p),
 find:id=>s.board.flat().find(e=>isUnit(e)&&e.uid===id),log:m=>slog(s,m),
 burn:(e,u)=>applyDamage(s,e,1,u),limit:(e,n)=>anchorLossS(s,e,n),
 record:(e,n,u)=>cardsS(s).record(e,n,u),credit:(p,n)=>{if(s.stats)s.stats.damage[p]=(s.stats.damage[p]||0)+n},
 awake:e=>checkDragonAwakeningS(s,e),kill:(e,u)=>handleUnitDeathS(s,e,u,findPos(s,e))};
}

const SIZE = 6, SIDE_COLS = 3, PER_PLAYER = 3, BASE_ATTACK = 1;
const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

const inB = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;
const SUMMON_DEFS = {
  minion: { id: "minion", name: "小亡灵", icon: "💀", hp: 2, tag: "亡灵召唤物", sfx: "undead", skill: null },
  nether_lord: { id: "nether_lord", name: "幽冥领主", icon: "👹", hp: 4, tag: "中立领主", skill: null },
};
const BATTLE_SCENES = ["starfall", "ember", "frost", "nether"];
const heroDef = (id) => HEROES.find((h) => h.id === id) || SUMMON_DEFS[id] || null;
const talDef = (id) => TALISMANS.find((t) => t.id === id) || null;
const drawTalismanId = () => TALISMANS[Math.floor(0.5 * TALISMANS.length)].id;
const ELEMENT_KEYS = ["thunder", "fire", "wood", "wind", "water"];
const ELEMENT_NAMES = { thunder: "雷", fire: "火", wood: "木", wind: "风", water: "水" };
/* 后手开局二选一：从全部锦囊中无重复抽两张；只在联机服务端使用。 */
function drawTalismanChoiceS() {
  const pool = TALISMANS.slice();
  const out = [];
  while (pool.length && out.length < 2) {
    const i = Math.floor(0.5 * pool.length);
    const t = pool.splice(i, 1)[0];
    if (t && t.id) out.push(t.id);
  }
  return out;
}
function ordinaryTalismansS() {
  return TALISMANS.filter((t) => t && t.id !== "omni" && t.effect !== "omni");
}
function talismanCanRefreshUnitS(u) {
  if (!u || u.sword) return false;
  return unitSkills(u).some((sk, i) => {
    if (!sk || isPassiveSkillS(sk) || sk.uses == null) return false;
    const max = sk.perTurn ? sk.perTurn : sk.uses;
    return skillUsesLeft(null, u, i) < max;
  });
}
function talismanAvailableS(s, player, id) {
  const t = talDef(id);
  if (!t || t.effect === "omni") return { ok: false, reason: "全能锦囊不能选择自身" };
  if (t.target === "allyWounded") {
    if (!unitsOf(s, player).some((u) => u.hp < u.maxHp)) return { ok: false, reason: "没有生命未满的己方英雄" };
  } else if (t.target === "deadAlly") {
    let any = false;
    for (const g of s.graveyard) if (g.player === player && reviveCellForS(s, g)) { any = true; break; }
    if (!any) return { ok: false, reason: "没有可复活的己方阵亡英雄（或原位置被占用）" };
  } else if (t.target === "allyAlive") {
    if (!unitsOf(s, player).some((u) => talismanCanRefreshUnitS(u))) return { ok: false, reason: "没有可刷新技能次数的己方英雄" };
  }
  return { ok: true, reason: "" };
}
/* 英雄全部技能（含 extraSkills） */
function heroSkills(def) {
  if (!def) return [];
  return [def.skill, ...(def.extraSkills || [])].filter(Boolean);
}
/* 单位实际技能：原始 + 窃神复制技能（追加末尾） */
function unitSkills(u) {
  const base = u ? heroSkills(heroDef(u.heroId)) : [];
  if (!u) return base;
  const extra = [];
  if (u.copiedSkill) extra.push(u.copiedSkill);
  if (u.divineSkill) extra.push(u.divineSkill);
  return extra.length ? base.concat(extra) : base;
}
function isPassiveSkillS(s) {
  return !!(s && s.type === "passive");
}
function normalizePassiveSkillS(p) {
  if (!p) return null;
  return Object.assign({ uses: 0 }, p, { type: "passive", passive: true });
}
function heroPassivesS(def) {
  if (!def) return [];
  if (def.passives && def.passives.length) return def.passives;
  return def.passive ? [def.passive] : [];
}
function heroPassivesForUnitS(u) {
  if (!u) return [];
  const out = heroPassivesS(heroDef(u.heroId)).slice();
  for (const cp of [u.copiedSkill, u.divineSkill]) {
    if (cp && isPassiveSkillS(cp)) {
      if (!out.some((p) => p && p.name === cp.name)) out.push(cp);
    }
  }
  return out;
}
function copyableSkillsS(u) {
  if(u?.heroId==="trickster")return [];
  if (!u) return [];
  const out = unitSkills(u).slice();
  for (const p of heroPassivesForUnitS(u)) {
    const np = normalizePassiveSkillS(p);
    if (!np) continue;
    if (!out.some((sk) => sk && sk.type === "passive" && sk.name === np.name)) out.push(np);
  }
  return out;
}
function hasPassiveEffectS(u, heroId, passiveName) {
  if (!u || u.sword || isSilenced(u)) return false;
  // 时间停止：被动全部停摆；西楚霸王的鬼雄例外，仍需锁血，反击延迟结算。
  if (isTimeStopped(u) && !(heroId === "xiangyu" && passiveName === "鬼雄")) return false;
  if (u.heroId === heroId) {
    const ps = heroPassivesS(heroDef(u.heroId));
    const known = {
      lone: ["孤胆"], xiangyu: ["鬼雄"], assassin: ["暗杀"], asura: ["锻剑"],
      longren: ["龙魂", "龙胆"], yangjian: ["天眼"],
    }[heroId] || [];
    return ps.some((p) => !passiveName || (p && p.name === passiveName)) ||
      (!passiveName ? known.length > 0 : known.indexOf(passiveName) >= 0);
  }
  for (const [cp, from] of [[u.copiedSkill, u.copiedFrom], [u.divineSkill, u.divineFrom]]) {
    if (!cp || !isPassiveSkillS(cp)) continue;
    if (from && from.heroId === heroId && (!passiveName || cp.name === passiveName)) return true;
  }
  return false;
}
/* ---------------- 请神令：未登场英雄技能池 / 技能赋予 ---------------- */
const DIVINE_BLOCKED_TYPES_S = new Set(["wolfshift", "wolfhunter", "wolffullmoon", "dragoncharge", "steal"]);
const DIVINE_PASSIVE_NAMES_S = new Set(["锻剑", "龙魂", "龙胆", "孤胆", "狂化", "暗杀", "鬼雄", "天眼"]);
const divineSkillKeyS = (heroId, name) => String(heroId || "") + "::" + String(name || "");
function divineSeenHeroIdsS(s) {
  const seen = new Set();
  for (const p of [1, 2]) for (const id of ((s.placed && s.placed[p]) || [])) seen.add(id);
  for (const u of unitsOf(s, 1).concat(unitsOf(s, 2))) seen.add(u.heroId);
  for (const g of (s.graveyard || [])) seen.add(g.heroId);
  return seen;
}
function divineExistingKeysS(s) {
  const keys = new Set();
  for (const u of unitsOf(s, 1).concat(unitsOf(s, 2))) {
    if (u.copiedSkill && u.copiedFrom) keys.add(divineSkillKeyS(u.copiedFrom.heroId, u.copiedSkill.name));
    if (u.divineSkill && u.divineFrom) keys.add(divineSkillKeyS(u.divineFrom.heroId, u.divineSkill.name));
  }
  return keys;
}
function divineSkillPoolS(s) {
  const seen = divineSeenHeroIdsS(s);
  const existing = divineExistingKeysS(s);
  const pool = [];
  for (const h of HEROES) {
    if (!h || h.id==="trickster" || seen.has(h.id)) continue;
    const skills = heroSkills(h).slice();
    for (const p of heroPassivesS(h)) {
      const np = normalizePassiveSkillS(p);
      if (np) skills.push(np);
    }
    for (const sk of skills) {
      if (!sk || !sk.type) continue;
      if (DIVINE_BLOCKED_TYPES_S.has(sk.type)) continue;
      if (sk.type === "passive" && !DIVINE_PASSIVE_NAMES_S.has(sk.name)) continue;
      if (existing.has(divineSkillKeyS(h.id, sk.name))) continue;
      pool.push({
        skill: JSON.parse(JSON.stringify(sk)),
        sourceHeroId: h.id,
        sourceHeroName: h.name,
        sourceHeroIcon: h.icon,
        skillName: sk.name,
        passive: sk.type === "passive",
      });
    }
  }
  return pool;
}
function drawDivineOfferS(s, player) {
  const pool = divineSkillPoolS(s);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(0.5 * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return { player, options: pool.slice(0, 2) };
}
function grantDivineSkillS(s, u, opt) {
  if (!u || !opt || !opt.skill) return false;
  const sk = JSON.parse(JSON.stringify(opt.skill));
  if (!sk.type) sk.type = "passive";
  u.divineSkill = sk;
  u.divineUses = sk.uses == null ? 9999 : sk.uses;
  u.divineFrom = {
    heroId: opt.sourceHeroId,
    name: opt.sourceHeroName || opt.sourceHeroId,
    skillName: sk.name,
    passive: sk.type === "passive",
  };
  return true;
}

/* 镜影·镜像分身范围（与雷电之主·雷霆万钧一致） */
function mirrorSummonCellsS(s, u, r, c) {
  const cand = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (dr === 0 && dc === 0) continue;
    cand.push([r + dr, c + dc]);
  }
  for (const [dr, dc] of DIRS) cand.push([r + dr * 2, c + dc * 2]);
  const seen = new Set();
  const out = [];
  for (const [rr, cc] of cand) {
    if (!inB(rr, cc)) continue;
    const key = rr + "_" + cc;
    if (seen.has(key)) continue;
    seen.add(key);
    if (s.board[rr][cc]) continue;
    out.push([rr, cc]);
  }
  return out;
}
function isMirrorS(cell) {
  return !!(cell && cell.mirror === true);
}
/* 亡灵之主·死亡十字架：不占格、永久、可被亡语复活或亡灵军团消耗 */
function addDeathCrossS(s, target, pos) {
  if (!target || !pos || target.isMinion || target.mirror) return null;
  if (!s.crosses) s.crosses = [];
  if (!s.crossSeq) s.crossSeq = 0;
  const m = { id: ++s.crossSeq, r: pos.r, c: pos.c, player: target.player, heroId: target.heroId, deadUid: target.uid };
  s.crosses.push(m);
  slog(s, "💀 " + uname(s, target) + " 的阵亡处留下了死亡十字架");
  return m;
}
function removeCrossesForDeadS(s, deadUid) {
  if (!deadUid || !s.crosses) return;
  s.crosses = s.crosses.filter((x) => x.deadUid !== deadUid);
}

/* ============================ 时间行者：锚点 / 时间停止 ============================ */
function anchorLossS(s, u, amount) {
  if(amount<=0 || amount<=u.hp-1 || u.heroId!=="timewalker" || !timeAnchorForS(s, u))return amount;
  const loss=Math.max(0,u.hp-1);
  slog(s,"⏳ "+uname(s,u)+" 触发【时锚不灭】，保留 "+(u.hp-loss)+" 点生命");
  return loss;
}
function timeAnchorForS(s, u) {
  return u ? (s.timeAnchors || []).find((a) => a.uid === u.uid) || null : null;
}
function nearestTimeReturnCellS(s, r, c) {
  if (inB(r, c) && !s.board[r][c]) return { r, c };
  let best = null;
  for (let rr = 0; rr < SIZE; rr++) {
    for (let cc = 0; cc < SIZE; cc++) {
      if (s.board[rr][cc]) continue;
      const d = Math.abs(rr - r) + Math.abs(cc - c);
      if (!best || d < best.d || (d === best.d && (rr < best.r || (rr === best.r && cc < best.c)))) {
        best = { r: rr, c: cc, d };
      }
    }
  }
  return best ? { r: best.r, c: best.c } : null;
}
function addTimeAnchorS(s, u, kind, r, c) {
  if (!u || timeAnchorForS(s, u)) return null;
  if (!s.timeAnchors) s.timeAnchors = [];
  if (!s.timeAnchorSeq) s.timeAnchorSeq = 0;
  const a = { id: ++s.timeAnchorSeq, uid: u.uid, owner: u.player, heroId: u.heroId, kind, r, c, castTurn: s.turnSerial || 0, blastDone: false };
  s.timeAnchors.push(a);
  slog(s, "🌌 " + uname(s, u) + " 在 (" + (r + 1) + "," + (c + 1) + ") 留下时空锚点");
  return a;
}
function removeTimeAnchorS(s, anchor) {
  if (!anchor || !s.timeAnchors) return;
  s.timeAnchors = s.timeAnchors.filter((a) => a.id !== anchor.id);
}
function removeTimeAnchorsForS(s, uid) {
  if (!s.timeAnchors) return;
  s.timeAnchors = s.timeAnchors.filter((a) => a.uid !== uid);
}
function thunderRangeCellsS(r, c, includeCenter) {
  const out = [];
  const seen = new Set();
  const add = (rr, cc) => {
    if (!inB(rr, cc)) return;
    if (!includeCenter && rr === r && cc === c) return;
    const k = rr + "_" + cc;
    if (seen.has(k)) return;
    seen.add(k);
    out.push([rr, cc]);
  };
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) add(r + dr, c + dc);
  for (const [dr, dc] of DIRS) add(r + dr * 2, c + dc * 2);
  return out;
}
function inThunderRangeS(r, c, tr, tc) {
  const dr = r - tr, dc = c - tc;
  if (Math.abs(dr) <= 1 && Math.abs(dc) <= 1) return true;
  return (dr === 0 || dc === 0) && Math.abs(dr) + Math.abs(dc) <= 2;
}
function holyDomainForS(s, u) {
  if (!u) return null;
  const p = findPos(s, u);
  if (!p) return null;
  const cells = isTitanS(u) ? titanCellsS(s, u) : [[p.r, p.c]];
  return (s.holyDomains || []).find((d) => d.owner === u.player && d.cells.some(([r, c]) => cells.some(([ur, uc]) => ur === r && uc === c))) || null;
}
function unitBlockSourceS(s, u) {
  if (isDragonIceS(u)) return "冰龙·霜鳞";
  if (berserkerBlock(u)) return "狂化";
  if (holyDomainForS(s, u)) return "神圣加护";
  return "";
}
function addHolyDomainS(s, u, center) {
  if (!u || !center) return null;
  if (!s.holyDomains) s.holyDomains = [];
  if (s.holyDomains.some((d) => d.owner === u.player)) return null;
  if (!s.holyDomainSeq) s.holyDomainSeq = 0;
  const d = {
    id: ++s.holyDomainSeq,
    uid: u.uid,
    owner: u.player,
    center: { r: center.r, c: center.c },
    cells: thunderRangeCellsS(center.r, center.c, true),
    turns: 3,
    castTurn: s.turnSerial || 0,
  };
  s.holyDomains.push(d);
  slog(s, "✨ " + uname(s, u) + " 在 (" + (center.r + 1) + "," + (center.c + 1) + ") 展开【神圣加护】，持续 3 回合");
  return d;
}
function tickHolyDomainsS(s) {
  if (!s.holyDomains || !s.holyDomains.length) return;
  for (const d of s.holyDomains.slice()) {
    d.turns -= 1;
    if (d.turns <= 0) {
      s.holyDomains = s.holyDomains.filter((x) => x.id !== d.id);
      slog(s, "✨ 神圣加护领域消散");
    }
  }
}
function applyTimeStopS(s, target, source, skillName) {
  if (!target || !findPos(s, target) || isFormImmuneS(target) || isWaterGuardedS(target)) return false;
  if (target.timeStop) {
    target.timeStop.turns = Math.max(target.timeStop.turns || 1, 1);
    return true;
  }
  target.timeStop = { turns: 1, label: "时间停止", sourceUid: source ? source.uid : 0, sourcePlayer: source ? source.player : 0, skill: skillName || "", castTurn: s.turnSerial || 0 };
  target.timeStopPending = target.timeStopPending || [];
  slog(s, "⏳ " + uname(s, target) + " 进入【时间停止】：下个目标行动回合无法行动，所有回合计时暂停");
  return true;
}
function queueTimeStopEffectS(target, effect) {
  if (!target || !effect) return;
  target.timeStopPending = target.timeStopPending || [];
  target.timeStopPending.push(effect);
}
function endTimeStopS(s, target) {
  if (!target) return;
  target.timeStop = null;
  const pending = Array.isArray(target.timeStopPending) ? target.timeStopPending.slice() : [];
  target.timeStopPending = [];
  slog(s, "⏳ " + uname(s, target) + " 的【时间停止】结束，状态计时恢复");
  for (const eff of pending) {
    if (!findPos(s, target)) break;
    if (eff.kind === "guixiong") {
      const victims = (eff.victimUids || []).map((uid) => findUnitByUidS(s, uid)).filter((v) => v && findPos(s, v));
      let hit = 0;
      for (const v of victims) {
        applyDamage(s, v, eff.damage || 2, target);
        hit++;
      }
      slog(s, "👹 延迟结算·鬼雄反击：对九宫格内 " + hit + " 名敌人各造成 " + (eff.damage || 2) + " 点伤害");
    }
  }
}
function processTimeAnchorsStartS(s, player) {
  for (const anchor of (s.timeAnchors || []).slice()) {
    if (anchor.owner !== player) continue;
    if ((s.turnSerial || 0) <= (anchor.castTurn || 0)) continue;
    const caster = findUnitByUidS(s, anchor.uid);
    if (!caster || !findPos(s, caster)) {
      removeTimeAnchorS(s, anchor);
      continue;
    }
    if (anchor.kind !== "void" || anchor.blastDone) continue;
    const p = findPos(s, caster);
    const cells = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const rr = p.r + dr, cc = p.c + dc;
      if (inB(rr, cc)) cells.push([rr, cc]);
    }
    slog(s, "🌌 破空·延迟时空爆发：" + uname(s, caster) + " 当前位置的九宫格开始塌缩");
    for (const t of areaUnitsS(s, cells)) {
      if (isUnit(t) && !t.sword && t.player !== caster.player) {
        applyDamage(s, t, 2, caster);
      }
    }
    anchor.blastDone = true;
    if (checkVictory(s)) return;
  }
}
function processTimeAnchorsEndS(s, player) {
  for (const anchor of (s.timeAnchors || []).slice()) {
    if (anchor.owner !== player) continue;
    if ((s.turnSerial || 0) <= (anchor.castTurn || 0)) continue;
    const caster = findUnitByUidS(s, anchor.uid);
    if (!caster || !findPos(s, caster)) {
      removeTimeAnchorS(s, anchor);
      continue;
    }
    const from = findPos(s, caster);
    const dest = (from && from.r === anchor.r && from.c === anchor.c)
      ? { r: from.r, c: from.c }
      : nearestTimeReturnCellS(s, anchor.r, anchor.c);
    if (dest && from) {
      if (from.r !== dest.r || from.c !== dest.c) {
        s.board[dest.r][dest.c] = caster;
        s.board[from.r][from.c] = null;
      }
      slog(s, "🌌 " + uname(s, caster) + " " + (from.r === dest.r && from.c === dest.c ? "仍停留在时空锚点原位" : "沿时空锚点回到 (" + (dest.r + 1) + "," + (dest.c + 1) + ")") + (dest.r === anchor.r && dest.c === anchor.c ? "" : "（锚点被占据，改在最近空格）"));
    } else {
      slog(s, "🌌 " + uname(s, caster) + " 没有合法回归落点，位置保持不变");
    }
    removeTimeAnchorS(s, anchor);
    if (checkVictory(s)) return;
  }
}
function reviveAllyFromGraveS(s, rec, tr, tc, hp) {
  if (!rec) return null;
  const def = heroDef(rec.heroId);
  if (!def) return null;
  const snap = rec.snapshot ? JSON.parse(JSON.stringify(rec.snapshot)) : null;
  const revived = snap ? Object.assign({}, snap, { uid: s.unitSeq++, heroId: def.id, player: rec.player, hp: Math.min(hp, def.hp), maxHp: def.hp })
    : { uid: s.unitSeq++, heroId: def.id, player: rec.player, hp: Math.min(hp, def.hp), maxHp: def.hp,
        shield: 0, shieldLayers: [], frozen: 0, swords: rec.swords || 0, usesLeft: rec.usesLeft || 0,
        usesArr: rec.usesArr && rec.usesArr.length ? rec.usesArr.slice() : undefined, statuses: {},
        lockUsed: !!rec.lockUsed, guixiongUsed: !!rec.guixiongUsed, sdStage: 0, dragonMoves: 0, empowerTurns: 0,
        chaseStage: 0, chaseMark: 0, wxtStage: 0, stealth: null, ravenBuff: false, ravenDouble: false, ravenDoubleUsed: false,
        metalBuff: false, metalTide: 0, meditate: null, facing: rec.player === 1 ? [0, 1] : [0, -1], rbStage: 0, rbBlade: null,
        rbDir: null, crowForm: null, copiedSkill: null, copiedUses: 0, copiedFrom: null };
  if (!revived.statuses) revived.statuses = {};
  revived.rbStage = 0; revived.rbBlade = null; revived.rbDir = null; revived.crowForm = null;
  removeCrossesForDeadS(s, rec.deadUid || (rec.snapshot && rec.snapshot.uid));
  s.board[tr][tc] = revived;
  s.graveyard = s.graveyard.filter((g) => g !== rec);
  slog(s, "💜 亡语：" + uname(s, revived) + " 在 (" + (tr + 1) + "," + (tc + 1) + ") 复活（" + revived.hp + " 点生命）");
  return revived;
}
function undeadSpawnCellS(s, cross, reserved) {
  if (!cross) return null;
  const ok = (r, c) => inB(r, c) && !s.board[r][c] && !reserved.has(r + "_" + c);
  if (ok(cross.r, cross.c)) return { r: cross.r, c: cross.c };
  let best = null;
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    if (!ok(r, c)) continue;
    const d = Math.abs(r - cross.r) + Math.abs(c - cross.c);
    if (!best || d < best.d || (d === best.d && (r < best.r || (r === best.r && c < best.c)))) best = { r, c, d };
  }
  return best ? { r: best.r, c: best.c } : null;
}
/* 多技能：每个技能各自的剩余次数（uses==null 用 9999 表示无限） */
function skillUsesLeft(s, u, idx) {
  const skills = unitSkills(u);
  const sk = skills[idx];
  if (!sk) return 0;
  if (sk.type === "dragoncharge" && isDragonknightS(u)) {
    const v = isDragonFormS(u) ? u.dragonDragonUses : u.dragonHumanUses;
    return v == null ? 1 : v;
  }
  if (sk.uses == null) return 9999;
  if (u && u.divineSkill && sk === u.divineSkill) return u.divineUses != null ? u.divineUses : sk.uses;
  if (u && u.copiedSkill && sk === u.copiedSkill) return u.copiedUses != null ? u.copiedUses : sk.uses;
  // A lone native skill keeps its counter when a divine or copied skill is appended.
  if (idx === 0 && heroSkills(heroDef(u.heroId)).length === 1 && u.usesLeft != null) return u.usesLeft;
  return u.usesArr && u.usesArr[idx] != null ? u.usesArr[idx] : sk.uses;
}
function skillUsedThisTurnS(s, u, idx) {
  return !!(u && u.skillTurnUsed && u.skillTurnUsed[idx] === (s.turnSerial || 0));
}
function setSkillUses(s, u, idx, v) {
  if(u.heroId==="trickster"&&idx<2&&v>0&&u.usesArr?.[idx]===0)return;
  const skills = unitSkills(u);
  const sk0 = skills[idx];
  if (sk0 && sk0.type === "dragoncharge" && isDragonknightS(u)) {
    if (isDragonFormS(u)) u.dragonDragonUses = v;
    else u.dragonHumanUses = v;
    return;
  }
  if (sk0 && u && u.divineSkill && sk0 === u.divineSkill) { u.divineUses = v; return; }
  if (sk0 && u && u.copiedSkill && sk0 === u.copiedSkill) { u.copiedUses = v; return; }
  
  u.usesArr = u.usesArr || [];
  u.usesArr[idx] = v;
  if (idx === 0) u.usesLeft = v; // 兼容：主技能次数镜像
}
/* 被抓取：不能做任何动作 */
function isGrabbed(u) {
  return !!(u && u.statuses && u.statuses.grab && u.statuses.grab.turns > 0);
}
/* 被眩晕：不能移动 / 普攻 / 使用技能；按目标自身行动回合计时 */
function isStunned(u) {
  return !!(u && u.statuses && u.statuses.stun && u.statuses.stun.turns > 0);
}
/* 被定身：不能移动 / 位移技能；仍可普通攻击 / 非位移技能；按目标自身行动回合计时 */
function isRooted(u) {
  return !!(u && u.statuses && u.statuses.root && u.statuses.root.turns > 0);
}
/* 被沉默：主动/被动技能全部失效；仍可移动（除非同时定身）与普通攻击 */
function isSilenced(u) {
  return !!(u && u.statuses && u.statuses.silence && u.statuses.silence.turns > 0);
}
function isTimeStopped(u) {
  return !!(u && u.timeStop && (u.timeStop.turns || 0) > 0);
}
function isWaterGuardedS(u) {
  return !!(u && u.waterGuard);
}
function isDisabled(u) {
  return isGrabbed(u) || isStunned(u) || isTimeStopped(u) || isWaterGuardedS(u);
}
/* 定身：不能移动 / 主动位移，但仍可普通攻击与非位移技能 */
const SELF_MOVE_SKILLS = ["dash", "blink", "ziwei", "tianwei", "shuidiao", "duanlang", "thunder", "mistdash", "stealth", "thunderblade", "susano_dash", "push", "crosstep", "voidstep", "dragoncharge"];
function isSelfMoveSkillS(u, sk) {
  if (!sk) return false;
  if (SELF_MOVE_SKILLS.indexOf(sk.type) >= 0) return true;
  if (sk.type === "chase" && (u.chaseStage || 0) === 1) return true;
  return false;
}
function actionBlockReason(u) {
  if (isWaterGuardedS(u)) return "水之庇护";
  if (isTimeStopped(u)) return "时间停止";
  if (isGrabbed(u)) return "抓取";
  if (isStunned(u)) return "眩晕";
  if (isSilenced(u)) return "沉默";
  if (isRooted(u)) return "定身";
  return "";
}
/* 雷电之主：本方的强化英雄 */
function empoweredActorFor(s, player) {
  for (const u of unitsOf(s, player)) {
    if (isTimeStopped(u)) continue;
    if (u.heroId === "thunder" && (u.empowerTurns || 0) > 0) return u;
  }
  return null;
}
/* 本回合该单位是否还能行动（强化回合限定同一英雄） */
function canActNow(s, u) {
  if (s.turnActionUsed) return false;
  if (s.turnActionsLeft < s.turnActionsMax && s.turnActorUid && u && u.uid !== s.turnActorUid) return false;
  return true;
}
/* 花木兰·所向披靡：沿 (dr,dc) 击退最多 2 格；路径上的英雄向侧方推开（服务端权威） */
function chargeKnockbackS(s, tgt, dr, dc) {
  if (isFormImmuneS(tgt)) return { moved: 0, pushed: [], stun: false };
  const pushed = [];
  let moved = 0;
  for (let step = 0; step < 2; step++) {
    const p = findPos(s, tgt);
    if (!p) break;
    const nr = p.r + dr, nc = p.c + dc;
    if (!inB(nr, nc)) break;
    if (isTitanS(tgt)) {
      if (!canTitanFitS(s, tgt, nr, nc, false)) break;
      placeTitanFootprintS(s, tgt, nr, nc); moved++;
      continue;
    }
    const cell = s.board[nr][nc];
    if (!cell) {
      s.board[nr][nc] = tgt; s.board[p.r][p.c] = null; moved++;
      continue;
    }
    if (cell.sword || cell.pillar || cell.hammer) break;
    if (isFormImmuneS(cell)) break;
    const perp = [[-dc, dr], [dc, -dr]];
    const opts = [];
    for (const [pr, pc] of perp) {
      const sr = nr + pr, sc = nc + pc;
      if (inB(sr, sc) && !s.board[sr][sc]) opts.push({ r: sr, c: sc });
    }
    if (!opts.length) break;
    const dest = opts[Math.floor(0.5 * opts.length)];
    s.board[dest.r][dest.c] = cell;
    s.board[nr][nc] = null;
    pushed.push({ unit: cell, from: { r: nr, c: nc }, to: dest });
    const p2 = findPos(s, tgt);
    if (!p2) break;
    s.board[nr][nc] = tgt; s.board[p2.r][p2.c] = null; moved++;
  }
  return { moved, pushed, stun: moved < 2 };
}
/* 雷电之主：随机击退到四周一个合法格 */
function randomKnockback(s, t) {
  if (isFormImmuneS(t)) return null;
  const p = findPos(s, t);
  if (!p) return null;
  const opts = [];
  for (const [dr, dc] of DIRS) {
    const nr = p.r + dr, nc = p.c + dc;
    if (!inB(nr, nc) || s.board[nr][nc]) continue;
    if (isTitanS(t) && !canTitanFitS(s, t, nr, nc, false)) continue;
    opts.push({ r: nr, c: nc });
  }
  if (!opts.length) return null;
  const pick = opts[Math.floor(0.5 * opts.length)];
  if (isTitanS(t)) placeTitanFootprintS(s, t, pick.r, pick.c);
  else { s.board[pick.r][pick.c] = t; s.board[p.r][p.c] = null; }
  return pick;
}
/* 孤胆 / 霸体 / 伤害加成 */
function alliesIn3x3(s, u) {
  const p = findPos(s, u);
  if (!p) return 0;
  let n = 0;
  const seen = new Set();
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const v = unitAtS(s, p.r + dr, p.c + dc);
    if (v && v !== u && !v.sword && !isMirrorS(v) && v.player === u.player && !seen.has(v.uid)) { seen.add(v.uid); n++; }
  }
  return n;
}
const isLoneActive = (s, u) => !!(u && !u.sword && hasPassiveEffectS(u, "lone", "孤胆") && alliesIn3x3(s, u) === 0);
/* 狂战士·狂化：按当前实际生命值动态计算阶段。 */
function berserkerStage(u) {
  if (!u || u.sword) return 0;
  if (!hasPassiveEffectS(u, "berserker", "狂化")) return 0;
  const hp = Number(u.hp);
  if (!Number.isFinite(hp)) return 0;
  if (hp <= 1) return 4;
  if (hp <= 2) return 3;
  if (hp <= 3) return 2;
  if (hp <= 4) return 1;
  return 0;
}
function berserkerNormalBonus(u) {
  const stage = berserkerStage(u);
  return stage > 0 ? 1 + (stage >= 4 ? 1 : 0) : 0;
}
function berserkerBlock(u) {
  return berserkerStage(u) >= 3;
}
const hasSuperArmor = (s, u) => isLoneActive(s, u) || berserkerStage(u) >= 2;
const attackerBonus = (s, u) => (s.assaultPlayer === u.player ? 1 : 0) + (isLoneActive(s, u) ? 1 : 0);
const soulAttackPenaltyS = (u) => (u && u.statuses && u.statuses.soulMark && u.statuses.soulMark.turns > 0 ? 0.5 : 0);
/* 负面状态：伤害先结算，负面效果受霸体免疫 */
function applyNegativeStatus(s, target, kind, opts) {
  opts = opts || {};
  let dmg = 0;
  if (opts.damage) dmg = applyDamage(s, target, opts.damage);
  if (!findPos(s, target)) return { applied: false, immune: false, damage: dmg, dead: true };
  if (isWaterGuardedS(target)) {
    slog(s, "💧 水之庇护：" + uname(s, target) + " 免疫了【" + (opts.label || kind) + "】");
    return { applied: false, immune: true, damage: dmg };
  }
  if (isFormImmuneS(target)) {
    slog(s, (isCrowFormS(target) ? "🪶 鸦天狗" : "🛡 禅坐") + "：免疫了【" + (opts.label || kind) + "】");
    return { applied: false, immune: true, damage: dmg };
  }
  if (!opts.ignoreSuperArmor && hasSuperArmor(s, target)) {
    slog(s, "🛡 霸体：" + uname(s, target) + " 抵抗了【" + (opts.label || kind) + "】");
    return { applied: false, immune: true, damage: dmg };
  }
  target.statuses = target.statuses || {};
  const prev = target.statuses[kind];
  const next = Object.assign({ kind, label: opts.label || kind }, opts);
  if (prev && prev.turns != null && next.turns != null) next.turns = Math.max(prev.turns, next.turns);
  target.statuses[kind] = next;
  if (!opts.silent) slog(s, "⛓ " + uname(s, target) + " 被施加【" + (opts.label || kind) + "】（" + (opts.turns != null ? opts.turns : 1) + " 回合内无法行动）");
  return { applied: true, immune: false, damage: dmg };
}
function tickStatuses(s, player) {
  for (const u of unitsOf(s, player)) {
    if (isTimeStopped(u)) {
      u.timeStop.turns -= 1;
      if (u.timeStop.turns <= 0) endTimeStopS(s, u);
      continue;
    }
    if (!u.statuses) continue;
    for (const k of Object.keys(u.statuses)) {
      const st = u.statuses[k];
      if (st.turns == null) continue;
      st.turns -= 1;
      if (st.turns <= 0) {
        if (st.endDamage) applyDamage(s, u, st.endDamage);
        delete u.statuses[k];
      }
    }
  }
}
const isSword = (cell) => !!cell && cell.sword === true;
const isPillar = (cell) => !!cell && cell.pillar === true;
const isHammer = (cell) => !!cell && cell.hammer === true;
const isTitanPart = (cell) => !!cell && cell.titanPart === true;
const isUnit = (cell) => !!cell && !cell.sword && !cell.pillar && !cell.hammer && !cell.titanPart;
const isTitanS = (u) => !!(u && !u.sword && u.size === 2);
const isWolfkingS = (u) => !!(u && u.heroId === "wolfking");
const isWolfHumanS = (u) => isWolfkingS(u) && u.wolfForm !== "wolf";
function findUnitByUidS(s, uid) {
  if (uid == null) return null;
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const u = s.board[r][c];
    if (u && u.uid === uid && isUnit(u)) return u;
  }
  return null;
}
function areaUnitsS(s, cells) {
  const units = new Set();
  for (const [r,c] of cells) {
    const v = unitAtS(s, r,c);
    if (isUnit(v)) units.add(v);
  }
  return [...units];
}
function unitAtS(s, r, c) {
  if (!inB(r, c)) return null;
  const cell = s.board[r][c];
  if (!cell) return null;
  if (cell.titanPart) return findUnitByUidS(s, cell.ownerUid);
  if (cell.pillar || cell.hammer) return null;
  return cell;
}
function titanCellsForAnchorS(tr, tc) {
  return [[tr, tc], [tr, tc + 1], [tr + 1, tc], [tr + 1, tc + 1]].filter(([r, c]) => inB(r, c));
}
function titanCellsS(s, u) {
  const p = findPos(s, u);
  return p && isTitanS(u) ? titanCellsForAnchorS(p.r, p.c) : (p ? [[p.r, p.c]] : []);
}
function titanPartAtS(s, r, c, u) {
  const cell = inB(r, c) ? s.board[r][c] : null;
  return !!(cell && cell.titanPart && u && cell.ownerUid === u.uid);
}
function clearTitanFootprintS(s, u) {
  if (!u) return;
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const cell = s.board[r][c];
    if (cell === u || (cell && cell.titanPart && cell.ownerUid === u.uid)) s.board[r][c] = null;
  }
}
function canTitanFitS(s, u, tr, tc, pickOwnHammer) {
  if (!u) return false;
  if (!inB(tr, tc) || !inB(tr + 1, tc + 1)) return false;
  for (const [r, c] of titanCellsForAnchorS(tr, tc)) {
    const cell = s.board[r][c];
    if (cell === u || titanPartAtS(s, r, c, u)) continue;
    if (!cell) continue;
    if (pickOwnHammer && isHammer(cell) && cell.owner === u.player) continue;
    return false;
  }
  return true;
}
function placeTitanFootprintS(s, u, tr, tc) {
  clearTitanFootprintS(s, u);
  s.board[tr][tc] = u;
  for (const [r, c] of titanCellsForAnchorS(tr, tc)) {
    if (r === tr && c === tc) continue;
    s.board[r][c] = { titanPart: true, ownerUid: u.uid };
  }
  return true;
}
function endTitanFormS(s, u, silent) {
  if (!u || !isTitanS(u)) return;
  const p = findPos(s, u);
  clearTitanFootprintS(s, u);
  u.size = 1;
  u.titanTurns = 0;
  if (p) {
    s.board[p.r][p.c] = u;
    if (!silent) slog(s, "🗿 " + uname(s, u) + " 的泰坦之力结束，恢复 1×1 体型");
  }
}
function tickTitansS(s, player) {
  for (const u of unitsOf(s, player)) {
    if (!isTitanS(u) || isTimeStopped(u)) continue;
    u.titanTurns = Math.max(0, (u.titanTurns || 0) - 1);
    if (u.titanTurns <= 0) endTitanFormS(s, u, false);
    else slog(s, "🗿 " + uname(s, u) + " 的泰坦之力剩余 " + u.titanTurns + " 回合");
  }
}
function hammerAtS(s, r, c) {
  const cell = inB(r, c) ? s.board[r][c] : null;
  return isHammer(cell) ? cell : null;
}
function findHammerS(s, ownerUid) {
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const cell = s.board[r][c];
    if (isHammer(cell) && (ownerUid == null || cell.ownerUid === ownerUid)) return { r, c, cell };
  }
  return null;
}
function removeHammerS(s, ownerUid) {
  const h = findHammerS(s, ownerUid);
  if (!h) return false;
  s.board[h.r][h.c] = null;
  return true;
}
function placeHammerS(s, owner, ownerUid, r, c) {
  if (!inB(r, c) || s.board[r][c]) return false;
  s.board[r][c] = { hammer: true, owner, ownerUid, uid: s.unitSeq++ };
  return true;
}
function pickupHammerAtS(s, u, cells) {
  if (!u || u.heroId !== "hillking") return false;
  const list = cells && cells.length ? cells : (findPos(s, u) ? [[findPos(s, u).r, findPos(s, u).c]] : []);
  for (const [r, c] of list) {
    const h = hammerAtS(s, r, c);
    if (!h || h.owner !== u.player) continue;
    s.board[r][c] = null;
    u.hammerBuff = true;
    slog(s, "🔨 " + uname(s, u) + " 捡起战争之锤，下一次普通攻击 +1");
    return true;
  }
  return false;
}
function pushUnitToAdjacentS(s, tgt) {
  if (!tgt || isFormImmuneS(tgt)) return null;
  const p = findPos(s, tgt);
  if (!p) return null;
  const dirs = DIRS.slice().sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  for (const [dr, dc] of dirs) {
    const nr = p.r + dr, nc = p.c + dc;
    if (!inB(nr, nc) || s.board[nr][nc]) continue;
    if (isTitanS(tgt)) {
      if (!canTitanFitS(s, tgt, nr, nc, false)) continue;
      placeTitanFootprintS(s, tgt, nr, nc);
    } else {
      s.board[nr][nc] = tgt; s.board[p.r][p.c] = null;
    }
    return { r: nr, c: nc };
  }
  return null;
}
function hammerCrossCellsS(r, c) {
  return [[r, c], ...DIRS.map(([dr, dc]) => [r + dr, c + dc])].filter(([rr, cc]) => inB(rr, cc));
}
function findAdjacentFreeForS(s, unit) {
  const p = findPos(s, unit);
  if (!p) return null;
  for (const [dr, dc] of DIRS) {
    const nr = p.r + dr, nc = p.c + dc;
    if (!inB(nr, nc) || s.board[nr][nc]) continue;
    if (isTitanS(unit) && !canTitanFitS(s, unit, nr, nc, false)) continue;
    return { r: nr, c: nc };
  }
  return null;
}
function hammerLandingLegalS(s, r, c, player) {
  if (!inB(r, c)) return false;
  const cell = s.board[r][c];
  if (!cell) return true;
  if (isUnit(cell) && cell.player !== player && !isTitanS(cell)) return !!findAdjacentFreeForS(s, cell);
  return false;
}
function titanPlacementAnchorsS(s, u) {
  const p = findPos(s, u);
  if (!p || isTitanS(u)) return [];
  const cand = [
    { r: p.r, c: p.c },
    { r: p.r - 1, c: p.c },
    { r: p.r, c: p.c - 1 },
    { r: p.r - 1, c: p.c - 1 },
  ];
  const seen = new Set();
  const out = [];
  for (const a of cand) {
    const k = a.r + "_" + a.c;
    if (seen.has(k)) continue;
    seen.add(k);
    if (!inB(a.r, a.c) || !inB(a.r + 1, a.c + 1)) continue;
    if (p.r < a.r || p.r > a.r + 1 || p.c < a.c || p.c > a.c + 1) continue;
    if (canTitanFitS(s, u, a.r, a.c, u.heroId === "hillking")) out.push(a);
  }
  return out;
}
function titanAnchorForClickS(s, u, tr, tc) {
  const anchors = titanPlacementAnchorsS(s, u);
  const exact = anchors.find((a) => a.r === tr && a.c === tc);
  if (exact) return exact;
  return anchors.find((a) => tr >= a.r && tr <= a.r + 1 && tc >= a.c && tc <= a.c + 1) || null;
}
function titanPlacementCellsS(anchor) {
  return [[anchor.r, anchor.c], [anchor.r, anchor.c + 1], [anchor.r + 1, anchor.c], [anchor.r + 1, anchor.c + 1]];
}
function titanAttackPairsS(s, u) {
  const p = findPos(s, u);
  if (!p || !isTitanS(u)) return [];
  const sides = [
    [[p.r - 1, p.c], [p.r - 1, p.c + 1]],
    [[p.r + 2, p.c], [p.r + 2, p.c + 1]],
    [[p.r, p.c - 1], [p.r + 1, p.c - 1]],
    [[p.r, p.c + 2], [p.r + 1, p.c + 2]],
  ];
  return sides.filter((pair) => pair.every(([r, c]) => inB(r, c)));
}
function titanPairForS(s, u, r, c) {
  return titanAttackPairsS(s, u).find((pair) => pair.some(([rr, cc]) => rr === r && cc === c)) || null;
}
function minDistToTitanS(s, u, r, c) {
  if (!isTitanS(u)) return Math.abs(r - (findPos(s, u)?.r ?? r)) + Math.abs(c - (findPos(s, u)?.c ?? c));
  return Math.min(...titanCellsS(s, u).map(([rr, cc]) => Math.abs(r - rr) + Math.abs(c - cc)));
}

/* ============================ 山丘之王·推山 / 石柱（服务端权威） ============================ */
const PILLAR_TURNS = 3; // 生成当回合结束不扣；之后每个完整回合结束 -1

function pushDirInfoS(s, u, r, c, dr, dc, ignoreCell) {
  const r1 = r + dr, c1 = c + dc;
  if (!inB(r1, c1)) return null;
  const a = (ignoreCell && ignoreCell.r === r1 && ignoreCell.c === c1) ? null : s.board[r1][c1];
  if (a) {
    if (!isUnit(a)) return null;
    if (a.player === u.player) return null;
    return { r: r1, c: c1, unit: a, dist: 1 };
  }
  const r2 = r + dr * 2, c2 = c + dc * 2;
  if (!inB(r2, c2)) return null;
  const b = (ignoreCell && ignoreCell.r === r2 && ignoreCell.c === c2) ? null : s.board[r2][c2];
  if (isUnit(b) && b.player !== u.player) return { r: r2, c: c2, unit: b, dist: 2 };
  return null;
}
function pushUnitForwardS(s, tgt, dr, dc, steps) {
  if (isFormImmuneS(tgt)) return 0;
  let moved = 0;
  for (let i = 0; i < steps; i++) {
    const p = findPos(s, tgt);
    if (!p) break;
    const nr = p.r + dr, nc = p.c + dc;
    if (!inB(nr, nc)) break;
    if (isTitanS(tgt)) {
      if (!canTitanFitS(s, tgt, nr, nc, false)) break;
      placeTitanFootprintS(s, tgt, nr, nc); moved++;
      continue;
    }
    if (s.board[nr][nc]) break;
    s.board[nr][nc] = tgt; s.board[p.r][p.c] = null; moved++;
  }
  return moved;
}
function squeezeOutOfCellS(s, unit, cr, cc, nr, nc) {
  if (isFormImmuneS(unit)) return null;
  const p = findPos(s, unit);
  if (!p) return null;
  const ok = (r, c) => inB(r, c) && !s.board[r][c] && !(r === cr && c === cc);
  const dr = Math.sign(nr - cr), dc = Math.sign(nc - cc);
  const dirs = [[dr, dc]].concat(DIRS.filter((d) => !(d[0] === dr && d[1] === dc)));
  for (const [rr, cc2] of dirs) {
    const tr = p.r + rr, tc = p.c + cc2;
    if (!ok(tr, tc)) continue;
    if (isTitanS(unit)) {
      if (!canTitanFitS(s, unit, tr, tc, false)) continue;
      placeTitanFootprintS(s, unit, tr, tc);
    } else s.board[tr][tc] = unit;
    if (!isTitanS(unit)) s.board[p.r][p.c] = null;
    return { r: tr, c: tc };
  }
  let best = null;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (!ok(r, c)) continue;
      if (isTitanS(unit) && !canTitanFitS(s, unit, r, c, false)) continue;
      const d = Math.abs(r - p.r) + Math.abs(c - p.c);
      if (!best || d < best.d || (d === best.d && (r < best.r || (r === best.r && c < best.c)))) best = { r, c, d };
    }
  }
  if (!best) return null;
  if (isTitanS(unit)) placeTitanFootprintS(s, unit, best.r, best.c);
  else { s.board[best.r][best.c] = unit; s.board[p.r][p.c] = null; }
  return { r: best.r, c: best.c };
}
/* 相邻格有英雄 → 强制挤开后再升起石柱；剑刃/已有石柱/越界不生成 */
function createPillarsAroundS(s, r, c, owner) {
  const cells = [];
  const squeezed = [];
  for (const [dr, dc] of DIRS) {
    const rr = r + dr, cc = c + dc;
    if (!inB(rr, cc)) continue;
    const cell = s.board[rr][cc];
    if (cell) {
      if (!isUnit(cell)) continue;
      const dest = squeezeOutOfCellS(s, cell, r, c, rr, cc);
      if (!dest) continue;
      squeezed.push({ unit: cell, to: dest });
    }
    if (s.board[rr][cc]) continue;
    s.board[rr][cc] = { pillar: true, uid: s.unitSeq++, owner, turns: PILLAR_TURNS, fresh: true };
    cells.push({ r: rr, c: cc });
  }
  return { cells, squeezed };
}
function tickPillarsS(s) {
  const broken = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const p = s.board[r][c];
      if (!isPillar(p)) continue;
      if (p.scenePillar) continue;                 // 霜月场景墙体永久存在
      if (p.fresh) { p.fresh = false; continue; }
      p.turns = (p.turns || 0) - 1;
      if (p.turns <= 0) { s.board[r][c] = null; broken.push({ r, c }); }
    }
  }
  if (broken.length) slog(s, "🪨 临时石柱已经消失（" + broken.length + " 根）");
  return broken;
}

/* ============================ 渡鸦（服务端权威） ============================ */
const RAVEN_STEALTH_TURNS = 3;
const MIST_TURNS = 3;

/* ============================ 金蝉：禅坐 / 神掌（服务端） ============================ */
function isMeditatingS(u) { return !!(u && u.meditate); }
function resolveMeditateTurnS(s, player) {
  for (const u of unitsOf(s, player)) {
    if (isTimeStopped(u)) continue;
    const md = u.meditate;
    if (!md) continue;
    if ((s.turnSerial || 0) <= (md.castTurn || 0)) continue;
    meditatePulseS(s, u);
    md.turns -= 1;
    if (md.turns <= 0) endMeditateS(s, u);
  }
}
function meditatePulseS(s, u) {
  const p = findPos(s, u);
  if (!p) return;
  const md = u.meditate;
  const cells = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const rr = p.r + dr, cc = p.c + dc;
    if (inB(rr, cc)) cells.push([rr, cc]);
  }
  let remD = Math.max(0, 3 - (md.dealt || 0));
  let remH = Math.max(0, 3 - (md.healed || 0));
  const enemies = areaUnitsS(s, cells).filter(t=>t.player !== u.player);
  enemies.sort((a, b) => { const pa = findPos(s, a), pb = findPos(s, b); return (pa.r - pb.r) || (pa.c - pb.c); });
  let hits = 0, heals = 0;
  for (const e of enemies) {
    if (remD <= 0) break;
    if (!findPos(s, e)) continue;
    const dealt = applyDamage(s, e, Math.min(1, remD), u);
    if (dealt > 0) { remD -= dealt; md.dealt = (md.dealt || 0) + dealt; hits++; }
  }
  const allies = cells.map(([r, c]) => s.board[r][c]).filter((t) => isUnit(t) && t !== u && t.player === u.player);
  allies.sort((a, b) => { const pa = findPos(s, a), pb = findPos(s, b); return (pa.r - pb.r) || (pa.c - pb.c); });
  for (const a of allies) {
    if (remH <= 0) break;
    if (!findPos(s, a) || a.hp >= a.maxHp) continue;
    const healed = Math.min(1, remH, a.maxHp - a.hp);
    if (healed <= 0) continue;
    a.hp += healed; remH -= healed; md.healed = (md.healed || 0) + healed; heals++;
  }
  slog(s, "🧘 禅坐·佛光：" + hits + " 名敌人受到冲击，" + heals + " 名友军恢复生命（累计伤害 " + md.dealt + "/3，治疗 " + md.healed + "/3）");
}
function endMeditateS(s, u) {
  if (!u || !u.meditate) return;
  const md = u.meditate;
  u.meditate = null;
  const healed = Math.max(0, Math.min(2, u.maxHp - u.hp));
  if (healed > 0) u.hp += healed;
  slog(s, "🪷 禅坐结束：" + uname(s, u) + " 恢复 " + healed + " 点生命（累计伤害 " + md.dealt + "/3，治疗 " + md.healed + "/3）");
}

/* ============================ 鹰佐：雷劈 / 雷鸣刀（服务端） ============================ */
const FACE_NAME_S = { "0,1": "右", "0,-1": "左", "1,0": "下", "-1,0": "上" };
function faceDirS(u) {
  if (!u || !Array.isArray(u.facing) || u.facing.length !== 2) return u && u.player === 2 ? [0, -1] : [0, 1];
  return u.facing;
}
function faceNameS(u) { return FACE_NAME_S[faceDirS(u).join(",")] || "右"; }
function setFaceS(u, dr, dc) { u.facing = [dr, dc]; }
function resetThunderbladeS(u) {
  if (!u) return;
  u.rbStage = 0;
  u.rbBlade = null;
  u.rbDir = null;
}
function raikiriDirInfoS(s, u, r, c, dr, dc) {
  const r1 = r + dr, c1 = c + dc;
  if (!inB(r1, c1)) return null;
  const cell1 = unitAtS(s, r1,c1) || s.board[r1][c1];
  if (isSword(cell1) || isPillar(cell1)) return null;
  if (isUnit(cell1)) {
    if (cell1.player === u.player) return null;
    return { hits: [{ r: r1, c: c1, dmg: 1 }] };
  }
  const r2 = r + dr * 2, c2 = c + dc * 2;
  if (!inB(r2, c2)) return null;
  const cell2 = unitAtS(s, r2,c2) || s.board[r2][c2];
  if (isSword(cell2) || isPillar(cell2)) return null;
  if (isUnit(cell2) && cell2.player !== u.player) return { hits: [{ r: r2, c: c2, dmg: 2 }] };
  return null;
}
function tbForwardInfoS(s, u, r, c) {
  const [dr, dc] = faceDirS(u);
  const mr = r + dr, mc = c + dc;
  if (!inB(mr, mc) || s.board[mr][mc]) return null;
  const br = r + dr * 2, bc = c + dc * 2;
  if (!inB(br, bc)) return null;
  const bcell = s.board[br][bc];
  if (isSword(bcell) || isPillar(bcell)) return null;
  return { dir: [dr, dc], r: mr, c: mc, br, bc };
}
function tbLineCellsS(a, b) {
  if (!a || !b) return null;
  const dr = Math.sign(b.r - a.r), dc = Math.sign(b.c - a.c);
  const adr = Math.abs(b.r - a.r), adc = Math.abs(b.c - a.c);
  if (!(adr === 0 || adc === 0 || adr === adc)) return null;
  const n = Math.max(adr, adc);
  const out = [];
  for (let k = 0; k <= n; k++) out.push({ r: a.r + dr * k, c: a.c + dc * k });
  return out;
}

/* ============================ 须佐：黑炎 / 鸦天狗（服务端） ============================ */
const BLACK_FLAME_TURNS_S = 3;
const CROW_FORM_TURNS_S = 3;
function isCrowFormS(u) { return !!(u && u.crowForm); }
function isFormImmuneS(u) { return isMeditatingS(u) || isCrowFormS(u) || isWaterGuardedS(u); }
function resetCrowFormS(u) { if (u) u.crowForm = null; }
function blackFlameKeyS(r, c) { return r + "_" + c; }
function blackFlameAtS(s, r, c) { return (s.blackFlames && s.blackFlames[blackFlameKeyS(r, c)]) || null; }
function addBlackFlameAtS(s, r, c, owner) {
  if (!inB(r, c)) return false;
  if (!s.blackFlames) s.blackFlames = {};
  const key = blackFlameKeyS(r, c);
  if (s.blackFlames[key]) { s.blackFlames[key].turns = BLACK_FLAME_TURNS_S; return false; }
  s.blackFlames[key] = { turns: BLACK_FLAME_TURNS_S, fresh: true, owner };
  return true;
}
function tickBlackFlamesS(s) {
  if (!s.blackFlames) return;
  for (const key of Object.keys(s.blackFlames)) {
    const f = s.blackFlames[key];
    if (f.fresh) { f.fresh = false; continue; }
    f.turns -= 1;
    if (f.turns <= 0) delete s.blackFlames[key];
  }
}

/* ============================ 天穹射手：穿云箭 / 天罚 ============================ */
function skyarrowPlanS(s, u, r, c, dr, dc) {
  if (!u || (!dr && !dc) || (dr !== 0 && dc !== 0)) return null;
  const path = [];
  for (let k = 1; k < SIZE; k++) {
    const rr = r + dr * k, cc = c + dc * k;
    if (!inB(rr, cc)) return { path, hit: null, blocked: "edge", target: null, dir: [dr, dc] };
    const cell = s.board[rr][cc];
    path.push([rr, cc]);
    if (isPillar(cell) || isHammer(cell)) return { path, hit: null, blocked: "pillar", target: null, dir: [dr, dc] };
    if (isTitanPart(cell)) {
      const t = unitAtS(s, rr, cc);
      return { path, hit: t && t.player !== u.player ? t : null, blocked: t && t.player === u.player ? "ally" : "enemy", target: { r: rr, c: cc }, dir: [dr, dc] };
    }
    if (isUnit(cell)) {
      return { path, hit: cell.player !== u.player ? cell : null, blocked: cell.player === u.player ? "ally" : "enemy", target: { r: rr, c: cc }, dir: [dr, dc] };
    }
  }
  return { path, hit: null, blocked: "edge", target: null, dir: [dr, dc] };
}
function meteorCellsS(r, c, radius) {
  const out = [];
  const rad = radius == null ? 1 : radius;
  for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad; dc <= rad; dc++) {
    const rr = r + dr, cc = c + dc;
    if (inB(rr, cc)) out.push([rr, cc]);
  }
  return out;
}
function findUnitByUidS(s, uid) {
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const u = s.board[r][c];
    if (isUnit(u) && u.uid === uid) return u;
  }
  return null;
}
function addMeteorS(s, u, r, c, sk) {
  if (!s.meteors) s.meteors = [];
  if (!s.meteorSeq) s.meteorSeq = 0;
  const m = {
    id: ++s.meteorSeq,
    r, c,
    owner: u.player,
    casterUid: u.uid,
    casterHeroId: u.heroId,
    turns: sk.delayTurns == null ? 2 : sk.delayTurns,
    damage: sk.damage == null ? 2 : sk.damage,
    radius: sk.radius == null ? 1 : sk.radius,
  };
  s.meteors.push(m);
  return m;
}
function resolveMeteorS(s, m) {
  if (!m) return;
  const cells = meteorCellsS(m.r, m.c, m.radius);
  slog(s, "☄ 天罚降临！陨星坠落在 (" + (m.r + 1) + "," + (m.c + 1) + ")，3×3 范围内的敌方英雄受到 " + m.damage + " 点伤害");
  const caster = findUnitByUidS(s, m.casterUid) || { uid: -1, heroId: m.casterHeroId || "ranger", player: m.owner };
  let hit = 0;
  for (const v of areaUnitsS(s, cells)) {
    if (!isUnit(v) || v.player === m.owner) continue;
    const dealt = applyDamage(s, v, m.damage, caster);
    hit++;
    slog(s, "☄ 天罚命中：" + uname(s, v) + " 受到 " + m.damage + " 点伤害" + (dealt > 0 ? "（实际扣血 " + dealt + "）" : "（未造成生命伤害）"));
  }
  if (!hit) slog(s, "☄ 天罚落点范围内没有敌方英雄，未造成伤害");
}
function tickMeteorsS(s, endedPlayer) {
  if (!s.meteors || !s.meteors.length) return;
  const due = [];
  for (const m of s.meteors) {
    if (m.owner === endedPlayer) continue;
    m.turns -= 1;
    if (m.turns > 0) {
      slog(s, "☄ 天罚倒计时：玩家" + m.owner + "·天穹射手的陨星还有 " + m.turns + " 个完整对手回合坠落（落点 (" + (m.r + 1) + "," + (m.c + 1) + ")）");
    } else {
      due.push(m);
    }
  }
  for (const m of due) {
    resolveMeteorS(s, m);
    if (checkVictory(s)) break;
  }
  s.meteors = s.meteors.filter((m) => due.indexOf(m) < 0);
}
function applyBlackFlameS(s, player) {
  for (const u of unitsOf(s, player).slice()) {
    if (isTimeStopped(u)) continue;
    const p = findPos(s, u);
    if (!p) continue;
    const f = titanCellsS(s, u).map(([r,c])=>blackFlameAtS(s, r,c)).find(v=>v && v.owner!==u.player);
    if (!f) continue;
    if (f.owner === u.player) continue; // 黑炎不伤害施放者一方
    const dealt = applyDamage(s, u, 0.5, null);
    if (dealt > 0) slog(s, "🔥 黑炎：" + uname(s, u) + " 受到 0.5 点伤害（余 " + u.hp + "）");
  }
}
function crowDirOfS(u) {
  const f = u && u.crowForm;
  if (f && Array.isArray(f.dir)) return f.dir;
  return faceDirS(u);
}
function crowAreaS(s, u) {
  const p = findPos(s, u);
  if (!p) return [];
  const d = crowDirOfS(u);
  const cr = p.r + d[0], cc = p.c + d[1];
  if (!inB(cr, cc)) return [];
  const out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const rr = cr + dr, c2 = cc + dc;
    if (inB(rr, c2)) out.push([rr, c2]);
  }
  return out;
}
function crowPulseS(s, u) {
  const cells = crowAreaS(s, u);
  if (!cells.length) return;
  let hit = 0;
  for (const e of areaUnitsS(s, cells)) {
    if (!isUnit(e) || e === u || e.player === u.player) continue;
    const dealt = applyDamage(s, e, 0.5, u);
    if (dealt > 0) hit++;
  }
  slog(s, "🪶 鸦天狗·风压：正前方九宫格内 " + hit + " 名敌人各受到 0.5 点伤害");
}
function endCrowFormS(s, u) {
  if (!u || !u.crowForm) return;
  u.crowForm = null;
  slog(s, "🪶 " + uname(s, u) + " 的鸦天狗形态结束，解除无敌与行动限制");
}
function resolveCrowTurnS(s, player) {
  for (const u of unitsOf(s, player)) {
    if (isTimeStopped(u)) continue;
    const f = u.crowForm;
    if (!f) continue;
    if ((s.turnSerial || 0) <= (f.castTurn || 0)) continue;
    crowPulseS(s, u);
    f.turns -= 1;
    if (f.turns <= 0) endCrowFormS(s, u);
  }
}
function cellsAround3S(r, c) {
  const out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const rr = r + dr, cc = c + dc;
    if (inB(rr, cc)) out.push([rr, cc]);
  }
  return out;
}
const SUSANO_DIAG_S = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
function susanoDashPlanS(s, u, r, c, dr, dc) {
  const r1 = r + dr, c1 = c + dc, r2 = r + dr * 2, c2 = c + dc * 2;
  if (!inB(r1, c1) || !inB(r2, c2)) return null;
  const first = unitAtS(s, r1,c1) || s.board[r1][c1];
  if (isPillar(first) || isSword(first)) return null;
  if (s.board[r2][c2]) return null;
  const target = isUnit(first) && first.player !== u.player ? first : null;
  return { first: { r: r1, c: c1 }, second: { r: r2, c: c2 }, target };
}
function susanoPullPlanS(s, u, r, c, dr, dc) {
  const r1 = r + dr, c1 = c + dc, r2 = r + dr * 2, c2 = c + dc * 2;
  if (!inB(r1, c1)) return null;
  const t = unitAtS(s, r1, c1);
  if (!isUnit(t) || t.player === u.player || hiddenFromS(t, u.player)) return null;
  const landing = inB(r2, c2) && !s.board[r2][c2] ? { r: r2, c: c2 } : null;
  return { target: t, from: { r: r1, c: c1 }, landing };
}
function susanoArrowPlanS(s, u, r, c, dr, dc) {
  const r1 = r + dr, c1 = c + dc, r2 = r + dr * 2, c2 = c + dc * 2;
  if (!inB(r1, c1)) return null;
  const first = s.board[r1][c1], hit = unitAtS(s, r1, c1);
  const secondIn = inB(r2, c2), second = secondIn ? s.board[r2][c2] : null;
  const firstPos = { r: r1, c: c1 }, secondPos = { r: r2, c: c2 };
  if (first && !isUnit(hit)) return null;
  if (hit && hit.player === u.player) return null;
  const blocked = !secondIn || (second && !isUnit(unitAtS(s, r2, c2)));
  if (blocked) return hit ? { mode: "blocked", first: firstPos, second: firstPos, target: hit } : null;
  if (hit) return { mode: second ? "blocked" : "pull", first: firstPos, second: secondPos, target: hit };
  return { mode: "explode", first: firstPos, second: secondPos };
}
function qiankunTargetsS(s, u) {
  const p = findPos(s, u);
  if (!p) return [];
  const out = [];
  for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
    if (dr === 0 && dc === 0) continue;
    const rr = p.r + dr, cc = p.c + dc;
    if (!inB(rr, cc)) continue;
    const v = unitAtS(s,rr,cc);
    if (isUnit(v) && v.player !== u.player) if (isUnit(v) && !out.includes(v)) out.push(v);
  }
  return out;
}
function qiankunPullDestS(s, u, from, occupied, reserved) {
  const p = findPos(s, u);
  if (!p) return null;
  const dist = Math.abs(from.r - p.r) + Math.abs(from.c - p.c);
  if (dist <= 1) return null;
  const cand = [];
  for (const [dr, dc] of DIRS) {
    const nr = from.r + dr, nc = from.c + dc;
    if (!inB(nr, nc)) continue;
    if (nr === p.r && nc === p.c) continue;
    const key = nr + "_" + nc;
    if (occupied.has(key) || reserved.has(key)) continue;
    const nd = Math.abs(nr - p.r) + Math.abs(nc - p.c);
    if (nd >= dist) continue;
    cand.push({ r: nr, c: nc, d: nd, axis: Math.abs(from.r - p.r) >= Math.abs(from.c - p.c) ? 0 : 1 });
  }
  if (!cand.length) return null;
  cand.sort((a, b) => a.d - b.d || a.axis - b.axis || a.r - b.r || a.c - b.c);
  return { r: cand[0].r, c: cand[0].c };
}

function isStealthedS(u) {
  return !!(u && u.stealth && (u.stealth.turns || 0) > 0);
}
function hiddenFromS(u, viewer) {
  return !!(u && viewer !== u.player && isStealthedS(u));
}
function stealthRangeOkS(dr, dc) {
  if (!dr && !dc) return true;
  const box3 = Math.abs(dr) <= 1 && Math.abs(dc) <= 1;
  const line2 = (dr === 0 || dc === 0) && Math.abs(dr) + Math.abs(dc) <= 2;
  return box3 || line2;
}
function metalPierceInfoS(s, u, r, c, dr, dc) {
  const out = [];
  for (let k = 1; k <= 2; k++) {
    const rr = r + dr * k, cc = c + dc * k;
    if (!inB(rr, cc)) break;
    const cell = unitAtS(s, rr,cc) || s.board[rr][cc];
    if (isPillar(cell) || isSword(cell)) break;
    if (!cell) continue;
    if (cell.player === u.player) break;
    if (!isUnit(cell) || out.includes(cell)) continue;
    out.push(cell);
  }
  return out;
}
function mistDashPathS(s, u, r, c, dr, dc, maxSteps) {
  const path = [];
  let dest = null;
  for (let k = 1; k <= (maxSteps || 3); k++) {
    const rr = r + dr * k, cc = c + dc * k;
    if (!inB(rr, cc)) break;
    const cell = s.board[rr][cc];
    if (isPillar(cell)) break;
    path.push([rr, cc]);
    if (!cell) dest = { r: rr, c: cc };
  }
  if (!dest) return { path: [], dest: null, dir: [dr, dc] };
  const steps = Math.abs(dest.r - r) + Math.abs(dest.c - c);
  return { path: path.slice(0, steps), dest, dir: [dr, dc] };
}
function mistAtS(s, r, c) { return (s.mists && s.mists[r + "_" + c]) || null; }
function addMistAtS(s, r, c, owner) {
  if (!s.mists) s.mists = {};
  const key = r + "_" + c;
  if (s.mists[key]) return false;
  s.mists[key] = { turns: MIST_TURNS, fresh: true, owner };
  return true;
}
function tickMistsS(s) {
  if (!s.mists) return;
  const gone = 0;
  for (const key of Object.keys(s.mists)) {
    const m = s.mists[key];
    if (m.fresh) { m.fresh = false; continue; }
    m.turns -= 1;
    if (m.turns <= 0) delete s.mists[key];
  }
}
function applyMistPoisonS(s, player) {
  for (const u of unitsOf(s, player).slice()) {
    if (isTimeStopped(u)) continue;
    const p = findPos(s, u);
    if (!p) continue;
    const m = titanCellsS(s, u).map(([r,c])=>mistAtS(s, r,c)).find(v=>v && v.owner!==u.player);
    if (!m) continue;
    if (m.owner === u.player) continue; // 己方毒雾不伤己方
    const dealt = applyDamage(s, u, 0.5, null);
    if (dealt > 0) {
      slog(s, "☠ 毒雾： " + uname(s, u) + " 受到 0.5 点伤害（余 " + u.hp + "）");
    }
  }
}
/* 毒雾刚生成：立即对雾格上的敌方单位结算一次 0.5（每个单位一次，己方免疫） */
function mistBurstS(s, cells, owner) {
  const seen = new Set();
  for (const [r, c] of cells) {
    const u = unitAtS(s, r, c);
    if (!isUnit(u) || u.player === owner || seen.has(u.uid)) continue;
    seen.add(u.uid);
    const dealt = applyDamage(s, u, 0.5, null);
    if (dealt > 0) slog(s, "☠ 毒雾瞬间侵蚀： " + uname(s, u) + " 受到 0.5 点伤害（余 " + u.hp + "）");
  }
}
function clearRavenStealthS(u) {
  if (!u) return;
  u.stealth = null;
  u.ravenBuff = false;
  u.ravenDouble = false;
  u.ravenDoubleUsed = false;
}
function consumeRavenAttackStateS(s, u) {
  if (!u) return;
  if (isStealthedS(u)) { u.stealthLog = { reason: "主动攻击", broken: true, at: Date.now() }; slog(s, "🌑 " + uname(s, u) + " 出手攻击，隐身在瞬间破除"); }
  u.stealth = null;
  u.ravenBuff = false;
  u.ravenDouble = false;
  u.ravenDoubleUsed = false;
}
/* 金元素·金属狂潮：按自身行动回合计时（本回合使用后跨 3 个自身回合） */
function tickMetalTurnS(s, player) {
  for (const u of unitsOf(s, player)) {
    if (isTimeStopped(u)) continue;
    if (!u.metalTide || u.metalTide <= 0) continue;
    u.metalTide -= 1;
    if (u.metalTide <= 0) {
      u.metalTide = 0;
      slog(s, "🛡 " + uname(s, u) + " 的【金属狂潮】结束，受到的伤害恢复正常");
    }
  }
}
function tickRavenTurnS(s, player, countDuration) {
  if (countDuration) {
    for (const u of unitsOf(s, player)) {
      if (isTimeStopped(u)) continue;
      if (!u.stealth) continue;
      if (u.stealth.fresh) { u.stealth.fresh = false; continue; }
      u.stealth.turns -= 1;
      if (u.stealth.turns <= 0) {
        slog(s, "🌑 " + uname(s, u) + " 的潜行结束（持续时间结束）");
        clearRavenStealthS(u);
      }
    }
  }
  for (const u of unitsOf(s, player)) {
    if (isTimeStopped(u)) continue;
    if (u.ravenDoubleUsed) { u.ravenDouble = false; u.ravenDoubleUsed = false; }
  }
}

/* 联机随机选将：双方各抽 3 名不重复英雄（英雄足够时双方池不重复） */
function drawPools() {
  const ids = HEROES.map((h) => h.id);
  const shuffled = ids.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(0.5 * (i + 1));
    const t = shuffled[i]; shuffled[i] = shuffled[j]; shuffled[j] = t;
  }
  const pool1 = shuffled.slice(0, PER_PLAYER);
  const pool2 = shuffled.slice(PER_PLAYER, PER_PLAYER * 2);
  // 英雄总数不足时允许跨玩家重复，但各自池内仍不重复
  while (pool2.length < PER_PLAYER && shuffled.length) pool2.push(shuffled[pool2.length % shuffled.length]);
  return { 1: pool1, 2: pool2 };
}
/* 联机混合卡槽：英雄池（全部英雄）+ 3 张选将卡，共 32 张。
 * 洗牌后双方各从同一卡池抽 3 张，共 6 个槽位；抽到英雄卡使用该英雄，抽到选将卡可任选英雄。
 * 双方英雄卡不重复；最多共有 3 个选将卡槽位。 */
const CARD_SLOTS = 3;
function drawCardSlots() {
  const deck = HEROES.map((h) => ({ type: "hero", heroId: h.id, used: false }));
  for (let i = 0; i < 3; i++) deck.push({ type: "wildcard", used: false });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(0.5 * (i + 1));
    const t = deck[i]; deck[i] = deck[j]; deck[j] = t;
  }
  return {
    1: deck.slice(0, CARD_SLOTS),
    2: deck.slice(CARD_SLOTS, CARD_SLOTS * 2),
  };
}
function cardSlotsPools(slots) {
  return {
    1: slots[1].filter((x) => x.type === "hero" && !x.used).map((x) => x.heroId),
    2: slots[2].filter((x) => x.type === "hero" && !x.used).map((x) => x.heroId),
  };
}
function cardSlotsWildcards(slots) {
  return {
    1: slots[1].filter((x) => x.type === "wildcard" && !x.used).length,
    2: slots[2].filter((x) => x.type === "wildcard" && !x.used).length,
  };
}
/* 对战日志：由权威服务端在事件成功结算后写入；每条带唯一 id，供客户端去重 */
function slog(s, text, opts) {
  if (!s.log) { s.log = []; s.logSeq = 0; }
  s.logSeq = (s.logSeq || 0) + 1;
  const e = { id: s.logSeq, text };
  if (opts && opts.only) e.only = opts.only; // 仅对该玩家可见（隐身坐标等）
  s.log.push(e);
  // Private draw receipts survive undo and ordinary log pruning.
  if (s.log.length > 200) s.log.splice(s.log.findIndex(entry => !entry.divineDraw), 1);
  return s.logSeq;
}
function uname(s, u) {
  if (!u) return "？";
  if (isMirrorS(u)) return "玩家" + u.player + "·镜影";
  const d = heroDef(u.heroId);
  return "玩家" + u.player + "·" + ((d && d.name) || u.heroId);
}
function sceneEmptyCellsS(s, filter) {
  const out=[];
  for(let r=0;r<SIZE;r++) for(let c=0;c<SIZE;c++) if(!s.board[r][c]&&(!filter||filter(r,c))) out.push({r,c});
  return out;
}
function sceneAllCellsS(){const out=[];for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++)out.push({r,c});return out;}
function sceneSampleS(list,n) {
  const pool=list.slice(), out=[];
  while(pool.length&&out.length<n) out.push(pool.splice(Math.floor(0.5*pool.length),1)[0]);
  return out;
}
function sceneNeutralS(s,kind,hp,cell) {
  if(!cell||s.board[cell.r][cell.c]) return null;
  const u={uid:s.unitSeq++,heroId:kind,player:0,hp,maxHp:hp,shield:0,shieldLayers:[],frozen:0,statuses:{},skillTurnUsed:{},usesLeft:0,usesArr:[],swords:0,neutral:true,neutralKind:kind,neutralNoFlank:true,active:false,targetUid:0};
  s.board[cell.r][cell.c]=u; return u;
}
function setupBattleSceneS(s) {
  const st=s.sceneState||(s.sceneState={id:s.sceneId,round:0,turn:0,lava:[],starWarnings:[],bonusTalismans:{1:[],2:[]}});
  if(s.sceneId==="ember") {
    st.lava=sceneSampleS(sceneEmptyCellsS(s),5); slog(s,"🌋 熔火圣殿：生成 5 个岩浆格，站在上面结束回合受到 0.5 点伤害");
  } else if(s.sceneId==="frost") {
    sceneSampleS(sceneEmptyCellsS(s,(r,c)=>c<3),2).forEach(p=>{s.board[p.r][p.c]={pillar:true,uid:s.unitSeq++,owner:1,turns:999,scenePillar:true};});
    sceneSampleS(sceneEmptyCellsS(s,(r,c)=>c>=3),2).forEach(p=>{s.board[p.r][p.c]={pillar:true,uid:s.unitSeq++,owner:2,turns:999,scenePillar:true};});
    slog(s,"❄ 霜月雪原：双方半场各升起 2 座永久雪峰");
  } else if(s.sceneId==="nether") {
    const a=sceneEmptyCellsS(s).sort((x,y)=>(x.r+x.c)-(y.r+y.c))[0];
    const b=sceneEmptyCellsS(s).sort((x,y)=>(y.r+y.c)-(x.r+x.c))[0];
    sceneNeutralS(s,"nether_lord",4,a); sceneNeutralS(s,"nether_lord",4,b);
    slog(s,"👹 幽冥战场：两名 4 血幽冥领主降临，受击后会锁定攻击者追击");
  }
}
function sceneBeforeTurnEndS(s,player) {
  const st=s.sceneState; if(!st) return;
  if(s.sceneId==="ember") {
    const lava=new Set((st.lava||[]).map(p=>p.r+"_"+p.c));
    for(const u of unitsOf(s,player).slice()) { const p=findPos(s,u); if(p&&titanCellsS(s,u).some(([r,c])=>lava.has(r+"_"+c))){slog(s,"🌋 岩浆灼烧："+uname(s,u)+" 受到 0.5 点伤害");applyDamage(s,u,.5,null);} }
  }
  if(s.sceneId==="starfall"&&st.starWarnings&&st.starWarnings.length) {
    const due=[];
    for(const w of st.starWarnings){
      w.pending=(w.pending || [1,2]).filter(id=>id!==player);
      w.turns=w.pending.length;
      if(!w.turns)due.push(w);
    }
    const impacted=new Set();
    for(const w of due){const u=unitAtS(s,w.r,w.c);if(impacted.has(u))continue;if(isUnit(u))impacted.add(u);slog(s,"☄ 星渊陨石坠落在 ("+(w.r+1)+","+(w.c+1)+")"+(isUnit(u)?"，造成 1 点伤害":"，落点无人"));if(isUnit(u))applyDamage(s,u,1,null);}
    st.starWarnings=st.starWarnings.filter(w=>!due.includes(w));
  }
}
function sceneNearestS(s,u) {
  const p=findPos(s,u); if(!p)return null;
  let list=[];
  if(u.neutralKind==="nether_lord") { if(!u.active||!u.targetUid)return null; const t=findUnitByUidS(s,u.targetUid); if(t)list=[t]; }
  else list=unitsOf(s,1).concat(unitsOf(s,2));
  return list.map(t=>({t,p:findPos(s,t)})).filter(x=>x.p).sort((a,b)=>(Math.abs(a.p.r-p.r)+Math.abs(a.p.c-p.c))-(Math.abs(b.p.r-p.r)+Math.abs(b.p.c-p.c)))[0]||null;
}
function sceneNeutralPhaseS(s) {
  const ns=[];for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++){const u=s.board[r][c];if(isUnit(u)&&u.player===0&&u.active)ns.push(u);}
  for(const u of ns){let p=findPos(s,u), hit=sceneNearestS(s,u);if(!p||!hit)continue;let d=Math.abs(hit.p.r-p.r)+Math.abs(hit.p.c-p.c);
    if(d>1){const steps=DIRS.map(([dr,dc])=>({r:p.r+dr,c:p.c+dc})).filter(q=>inB(q.r,q.c)&&!s.board[q.r][q.c]).sort((a,b)=>(Math.abs(a.r-hit.p.r)+Math.abs(a.c-hit.p.c))-(Math.abs(b.r-hit.p.r)+Math.abs(b.c-hit.p.c)));if(steps[0]){s.board[steps[0].r][steps[0].c]=u;s.board[p.r][p.c]=null;}}
    p=findPos(s,u);const tp=findPos(s,hit.t);d=p&&tp?Math.abs(p.r-tp.r)+Math.abs(p.c-tp.c):99;if(d===1){slog(s,"👹 幽冥领主"+" 攻击目标，造成 1 点伤害");applyDamage(s,hit.t,1,u);}
  }
}
function sceneAfterTurnEndS(s,ended) {
  const st=s.sceneState;if(!st)return;st.turn=(st.turn||0)+1;if(ended!==2)return;st.round=(st.round||0)+1;
  if(s.sceneId==="starfall"&&st.round%3===0){st.starWarnings=sceneSampleS(sceneAllCellsS(),4).map(p=>({r:p.r,c:p.c,turns:2,pending:[1,2]}));slog(s,"☄ 星渊异动：4 个格子出现陨石预警，双方各结束一个回合后坠落，命中造成 1 点伤害");}
  if(s.sceneId==="nether")sceneNeutralPhaseS(s);
}
function sceneTalismanRewardS(s,player) {
  if(player!==1&&player!==2)return;const id=drawTalismanId();const st=s.sceneState;st.bonusTalismans=st.bonusTalismans||{1:[],2:[]};
  if(s.talisman[player]&&!s.talismanUsed[player])st.bonusTalismans[player].push(id);else{s.talisman[player]=id;s.talismanUsed[player]=false;}
  slog(s,"🎴 击败幽冥领主：玩家"+player+" 获得一张额外锦囊");
}
function promoteSceneTalismanS(s,player){const q=s.sceneState&&s.sceneState.bonusTalismans&&s.sceneState.bonusTalismans[player];if(q&&q.length){s.talisman[player]=q.shift();s.talismanUsed[player]=false;slog(s,"🎴 幽冥战利品：玩家"+player+" 的额外锦囊已进入手牌");}}

function createState() {
  const board = [];
  for (let r = 0; r < SIZE; r++) board.push(new Array(SIZE).fill(null));
  const p2Options = drawTalismanChoiceS();
  const cardSlots = drawCardSlots();
  const sceneId = BATTLE_SCENES[Math.floor(0.5 * BATTLE_SCENES.length)];
  return { board, phase: "placement", currentPlayer: 1, winner: 0, unitSeq: 1, sceneId,
           sceneState: { id: sceneId, round: 0, turn: 0, lava: [], starWarnings: [], bonusTalismans: { 1: [], 2: [] } },
           toPlace: PER_PLAYER, placed: { 1: [], 2: [] }, pools: cardSlotsPools(cardSlots), cardSlots, turnActionUsed: false,
           turnActionsMax: 1, turnActionsLeft: 1, turnActorUid: 0, empowerTurnActive: false, undoLocked: false,
           talisman: { 1: drawTalismanId(), 2: null }, talismanUsed: { 1: false, 2: false }, wildcards: cardSlotsWildcards(cardSlots),
           talismanChoice: { player: 2, options: p2Options, done: false }, divineOffer: null, divineCursor: {1:0, 2:0},
           assaultPlayer: 0, guardPlayer: 0, guardTurns: 0, extraMoves: 0, extraTurnPending: false, graveyard: [], mists: {}, blackFlames: {}, elementFields: [], elementFieldSeq: 0, meteors: [], meteorSeq: 0, crosses: [], crossSeq: 0,
           timeAnchors: [], timeAnchorSeq: 0, holyDomains: [], holyDomainSeq: 0,
           stats: { damage: { 1: 0, 2: 0 }, kills: { 1: 0, 2: 0 }, startedAt: 0, endedAt: 0, lastKiller: null },
           log: [], logSeq: 0, _undo: [] };
}
const clone = (s) => JSON.parse(JSON.stringify(s));
const findPos = (s, u) => {
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (s.board[r][c] === u) return { r, c };
  return null;
};
const unitsOf = (s, p) => {
  const list = [];
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const u = s.board[r][c];
    if (isUnit(u) && !isMirrorS(u) && u.player === p) list.push(u);
  }
  return list;
};
function hasSwordPassiveS(u) {
  return !!(u && !u.sword && hasPassiveEffectS(u, "asura", "锻剑"));
}
function hasAsuraAlive(s) {
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const u = s.board[r][c];
    if (hasSwordPassiveS(u)) return true;
  }
  return false;
}
function flankCountAt(s, r, c) {
  const u = s.board[r][c];
  if (!isUnit(u) || isMirrorS(u) || u.neutralNoFlank) return { enemy: 0, wall: 0, total: 0 };
  let enemy = 0, wall = 0;
  const seen = new Set();
  for (const [dr, dc] of DIRS) {
    const nr = r + dr, nc = c + dc;
    if (!inB(nr, nc) || s.board[nr][nc]?.pillar) { wall++; continue; }
    const t = unitAtS(s, nr, nc);
    if (t && !t.sword && !isMirrorS(t) && !t.neutralNoFlank && t.player !== u.player && !seen.has(t.uid)) { seen.add(t.uid); enemy++; }
  }
  return { enemy, wall, total: enemy + wall };
}
/* 夹击信息：Map<uid, {base, protected, flanked, bonus, count}> */
function flankInfo(s) {
  const info = new Map();
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const u = s.board[r][c];
    if (!isUnit(u) || isMirrorS(u)) continue;
    const fc = flankCountAt(s, r, c);
    info.set(u.uid, { count: fc.total, base: fc.enemy >= 1 && fc.total >= 2, protected: false, flanked: false, bonus: 0 });
  }
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const u = s.board[r][c];
    if (!isUnit(u) || isMirrorS(u)) continue;
    const d = info.get(u.uid);
    if (!d || !d.base) continue;
    for (const [dr, dc] of DIRS) {
      const v = unitAtS(s, r + dr, c + dc);
      if (v && !isMirrorS(v) && v.player === u.player && info.get(v.uid) && !info.get(v.uid).base) { d.protected = true; break; }
    }
  }
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const u = s.board[r][c];
    if (!isUnit(u) || isMirrorS(u)) continue;
    const d = info.get(u.uid);
    if (!d) continue;
    d.immune = isLoneActive(s, u) || isTitanS(u) || !!(u.heroId === "thunder" && (u.empowerTurns || 0) > 0); // 孤胆 / 泰坦 / 雷霆万钧强化免夹击
    d.flanked = d.base && !d.protected && !d.immune;
    d.bonus = d.flanked ? d.count - 1 : 0;
  }
  return info;
}
/* 刺客·暗杀：刺客是否参与针对 target 的夹击（攻击者是刺客，或目标相邻有同为攻击方阵营的刺客） */
function assassinInFlank(s, attacker, target) {
  if (!attacker || attacker.sword || isSilenced(attacker)) return false;
  const p = findPos(s, target);
  if (!p) return false;
  for (const [dr, dc] of DIRS) {
    const v = inB(p.r + dr, p.c + dc) ? s.board[p.r + dr][p.c + dc] : null;
    if (v && !v.sword && v.player === attacker.player && hasPassiveEffectS(v, "assassin", "暗杀")) return true;
  }
  return false;
}
/* 西楚霸王·鬼雄是否已触发（绝境：普通攻击 +1） */
function isGuixiongActive(s, u) {
  return !!(u && !u.sword && hasPassiveEffectS(u, "xiangyu", "鬼雄") && u.guixiongUsed);
}
function normalDamage(s, attacker, target) {
  const d = flankInfo(s).get(target.uid);
  const assassin = d && d.flanked && assassinInFlank(s, attacker, target) ? 1 : 0;
  const guixiong = isGuixiongActive(s, attacker) ? 1 : 0; // 绝境：普攻 +1
  const berserker = berserkerNormalBonus(attacker); // 狂化：仅普通攻击
  const dragon = isDragonFireS(attacker) ? 1 : 0; // 火龙：仅普通攻击 +1
  return BASE_ATTACK + (d ? d.bonus : 0) + assassin + guixiong + berserker + dragon + attackerBonus(s, attacker);
}
/* 鬼雄触发时的九宫格反击：对周围 8 格内敌人各 2 点（走统一结算） */
function guixiongVictimsS(s, u) {
  const p = findPos(s, u);
  if (!p) return [];
  const victims = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const t = unitAtS(s, p.r + dr, p.c + dc);
      if (isUnit(t) && t.player !== u.player && !victims.includes(t)) victims.push(t);
    }
  }
  return victims;
}
function guixiongCounter(s, u, readyVictims) {
  if (!u || !findPos(s, u)) return 0;
  const victims = readyVictims || guixiongVictimsS(s, u);
  let hit = 0;
  for (const t of victims) {
    if (!findPos(s, t)) continue;
    applyDamage(s, t, 2, u);
    hit++;
  }
  return hit;
}
/* ---------------- 刺客·追猎 ---------------- */
function computeChaseLine(s, u, r, c, dr, dc) {
  const path = [];
  const hits = [];
  const seen = new Set();
  let rr = r + dr, cc = c + dc;
  while (inB(rr, cc)) {
    path.push([rr, cc]);
    const cell = s.board[rr][cc];
    const hitTarget = isTitanPart(cell) ? unitAtS(s, rr, cc) : cell;
    if (isUnit(hitTarget) && hitTarget.player !== u.player && !seen.has(hitTarget.uid)) {
      seen.add(hitTarget.uid);
      hits.push({ r: rr, c: cc });
    }
    rr += dr; cc += dc;
  }
  return { dir: [dr, dc], path, hits };
}
function chaseTargetsOf(s, a) {
  if (!a || a.sword) return [];
  const out = [];
  for (const v of unitsOf(s, a.player === 1 ? 2 : 1)) if (v.chaseMark === a.uid) out.push(v);
  return out;
}
function clearChaseMarks(s, uid) {
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const v = s.board[r][c];
    if (v && !v.sword && v.chaseMark === uid) v.chaseMark = 0;
  }
}
function endChase(s, a) {
  if (!a) return;
  clearChaseMarks(s, a.uid);
  a.chaseStage = 0;
}
/* 单位击杀任意敌人 → 刷新其标记了 refreshOnKill 的技能（刺客·追猎）。
 * 标记 refreshOnlyOnSkillKill 的技能（吸血鬼·血崩）只由“技能自身击杀”触发刷新。
 * 同一次击杀只刷新一次（技能次数已满时不再重复触发）。返回是否真的刷新。 */
function refreshSkillOnKill(s, a) {
  if (!a || a.sword) return false;
  const skills = unitSkills(a);
  let refreshed = false;
  let name = "";
  for (let i = 0; i < skills.length; i++) {
    const skk = skills[i];
    if (!skk || !skk.refreshOnKill) continue;
    if (skk.refreshOnlyOnSkillKill) continue;
    const max = skk.uses == null ? Infinity : skk.uses;
    const cur = skillUsesLeft(s, a, i);
    if (cur === Infinity || cur >= max) continue;
    setSkillUses(s, a, i, max);
    refreshed = true;
    name = skk.name;
  }
  if (refreshed) {
    s.chaseRefreshSeq = (s.chaseRefreshSeq || 0) + 1;
    slog(s, "♻ " + uname(s, a) + " 击杀了敌人，【" + name + "】使用次数已刷新。");
  }
  return refreshed;
}
/* 技能自身击杀 → 刷新标记 refreshOnlyOnSkillKill 的技能（吸血鬼·血崩） */
function refreshSkillOnSkillKill(s, a, idx) {
  if (!a || a.sword) return false;
  const skills = unitSkills(a);
  const sk = skills[idx];
  if (!sk || !sk.refreshOnlyOnSkillKill) return false;
  const max = sk.uses == null ? Infinity : sk.uses;
  const cur = skillUsesLeft(s, a, idx);
  if (cur === Infinity || cur >= max) return false;
  setSkillUses(s, a, idx, max);
  s.chaseRefreshSeq = (s.chaseRefreshSeq || 0) + 1;
  return true;
}
/* 兼容旧名（刺客·追猎） */
function refreshChase(s, a) { return refreshSkillOnKill(s, a); }
function chaseBlinkCells(s, tr, tc) {
  const out = [];
  for (const [dr, dc] of DIRS) {
    const nr = tr + dr, nc = tc + dc;
    if (!inB(nr, nc)) continue;
    if (s.board[nr][nc]) continue;
    out.push([nr, nc]);
  }
  return out;
}
/* 「不耗步」判定（含英雄上下文）：追猎第二段不消耗行动机会，第一段正常消耗 */
function skillFreeForS(u, sk) {
  if (!sk) return false;
  if (sk.type === "chase") return !!(u && (u.chaseStage || 0) === 1);
  // 鹰佐·雷鸣刀第三段：不消耗普通行动
  if (sk.type === "thunderblade") return !!(u && (u.rbStage || 0) === 2);
  return isFreeSkillS(sk);
}
function spawnSword(s, r, c) {
  if (!hasAsuraAlive(s) || !inB(r, c) || s.board[r][c]) return false;
  s.board[r][c] = { sword: true, uid: s.unitSeq++ };
  return true;
}
/* ============================ 限时护盾层（杨戬） ============================ */
function addTimedShieldS(s, u, amount, turns, label) {
  if (!u || amount <= 0) return 0;
  u.shieldLayers = u.shieldLayers || [];
  u.shieldLayers.push({ amount, turns: turns == null ? 2 : turns, label: label || "临时护盾" });
  u.shield = (u.shield || 0) + amount;
  slog(s, "🛡 " + uname(s, u) + " 获得 " + amount + " 点临时护盾（持续 " + (turns == null ? 2 : turns) + " 个自身行动回合）");
  return amount;
}
function consumeShieldLayersS(target, absorbed) {
  if (!target || absorbed <= 0) return;
  const layers = target.shieldLayers || [];
  let left = absorbed;
  for (const layer of layers) {
    if (left <= 0) break;
    const take = Math.min(layer.amount, left);
    layer.amount -= take;
    left -= take;
  }
  target.shieldLayers = layers.filter((l) => l.amount > 0.0001);
}
function tickShieldLayersS(s, player) {
  for (const u of unitsOf(s, player)) {
    if (isTimeStopped(u)) continue;
    const layers = u.shieldLayers || [];
    if (!layers.length) continue;
    const expired = [];
    for (const layer of layers) {
      if (layer.turns == null) continue;
      layer.turns -= 1;
      if (layer.turns <= 0) expired.push(layer);
    }
    for (const layer of expired) {
      const idx = layers.indexOf(layer);
      if (idx >= 0) layers.splice(idx, 1);
      u.shield = Math.max(0, (u.shield || 0) - layer.amount);
      slog(s, "🛡 " + uname(s, u) + " 的 " + layer.label + " 到期，剩余 " + layer.amount + " 点护盾消失");
    }
    u.shieldLayers = layers;
  }
}

/* ---------------- 龙骑士·觉醒 / 直线龙息普攻 / 两种冲阵 ---------------- */
const isDragonknightS = (u) => !!(u && u.heroId === "dragonknight");
const isDragonFormS = (u) => isDragonknightS(u) && (u.dragonForm === "ice" || u.dragonForm === "fire");
const isDragonIceS = (u) => isDragonknightS(u) && u.dragonForm === "ice";
const isDragonFireS = (u) => isDragonknightS(u) && u.dragonForm === "fire";
function dragonChargePlansS(s, u) {
  const p = findPos(s, u);
  if (!p) return [];
  const out = [];
  for (const [dr, dc] of DIRS) {
    let dest = { r: p.r, c: p.c }, hit = null;
    const path = [];
    for (let k = 1; k <= 3; k++) {
      const nr = p.r + dr * k, nc = p.c + dc * k;
      if (!inB(nr, nc)) break;
      const raw = s.board[nr][nc];
      const t = unitAtS(s, nr, nc);
      if (t && t !== u) {
        if (t.player !== u.player) hit = { unit: t, r: nr, c: nc };
        break;
      }
      if (raw) break;
      dest = { r: nr, c: nc };
      path.push([nr, nc]);
    }
    if (hit || dest.r !== p.r || dest.c !== p.c) {
      out.push({ dir: [dr, dc], path, dest, hit, target: hit ? { r: hit.r, c: hit.c } : { r: dest.r, c: dest.c } });
    }
  }
  return out;
}
function dragonBreachPlansS(s, u) {
  const p = findPos(s, u);
  if (!p) return [];
  const out = [];
  for (const [dr, dc] of DIRS) {
    let landing = { r: p.r, c: p.c }, landingIdx = 0;
    const fullPath = [[p.r, p.c]];
    for (let k = 1; k <= 3; k++) {
      const nr = p.r + dr * k, nc = p.c + dc * k;
      if (!inB(nr, nc)) break;
      fullPath.push([nr, nc]);
      if (!s.board[nr][nc]) {
        landing = { r: nr, c: nc };
        landingIdx = fullPath.length - 1;
      }
    }
    if (landing.r === p.r && landing.c === p.c) continue;
    const path = fullPath.slice(0, landingIdx + 1);
    out.push({ dir: [dr, dc], path, dest: landing, hit: null, target: { r: landing.r, c: landing.c } });
  }
  return out;
}
function dragonBreachCellsS(s, from, to) {
  if (!from || !to) return [];
  const dr = Math.sign(to.r - from.r), dc = Math.sign(to.c - from.c);
  if (dr && dc) return [];
  const path = [];
  const steps = Math.abs(to.r - from.r) + Math.abs(to.c - from.c);
  for (let k = 0; k <= steps; k++) path.push([from.r + dr * k, from.c + dc * k]);
  const pdr = dr !== 0 ? 0 : 1, pdc = dr !== 0 ? 1 : 0;
  const cells = [];
  for (const [r, c] of path) {
    for (let o = -1; o <= 1; o++) {
      const rr = r + pdr * o, cc = c + pdc * o;
      if (inB(rr, cc)) cells.push([rr, cc]);
    }
  }
  return cells;
}
function checkDragonAwakeningS(s, u) {
  if (!isDragonknightS(u) || u.dragonAwakened || u.dragonPending || u.dragonForm !== "human") return false;
  if (!(u.hp > 0) || u.hp > 3) return false;
  u.dragonPending = true;
  slog(s, "🐉 " + uname(s, u) + " 生命降至 3 点，龙魂觉醒！请选择冰龙或火龙形态", { only: u.player });
  return true;
}

/* ---------------- 满月狼王·双形态 / 穿越普攻 / 两段冲刺 ---------------- */
function wolfHumanLandingS(s, u, target) {
  const p = findPos(s, u);
  if (!p || !target) return null;
  for (const [dr,dc] of DIRS) {
    let r = p.r + dr, c = p.c + dc;
    if (unitAtS(s, r,c) !== target) continue;
    do { r += dr; c += dc; } while (unitAtS(s, r,c) === target);
    if (inB(r,c) && !s.board[r][c]) return {r,c};
  }
  return null;
}
function wolfHumanCanAttackS(s, u, target) {
  if (!isWolfHumanS(u) || !target || target.player === u.player) return false;
  if (Array.isArray(u.wolfHumanTargets) && u.wolfHumanTargets.includes(target.uid)) return false;
  return !!wolfHumanLandingS(s, u, target);
}
function wolfDashPlansS(s, u) {
  const p = findPos(s, u);
  if (!p) return [];
  const out = [];
  for (const [dr, dc] of DIRS) {
    let dest = { r: p.r, c: p.c };
    let hit = null;
    const path = [];
    for (let k = 1; k <= 2; k++) {
      const nr = p.r + dr * k, nc = p.c + dc * k;
      if (!inB(nr, nc)) break;
      const cell = s.board[nr][nc];
      const target = unitAtS(s, nr, nc);
      if (target && target !== u) {
        if (target.player === u.player) break;
        hit = { unit: target, r: nr, c: nc };
        break;
      }
      if (cell) break;
      dest = { r: nr, c: nc };
      path.push([nr, nc]);
    }
    if (hit || dest.r !== p.r || dest.c !== p.c) {
      out.push({ dir: [dr, dc], path, dest, hit, target: hit ? { r: hit.r, c: hit.c } : { r: dest.r, c: dest.c } });
    }
  }
  return out;
}
function wolfSecondPlansS(s, u) {
  const anchor = u && u.wolfDashAnchor;
  const p = findPos(s, u);
  if (!anchor || !p) return [];
  const out = [];
  for (const [dr, dc] of DIRS) {
    for (let k = 1; k <= 2; k++) {
      const rr = anchor.r + dr * k, cc = anchor.c + dc * k;
      if (!inB(rr, cc)) break;
      if (rr === p.r && cc === p.c) continue;
      const raw = s.board[rr][cc];
      const t = unitAtS(s, rr, cc);
      let dest = null, hit = null;
      if (!raw) {
        dest = { r: rr, c: cc };
      } else if (t && t.player !== u.player) {
        const prev = k === 1 ? anchor : { r: anchor.r + dr * (k - 1), c: anchor.c + dc * (k - 1) };
        if (prev.r === p.r && prev.c === p.c) dest = { r: p.r, c: p.c };
        else if (prev.r === anchor.r && prev.c === anchor.c) dest = { r: p.r, c: p.c };
        else if (!s.board[prev.r][prev.c]) dest = prev;
        else dest = { r: p.r, c: p.c };
        hit = { unit: t, r: rr, c: cc };
      } else {
        continue;
      }
      const path = [];
      for (let i = 0; i <= k; i++) path.push([anchor.r + dr * i, anchor.c + dc * i]);
      out.push({ dir: [dr, dc], path, dest, hit, target: { r: rr, c: cc }, anchor: { r: anchor.r, c: anchor.c } });
    }
  }
  return out;
}
function wolfDashPlanForTargetS(s, u, tr, tc, stage) {
  const plans = stage === 1 ? wolfSecondPlansS(s, u) : wolfDashPlansS(s, u);
  return plans.find((p) => p.target.r === tr && p.target.c === tc) ||
    plans.find((p) => (p.hit && p.hit.r === tr && p.hit.c === tc) || (p.dest.r === tr && p.dest.c === tc)) || null;
}

/* ---------------- 护卫·舍身守护 / 命运羁绊 ---------------- */
function bondGuardianForS(s, target) {
  return target && target.bondGuardianUid != null ? findUnitByUidS(s, target.bondGuardianUid) : null;
}
function swapUnitPositionsS(s, a, b) {
  if (!a || !b || a === b || isTitanS(a) || isTitanS(b)) return false;
  const pa = findPos(s, a), pb = findPos(s, b);
  if (!pa || !pb) return false;
  if (pa.r === pb.r && pa.c === pb.c) return false;
  s.board[pa.r][pa.c] = b;
  s.board[pb.r][pb.c] = a;
  return true;
}
function clearGuardianEffectsForDeathS(s, u) {
  if (!u) return;
  const deadUid = u.uid;
  for (const other of unitsOf(s, 1).concat(unitsOf(s, 2))) {
    if (other.guardMark && other.guardMark.guardianUid === deadUid) other.guardMark = null;
    if (other.bondGuardianUid === deadUid) other.bondGuardianUid = null;
    if (other.bondTargetUid === deadUid) other.bondTargetUid = null;
  }
  const g = findUnitByUidS(s, u.bondGuardianUid);
  if (g && g.bondTargetUid === deadUid) g.bondTargetUid = null;
  const t = u.bondTargetUid != null ? findUnitByUidS(s, u.bondTargetUid) : null;
  if (t && t.bondGuardianUid === deadUid) t.bondGuardianUid = null;
  u.guardMark = null;
  u.bondTargetUid = null;
  u.bondGuardianUid = null;
}
function tickGuardianMarksS(s) {
  for (const u of unitsOf(s, 1).concat(unitsOf(s, 2))) {
    if (!u.guardMark) continue;
    if (u.guardMark.untilTurn != null && (s.turnSerial || 0) >= u.guardMark.untilTurn) {
      u.guardMark = null;
      slog(s, "🛡 " + uname(s, u) + " 的【守护标记】到期消失");
    }
  }
}
function tryDestinyBondS(s, target, dmg, source) {
  if (!target || dmg <= 0 || target.hp - dmg > 0) return false;
  const guardian = bondGuardianForS(s, target);
  if (!guardian || !findPos(s, guardian) || guardian === target || isTitanS(guardian) || isTitanS(target)) return false;
  if (!swapUnitPositionsS(s, guardian, target)) return false;
  target.bondGuardianUid = null;
  guardian.bondTargetUid = null;
  slog(s, "💫 命运羁绊触发：" + uname(s, guardian) + " 与 " + uname(s, target) + " 瞬间换位，替其承担 " + dmg + " 点伤害");
  const dealt = applyDamage(s, guardian, dmg, source, { skipProtection: true });
  slog(s, "🛡 命运羁绊结算：" + uname(s, guardian) + (dealt > 0 ? " 实际承担 " + dealt + " 点伤害" : " 的护盾/减伤完全吸收了本次伤害"));
  return true;
}

function applyDamage(s, target, amount, source, opts) {
  opts = opts || {};
  if (target && target.neutralKind === "nether_lord" && !target.active && source && source.player !== 0) {
    target.active = true; target.targetUid = source.uid;
    slog(s, "👹 幽冥领主被激怒，锁定攻击者并开始追击");
  }
  const pos = findPos(s, target);
  if (isMirrorS(target)) {
    if (!pos || amount <= 0) return 0;
    if (!s.undoLocked) slog(s, "🪞 镜影分身受到伤害：本回合悔棋已锁定", { only: target.player });
    s.undoLocked = true;
    s.board[pos.r][pos.c] = null;
    slog(s, "🪞 " + uname(s, target) + " 破碎（受到任意伤害立即消失）", { only: target.player });
    if (source && !source.sword && !isMirrorS(source) && source.player !== target.player && findPos(s, source)) {
      slog(s, "🪞 镜像反射：" + uname(s, source) + " 击败镜像，受到 0.5 点反伤", { only: target.player });
      applyDamage(s, source, 0.5, null);
    }
    return 1;
  }
  if (isWaterGuardedS(target)) {
    slog(s, "💧 水之庇护：" + uname(s, target) + " 处于无敌状态，免疫本次伤害");
    return 0;
  }
  if (isFormImmuneS(target)) {
    slog(s, (isCrowFormS(target) ? "🪶 鸦天狗·无敌：" : "🛡 禅坐·无敌：") + uname(s, target) + " 免疫了本次伤害");
    return 0;
  }
  // 镜影本体受到伤害：本回合禁止悔棋重开伤害结算。
  if (amount > 0 && target && target.heroId === "mirror") {
    if (!s.undoLocked) slog(s, "🪞 镜影受到伤害：本回合悔棋已锁定", { only: target.player });
    s.undoLocked = true;
  }
  // 灵魂烙印：被烙印英雄造成的所有伤害 -0.5（统一在伤害入口结算）。
  if (!opts.skipProtection && amount > 0 && source && soulAttackPenaltyS(source) > 0) {
    amount = Math.max(0, amount - soulAttackPenaltyS(source));
  }
  // 舍身守护：优先于命运羁绊，拦截目标下一次独立伤害事件。
  if (!opts.skipProtection && amount > 0 && target.guardMark) {
    const mark = target.guardMark;
    target.guardMark = null;
    const guardian = findUnitByUidS(s, mark.guardianUid);
    if (guardian && guardian !== target && findPos(s, guardian)) {
      slog(s, "🛡 舍身守护触发：" + uname(s, guardian) + " 冲上前替 " + uname(s, target) + " 承担本次伤害");
      const dealt = applyDamage(s, guardian, amount, source, { skipProtection: true });
      if (findPos(s, guardian)) {
        const beforeHeal = guardian.hp;
        guardian.hp = Math.min(guardian.maxHp, guardian.hp + 0.5);
        slog(s, "💚 舍身守护成功：" + uname(s, guardian) + " 恢复 " + (guardian.hp - beforeHeal) + " 点生命（" + guardian.hp + "/" + guardian.maxHp + "）");
      } else {
        slog(s, "💀 护卫为守护队友倒下，但 " + uname(s, target) + " 不承受本次伤害");
      }
      return 0;
    }
  }
  let dmg = amount;
  if (s.guardPlayer === target.player && dmg > 0) { const before = dmg; dmg = Math.max(0, dmg - 1); if (before > dmg) slog(s, "🛡 坚守令为 " + uname(s, target) + " 减免 1 点伤害"); }
  // 金属狂潮：受到伤害减半（只结算一次）
  if (target.metalTide > 0 && dmg > 0) {
    const beforeHalf = dmg;
    dmg = dmg * 0.5;
    slog(s, "🛡 金属狂潮：" + uname(s, target) + " 受到的伤害减半（" + beforeHalf + " → " + dmg + "）");
  }
  // 山丘之王·泰坦之力：形态期间受到的伤害减少 50%
  if (dmg > 0 && isTitanS(target)) {
    const beforeTitan = dmg;
    dmg = Math.max(0, dmg * 0.5);
    slog(s, "🗿 泰坦减伤：" + uname(s, target) + " 受到的伤害减少 50%（" + beforeTitan + " → " + dmg + "）");
  }
  // 统一格挡：狂化 / 神圣加护等来源只取一次 0.5，避免重复叠加。
  const blockSource = unitBlockSourceS(s, target);
  if (blockSource && dmg > 0) {
    const beforeBlock = dmg;
    dmg = Math.max(0, dmg - 0.5);
    slog(s, "🛡 " + blockSource + "·格挡：" + uname(s, target) + " 抵消 0.5 点伤害（" + beforeBlock + " → " + dmg + "）");
  }
  if (target.shield > 0) { const a = Math.min(target.shield, dmg); target.shield -= a; dmg -= a; consumeShieldLayersS(target, a); if (a > 0) slog(s, uname(s, target) + " 的护盾抵挡了 " + a + " 点伤害"); }
  // 命运羁绊：目标护盾结算后仍会受到致命伤害时，换位并由护卫承担剩余伤害。
  if (!opts.skipProtection && dmg > 0 && tryDestinyBondS(s, target, dmg, source)) return 0;
  // 龙魂：龙人 1/2 概率闪避（护盾等前置处理之后、完全抵消则不触发）
  // 只要进行了龙魂判定，本回合就锁定悔棋，防止反复重开刷概率。
  if (dmg > 0 && hasPassiveEffectS(target, "longren", "龙魂")) {
    if (!s.undoLocked) slog(s, "🐉 龙魂判定触发：本回合悔棋已锁定");
    s.undoLocked = true;
    if (0.5 < 1 / 2) {
      dmg = 0;
      target.dragonMoves = (target.dragonMoves || 0) + 1;
      slog(s, "🐉 龙魂：" + uname(s, target) + " 闪避了本次伤害（并积累 1 次龙胆）");
    }
  }
  // 孤胆侠·霸体：首次致命伤害锁血到 1
  if (dmg > 0 && target.hp - dmg <= 0 && hasPassiveEffectS(target, "lone", "孤胆") && hasSuperArmor(s, target) && !target.lockUsed) {
    target.lockUsed = true;
    dmg = Math.max(0, target.hp - 1);
    slog(s, "🛡 霸体：" + uname(s, target) + " 抵挡致命伤害，生命锁定为 1（本局一次）");
  }
  // 西楚霸王·鬼雄：首次致命伤害锁血到 1（每局一次），随后反击九宫格并进入绝境
  let guixiongTriggered = false;
  if (dmg > 0 && target.hp - dmg <= 0 && hasPassiveEffectS(target, "xiangyu", "鬼雄") && !target.guixiongUsed) {
    target.guixiongUsed = true;
    guixiongTriggered = true;
    dmg = Math.max(0, target.hp - 1);
    slog(s, "👹 鬼雄：" + uname(s, target) + " 生命锁定为 1，并对九宫格内敌人反击 2 点");
  }
  dmg = anchorLossS(s, target, dmg);
  const hpBeforeSoul = target.hp;
  if(target.heroId==="trickster")cardsS(s).record(target,dmg,source);
  if(dmg>0)zhouShare(zhouS(s),target,Math.min(target.hp,dmg));
  if (dmg > 0) { target.hp -= dmg; slog(s, uname(s, target) + " 受到 " + dmg + " 点伤害（余 " + target.hp + "）"); }
  if (target.hp > 0) checkDragonAwakeningS(s, target);
  // 灵魂烙印：记录实际损失生命为灵魂债务（最多 3 点）。
  if (dmg > 0 && target.statuses && target.statuses.soulMark && target.statuses.soulMark.turns > 0) {
    const actualLoss = Math.max(0, Math.min(dmg, hpBeforeSoul));
    if (actualLoss > 0) {
      const beforeDebt = target.soulDebt || 0;
      target.soulDebt = Math.min(3, beforeDebt + actualLoss);
      slog(s, "🔗 灵魂烙印记录 " + uname(s, target) + " 的实际伤害 " + actualLoss + "，灵魂债务 " + target.soulDebt + "/3");
    }
  }
  if (guixiongTriggered && findPos(s, target)) {
    if (isTimeStopped(target)) {
      const victims = guixiongVictimsS(s, target);
      queueTimeStopEffectS(target, { kind: "guixiong", victimUids: victims.map((v) => v.uid), damage: 2 });
      slog(s, "👹 鬼雄反击已触发，但因【时间停止】延迟到时停结束后结算");
    } else {
      guixiongCounter(s, target);
    }
    slog(s, "👹 西楚霸王进入【绝境】：普通攻击 +1");
  }
  if (target.hp <= 0 && pos) handleUnitDeathS(s, target, source, pos);
  // 真实战绩：实际造成的生命伤害
  if (dmg > 0 && source && !source.sword && source.player !== target.player && s.stats) {
    s.stats.damage[source.player] = (s.stats.damage[source.player] || 0) + dmg;
  }
  return dmg;
}
/* 单位阵亡统一处理（伤害 / 生命代价共用） */
function handleUnitDeathS(s, target, source, pos) {
  zhouUnlink(s.zhou||[],target);
  if(target?.heroId==="trickster" && cardsS(s).vanish(target,pos))return;
  if(target?.heroId==="trickster") { const t=s.tricks?.[target.player]; if(t?.counter?.uid===target.uid)delete t.counter; }
  if (!target || !pos) return;
  if (target.neutral) {
    s.board[pos.r][pos.c] = null;
    if (target.neutralKind === "nether_lord" && source) sceneTalismanRewardS(s, source.player);
    slog(s, "👹 幽冥领主" + " 被击败");
    return;
  }
  if (target.isMinion) {
    s.board[pos.r][pos.c] = null;
    slog(s, "💀 " + uname(s, target) + " 消散（小亡灵死亡不再留下十字架）");
    if (source && !source.sword && source.player !== target.player) {
      if (s.stats) {
        s.stats.kills[source.player] = (s.stats.kills[source.player] || 0) + 1;
        s.stats.lastKiller = { player: source.player, heroId: source.heroId };
      }
    }
    return;
  }
  resetThunderbladeS(target); // 鹰佐阵亡：终止连招并移除雷刀
  resetCrowFormS(target); // 须佐阵亡：清除鸦天狗形态
  const titanSnapshot = JSON.parse(JSON.stringify(target));
  titanSnapshot.size = 1;
  titanSnapshot.titanTurns = 0;
  titanSnapshot.guardMark = null;
  titanSnapshot.soulDebt = 0;
  titanSnapshot.bondTargetUid = null;
  titanSnapshot.bondGuardianUid = null;
  if (isTitanS(target)) clearTitanFootprintS(s, target);
  if (target.heroId === "hillking") removeHammerS(s, target.uid);
  triggerElementLegacyS(s, target, pos);
  target.soulDebt = 0;
  clearGuardianEffectsForDeathS(s, target);
  target.chaseMark = 0;
  if (target.heroId === "assassin") clearChaseMarks(s, target.uid);
  s.graveyard.push({ player: target.player, heroId: target.heroId, deadUid: target.uid, r: pos.r, c: pos.c, usesLeft: target.usesLeft || 0, usesArr: target.usesArr ? target.usesArr.slice() : null, swords: target.swords || 0, lockUsed: !!target.lockUsed, guixiongUsed: !!target.guixiongUsed, snapshot: titanSnapshot });
  removeTimeAnchorsForS(s, target.uid);
  target.timeStop = null;
  target.timeStopPending = [];
  if (isTitanS(target)) clearTitanFootprintS(s, target);
  else s.board[pos.r][pos.c] = null;
  slog(s, "☠ " + uname(s, target) + " 阵亡！");
  addDeathCrossS(s, target, pos);
  spawnSword(s, pos.r, pos.c);
  if (source && !source.sword && source.player !== target.player && findPos(s, source)) {
    refreshSkillOnKill(s, source);
  }
  if (source && isWolfkingS(source) && source.wolfForm === "wolf" && source.player !== target.player) {
    source.wolfActionsLeft = 2;
    source.wolfKillRefresh = true;
    // 击杀刷新只锁定给满月狼王本人：队友不能使用这次刷新出来的行动。
    s.turnActionsLeft = 0;
    s.turnActorUid = source.uid;
    s.turnActionUsed = false;
    slog(s, "🌕 满月：击杀刷新 " + uname(s, source) + " 自己的步数");
  }
  if (source && !source.sword && source.player !== target.player) {
    if (s.stats) {
      s.stats.kills[source.player] = (s.stats.kills[source.player] || 0) + 1;
      s.stats.lastKiller = { player: source.player, heroId: source.heroId };
    }
  }
}
/* 金元素：主动支付生命值（不吃护盾/闪避/减伤），归零立即正常阵亡 */
function payHpCostS(s, u, amount, reason) {
  if (!u) return false;
  // 金属狂潮期间：技能的生命代价同样减半
  const cost = anchorLossS(s, u, u.metalTide > 0 ? amount * 0.5 : amount);
  u.hp -= cost;
  slog(s, "💢 " + uname(s, u) + " 失去 " + cost + " 点生命值（" + (reason || "技能代价") + (cost !== amount ? "·金属狂潮减半" : "") + "）");
  const p = findPos(s, u);
  if (u.hp <= 0 && p) {
    handleUnitDeathS(s, u, null, p);
    return false;
  }
  checkDragonAwakeningS(s, u);
  return true;
}
/* 龙息区域：沿方向 2 格 × 垂直方向 3 格 */
function dragonBreathArea(u, r, c, dr, dc) {
  const out = [];
  for (let k = 1; k <= 2; k++) {
    for (const o of [-1, 0, 1]) {
      const rr = r + dr * k + (dr === 0 ? o : 0);
      const cc = c + dc * k + (dc === 0 ? o : 0);
      if (inB(rr, cc)) out.push([rr, cc]);
    }
  }
  return out;
}
/* ---------------- 玉皇大帝：紫薇神步 / 放逐 / 天威 ---------------- */
/* 某格九宫格（3×3）内的敌方英雄（不含剑刃/友军） */
function box3Enemies(s, r, c, player) {
  const out = [];
  const seen = new Set();
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const v = unitAtS(s, r + dr, c + dc);
      if (v && v.player !== player && !seen.has(v.uid)) { seen.add(v.uid); out.push(v); }
    }
  }
  return out;
}
/* 四个墙角及其 2×2 四宫格（含墙角格本身） */
const CORNERS = [
  { corner: { r: 0, c: 0 }, cells: [[0, 0], [0, 1], [1, 0], [1, 1]] },
  { corner: { r: 0, c: 5 }, cells: [[0, 4], [0, 5], [1, 4], [1, 5]] },
  { corner: { r: 5, c: 0 }, cells: [[4, 0], [4, 1], [5, 0], [5, 1]] },
  { corner: { r: 5, c: 5 }, cells: [[4, 4], [4, 5], [5, 4], [5, 5]] },
];
/* 该墙角是否可用于放逐：四宫格内没有任何英雄，且墙角格本身为空 */
function cornerOk(s, cn) {
  if (!cn) return false;
  if (!cn.cells.every(([r, c]) => !isUnit(inB(r, c) ? s.board[r][c] : null))) return false;
  const cr = cn.corner.r, cc = cn.corner.c;
  return inB(cr, cc) && !s.board[cr][cc];
}
/* 将单位击飞出 (boxR,boxC) 九宫格：移到九宫格以外的最近合法空格；无解返回 null */
function knockOutBox3(s, v, boxR, boxC) {
  const p = findPos(s, v);
  if (!p) return null;
  const inBox = (r, c) => Math.abs(r - boxR) <= 1 && Math.abs(c - boxC) <= 1;
  const cand = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (inBox(r, c) || s.board[r][c]) continue;
      if (isTitanS(v) && (!canTitanFitS(s, v,r,c,false) || titanCellsForAnchorS(r,c).some(([rr,cc])=>inBox(rr,cc)))) continue;
      cand.push({ r, c, d: Math.abs(r - p.r) + Math.abs(c - p.c) });
    }
  }
  if (!cand.length) return null;
  cand.sort((A, B) => A.d - B.d || A.r - B.r || A.c - B.c);
  const dest = cand[0];
  if (isTitanS(v)) {
    placeTitanFootprintS(s, v, dest.r, dest.c);
  } else {
    s.board[dest.r][dest.c] = v;
    s.board[p.r][p.c] = null;
  }
  return dest;
}
/* ---------------- 天道超：神罗天征 / 万象天引 ---------------- */
function sortUnitsByPosS(s, list) {
  return list.slice().sort((x, y) => {
    const px = findPos(s, x), py = findPos(s, y);
    if (!px) return 1;
    if (!py) return -1;
    return (px.r - py.r) || (px.c - py.c);
  });
}
/* 神罗天征：击退出 (boxR,boxC) 九宫格，优先远离 (fromR,fromC) */
function knockOutBoxAwayS(s, t, boxR, boxC, fromR, fromC) {
  if (isFormImmuneS(t)) return null;
  const p = findPos(s, t);
  if (!p) return null;
  const inBox = (r, c) => Math.abs(r - boxR) <= 1 && Math.abs(c - boxC) <= 1;
  const ok = (r, c) => inB(r, c) && !s.board[r][c] && !inBox(r, c) && !(r === fromR && c === fromC);
  const dirs = [];
  const sx = p.r === fromR ? 0 : (p.r > fromR ? 1 : -1);
  const sy = p.c === fromC ? 0 : (p.c > fromC ? 1 : -1);
  if (sx || sy) dirs.push([sx, sy]);
  for (const d of DIRS) if (!dirs.some((q) => q[0] === d[0] && q[1] === d[1])) dirs.push(d);
  for (const d of dirs) {
    const nr = p.r + d[0], nc = p.c + d[1];
    if (!ok(nr, nc)) continue;
    if (isTitanS(t) && !canTitanFitS(s, t, nr, nc, false)) continue;
    if (isTitanS(t)) placeTitanFootprintS(s, t, nr, nc);
    else { s.board[nr][nc] = t; s.board[p.r][p.c] = null; }
    return { r: nr, c: nc };
  }
  const far = [];
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    if (!ok(r, c)) continue;
    if (isTitanS(t) && !canTitanFitS(s, t, r, c, false)) continue;
    far.push({ r, c, d: Math.abs(r - p.r) + Math.abs(c - p.c) });
  }
  if (!far.length) return null;
  far.sort((A, B) => A.d - B.d || A.r - B.r || A.c - B.c);
  const dest = far[0];
  if (isTitanS(t)) placeTitanFootprintS(s, t, dest.r, dest.c);
  else { s.board[dest.r][dest.c] = t; s.board[p.r][p.c] = null; }
  return dest;
}
/* 万象天引第三段：沿远离 (fromR,fromC) 的方向击退 1 格 */
function pushAwayOneS(s, t, fromR, fromC) {
  if (isFormImmuneS(t)) return null;
  const p = findPos(s, t);
  if (!p) return null;
  const ok = (r, c) => inB(r, c) && !s.board[r][c] && !(r === fromR && c === fromC);
  const dirs = [];
  const sx = p.r === fromR ? 0 : (p.r > fromR ? 1 : -1);
  const sy = p.c === fromC ? 0 : (p.c > fromC ? 1 : -1);
  if (sx || sy) dirs.push([sx, sy]);
  for (const d of DIRS) if (!dirs.some((q) => q[0] === d[0] && q[1] === d[1])) dirs.push(d);
  for (const d of dirs) {
    const nr = p.r + d[0], nc = p.c + d[1];
    if (!ok(nr, nc)) continue;
    if (isTitanS(t) && !canTitanFitS(s, t, nr, nc, false)) continue;
    if (isTitanS(t)) placeTitanFootprintS(s, t, nr, nc);
    else { s.board[nr][nc] = t; s.board[p.r][p.c] = null; }
    return { r: nr, c: nc };
  }
  return null;
}
/* 万象天引某阶段的合法目标格（stage 0=前方九宫格 / 1=龙息范围 / 2=普攻相邻） */
function wxtTargetsS(s, u, r, c, dr, dc, stage, player) {
  const out = [];
  if (stage === 2) {
    for (const d of DIRS) {
      const t = unitAtS(s, r + d[0], c + d[1]);
      if (isUnit(t) && t.player !== player) out.push([r + d[0], c + d[1]]);
    }
    return out;
  }
  if (stage === 0) {
    const cr = r + dr, cc = c + dc;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const t = unitAtS(s, cr + i, cc + j);
      if (isUnit(t) && t.player !== player) out.push([cr + i, cc + j]);
    }
    return out;
  }
  for (const [rr, cc] of dragonBreathArea(u, r, c, dr, dc)) {
    const t = unitAtS(s, rr, cc);
    if (isUnit(t) && t.player !== player) out.push([rr, cc]);
  }
  return out;
}
function computeDash(s, u, r, c, dr, dc, maxSteps) {
  const steps = maxSteps || 3;
  const hits = []; const seen = new Set(); let dest = null;
  for (let k = 1; k <= steps; k++) {
    const rr = r + dr * k, cc = c + dc * k;
    if (!inB(rr, cc)) break;
    const cell = s.board[rr][cc];
    if (!cell) { dest = { r: rr, c: cc }; continue; }
    if (cell.sword) { dest = { r: rr, c: cc }; continue; }
    if (cell.pillar) break;
    if (isHammer(cell)) continue; // 贯穿型突进不在锤上落脚
    const hitTarget = isTitanPart(cell) ? unitAtS(s, rr, cc) : cell;
    if (!hitTarget) continue;
    if (hitTarget.player === u.player) continue; // 统一突进：友军可穿过，不挡不伤
    if (!seen.has(hitTarget.uid)) { seen.add(hitTarget.uid); hits.push({ r: rr, c: cc }); }
  }
  return { dir: [dr, dc], dest, hits };
}
/* 元素法师：五种元素的服务端权威结算。返回 null 表示成功，否则返回错误文本。 */
function applyElementEffectS(s, u, element, r, c, sk) {
  const p = findPos(s, u);
  if (!p) return "元素法师不在棋盘上";
  const enemyAt = (rr, cc) => {
    const t = unitAtS(s, rr, cc);
    return t && t !== u && t.player !== u.player ? t : null;
  };
  if (element === "thunder") {
    if (!inThunderRangeS(r, c, p.r, p.c)) return "雷罚：目标不在范围内";
    const t = enemyAt(r, c);
    if (!t || hiddenFromS(t, u.player)) return "雷罚：目标不可见或不合法";
    applyDamage(s, t, 0.5, u);
    if (findPos(s, t)) {
      const res = applyNegativeStatus(s, t, "stun", { turns: 1, label: "雷罚·眩晕" });
      slog(s, "⚡ 雷罚命中 " + uname(s, t) + "，造成 0.5 点伤害" + (res.applied ? "并眩晕 1 回合" : "（控制被抵抗）"));
    } else slog(s, "⚡ 雷罚命中 " + uname(s, t) + "，造成 0.5 点伤害");
  } else if (element === "fire") {
    if (!inB(r, c)) return "火焰领域：落点不合法";
    if (!s.elementFields) s.elementFields = [];
    if (!s.elementFieldSeq) s.elementFieldSeq = 0;
    s.elementFields.push({ id: ++s.elementFieldSeq, kind: "fire", owner: u.player, r, c, turns: 2 });
    slog(s, "🔥 火焰领域生成于 (" + (r + 1) + "," + (c + 1) + ")，持续 2 回合");
  } else if (element === "wood") {
    if (!inB(r, c) || !inB(r + 1, c + 1)) return "木缚：需要合法 2×2 区域";
    const cells = [[r, c], [r, c + 1], [r + 1, c], [r + 1, c + 1]];
    const victims = [];
    for (const [rr, cc] of cells) {
      const t = enemyAt(rr, cc);
      if (t && !victims.some((x) => x.uid === t.uid)) victims.push(t);
    }
    if (!victims.length) return "木缚：区域内没有敌人";
    for (const t of victims) {
      applyDamage(s, t, 0.5, u);
      if (findPos(s, t)) applyNegativeStatus(s, t, "root", { turns: 2, label: "木缚·定身" });
    }
    slog(s, "🌿 木缚命中 " + victims.length + " 名敌人，造成 0.5 点伤害并定身 2 回合");
  } else if (element === "wind") {
    if (!inThunderRangeS(r, c, p.r, p.c)) return "风眼：落点不在范围内";
    if (!s.elementFields) s.elementFields = [];
    if (!s.elementFieldSeq) s.elementFieldSeq = 0;
    s.elementFields.push({ id: ++s.elementFieldSeq, kind: "wind", owner: u.player, r, c, turns: 3, triggered: false, hitUid: null });
    slog(s, "🌪 风眼生成于 (" + (r + 1) + "," + (c + 1) + ")，持续 3 回合");
  } else if (element === "water") {
    const t = unitAtS(s, r, c);
    if (!t || isMirrorS(t) || t.player !== u.player) return "水之庇护：需要选择己方存活英雄";
    t.waterGuard = { casterUid: u.uid, casterPlayer: u.player };
    slog(s, "💧 " + uname(s, u) + " 为 " + uname(s, t) + " 施加【水之庇护】");
  } else return "未知元素";
  return null;
}

function triggerElementLegacyS(s, u, pos) {
  if (!u || u.heroId !== "mage" || u.elementLegacyUsed) return;
  const allies = unitsOf(s, u.player).filter((v) => v !== u && findPos(s, v));
  if (!allies.length) {
    slog(s, "🔮 元素法师阵亡，但没有存活友军可继承元素，【归一】未触发");
    return;
  }
  u.elementLegacyUsed = true;
  const element = ELEMENT_KEYS[Math.floor(0.5 * ELEMENT_KEYS.length)];
  const target = allies[Math.floor(0.5 * allies.length)];
  target.inheritedElement = element;
  target.inheritedElementUsed = false;
  slog(s, "🔮 归一触发：" + uname(s, u) + " 的元素化为【" + ELEMENT_NAMES[element] + "】，融入 " + uname(s, target));
}

function resolveWaterGuardS(s, u) {
  if (!u || !u.waterGuard) return;
  const p = findPos(s, u);
  u.waterGuard = null;
  if (!p) return;
  slog(s, "💧 " + uname(s, u) + " 的水之庇护结束，水幕爆裂");
  const hit = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const t = unitAtS(s, p.r + dr, p.c + dc);
    if (t && t.player !== u.player && !hit.includes(t.uid)) {
      hit.push(t.uid);
      applyDamage(s, t, 1, u);
    }
  }
  slog(s, "💥 水之庇护反击：九宫格内命中 " + hit.length + " 名敌人");
}
function resolveWaterGuardsS(s, player) {
  for (const u of unitsOf(s, player)) resolveWaterGuardS(s, u);
}
function tickElementFieldsS(s, player) {
  if (!s.elementFields) s.elementFields = [];
  for (const f of s.elementFields.slice()) {
    if (f.owner !== player) continue;
    if (f.kind === "fire") {
      const foes = [];
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const t = unitAtS(s, f.r + dr, f.c + dc);
        if (t && t.player !== f.owner && !foes.some((x) => x.uid === t.uid)) foes.push(t);
      }
      foes.sort((a, b) => (a.hp - b.hp) || (a.uid - b.uid));
      if (foes.length) {
        applyDamage(s, foes[0], 1, null);
        slog(s, "🔥 火焰领域灼烧 " + uname(s, foes[0]) + "（1 点伤害）");
      } else slog(s, "🔥 火焰领域内没有敌人");
      f.turns -= 1;
      if (f.turns <= 0) {
        s.elementFields = s.elementFields.filter((x) => x.id !== f.id);
        slog(s, "🔥 火焰领域熄灭");
      }
    } else if (f.kind === "wind") {
      const pulls = [];
      for (const u of unitsOf(s, f.owner === 1 ? 2 : 1)) {
        if (isWaterGuardedS(u) || isTitanS(u)) continue;
        const p = findPos(s, u);
        if (!p || Math.abs(p.r - f.r) > 2 || Math.abs(p.c - f.c) > 2) continue;
        const dr = Math.sign(f.r - p.r), dc = Math.sign(f.c - p.c);
        const opts = [[dr, dc], [dr, 0], [0, dc]].filter(([a, b]) => (a || b));
        for (const [a, b] of opts) {
          const nr = p.r + a, nc = p.c + b;
          if (!inB(nr, nc) || s.board[nr][nc]) continue;
          s.board[nr][nc] = u; s.board[p.r][p.c] = null;
          u.statuses = u.statuses || {};
          u.statuses.windPull = { kind: "windPull", label: "风眼牵引", turns: 1 };
          pulls.push({ u, from: p, to: { r: nr, c: nc } });
          break;
        }
      }
      if (!f.triggered) {
        const center = unitAtS(s, f.r, f.c);
        if (center && center.player !== f.owner && !isTitanS(center)) {
          f.triggered = true;
          f.hitUid = center.uid;
          applyDamage(s, center, 0.5, null);
          slog(s, "🌪 风眼第一个接触者：" + uname(s, center) + " 受到 0.5 点风压伤害");
        }
      }
      f.turns -= 1;
      if (f.turns <= 0) {
        s.elementFields = s.elementFields.filter((x) => x.id !== f.id);
        slog(s, "🌪 风眼消散");
      }
    }
  }
}

// One state machine for local play, AI simulation and authoritative rooms.
function cardKit(ctx){
  const {board,packs,emit,hit,spot,log,graveyard,spend}=ctx;
  const player=ctx.player;
  const pack=p=>packs[p]||(packs[p]={});
  const live=p=>board.flat().find(u=>u?.heroId==="trickster"&&u.player===p&&!u.titanPart);
  function begin(){
    for(const p of [1,2]){
      const a=packs[p]?.counter;
      if(!a)continue;
      if(player!==p)a.watching=true;
      else if(a.watching){a.ready=true;a.watching=false}
    }
  }
  function record(u,dmg,src){
    if(u.heroId!=="trickster"||!(dmg>0)||!src?.uid||src.player!==3-u.player||src.player!==player)return;
    const a=packs[u.player]?.counter;
    if(!a?.watching||a.uid!==u.uid)return;
    a.loss+=Math.min(Math.max(0,u.hp),dmg);
    a.hits[src.uid]=(a.hits[src.uid]||0)+dmg;
    if(u.hp<=dmg)a.fatal=true;
  }
  function vanish(u,pos){
    const a=packs[u.player]?.counter;
    if(!a?.fatal||a.uid!==u.uid||a.ghost)return false;
    a.ghost={unit:u,r:pos.r,c:pos.c};
    board[pos.r][pos.c]=null;
    log((ctx.prefix||"")+"玩家"+u.player+"·诡术师 阵亡！");
    return true;
  }
  function expire(){
    const a=packs[player]?.counter;
    if(!a?.ready)return;
    if(a.ghost){
      const {unit:u,r,c}=a.ghost;
      graveyard.push({player,heroId:u.heroId,deadUid:u.uid,r,c,usesLeft:0,usesArr:u.usesArr.slice(),snapshot:JSON.parse(JSON.stringify(u))});
      ctx.kill(3-player);
    }
    delete packs[player].counter;
  }
  function cast(u,n,to){
    if(!u||u.heroId!=="trickster"||u.player!==player)return "请选择诡术师";
    const t=pack(player);
    if(n===0){
      if(t.spent||t.counter)return "本局已使用反";
      spend(u,0,0);t.spent=true;
      t.counter={uid:u.uid,loss:0,hits:{}};
    }else if(n===1||n===2){
      const enemy=board.flat().find(e=>e?.uid===to&&e.player===3-player&&!e.isMinion&&!e.sword&&!e.pillar&&!e.hammer&&!e.titanPart&&!e.isMirror&&e.heroId&&!(e.stealth?.turns>0));
      if(!enemy||!ctx.target(enemy))return "请选择可见的敌方英雄";
      if(t.points>=2||t.points===1&&n!==1)return "剩余牌数不足";
      t.points=(t.points||0)+n;
      spend(u,1,t.points===1?1:0);
      emit("hit",ctx.pos(enemy));hit(enemy,n,u);
    }else return "无效点数";
  }
  function release(){
    const t=packs[player],a=t?.counter;
    if(!a?.ready)return "还未到反制回合";
    const u=a.ghost?.unit||live(player);
    if(!u||u.uid!==a.uid)return "诡术师已阵亡";
    if(a.ghost){
      const cell=spot(a.ghost);
      if(!cell)return "棋盘没有复活空格";
      board[cell.r][cell.c]=u;
      emit("return",cell);
      log("🎭 诡术师重返战场");
    }
    delete t.counter;
    u.hp=Math.min(u.maxHp,Math.max(0,u.hp)+a.loss);
    for(const [id,n] of Object.entries(a.hits)){
      const target=board.flat().find(e=>e?.uid===Number(id)&&e.player===3-player&&!e.titanPart);
      if(target){emit("hit",ctx.pos(target));hit(target,n,u)}
    }
  }
  return {begin,record,vanish,expire,cast,release};
}
function cardsS(s){
  return cardKit({prefix:"☠ ",board:s.board,packs:s.tricks||(s.tricks={}),player:s.currentPlayer,graveyard:s.graveyard,
    pos:u=>findPos(s,u),target:u=>isUnit(u)&&!isMirrorS(u),spend:(u,i,n)=>setSkillUses(s,u,i,n),
    spot:g=>reviveCellForS(s,g),hit:(u,n,src)=>applyDamage(s,u,n,src),log:m=>slog(s,m),
    kill:p=>{if(s.stats)s.stats.kills[p]++},
    emit:(kind,p)=>{
      if(!p)return;
      const seq=(s.trickSeq||0)+1;s.trickSeq=seq;
      s.trickFx=[...(s.trickFx||[]).slice(-11),{kind,seq,r:p.r,c:p.c}];
    }
  });
}

function beginTurn(s) {
  cardsS(s).begin();
  s.turnSerial = (s.turnSerial || 0) + 1;
  const isExtraTurn = !!s.turnIsExtra; // 行军令额外回合：不推进鸦天狗
  s.turnIsExtra = false;
  s._undo = []; // 新回合：不能悔到上一回合
  s.undoLocked = false; // 新回合：龙魂悔棋锁重置
  // 时间行者：破空延迟爆发在自身下一回合开始时触发
  zhouTick(zhouS(s),s.currentPlayer,true);if(checkVictory(s))return;
  processTimeAnchorsStartS(s, s.currentPlayer);
  if (checkVictory(s)) return;
  // 金蝉·禅坐：自身行动回合开始时结算九宫格（开启当回合不结算）
  resolveMeditateTurnS(s, s.currentPlayer);
  if (checkVictory(s)) return;
  // 须佐·鸦天狗：自身行动回合开始时结算前方九宫格 0.5（开启当回合不结算；额外回合不推进）
  if (!isExtraTurn) resolveCrowTurnS(s, s.currentPlayer);
  if (checkVictory(s)) return;
  // 元素法师·水之庇护：目标下一次自身回合开始时结束并反击
  if (!isExtraTurn) { resolveWaterGuardsS(s, s.currentPlayer); if (checkVictory(s)) return; }
  // 限时护盾按自身真实行动回合倒计时，额外回合不推进
  if (!isExtraTurn) tickShieldLayersS(s, s.currentPlayer);
  for (const u of unitsOf(s, s.currentPlayer)) {
    u.skillTurnUsed = {};
    if (isWolfkingS(u)) {
      u.wolfHumanTargets = [];
      u.wolfAttackChain = false;
      u.wolfDashStage = 0;
      u.wolfDashAnchor = null;
      u.wolfShiftGrantTurn = 0;
      u.wolfExtraUsed = false;
      u.wolfKillRefresh = false;
      u.wolfActionsLeft = u.wolfForm === "wolf" ? 2 : 0;
    }
    if (isDragonknightS(u)) checkDragonAwakeningS(s, u);
    unitSkills(u).forEach((sk, i) => {
      if (sk && sk.perTurn) setSkillUses(s, u, i, sk.perTurn);
    });
  }
  s.turnActionUsed = false;
  s.extraMoves = 0;
  // 雷电之主：强化回合 → 2 次行动（仅限该英雄）
  const emp = empoweredActorFor(s, s.currentPlayer);
  s.empowerTurnActive = !!emp;
  const tsk = heroDef("thunder").skill;
  s.turnActionsMax = emp ? ((tsk && tsk.empowerActions) || 2) : 1;
  s.turnActionsLeft = s.turnActionsMax;
  s.turnActorUid = emp ? emp.uid : 0;
  if (s.assaultPlayer && s.assaultPlayer !== s.currentPlayer) s.assaultPlayer = 0;
  // 坚守令在受保护方每个真实回合开始时扣减，持续到对手接下来的两个回合结束。
  if (!isExtraTurn && s.guardPlayer === s.currentPlayer && (s.guardTurns || 0) > 0) {
    s.guardTurns -= 1;
    if (s.guardTurns <= 0) { s.guardTurns = 0; s.guardPlayer = 0; }
  }
  if (s.phase === "battle") slog(s, "—— 轮到 玩家" + s.currentPlayer + " ——");
}
/* 「不耗步」技能：perTurn / free / dash 不占用行动机会 */
function isFreeSkillS(sk) {
  return !!(sk && (sk.perTurn || sk.free || sk.type === "dash"));
}
/* 仅“每回合型”技能会让回合在行动后保持开放 */
function heroHasFreeUses(s, u) {
  const skills = unitSkills(u);
  return skills.some((sk, i) => sk.perTurn && skillUsesLeft(s, u, i) > 0);
}
/* 是否还有可执行行动（用于“不能直接跳过回合”与“无行动自动跳过”）
 * 被抓取 / 冰封的单位不能行动，因此不计入 */
function hasAnyActionState(s, player) {
  if(s.tricks?.[player]?.counter?.ready)return true;
  for (const u of unitsOf(s, player)) {
    if (u.frozen > 0) continue;
    if (isDisabled(u)) continue; // 抓取 / 眩晕：本回合无法移动/攻击/用技能
    if (isMeditatingS(u)) continue; // 禅坐：本回合无法行动
    if (isCrowFormS(u)) continue; // 鸦天狗：本回合无法行动
    const pos = findPos(s, u);
    if (!pos) continue;
    const rooted = isRooted(u);
    const silenced = isSilenced(u);
    const canMove = !rooted;
    const sk = heroDef(u.heroId).skill;
    if (!silenced && !s.turnActionUsed && sk && u.usesLeft > 0 && !(rooted && isSelfMoveSkillS(u, sk))) return true;
    // 鹰佐：雷鸣刀第三段不耗行动；第二段仍需行动
    if (!silenced && !rooted && (u.rbStage || 0) === 2) return true;
    if (!silenced && !s.turnActionUsed && !rooted && (u.rbStage || 0) === 1) return true;
    if (!s.turnActionUsed && isTitanS(u) && titanAttackPairsS(s, u).some(pair => pair.some(([r, c]) => {
      const v = unitAtS(s, r, c);
      return v && v.player !== player && !hiddenFromS(v, player);
    }))) return true;
    for (const [dr, dc] of DIRS) {
      const nr = pos.r + dr, nc = pos.c + dc;
      if (!inB(nr, nc)) continue;
      const t = unitAtS(s, nr, nc) || s.board[nr][nc];
      if (!t) { if (canMove && !s.turnActionUsed) return true; continue; }
      if (isSword(t)) { if (hasSwordPassiveS(u) && canMove && !s.turnActionUsed) return true; continue; }
      if (isUnit(t) && t.player !== player && !hiddenFromS(t, player) && !s.turnActionUsed) return true;
    }
    // 天穹射手：普攻可直线攻击 2 格（跨过中间单位/石柱，但不能斜向）
    if ((u.heroId === "ranger" || isDragonFormS(u)) && !s.turnActionUsed) {
      for (const [dr, dc] of DIRS) {
        const nr = pos.r + dr * 2, nc = pos.c + dc * 2;
        if (!inB(nr, nc)) continue;
        const t = unitAtS(s, nr, nc);
        if (isUnit(t) && t.player !== player && !hiddenFromS(t, player)) return true;
      }
    }
    // 额外技能（雾冲 / 影牙 等）仍有次数：避免被误判为“无行动”而自动跳过
    if (!silenced && !s.turnActionUsed) {
      const extra = unitSkills(u);
      for (let i = 1; i < extra.length; i++) {
        if (!isPassiveSkillS(extra[i]) && skillUsesLeft(s, u, i) > 0 && !(rooted && isSelfMoveSkillS(u, extra[i]))) return true;
      }
    }
    if (!silenced && heroHasFreeUses(s, u)) return true;
    // 不耗行动步数的主动技能（金元素等）：即使本回合已行动也仍可执行
    if (!silenced) {
      const freeSkills = unitSkills(u);
      for (let i = 0; i < freeSkills.length; i++) {
        const fsk = freeSkills[i];
        if (!fsk || isPassiveSkillS(fsk)) continue;
        if (fsk.free && skillUsesLeft(s, u, i) > 0 && !(rooted && isSelfMoveSkillS(u, fsk))) return true;
      }
    }
  }
  return false;
}
/* 是否还有合法“移动”可做（定身 / 冰封 / 抓取 / 眩晕、四周被占或石柱均不算） */
function hasAnyMoveState(s, player) {
  for (const u of unitsOf(s, player)) {
    if (u.frozen > 0) continue;
    if (isDisabled(u) || isRooted(u)) continue;
    const pos = findPos(s, u);
    if (!pos) continue;
    for (const [dr, dc] of DIRS) {
      const nr = pos.r + dr, nc = pos.c + dc;
      if (!inB(nr, nc)) continue;
      const t = s.board[nr][nc];
      if (!t) return true;
      if (isSword(t) && hasSwordPassiveS(u)) return true;
    }
  }
  return false;
}
/* 行动收尾：不自动结束回合。
 * 行动完成后仍停留在当前回合，玩家可继续使用锦囊 / 不耗步技能 / 行军令额外移动，
 * 最后手动提交 {type:"end"} 结束回合（仍禁止尚未行动就直接跳过）。 */
function finish(s, u, isFree, keepOpen, normalAttack = false) {
  if (checkVictory(s)) return;
  const wolfActions = !!(u && isWolfkingS(u) && u.wolfForm === "wolf");
  if (isFree) {
    if (wolfActions && u.wolfKillRefresh) u.wolfKillRefresh = false;
    return; // 「不耗步」技能：不占行动机会、不结束回合
  }
  const wolfHumanChain = !!(u && isWolfHumanS(u) && u.wolfAttackChain);
  s.turnActionsLeft -= 1;
  s.turnActionUsed = s.turnActionsLeft <= 0;
  if (wolfActions) {
    if (u.wolfKillRefresh) {
      u.wolfKillRefresh = false;
      u.wolfActionsLeft = 2;
      s.turnActionUsed = false;
      s.turnActionsLeft = 0;
      s.turnActorUid = u.uid;
      u.wolfExtraUsed = true;
    } else {
      // 满月：非击杀普攻结束本轮连动，只有先移动才有第二步。
      if (normalAttack) {
        u.wolfActionsLeft = 0;
        s.turnActionsLeft = 0;
        s.turnActionUsed = true;
      } else {
        u.wolfActionsLeft = Math.max(0, (u.wolfActionsLeft || 0) - 1);
      }
      if (u.wolfActionsLeft > 0) {
        s.turnActionUsed = false;
        s.turnActionsLeft = 0;
        s.turnActorUid = u.uid;
        u.wolfExtraUsed = true;
      }
    }
  }
  if (wolfHumanChain) {
    // 刷新的是“普攻机会”，不是完整行动：不耗步技能仍可用，普通技能与移动仍不可用。
    s.turnActionUsed = true;
    s.turnActionsLeft = 0;
    s.turnActorUid = u.uid;
  }
}
function endTurnOnce(s) {
  cardsS(s).expire();
  if(checkVictory(s))return;
  const ended = s.currentPlayer;
  sceneBeforeTurnEndS(s, ended);
  if (checkVictory(s)) return;
  // 毒雾：当前玩家位于毒雾格的英雄各受 0.5（回合结束时结算）
  applyMistPoisonS(s, s.currentPlayer);
  applyBlackFlameS(s, s.currentPlayer);
  zhouTick(zhouS(s),s.currentPlayer,false);
  if (checkVictory(s)) return;
  // 临时石柱：每完成一个完整回合结束衰减一次（生成当回合不扣）
  tickPillarsS(s);
  tickHolyDomainsS(s);
  tickTitansS(s, s.currentPlayer);
  tickGuardianMarksS(s);
  tickElementFieldsS(s, s.currentPlayer);
  for (const u of unitsOf(s, s.currentPlayer)) if (!isTimeStopped(u) && u.frozen > 0) u.frozen--;
  tickStatuses(s, s.currentPlayer);
  // 雷电之主：强化按自身回合递减，归零清除护盾
  if (s.empowerTurnActive) {
    for (const u of unitsOf(s, s.currentPlayer)) {
      if (isTimeStopped(u)) continue;
      if (u.heroId === "thunder" && (u.empowerTurns || 0) > 0) {
        u.empowerTurns -= 1;
        if (u.empowerTurns <= 0) u.shield = 0;
      }
    }
  }
  s.empowerTurnActive = false;
  // 时间行者：裂空斩 / 破空在下一回合结束时回归锚点
  processTimeAnchorsEndS(s, ended);
  if (checkVictory(s)) return;
  // 行军令：若存在「额外回合」，则当前玩家再获得一个完整回合，结束后才交给对手
  const samePlayer = !!s.extraTurnPending;
  s.extraTurnPending = false;
  // 渡鸦：潜行时长只在真实回合交接时推进（额外回合不缩短）；毒雾同理
  tickRavenTurnS(s, ended, !samePlayer);
  // 金元素·金属狂潮：按自身行动回合计时
  tickMetalTurnS(s, ended);
  if (!samePlayer) {
    tickMistsS(s);
    tickBlackFlamesS(s);
    tickMeteorsS(s, ended);
    if (s.phase === "over") return;
    sceneAfterTurnEndS(s, ended);
    if (s.phase === "over") return;
    s.currentPlayer = s.currentPlayer === 1 ? 2 : 1;
  }
  slog(s, "玩家" + ended + " 结束回合");
  s.turnIsExtra = samePlayer; // 供 beginTurn 判断额外回合（鸦天狗不提前推进）
  beginTurn(s);
}
/* 统一结束回合：结束当前玩家回合并交给对手；
 * 若接手的一方没有任何合法行动（全被冰封 / 被抓取等），自动继续推进（带上限防死循环）。 */
function endTurn(s) {
  endTurnOnce(s);
  settleStuckTurns(s);
}
function settleStuckTurns(s) {
  let guard = 0;
  while (guard++ < 4 && s.phase === "battle" && !hasAnyActionState(s, s.currentPlayer)) {
    slog(s, "⏭ 玩家" + s.currentPlayer + " 没有可执行的行动（被冰封/抓取等），自动结束回合");
    endTurnOnce(s);
  }
}
function checkVictory(s) {
  const p1 = unitsOf(s, 1).length||s.tricks?.[1]?.counter?.ghost||0, p2 = unitsOf(s, 2).length||s.tricks?.[2]?.counter?.ghost||0;
  if (p1 === 0 || p2 === 0) {
    s.phase = "over"; s.winner = p1 === 0 ? 2 : 1;
    // 对局结束：清理临时石柱 / 毒雾 / 潜行状态
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (isPillar(s.board[r][c]) || isMirrorS(s.board[r][c])) s.board[r][c] = null;
    s.mists = {};
    s.blackFlames = {};
    s.meteors = [];
    s.crosses = [];
    for (const u of unitsOf(s, 1).concat(unitsOf(s, 2))) { clearRavenStealthS(u); resetThunderbladeS(u); resetCrowFormS(u); }
    if (s.stats && !s.stats.endedAt) s.stats.endedAt = Date.now();
    slog(s, "🏆 玩家" + s.winner + " 获胜，对局结束！");
    return true;
  }
  return false;
}

/* 还魂令落点（服务端镜像）：原位置优先，被占据则退回最近空格 */
function reviveCellForS(s, g) {
  if (!g) return null;
  if (inB(g.r, g.c) && !s.board[g.r][g.c]) return { r: g.r, c: g.c, origin: true };
  let best = null;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (s.board[r][c]) continue;
      const d = Math.abs(r - g.r) + Math.abs(c - g.c);
      if (!best || d < best.d || (d === best.d && (r < best.r || (r === best.r && c < best.c)))) {
        best = { r, c, d };
      }
    }
  }
  return best ? { r: best.r, c: best.c, origin: false } : null;
}

/* ---------------- 行动校验与执行（服务器权威） ---------------- */
function applyAction(state, player, action) {
  const s = clone(state);
  const err = (m) => ({ ok: false, error: m, state });

  if (s.phase === "over") return err("对局已结束");

  // 联机后手开局锦囊二选一：不占行动、不要求当前回合，但必须由后手本人选择
  if (action.type === "talismanChoice") {
    if (s.phase !== "battle") return err("对局尚未开始，不能选择开局锦囊");
    const ch = s.talismanChoice;
    if (!ch || ch.done) return err("已经没有待选择的开局锦囊");
    if (player !== ch.player) return err("只有后手可以选择开局锦囊");
    if (!Array.isArray(ch.options) || ch.options.indexOf(action.id) < 0) return err("该锦囊不在二选一候选中");
    s.talisman[player] = action.id;
    s.talismanUsed[player] = false;
    ch.done = true;
    s.talismanChoice = null;
    slog(s, "🎴 玩家" + player + " 已选择开局锦囊");
    return { ok: true, state: s };
  }
  if (s.talismanChoice && !s.talismanChoice.done && s.phase === "battle" && player === s.talismanChoice.player) {
    return err("请先选择开局锦囊（二选一）");
  }

  // 龙骑士：龙魂觉醒后选择冰龙 / 火龙（不消耗行动，不属于当前回合限制）
  if (action.type === "dragonForm") {
    if (s.phase !== "battle") return err("对局尚未开始");
    const form = action.form;
    if (form !== "ice" && form !== "fire") return err("请选择冰龙或火龙形态");
    const candidates = unitsOf(s, player).filter((u) => u.dragonPending);
    const u = action.uid != null ? candidates.find((x) => x.uid === action.uid) : candidates[0];
    if (!u) return err("当前没有等待选择的龙骑士");
    if (!isDragonknightS(u) || u.dragonForm !== "human" || u.dragonAwakened) return err("龙骑士已经完成觉醒");
    u.dragonForm = form;
    u.dragonAwakened = true;
    u.dragonPending = false;
    slog(s, "🐉 " + uname(s, u) + " 完成龙魂觉醒，选择【" + (form === "ice" ? "冰龙" : "火龙") + "】形态");
    return { ok: true, state: s };
  }

  // 龙胆：额外移动（只能在自己的回合、消耗由龙魂闪避积累的次数）
  if (action.type === "dragonmove") {
    const from = action.from || {};
    const u = inB(from.r, from.c) ? s.board[from.r][from.c] : null;
    if (!isUnit(u) || u.player !== player) return err("无效的单位");
    if (player !== s.currentPlayer) return err("只能在自己回合使用龙胆");
    if (!hasPassiveEffectS(u, "longren", "龙胆") || (u.dragonMoves || 0) <= 0) return err("没有额外移动机会");
    if (isTimeStopped(u) || isRooted(u) || isSilenced(u)) return err("当前状态无法使用额外移动");
    const { r, c } = action.to || {};
    if (!inB(r, c) || Math.abs(r - from.r) + Math.abs(c - from.c) !== 1) return err("只能额外移动一格");
    if (s.board[r][c]) return err("目标格被占用");
    s.board[r][c] = u; s.board[from.r][from.c] = null;
    u.dragonMoves -= 1;
    checkVictory(s);
    return { ok: true, state: s };
  }

  // 布阵阶段双方同时进行（隐藏式部署），因此不检查 currentPlayer
  if (player !== s.currentPlayer && s.phase !== "placement") return err("不是你的回合");

  // 龙魂觉醒选择必须先完成，不能继续移动 / 普攻 / 技能 / 结束回合。
  if (s.phase === "battle" && unitsOf(s, player).some((u) => u.dragonPending)) {
    return err("请先选择龙魂觉醒形态（冰龙 / 火龙）");
  }

  if (s.phase === "placement") {
    const picks=s.placed[player];
    s.deployReady ??= {1:s.placed[1].length===PER_PLAYER,2:s.placed[2].length===PER_PLAYER};
    if(action.type==="undoPlace"){
      const id=picks[picks.length-1];
      const unit=id&&s.board.flat().find(u=>u?.player===player&&u.heroId===id);
      if(!unit||action.uid!==unit.uid)return err("当前部署已变化，请重新选择");
      const slots=s.cardSlots[player];
      const slot=slots.find(x=>x.used&&x.type==="hero"&&x.heroId===id)||
        slots.slice().reverse().find(x=>x.used&&x.type==="wildcard");
      if(!slot)return err("没有可退回的英雄卡");
      const loc=findPos(s,unit);
      s.board[loc.r][loc.c]=null;
      picks.pop();slot.used=false;
      s.pools=cardSlotsPools(s.cardSlots);
      s.wildcards=cardSlotsWildcards(s.cardSlots);
      s.deployReady[player]=false;
      s.toPlace=PER_PLAYER-picks.length;
      slog(s,"玩家"+player+" 撤销了一次部署（"+picks.length+"/"+PER_PLAYER+"）");
      return {ok:true,state:s};
    }
    if(action.type==="confirmPlace"){
      if(picks.length!==PER_PLAYER)return err("请先部署三名英雄");
      if(s.deployReady[player])return err("已经确认部署");
      s.deployReady[player]=true;
      slog(s,"玩家"+player+" 已确认部署");
    }else{
    if (action.type !== "place") return err("请先完成部署");
    // 隐藏式部署：双方同时进行，因此不限制 currentPlayer，只校验半场与候选池
    const { r, c, heroId } = action;
    if (!inB(r, c) || (c < SIDE_COLS ? 1 : 2) !== player) return err("只能放在自己的半场");
    if (s.board[r][c]) return err("该格已被占用");
    if (s.placed[player].length >= PER_PLAYER) return err("你已经完成部署");
    let usedWildcard = false;
    let usedHeroSlot = false;
    if (s.pools && s.pools[player] && s.pools[player].indexOf(heroId) >= 0) {
      usedHeroSlot = true;
    } else if ((s.wildcards && s.wildcards[player] || 0) > 0) {
      // 选将卡：不在英雄卡池时可消耗 1 张任选英雄
      usedWildcard = true;
    } else {
      return err("该英雄不在你的英雄卡中，且选将卡已用尽");
    }
    if (s.placed[player].includes(heroId)) return err("同阵营不可重复英雄");
    const def = heroDef(heroId);
    if (!def) return err("未知英雄");
    s.board[r][c] = { uid: s.unitSeq++, heroId, player, hp: def.hp, maxHp: def.hp,
                      shield: 0, shieldLayers: [], frozen: 0, swords: def.blades || 0,
                      usesLeft: def.skill.uses == null ? 9999 : def.skill.uses,
                      statuses: {}, lockUsed: false, sdStage: 0, dragonMoves: 0, empowerTurns: 0,
                      chaseStage: 0, chaseMark: 0, guixiongUsed: false, wxtStage: 0,
                      stealth: null, ravenBuff: false, ravenDouble: false, ravenDoubleUsed: false, metalBuff: false, metalTide: 0, meditate: null,
                      timeStop: null, timeStopPending: [], skillTurnUsed: {},
                      size: 1, titanTurns: 0, hammerBuff: false,
                      guardMark: null, bondTargetUid: null, bondGuardianUid: null,
                      elementsUsed: [], soulDebt: 0, inheritedElement: null, inheritedElementUsed: false, elementLegacyUsed: false, waterGuard: null,
                      wolfForm: "human", wolfHumanTargets: [], wolfAttackChain: false, wolfActionsLeft: 0, wolfDashStage: 0, wolfDashAnchor: null, wolfShiftGrantTurn: 0, wolfExtraUsed: false, wolfKillRefresh: false,
                      dragonForm: "human", dragonPending: false, dragonAwakened: false, dragonHumanUses: 1, dragonDragonUses: 1,
                      facing: player === 1 ? [0, 1] : [0, -1], rbStage: 0, rbBlade: null, rbDir: null, crowForm: null,
                      copiedSkill: null, copiedUses: 0, copiedFrom: null,
                      divineSkill: null, divineUses: 0, divineFrom: null,
                      usesArr: heroSkills(def).map((sk) => (sk.uses == null ? 9999 : sk.uses)) };
    s.placed[player].push(heroId);
    if (s.cardSlots && s.cardSlots[player]) {
      if (usedHeroSlot) {
        const slot = s.cardSlots[player].find((x) => x.type === "hero" && x.heroId === heroId && !x.used);
        if (slot) slot.used = true;
        s.pools[player] = (s.pools[player] || []).filter((id) => id !== heroId);
      } else if (usedWildcard) {
        const slot = s.cardSlots[player].find((x) => x.type === "wildcard" && !x.used);
        if (slot) slot.used = true;
      }
    }
    if (usedWildcard) {
      s.wildcards[player] = Math.max(0, (s.wildcards[player] || 0) - 1);
      slog(s, "🎟 玩家" + player + " 使用选将卡任选了【" + (def.name || heroId) + "】（剩余 " + s.wildcards[player] + " 张）");
    }
    s.toPlace = Math.max(0, PER_PLAYER - s.placed[player].length);
    slog(s, "玩家" + player + " 完成一次部署（" + s.placed[player].length + "/" + PER_PLAYER + "）");
    // Old clients have no confirmation control.
    s.deployReady[player]=picks.length===PER_PLAYER && action.manualReady!==true;
    }
    if (s.deployReady[1] && s.deployReady[2]) {
      s.phase = "battle";
      s.currentPlayer = 1;
      if (s.stats) s.stats.startedAt = Date.now();
      setupBattleSceneS(s);
      beginTurn(s);
    }
    return { ok: true, state: s };
  }

  // 对战阶段
  const act = action.type;
  // 联机悔棋：仅本回合、仅自己的上一动作（服务器保留战前快照）
  const pushUndo = () => {};
  if (act === "undo") {
    if (s.phase !== "battle") return err("当前阶段不能悔棋");
    if (s.undoLocked) return err("本回合已触发不可悔棋的行动（龙魂判定 / 猎人心流等），不能悔棋");
    if (!s._undo || !s._undo.length) return err("没有可悔棋的步骤");
    const keepLog = s.log, keepSeq = s.logSeq;
    const snap = JSON.parse(s._undo.pop());
    const remaining = s._undo;
    s.divineCursor = snap.divineCursor || {1:0, 2:0};
    Object.assign(s, snap);
    s._undo = remaining;
    s.log = keepLog;
    s.logSeq = keepSeq;
    slog(s, "↩ 玩家" + player + " 悔棋：回退到上一步");
    return { ok: true, state: s };
  }
  if(act==="trickRelease"){
    pushUndo();
    const issue=cardsS(s).release();
    if(issue)return err(issue);
    checkVictory(s);
    return {ok:true,state:s};
  }
  if (act === "end") {
    if (s.turnActionsLeft === s.turnActionsMax && hasAnyActionState(s, player) && hasAnyMoveState(s, player)) return err("必须先行动，不能直接跳过回合");
    endTurn(s);
    return { ok: true, state: s };
  }

  if (act === "talisman") {
    if (s.talismanUsed[player] || !s.talisman[player]) return err("没有可用的锦囊");
    const requested = action.id ?? s.talisman[player];
    const bonus = s.sceneState?.bonusTalismans?.[player];
    const slot = requested === s.talisman[player] ? -1 : bonus?.indexOf(requested) ?? -1;
    if (slot < 0 && requested !== s.talisman[player]) return err("手中没有这张锦囊");
    const owned = talDef(requested);
    if (!owned) return err("未知锦囊");
    let t = owned;
    let omniUsed = false;
    if (owned.effect === "omni") {
      if (!action.choice || action.choice === "omni") return err("全能锦囊：请选择一张普通锦囊");
      const chosen = talDef(action.choice);
      if (!chosen || chosen.effect === "omni") return err("全能锦囊：不能选择全能锦囊本身");
      const av = talismanAvailableS(s, player, chosen.id);
      if (!av.ok) return err("全能锦囊：" + av.reason);
      t = chosen;
      omniUsed = true;
    }
    const to = action.to || {};
    const hasTo = to.r != null && to.c != null;
    if (t.effect === "divine") {
      // 第一阶段：服务器抽取候选技能并等待玩家选择；此阶段不消耗锦囊。
      if (action.divineChoice == null && !hasTo) {
        if (s.divineOffer) {
          if (s.divineOffer.player === player) { s.divineOffer.omni = omniUsed; return { ok: true, state: s }; }
          return err("另一名玩家的请神令尚未完成");
        }
        const index = s.divineCursor?.[player] || 0;
        // The server retains private log entries when restoring a board snapshot.
        const receipt = s.log.find(e => e.only === player && e.divineDraw?.index === index);
        const offer = receipt ? {player, options: clone(receipt.divineDraw.options)} : drawDivineOfferS(s, player);
        offer.omni = !!omniUsed;
        if (!offer.options.length) return err("请神令：当前没有可抽取的未登场英雄技能");
        s.divineOffer = offer;
        if (!receipt) {
          slog(s, omniUsed ? "🌈 全能锦囊转化为请神令，抽取了两个神技" : "📜 请神令抽取了两个神技，等待玩家选择", { only: player });
          s.log[s.log.length - 1].divineDraw = {index, options:clone(offer.options)};
        }
        return { ok: true, state: s };
      }
      // 第二阶段：校验候选、目标与重复赋予，然后正式消耗锦囊。
      const offer = s.divineOffer;
      if (!offer || offer.player !== player) return err("请神令：请先抽取神技");
      const ci = action.divineChoice != null ? (action.divineChoice | 0) : (action.choice === "divine" ? -1 : (action.choice | 0));
      const opt = ci >= 0 && ci < offer.options.length ? offer.options[ci] : null;
      if (!opt) return err("请神令：请选择抽取到的神技");
      const u = hasTo && inB(to.r, to.c) ? s.board[to.r][to.c] : null;
      if (!isUnit(u) || isMirrorS(u) || u.sword || u.player !== player) return err("请神令：请选择一名己方存活英雄");
      if (u.divineSkill) return err("请神令：该英雄已经获得过请神令技能");
      if (divineExistingKeysS(s).has(divineSkillKeyS(opt.sourceHeroId, opt.skillName))) {
        return err("请神令：该技能已经通过复制 / 请神令获得，不能重复赋予");
      }
      pushUndo();
      grantDivineSkillS(s, u, opt);
      if (!s.divineCursor) s.divineCursor = {1:0, 2:0};
      s.divineCursor[player]++;
      s.divineOffer = null;
      if (slot >= 0) bonus.splice(slot, 1);
      else {
        s.talismanUsed[player] = true;
        promoteSceneTalismanS(s, player);
      }
      if (omniUsed) {
        slog(s, "🌈 玩家" + player + " 使用全能锦囊，转化为【请神令】：抽取【" + opt.skillName + "】（" + opt.sourceHeroName + "），赋予 " + uname(s, u));
      } else {
        slog(s, "📜 玩家" + player + " 使用【请神令】：获得【" + opt.skillName + "】（" + opt.sourceHeroName + "），赋予 " + uname(s, u) + " 并独立计算次数");
      }
      return { ok: true, state: s };
    }
    pushUndo();
    switch (t.effect) {
      case "assault": s.assaultPlayer = player; slog(s, "🔥 本回合玩家" + player + " 造成的伤害 +1"); break;
      case "march": s.extraTurnPending = true; slog(s, "🐎 玩家" + player + " 本回合结束后获得一个额外回合"); break;
      case "guard": s.guardPlayer = player; s.guardTurns = 2; slog(s, "🛡 玩家" + player + " 的英雄在对手接下来的两个回合受到的每次伤害 -1"); break;
      case "refresh": {
        const u = hasTo && inB(to.r, to.c) ? s.board[to.r][to.c] : null;
        if (!isUnit(u) || u.player !== player) return err("请选择一名己方存活英雄");
        let n = 0;
        unitSkills(u).forEach((sk, i) => {
          if (!sk || sk.type === "passive" || sk.uses == null) return;
          const max = sk.perTurn ? sk.perTurn : sk.uses;
          if (skillUsesLeft(s, u, i) !== max) { setSkillUses(s, u, i, max); n++; }
        });
        if (n === 0) return err("该英雄没有可刷新的技能次数");
        if (u.heroId === "eagle") resetThunderbladeS(u); // 刷新雷鸣刀：清除旧连招与雷刀
        slog(s, "♻️ 刷新了 " + uname(s, u) + " 的技能次数至上限");
        break;
      }
      case "heal": {
        const u = hasTo && inB(to.r, to.c) ? s.board[to.r][to.c] : null;
        if (!isUnit(u) || u.player !== player || u.hp >= u.maxHp) return err("目标不合法");
        const healed = Math.max(0, Math.min(t.heal || 2, u.maxHp - u.hp));
        u.hp += healed;
        slog(s, "➕ " + uname(s, u) + " 恢复 " + healed + " 点生命（余 " + u.hp + "）");
        break;
      }
      case "revive": {
        let idx = -1, cell = null;
        if (hasTo) {
          for (let i = 0; i < s.graveyard.length; i++) {
            const g = s.graveyard[i];
            if (g.player !== player) continue;
            const c2 = reviveCellForS(s, g);
            if (c2 && c2.r === to.r && c2.c === to.c) { idx = i; cell = c2; break; }
          }
        }
        if (idx < 0) return err("该位置没有可复活的己方英雄");
        if (!inB(to.r, to.c) || s.board[to.r][to.c]) return err("该位置已被占用，无法复活");
        const rec = s.graveyard[idx];
        removeCrossesForDeadS(s, rec.deadUid || (rec.snapshot && rec.snapshot.uid));
        const def = heroDef(rec.heroId);
        // 复活 = 恢复阵亡瞬间的全部状态，仅生命值变为 3
        let revived;
        if (rec.snapshot) {
          revived = Object.assign({}, JSON.parse(JSON.stringify(rec.snapshot)), { uid: s.unitSeq++, heroId: def.id, player, hp: Math.min(3, def.hp), maxHp: def.hp });
        } else {
          revived = { uid: s.unitSeq++, heroId: def.id, player, hp: Math.min(3, def.hp), maxHp: def.hp,
                      shield: 0, shieldLayers: [], frozen: 0, swords: rec.swords || 0, usesLeft: rec.usesLeft || 0,
                      usesArr: rec.usesArr && rec.usesArr.length ? rec.usesArr.slice() : undefined,
                      statuses: {}, lockUsed: !!rec.lockUsed, sdStage: 0, dragonMoves: 0, empowerTurns: 0, chaseStage: 0, chaseMark: 0, guixiongUsed: !!rec.guixiongUsed, wxtStage: 0,
                      stealth: null, ravenBuff: false, ravenDouble: false, ravenDoubleUsed: false, metalBuff: false, metalTide: 0, meditate: null,
                      dragonForm: "human", dragonPending: false, dragonAwakened: false, dragonHumanUses: 1, dragonDragonUses: 1,
                      facing: player === 1 ? [0, 1] : [0, -1], rbStage: 0, rbBlade: null, rbDir: null, crowForm: null,
                      copiedSkill: rec.copiedSkill ? JSON.parse(JSON.stringify(rec.copiedSkill)) : null,
                      copiedUses: rec.copiedUses != null ? rec.copiedUses : 0,
                      copiedFrom: rec.copiedFrom ? JSON.parse(JSON.stringify(rec.copiedFrom)) : null,
                      divineSkill: rec.divineSkill ? JSON.parse(JSON.stringify(rec.divineSkill)) : null,
                      divineUses: rec.divineUses != null ? rec.divineUses : 0,
                      divineFrom: rec.divineFrom ? JSON.parse(JSON.stringify(rec.divineFrom)) : null };
        }
        if (!revived.statuses) revived.statuses = {};
        // 鹰佐：复活不恢复未完成的雷鸣刀连招
        revived.rbStage = 0;
        revived.rbBlade = null;
        revived.rbDir = null;
        revived.crowForm = null;
        if (!Array.isArray(revived.facing)) revived.facing = player === 1 ? [0, 1] : [0, -1];
        s.board[to.r][to.c] = revived;
        if (revived.hp > 0) checkDragonAwakeningS(s, revived);
        s.graveyard.splice(idx, 1);
        slog(s, "💫 " + uname(s, s.board[to.r][to.c]) + " 复活（3 点生命）" + (cell && !cell.origin ? "，原位置被占据，改在最近空格" : ""));
        break;
      }
      default: return err("未知锦囊");
    }
    if (slot >= 0) bonus.splice(slot, 1);
    else {
      s.talismanUsed[player] = true;
      promoteSceneTalismanS(s, player);
    }
    // 锦囊成功使用：向双方公开“本次使用的具体名称”（未使用的锦囊与部署阶段仍保密）
    if (omniUsed) slog(s, "🌈 玩家" + player + " 使用全能锦囊，转化为【" + t.name + "】");
    else slog(s, "🎴 玩家" + player + " 使用了【" + t.name + "】");
    return { ok: true, state: s }; // 锦囊不结束回合，也不消耗行动
  }

  const from = action.from || {};
  const u = inB(from.r, from.c) ? s.board[from.r][from.c] : null;
  if (!isUnit(u) || u.player !== player) return err("无效的单位");
  if (isMirrorS(u)) return err("镜像不能移动、攻击或释放技能");
  if (u.frozen > 0) return err("该英雄被冰封");
  if (isDisabled(u)) return err("该英雄处于【" + actionBlockReason(u) + "】状态，无法行动");
  if (isMeditatingS(u)) return err("该英雄正在禅坐，无法行动");
  if (isCrowFormS(u)) return err("该英雄处于鸦天狗形态，无法行动");
  const pushSkill = action.type === "skill" && isWolfkingS(u) ? unitSkills(u)[action.idx || 0] : null;
  const skipWolfSecondUndo = !!(pushSkill && pushSkill.type === "wolfhunter" && (u.wolfDashStage || 0) === 1);
  // 第二段沿用第一段之前的快照：悔棋后整套技能次数一并恢复。
  if (!skipWolfSecondUndo) pushUndo();

  if (act === "inheritedElement") {
    if (!u.inheritedElement || u.inheritedElementUsed) return err("该归一元素已经使用或不存在");
    if (action.element !== u.inheritedElement) return err("归一元素不匹配");
    const { r, c } = action.to || {};
    const eerr = applyElementEffectS(s, u, u.inheritedElement, r, c, null);
    if (eerr) return err(eerr);
    u.inheritedElementUsed = true;
    slog(s, "🔮 " + uname(s, u) + " 使用归一元素【" + ELEMENT_NAMES[u.inheritedElement] + "】");
    return { ok: true, state: s };
  }

  if (act === "move") {
    if (isWolfkingS(u) && u.wolfAttackChain) return err("猎人心流：本回合只能继续普通攻击或转换形态");
    if (isGrabbed(u)) return err("该英雄处于【抓取】状态，无法行动");
    if (isRooted(u)) return err("该英雄处于【定身】状态，无法移动");
    const isExtra = !canActNow(s, u);
    if (isExtra && (s.extraMoves || 0) <= 0) return err("本回合已经行动过了");
    // 渡鸦·潜行双动：隐身期间第一次「走」不消耗行动，之后还可再走一次或普通攻击
    const isDoubleFirst = !isExtra && !s.turnActionUsed && isStealthedS(u) && u.ravenDouble && !u.ravenDoubleUsed;
    const isDoubleSecond = !isExtra && !s.turnActionUsed && u.ravenDoubleUsed;
    const { r, c } = action.to || {};
    if (Math.abs(r - from.r) + Math.abs(c - from.c) !== 1) return err("只能移动一格");
    if (isTitanS(u)) {
      if (!canTitanFitS(s, u, r, c, true)) return err("泰坦 2×2 占据区域被阻挡");
      pickupHammerAtS(s, u, titanCellsForAnchorS(r, c));
      placeTitanFootprintS(s, u, r, c);
      slog(s, "🗿 " + uname(s, u) + " 整体移动到 (" + (r + 1) + "," + (c + 1) + ")，占据 2×2", isStealthedS(u) ? { only: u.player } : undefined);
      if (isExtra) {
        s.extraMoves -= 1;
        checkVictory(s);
        return { ok: true, state: s };
      }
      finish(s, u, false);
      return { ok: true, state: s };
    }
    const t = inB(r, c) ? s.board[r][c] : null;
    const canPickHammer = isHammer(t) && t.owner === player && u.heroId === "hillking";
    const canPickSword = isSword(t) && hasSwordPassiveS(u);
    if ((s.board[r][c] && !canPickHammer && !canPickSword) || isPillar(t)) return err("目标格被占用");
    if (isSword(t) && !canPickSword) return err("剑刃阻挡");
    if (canPickSword) { u.swords = (u.swords || 0) + 1; }
    if (canPickHammer) pickupHammerAtS(s, u, [[r, c]]);
    const wasHidden = isStealthedS(u);
    s.board[r][c] = u; s.board[from.r][from.c] = null;
    setFaceS(u, Math.sign(r - from.r), Math.sign(c - from.c));
    slog(s, uname(s, u) + (isExtra ? " 额外移动" : " 移动") + "到 (" + (r + 1) + "," + (c + 1) + ")", wasHidden ? { only: u.player } : undefined);
    if (isDoubleFirst) {
      u.ravenDoubleUsed = true;
      slog(s, "🌑 潜行双动：移动完成，还可再进行一次移动或普通攻击", { only: u.player });
      return { ok: true, state: s };
    }
    if (isDoubleSecond) {
      u.ravenDouble = false;
      u.ravenDoubleUsed = false;
      slog(s, "🌑 潜行双动：第二次移动完成", { only: u.player });
    }
    if (isExtra) {
      s.extraMoves -= 1; // 行军令额外移动：不消耗行动机会、不自动结束回合
      checkVictory(s);
      return { ok: true, state: s };
    }
    finish(s, u, false);
    return { ok: true, state: s };
  }

  if (act === "attack") {
    if (isGrabbed(u)) return err("该英雄处于【抓取】状态，无法行动");
    const wolfHumanChain = isWolfHumanS(u) && u.wolfAttackChain;
    if (!canActNow(s, u) && !wolfHumanChain) return err("本回合已经行动过了");
    const { r, c } = action.to || {};
    const t = unitAtS(s, r, c);
    if (!isUnit(t) || t.player === player) return err("无效的攻击目标");
    if (hiddenFromS(t, player)) return err("目标不可见");
    let wolfLanding = null;
    if (isWolfHumanS(u)) {
      if (!wolfHumanCanAttackS(s, u, t)) return err("猎人心流：目标本回合已攻击过，或敌人另一侧没有合法落点");
      wolfLanding = wolfHumanLandingS(s, u, t);
      u.wolfHumanTargets = u.wolfHumanTargets || [];
      if (!u.wolfHumanTargets.includes(t.uid)) u.wolfHumanTargets.push(t.uid);
      u.wolfAttackChain = true;
    }
    if (isTitanS(u)) {
      const pair = titanPairForS(s, u, r, c);
      if (!pair) return err("泰坦普攻只能选择与自身相邻的连续两格区域");
      const victims = [];
      for (const [rr, cc] of pair) {
        const v = unitAtS(s, rr, cc);
        if (v && v !== u && v.player !== player && !victims.some((x) => x.uid === v.uid)) victims.push(v);
      }
      if (!victims.length) return err("该连续两格区域内没有敌方英雄");
      const hammerB = u.hammerBuff ? 1 : 0;
      const ravenB = u.ravenBuff ? 1 : 0;
      const metalB = u.metalBuff ? 1 : 0;
      for (const v of victims) {
        if (!findPos(s, v)) continue;
        const fi = flankInfo(s).get(v.uid);
        const dmg = normalDamage(s, u, v) + ravenB + metalB + hammerB;
        slog(s, "🗿 " + uname(s, u) + " 的泰坦普攻命中 " + uname(s, v) + "，造成 " + dmg + " 点伤害" + (hammerB ? "（战争之锤 +1）" : "") + (fi && fi.flanked ? "（夹击×" + fi.count + "）" : ""));
        applyDamage(s, v, dmg, u);
      }
      if (hammerB) { u.hammerBuff = false; slog(s, "🔨 战争之锤强化已消耗"); }
      finish(s, u, false);
      return { ok: true, state: s };
    }
    const dragonRange = isDragonFormS(u);
    const atkDist = Math.abs(r - from.r) + Math.abs(c - from.c);
    const atkRange = (u.heroId === "ranger" || dragonRange) ? 2 : 1;
    if (atkDist < 1 || atkDist > atkRange) return err(atkRange > 1 ? "只能攻击直线 2 格内的目标" : "只能攻击相邻目标");
    if (atkDist === 2 && r !== from.r && c !== from.c) return err((dragonRange ? "龙形态" : "天穹射手") + "普通攻击只能沿同一行/列直线攻击");
    const fi = flankInfo(s).get(t.uid);
    const ravenB = u.ravenBuff ? 1 : 0;
    const metalB = u.metalBuff ? 1 : 0;
    const hammerB = u.hammerBuff ? 1 : 0;
    slog(s, uname(s, u) + " 攻击 " + uname(s, t) + (fi && fi.flanked ? "（触发夹击×" + fi.count + "）" : "") + (ravenB ? "（影袭 +1）" : "") + (metalB ? "（金属强化 +1）" : "") + (hammerB ? "（战争之锤 +1）" : ""));
    applyDamage(s, t, normalDamage(s, u, t) + ravenB + metalB + hammerB, u);
    if (hammerB) { u.hammerBuff = false; slog(s, "🔨 战争之锤强化已消耗"); }
    // 杨戬·天眼（可被窃取）：仅普通攻击触发，按原始目标位置 3×3 溅射 0.5
    if (hasPassiveEffectS(u, "yangjian", "天眼")) {
      const victims = [];
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc;
        if (!inB(rr, cc)) continue;
        const v = unitAtS(s, rr, cc);
        if (!isUnit(v) || victims.includes(v) || v === t || v.player === player) continue;
        victims.push(v);
      }
      slog(s, "👁 杨戬发动【天眼】：以 (" + (r + 1) + "," + (c + 1) + ") 为中心产生金色溅射");
      for (const v of victims) {
        if (!findPos(s, v)) continue;
        const dealt = applyDamage(s, v, 0.5, u);
        slog(s, "✨ 天眼溅射：" + uname(s, v) + " 受到 0.5 点伤害" + (dealt > 0 ? "（实际扣血 " + dealt + "）" : "（未造成生命伤害）"));
      }
      if (!victims.length) slog(s, "✨ 天眼溅射范围内没有其他敌方英雄");
    }
    if (u.ravenBuff || isStealthedS(u)) consumeRavenAttackStateS(s, u);
    if (metalB) {
      u.metalBuff = false;
      slog(s, "🛡 金元素的强化攻击造成额外 1 点伤害");
      if (findPos(s, t) && t.hp > 0) {
        applyNegativeStatus(s, t, "root", { damage: 0, turns: 1, label: "定身" });
      }
    }
    if (wolfLanding) {
      const ap = findPos(s, u);
      if (ap && !s.board[wolfLanding.r][wolfLanding.c]) {
        s.board[ap.r][ap.c] = null;
        s.board[wolfLanding.r][wolfLanding.c] = u;
        slog(s, "🌙 " + uname(s, u) + " 穿过 " + uname(s, t) + "，落在另一侧");
      }
    }
    // 普通攻击击杀 → 攻击者占据目标原先所在的格子（仅限相邻攻击；远程游侠不位移）
    // 仅在「伤害 / 护盾 / 闪避 / 锁血 / 死亡」全部结算完成后判定；夹击击杀同样生效
    if (!wolfLanding && !isTitanS(t) && atkDist === 1 && t.hp <= 0 && !findPos(s, t) && !s.board[r][c]) {
      const upos = findPos(s, u);
      if (upos && upos.r === from.r && upos.c === from.c) {
        s.board[from.r][from.c] = null;
        s.board[r][c] = u;
        slog(s, "➡ " + uname(s, u) + " 击败目标后占据 (" + (r + 1) + "," + (c + 1) + ")");
      }
    }
    finish(s, u, false, false, true);
    return { ok: true, state: s };
  }

  if (act === "skill") {
    if (isGrabbed(u)) return err("该英雄处于【抓取】状态，无法行动");
    if (isSilenced(u)) return err("该英雄处于【沉默】状态，无法使用技能");
    const idx = action.idx || 0;
    const sk = unitSkills(u)[idx] || heroDef(u.heroId).skill;
    if (!sk) return err("未知技能");
    if (isWolfkingS(u) && (u.wolfDashStage || 0) === 1 && sk.type !== "wolfhunter" && sk.type !== "wolfshift") {
      return err("请先完成猎人心流第二段冲刺，或转换形态结束本次冲刺");
    }
    if (isRooted(u) && isSelfMoveSkillS(u, sk)) return err("该英雄处于【定身】状态，无法使用位移技能");
    // 追猎：第二段待释放但已无有效标记目标 → 结束连招，回到第一段
    if (sk.type === "chase" && (u.chaseStage || 0) === 1 && chaseTargetsOf(s, u).length === 0) endChase(s, u);
    const isSd2 = sk.type === "shuidiao" && (u.sdStage || 0) === 1; // 第二段同属一套，不额外占次数
    const isChase2 = sk.type === "chase" && (u.chaseStage || 0) === 1; // 追猎第二段不额外占次数
    const isWxtCombo = sk.type === "wxt" && (u.wxtStage || 0) >= 1; // 万象天引第二/三段不重复占整套次数
    const isTbCombo = sk.type === "thunderblade" && (u.rbStage || 0) > 0; // 雷鸣刀第二/三段共享整套次数
    const wolfSecond = sk.type === "wolfhunter" && (u.wolfDashStage || 0) === 1;
    if (sk.type === "wolfhunter" && action.wolfStage != null && action.wolfStage !== (u.wolfDashStage || 0)) {
      return err("猎人心流冲刺阶段不同步，请重新选择");
    }
    if (!wolfSecond && !isSd2 && !isChase2 && !isWxtCombo && !isTbCombo && skillUsesLeft(s, u, idx) <= 0) return err("技能次数不足");
    if (sk.oncePerTurn && skillUsedThisTurnS(s, u, idx)) return err("【" + sk.name + "】每个回合最多使用 1 次");
    if (sk.costSwords && (u.swords || 0) < sk.costSwords) return err("没有剑，无法发动剑圣");
    if (!skillFreeForS(u, sk) && !canActNow(s, u)) return err("本回合已经行动过了");
    if(sk.type==="trickReturn"||sk.type==="trickCard"){
      if(u.heroId!=="trickster"||idx!==(sk.type==="trickCard"?1:0))return err("无效技能");
      if(idx===1&&![1,2].includes(action.points))return err("请选择 1 或 2 点");
      const issue=cardsS(s).cast(u,idx?action.points:0,action.targetUid);
      if(issue)return err(issue);
      checkVictory(s);
      return {ok:true,state:s};
    }
    if (sk.type === "mirrorclone" || sk.type === "mirrorshift") {
      slog(s, uname(s, u) + " 释放【" + sk.name + "】", { only: player });
    } else {
      slog(s, uname(s, u) + " 释放【" + sk.name + "】");
    }
    const freeAction = skillFreeForS(u, sk); // 结算前判定：追猎会改动 chaseStage，放到最后会翻转结果
    let consumedHere = false; // 追猎第一段在分支内「先扣次数再结算」
    const { r, c } = action.to || {};
    const t = unitAtS(s, r, c) || (inB(r,c) ? s.board[r][c] : null);
    const dist = Math.abs(r - from.r) + Math.abs(c - from.c);
    const av = attackerBonus(s, u); // 猛攻令 / 孤胆：技能伤害 +1
    // 隐身：指向性技能不能指定不可见的敌方渡鸦（范围技能仍可命中其所在格）
    if (t && isUnit(t) && hiddenFromS(t, player) &&
        ["damage_single", "freeze", "damage_line", "exile", "wxt", "charge", "push", "chase"].includes(sk.type)) {
      return err("目标不可见");
    }

    if(sk.type==="zhouFire"||sk.type==="zhouChain"){
      const k=zhouS(s);
      const plan=zhouPlans(k,u,from,sk.type).find(x=>zhouMatch(x.a,action.zhouFirst)&&zhouMatch(x.b,action.to));
      if(!plan)return err("周瑜技能目标无效");
      zhouCast(k,u,plan);
    } else if (sk.type === "dragoncharge") {
      const start = findPos(s, u);
      if (!start) return err("龙骑士不在棋盘上");
      if (isDragonFormS(u)) {
        const plan = dragonBreachPlansS(s, u).find((p) => p.target.r === r && p.target.c === c);
        if (!plan) return err("龙之冲阵：该方向没有合法落点");
        setFaceS(u, plan.dir[0], plan.dir[1]);
        s.board[start.r][start.c] = null;
        s.board[plan.dest.r][plan.dest.c] = u;
        const cells = dragonBreachCellsS(s, start, plan.dest);
        const victims = [];
        const seen = new Set();
        for (const [rr, cc] of cells) {
          const t = unitAtS(s, rr, cc);
          if (!t || t.player === player || seen.has(t.uid)) continue;
          seen.add(t.uid);
          victims.push(t);
        }
        for (const t of victims) {
          if (findPos(s, t)) applyDamage(s, t, 2, u);
        }
        slog(s, "🐉 " + uname(s, u) + " 发动【龙之冲阵】，穿越至 (" + (plan.dest.r + 1) + "," + (plan.dest.c + 1) + ")，路径范围命中 " + victims.length + " 名敌人，各 2 点伤害");
      } else {
        const plan = dragonChargePlansS(s, u).find((p) => p.target.r === r && p.target.c === c);
        if (!plan) return err("冲阵：该方向没有合法落点");
        setFaceS(u, plan.dir[0], plan.dir[1]);
        if (plan.hit && findPos(s, plan.hit.unit)) {
          applyDamage(s, plan.hit.unit, 1, u);
          if (findPos(s, plan.hit.unit)) {
            applyNegativeStatus(s, plan.hit.unit, "stun", { damage: 0, turns: 1, label: "冲阵眩晕" });
          }
          slog(s, "🐉 " + uname(s, u) + " 冲阵撞到 " + uname(s, plan.hit.unit) + "，造成 1 点伤害并眩晕 1 回合");
        }
        s.board[start.r][start.c] = null;
        s.board[plan.dest.r][plan.dest.c] = u;
        addTimedShieldS(s, u, 1, 2, "冲阵护盾");
        slog(s, "🐉 " + uname(s, u) + " 冲阵结束，获得 1 点持续 2 回合的护盾");
      }
    } else if (sk.type === "wolfshift") {
      if (action.wolfForm != null && action.wolfForm !== u.wolfForm) {
        return err("转换状态不同步，请刷新后重试");
      }
      const nextForm = u.wolfForm === "wolf" ? "human" : "wolf";
      const fromHumanChain = isWolfHumanS(u) && !!u.wolfAttackChain;
      u.wolfForm = nextForm;
      u.wolfDashStage = 0;
      u.wolfDashAnchor = null;
      // 人形态普攻记录 / 刷新机会跨形态保留；切回人形态仍不能改打移动或其他技能。
      if (nextForm === "human") {
        if (u.wolfExtraUsed && !s.turnActionUsed && s.turnActorUid === u.uid) {
          s.turnActionUsed = true;
          s.turnActionsLeft = 0;
          s.turnActorUid = 0;
        }
        u.wolfActionsLeft = 0;
        u.wolfExtraUsed = false;
      } else {
        u.wolfExtraUsed = false;
        if (fromHumanChain) u.wolfActionsLeft = 0;
      }
      if (nextForm === "wolf" && !fromHumanChain && !s.turnActionUsed && (u.wolfActionsLeft || 0) === 0 && u.wolfShiftGrantTurn !== s.turnSerial) {
        u.wolfActionsLeft = 2;
        u.wolfShiftGrantTurn = s.turnSerial;
      }
      slog(s, "🌙 " + uname(s, u) + " 转换为" + (nextForm === "wolf" ? "【狼形态】" : "【人形态】"));
    } else if (sk.type === "wolfhunter") {
      if (u.wolfForm !== "wolf") return err("猎人心流（人形态）是被动技能");
      const stage = u.wolfDashStage || 0;
      const plan = wolfDashPlanForTargetS(s, u, r, c, stage);
      if (!plan) return err("猎人心流：该方向没有合法冲刺落点");
      if (stage === 0) {
        setSkillUses(s, u, idx, Math.max(0, skillUsesLeft(s, u, idx) - 1));
      }
      consumedHere = true;
      if (stage === 1) {
        const seen = new Set();
        const anchorUid = u.wolfDashAnchor ? u.wolfDashAnchor.uid : null;
        let hitCount = 0;
        for (const [rr, cc] of plan.path) {
          const v = unitAtS(s, rr, cc);
          if (!v || v === u || v.player === player || seen.has(v.uid)) continue;
          if (anchorUid != null && v.uid === anchorUid) continue; // 当踏板的敌人不受第二段伤害
          seen.add(v.uid);
          applyDamage(s, v, 1, u);
          hitCount++;
        }
        slog(s, "🐺 猎人心流第二段沿敌人十字架冲刺，命中 " + hitCount + " 名敌人，各造成 1 点伤害；作为踏板的敌人不受伤害");
      } else if (plan.hit) {
        applyDamage(s, plan.hit.unit, 1, u);
        slog(s, "🐺 猎人心流第一段命中 " + uname(s, plan.hit.unit) + "，造成 1 点伤害");
      }
      const old = findPos(s, u);
      if (old && (old.r !== plan.dest.r || old.c !== plan.dest.c)) {
        s.board[old.r][old.c] = null;
        s.board[plan.dest.r][plan.dest.c] = u;
      }
      if (stage === 0 && plan.hit) {
        u.wolfDashStage = 1;
        u.wolfDashAnchor = { r: plan.hit.r, c: plan.hit.c, uid: plan.hit.unit ? plan.hit.unit.uid : null };
        slog(s, "🐺 以命中的敌人为中心，请选择十字架第二段冲刺方向", { only: player });
        if (checkVictory(s)) return { ok: true, state: s };
        return { ok: true, state: s };
      }
      u.wolfDashStage = 0;
      u.wolfDashAnchor = null;
      slog(s, "🐺 猎人心流冲刺结束");
    } else if (sk.type === "wolffullmoon") {
      if (u.wolfForm === "wolf") return err("满月（狼形态）是被动技能");
      let hit = 0;
      const seen = new Set();
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const t = unitAtS(s, from.r + dr, from.c + dc);
        if (t && t.player !== player && !seen.has(t.uid)) {
          seen.add(t.uid);
          applyDamage(s, t, 1, u);
          hit++;
        }
      }
      slog(s, "🌕 " + uname(s, u) + " 释放【满月】，九宫格命中 " + hit + " 名敌人");
    } else if (sk.type === "fiveelements") {
      const element = action.element;
      if (!ELEMENT_KEYS.includes(element)) return err("五元：未知元素");
      if ((u.elementsUsed || []).includes(element)) return err("五元：该元素本局已经使用过");
      const eerr = applyElementEffectS(s, u, element, r, c, sk);
      if (eerr) return err(eerr);
      u.elementsUsed = u.elementsUsed || [];
      u.elementsUsed.push(element);
      slog(s, "🔮 " + uname(s, u) + " 选择【" + ELEMENT_NAMES[element] + "】");
    } else if (sk.type === "damage_single") {
      if (!isUnit(t) || t.player === player || dist > sk.range) return err("技能目标不合法");
      applyDamage(s, t, sk.damage + av, u);
    } else if (sk.type === "freeze") {
      if (!isUnit(t) || t.player === player || dist > sk.range) return err("技能目标不合法");
      applyDamage(s, t, sk.damage + av, u);
      // 孤胆侠·霸体 / 水之庇护：抵抗冰封（伤害仍已正常结算）
      if (findPos(s, t) && !isWaterGuardedS(t) && !hasSuperArmor(s, t)) t.frozen = Math.max(t.frozen, sk.freeze || 1);
    } else if (sk.type === "heal") {
      const inRange = sk.range === "thunder" ? inThunderRangeS(r, c, from.r, from.c) : dist <= sk.range;
      if (!isUnit(t) || t.player !== player || !inRange || t.hp >= t.maxHp) return err("治疗目标不合法");
      t.hp += Math.max(0, Math.min(sk.heal, t.maxHp - t.hp));
    } else if (sk.type === "holyguard") {
      if (!inThunderRangeS(r, c, from.r, from.c)) return err("神圣加护：请选择雷电之主范围内的位置");
      if ((s.holyDomains || []).some((d) => d.owner === player)) return err("神圣加护：当前领域尚未结束");
      addHolyDomainS(s, u, { r, c });
    } else if (sk.type === "warhammer") {
      if (!inThunderRangeS(r, c, from.r, from.c)) return err("战争之锤：落点不在范围内");
      if (findHammerS(s, u.uid)) return err("战争之锤：场上已有未回收的锤子");
      const landing = inB(r, c) ? s.board[r][c] : null;
      let pushed = null;
      if (landing) {
        if (!isUnit(landing) || landing.player === player || isTitanS(landing)) return err("战争之锤：落点被实体或友军占据");
        pushed = pushUnitToAdjacentS(s, landing);
        if (!pushed) return err("战争之锤：无法挤开落点上的敌人");
        slog(s, "🔨 战争之锤挤开 " + uname(s, landing) + " 到 (" + (pushed.r + 1) + "," + (pushed.c + 1) + ")");
      }
      if (!placeHammerS(s, player, u.uid, r, c)) return err("战争之锤：无法落在该位置");
      const hitUids = new Set();
      let hit = 0;
      for (const [rr, cc] of hammerCrossCellsS(r, c)) {
        const v = unitAtS(s, rr, cc);
        if (!v || v.player === player || hitUids.has(v.uid)) continue;
        hitUids.add(v.uid);
        applyDamage(s, v, sk.damage || 1, u);
        hit++;
      }
      slog(s, "🔨 " + uname(s, u) + " 将战争之锤投掷到 (" + (r + 1) + "," + (c + 1) + ")，十字范围命中 " + hit + " 名敌人");
    } else if (sk.type === "titan") {
      if (isTitanS(u)) return err("泰坦之力已经生效");
      const anchor = titanAnchorForClickS(s, u, r, c);
      if (!anchor) return err("泰坦之力：请选择包含山丘之王的合法 2×2 区域");
      pickupHammerAtS(s, u, titanPlacementCellsS(anchor));
      u.size = 2;
      u.titanTurns = sk.duration || 4;
      placeTitanFootprintS(s, u, anchor.r, anchor.c);
      slog(s, "🗿 " + uname(s, u) + " 释放【泰坦之力】，选择占据以 (" + (anchor.r + 1) + "," + (anchor.c + 1) + ") 为左上角的 2×2 区域，持续 " + u.titanTurns + " 回合");
    } else if (sk.type === "guardianmark") {
      if (!inThunderRangeS(r, c, from.r, from.c)) return err("舍身守护：目标不在范围内");
      if (!isUnit(t) || isMirrorS(t) || t.player !== player) return err("舍身守护：目标必须是己方存活英雄（可选中自己）");
      t.guardMark = { guardianUid: u.uid, guardianPlayer: player, untilTurn: (s.turnSerial || 0) + 1, self: t === u };
      slog(s, "🛡 " + uname(s, u) + " 对 " + uname(s, t) + " 施加【守护标记】（持续一个完整回合）");
    } else if (sk.type === "destinybond") {
      if (!isUnit(t) || isMirrorS(t) || t.player !== player || t === u) return err("命运羁绊：目标必须是其他己方存活英雄");
      if (u.bondTargetUid != null) return err("命运羁绊：当前已经有一条未解除的羁绊");
      if (t.bondGuardianUid != null) return err("命运羁绊：目标已经处于另一条命运羁绊中");
      u.bondTargetUid = t.uid;
      t.bondGuardianUid = u.uid;
      t.shield = (t.shield || 0) + (sk.shield || 2);
      slog(s, "💫 " + uname(s, u) + " 与 " + uname(s, t) + " 建立【命运羁绊】，目标获得 2 点护盾");
    } else if (sk.type === "soulbrand") {
      if (!inThunderRangeS(r, c, from.r, from.c)) return err("灵魂烙印：目标不在范围内");
      if (!isUnit(t) || t.player === player || isMirrorS(t) || hiddenFromS(t, player)) return err("灵魂烙印：请选择可见的敌方英雄");
      if (isWaterGuardedS(t)) return err("水之庇护：目标免疫灵魂烙印");
      t.statuses = t.statuses || {};
      t.statuses.soulMark = { kind: "soulMark", label: "灵魂烙印", turns: 2, ownerUid: u.uid, ownerPlayer: player };
      slog(s, "🔗 " + uname(s, u) + " 对 " + uname(s, t) + " 施加【灵魂烙印】（2 回合，攻击 -0.5）");
    } else if (sk.type === "soulclear") {
      if (!isUnit(t) || t.player === player || isMirrorS(t) || !(t.soulDebt > 0)) return err("灵魂清算：目标没有灵魂债务");
      const debt = anchorLossS(s, t, Math.min(3, t.soulDebt || 0));
      const actual = Math.min(debt, Math.max(0, t.hp));
      t.soulDebt = 0;
      cardsS(s).record(t,debt,u);
      t.hp = Math.max(0, t.hp - debt);
      zhouShare(zhouS(s),t,actual);
      if (t.hp > 0) checkDragonAwakeningS(s, t);
      slog(s, "⛓ 灵魂清算：" + uname(s, u) + " 对 " + uname(s, t) + " 造成 " + actual + " 点真实伤害，灵魂债务归零");
      if (actual > 0) {
        const beforeHeal = u.hp;
        u.hp = Math.min(u.maxHp, u.hp + actual * 0.5);
        slog(s, "💜 灵魂清算回复：" + uname(s, u) + " 恢复 " + (u.hp - beforeHeal) + " 点生命");
        if (s.stats) s.stats.damage[player] = (s.stats.damage[player] || 0) + actual;
      }
      if (t.hp <= 0) handleUnitDeathS(s, t, u, { r, c });
    } else if (sk.type === "damage_adjacent_all") {
      let any = false;
      for (const [dr, dc] of DIRS) {
        const e = unitAtS(s, from.r + dr, from.c + dc);
        if (isUnit(e) && e.player !== player) { applyDamage(s, e, sk.damage + av, u); any = true; }
      }
      if (!any) return err("相邻没有敌人");
    } else if (sk.type === "damage_line") {
      // 游侠：前后左右 4 格 + 自身九宫格内指定敌人；无视中间阻挡
      if (!isUnit(t) || t.player === player) return err("射击目标必须是敌方英雄");
      const rdr = r - from.r, rdc = c - from.c;
      const inNine = Math.abs(rdr) <= 1 && Math.abs(rdc) <= 1 && !(rdr === 0 && rdc === 0);
      const inLine = (rdr === 0 || rdc === 0) && !(rdr === 0 && rdc === 0) && (Math.abs(rdr) + Math.abs(rdc)) <= sk.range;
      if (!inNine && !inLine) return err("射击目标必须在正前/后/左/右 4 格或自身九宫格内");
      applyDamage(s, t, sk.damage + av, u);
    } else if (sk.type === "skyarrow") {
      // 天穹射手·穿云箭：选择直线方向，命中路径第一个英雄；石柱/友军/边界阻断
      if (!inB(r, c)) return err("穿云箭：请选择棋盘内的直线方向");
      const dr = Math.sign(r - from.r), dc = Math.sign(c - from.c);
      if ((!dr && !dc) || (dr !== 0 && dc !== 0)) return err("穿云箭：请选择上/下/左/右一个直线方向");
      const plan = skyarrowPlanS(s, u, from.r, from.c, dr, dc);
      if (!plan) return err("穿云箭：该方向无法射击");
      slog(s, "🏹 " + uname(s, u) + " 向【" + (FACE_NAME_S[[dr, dc].join(",")] || "前方") + "】射出穿云箭");
      if (plan.hit && findPos(s, plan.hit)) {
        applyDamage(s, plan.hit, sk.damage + av, u);
        slog(s, "☄ 穿云箭命中 " + uname(s, plan.hit) + "，造成 " + (sk.damage + av) + " 点伤害");
      } else if (plan.blocked === "ally") {
        slog(s, "🛡 穿云箭被友军挡住，友军不会受伤");
      } else if (plan.blocked === "pillar") {
        slog(s, "🧱 穿云箭命中石柱后停止");
      } else {
        slog(s, "穿云箭飞出棋盘边界，未命中敌人");
      }
    } else if (sk.type === "meteor") {
      // 天穹射手·天罚：全棋盘落点，延迟 2 个完整对手回合后 3×3 结算
      if (!inB(r, c)) return err("天罚：请选择棋盘内的合法落点");
      const m = addMeteorS(s, u, r, c, sk);
      slog(s, "☄ " + uname(s, u) + " 发动【天罚】，在 (" + (r + 1) + "," + (c + 1) + ") 标记 3×3 陨星区域；" + m.turns + " 个完整对手回合后坠落");
    } else if (sk.type === "soulrevive") {
      // 亡灵之主·亡语：原地复活己方阵亡英雄至 2 血
      const rec = s.graveyard.find((g) => {
        if (g.player !== player) return false;
        const cell = reviveCellForS(s, g);
        return cell && cell.r === r && cell.c === c;
      });
      if (!rec) return err("亡语：该位置没有可复活的己方阵亡英雄");
      if (!inB(r, c) || s.board[r][c]) return err("亡语：复活位置已被占用");
      reviveAllyFromGraveS(s, rec, r, c, 2);
    } else if (sk.type === "undeadarmy") {
      // 亡灵之主·亡灵军团：所有有效十字架一次性转化为己方小亡灵
      if (!s.crosses || !s.crosses.length) return err("亡灵军团：场上没有死亡十字架");
      const list = s.crosses.slice();
      const reserved = new Set();
      let spawned = 0;
      for (const cr of list) {
        const cell = undeadSpawnCellS(s, cr, reserved);
        if (!cell) continue;
        const m = {
          uid: s.unitSeq++, heroId: "minion", isMinion: true, player,
          hp: 2, maxHp: 2, shield: 0, shieldLayers: [], frozen: 0, swords: 0, statuses: {},
          usesLeft: 0, usesArr: [], facing: player === 1 ? [0, 1] : [0, -1],
          lockUsed: false, guixiongUsed: false, sdStage: 0, dragonMoves: 0, empowerTurns: 0, chaseStage: 0,
          chaseMark: 0, wxtStage: 0, stealth: null, ravenBuff: false, ravenDouble: false, ravenDoubleUsed: false,
          metalBuff: false, metalTide: 0, meditate: null, rbStage: 0, rbBlade: null, rbDir: null, crowForm: null,
          copiedSkill: null, copiedUses: 0, copiedFrom: null,
        };
        s.board[cell.r][cell.c] = m;
        reserved.add(cell.r + "_" + cell.c);
        s.crosses = s.crosses.filter((x) => x.id !== cr.id);
        spawned++;
      }
      slog(s, "💀 " + uname(s, u) + " 释放【亡灵军团】：" + spawned + " 个死亡十字架转化为小亡灵");
    } else if (sk.type === "mirrorclone") {
      // 镜影·镜像分身：雷霆万钧同范围空格召唤永久镜像，可选与镜像换位
      const valid = mirrorSummonCellsS(s, u, from.r, from.c).some(([rr, cc]) => rr === r && cc === c);
      if (!valid) return err("镜像分身：请选择雷霆万钧同范围内的合法空格");
      const m = { mirror: true, uid: s.unitSeq++, player, heroId: "mirror", hp: 1, maxHp: 1 };
      if (action.swap) {
        s.board[r][c] = u;
        s.board[from.r][from.c] = m;
        slog(s, "🪞 " + uname(s, u) + " 在 (" + (r + 1) + "," + (c + 1) + ") 召唤镜像并交换位置", { only: player });
      } else {
        s.board[r][c] = m;
        slog(s, "🪞 " + uname(s, u) + " 在 (" + (r + 1) + "," + (c + 1) + ") 召唤镜像", { only: player });
      }
    } else if (sk.type === "mirrorshift") {
      // 镜影·镜面折射：与任意己方镜像交换位置
      if (!isMirrorS(t) || t.player !== player) return err("镜面折射：请选择一个己方镜像");
      s.board[from.r][from.c] = t;
      s.board[r][c] = u;
      slog(s, "🪞 " + uname(s, u) + " 与镜像交换位置：(" + (from.r + 1) + "," + (from.c + 1) + ") ↔ (" + (r + 1) + "," + (c + 1) + ")", { only: player });
    } else if (sk.type === "steal") {
      // 窃神·窃取权柄：复制目标一个主动/被动技能，独立次数
      if (!isUnit(t) || isMirrorS(t) || t.player === player || hiddenFromS(t, player)) return err("窃取权柄：请选择一名可见的敌方英雄");
      const choices = copyableSkillsS(t);
      const ci = action.copyIdx == null ? -1 : (action.copyIdx | 0);
      if (ci < 0 || ci >= choices.length) return err("窃取权柄：请选择一个可复制的技能");
      const chosen = JSON.parse(JSON.stringify(choices[ci]));
      if (!chosen.type) chosen.type = "passive";
      u.copiedSkill = chosen;
      u.copiedUses = chosen.uses == null ? 9999 : chosen.uses;
      u.copiedFrom = {
        uid: t.uid, player: t.player, heroId: t.heroId,
        name: (heroDef(t.heroId) || {}).name || t.heroId,
        skillName: chosen.name,
        passive: chosen.type === "passive",
      };
      slog(s, "👑 " + uname(s, u) + " 释放【窃取权柄】，从 " + uname(s, t) + " 复制了【" + chosen.name + "】" +
        (chosen.type === "passive" ? "（被动）" : "（主动）") + "；双方次数独立，原英雄不受影响");
    } else if (sk.type === "soulsteal") {
      // 窃神·窃魂：全体敌人定身 + 沉默 1 个完整敌方行动回合
      const foes = unitsOf(s, player === 1 ? 2 : 1).filter((v) => v && !v.sword);
      if (!foes.length) return err("窃魂：场上没有敌方英雄");
      let rootCount = 0, silenceCount = 0;
      for (const v of foes) {
        if (!findPos(s, v)) continue;
        const r1 = applyNegativeStatus(s, v, "root", { turns: 1, label: "窃魂·定身", ignoreSuperArmor: true, silent: true });
        const r2 = applyNegativeStatus(s, v, "silence", { turns: 1, label: "窃魂·沉默", ignoreSuperArmor: true, silent: true });
        if (r1.applied) rootCount++;
        if (r2.applied) silenceCount++;
      }
      slog(s, "👑 " + uname(s, u) + " 释放【窃魂】：黑金封印扩散，对全体敌人施加定身与沉默，持续 1 个完整敌方回合");
      slog(s, "🔒 窃魂结算：定身 " + rootCount + " 名、沉默 " + silenceCount + " 名敌人");
    } else if (sk.type === "shield_self") {
      u.shield += sk.shield;
    } else if (sk.type === "blink") {
      if (!inB(r, c) || s.board[r][c] || dist > sk.range || dist === 0) return err("瞬移目标不合法");
      s.board[r][c] = u; s.board[from.r][from.c] = null;
    } else if (sk.type === "crosstep") {
      if (!inB(r, c) || dist !== 1 || s.board[r][c]) return err("狂徒：只能沿上下左右位移到相邻空格");
      s.board[r][c] = u;
      s.board[from.r][from.c] = null;
      setFaceS(u, r - from.r, c - from.c);
      slog(s, "🪓 " + uname(s, u) + " 发动【狂徒】，十字位移到 (" + (r + 1) + "," + (c + 1) + ")");
    } else if (sk.type === "riftslash") {
      if (timeAnchorForS(s, u)) return err("裂空斩：当前已有时空锚点，必须等待它回归");
      const rp = action.reposition || {};
      const lr = rp.r, lc = rp.c;
      const stay = lr === from.r && lc === from.c;
      if (!Number.isInteger(lr) || !Number.isInteger(lc)) return err("裂空斩：请选择落点");
      if (isRooted(u) && !stay) return err("定身时只能原地释放裂空斩");
      if (!inB(lr, lc) || (!stay && s.board[lr][lc]) || Math.abs(lr - from.r) > 1 || Math.abs(lc - from.c) > 1 || (stay && s.board[lr][lc] !== u)) {
        return err("裂空斩：请选择锚点九宫格内的合法落点（可原地劈）");
      }
      if (!isUnit(t) || t.player === player || isMirrorS(t) || hiddenFromS(t, player) || Math.abs(r - lr) + Math.abs(c - lc) !== 1) {
        return err("裂空斩：请选择落点旁的一名敌方英雄");
      }
      addTimeAnchorS(s, u, "rift", from.r, from.c);
      if (!stay) {
        s.board[lr][lc] = u;
        s.board[from.r][from.c] = null;
      }
      // 先挂时停再结算伤害，保证受伤触发的被动反击进入延迟队列。
      if (findPos(s, t)) applyTimeStopS(s, t, u, sk.name);
      applyDamage(s, t, sk.damage == null ? 1.5 : sk.damage, u);
      slog(s, "🌌 " + uname(s, u) + " 发动【裂空斩】，" + (stay ? "原地劈击" : "位移到 (" + (lr + 1) + "," + (lc + 1) + ")") + " 并斩击 " + uname(s, t));
    } else if (sk.type === "voidstep") {
      if (timeAnchorForS(s, u)) return err("破空：当前已有时空锚点，必须等待它回归");
      if (!inB(r, c) || (r === from.r && c === from.c) || s.board[r][c]) return err("破空：请选择棋盘内未被占据的合法空格");
      addTimeAnchorS(s, u, "void", from.r, from.c);
      s.board[r][c] = u;
      s.board[from.r][from.c] = null;
      slog(s, "🌌 " + uname(s, u) + " 发动【破空】，穿梭到 (" + (r + 1) + "," + (c + 1) + ")");
    } else if (sk.type === "dash") {
      const opt = DIRS.map(([dr, dc]) => computeDash(s, u, from.r, from.c, dr, dc, 3))
                      .find((o) => {
                        const target = o.dest || o.hits[0];
                        return target && target.r === r && target.c === c;
                      });
      if (!opt) return err("突进方向不合法");
      for (const h of opt.hits) {
        const e = unitAtS(s, h.r, h.c);
        if (isUnit(e) && e.player !== player) applyDamage(s, e, sk.damage + av, u);
      }
      if (opt.dest) {
        const d = Math.abs(opt.dest.r - from.r) + Math.abs(opt.dest.c - from.c);
        for (let k = 1; k <= d; k++) {
          const rr = from.r + opt.dir[0] * k, cc = from.c + opt.dir[1] * k;
          if (isSword(s.board[rr][cc])) { u.swords = (u.swords || 0) + 1; s.board[rr][cc] = null; }
        }
        s.board[opt.dest.r][opt.dest.c] = u; s.board[from.r][from.c] = null;
      }
    } else if (sk.type === "duanlang") {
      const stay = r === from.r && c === from.c;
      if (!inB(r, c)) return err("断浪落点不合法");
      if (!stay && dist !== 1) return err("断浪只能原地劈砍或前进一格");
      if (!stay && t) return err("目标格被占用");
      if (!stay) { s.board[r][c] = u; s.board[from.r][from.c] = null; }
      const dseen = new Set();
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const e = inB(r + dr, c + dc) ? unitAtS(s, r + dr, c + dc) : null;
        if (e && e !== u && e.player !== player && !dseen.has(e.uid)) {
          dseen.add(e.uid);
          applyDamage(s, e, sk.damage + av, u);
        }
      }
      slog(s, "🌊 " + uname(s, u) + " 释放【断浪】，" + (stay ? "原地劈砍" : "前进到 (" + (r + 1) + "," + (c + 1) + ")") + "，九宫格横扫");
    } else if (sk.type === "shuidiao") {
      const findOpt = (steps, base) => DIRS.map(([dr, dc]) => computeDash(s, u, base.r, base.c, dr, dc, steps))
        .find((o) => (o.dest && o.dest.r === r && o.dest.c === c) || (o.hits[0] && o.hits[0].r === r && o.hits[0].c === c));
      if ((u.sdStage || 0) === 1) {
        const opt = findOpt(2, { r: from.r, c: from.c });
        if (!opt) return err("突进方向不合法");
        let grabbed = null;
        for (const h of opt.hits) { const e = unitAtS(s, h.r, h.c); if (isUnit(e) && e.player !== player) { grabbed = e; break; } }
        if (opt.dest) { s.board[opt.dest.r][opt.dest.c] = u; s.board[from.r][from.c] = null; }
        if (grabbed) applyNegativeStatus(s, grabbed, "grab", { damage: 0, turns: 1, endDamage: sk.grabDamage || 2, source: "水调歌头" });
        u.sdStage = 0;
      } else {
        const rp = action.reposition && action.reposition.r != null ? action.reposition : { r: from.r, c: from.c };
        if (Math.abs(rp.r - from.r) > 1 || Math.abs(rp.c - from.c) > 1 || !inB(rp.r, rp.c)) return err("位移落点不合法");
        if (!(rp.r === from.r && rp.c === from.c) && s.board[rp.r][rp.c]) return err("位移落点被占用");
        if (!(rp.r === from.r && rp.c === from.c)) { s.board[rp.r][rp.c] = u; s.board[from.r][from.c] = null; }
        const opt = findOpt(3, rp);
        if (!opt) return err("突进方向不合法");
        for (const h of opt.hits) { const e = unitAtS(s, h.r, h.c); if (isUnit(e) && e.player !== player) applyDamage(s, e, sk.damage + av, u); }
        if (opt.dest) { s.board[opt.dest.r][opt.dest.c] = u; s.board[rp.r][rp.c] = null; }
        u.sdStage = 1;
      }
    } else if (sk.type === "dragonbreath") {
      let brDir = null;
      for (const [ddr, ddc] of DIRS) {
        if (dragonBreathArea(u, from.r, from.c, ddr, ddc).some(([ar, ac]) => ar === r && ac === c)) { brDir = [ddr, ddc]; break; }
      }
      if (!brDir) return err("龙息方向不合法");
      for (const e of areaUnitsS(s, dragonBreathArea(u, from.r, from.c, brDir[0], brDir[1]))) {
        if (isUnit(e) && e.player !== player) applyDamage(s, e, sk.damage + av, u);
      }
    } else if (sk.type === "thunder") {
      const inRange = (Math.abs(r - from.r) <= 1 && Math.abs(c - from.c) <= 1 && !(r === from.r && c === from.c)) ||
        (Math.abs(r - from.r) + Math.abs(c - from.c) === 2 && (r === from.r || c === from.c));
      if (!inRange || !inB(r, c)) return err("雷霆万钧目标不合法");
      if (t && (!isUnit(t) || t.player === player)) return err("目标格不可选");
      if (t && !t.sword && t.player !== player) {
        applyDamage(s, t, sk.damage + av, u);
        if (findPos(s, t)) randomKnockback(s, t); // 未阵亡才击退
      }
      if (!s.board[r][c]) { s.board[r][c] = u; s.board[from.r][from.c] = null; } // 目标格空出则位移进去
      if ((u.empowerTurns || 0) <= 0) {
        u.empowerTurns = sk.empowerTurns || 3;
        u.shield += sk.empowerShield || 2;
      }
    } else if (sk.type === "bloodburst") {
      // 以自身为中心九宫格内的所有敌方英雄；先扣次数再结算，确保击杀刷新不被覆盖
      consumedHere = true;
      setSkillUses(s, u, idx, Math.max(0, skillUsesLeft(s, u, idx) - 1));
      const victims = [];
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const e = unitAtS(s, r + dr, c + dc);
        if (isUnit(e) && e.player !== player && !victims.includes(e)) victims.push(e);
      }
      let totalDealt = 0;
      let kills = 0;
      for (const e of victims) {
        const aliveBefore = !!findPos(s, e);
        totalDealt += applyDamage(s, e, sk.damage + av, u); // 返回值=实际扣掉的生命
        if (aliveBefore && !findPos(s, e)) kills++;
      }
      if (totalDealt > 0) u.hp += totalDealt; // 吸血鬼：按实际总伤害回血（不受 maxHp 限制）
      // 只有“血崩自身击杀”才刷新（普攻击杀不刷新）
      if (kills > 0 && refreshSkillOnSkillKill(s, u, idx)) {
        slog(s, "🩸 " + uname(s, u) + " 使用【" + sk.name + "】击杀 " + kills + " 名敌人，使用次数已刷新。");
      }
    } else if (sk.type === "shield_ally") {
      const ally = inB(r, c) ? s.board[r][c] : null;
      if (!isUnit(ally) || ally.player !== player) return err("目标不合法（需选择一名己方存活英雄）");
      ally.shield += sk.shield;
    } else if (sk.type === "chase") {
      if (isChase2) {
        // 第二段：客户端已选好目标(action.chaseTarget)与闪身落点(to)
        const ct = action.chaseTarget && action.chaseTarget.r != null ? action.chaseTarget : null;
        const target2 = ct && inB(ct.r, ct.c) ? unitAtS(s,ct.r,ct.c) : null;
        if (!isUnit(target2) || target2.player === player || target2.chaseMark !== u.uid) return err("追猎·第二段目标不合法（需带标记的存活敌人）");
        if (!inB(r, c) || s.board[r][c]) return err("闪身落点不合法");
        if (Math.abs(r - ct.r) + Math.abs(c - ct.c) !== 1) return err("闪身必须落在目标相邻格");
        s.board[r][c] = u;
        s.board[from.r][from.c] = null;
        applyDamage(s, target2, sk.damage + av, u); // 统一伤害结算（击杀 → 刷新追猎）
        endChase(s, u);
      } else {
        // 第一段：按方向贯穿整条直线直到边界
        const opt = DIRS.map(([dr, dc]) => computeChaseLine(s, u, from.r, from.c, dr, dc))
          .find((o) => o.path.some((p) => p[0] === r && p[1] === c));
        if (!opt) return err("追猎方向不合法");
        const hitUnits = [];
        for (const h of opt.hits) {
          const e = unitAtS(s, h.r, h.c);
          if (isUnit(e) && e.player !== player) { e.chaseMark = u.uid; hitUnits.push(e); }
        }
        // 先扣次数再结算：确保击杀刷新不被尾部扣次数覆盖
        consumedHere = true;
        setSkillUses(s, u, idx, Math.max(0, skillUsesLeft(s, u, idx) - 1));
        for (const e of hitUnits) applyDamage(s, e, sk.damage + av, u);
        u.chaseStage = 1;
      }
    } else if (sk.type === "ziwei") {
      // 范围与雷霆万钧一致；落点必须为空
      const okPos = (Math.abs(r - from.r) <= 1 && Math.abs(c - from.c) <= 1 && !(r === from.r && c === from.c)) ||
        (Math.abs(r - from.r) + Math.abs(c - from.c) === 2 && (r === from.r || c === from.c));
      if (!inB(r, c) || s.board[r][c] || !okPos) return err("紫薇神步落点不合法（需为空且在同范围格内）");
      const zBefore = box3Enemies(s, from.r, from.c, player);
      s.board[r][c] = u;
      s.board[from.r][from.c] = null;
      const zAfter = box3Enemies(s, r, c, player);
      for (const e of zBefore) { if (findPos(s, e)) applyDamage(s, e, sk.damage + av, u); }
      for (const e of zAfter) { if (findPos(s, e)) applyDamage(s, e, sk.damage + av, u); } // 重叠区域再结算一次
    } else if (sk.type === "exile") {
      const et = action.exileTarget && action.exileTarget.r != null ? action.exileTarget : null;
      const target = et && inB(et.r, et.c) ? unitAtS(s,et.r,et.c) : null;
      if (!isUnit(target) || target.player === player) return err("放逐目标不合法（需存活敌人）");
      if (isFormImmuneS(target)) return err("该目标处于无敌形态，无法放逐");
      const cn = CORNERS.find((x) => x.corner.r === r && x.corner.c === c);
      if (!cn || !cornerOk(s, cn)) return err("该墙角不可选（其四宫格内已有英雄）");
      const tp = findPos(s, target);
      if (isTitanS(target)) {
        placeTitanFootprintS(s, target, Math.min(cn.corner.r,SIZE-2), Math.min(cn.corner.c,SIZE-2));
      } else {
        s.board[cn.corner.r][cn.corner.c] = target;
        s.board[tp.r][tp.c] = null;
      }
    } else if (sk.type === "tianwei") {
      if (!inB(r, c) || s.board[r][c]) return err("天威落点必须是空格");
      s.board[r][c] = u;
      s.board[from.r][from.c] = null;
      const victims = box3Enemies(s, r, c, player).sort((x, y) => {
        const px = findPos(s, x), py = findPos(s, y);
        if (!px) return 1;
        if (!py) return -1;
        return (px.r - py.r) || (px.c - py.c);
      });
      for (const e of victims) {
        if (!findPos(s, e)) continue;
        applyDamage(s, e, sk.damage + av, u); // 每名敌人最多一次
        if (findPos(s, e)) knockOutBox3(s, e, r, c);
      }
    } else if (sk.type === "shenluo") {
      // 神罗天征：九宫格内敌人各 1 伤并击退出九宫格
      const victims = sortUnitsByPosS(s, box3Enemies(s, from.r, from.c, player));
      for (const e of victims) {
        if (!findPos(s, e)) continue;
        applyDamage(s, e, sk.damage + av, u);
        if (findPos(s, e)) knockOutBoxAwayS(s, e, from.r, from.c, from.r, from.c);
      }
    } else if (sk.type === "wxt") {
      // 万象天引：三阶段连招
      const stage = u.wxtStage || 0;
      const wt = isUnit(t) ? t : null;
      if (!wt || wt.player === player) return err("万象天引：请选择一名存活的敌方英雄");
      if (stage === 2) {
        if (Math.abs(r - from.r) + Math.abs(c - from.c) !== 1) return err("万象天引·第三段：只能选择相邻敌人");
        applyDamage(s, wt, sk.damage + av, u);
        if (findPos(s, wt)) pushAwayOneS(s, wt, from.r, from.c);
        u.wxtStage = 0; // 连招结束
      } else {
        const wd = action.wxtDir && action.wxtDir.dr != null ? action.wxtDir : null;
        if (!wd) return err("万象天引：请先选择方向");
        const dr = Number(wd.dr), dc = Number(wd.dc);
        if (!((dr === 0 && (dc === 1 || dc === -1)) || (dc === 0 && (dr === 1 || dr === -1)))) return err("万象天引：方向不合法");
        if (!wxtTargetsS(s, u, from.r, from.c, dr, dc, stage, player).some((p) => p[0] === r && p[1] === c)) return err("万象天引：目标不在该段范围内");
        const distance = stage === 0 ? 2 : 1;
        const lr = from.r + dr * distance, lc = from.c + dc * distance;
        const tp = findPos(s, wt);
        const canPull = inB(lr, lc) && (!s.board[lr][lc] || unitAtS(s, lr, lc) === wt)
          && !isFormImmuneS(wt) && !hasSuperArmor(s, wt)
          && (!isTitanS(wt) || canTitanFitS(s, wt, lr, lc, false));
        if (canPull && (tp.r !== lr || tp.c !== lc)) {
          if (isTitanS(wt)) placeTitanFootprintS(s, wt, lr, lc);
          else { s.board[lr][lc] = wt; s.board[tp.r][tp.c] = null; }
        }
        if (!canPull) slog(s, "🌀 万象天引：牵引受阻或免疫，目标停留原位，伤害仍结算");
        applyDamage(s, wt, sk.damage + av, u);
        if (stage === 1 && findPos(s, wt)) applyNegativeStatus(s, wt, "grab", { damage: 0, turns: 1, label: "万象天引·抓取" });
        u.wxtStage = stage + 1;
      }
    } else if (sk.type === "charge") {
      // 花木兰·所向披靡：只能对相邻（普攻范围）敌人释放；方向由目标位置决定
      if (!isUnit(t) || t.player === player) return err("所向披靡：请选择普通攻击范围内的敌方目标");
      const dr = r - from.r, dc = c - from.c;
      if (Math.abs(dr) + Math.abs(dc) !== 1) return err("所向披靡：只能对相邻敌人释放");
      slog(s, "🌺 " + uname(s, u) + " 发动【" + sk.name + "】，目标 " + uname(s, t));
      const cdmg = sk.damage + av;
      applyDamage(s, t, cdmg, u);
      if (findPos(s, t)) {
        const res = chargeKnockbackS(s, t, dr, dc);
        for (const pd of res.pushed) {
          const pname = uname(s, pd.unit);
          const ps = { r: pd.to.r + 1, c: pd.to.c + 1 };
          applyDamage(s, pd.unit, cdmg, u);
          slog(s, "↔ " + pname + " 被向侧方推开到 (" + ps.r + "," + ps.c + ")，受到 " + cdmg + " 点伤害");
        }
        const np = findPos(s, t);
        if (res.moved > 0 && np) slog(s, "➡ " + uname(s, t) + " 被击退 " + res.moved + " 格到 (" + (np.r + 1) + "," + (np.c + 1) + ")");
        if (res.stun && findPos(s, t)) {
          const st = applyNegativeStatus(s, t, "stun", { damage: 0, turns: 2, label: "眩晕", silent: true });
          if (st.applied) slog(s, "💫 " + uname(s, t) + " 撞上阻挡，被眩晕 2 个自身行动回合");
          else slog(s, "🛡 " + uname(s, t) + " 抵抗了眩晕");
        }
      } else {
        slog(s, "💥 " + uname(s, t) + " 被冲锋击倒，未发生击退");
      }
    } else if (sk.type === "push") {
      // 山丘之王·推山：先可十字位移 1–2 格（原地也可），再推前方 2 格内第一个敌人
      let sr = from.r, sc = from.c;
      const mv = action.moveTo;
      if (mv && mv.r != null) {
        const mdr = mv.r - from.r, mdc = mv.c - from.c;
        const mdist = Math.abs(mdr) + Math.abs(mdc);
        const stay = mdr === 0 && mdc === 0;
        if (!stay) {
          if (isRooted(u)) return err("定身状态下无法使用位移");
          if ((mdr !== 0 && mdc !== 0) || mdist !== 1) return err("推山：位移只能选择原地或上下左右 1 格");
          if (!inB(mv.r, mv.c) || s.board[mv.r][mv.c]) return err("推山：位移落点必须是空格");
          sr = mv.r; sc = mv.c;
        }
      }
      if (!isUnit(t) || t.player === player) return err("推山：请选择前方 2 格内的敌方英雄");
      const pdr = r - sr, pdc = c - sc;
      const pdist = Math.abs(pdr) + Math.abs(pdc);
      if ((pdr !== 0 && pdc !== 0) || pdist < 1 || pdist > 2) return err("推山：目标必须在正前方 1–2 格内");
      const sdr = Math.sign(pdr), sdc = Math.sign(pdc);
      const ignore = (sr !== from.r || sc !== from.c) ? { r: from.r, c: from.c } : null;
      const pinfo = pushDirInfoS(s, u, sr, sc, sdr, sdc, ignore);
      if (!pinfo || pinfo.unit !== t) return err("推山：只能推击正前方 2 格内的第一个敌人（友军或障碍会阻挡）");
      if (sr !== from.r || sc !== from.c) {
        s.board[sr][sc] = u;
        s.board[from.r][from.c] = null;
        slog(s, "⛰ " + uname(s, u) + " 踏步到 (" + (sr + 1) + "," + (sc + 1) + ")");
      }
      const dirTxt = sdr === -1 ? "上" : sdr === 1 ? "下" : sdc === -1 ? "左" : "右";
      slog(s, "⛰ " + uname(s, u) + " 发动【" + sk.name + "】，向" + dirTxt + "推击 " + uname(s, t));
      applyDamage(s, t, sk.damage + av, u);
      if (!findPos(s, t)) {
        slog(s, "💥 " + uname(s, t) + " 被推山击倒，未发生推动与石柱");
      } else {
        const moved = pushUnitForwardS(s, t, sdr, sdc, Math.max(0, 2 - pinfo.dist));
        const np = findPos(s, t);
        if (moved > 0 && np) slog(s, "➡ " + uname(s, t) + " 被推击到 (" + (np.r + 1) + "," + (np.c + 1) + ")，距山丘之王 2 格");
        else if (pinfo.dist === 2) slog(s, "⛰ " + uname(s, t) + " 已在正前方第二格，未再推动");
        else slog(s, "⛰ " + uname(s, t) + " 前方受阻，停留在原地");
        if (np) {
          const made = createPillarsAroundS(s, np.r, np.c, player);
          for (const sq of made.squeezed) {
            slog(s, "↔ 石柱将 " + uname(s, sq.unit) + " 挤开到 (" + (sq.to.r + 1) + "," + (sq.to.c + 1) + ")");
          }
          if (made.cells.length) slog(s, "🪨 石柱升起，封锁了 " + uname(s, t) + " 四周（" + made.cells.length + " 根）");
        }
      }
    } else if (sk.type === "metalpierce") {
      // 金元素·金属穿刺：正前方 1–2 格所有可命中敌人各 1 伤；先付 1 HP
      const pdr = r - from.r, pdc = c - from.c;
      if (Math.abs(pdr) + Math.abs(pdc) !== 1) return err("金属穿刺：请点击上下左右选择一个方向");
      const targets = metalPierceInfoS(s, u, from.r, from.c, pdr, pdc);
      if (!targets.length) return err("金属穿刺：该方向没有可命中的敌人");
      slog(s, "⚙ " + uname(s, u) + " 发动【金属穿刺】！");
      if (!payHpCostS(s, u, sk.costHp || 1, "金属穿刺")) {
        slog(s, "💥 金元素因生命代价倒下，金属穿刺中止，未造成伤害");
      } else {
        let hit = 0;
        for (const e of targets) {
          if (!findPos(s, e)) continue;
          applyDamage(s, e, sk.damage + av, u);
          hit++;
        }
        slog(s, "⚙ 金属穿刺命中 " + hit + " 名敌方英雄，各造成 " + sk.damage + " 点伤害");
      }
    } else if (sk.type === "metalarmor") {
      slog(s, "⚙ " + uname(s, u) + " 发动【金属装甲】！");
      if (!payHpCostS(s, u, sk.costHp || 1, "金属装甲")) {
        slog(s, "💥 金元素因生命代价倒下，金属装甲中止，未获得强化");
      } else {
        u.metalBuff = true;
        slog(s, "🛡 金元素的下一次普通攻击已强化");
      }
    } else if (sk.type === "metaltide") {
      u.metalTide = 3;
      slog(s, "🛡 " + uname(s, u) + " 发动【金属狂潮】：本回合及之后两个自身行动回合，受到的伤害减半");
    } else if (sk.type === "meditate") {
      // 金蝉·禅坐：每局一次、免费，持续 3 个自身行动回合
      if (u.meditate) return err("金蝉已在禅坐中，无法重复开启");
      u.meditate = { turns: 3, dealt: 0, healed: 0, castTurn: s.turnSerial || 0 };
      slog(s, "🪷 " + uname(s, u) + " 进入【禅坐】：持续 3 个自身行动回合，期间无敌、无法行动");
    } else if (sk.type === "divinepalm") {
      // 金蝉·神掌：相邻敌人 1 伤 + 击退最多 3 格
      if (!isUnit(t) || t.player === player) return err("神掌：请选择相邻的敌方英雄");
      if (Math.abs(r - from.r) + Math.abs(c - from.c) !== 1) return err("神掌：只能对相邻敌人发动");
      const ddr = r - from.r, ddc = c - from.c;
      slog(s, "🖐 " + uname(s, u) + " 发动【神掌】，击向 " + uname(s, t));
      applyDamage(s, t, sk.damage + av, u);
      if (!findPos(s, t)) {
        slog(s, "💥 " + uname(s, t) + " 被神掌击倒，未发生击退");
      } else {
        const moved = pushUnitForwardS(s, t, ddr, ddc, sk.push || 3);
        const np = findPos(s, t);
        if (moved > 0 && np) slog(s, "➡ " + uname(s, t) + " 被击退 " + moved + " 格到 (" + (np.r + 1) + "," + (np.c + 1) + ")");
        else if (isFormImmuneS(t)) slog(s, "🛡 " + uname(s, t) + " 处于无敌形态，未被击退");
        else slog(s, "🖐 " + uname(s, t) + " 前方受阻，未被击退");
      }
    } else if (sk.type === "raikiri") {
      // 鹰佐·雷劈：选择方向，攻击正前方两格（英雄 / 石柱 / 剑刃阻挡后方）
      const rdr = r - from.r, rdc = c - from.c;
      if (!DIRS.some(([ddr, ddc]) => ddr === rdr && ddc === rdc)) return err("雷劈：请选择上/下/左/右一个方向");
      const info = raikiriDirInfoS(s, u, from.r, from.c, rdr, rdc);
      if (!info) return err("雷劈：该方向没有可命中的敌人");
      setFaceS(u, rdr, rdc);
      slog(s, "⚡ " + uname(s, u) + " 发动【雷劈】，朝向【" + faceNameS(u) + "】");
      for (const hit of info.hits) {
        const v = unitAtS(s, hit.r, hit.c);
        if (!isUnit(v) || v.player === player) continue;
        const nominal = hit.dmg + av;
        applyDamage(s, v, nominal, u);
        slog(s, "⚡ 雷劈·" + (hit.dmg === 1 ? "第一格" : "第二格") + "：" + uname(s, v) + " 受到 " + nominal + " 点雷电伤害");
      }
    } else if (sk.type === "thunderblade") {
      const stage = u.rbStage || 0;
      // 幂等 / 防重复请求：客户端必须携带它认为的当前阶段，服务器阶段已变化则拒绝
      if (action.rbStage == null) return err("雷鸣刀：缺少阶段确认");
      if ((action.rbStage | 0) !== stage) return err("雷鸣刀阶段已变化，请以最新状态为准");
      if (stage === 0) {
        // 第一段：原地释放，或十字位移 1 格 + 对相邻敌人 2 点雷斩
        const mv = action.moveTo || {};
        const mr = mv.r != null ? mv.r : from.r;
        const mc = mv.c != null ? mv.c : from.c;
        const stay = mr === from.r && mc === from.c;
        const mdr = mr - from.r;
        const mdc = mc - from.c;
        if (!stay) {
          if ((mdr !== 0 && mdc !== 0) || Math.abs(mdr) + Math.abs(mdc) !== 1) return err("雷鸣刀·第一段：可以选择原地释放，或向十字方向移动 1 格");
          if (!inB(mr, mc) || s.board[mr][mc]) return err("雷鸣刀·第一段：位移落点必须是空格");
        }
        if (!isUnit(t) || t.player === player || hiddenFromS(t, player)) return err("雷鸣刀·第一段：请选择释放后相邻的敌方英雄");
        if (Math.abs(r - mr) + Math.abs(c - mc) !== 1) return err("雷鸣刀·第一段：攻击目标必须与释放后位置相邻");
        if (!stay) {
          s.board[mr][mc] = u;
          s.board[from.r][from.c] = null;
          setFaceS(u, mdr, mdc);
          u.rbDir = [mdr, mdc];
        } else {
          const fd = faceDirS(u);
          u.rbDir = [fd[0], fd[1]];
        }
        u.rbStage = 1;
        slog(s, stay
          ? "⚡ " + uname(s, u) + " 发动【雷鸣刀·第一段·原地雷斩】，留在 (" + (mr + 1) + "," + (mc + 1) + ")，朝向【" + faceNameS(u) + "】"
          : "⚡ " + uname(s, u) + " 发动【雷鸣刀·第一段·十字突进·雷斩】，位移到 (" + (mr + 1) + "," + (mc + 1) + ")");
        applyDamage(s, t, sk.damage + av, u);
        slog(s, "🗡 雷斩：" + uname(s, t) + " 受到 " + (sk.damage + av) + " 点伤害；第二段已就绪（可跨回合）");
      } else if (stage === 1) {
        // 第二段：普攻范围相邻一格插刀 → 反方向后撤一格 → 对刀的位置吐火
        const dr = r - from.r, dc = c - from.c;
        if (!DIRS.some(([a1, b1]) => a1 === dr && b1 === dc)) return err("雷鸣刀·第二段：请选择上/下/左/右插刀位置");
        const br = r, bc = c;
        const bcell = s.board[br][bc];
        if (!inB(br, bc) || isPillar(bcell) || isSword(bcell)) return err("雷鸣刀·第二段：插刀位置不能是石柱/剑刃/棋盘外");
        u.rbBlade = { r: br, c: bc };
        setFaceS(u, dr, dc);
        u.rbDir = [dr, dc];
        u.rbStage = 2;
        slog(s, "🔪 " + uname(s, u) + " 在普攻范围内的 (" + (br + 1) + "," + (bc + 1) + ") 插下【雷刀】（不占格）");
        const sr = from.r - dr, sc = from.c - dc;
        let backstep = false;
        if (inB(sr, sc) && !s.board[sr][sc]) {
          s.board[sr][sc] = u;
          s.board[from.r][from.c] = null;
          backstep = true;
        }
        slog(s, backstep ? "💨 鹰佐向反方向后撤一格到 (" + (sr + 1) + "," + (sc + 1) + ")" : "💨 后撤方向被阻挡，鹰佐留在原地");
        const ft = unitAtS(s, br, bc);
        if (isUnit(ft) && ft.player !== player) {
          applyDamage(s, ft, (sk.fire || 1) + av, u);
          slog(s, "🔥 鹰佐对雷刀所在格吐火：" + uname(s, ft) + " 受到 " + ((sk.fire || 1) + av) + " 点火焰伤害");
        } else {
          slog(s, "🔥 吐火：雷刀所在格没有敌方英雄，未造成伤害");
        }
        slog(s, "🔪 雷鸣刀·第二段完成，第三段已就绪（可跨回合）");
      } else if (stage === 2) {
        // 第三段：九宫格位移 + 与雷刀直线雷击
        const tdr = r - from.r, tdc = c - from.c;
        if (!inB(r, c) || s.board[r][c] || Math.abs(tdr) > 1 || Math.abs(tdc) > 1 || (tdr === 0 && tdc === 0)) return err("雷鸣刀·第三段：请选择九宫格内的其他合法空格");
        const blade = u.rbBlade ? { r: u.rbBlade.r, c: u.rbBlade.c } : null;
        s.board[r][c] = u;
        s.board[from.r][from.c] = null;
        slog(s, "🌩 " + uname(s, u) + " 发动【雷鸣刀·第三段·雷遁·终结】，瞬移到 (" + (r + 1) + "," + (c + 1) + ")");
        if (blade) {
          const line = tbLineCellsS({ r, c }, blade);
          if (line) {
            const struck = new Set();
            for (const p of line) {
              if (p.r === r && p.c === c) continue;
              const cell = unitAtS(s, p.r,p.c) || s.board[p.r][p.c];
              if (struck.has(cell)) continue;
              struck.add(cell);
              if (isPillar(cell)) { slog(s, "🧱 雷击路径被石柱阻挡"); break; }
              if (!isUnit(cell) || cell.player === player) continue;
              applyDamage(s, cell, (sk.line || 1) + av, u);
              slog(s, "⚡ 直线雷击：" + uname(s, cell) + " 受到 " + ((sk.line || 1) + av) + " 点雷电伤害");
            }
          } else {
            slog(s, "⚡ 雷刀与鹰佐未形成直线，未触发雷击");
          }
        }
        resetThunderbladeS(u);
        slog(s, "🔚 雷鸣刀·第三段完成，整套连招结束（雷刀已移除）");
      } else return err("雷鸣刀阶段异常");
    } else if (sk.type === "susano_dash") {
      // 须佐·雷刀：斜向两格，第一格敌人受 1（不耗行动）
      const dr = r - from.r, dc = c - from.c;
      if (Math.abs(dr) !== 2 || Math.abs(dc) !== 2 || !SUSANO_DIAG_S.some(([a1, b1]) => a1 === Math.sign(dr) && b1 === Math.sign(dc))) return err("雷刀：请选择斜向第二格");
      const plan = susanoDashPlanS(s, u, from.r, from.c, Math.sign(dr), Math.sign(dc));
      if (!plan) return err("雷刀：第二格不是合法空格，或路径被阻挡");
      if (plan.target) {
        applyDamage(s, plan.target, sk.damage + av, u);
        slog(s, "⚡ 雷刀路径：" + uname(s, plan.target) + " 受到 " + (sk.damage + av) + " 点雷电伤害");
      }
      s.board[plan.second.r][plan.second.c] = u;
      s.board[from.r][from.c] = null;
      slog(s, "🌀 " + uname(s, u) + " 使用【雷刀】斜向闪现到 (" + (plan.second.r + 1) + "," + (plan.second.c + 1) + ")");
    } else if (sk.type === "susano_pull") {
      // 须佐·雷鸣：相邻敌人 2 伤 + 拉到第二格
      const dr = r - from.r, dc = c - from.c;
      if (!isUnit(t) || t.player === player || hiddenFromS(t, player) || Math.abs(dr) + Math.abs(dc) !== 1) return err("雷鸣：请选择相邻的敌方英雄");
      const plan = susanoPullPlanS(s, u, from.r, from.c, dr, dc);
      if (!plan) return err("雷鸣：请选择合法相邻敌人");
      slog(s, "⚡ " + uname(s, u) + " 发动【雷鸣】，雷电抓取 " + uname(s, t));
      applyDamage(s, t, sk.damage + av, u);
      slog(s, "⚡ 雷鸣：" + uname(s, t) + " 受到 " + (sk.damage + av) + " 点雷电伤害");
      if (findPos(s, t)) {
        if (isFormImmuneS(t)) {
          slog(s, "🛡 " + uname(s, t) + " 处于无敌形态，未被拉动");
        } else if (hasSuperArmor(s, t)) {
          slog(s, "🛡 霸体：" + uname(s, t) + " 抵抗了抓取，未被拉动（伤害已结算）");
        } else if (!plan.landing || s.board[plan.landing.r][plan.landing.c]) {
          slog(s, "⚡ 雷鸣：目标身后受阻，仅结算伤害，停留原位");
        } else if (isTitanS(t) && !canTitanFitS(s, t, plan.landing.r, plan.landing.c, false)) {
          slog(s, "🛡 " + uname(s, t) + " 的 2×2 体型无法被完全拉入该格，停留原位");
        } else {
          if (isTitanS(t)) placeTitanFootprintS(s, t, plan.landing.r, plan.landing.c);
          else { s.board[plan.landing.r][plan.landing.c] = t; s.board[plan.from.r][plan.from.c] = null; }
          slog(s, "➡ " + uname(s, t) + " 被拉到 (" + (plan.landing.r + 1) + "," + (plan.landing.c + 1) + ")");
        }
      } else {
        slog(s, "💥 " + uname(s, t) + " 被雷鸣击倒，不再移动");
      }
    } else if (sk.type === "susano_arrow") {
      // 须佐·须佐箭：第二格九宫格爆炸 + 黑炎
      const dr = r - from.r, dc = c - from.c;
      if (!DIRS.some(([a1, b1]) => a1 === dr && b1 === dc)) return err("须佐箭：请选择方向");
      const plan = susanoArrowPlanS(s, u, from.r, from.c, dr, dc);
      if (!plan) return err("须佐箭：前方第二格不合法或路径被阻挡");
      setFaceS(u, dr, dc);
      slog(s, "🏹 " + uname(s, u) + " 射出【须佐箭】，目标第二格 (" + (plan.second.r + 1) + "," + (plan.second.c + 1) + ")");
      const center = plan.second;
      if (plan.mode === "blocked") slog(s, "🏹 须佐箭：目标无法被牵引，仍正常引爆");
      if (plan.mode === "pull" && findPos(s, plan.target)) {
        if (isFormImmuneS(plan.target)) {
          slog(s, "🛡 " + uname(s, plan.target) + " 处于无敌形态，未被牵引");
        } else if (hasSuperArmor(s, plan.target)) {
          slog(s, "🛡 霸体：" + uname(s, plan.target) + " 抵抗了牵引，停留在第一格");
        } else if (isTitanS(plan.target) && !canTitanFitS(s, plan.target, center.r, center.c, false)) {
          slog(s, "🛡 " + uname(s, plan.target) + " 的 2×2 体型无法被完全拉入该格，停留原位");
        } else {
          if (isTitanS(plan.target)) placeTitanFootprintS(s, plan.target, center.r, center.c);
          else { s.board[center.r][center.c] = plan.target; s.board[plan.first.r][plan.first.c] = null; }
          slog(s, "⚡ 须佐箭牵引：" + uname(s, plan.target) + " 被拉到第二格");
        }
      }
      let hit = 0;
      const victims = [...new Set(cellsAround3S(center.r, center.c).map(([rr, cc]) => unitAtS(s, rr, cc)).filter(v => isUnit(v) && v !== u && v.player !== player))];
      for (const v of victims) {
        if (!findPos(s, v)) continue;
        applyDamage(s, v, sk.damage + av, u);
        hit++;
        slog(s, "💥 须佐箭爆炸：" + uname(s, v) + " 受到 " + (sk.damage + av) + " 点伤害");
      }
      slog(s, "💥 须佐箭爆炸，命中 " + hit + " 名敌人");
      const flames = [];
      if (addBlackFlameAtS(s, center.r, center.c, player)) flames.push([center.r, center.c]);
      for (const [ddr, ddc] of DIRS) {
        if (addBlackFlameAtS(s, center.r + ddr, center.c + ddc, player)) flames.push([center.r + ddr, center.c + ddc]);
      }
      if (flames.length) slog(s, "🔥 黑炎生成 " + flames.length + " 格（持续 3 个完整回合）");
    } else if (sk.type === "susano_crow") {
      // 须佐·鸦天狗：前方九宫格 1 伤 + 进入 3 个自身回合的无敌形态
      const dr = r - from.r, dc = c - from.c;
      if (!DIRS.some(([a1, b1]) => a1 === dr && b1 === dc) || !inB(r, c)) return err("鸦天狗：请选择方向");
      setFaceS(u, dr, dc);
      let hit = 0;
      for (const v of areaUnitsS(s, cellsAround3S(r,c))) {
        if (!isUnit(v) || v === u || v.player === player) continue;
        applyDamage(s, v, sk.damage + av, u);
        hit++;
        slog(s, "💥 鸦天狗冲击：" + uname(s, v) + " 受到 " + (sk.damage + av) + " 点伤害");
      }
      u.crowForm = { turns: CROW_FORM_TURNS_S, dir: [dr, dc], castTurn: s.turnSerial || 0 };
      slog(s, "🪶 " + uname(s, u) + " 进入【鸦天狗】形态（无敌、无法行动，持续 3 个自身行动回合；命中 " + hit + " 名敌人）");
    } else if (sk.type === "qiankun") {
      // 杨戬·逆转乾坤：5×5 锁定 → 群体拉近 → 1 伤 → 等额限时护盾 → 外圈眩晕
      const targets = qiankunTargetsS(s, u);
      if (!targets.length) return err("逆转乾坤：5×5 范围内没有敌方英雄");
      const yp = findPos(s, u);
      if (!yp) return err("杨戬位置异常");
      const occupied = new Set();
      for (let rr = 0; rr < SIZE; rr++) for (let cc = 0; cc < SIZE; cc++) if (s.board[rr][cc]) occupied.add(rr + "_" + cc);
      const list = [];
      for (const v of targets) {
        const from = findPos(s, v);
        if (!from) continue;
        list.push({ v, from, outer: Math.max(Math.abs(from.r - yp.r), Math.abs(from.c - yp.c)) === 2 });
      }
      list.sort((A, B) => (Math.abs(A.from.r - yp.r) + Math.abs(A.from.c - yp.c)) - (Math.abs(B.from.r - yp.r) + Math.abs(B.from.c - yp.c)) || A.from.r - B.from.r || A.from.c - B.from.c);
      const reserved = new Set();
      const plans = [];
      for (const it of list) {
        const to = qiankunPullDestS(s, u, it.from, occupied, reserved);
        if (to) reserved.add(to.r + "_" + to.c);
        plans.push(Object.assign({}, it, { to }));
      }
      slog(s, "👁 " + uname(s, u) + " 发动【逆转乾坤】，锁定 5×5 范围内 " + plans.length + " 名敌人");
      for (const p of plans) {
        if (!p.to || !findPos(s, p.v)) continue;
        if (s.board[p.to.r][p.to.c]) continue;
        if (isTitanS(p.v)) {
          if (!canTitanFitS(s, p.v, p.to.r, p.to.c, false)) continue;
          placeTitanFootprintS(s, p.v, p.to.r, p.to.c);
        } else {
          s.board[p.to.r][p.to.c] = p.v;
          s.board[p.from.r][p.from.c] = null;
        }
        slog(s, "🌀 逆转乾坤·牵引：" + uname(s, p.v) + " 被拉近到 (" + (p.to.r + 1) + "," + (p.to.c + 1) + ")");
      }
      let totalDealt = 0;
      for (const p of plans) {
        if (!findPos(s, p.v)) continue;
        const dealt = applyDamage(s, p.v, sk.damage, u);
        totalDealt += dealt;
        slog(s, "💥 逆转乾坤：" + uname(s, p.v) + " 受到 " + sk.damage + " 点伤害" + (dealt > 0 ? "（实际扣血 " + dealt + "）" : "（未造成生命伤害）"));
      }
      if (totalDealt > 0) addTimedShieldS(s, u, totalDealt, sk.shieldTurns || 2, "逆转乾坤护盾");
      else slog(s, "🛡 逆转乾坤未造成实际生命伤害，未获得护盾");
      for (const p of plans) {
        if (!p.outer || !findPos(s, p.v)) continue;
        const res = applyNegativeStatus(s, p.v, "stun", { damage: 0, turns: sk.stun || 1, label: "逆转乾坤·眩晕" });
        if (res.applied) slog(s, "💫 逆转乾坤·外围眩晕：" + uname(s, p.v) + " 被眩晕 " + (sk.stun || 1) + " 回合");
        else slog(s, "🛡 " + uname(s, p.v) + " 抵抗了眩晕");
      }
    } else if (sk.type === "stealth") {
      // 渡鸦·潜行：位移到雷霆万钧范围的空格（或原地），进入隐身
      const sdr = r - from.r, sdc = c - from.c;
      if (!stealthRangeOkS(sdr, sdc)) return err("潜行：落点必须在自身九宫格或上下左右 2 格内");
      if (!(sdr === 0 && sdc === 0) && (!inB(r, c) || s.board[r][c])) return err("潜行：落点必须是空格");
      if (!(sdr === 0 && sdc === 0)) {
        s.board[r][c] = u;
        s.board[from.r][from.c] = null;
      }
      u.stealth = { turns: RAVEN_STEALTH_TURNS, fresh: true, startTurn: s.turnSerial || 0, reason: "", broken: false };
      u.ravenBuff = true;
      u.ravenDouble = true;
      u.ravenDoubleUsed = false;
      slog(s, "🌑 " + uname(s, u) + " 使用【潜行】，进入隐身（" + RAVEN_STEALTH_TURNS + " 个完整回合），并获得【影袭强化】与一次【潜行双动】");
    } else if (sk.type === "mistdash") {
      // 渡鸦·雾冲：向指定方向突进最多 3 格，路径敌人 0.5 伤害，实际路径生成毒雾
      const wdr = r - from.r, wdc = c - from.c;
      if (Math.abs(wdr) + Math.abs(wdc) !== 1) return err("雾冲：请点击上下左右选择一个方向");
      const o = mistDashPathS(s, u, from.r, from.c, wdr, wdc, sk.range || 3);
      if (!o.dest) return err("雾冲：该方向无法突进（第一格被石柱/边界阻挡）");
      const seen = new Set();
      for (const [rr, cc] of o.path) {
        const e = unitAtS(s, rr, cc);
        if (!isUnit(e) || e.player === player || seen.has(e.uid)) continue;
        seen.add(e.uid);
        applyDamage(s, e, sk.damage + av, u);
      }
      s.board[o.dest.r][o.dest.c] = u;
      s.board[from.r][from.c] = null;
      const newMist = [];
      for (const [rr, cc] of o.path) if (addMistAtS(s, rr, cc, player)) newMist.push([rr, cc]);
      // 毒雾生成瞬间：站在雾格上的敌人立即受到 0.5（己方免疫）
      if (newMist.length) mistBurstS(s, newMist, player);
      slog(s, "🌫 " + uname(s, u) + " 使用【雾冲】，路径留下 " + o.path.length + " 格毒雾", isStealthedS(u) ? { only: player } : undefined);
    } else if (sk.type === "shadowfang") {
      // 渡鸦·影牙：相邻敌人 2 伤（影袭 +1），击杀刷新 1 次
      if (!isUnit(t) || t.player === player) return err("影牙：请选择普通攻击范围内的敌方英雄");
      if (hiddenFromS(t, player)) return err("目标不可见");
      if (Math.abs(r - from.r) + Math.abs(c - from.c) !== 1) return err("影牙：只能对相邻敌人发动");
      const buff = u.ravenBuff ? 1 : 0;
      const dmg = sk.damage + av + buff;
      consumedHere = true;
      setSkillUses(s, u, idx, Math.max(0, skillUsesLeft(s, u, idx) - 1));
      slog(s, "🖤 " + uname(s, u) + " 发动【" + sk.name + "】" + (buff ? "（影袭强化 +1）" : ""));
      applyDamage(s, t, dmg, u);
      if (!findPos(s, t)) {
        if (skillUsesLeft(s, u, idx) < 1) setSkillUses(s, u, idx, 1);
        slog(s, "🗡 影牙击败目标，技能次数已刷新！");
      }
      consumeRavenAttackStateS(s, u);
    } else return err("未知技能");

    if (sk.oncePerTurn) {
      u.skillTurnUsed = u.skillTurnUsed || {};
      u.skillTurnUsed[idx] = s.turnSerial || 0;
    }
    if (!isSd2 && !isChase2 && !isWxtCombo && !isTbCombo && !consumedHere && sk.uses != null) setSkillUses(s, u, idx, Math.max(0, skillUsesLeft(s, u, idx) - 1));
    if (sk.costSwords) u.swords = Math.max(0, (u.swords || 0) - sk.costSwords);
    const isFree = freeAction;
    finish(s, u, isFree, !!(sk.free && !sk.perTurn));
    return { ok: true, state: s };
  }

  return err("未知行动");
}

return {applyAction,clone,endTurn};
})();
function aiSnapshot(scene) {
  return aiRules.clone({zhou,tricks:{[aiPlayer]:tricks[aiPlayer]},board,phase,currentPlayer,turnSerial,unitSeq,turnActionsMax,turnActionsLeft,
    turnActionUsed,turnActorUid,empowerTurnActive,extraMoves,extraTurnPending,
    ...talismanBuff,mists,blackFlames,meteors,meteorSeq,crosses,crossSeq,elementFields,
    elementFieldSeq,timeAnchors,timeAnchorSeq,holyDomains,holyDomainSeq,graveyard,
    sceneState:scene,sceneId:scene?.id,placed:placedIds,log:[],logSeq:0,_undo:[],
    talisman:{1:null,2:null},talismanUsed:{1:true,2:true},
    stats:{damage:{1:0,2:0},kills:{1:0,2:0}}});
}

function aiTrial(s,a) {
  const move={type:a.type==="element"?"skill":a.type,idx:a.skillIdx||0,from:a.pos,
    zhouFirst:a.zhouEnd?a.target:undefined,to:a.zhouEnd||a.corner||a.landing||a.target,exileTarget:a.corner?a.target:undefined,
    chaseTarget:a.landing?a.target:undefined,element:a.element,copyIdx:a.copyIdx,
    swap:a.mirrorSwap,wxtDir:a.wxtDir,moveTo:a.moveTo,reposition:a.reposition,rbStage:a.u.rbStage||0};
  const result=aiRules.applyAction(s,s.currentPlayer,move);
  return result.ok ? result.state : null;
}

// Synchronous binding for the existing targeting code. Restore every binding even on errors.
function aiTrialActions(s) {
  const saved=[board,aiPlayer,currentPlayer,turnActionsLeft,turnActionsMax,turnActionUsed,turnActorUid,
    turnSerial,extraMoves,talismanBuff,mists,blackFlames,elementFields,graveyard,selected,
    activeSkillIdx,skillTargets,dashOptions,skillSub,elementCast,holyDomains,timeAnchors,crosses,meteors];
  try {
    [board,aiPlayer,currentPlayer,turnActionsLeft,turnActionsMax,turnActionUsed,turnActorUid,
      turnSerial,extraMoves,talismanBuff,mists,blackFlames,elementFields,graveyard,selected,
      activeSkillIdx,skillTargets,dashOptions,skillSub,elementCast,holyDomains,timeAnchors,crosses,meteors]=
      [s.board,s.currentPlayer,s.currentPlayer,s.turnActionsLeft,s.turnActionsMax,s.turnActionUsed,s.turnActorUid,
       s.turnSerial,s.extraMoves,s,s.mists,s.blackFlames,s.elementFields,s.graveyard,null,
       0,[],[],null,null,s.holyDomains,s.timeAnchors,s.crosses,s.meteors];
    return aiEnumerate();
  } finally {
    [board,aiPlayer,currentPlayer,turnActionsLeft,turnActionsMax,turnActionUsed,turnActorUid,
      turnSerial,extraMoves,talismanBuff,mists,blackFlames,elementFields,graveyard,selected,
      activeSkillIdx,skillTargets,dashOptions,skillSub,elementCast,holyDomains,timeAnchors,crosses,meteors]=saved;
  }
}

function aiMaterial(s,me) {
  if (s.phase==="over") return s.winner===me ? 10000 : -10000;
  let score=0;
  for (const row of s.board) for (const u of row) {
    if (!isUnit(u) || !u.player || isMirror(u)) continue;
    const sign=u.player===me?1:-1;
    const weight=u.heroId==="minion" ? .25 : 1;
    const control=u.frozen || isDisabled(u) ? 16 : isSilenced(u)?6:0;
    const buffs=(u.hammerBuff?9:0)+(u.ravenBuff?9:0)+(u.size===2?13:0)+(u.empowerTurns?14:0);
    score+=sign*weight*(95+u.hp*17+Math.min(4,u.shield||0)*10+buffs-control);
  }
  return score;
}

// Reserve room for attacks and moves even if one ability has dozens of target cells.
function aiShortlist(acts,limit) {
  const sorted=acts.slice().sort((a,b)=>b.score-a.score);
  const picked=[],rest=[],groups=new Map();
  for(const a of sorted) {
    const group=[a.u.uid,a.type,a.skillIdx,a.element].join("/");
    const n=groups.get(group)||0;
    groups.set(group,n+1);
    (n<(a.type==="move"?4:2)?picked:rest).push(a);
  }
  return picked.concat(rest).slice(0,limit);
}

function aiPlan(choices,scene) {
  if (!choices.length || aiDifficulty==="easy") return null;
  const hard=aiDifficulty==="hard", me=aiPlayer, root=aiSnapshot(scene);
  const base=aiMaterial(root,me), start=performance.now();
  const budget=hard?135:80;
  const ranked=[];
  for(const a of aiShortlist(choices,hard?30:18)) {
    const s=aiTrial(root,a);
    if(!s) continue;
    let gain=aiMaterial(s,me)-base;
    const skill=a.type!=="attack" && a.type!=="move";
    const prior=skill ? Math.min(23,a.score*.32) : Math.max(-20,Math.min(14,a.score*.33));
    let bias=prior;
    if(a.type==="move") {
      bias+=Math.max(-65,Math.min(20,aiPositionValue(a,scene)*.65));
      if(a.u._lastKey===a.target.r+"_"+a.target.c) bias-=12;
    }
    if(s.phase==="over" && s.winner===me) return {a,score:10000};
    ranked.push({a,s,gain,bias,score:gain+bias});
  }
  if(!ranked.length) return null;
  // Look for a second action, including free skill + basic attack and kill resets.
  ranked.sort((a,b)=>b.score-a.score);
  for(const x of ranked.slice(0,hard?12:7)) {
    if(performance.now()-start>budget*.62) break;
    let value=x.gain;
    for(const b of aiShortlist(aiTrialActions(x.s),hard?7:4)) {
      const after=aiTrial(x.s,b);
      if(!after) continue;
      const gain=aiMaterial(after,me)-base;
      if(gain>value) {value=gain; x.follow=after;}
    }
    x.score+=.91*(value-x.gain);
  }
  // Compare likely enemy replies after turn-end terrain, duration and control effects.
  ranked.sort((a,b)=>b.score-a.score);
  const finalists=ranked.slice(0,hard?9:5);
  for(const x of finalists) {
    const next=aiRules.clone(x.follow||x.s);
    if(next.phase==="over") continue;
    const pre=aiMaterial(next,me);
    aiRules.endTurn(next);
    const value=aiMaterial(next,me);
    x.score+=value-pre;
    if(next.phase==="over" || next.currentPlayer===me) continue;
    let loss=0;
    for(const b of aiShortlist(aiTrialActions(next),hard?9:5)) {
      const result=aiTrial(next,b);
      if(result) loss=Math.max(loss,value-aiMaterial(result,me));
    }
    x.score-=loss*(hard ? .93 : .7);
    if(performance.now()-start>budget) {
      // Compare only positions searched to the same depth.
      finalists.length=finalists.indexOf(x)+1;
      break;
    }
  }
  finalists.sort((a,b)=>b.score-a.score);
  const best=finalists[0];
  // Finishing a turn can be preferable to spending a limited skill.
  if(turnActionsLeft!==turnActionsMax && (best.follow || best.gain>0 || best.bias>4)) best.score=Math.max(1,best.score);
  return best;
}

async function aiTakeTurn(active) {
  const wait = async ms => {
    do {
      await new Promise(resolve=>setTimeout(resolve,ms));
      if (!active()) return false;
      ms = 180;
    } while (document.hidden || !menuEl.classList.contains("hidden") || window.Codex?.isOpen?.());
    return true;
  };
  const preview = async (a,note,ms) => {
    const clear = aiPreview(a,note);
    try { return await wait(ms); } finally { clear(); }
  };
  if (!await wait(550)) return;
  for (const u of unitsOf(aiPlayer)) if (u.dragonPending) chooseDragonFormAI(u);
  if(tricks[aiPlayer]?.counter?.ready){playCard(null,-1);if(!await wait(850))return}
  const actor=unitsOf(aiPlayer).find(u=>u.heroId==="trickster");
  if(actor&&!skillBlockedByStatus(actor)&&!actor.frozen){
    const targets=()=>unitsOf(3-aiPlayer).filter(e=>!e.isMinion&&!isStealthed(e)&&!isMirror(e)).sort((a,b)=>a.hp+a.shield-b.hp-b.shield);
    if(skillUsesLeft(actor,0)&&targets().some(e=>{const p=findPos(e),q=findPos(actor);return Math.abs(p.r-q.r)+Math.abs(p.c-q.c)<=3}))playCard(actor,0);
    for(let i=0;i<2&&active()&&skillUsesLeft(actor,1);i++){
      const e=targets()[0];if(!e)break;
      if(!playCard(actor,tricks[aiPlayer]?.points||e.hp+e.shield<=1?1:2,e))break;
      if(!await wait(850))return;
    }
  }
  const card = talisman[aiPlayer] && getTalismanById(talisman[aiPlayer]);
  if (aiUseTalisman() && active() && !await preview(null,"使用锦囊 · "+(card?.name || "锦囊"),1150)) return;
  for (let i=0; i<8 && active(); i++) {
    const step = aiDragonStep();
    if (!step) break;
    if (!await preview(step,null,650)) return;
    const {u,pos,target} = step;
    board[pos.r][pos.c]=null;
    board[target.r][target.c]=u;
    u.dragonMoves--;
    addLog("🤖 龙胆额外移动到 ("+(target.r+1)+","+(target.c+1)+")。");
    render();
    if (!await wait(650)) return;
  }
  const w = AI_DIFF[aiDifficulty] || AI_DIFF.normal;
  const failed = new Set();
  for (let i=0; i<10 && active(); i++) {
    const scene = window.BattlefieldScenes?.getState();
    const candidates=aiEnumerate().filter(a=>{
      a.key=[a.u.uid,a.type,a.skillIdx,a.target.r,a.target.c,a.element,a.copyIdx,a.corner?.r,a.corner?.c,a.zhouEnd?.r,a.zhouEnd?.c].join("/");
      return !failed.has(a.key);
    });
    let best=null;
    try { best=aiPlan(candidates,scene); }
    catch(err) { console.warn("AI search fallback",err); }
    if(!best) for(const a of candidates) {
      const score=a.score+Math.random()*w.noise+(a.type==="move" && aiDifficulty!=="easy"?aiPositionValue(a,scene):0);
      if(!best || score>best.score) best={a,score};
    }
    if (!best || (best.score <= 0 && turnActionsLeft !== turnActionsMax)) break;
    const a = best.a;
    if (!await preview(a,null,a.type === "move" ? 700 : 900)) return;
    const stateKey = () => JSON.stringify([board,turnActionsLeft,turnActionUsed,extraMoves]);
    const before = stateKey();
    aiApplyAction(a);
    if (!active()) return;
    if (stateKey() === before) failed.add(a.key);
    else failed.clear();
    if (!await wait(a.type === "move" ? 750 : a.type === "attack" ? 1050 : 1350)) return;
  }
  if (active() && await wait(350)) {
    addLog("🤖 电脑（玩家"+aiPlayer+"）结束回合。");
    endTurn();
  }
}
function aiSchedule() {
  if (gameMode !== "ai" || aiThinking || phase !== "battle" || currentPlayer !== aiPlayer) return;
  const grid = board, serial = turnSerial;
  const active = () => board === grid && turnSerial === serial && gameMode === "ai" && phase === "battle" && currentPlayer === aiPlayer;
  aiThinking = true;
  aiTakeTurn(active).catch(err=>{
    console.error("AI turn",err);
    if (active()) endTurn();
  }).finally(()=>{
    aiThinking = false;
    if (!active()) aiSchedule();
  });
}
function aiPlaceOne() {
  const used = placedIds[aiPlayer];
  const choices = HEROES.filter((h) => !used.includes(h.id));
  if (!choices.length) return false;
  const ranged=["ranger","mage","susanoo","thunder","eagle","timewalker","jade"];
  const support=["cleric","guardian","undead","warlock"];
  const front=h=>!ranged.includes(h.id) && !support.includes(h.id) && h.hp>=6;
  let pool=choices;
  if(aiDifficulty!=="easy") {
    if(!used.length) pool=choices.filter(front);
    else if(used.length===1) pool=choices.filter(h=>ranged.includes(h.id));
  }
  if(!pool.length) pool=choices;
  const hero=pool[Math.floor(Math.random()*pool.length)];
  pendingHero=hero.id;
  const col=aiPlayer===1?2:3, back=aiPlayer===1?-1:1;
  const center=used.length ? findPos(unitsOf(aiPlayer)[0])?.r??2 : Math.floor(Math.random()*2)+2;
  const spots=[];
  for(let r=0;r<SIZE;r++) for(let depth=0;depth<3;depth++) {
    const c=col+depth*back;
    if(board[r][c]) continue;
    let score=-Math.abs(center-r)*3-Math.abs(depth-(front(hero)?0:1))*5+Math.random();
    if(used.length===2 && Math.abs(center-r)===2) score+=7;
    if(aiPlayer===2 && aiDifficulty!=="easy") {
      const dist=nearestEnemyDist(r,c,aiPlayer);
      if(dist===1 && !front(hero)) score-=12;
      if(dist===2 && ranged.includes(hero.id)) score+=4;
    }
    spots.push({r,c,score});
  }
  spots.sort((a,b)=>b.score-a.score);
  if(spots.length) {
    handlePlacement(spots[0].r,spots[0].c);
    return true;
  }
  return false;
}
let aiPlacingBoard = null;
function aiPlaceAll() {
  const grid = board;
  if (aiPlacingBoard === grid) return;
  aiPlacingBoard = grid;
  function placeNext() {
    if (board !== grid || gameMode !== "ai" || phase !== "placement" || currentPlayer !== aiPlayer) {
      if (aiPlacingBoard === grid) aiPlacingBoard = null;
      return;
    }
    if (document.hidden || !menuEl.classList.contains("hidden") || window.Codex?.isOpen?.()) {
      setTimeout(placeNext, 200);
      return;
    }
    if (aiPlaceOne() && phase === "placement" && currentPlayer === aiPlayer) setTimeout(placeNext, 550);
    else aiPlacingBoard = null;
  }
  setTimeout(placeNext, 400);
}
function aiKick() {
  if (gameMode !== "ai") return;
  if (phase === "placement" && currentPlayer === aiPlayer) aiPlaceAll();
  else if (phase === "battle" && currentPlayer === aiPlayer) aiSchedule();
}

/* ============================ 在线联机（客户端钩子） ============================ */
/* 联机时：本地只做选择/预览，真正的行动提交给服务器；收到权威状态后整体替换。 */
function onlineForward(action) {
  if (gameMode !== "online") return false;
  if (window.NET) window.NET.sendAction(action);
  clearSelection();
  render();
  return true;
}
function onlineBlocked() {
  // 布阵阶段双方同时进行，不受 currentPlayer 限制
  return gameMode === "online" && window.NET && window.NET.myPlayer && phase !== "placement" && currentPlayer !== window.NET.myPlayer;
}
/* 当前“我方”是哪个玩家：联机取 NET.myPlayer，本地/AI 取 currentPlayer */
function mySide() {
  if (gameMode === "online" && window.NET && window.NET.myPlayer) return window.NET.myPlayer;
  return currentPlayer;
}
function dragonPendingFor(player) {
  return unitsOf(player).find((u) => isDragonknight(u) && u.dragonPending) || null;
}
let dragonChoiceEl = null;
let dragonChoiceUid = null;
function ensureDragonChoiceModal() {
  if (dragonChoiceEl) return dragonChoiceEl;
  dragonChoiceEl = document.createElement("div");
  dragonChoiceEl.className = "dragon-choice-overlay hidden";
  dragonChoiceEl.innerHTML =
    '<div class="dragon-choice-card" role="dialog" aria-modal="true" aria-labelledby="dragon-choice-title">' +
      '<span class="dragon-choice-eyebrow">DRAGON SOUL AWAKENING</span>' +
      '<h2 id="dragon-choice-title">龙魂觉醒</h2>' +
      '<p class="dragon-choice-desc">龙骑士的生命已降至 3 点。选择本局固定的龙形态；选择后不能更换，也不会因生命恢复而退回人形态。</p>' +
      '<div class="dragon-choice-options">' +
        '<button type="button" class="dragon-choice-btn ice" data-dragon-form="ice"><span class="dragon-choice-icon">❄️</span><b>冰龙</b><em>0.5 格挡 · 每段独立减伤</em><small>蓝白冰霜龙鳞，适合承受压力与持续作战。</small></button>' +
        '<button type="button" class="dragon-choice-btn fire" data-dragon-form="fire"><span class="dragon-choice-icon">🔥</span><b>火龙</b><em>普通攻击 +1</em><small>赤红龙鳞与爆燃拖尾，适合快速击杀。</small></button>' +
      "</div>" +
      '<div class="dragon-choice-note">选择不消耗行动，可在自己的回合或对手回合完成。</div>' +
    "</div>";
  document.body.appendChild(dragonChoiceEl);
  dragonChoiceEl.querySelectorAll("[data-dragon-form]").forEach((btn) => {
    btn.addEventListener("click", () => chooseDragonForm(btn.getAttribute("data-dragon-form")));
  });
  return dragonChoiceEl;
}
function hideDragonChoiceModal() {
  if (dragonChoiceEl) dragonChoiceEl.classList.add("hidden");
}
function syncDragonChoiceModal() {
  if (phase !== "battle") { hideDragonChoiceModal(); return; }
  let u = null;
  if (gameMode === "online") {
    u = dragonPendingFor(mySide());
  } else {
    // 本地双人 / AI：只要场上有待选择的龙骑士就弹出，不要求当前是他的回合。
    u = unitsOf(1).concat(unitsOf(2)).find((x) => isDragonknight(x) && x.dragonPending && !(gameMode === "ai" && x.player === aiPlayer)) || null;
  }
  if (!u) { hideDragonChoiceModal(); return; }
  dragonChoiceUid = u.uid;
  ensureDragonChoiceModal();
  dragonChoiceEl.classList.remove("hidden");
}
function chooseDragonForm(form) {
  if (form !== "ice" && form !== "fire") return;
  let u = dragonChoiceUid != null ? findUnitByUid(dragonChoiceUid) : null;
  if (!u || !u.dragonPending) {
    if (gameMode === "online") u = dragonPendingFor(mySide());
    else u = unitsOf(1).concat(unitsOf(2)).find((x) => isDragonknight(x) && x.dragonPending) || null;
  }
  if (!u) { hideDragonChoiceModal(); return; }
  if (gameMode === "online") {
    onlineForward({ type: "dragonForm", form, uid: u.uid });
    return;
  }
  applyDragonFormLocal(u, form, false);
  dragonChoiceUid = null;
  hideDragonChoiceModal();
  render();
}
/* 联机：合并服务端权威日志（按 id 去重；重连 / 重复广播不会重复显示） */
function mergeServerLog(state) {
  if (!state || !state.log || !state.log.length) return;
  let added = false;
  for (const e of state.log) {
    if (e && typeof e.id === "number" && e.id > onlineLogSeq) {
      logs.push(e.text);
      onlineLogSeq = e.id;
      added = true;
    }
  }
  if (logs.length > 300) logs = logs.slice(-200);
  return added;
}
/* 联机表现层：把权威棋盘压成可比较的快照 */
function bfxSnapshot(st) {
  const m = new Map();
  if (!st || !st.board) return m;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const u = st.board[r][c];
      if (!u || u.sword || u.pillar) continue;
      m.set(u.uid, {
        r, c, hp: u.hp, shield: u.shield || 0, frozen: u.frozen || 0,
        heroId: u.heroId, player: u.player,
        grab: !!(u.statuses && u.statuses.grab && u.statuses.grab.turns > 0),
        lockUsed: !!u.lockUsed, guixiongUsed: !!u.guixiongUsed, fury: u.heroId==="berserker" ? berserkerStage(u) : 0,
        empower: (u.empowerTurns || 0) > 0,
        uses: (u.usesLeft == null ? "" : u.usesLeft) + "|" + (u.usesArr ? u.usesArr.join(",") : ""),
      });
    }
  }
  return m;
}
/* 联机表现层：由“服务端确认后的状态差异”派生战斗事件；只播放，不结算、不改状态 */
function skillTypeByName(name) {
  for (const h of HEROES) {
    for (const sk of heroSkills(h)) {
      if (sk && sk.name === name) return sk.type;
    }
  }
  return "";
}
function bfxOnlineDerive(prev, next, st, ctx) {
  if (!st || st.phase !== "battle") return;
  // 先粗扫一遍差异，供锦囊动画定位目标（复活 / 治疗 / 刷新）
  let newCell = null, healCell = null, refreshCell = null;
  for (const [uid, n] of next) {
    const p = prev.get(uid);
    if (!p) { newCell = newCell || { r: n.r, c: n.c }; continue; }
    if (n.hp > p.hp) healCell = { r: n.r, c: n.c };
    if (n.uses !== p.uses) refreshCell = { r: n.r, c: n.c };
  }
  if (st.log) {
    for (const e of st.log) {
      if (typeof e.id !== "number" || e.id <= bfxOnlineLogSeq) continue;
      bfxOnlineLogSeq = e.id;
      const text = e.text || "";
      // 锦囊成功使用：双方都播放卡牌演出（服务端确认后才会有该日志）
      const mt = /使用了【(.+?)】/.exec(text);
      if (mt) {
        const tz = TALISMANS.find((x) => x.name === mt[1]);
        if (tz && window.BFX && window.BFX.talismanCast) {
          const target = tz.effect === "revive" ? newCell
            : tz.effect === "heal" ? healCell
              : tz.effect === "refresh" ? refreshCell : null;
          window.BFX.talismanCast({ id: tz.id, name: tz.name, icon: tz.icon, target });
          inputLockUntil = Math.max(inputLockUntil, Date.now() + 620);
        } else if (tz && window.SFX && window.SFX.playTalisman) {
          window.SFX.playTalisman(tz.id, {});
        }
        continue;
      }
      const m = /^(.+?) 释放【(.+?)】/.exec(text);
      if (m) {
        const heroName = m[1].replace(/^玩家\d+·/, "");
        const skName = m[2].split("·")[0];
        const hero = HEROES.find((h) => h.name === heroName);
        if (window.BFX) window.BFX.banner(heroName, m[2], "");
        if (window.SFX && window.SFX.playSkill) {
          window.SFX.playSkill(skillTypeByName(skName) || "passive", { hero: hero ? hero.id : "", stage: 0 });
        }
      }
    }
  }
  for (const [uid, n] of next) {
    const p = prev.get(uid);
    if (!p) {
      if (window.BFX) window.BFX.revive({ r: n.r, c: n.c });
      if (window.SFX) window.SFX.play("revive", { hero: n.heroId });
      continue;
    }
    if (!p.lockUsed && n.lockUsed) reactionFx("ironWill","lone",n);
    if (!p.guixiongUsed && n.guixiongUsed) reactionFx("lastStand","xiangyu",n);
    if (n.fury>p.fury) reactionFx("rage","berserker",n,null,{stage:n.fury});
    const hpDrop = Math.max(0, p.hp - n.hp);
    const shDrop = Math.max(0, p.shield - n.shield);
    if (p.r !== n.r || p.c !== n.c) {
      if (window.BFX) window.BFX.move({
        from: { r: p.r, c: p.c }, to: { r: n.r, c: n.c },
        blink: Math.abs(p.r - n.r) + Math.abs(p.c - n.c) > 1,
        color: window.BFX.heroColor(n.heroId),
      });
    }
    if (shDrop > 0 && hpDrop === 0) {
      if (window.BFX) window.BFX.shieldAbsorb({ r: n.r, c: n.c, amount: shDrop });
      if (window.SFX) window.SFX.play("shieldHit", { hero: n.heroId });
    }
    if (hpDrop > 0) {
      if (window.BFX) window.BFX.hit({ r: n.r, c: n.c, amount: hpDrop, kind: "skill", color: window.BFX.heroColor(n.heroId), uid: uid });
      if (window.SFX) window.SFX.play("hit", { hero: n.heroId, amount: hpDrop, heavy: hpDrop >= 3 });
    }
    if (!p.grab && n.grab) {
      if (window.BFX) window.BFX.grab({ from: { r: n.r, c: n.c }, to: { r: n.r, c: n.c }, color: "#38bdf8" });
      if (window.SFX) window.SFX.play("grab", { hero: n.heroId });
    }
    if (!p.empower && n.empower) {
      if (window.BFX) window.BFX.cast({ type: "thunder", heroId: "thunder", caster: { r: n.r, c: n.c }, target: { r: n.r, c: n.c } });
      if (window.SFX) { window.SFX.play("buffUp", { hero: "thunder" }); window.SFX.startLoop("empower"); }
    } else if (p.empower && !n.empower) {
      if (window.SFX) { window.SFX.play("buffDown", { hero: "thunder" }); window.SFX.stopLoop("empower"); }
    }
    if (n.hp > p.hp) {
      if (window.BFX) window.BFX.heal({ r: n.r, c: n.c, amount: n.hp - p.hp });
      if (window.SFX) window.SFX.play("heal", { hero: n.heroId });
    }
  }
  for (const [uid, p] of prev) {
    if (!next.has(uid)) {
      if (st.hiddenUids && st.hiddenUids.indexOf(uid) >= 0) continue; // 隐身：不播死亡表现（避免误导/泄位）
      if (window.BFX) window.BFX.death({ r: p.r, c: p.c, color: window.BFX.heroColor(p.heroId) });
      if (window.SFX) window.SFX.play("death", { hero: p.heroId });
    }
  }

  // 回合切换演出（联机）：以服务端 currentPlayer / extraTurnPending 为准
  if (ctx && ctx.prevPhase === "battle" && window.BFX) {
    const my = window.NET && window.NET.myPlayer;
    if (st.currentPlayer !== ctx.prevTurn) {
      window.BFX.turnTransition({
        player: st.currentPlayer,
        extra: false,
        title: my ? (st.currentPlayer === my ? "你的回合" : "对手回合") : ("玩家 " + st.currentPlayer + " 的回合"),
        sub: "玩家 " + st.currentPlayer,
      });
      inputLockUntil = Math.max(inputLockUntil, Date.now() + 450);
    } else if (ctx.prevPending && !st.extraTurnPending) {
      window.BFX.turnTransition({
        player: st.currentPlayer,
        extra: true,
        title: my ? (st.currentPlayer === my ? "你的回合 · 额外" : "对手回合 · 额外") : ("玩家 " + st.currentPlayer + " 的额外回合"),
        sub: "额外回合",
      });
      inputLockUntil = Math.max(inputLockUntil, Date.now() + 450);
    }
  }
}

/* 联机后手开局锦囊二选一：只由服务端下发候选，客户端只提交选择。 */
function closeTalismanChoiceModal() {
  if (talismanChoiceModal) {
    try { talismanChoiceModal.remove(); } catch (e) { /* ignore */ }
    talismanChoiceModal = null;
  }
}
function syncOnlineTalismanChoice(state) {
  const isMine = gameMode === "online" && window.NET && window.NET.myPlayer === 2;
  const ch = state && state.talismanChoice;
  if (!isMine || !ch || ch.done || !Array.isArray(ch.options) || !ch.options.length || state.phase !== "battle") {
    closeTalismanChoiceModal();
    return;
  }
  if (talismanChoiceModal) return;
  const ov = document.createElement("div");
  ov.className = "talisman-choice-overlay";
  const panel = document.createElement("div");
  panel.className = "talisman-choice-panel";
  const title = document.createElement("div");
  title.className = "talisman-choice-title";
  title.textContent = "后手开局 · 锦囊二选一";
  const hint = document.createElement("div");
  hint.className = "talisman-choice-hint";
  hint.textContent = "请选择一张本局携带的锦囊。选择后不可更改，对手不会看到你的选择。";
  panel.appendChild(title);
  panel.appendChild(hint);
  const row = document.createElement("div");
  row.className = "talisman-choice-row";
  const status = document.createElement("div");
  status.className = "talisman-choice-status";
  for (const id of ch.options) {
    const t = getTalismanById(id);
    if (!t) continue;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "talisman-choice-card";
    const nm = document.createElement("b");
    nm.textContent = t.name || id;
    const ds = document.createElement("span");
    ds.textContent = t.desc || "本局携带该锦囊。";
    btn.appendChild(nm);
    btn.appendChild(ds);
    btn.addEventListener("click", () => {
      if (btn.disabled) return;
      for (const b of row.querySelectorAll("button")) b.disabled = true;
      btn.classList.add("picked");
      status.textContent = "已选择【" + (t.name || id) + "】，等待服务器确认…";
      if (window.NET) window.NET.sendAction({ type: "talismanChoice", id });
      setTimeout(() => {
        if (talismanChoiceModal !== ov) return;
        for (const b of row.querySelectorAll("button")) b.disabled = false;
        btn.classList.remove("picked");
        status.textContent = "服务器未确认，请重新选择。";
      }, 3200);
    });
    row.appendChild(btn);
  }
  panel.appendChild(row);
  panel.appendChild(status);
  ov.appendChild(panel);
  document.body.appendChild(ov);
  talismanChoiceModal = ov;
}

/* 用服务器权威状态替换本地棋盘 */
function updateRematch() {
  const status = document.getElementById("rematch-status");
  const online = gameMode === "online" && window.NET?.cloud && phase === "over";
  status.hidden = !online;
  overlayBtn.disabled = false;
  if (!online) {
    overlayBtn.textContent = gameMode === "online" ? "返回联机大厅" : "再来一局";
    return;
  }
  const {myPlayer, ready, connected, players} = window.NET;
  const mine = !!ready[myPlayer], other = !!ready[3-myPlayer];
  overlayBtn.disabled = !connected || mine;
  overlayBtn.textContent = mine ? "已确认 · 等待对手" : "再来一把";
  status.textContent = !connected ? "正在重新连接房间…" :
    mine ? (players < 2 ? "对手暂时离线，等待重连" : "已准备 1/2 · 等待对手确认") :
    other ? "对手想再来一把，点击确认开局" : "双方确认后，在原房间重新抽将并更换地图";
}
function applyRemoteState(state) {
  if (!state) return;
  if (phase === "over" && state.phase !== "over" && window.NET?.cloud) {
    window.onNetJoined();
    hideMenu();
    overlayBtn.disabled = false;
  }
  mergeServerLog(state);
  zhou=state.zhou||[];tricks=state.tricks||{};
  if(bfxPrevSnap&&state.trickSeq>lastCardSeq)for(const e of state.trickFx||[])if(e.seq>lastCardSeq)cardFX(e.kind,e);
  lastCardSeq=state.trickSeq||0;
  const prevSnap = bfxPrevSnap;      // 上一份快照（首个状态 / 重连后为 null → 不重播历史）
  if (!prevSnap) clearVisualFx();     // 首个权威状态 / 重连：清理旧动画队列，避免跨局残留
  const prevTurn = currentPlayer;
  const prevPending = extraTurnPending;
  const prevPhase = phase;
  const prevMeteors = meteors.slice();
  const prevCrosses = crosses.slice();
  board = state.board.map((row) => row.map((cell) => (cell ? Object.assign({}, cell) : null)));
  if (window.BattlefieldScenes && state.sceneState) window.BattlefieldScenes.importState(state.sceneState, state.sceneId);
  for (const row of board) for (const cell of row) if (isUnit(cell)) { hydrateCopiedSkill(cell); hydrateDivineSkill(cell); }
  mists = state.mists ? JSON.parse(JSON.stringify(state.mists)) : {};
  blackFlames = state.blackFlames ? JSON.parse(JSON.stringify(state.blackFlames)) : {};
  elementFields = Array.isArray(state.elementFields) ? JSON.parse(JSON.stringify(state.elementFields)) : [];
  elementFieldSeq = state.elementFieldSeq || elementFields.reduce((mx, f) => Math.max(mx, f.id || 0), 0);
  meteors = Array.isArray(state.meteors) ? JSON.parse(JSON.stringify(state.meteors)) : [];
  meteorSeq = state.meteorSeq || meteors.reduce((mx, m) => Math.max(mx, m.id || 0), 0);
  crosses = Array.isArray(state.crosses) ? JSON.parse(JSON.stringify(state.crosses)) : [];
  crossSeq = state.crossSeq || crosses.reduce((mx, x) => Math.max(mx, x.id || 0), 0);
  const prevAnchors = timeAnchors.slice();
  timeAnchors = Array.isArray(state.timeAnchors) ? JSON.parse(JSON.stringify(state.timeAnchors)) : [];
  timeAnchorSeq = state.timeAnchorSeq || timeAnchors.reduce((mx, a) => Math.max(mx, a.id || 0), 0);
  holyDomains = Array.isArray(state.holyDomains) ? JSON.parse(JSON.stringify(state.holyDomains)) : [];
  holyDomainSeq = state.holyDomainSeq || holyDomains.reduce((mx, d) => Math.max(mx, d.id || 0), 0);
  if (prevSnap) {
    const oldIds = new Set(prevCrosses.map((x) => x.id));
    for (const cr of crosses) {
      if (oldIds.has(cr.id)) continue;
      if (window.BFX) window.BFX.cast({ type: "deathCross", heroId: "undead", caster: { r: cr.r, c: cr.c } });
    }
    const oldAnchorIds = new Set(prevAnchors.map((a) => a.id));
    for (const a of timeAnchors) {
      if (oldAnchorIds.has(a.id)) continue;
      if (window.BFX) window.BFX.cast({ type: "timeAnchor", heroId: "timewalker", caster: { r: a.r, c: a.c }, anchorKind: a.kind });
    }
  }
  phase = state.phase;
  currentPlayer = state.currentPlayer;
  winner = state.winner || 0;
  unitSeq = state.unitSeq || unitSeq;
  if (state.toPlace != null) toPlace = state.toPlace;
  if (state.placed) placedIds = { 1: state.placed[1].slice(), 2: state.placed[2].slice() };
  // 联机随机选将：候选池与双方部署完成状态（对手候选池不会下发）
  onlinePool = state.pools && state.pools[mySide()] ? state.pools[mySide()].slice() : (gameMode === "online" ? onlinePool : null);
  if (state.wildcards) onlineWildcards = state.wildcards[mySide()] || 0;
  onlineCardSlots = state.cardSlots && state.cardSlots[mySide()]
    ? JSON.parse(JSON.stringify(state.cardSlots[mySide()]))
    : [];
  onlineCanUndo = !!state.canUndo;
  if (state.placementDone) onlinePlacementDone = { 1: !!state.placementDone[1], 2: !!state.placementDone[2] };
  // 锦囊状态同步（对手的锦囊为 null=不可见）
  if (state.talisman) talisman = { 1: state.talisman[1], 2: state.talisman[2] };
  if (state.talismanUsed) talismanUsed = { 1: !!state.talismanUsed[1], 2: !!state.talismanUsed[2] };
  onlineTalismanChoice = state.talismanChoice ? JSON.parse(JSON.stringify(state.talismanChoice)) : null;
  onlineTalismanChoicePending = !!state.talismanChoicePending;
  divineOffer = state.divineOffer ? JSON.parse(JSON.stringify(state.divineOffer)) : null;
  if (state.graveyard) graveyard = state.graveyard.slice();
  if (state.assaultPlayer != null || state.guardPlayer != null) {
    talismanBuff = { assaultPlayer: state.assaultPlayer || 0, guardPlayer: state.guardPlayer || 0, guardTurns: state.guardTurns || 0 };
  }
  if (state.extraMoves != null) extraMoves = state.extraMoves;
  if (state.extraTurnPending != null) extraTurnPending = !!state.extraTurnPending;
  if (state.turnActionUsed != null) turnActionUsed = state.turnActionUsed;
  undoLocked = !!state.undoLocked;
  // 联机：同步行动预算（否则“行动后不自动结束”时无法判断能否结束回合）
  if (state.turnActionsLeft != null) turnActionsLeft = state.turnActionsLeft;
  if (state.turnActionsMax != null) turnActionsMax = state.turnActionsMax;
  talismanMode = null;
  talismanTargets = [];
  if (phase === "placement") pendingHero = firstAvailableHero(mySide()); // 布阵时自动选下一个“本人候选池内”的可用英雄
  if (gameMode !== "online") { gameMode = "online"; updateModeBadge(); }
  // 真实战绩（服务端权威）
  if (state.stats) {
    const st = state.stats;
    const dmg = st.damage || {}, kills = st.kills || {};
    matchStats = {
      damage: { 1: dmg[1] || 0, 2: dmg[2] || 0 },
      kills: { 1: kills[1] || 0, 2: kills[2] || 0 },
      startedAt: st.startedAt || 0,
      endedAt: st.endedAt || 0,
      lastKiller: st.lastKiller || null,
    };
  }
  clearSelection();
  // 联机表现层：根据“服务端确认后的状态变化”播放动画（纯视觉，不重复结算）
  bfxPrevSnap = bfxSnapshot(state);
  if (prevSnap) {
    try { bfxOnlineDerive(prevSnap, bfxPrevSnap, state, { prevTurn, prevPending, prevPhase }); }
    catch (e) { /* 表现层失败不影响权威状态渲染 */ }
    // 天罚：预警新增 / 陨星落地（仅由服务端状态差异驱动表现）
    const prevIds = new Set(prevMeteors.map((m) => m.id));
    const nextIds = new Set(meteors.map((m) => m.id));
    for (const m of meteors) {
      if (prevIds.has(m.id)) continue;
      if (window.BFX) window.BFX.cast({ type: "meteor", heroId: "ranger", caster: { r: m.r, c: m.c }, target: { r: m.r, c: m.c }, cells: meteorCells(m.r, m.c, m.radius) });
    }
    if (state.phase === "battle") {
      for (const m of prevMeteors) {
        if (nextIds.has(m.id)) continue;
        if (window.BFX && window.BFX.meteorImpact) window.BFX.meteorImpact({ r: m.r, c: m.c, cells: meteorCells(m.r, m.c, m.radius), owner: m.owner });
        if (window.SFX) window.SFX.play("meteorFall", { hero: "ranger" });
      }
    }
  }
  render();
  syncOnlineTalismanChoice(state);
  // 石柱变化（联机表现）：新增 → 升起；消失 → 碎裂
  try {
    const nowP = new Map();
    const stBoard = state.board || [];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const cell = stBoard[r] && stBoard[r][c];
        if (cell && cell.pillar) nowP.set(r + "_" + c, cell.turns || 0);
      }
    }
    if (bfxPillarSnap) {
      const risen = [], broken = [];
      for (const k of nowP.keys()) if (!bfxPillarSnap.has(k)) { const q = k.split("_"); risen.push([Number(q[0]), Number(q[1])]); }
      for (const k of bfxPillarSnap.keys()) if (!nowP.has(k)) { const q = k.split("_"); broken.push([Number(q[0]), Number(q[1])]); }
      if (risen.length && window.BFX) window.BFX.pillars(risen, "rise");
      if (risen.length && window.SFX) window.SFX.play("pillarRise");
      if (broken.length && window.BFX) window.BFX.pillars(broken, "break");
      if (broken.length && window.SFX) window.SFX.play("pillarBreak");
    }
    bfxPillarSnap = nowP;
  } catch (e) { /* 表现层失败不影响权威状态 */ }
  // 结算演出（联机）：服务端判定 over 后双方进入；重连直接显示面板，不重播
  if (phase === "over") {
    if (victorySeq.resultShown) {
      /* 已显示 */
    } else if (victorySeq.active) {
      /* 演出进行中 */
    } else if (!prevSnap) {
      showResultPanelImmediate();
    } else if (prevPhase === "battle") {
      startVictorySequence();
    } else {
      showResultPanel();
    }
  }
  // 联机狼形态两段冲刺：服务端确认第一段命中后，恢复第二段方向选择。
  if (phase === "battle" && gameMode === "online" && window.NET && window.NET.myPlayer === currentPlayer) {
    const wk = unitsOf(currentPlayer).find((u) => isWolfking(u) && u.wolfForm === "wolf" && u.wolfDashStage === 1);
    if (wk) {
      const p = findPos(wk);
      if (p) {
        selected = { r: p.r, c: p.c };
        activeSkillIdx = 1;
        skillMode = true;
        computeSkillTargets();
        if (skillTargets.length) render();
      }
    }
  }
}
window.onNetState = applyRemoteState;
/* 新房间 / 断线重连：清空本地日志并重置去重游标；随后 onNetState 会按服务端权威 log 重建（不重复刷屏） */
window.onNetJoined = () => {
  if (window.NET?.cloud) clearVictoryUi();
  if(window.NET?.cloud)hideMenu();
  logs = [];
  onlineLogSeq = 0;
  bfxPrevSnap = null;      // 重连/新房间：不重播历史动画
  bfxPillarSnap = null;
  bfxOnlineLogSeq = 0;
  wildcardMode = false;
  pendingWildcard = false;
  onlineWildcards = 0;
  onlineCardSlots = [];
  onlineCanUndo = false;
  undoLocked = false;
  history = [];
};
window.onNetStart = () => {
  if (!window.NET?.cloud && window.BoardScenes) window.BoardScenes.next();
  hideMenu();
  readyRow.classList.remove("hidden");
  updateModeBadge();
};
window.onNetStatus = (NET) => {
  syncRoomAddress(NET);
  if (phase === "over" && gameMode === "online") updateRematch();
  netState.connected = NET.connected;
  netState.room = NET.code;
  netState.role = NET.myPlayer;
  connBadge.classList.remove("hidden");
  if (NET.code) {
    connBadge.textContent = "房间 " + NET.code + " · 你是玩家" + NET.myPlayer + " · " + (NET.connected ? "已连接" : "断开") + " · " + (NET.players || 1) + "/2";
    connBadge.className = "conn-badge " + (NET.connected ? "ok" : "bad");
  } else {
    connBadge.textContent = NET.cloud ? "云端联机" : NET.connected ? "已连接服务器" : "未连接服务器";
    connBadge.className = "conn-badge " + (NET.connected ? "ok" : "bad");
  }
  if (onlineStatus && !NET.code) {
    onlineStatus.textContent = NET.cloud ? "分享 8 位房间号即可对战，无需同一 Wi-Fi。" : NET.connected ? "已连接服务器，可创建或加入房间" : "正在连接服务器…";
  }
  const rd = NET.ready || { 1: false, 2: false };
  readyP1.textContent = "玩家1 " + (rd[1] ? "已准备" : "未准备");
  readyP2.textContent = "玩家2 " + (rd[2] ? "已准备" : "未准备");
  readyP1.classList.toggle("ok", !!rd[1]);
  readyP2.classList.toggle("ok", !!rd[2]);
  readyRow.classList.toggle("hidden", !NET.code);
  for(const tag of [readyP1,readyP2])tag.classList.toggle("hidden", !!NET.cloud);
  const rb = document.getElementById("ready-btn");
  if (rb) rb.classList.toggle("hidden", !NET.code || NET.cloud);
  syncServerInput();
  updateShareLink();
};
window.onNetError = (m) => {
  if (window.NET?.cloud) {
    if (!window.NET.code && roomInput.value) onlineStatus.textContent="未能加入房间，请确认房间号后重试。";
    roomError(m);
  }
  else if (onlineStatus) onlineStatus.textContent = "服务器：" + m;
  if (window.NET?.cloud && menuEl.classList.contains("hidden")) { addLog("联机：" + m); render(); }
};
window.onNetNotice = (m) => {
  // 中立提示（例如“对手使用了一张锦囊”），不泄露具体名称
  if (m) addLog("📣 " + m);
  render();
};

/* ============================ 事件绑定 ============================ */
restartBtn.addEventListener("click", init);
overlayBtn.addEventListener("click", () => {
  if (gameMode === "online" && window.NET?.cloud && phase === "over") {
    if (NET.connected && !NET.ready[NET.myPlayer]) NET.markReady();
    return;
  }
  if (gameMode === "online") {
    overlayEl.classList.add("hidden");
    showMenu("online");
    return;
  }
  init();
});
// 技能按钮由 updateSkillBar() 动态生成，无需静态绑定
talismanBtn.addEventListener("click", () => {
  if (talismanBtn.disabled) return;
  if (talismanMode) {
    clearSelection();
    render();
    return;
  }
  const hand = heldCards(currentPlayer);
  startTalismanUse(hand[heldIndex(currentPlayer, hand)]);
});
if (detailCloseEl) detailCloseEl.addEventListener("click", () => hideUnitDetail());
skipBtn.addEventListener("click", () => {
  if(phase==="placement"){
    if(skipBtn.disabled||placedIds[mySide()]?.length!==SOLDIERS_PER_PLAYER)return;
    if(gameMode==="online"){onlineForward({type:"confirmPlace"});return}
    finishPlacement();render();aiKick();return;
  }
  if (phase === "battle") {
    if (dragonPendingFor(currentPlayer)) {
      addLog("请先选择龙魂觉醒形态（冰龙 / 火龙）。");
      render();
      return;
    }
    if (gameMode === "online") {
      onlineForward({ type: "end" });
      return;
    }
    if (skipBtn.disabled) return; // 不能直接跳过回合
    addLog("玩家" + currentPlayer + " 结束回合。");
    endTurn();
  }
});

if (undoBtn) {
  undoBtn.addEventListener("click", () => {
    if (undoBtn.disabled) return;
    if(phase==="placement"&&gameMode==="online"){
      const me=mySide(),list=placedIds[me],id=list[list.length-1];
      const u=unitsOf(me).find(x=>x.heroId===id);
      if(u){pendingWildcard=wildcardMode=false;onlineForward({type:"undoPlace",uid:u.uid})}
      return;
    }
    if (gameMode === "online") { onlineForward({ type: "undo" }); return; }
    undoStep();
  });
}
/* 背景音乐开关：
   1) 若游戏目录存在 bgm.mp3，优先播放该文件（例如你自备的曲子）；
   2) 否则播放 bgm.js 中的原创合成音乐（100% 原创，无版权问题）。
   浏览器要求先由用户点击才能播放音频。 */
function setBgmBtn(playing) {
  bgmBtn.classList.toggle("playing", playing);
  bgmBtn.textContent = playing ? "⏸ 音乐" : "🎵 音乐";
}
function bgmIsPlaying() {
  return (window.BGM && window.BGM.playing) || (!bgmEl.paused && bgmEl.currentTime > 0);
}
function startSynthBgm() {
  if (window.BGM) {
    window.BGM.start();
    setBgmBtn(true);
  } else {
    setBgmBtn(false);
    addLog("当前浏览器不支持内置背景音乐。");
    render();
  }
}
bgmBtn.addEventListener("click", () => {
  if (bgmIsPlaying()) {
    if (window.BGM) window.BGM.stop();
    bgmEl.pause();
    setBgmBtn(false);
    return;
  }
  let p = null;
  try {
    p = bgmEl.play();
  } catch (e) {
    p = null;
  }
  if (p && typeof p.then === "function") {
    p.then(() => setBgmBtn(true)).catch(() => startSynthBgm());
  } else {
    startSynthBgm();
  }
});

/* ---------------- 主菜单 / 设置 / 联机 事件 ---------------- */
menuBtn.addEventListener("click", () => showMenu());
/* 关闭菜单：返回棋盘继续对局 */
if (menuCloseEl) menuCloseEl.addEventListener("click", () => hideMenu());
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && menuEl && !menuEl.classList.contains("hidden")) hideMenu();
});
overlayMenuBtn.addEventListener("click", () => {
  if (gameMode === "online" && window.NET?.cloud) window.NET.leaveCloud();
  overlayEl.classList.add("hidden");
  showMenu();
});
/* 跳过结算演出：立即显示最终面板（服务端结果已判定，不影响对局状态） */
const victorySkipBtn = document.getElementById("victory-skip");
if (victorySkipBtn) {
  victorySkipBtn.addEventListener("click", () => {
    if (victorySeq.active) showResultPanel();
  });
}
document.querySelector('.menu-btn[data-mode="local"]').addEventListener("click", startLocal);
document.getElementById("menu-ai-open").addEventListener("click", () => showMenu("ai"));
document.getElementById("menu-online-open").addEventListener("click", () => showMenu("online"));
document.getElementById("menu-settings-open").addEventListener("click", () => showMenu("settings"));
document.querySelectorAll(".menu-back").forEach((b) => b.addEventListener("click", () => showMenu()));
document.getElementById("ai-start").addEventListener("click", startAI);
/* 分享地址选择（局域网 IP / Radmin IP …） */
if (shareHostSelEl) {
  shareHostSelEl.addEventListener("change", () => {
    shareHostChoice = shareHostSelEl.value || "";
    updateShareLink();
  });
}
/* 复制「手机打开」地址 */
function copyText(val, done) {
  if (!val) return;
  const ok = () => { if (onlineStatus) onlineStatus.textContent = "已复制：" + val + "（手机连同一个 Wi‑Fi 后用浏览器打开）"; };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(val).then(ok).catch(() => { if (phoneInputEl) { phoneInputEl.select(); document.execCommand("copy"); ok(); } });
  } else if (phoneInputEl) {
    phoneInputEl.select();
    document.execCommand("copy");
    ok();
  }
}
if (document.getElementById("phone-copy")) {
  document.getElementById("phone-copy").addEventListener("click", () => copyText(phoneInputEl ? phoneInputEl.value : "", null));
}

/* ===== 战斗表现层：初始化 + 设置（自动保存；只影响画面，不影响判定） ===== */
(function initBattleFX() {
  if (!window.BFX) return;
  const wrapEl = document.querySelector(".board-wrap");
  const boardDom = document.getElementById("board");
  window.BFX.init({ wrap: wrapEl, board: boardDom });
  // 痕迹避让：有单位的格子只画在边缘，绝不压住棋子图标 / 血条
  window.BFX.setOccupancy((r, c) => {
    const row = board && board[r];
    const u = row && row[c];
    return !!(u && !u.sword);
  });
  const o = window.BFX.options;
  const bind = (id, key, isCheck) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (isCheck) el.checked = !!o[key]; else el.value = String(o[key]);
    el.addEventListener("change", () => {
      const patch = {};
      patch[key] = isCheck ? !!el.checked : parseFloat(el.value);
      window.BFX.setOptions(patch);
      // 关闭特效 / 减少动态时，立即清理移动幽灵并同步装饰动画状态
      try {
        if (patch.reduce === true || patch.enabled === false) clearVisualFx();
        render();
      } catch (e) { /* 表现层失败不影响设置保存 */ }
    });
  };
  bind("set-fx", "enabled", true);
  bind("set-fx-traces", "traces", true);
  bind("set-fx-shake", "shake", true);
  bind("set-fx-flash", "flash", true);
  bind("set-fx-reduce", "reduce", true);
  bind("set-fx-speed", "speed", false);
  // 字体/布局稳定后校正一次画布几何
  setTimeout(() => { if (window.BFX) window.BFX.sync(); }, 80);
})();

/* ===== 自适应画质：低硬件 / 低帧率自动减少粒子与光环动画 ===== */
(function initAdaptiveVisualQuality() {
  const mediaSmall = window.matchMedia && window.matchMedia("(max-width: 760px)").matches;
  const hardwareLow = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
    (navigator.deviceMemory && navigator.deviceMemory <= 4) || mediaSmall;
  if (hardwareLow) document.body.classList.add("low-fx");
  let frames = 0, last = 0, lowStreak = 0;
  function loop(t) {
    if (!document.hidden) {
      if (!last) last = t;
      frames++;
      if (t - last >= 1600) {
        const fps = frames * 1000 / (t - last);
        if (fps < 38) lowStreak++; else lowStreak = Math.max(0, lowStreak - 1);
        if (lowStreak >= 2) document.body.classList.add("low-fx");
        if (!hardwareLow && fps > 52 && lowStreak === 0) document.body.classList.remove("low-fx");
        frames = 0;
        last = t;
      }
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();

/* 设置：音效开关 / 音量 / 技能音效（自动保存到 localStorage） */
function syncSfxUI() {
  if (!window.SFX) return;
  const s = SFX.getSettings();
  const c1 = document.getElementById("set-sfx");
  const c2 = document.getElementById("set-skill-sfx");
  const v1 = document.getElementById("set-vol");
  const v2 = document.getElementById("set-master");
  const st = document.getElementById("sfx-state");
  if (c1) c1.checked = !!s.enabled;
  if (c2) { c2.checked = !!s.skills; c2.disabled = !s.enabled; }
  if (v1) v1.value = String(Math.round(s.sfx * 100));
  if (v2) v2.value = String(Math.round(s.master * 100));
  if (st) {
    st.textContent = s.enabled
      ? "音效开启 · 战斗 " + Math.round(s.sfx * 100) + "% · 主音量 " + Math.round(s.master * 100) + "%" + (s.skills ? "" : " · 技能音效已关")
      : "已静音（战斗音效关闭）";
  }
}
document.getElementById("set-sfx").addEventListener("change", (e) => {
  if (window.SFX) SFX.setEnabled(e.target.checked);
  syncSfxUI();
});
document.getElementById("set-vol").addEventListener("input", (e) => {
  if (window.SFX) {
    SFX.setVolume(parseInt(e.target.value, 10) / 100);
    if (!SFX.isEnabled()) SFX.setEnabled(true); // 拖动音量即视为想听
  }
  syncSfxUI();
});
document.getElementById("set-master").addEventListener("input", (e) => {
  if (window.SFX) {
    SFX.setMaster(parseInt(e.target.value, 10) / 100);
    if (!SFX.isEnabled()) SFX.setEnabled(true);
  }
  syncSfxUI();
});
document.getElementById("set-skill-sfx").addEventListener("change", (e) => {
  if (window.SFX) SFX.setSettings({ skills: e.target.checked });
  syncSfxUI();
});
document.getElementById("set-sfx-reset").addEventListener("click", () => {
  if (window.SFX) SFX.resetDefaults();
  syncSfxUI();
});
document.getElementById("set-sfx-test").addEventListener("click", () => {
  if (!window.SFX) return;
  SFX.unlock();
  SFX.testDemo();
});
syncSfxUI();

/* 公网房间及可选的自定义服务器 */
const roomInput=document.getElementById("room-input");
function roomError(message){
  const el=document.getElementById("room-error");
  el.textContent=message;
  el.hidden=!message;
}
roomInput.addEventListener("input",()=>{
  if(window.NET?.cloud){
    let value=roomInput.value.trim();
    if (/^https?:/i.test(value)) {
      try { value=window.readRoomInvite(new URL(value)) || ""; } catch { value=""; }
      if (!value) {roomInput.value="";roomError("链接中没有房间号，请复制完整邀请链接。");return;}
    }
    roomInput.value=value.toUpperCase().replace(/[\s-]/g,"");
  }
  roomError("");
});
roomInput.addEventListener("keydown",e=>{
  if(e.key==="Enter"&&!e.isComposing){e.preventDefault();document.getElementById("join-room").click();}
});
document.getElementById("create-room").addEventListener("click", () => {
  if (window.NET?.cloud) {
    roomError("");
    window.NET.createRoom();
    onlineStatus.textContent="正在创建房间…";
  } else if (window.NET && window.NET.available) {
    hideMenu();
    window.NET.createRoom();
  } else {
    onlineStatus.innerHTML = "未连接到服务器。请先运行 <code>node server/server.js</code>，再刷新本页。";
  }
});
document.getElementById("join-room").addEventListener("click", () => {
  const code = (document.getElementById("room-input").value || "").trim().toUpperCase();
  if (window.NET?.cloud) {
    if(!/^[A-Z2-9]{8}$/.test(code)){roomError("请输入 8 位房间号，由字母和数字 2–9 组成。");roomInput.focus();return;}
    roomError("");
    window.NET.joinRoom(code);
    onlineStatus.textContent="正在加入房间 "+code+" …";
  } else if (window.NET && window.NET.available) {
    hideMenu();
    window.NET.joinRoom(code);
  } else {
    onlineStatus.innerHTML = "未连接到服务器。请先运行 <code>node server/server.js</code>，再刷新本页。";
  }
});
document.getElementById("ready-btn").addEventListener("click", () => {
  if (window.NET) window.NET.markReady();
});
serverConnectEl.addEventListener("click", () => {
  if (!window.NET) return;
  window.NET.setUrl(serverInputEl ? serverInputEl.value : "");
  if (onlineStatus) onlineStatus.textContent = window.NET.cloud ? "已恢复云端联机，请创建或加入房间。" : "正在连接 " + window.NET.serverUrl + " ...";
  setTimeout(syncServerInput, 600);
});
const manualInvite = document.createElement("button");
manualInvite.id = "manual-invite";
manualInvite.className = "menu-mini";
manualInvite.type = "button";
manualInvite.hidden = true;
manualInvite.textContent = "备用邀请";
manualInvite.addEventListener("click", () => {
  const code = window.NET?.code;
  if (!code || !window.NET.cloud || window.NET.myPlayer !== 1) return;
  const alternate = location.hostname === "xin23106.github.io"
    ? "https://grid-battle-online.2954313801.workers.dev/play/"
    : "https://xin23106.github.io/grid-battle-game/";
  window.prompt("房间号 "+code+" · 长按复制另一入口的邀请链接", alternate+"?room="+code);
});
document.getElementById("room-tools").appendChild(manualInvite);
for(const id of ["copy-code","invite-live"]){
  const btn=document.getElementById(id);
  let timer;
  btn.addEventListener("click",async()=>{
    const code=window.NET.code;
    if(!code)return;
    const isCode=id==="copy-code";
    const value=isCode?code:buildShareLink(code);
    try{
      await navigator.clipboard.writeText(value);
      btn.textContent=isCode?"已复制 "+code:"链接已复制";
      clearTimeout(timer);
      timer=setTimeout(()=>btn.textContent=isCode?"复制房间号 "+(window.NET.code||""):"复制链接",1500);
    }catch{window.prompt(isCode?"复制房间号":"复制邀请链接",value);}
  });
}
document.getElementById("share-copy").addEventListener("click", () => {
  const val = shareInputEl ? shareInputEl.value : "";
  if (!val) return;
  const done = () => { if (onlineStatus) onlineStatus.textContent = "链接已复制，发给好友点开即可加入。"; };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(val).then(done).catch(() => { if (shareInputEl) { shareInputEl.select(); document.execCommand("copy"); done(); } });
  } else if (shareInputEl) {
    shareInputEl.select();
    document.execCommand("copy");
    done();
  }
});

init();
showMenu();
handleUrlParams();
clearTimeout(window.roomBootTimer);

/* 图鉴使用的只读战斗快照：只返回当前可见的英雄单位，不包含隐身敌人、镜像分身等隐藏信息。 */
function buildCodexBattleData() {
  const viewer = gameMode === "online" && window.NET && window.NET.myPlayer ? window.NET.myPlayer : null;
  const sides = { 1: [], 2: [] };
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const u = board[r][c];
      if (!u || !isUnit(u) || u.sword || isMirror(u) || u.isMinion) continue;
      if (gameMode === "online") {
        if (!viewer) continue;
        if (u.player !== viewer && hiddenFrom(u, viewer)) continue;
      }
      if (!sides[u.player]) continue;
      sides[u.player].push({
        heroId: u.heroId,
        hp: u.hp,
        maxHp: u.maxHp,
        r, c,
        player: u.player,
        isCurrentTurn: currentPlayer === u.player,
      });
    }
  }
  return { phase, mode: gameMode, currentPlayer, myPlayer: viewer, sides };
}

/* =========================================================================
 * 自动化测试钩子（不影响正常游戏，仅用于在浏览器控制台 / 自动化中验证规则）
 * ========================================================================= */
window.GameAPI = {
  SIZE,
  BASE_ATTACK,
  FLANK_BONUS,
  HEROES,
  get board() {
    return board;
  },
  get phase() {
    return phase;
  },
  get currentPlayer() {
    return currentPlayer;
  },
  setCurrentPlayer(p) {
    currentPlayer = p;
  },
  setPhase(p) {
    phase = p;
  },
  setMode(mode, opts) {
    gameMode = mode;
    if (opts) {
      if (opts.aiPlayer) aiPlayer = opts.aiPlayer;
      if (opts.aiDifficulty) aiDifficulty = opts.aiDifficulty;
    }
    updateModeBadge();
  },
  get gameMode() { return gameMode; },
  getCodexBattleData() { return buildCodexBattleData(); },
  resumeAfterCodex() { if (gameMode === "ai") aiKick(); },
  get aiPlayer() { return aiPlayer; },
  get aiDifficulty() { return aiDifficulty; },
  getLocalPools() { return JSON.parse(JSON.stringify(localPools)); },
  getWildcards() { return Object.assign({}, wildcards); },
  get pendingWildcard() { return pendingWildcard; },
  get pendingHero() { return pendingHero; },
  get historySize() { return history.length; },
  setPendingHero(id) { pendingHero = id; },
  setPendingWildcard(v) { pendingWildcard = !!v; },
  placeAt(r, c) { handlePlacement(r, c); },
  undoStep,
  get netState() { return Object.assign({}, netState); },
  setNetState(s) { Object.assign(netState, s); },
  aiTakeTurn,
  aiEnumerate,
  aiKick,
  startLocal,
  startAI,
  getLog() {
    return logs.slice();
  },
  getSkillTargets() {
    return skillTargets.slice();
  },
  get skillMode() {
    return skillMode;
  },
  /* ---- 锦囊测试钩子 ---- */
  TALISMANS,
  getTalisman(p) { return talisman[p]; },
  getMists() { return JSON.parse(JSON.stringify(mists)); },
  setTalisman(p, id) { talisman[p] = id; talismanUsed[p] = false; },
  getTalismanUsed() { return Object.assign({}, talismanUsed); },
  setTalismanUsed(p, v) { talismanUsed[p] = !!v; },
  get talismanMode() { return talismanMode; },
  getTalismanBuff() { return Object.assign({}, talismanBuff); },
  getGraveyard() { return graveyard.slice(); },
  getTimeAnchors() { return JSON.parse(JSON.stringify(timeAnchors)); },
  getHolyDomains() { return JSON.parse(JSON.stringify(holyDomains)); },
  findPos,
  unitAt, titanCells,
  isTitan,
  titanCellsForAnchor,
  titanAttackPairs,
  hammerAt,
  findHammer,
  pickupHammerAt,
  getAttackTargets() { return attackTargets.slice(); },
  isTimeStopped,
  timeAnchorFor,
  applyTimeStop,
  endTimeStop,
  getExtraMoves() { return extraMoves; },
  getExtraTurnPending() { return extraTurnPending; },
  activateDragonMove,
  talismanTargetsFor,
  startTalismanUse,
  useTalismanEffect,
  /* ---- 孤胆侠 / 霸体 / 负面状态 测试钩子 ---- */
  hasSuperArmor,
  isLoneActive,
  alliesIn3x3,
  attackerBonus,
  applyNegativeStatus,
  tickStatuses,
  showUnitDetail,
  hideUnitDetail,
  get detailUnit() { return detailUnit; },
  computeFlankInfo,
  baseFlankedAt,
  flankCountAt,
  resolveNormalAttack,
  assassinInFlank,
  isGuixiongActive,
  guixiongCounter,
  wxtStageTargets,
  knockOutBoxAway,
  pushAwayOne,
  computeChaseLine,
  chaseTargetsOf,
  chaseBlinkCells,
  refreshChase,
  refreshSkillOnKill,
  endChase,
  skillFreeFor,
  computeSkillTargets,
  computeDash,
  spawnSword,
  isSword,
  isUnit,
  hasAsuraAlive,
  getDashOptions() {
    return dashOptions.slice();
  },
  applyDamage,
  normalAttack,
  moveHero,
  useSkill,
  activateSkill,
  get activeSkillIdx() { return activeSkillIdx; },
  get skillSub() { return skillSub; },
  heroSkills,
  heroPassives,
  grantDragonMove,
  dragonBreathArea,
  selectDragonMove,
  performDragonMove,
  get dragonMoveUnit() { return dragonMoveUnit; },
  setDodgeRoller(fn) { dodgeRoller = fn || Math.random; },
  get dodgeRoller() { return dodgeRoller; },
  /* ---- 雷电之主 / 行动预算 测试钩子 ---- */
  get turnActionsLeft() { return turnActionsLeft; },
  get turnActionsMax() { return turnActionsMax; },
  get turnActionUsed() { return turnActionUsed; },
  get selectedCell() { return selected ? { r: selected.r, c: selected.c } : null; },
  setTurnActions(left, used) { turnActionsLeft = left; turnActionUsed = !!used; },
  skillUsesLeft,
  unitSkills,
  isFreeSkill,
  get empowerTurnActive() { return empowerTurnActive; },
  get meteors() { return JSON.parse(JSON.stringify(meteors)); },
  get crosses() { return JSON.parse(JSON.stringify(crosses)); },
  canActNow,
  randomKnockback,
  endTurn,
  beginTurn,
  clearSelection,
  render,
  addLog,
  checkVictory,
  drawTalismanId,
  allocUnitUid() { return unitSeq++; },
  flush: render,
  /* 用紧凑规格快速摆盘：units = [{r,c,player,heroId,hp?,shield?,frozen?,cd?}] */
  setup(units, activePlayer, setupMeteors) {
    board = [];
    clearVisualFx();
    for (let r = 0; r < SIZE; r++) {
      const row = [];
      for (let c = 0; c < SIZE; c++) row.push(null);
      board.push(row);
    }
    phase = "battle";
    currentPlayer = activePlayer || 1;
    turnActionsMax = 1;
    turnActionsLeft = 1;
    turnActionUsed = false;
    winner = 0;
    unitSeq = 1;
    logs = [];
    if (window.BFX) window.BFX.clear(); // 新开一局：清空战场痕迹
    if (window.SFX) window.SFX.stopAll();
    inputLockUntil = 0;
    fx = [];
    turnActionUsed = false;
    talismanMode = null;
    talismanTargets = [];
    divineOffer = null;
    divineOfferDismissed = false;
    talismanBuff = { assaultPlayer: 0, guardPlayer: 0, guardTurns: 0 };
    extraMoves = 0;
    zhou=[];tricks={};graveyard = [];
    reviveOptions = [];
    mists = {};
    blackFlames = {};
    elementFields = [];
    elementFieldSeq = 0;
    meteors = Array.isArray(setupMeteors) ? JSON.parse(JSON.stringify(setupMeteors)) : [];
    meteorSeq = meteors.reduce((mx, m) => Math.max(mx, m.id || 0), 0);
    crosses = [];
    crossSeq = 0;
    timeAnchors = [];
    timeAnchorSeq = 0;
    holyDomains = [];
    holyDomainSeq = 0;
    undoLocked = false;
    history = [];
    historyBase = 0;
    // 对局统计 & 结算演出：重置（测试/新局共用）
    matchStats = { damage: { 1: 0, 2: 0 }, kills: { 1: 0, 2: 0 }, startedAt: Date.now(), endedAt: 0, lastKiller: null };
    clearVictoryTimers();
    victorySeq = { active: false, played: false, resultShown: false, timers: [] };
    if (window.BFX) window.BFX.victoryHide();
    const _skip1 = document.getElementById("victory-skip");
    if (_skip1) _skip1.classList.add("hidden");
    if (overlayStatsEl) overlayStatsEl.innerHTML = "";
    overlayEl.classList.add("hidden");
    clearSelection();
    for (const spec of units) {
      const def = heroDef(spec.heroId);
      const unit = {
        uid: unitSeq++,
        heroId: def.id,
        player: spec.player,
        hp: spec.hp != null ? spec.hp : def.hp,
        maxHp: def.hp,
        shield: spec.shield || 0,
        shieldLayers: spec.shieldLayers ? JSON.parse(JSON.stringify(spec.shieldLayers)) : [],
        frozen: spec.frozen || 0,
        swords: spec.swords != null ? spec.swords : (def.blades || 0),
        statuses: spec.statuses || {},
        timeStop: spec.timeStop ? JSON.parse(JSON.stringify(spec.timeStop)) : null,
        timeStopPending: spec.timeStopPending ? JSON.parse(JSON.stringify(spec.timeStopPending)) : [],
        skillTurnUsed: spec.skillTurnUsed ? JSON.parse(JSON.stringify(spec.skillTurnUsed)) : {},
        size: spec.size || 1,
        titanTurns: spec.titanTurns || 0,
        hammerBuff: !!spec.hammerBuff,
        guardMark: spec.guardMark ? JSON.parse(JSON.stringify(spec.guardMark)) : null,
        bondTargetUid: spec.bondTargetUid == null ? null : spec.bondTargetUid,
        bondGuardianUid: spec.bondGuardianUid == null ? null : spec.bondGuardianUid,
        elementsUsed: Array.isArray(spec.elementsUsed) ? spec.elementsUsed.slice() : [],
        wolfForm: spec.wolfForm === "wolf" ? "wolf" : "human",
        wolfHumanTargets: Array.isArray(spec.wolfHumanTargets) ? spec.wolfHumanTargets.slice() : [],
        wolfAttackChain: !!spec.wolfAttackChain,
        wolfActionsLeft: spec.wolfActionsLeft || 0,
        wolfDashStage: spec.wolfDashStage || 0,
        wolfDashAnchor: spec.wolfDashAnchor ? { r: spec.wolfDashAnchor.r, c: spec.wolfDashAnchor.c, uid: spec.wolfDashAnchor.uid || null } : null,
        wolfShiftGrantTurn: spec.wolfShiftGrantTurn || 0,
        wolfExtraUsed: !!spec.wolfExtraUsed,
        wolfKillRefresh: !!spec.wolfKillRefresh,
        dragonForm: ["ice", "fire"].includes(spec.dragonForm) ? spec.dragonForm : "human",
        dragonPending: !!spec.dragonPending,
        dragonAwakened: !!spec.dragonAwakened,
        dragonHumanUses: spec.dragonHumanUses != null ? spec.dragonHumanUses : 1,
        dragonDragonUses: spec.dragonDragonUses != null ? spec.dragonDragonUses : 1,
        soulDebt: spec.soulDebt || 0,
        inheritedElement: spec.inheritedElement || null,
        inheritedElementUsed: !!spec.inheritedElementUsed,
        elementLegacyUsed: !!spec.elementLegacyUsed,
        waterGuard: spec.waterGuard ? JSON.parse(JSON.stringify(spec.waterGuard)) : null,
        lockUsed: !!spec.lockUsed,
        sdStage: spec.sdStage || 0,
        dragonMoves: spec.dragonMoves || 0,
        empowerTurns: spec.empowerTurns || 0,
        chaseStage: spec.chaseStage || 0,
        chaseMark: spec.chaseMark || 0,
        guixiongUsed: !!spec.guixiongUsed,
        wxtStage: spec.wxtStage || 0,
        stealth: spec.stealth ? JSON.parse(JSON.stringify(spec.stealth)) : null,
        ravenBuff: !!spec.ravenBuff,
        ravenDouble: !!spec.ravenDouble,
        ravenDoubleUsed: !!spec.ravenDoubleUsed,
        metalBuff: !!spec.metalBuff,
        metalTide: spec.metalTide || 0,
        meditate: spec.meditate ? JSON.parse(JSON.stringify(spec.meditate)) : null,
        facing: Array.isArray(spec.facing) ? spec.facing.slice() : (spec.player === 1 ? [0, 1] : [0, -1]),
        rbStage: spec.rbStage || 0,
        rbBlade: spec.rbBlade ? { r: spec.rbBlade.r, c: spec.rbBlade.c } : null,
        rbDir: Array.isArray(spec.rbDir) ? spec.rbDir.slice() : null,
        crowForm: spec.crowForm ? JSON.parse(JSON.stringify(spec.crowForm)) : null,
        copiedSkill: spec.copiedSkill ? JSON.parse(JSON.stringify(spec.copiedSkill)) : null,
        copiedUses: spec.copiedUses != null ? spec.copiedUses : (spec.copiedSkill && spec.copiedSkill.uses != null ? spec.copiedSkill.uses : 0),
        copiedFrom: spec.copiedFrom ? JSON.parse(JSON.stringify(spec.copiedFrom)) : null,
        divineSkill: spec.divineSkill ? JSON.parse(JSON.stringify(spec.divineSkill)) : null,
        divineUses: spec.divineUses != null ? spec.divineUses : 0,
        divineFrom: spec.divineFrom ? JSON.parse(JSON.stringify(spec.divineFrom)) : null,
      };
      initUnitUses(unit, def);
      hydrateCopiedSkill(unit);
      if (spec.uses != null) unit.usesLeft = spec.uses;
      if (spec.usesArr) unit.usesArr = spec.usesArr.slice();
      board[spec.r][spec.c] = unit;
    }
    return board;
  },
  /* 选中某格并计算目标（用于测试技能目标） */
  select(r, c) {
    selected = { r, c };
    computeTargets();
    return { moveTargets: moveTargets.slice(), attackTargets: attackTargets.slice() };
  },
};
