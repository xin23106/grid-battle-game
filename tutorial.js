/* =========================================================================
 * 新手教程：使用真实战斗规则引擎的独立教学流程
 * 所有棋盘操作仍然走 game.js 的 onCellClick / handleBattle / useSkill /
 * useTalismanEffect / endTurn，不另写一套战斗结算。
 * ========================================================================= */
(function () {
  "use strict";

  const SAVE_KEY = "herochess.tutorial.v1";
  const $ = (id) => document.getElementById(id);
  const TUT = {
    active: false,
    finished: false,
    index: 0,
    scene: null,
    pending: false,
    pendingReset: false,
    hint: "",
    saved: null,
  };

  function readSaved() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== "object") return null;
      return obj;
    } catch (e) {
      return null;
    }
  }

  function writeSaved(patch) {
    const prev = readSaved() || {};
    const next = Object.assign({ step: 0, completed: false, skipped: false }, prev, patch || {});
    TUT.saved = next;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(next)); } catch (e) {}
    refreshFirstHint();
    return next;
  }

  function cell(r, c) {
    return window.GameAPI && window.GameAPI.board ? window.GameAPI.board[r][c] : null;
  }
  function hp(r, c) {
    const u = cell(r, c);
    return u ? u.hp : null;
  }
  function findUnit(heroId, player) {
    const b = window.GameAPI && window.GameAPI.board;
    if (!b) return null;
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        const u = b[r][c];
        if (u && u.heroId === heroId && u.player === player) return { r, c, u };
      }
    }
    return null;
  }
  function selectedAt(r, c) {
    const s = window.GameAPI.selectedCell;
    return !!(s && s.r === r && s.c === c);
  }
  function skillUses(r, c, idx) {
    const u = cell(r, c);
    if (!u || !window.GameAPI.skillUsesLeft) return null;
    return window.GameAPI.skillUsesLeft(u, idx);
  }
  function heroInfo(heroId) {
    return (window.GameAPI && window.GameAPI.HEROES || []).find((h) => h.id === heroId) || (typeof heroDef === "function" ? heroDef(heroId) : null);
  }
  function heroSkills(heroId) {
    const h = heroInfo(heroId);
    if (!h) return [];
    return [h.skill].concat(h.extraSkills || []).filter(Boolean);
  }
  function skillInfo(heroId, idx) {
    const s = heroSkills(heroId)[idx] || heroSkills(heroId)[0] || {};
    return {
      name: s.name || "技能",
      desc: s.desc || "",
      type: s.type || "",
      uses: s.uses == null ? "不限" : s.uses,
      free: !!(s.perTurn || s.free),
      icon: window.HeroVisuals && window.HeroVisuals.skillIcon ? window.HeroVisuals.skillIcon(s.type) : "✨",
      raw: s,
    };
  }
  function skillText(heroId, idx) {
    const s = skillInfo(heroId, idx);
    return '<span class="tut-skill-chip">' + s.icon + " <b>" + s.name + "</b> · " +
      (s.free ? "不耗步" : "耗步") + " · 次数 " + s.uses + "</span>";
  }
  function talismanNames() {
    return (window.GameAPI && window.GameAPI.TALISMANS || []).map((t) => t.icon + " " + t.name).join("、");
  }

  function base(units, opts) {
    opts = opts || {};
    window.GameAPI.setup(units, opts.turn || 1);
    window.GameAPI.setTalisman(1, opts.talisman || null);
    window.GameAPI.setTalismanUsed(1, false);
    window.GameAPI.setTalisman(2, null);
    window.GameAPI.setTalismanUsed(2, false);
    if (opts.actionsLeft != null || opts.actionUsed) {
      window.GameAPI.setTurnActions(opts.actionsLeft != null ? opts.actionsLeft : 1, !!opts.actionUsed);
    }
  }

  /* ---------------------------------------------------------------------
   * 教学棋盘场景。全部使用 GameAPI.setup() 的真实单位/真实回合状态。
   * ------------------------------------------------------------------- */
  const SCENES = {
    ch1: () => base([
      { r: 3, c: 1, player: 1, heroId: "knight" },
      { r: 4, c: 1, player: 1, heroId: "ranger" },
      { r: 0, c: 4, player: 2, heroId: "mage" },
      { r: 1, c: 4, player: 2, heroId: "guardian" },
    ]),
    ch2_turn: () => base([
      { r: 3, c: 1, player: 1, heroId: "knight" },
      { r: 1, c: 4, player: 2, heroId: "knight" },
    ], { actionsLeft: 0, actionUsed: true }),
    ch2_opponent: () => base([
      { r: 3, c: 1, player: 1, heroId: "knight" },
      { r: 1, c: 4, player: 2, heroId: "knight" },
    ], { turn: 2, actionsLeft: 1, actionUsed: false }),
    ch3_select: () => base([
      { r: 3, c: 1, player: 1, heroId: "knight" },
      { r: 1, c: 4, player: 2, heroId: "knight" },
    ]),
    ch3_attack: () => base([
      { r: 3, c: 2, player: 1, heroId: "knight" },
      { r: 2, c: 2, player: 2, heroId: "knight", hp: 5 },
    ]),
    ch3_kill: () => base([
      { r: 3, c: 2, player: 1, heroId: "knight" },
      { r: 2, c: 2, player: 2, heroId: "knight", hp: 1 },
    ]),
    ch4_a: () => base([
      { r: 2, c: 2, player: 1, heroId: "knight" },
      { r: 2, c: 4, player: 1, heroId: "guardian" },
      { r: 2, c: 3, player: 2, heroId: "knight", hp: 5 },
    ]),
    ch4_b: () => base([
      { r: 2, c: 2, player: 1, heroId: "knight" },
      { r: 1, c: 3, player: 1, heroId: "guardian" },
      { r: 2, c: 3, player: 2, heroId: "knight", hp: 5 },
      { r: 3, c: 3, player: 2, heroId: "guardian" },
    ]),
    ch4_c: () => base([
      { r: 1, c: 3, player: 1, heroId: "knight" },
      { r: 0, c: 3, player: 2, heroId: "knight", hp: 5 },
    ]),
    ch4_lone: () => base([
      { r: 2, c: 2, player: 1, heroId: "knight" },
      { r: 2, c: 4, player: 1, heroId: "guardian" },
      { r: 2, c: 3, player: 2, heroId: "lone", hp: 7 },
    ]),
    ch4_practice: () => base([
      { r: 4, c: 1, player: 1, heroId: "knight" },
      { r: 4, c: 3, player: 1, heroId: "guardian" },
      { r: 4, c: 2, player: 2, heroId: "knight", hp: 5 },
    ]),
    ch5: () => base([
      { r: 3, c: 1, player: 1, heroId: "ranger" },
      { r: 3, c: 4, player: 2, heroId: "knight", hp: 6 },
    ]),
    ch6_free: () => base([
      { r: 3, c: 2, player: 1, heroId: "knight" },
      { r: 2, c: 2, player: 2, heroId: "knight", hp: 5 },
      { r: 3, c: 3, player: 2, heroId: "ranger", hp: 5 },
    ]),
    ch6_cost: () => base([
      { r: 3, c: 1, player: 1, heroId: "ranger" },
      { r: 3, c: 4, player: 2, heroId: "knight", hp: 6 },
    ]),
    ch6_combo: () => base([
      { r: 3, c: 2, player: 1, heroId: "knight" },
      { r: 0, c: 0, player: 1, heroId: "ranger" },
      { r: 2, c: 2, player: 2, heroId: "knight", hp: 5 },
      { r: 3, c: 3, player: 2, heroId: "ranger", hp: 5 },
      { r: 0, c: 5, player: 2, heroId: "mage", hp: 5 },
    ]),
    ch7: () => base([
      { r: 3, c: 2, player: 1, heroId: "knight", hp: 5 },
      { r: 0, c: 5, player: 2, heroId: "knight" },
    ], { talisman: "heal" }),
    ch8_select: () => base([
      { r: 3, c: 2, player: 1, heroId: "knight" },
      { r: 0, c: 5, player: 2, heroId: "knight" },
    ]),
    ch8_move: () => base([
      { r: 3, c: 2, player: 1, heroId: "knight" },
      { r: 0, c: 5, player: 2, heroId: "knight" },
    ]),
    ch8_attack: () => base([
      { r: 3, c: 2, player: 1, heroId: "knight" },
      { r: 2, c: 2, player: 2, heroId: "knight", hp: 5 },
    ]),
    ch8_flank: () => base([
      { r: 4, c: 1, player: 1, heroId: "knight" },
      { r: 4, c: 3, player: 1, heroId: "guardian" },
      { r: 4, c: 2, player: 2, heroId: "knight", hp: 5 },
    ]),
    ch8_free: () => base([
      { r: 3, c: 2, player: 1, heroId: "knight" },
      { r: 2, c: 2, player: 2, heroId: "knight", hp: 5 },
      { r: 3, c: 3, player: 2, heroId: "ranger", hp: 5 },
    ]),
    ch8_cost: () => base([
      { r: 3, c: 1, player: 1, heroId: "ranger" },
      { r: 3, c: 4, player: 2, heroId: "knight", hp: 6 },
    ]),
    ch8_talisman: () => base([
      { r: 3, c: 2, player: 1, heroId: "knight", hp: 5 },
      { r: 0, c: 5, player: 2, heroId: "knight" },
    ], { talisman: "heal" }),
    ch8_end: () => base([
      { r: 3, c: 1, player: 1, heroId: "knight" },
      { r: 1, c: 4, player: 2, heroId: "knight" },
    ], { actionsLeft: 0, actionUsed: true }),
    ch9_star: () => {
      base([{ r: 3, c: 1, player: 1, heroId: "knight" }, { r: 1, c: 4, player: 2, heroId: "mage" }]);
      if (window.BoardScenes) window.BoardScenes.select("starfall", { announce: false });
      if (window.BattlefieldScenes) window.BattlefieldScenes.importState({ id:"starfall", round:3, turn:6, lava:[], starWarnings:[{r:3,c:1,turns:1},{r:1,c:4,turns:1},{r:2,c:2,turns:1},{r:4,c:3,turns:1}], bonusTalismans:{1:[],2:[]} }, "starfall");
    },
    ch9_lava: () => {
      base([{ r: 3, c: 1, player: 1, heroId: "knight" }, { r: 1, c: 4, player: 2, heroId: "mage" }]);
      if (window.BoardScenes) window.BoardScenes.select("ember", { announce: false });
      if (window.BattlefieldScenes) window.BattlefieldScenes.importState({ id:"ember", round:0, turn:0, lava:[{r:3,c:1},{r:0,c:2},{r:2,c:3},{r:4,c:4},{r:5,c:0}], starWarnings:[], bonusTalismans:{1:[],2:[]} }, "ember");
    },
    ch9_neutral: () => {
      base([{ r: 3, c: 1, player: 1, heroId: "knight" }, { r: 1, c: 4, player: 2, heroId: "mage" }]);
      const b = window.GameAPI.board;
      b[2][2] = { uid: window.GameAPI.allocUnitUid(), heroId:"jade_soldier", player:0, hp:2, maxHp:2, shield:0, shieldLayers:[], frozen:0, statuses:{}, skillTurnUsed:{}, usesArr:[], neutral:true, neutralKind:"jade_soldier", neutralNoFlank:true, active:true };
      b[0][0] = { uid: window.GameAPI.allocUnitUid(), heroId:"nether_lord", player:0, hp:4, maxHp:4, shield:0, shieldLayers:[], frozen:0, statuses:{}, skillTurnUsed:{}, usesArr:[], neutral:true, neutralKind:"nether_lord", neutralNoFlank:true, active:false };
      if (window.BoardScenes) window.BoardScenes.select("nether", { announce: false });
    },
    ch9_frost: () => {
      base([{ r: 3, c: 1, player: 1, heroId: "knight" }, { r: 1, c: 4, player: 2, heroId: "mage" }]);
      const b = window.GameAPI.board;
      [[0,1,1],[4,2,1],[0,4,2],[5,4,2]].forEach(([r,c,owner]) => { b[r][c] = { pillar:true, uid:window.GameAPI.allocUnitUid(), owner, turns:999, scenePillar:true }; });
      if (window.BoardScenes) window.BoardScenes.select("frost", { announce: false });
    },
  };

  const CHAPTERS = [
    {
      title: "第一章 · 认识战场",
      short: "认识战场",
      steps: [
        {
          scene: "ch1",
          html: "<b>欢迎来到 6×6 英雄战棋！</b><br>棋盘由 36 个格子组成：左侧是玩家1（蓝色）的半场，右侧是玩家2（红色）的半场。每个英雄占 1 格，头像旁的数字就是当前 <b>生命值</b>；生命降到 0 的英雄会阵亡，不能再行动。<br><br>本游戏的胜利目标是：<b>消灭对方的全部英雄</b>。先不用着急，我们从一个己方英雄开始认识界面。",
          highlight: () => ({ cells: [[3, 1], [4, 1], [0, 4], [1, 4]] }),
        },
        {
          scene: "ch1",
          html: "现在请点击高亮的己方英雄（蓝色阵营的 <b>骑士</b>）。点击后，右侧会显示英雄名称、生命值、技能栏和技能说明；棋盘下方也会出现可移动的蓝色格子和可攻击的橙色格子。",
          highlight: () => ({ cells: [[3, 1]] }),
          clickHint: (r, c) => (r === 3 && c === 1) ? "" : "请点击高亮的己方英雄（骑士）。",
          await: () => selectedAt(3, 1),
          mistakeText: "请点击高亮的己方英雄。",
        },
      ],
    },
    {
      title: "第二章 · 回合与行动",
      short: "回合与行动",
      steps: [
        {
          scene: "ch2_turn",
          html: "<b>双方轮流行动。</b>只有轮到自己的一方，才能正常移动、普通攻击或释放技能；右上角的「当前回合」会显示行动方。每回合通常只有 <b>1 次正常行动</b>，完成后点击「结束回合」交给对手。<br><br>为了让回合顺利交接，这里假设你已经完成了本回合行动。请点击右侧的「结束回合」按钮，观察回合切换动画。",
          highlight: () => ({ endTurn: true }),
          allowEndTurn: true,
          await: () => window.GameAPI.currentPlayer === 2,
          mistakeText: "请点击右侧的「结束回合」按钮。",
        },
        {
          scene: "ch2_opponent",
          html: "看到了吗？<b>现在轮到玩家2（红色）</b>。回合切换后，行动方改变，但不会自动替你操作对手。<br><br>有些特殊技能会在对方的回合触发，例如被动效果或反击；具体以英雄说明为准。点击「下一步」我们开始学习移动和普通攻击。",
          highlight: () => ({}),
        },
      ],
    },
    {
      title: "第三章 · 移动与普通攻击",
      short: "移动与普通攻击",
      steps: [
        {
          scene: "ch3_select",
          html: "<b>先选自己的英雄。</b>点击高亮的骑士，棋盘会用蓝圈标出合法的移动格，用橙圈标出普通攻击范围。普通攻击默认攻击 <b>相邻（上下左右）</b>的敌人；不同英雄可能有不同射程，例如天穹射手可以直线攻击 2 格。",
          highlight: () => ({ cells: [[3, 1]] }),
          clickHint: (r, c) => (r === 3 && c === 1) ? "" : "请先点击高亮的骑士。",
          await: () => selectedAt(3, 1),
        },
        {
          scene: "ch3_select",
          html: "现在请点击一个<b>蓝圈格子</b>移动骑士。移动会消耗本回合的正常行动；在正式对战中，移动前也要想清楚下一步由谁攻击、谁使用技能。",
          highlight: () => ({ cells: [[3, 1]] }),
          actionStep: true,
          mistakeText: "这一步需要点击蓝圈完成移动；已为你重置场景，请再试一次。",
          await: () => {
            const p = findUnit("knight", 1);
            return !!(p && !(p.r === 3 && p.c === 1));
          },
        },
        {
          scene: "ch3_attack",
          html: "接下来练习<b>普通攻击</b>。请先点击骑士，再点击橙色高亮的相邻敌人。普通攻击基础伤害是 1 点；如果目标被夹击，伤害会增加（下一章详细学习）。",
          highlight: () => ({ cells: [[3, 2], [2, 2]] }),
          await: () => hp(2, 2) === 4,
          actionStep: true,
          mistakeText: "请先用骑士普通攻击相邻敌人；移动或结束回合会消耗行动。已重置本步，请再试一次。",
          clickHint: (r, c) => (r === 3 && c === 2) || (r === 2 && c === 2) ? "" : "请点击骑士，再点击橙色高亮的相邻敌人。",
        },
        {
          scene: "ch3_kill",
          html: "当普通攻击<b>击败</b>敌人时，近战攻击者会占住被击败敌人的格子。请点击骑士，再攻击这个只有 1 点生命的敌人，观察骑士的位置变化。",
          highlight: () => ({ cells: [[3, 2], [2, 2]] }),
          await: () => {
            const u = cell(2, 2);
            return !!(u && u.player === 1 && u.heroId === "knight" && !cell(3, 2));
          },
          actionStep: true,
          mistakeText: "请用骑士攻击这个 1 生命敌人，完成击败并占格。已重置本步。",
          clickHint: (r, c) => (r === 3 && c === 2) || (r === 2 && c === 2) ? "" : "请点击骑士，再点击高亮的敌人。",
        },
      ],
    },
    {
      title: "第四章 · 夹击机制",
      short: "夹击机制",
      steps: [
        {
          scene: "ch4_a",
          html: "<b>夹击是本游戏的核心规则：</b>目标相邻的每个敌方英雄算 1 个夹击方向；紧贴棋盘边界（墙）也算 1 个方向。只要目标相邻至少有 1 名敌人，并且方向总数达到 <b>2</b>，就形成夹击。<br><br>夹击额外伤害 = 夹击方向数 − 1：2 个方向 +1，3 个 +2，4 个 +3。注意：<b>技能不享受夹击加成</b>，夹击只作用于普通攻击。<br><br>下方两名己方英雄站在敌人左右两侧；先阅读，然后点击「下一步」亲自攻击。",
          highlight: () => ({ cells: [[2, 2], [2, 4]], flank: [[2, 3]] }),
        },
        {
          scene: "ch4_a",
          html: "<b>场景 A：成功夹击。</b>目标左右两侧都有己方英雄，形成 2 个夹击方向。请先点击其中一个己方英雄，再攻击中间的敌人。观察它受到的伤害：普通攻击 1 + 夹击 1 = <b>2 点</b>。",
          highlight: () => ({ cells: [[2, 2], [2, 4]], flank: [[2, 3]] }),
          await: () => hp(2, 3) === 3,
          actionStep: true,
          mistakeText: "请用两侧的己方英雄攻击中间的敌人，触发 2 点夹击伤害。已重置本步，请再试一次。",
          clickHint: (r, c) => (r === 2 && (c === 2 || c === 3 || c === 4)) ? "" : "请点击两侧的己方英雄，再点击中间的敌人。",
        },
        {
          scene: "ch4_b",
          html: "<b>场景 B：队友保护。</b>目标虽然被左右夹住，但它下方紧挨着一名未被夹击的队友。根据规则，<b>相邻队友会保护它</b>，让夹击无效。<br><br>请用上方/左侧的己方英雄攻击目标，观察伤害：只有普通攻击的 <b>1 点</b>，不会获得夹击加成。",
          highlight: () => ({ cells: [[2, 2], [1, 3]], flank: [[2, 3]], protect: [[3, 3]] }),
          await: () => hp(2, 3) === 4,
          actionStep: true,
          mistakeText: "请攻击中间的目标，观察队友保护下只有 1 点伤害。已重置本步。",
          clickHint: (r, c) => (r === 2 && c === 2) || (r === 1 && c === 3) || (r === 2 && c === 3) ? "" : "请点击己方英雄，再点击中间被保护的目标。",
        },
        {
          scene: "ch4_c",
          html: "<b>场景 C：墙壁参与夹击。</b>目标在最上方一行，紧贴上边界。己方英雄从下方相邻攻击时：敌人占 1 个方向，棋盘外墙占 1 个方向，共 2 个方向，仍然可以形成夹击。<br><br>请点击己方骑士并攻击上方目标，观察它受到 <b>2 点</b>伤害。",
          highlight: () => ({ cells: [[1, 3]], flank: [[0, 3]] }),
          await: () => hp(0, 3) === 3,
          actionStep: true,
          mistakeText: "请用骑士从下方攻击贴墙的敌人，触发墙壁夹击。已重置本步。",
          clickHint: (r, c) => (r === 1 && c === 3) || (r === 0 && c === 3) ? "" : "请点击己方骑士，再点击上方贴墙的敌人。",
        },
        {
          scene: "ch4_lone",
          html: "<b>孤胆侠免疫夹击。</b>孤胆侠在九宫格内没有队友时会激活「孤胆」，其中一条效果就是免疫夹击加成。<br><br>请用两侧己方英雄攻击中间的孤胆侠，看看它的生命值只减少 <b>1 点</b>。",
          highlight: () => ({ cells: [[2, 2], [2, 4]], flank: [[2, 3]] }),
          await: () => hp(2, 3) === 6,
          actionStep: true,
          mistakeText: "请攻击中间的孤胆侠，观察免疫夹击后的 1 点伤害。已重置本步。",
          clickHint: (r, c) => (r === 2 && (c === 2 || c === 3 || c === 4)) ? "" : "请点击己方英雄，再点击中间的孤胆侠。",
        },
        {
          scene: "ch4_practice",
          html: "<b>轮到你完成一次夹击了。</b>这是一个新的棋盘布局：两名己方英雄在下方两侧，中间夹着敌人。请选择一名己方英雄，再攻击中间的敌人，完成一次成功的夹击（造成 2 点伤害）。<br><br>如果点错了，会给出提示并允许你重新尝试。",
          highlight: () => ({ cells: [[4, 1], [4, 3]], flank: [[4, 2]] }),
          await: () => hp(4, 2) === 3,
          actionStep: true,
          mistakeText: "这次没有完成夹击。请先选两侧的己方英雄，再攻击中间的敌人。已重置场景。",
          clickHint: (r, c) => (r === 4 && (c === 1 || c === 2 || c === 3)) ? "" : "请点击下方两侧的己方英雄，再点击中间的敌人。",
        },
      ],
    },
    {
      title: "第五章 · 技能系统",
      short: "技能系统",
      steps: [
        {
          scene: "ch5",
          html: "<b>技能栏</b>会显示英雄的所有技能。技能通常有名称、图标、说明和整局 <b>使用次数</b>，并标明是否消耗行动。<br><br>天穹射手有两个技能：<br>" + skillText("ranger", 0) + "<br>" + skillText("ranger", 1) + "<br><br>先点击天穹射手，再点击「穿云箭」技能图标；右侧会显示可用目标。",
          highlight: () => ({ cells: [[3, 1]], skills: [0] }),
          await: () => selectedAt(3, 1) && window.GameAPI.skillMode && window.GameAPI.activeSkillIdx === 0,
          actionStep: true,
          mistakeText: "请先选中天穹射手，并点击「穿云箭」技能图标。已重置本步。",
          clickHint: (r, c) => (r === 3 && c === 1) ? "" : "请点击高亮的天穹射手。",
        },
        {
          scene: "ch5",
          html: "现在请点击高亮的目标，释放 <b>穿云箭</b>。释放后注意两个数字：射手技能的剩余次数会从 2 变成 1；因为它是<b>耗步技能</b>，本回合剩余行动也会减少。",
          highlight: () => ({ cells: [[3, 4]] }),
          await: () => skillUses(3, 1, 0) === 1 && window.GameAPI.turnActionsLeft === 0,
          actionStep: true,
          mistakeText: "请点击高亮敌人释放穿云箭。已重置本步。",
          clickHint: (r, c) => (r === 3 && c === 4) ? "" : "请点击高亮的敌人。",
        },
      ],
    },
    {
      title: "第六章 · 耗步与不耗步技能",
      short: "耗步 / 不耗步",
      steps: [
        {
          scene: "ch6_free",
          html: "<b>场景 A：不耗步技能。</b>" + skillText("knight", 0) + "<br>「横扫」的 <code>free</code> 标记为不耗步：使用后不会占用本回合的正常行动，但仍会消耗 1 次技能使用次数。<br><br>请点击骑士，点击「横扫」，再点击高亮的相邻敌人。",
          highlight: () => ({ cells: [[3, 2]], skills: [0], flank: [[2, 2], [3, 3]] }),
          await: () => selectedAt(3, 2) && window.GameAPI.skillMode && window.GameAPI.activeSkillIdx === 0,
          actionStep: true,
          mistakeText: "请先选中骑士并点击「横扫」技能。已重置本步。",
          clickHint: (r, c) => (r === 3 && c === 2) ? "" : "请点击高亮的骑士。",
        },
        {
          scene: "ch6_free",
          html: "点击任意一个高亮的相邻敌人，释放<b>不耗步</b>的横扫。观察：敌人生命减少；骑士的技能次数从 3 变成 2；但本回合的剩余行动仍然保持 <b>1</b>。",
          highlight: () => ({ skills: [0], flank: [[2, 2], [3, 3]] }),
          await: () => skillUses(3, 2, 0) === 2 && window.GameAPI.turnActionsLeft === 1,
          actionStep: true,
          mistakeText: "请点击高亮敌人释放横扫。已重置本步。",
          clickHint: (r, c) => (r === 2 && c === 2) || (r === 3 && c === 3) ? "" : "请点击高亮的相邻敌人。",
        },
        {
          scene: "ch6_cost",
          html: "<b>场景 B：耗步技能。</b>" + skillText("ranger", 0) + "<br>穿云箭没有不耗步标记，因此会占用本回合的正常行动。步数不足时不能释放需要耗步的技能。<br><br>请点击天穹射手，再点击「穿云箭」技能图标。",
          highlight: () => ({ cells: [[3, 1]], skills: [0] }),
          await: () => selectedAt(3, 1) && window.GameAPI.skillMode && window.GameAPI.activeSkillIdx === 0,
          actionStep: true,
          mistakeText: "请先选中天穹射手并点击「穿云箭」。已重置本步。",
          clickHint: (r, c) => (r === 3 && c === 1) ? "" : "请点击高亮的天穹射手。",
        },
        {
          scene: "ch6_cost",
          html: "点击高亮敌人释放<b>耗步</b>的穿云箭。观察：技能次数从 2 变成 1，同时本回合剩余行动从 1 变成 <b>0</b>，不能再进行其他正常行动。",
          highlight: () => ({ cells: [[3, 4]] }),
          await: () => skillUses(3, 1, 0) === 1 && window.GameAPI.turnActionsLeft === 0,
          actionStep: true,
          mistakeText: "请点击高亮敌人释放穿云箭。已重置本步。",
          clickHint: (r, c) => (r === 3 && c === 4) ? "" : "请点击高亮的敌人。",
        },
        {
          scene: "ch6_combo",
          html: "<b>小练习：先不耗步，再耗步。</b>棋盘上有骑士和天穹射手两名己方英雄。请先让骑士释放「横扫」——它是<b>不耗步</b>技能，用完还能继续行动。<br><br>点击骑士 → 点击「横扫」→ 点击相邻敌人。",
          highlight: () => ({ cells: [[3, 2]], skills: [0], flank: [[2, 2], [3, 3]] }),
          await: () => skillUses(3, 2, 0) === 2 && window.GameAPI.turnActionsLeft === 1,
          actionStep: true,
          mistakeText: "请先完成骑士的「横扫」，之后才可以用耗步技能。已重置本步。",
        },
        {
          scene: "ch6_combo",
          html: "很好！骑士的横扫已经生效，本回合行动还剩 1 次。现在请点击<b>天穹射手</b>，使用耗步的「穿云箭」攻击同一行的敌人：点击射手 → 点击「穿云箭」→ 点击高亮敌人。",
          highlight: () => ({ cells: [[0, 0]], skills: [0] }),
          await: () => skillUses(0, 0, 0) === 1 && window.GameAPI.turnActionsLeft === 0,
          actionStep: true,
          mistakeText: "请用天穹射手的穿云箭完成耗步技能。已重置本步。",
        },
      ],
    },
    {
      title: "第七章 · 锦囊系统",
      short: "锦囊系统",
      steps: [
        {
          scene: "ch7",
          html: "<b>锦囊是对战中的特殊辅助效果。</b>每方开局会获得一张锦囊，满足条件时使用；锦囊可能影响伤害、行动、技能或英雄状态，通常不消耗行动步数。<br><br>当前游戏实际存在的锦囊有：" + talismanNames() + "。<br><br>本步使用「战地急救令」：选择一名生命未满的己方英雄，恢复 2 点生命。联机对战中，锦囊信息只对持有者本人可见，对手看不到具体名称和效果。点击「下一步」开始使用。",
          highlight: () => ({ talisman: true }),
          allowTalisman: false,
        },
        {
          scene: "ch7",
          html: "请点击左侧「我的锦囊」下的「使用锦囊」按钮，然后点击高亮的受伤骑士。观察：骑士的生命值恢复 2 点，锦囊变为已使用。这个练习只修改教学场景，不会影响正式对局的锦囊库存。",
          highlight: () => ({ cells: [[3, 2]], talisman: true }),
          allowTalisman: true,
          await: () => window.GameAPI.getTalismanUsed()[1] && hp(3, 2) === 7,
          mistakeText: "请先点击「使用锦囊」，再点击受伤的己方骑士。",
          clickHint: (r, c) => {
            if (r === 3 && c === 2) return "";
            if (!window.GameAPI.getTalismanUsed()[1]) return "请先点击左侧的「使用锦囊」按钮。";
            return "请点击高亮的受伤骑士。";
          },
        },
      ],
    },
    {
      title: "第八章 · 实战演练",
      short: "实战演练",
      steps: [
        {
          scene: "ch8_select",
          html: "最终演练开始！请依次完成下面的小任务，每个任务仍然遵循正式规则。<br><br><b>任务 1 / 8：选择英雄。</b>点击高亮的己方骑士。",
          highlight: () => ({ cells: [[3, 2]] }),
          await: () => selectedAt(3, 2),
          clickHint: (r, c) => (r === 3 && c === 2) ? "" : "请点击高亮的己方骑士。",
        },
        {
          scene: "ch8_move",
          html: "<b>任务 2 / 8：移动。</b>点击己方骑士，再点击任意蓝圈格子移动。",
          highlight: () => ({ cells: [[3, 2]] }),
          await: () => {
            const p = findUnit("knight", 1);
            return !!(p && !(p.r === 3 && p.c === 2));
          },
          actionStep: true,
          mistakeText: "请让骑士完成一次移动。已重置场景。",
        },
        {
          scene: "ch8_attack",
          html: "<b>任务 3 / 8：普通攻击。</b>点击己方骑士，再攻击相邻敌人，使敌人减少 1 点生命。",
          highlight: () => ({ cells: [[3, 2], [2, 2]] }),
          await: () => hp(2, 2) === 4,
          actionStep: true,
          mistakeText: "请用骑士普通攻击相邻敌人。已重置场景。",
        },
        {
          scene: "ch8_flank",
          html: "<b>任务 4 / 8：夹击。</b>两侧己方英雄夹住中间敌人。请选择一名己方英雄并攻击中间敌人，完成一次造成 2 点伤害的夹击。",
          highlight: () => ({ cells: [[4, 1], [4, 3]], flank: [[4, 2]] }),
          await: () => hp(4, 2) === 3,
          actionStep: true,
          mistakeText: "没有触发夹击。请从两侧己方英雄中选一名，攻击中间的敌人。已重置场景。",
        },
        {
          scene: "ch8_free",
          html: "<b>任务 5 / 8：不耗步技能。</b>点击骑士 → 点击「横扫」→ 点击相邻敌人。完成后本回合剩余行动仍为 1。",
          highlight: () => ({ cells: [[3, 2]], skills: [0], flank: [[2, 2], [3, 3]] }),
          await: () => skillUses(3, 2, 0) === 2 && window.GameAPI.turnActionsLeft === 1,
          actionStep: true,
          mistakeText: "请用骑士的「横扫」完成一次不耗步技能。已重置场景。",
        },
        {
          scene: "ch8_cost",
          html: "<b>任务 6 / 8：耗步技能。</b>点击天穹射手 → 点击「穿云箭」→ 点击高亮敌人。完成后本回合剩余行动变为 0。",
          highlight: () => ({ cells: [[3, 1]], skills: [0] }),
          await: () => skillUses(3, 1, 0) === 1 && window.GameAPI.turnActionsLeft === 0,
          actionStep: true,
          mistakeText: "请用天穹射手的「穿云箭」完成一次耗步技能。已重置场景。",
        },
        {
          scene: "ch8_talisman",
          html: "<b>任务 7 / 8：使用锦囊。</b>点击「使用锦囊」，再点击受伤的己方骑士，恢复 2 点生命。",
          highlight: () => ({ cells: [[3, 2]], talisman: true }),
          allowTalisman: true,
          await: () => window.GameAPI.getTalismanUsed()[1] && hp(3, 2) === 7,
          mistakeText: "请先点击「使用锦囊」，再点击受伤骑士。",
        },
        {
          scene: "ch8_end",
          html: "<b>任务 8 / 8：结束回合。</b>本回合行动已经完成，请点击右侧的「结束回合」，把行动权交给对手。完成后你就走完了完整的一局流程！",
          highlight: () => ({ endTurn: true }),
          allowEndTurn: true,
          await: () => window.GameAPI.currentPlayer === 2,
          mistakeText: "请点击右侧的「结束回合」。",
        },
      ],
    },
    {
      title: "第九章 · 战场场景",
      short: "战场场景",
      steps: [
        { scene:"ch9_star", html:"<b>星渊遗迹：</b>每经过 3 个完整回合，随机 4 格出现陨石预警；下一回合结束时陨石坠落，命中该格单位造成 1 点伤害，随后消失。预警格会显示 ☄ 和倒计时。", highlight:()=>({cells:[[3,1],[1,4],[2,2],[4,3]]}) },
        { scene:"ch9_lava", html:"<b>熔火圣殿：</b>开局生成 5 个永久岩浆格。英雄站在岩浆上结束自己的回合时受到 0.5 点伤害；岩浆不阻挡移动，但可能造成阵亡。", highlight:()=>({cells:[[3,1],[0,2],[2,3],[4,4],[5,0]]}) },
        { scene:"ch9_neutral", html:"<b>翡翠天庭：</b>每 4 个完整回合随机召唤 2 名 2 血翡翠士兵。它们属于第三方，每名都有独立移动和攻击，会追击最近的双方单位。<br><br><b>幽冥战场：</b>两名 4 血幽冥领主开局中立静止；谁先攻击，它就锁定谁追击。领主不吃夹击、也不提供夹击；击败领主会额外获得一张锦囊。", highlight:()=>({cells:[[2,2],[0,0]]}) },
        { scene:"ch9_frost", html:"<b>霜月雪原：</b>正式开战时，双方半场各随机生成 2 根永久石柱。石柱属于墙体，会阻挡普通移动、突进、传送和击退落点；合理利用它们可以封路或制造贴墙夹击。", highlight:()=>({cells:[[0,1],[4,2],[0,4],[5,4]]}) },
      ],
    },
  ];

  /* 展平为线性步骤，保存进度只需要一个 step 下标。 */
  const STEPS = [];
  CHAPTERS.forEach((ch, ci) => {
    ch.steps.forEach((st, si) => {
      st._chapter = ci;
      st._chapterStep = si;
      st._chapterSteps = ch.steps.length;
      st._index = STEPS.length;
      STEPS.push(st);
    });
  });

  function stepAt(i) {
    return STEPS[i] || null;
  }
  function chapterOfStep(step) {
    return CHAPTERS[step._chapter] || CHAPTERS[0];
  }
  function setHint(message) {
    TUT.hint = message || "";
    updateBar();
  }
  function hideDetail() {
    if (typeof hideUnitDetail === "function") {
      try { hideUnitDetail(); } catch (e) {}
    }
  }

  function goStep(index, force) {
    if (!TUT.active || TUT.finished) return;
    if (index >= STEPS.length) {
      completeTutorial();
      return;
    }
    const next = STEPS[Math.max(0, index)];
    TUT.pending = false;
    TUT.pendingReset = false;
    TUT.hint = "";
    TUT.index = next._index;
    if (force || TUT.scene !== next.scene) {
      hideDetail();
      const load = SCENES[next.scene];
      if (load) load();
      TUT.scene = next.scene;
    }
    writeSaved({ step: TUT.index, completed: false, skipped: false });
    window.GameAPI.render();
  }

  function updateBar(success) {
    if (!TUT.active) return;
    const step = stepAt(TUT.index);
    if (!step) return;
    const ch = chapterOfStep(step);
    const progressEl = $("tutorial-progress");
    const fillEl = $("tutorial-progress-fill");
    const textEl = $("tutorial-text");
    const hintEl = $("tutorial-hint");
    const nextBtn = $("tutorial-next");
    const prevBtn = $("tutorial-prev");
    if (progressEl) {
      progressEl.textContent = ch.title + " · 本章 " + (step._chapterStep + 1) + "/" + step._chapterSteps +
        " · 总进度 " + (TUT.index + 1) + "/" + STEPS.length;
    }
    if (fillEl) fillEl.style.width = Math.round(((TUT.index + 1) / STEPS.length) * 100) + "%";
    if (textEl) {
      const html = typeof step.html === "function" ? step.html() : step.html;
      textEl.innerHTML = html || "";
    }
    if (hintEl) {
      if (success) {
        hintEl.textContent = "✅ 完成得很好，继续下一步！";
        hintEl.className = "tutorial-hint success";
      } else if (TUT.hint) {
        hintEl.textContent = TUT.hint;
        hintEl.className = "tutorial-hint warn";
      } else {
        hintEl.textContent = "";
        hintEl.className = "tutorial-hint";
      }
    }
    if (nextBtn) nextBtn.classList.toggle("hidden", !!step.await);
    if (prevBtn) prevBtn.disabled = TUT.index <= 0;
  }

  function decorate(step) {
    const boardEl = $("board");
    if (boardEl) {
      boardEl.querySelectorAll(".cell.tutorial-target, .cell.tutorial-flank, .cell.tutorial-protect").forEach((el) => {
        el.classList.remove("tutorial-target", "tutorial-flank", "tutorial-protect");
      });
    }
    document.querySelectorAll(".skill-btn.tutorial-highlight").forEach((el) => el.classList.remove("tutorial-highlight"));
    const tzCard = $("talisman-card");
    const tzBtn = $("talisman-btn");
    if (tzCard) tzCard.classList.remove("tutorial-highlight");
    if (tzBtn) tzBtn.classList.remove("tutorial-highlight");
    const skip = $("skip-btn");
    if (skip) skip.classList.remove("tutorial-highlight");

    if (!step || !step.highlight) return;
    const h = typeof step.highlight === "function" ? step.highlight() : step.highlight;
    if (!h) return;
    if (boardEl) {
      const cells = boardEl.querySelectorAll(".cell");
      (h.cells || []).forEach(([r, c]) => {
        const el = cells[r * 6 + c];
        if (el) el.classList.add("tutorial-target");
      });
      (h.flank || []).forEach(([r, c]) => {
        const el = cells[r * 6 + c];
        if (el) el.classList.add("tutorial-flank");
      });
      (h.protect || []).forEach(([r, c]) => {
        const el = cells[r * 6 + c];
        if (el) el.classList.add("tutorial-protect");
      });
    }
    (h.skills || []).forEach((idx) => {
      const btn = document.querySelector('.skill-btn[data-skill-idx="' + idx + '"]');
      if (btn) btn.classList.add("tutorial-highlight");
    });
    if (h.talisman) {
      if (tzCard) tzCard.classList.add("tutorial-highlight");
      if (tzBtn) tzBtn.classList.add("tutorial-highlight");
    }
    if (h.endTurn && skip) skip.classList.add("tutorial-highlight");
  }

  function showMistake(message) {
    if (TUT.pendingReset || TUT.pending) return;
    TUT.pendingReset = true;
    TUT.hint = message || "这一步还没有按提示完成，已为你重置本步骤，请再试一次。";
    updateBar();
    const idx = TUT.index;
    setTimeout(() => {
      if (TUT.active && !TUT.finished && TUT.index === idx && TUT.pendingReset) {
        TUT.pendingReset = false;
        const keepHint = TUT.hint;
        goStep(idx, true);
        TUT.hint = keepHint;
        updateBar();
      }
    }, 2300);
  }

  function afterRender() {
    if (!TUT.active) return;
    const step = stepAt(TUT.index);
    if (!step) return;
    decorate(step);
    updateBar(!!TUT.pending);
    if (TUT.finished || TUT.pending || TUT.pendingReset) return;
    if (step.await && step.await()) {
      TUT.pending = true;
      TUT.hint = "";
      updateBar(true);
      const idx = TUT.index;
      setTimeout(() => {
        if (TUT.active && !TUT.finished && TUT.index === idx && TUT.pending) {
          TUT.pending = false;
          goStep(idx + 1, false);
        }
      }, 800);
      return;
    }
    if (step.actionStep && step.await) {
      const wrongAction = window.GameAPI.currentPlayer !== 1 || window.GameAPI.turnActionsLeft === 0;
      if (wrongAction) {
        showMistake(step.mistakeText || "这一步需要按提示执行正确操作；已为你重置本步骤，请再试一次。");
        return;
      }
    }
    if (step.stateHint) {
      const msg = step.stateHint();
      if (msg && msg !== TUT.hint) {
        TUT.hint = msg;
        updateBar();
      }
    }
  }

  function beforeClick(r, c) {
    if (!TUT.active || TUT.finished) return true;
    if (TUT.pending || TUT.pendingReset) return false;
    const step = stepAt(TUT.index);
    if (!step) return true;
    if (step.beforeClick) {
      const res = step.beforeClick(r, c);
      if (res === false) return false;
      if (typeof res === "string" && res) setHint(res);
    }
    if (step.clickHint) {
      const msg = step.clickHint(r, c);
      if (msg) setHint(msg);
    }
    return true;
  }

  function startFrom(index) {
    const saved = readSaved();
    const start = Math.max(0, Math.min(STEPS.length - 1, index || 0));
    TUT.active = true;
    TUT.finished = false;
    TUT.pending = false;
    TUT.pendingReset = false;
    TUT.hint = "";
    TUT.scene = null;
    TUT.index = start;
    $("tutorial-intro").classList.add("hidden");
    $("tutorial-complete").classList.add("hidden");
    if (typeof hideMenu === "function") hideMenu();
    document.body.classList.add("tutorial-mode");
    $("tutorial-bar").classList.remove("hidden");
    window.GameAPI.setMode("tutorial");
    writeSaved({ step: start, completed: false, skipped: false });
    goStep(start, true);
  }

  function exitToMenu() {
    TUT.active = false;
    TUT.finished = false;
    TUT.pending = false;
    TUT.pendingReset = false;
    TUT.hint = "";
    TUT.scene = null;
    document.body.classList.remove("tutorial-mode");
    const bar = $("tutorial-bar");
    if (bar) bar.classList.add("hidden");
    const intro = $("tutorial-intro");
    if (intro) intro.classList.add("hidden");
    const complete = $("tutorial-complete");
    if (complete) complete.classList.add("hidden");
    if (typeof hideUnitDetail === "function") hideUnitDetail();
    window.GameAPI.setMode("local");
    window.GameAPI.startLocal();
    if (typeof showMenu === "function") showMenu();
    refreshFirstHint();
  }

  function completeTutorial() {
    TUT.finished = true;
    TUT.pending = false;
    TUT.pendingReset = false;
    writeSaved({ step: STEPS.length - 1, completed: true, skipped: false });
    const bar = $("tutorial-bar");
    if (bar) bar.classList.add("hidden");
    $("tutorial-complete").classList.remove("hidden");
  }

  function refreshFirstHint() {
    const hint = $("tutorial-first-hint");
    if (!hint) return;
    const saved = readSaved();
    hint.classList.toggle("hidden", !!(saved && saved.completed));
  }

  function refreshIntro() {
    const saved = readSaved();
    const continueBtn = $("tutorial-continue");
    const label = $("tutorial-progress-label");
    const restartBtn = $("tutorial-restart");
    if (continueBtn) {
      const show = !!(saved && !saved.completed && saved.step > 0 && saved.step < STEPS.length);
      continueBtn.classList.toggle("hidden", !show);
      if (show && label) {
        const st = STEPS[saved.step];
        const ch = chapterOfStep(st);
        label.textContent = "（" + ch.title + " · 第 " + (st._chapterStep + 1) + " 步）";
      }
    }
    if (restartBtn) restartBtn.classList.toggle("hidden", !(saved && (saved.step > 0 || saved.completed)));
  }

  function openIntro() {
    refreshIntro();
    $("tutorial-intro").classList.remove("hidden");
  }
  function closeIntro() {
    $("tutorial-intro").classList.add("hidden");
  }

  function initTutorialUI() {
    TUT.saved = readSaved();
    refreshFirstHint();

    const menuTutorial = $("menu-tutorial-open");
    if (menuTutorial) menuTutorial.addEventListener("click", openIntro);
    const hintOpen = $("tutorial-hint-open");
    if (hintOpen) hintOpen.addEventListener("click", openIntro);
    const introClose = $("tutorial-intro-close");
    if (introClose) introClose.addEventListener("click", closeIntro);
    const introExit = $("tutorial-exit");
    if (introExit) introExit.addEventListener("click", closeIntro);

    const startBtn = $("tutorial-start");
    if (startBtn) startBtn.addEventListener("click", () => startFrom(0));
    const restartBtn = $("tutorial-restart");
    if (restartBtn) restartBtn.addEventListener("click", () => startFrom(0));
    const continueBtn = $("tutorial-continue");
    if (continueBtn) {
      continueBtn.addEventListener("click", () => {
        const saved = readSaved();
        const idx = saved && !saved.completed ? Math.max(0, Math.min(STEPS.length - 1, saved.step || 0)) : 0;
        startFrom(idx);
      });
    }
    const skipBtn = $("tutorial-skip");
    if (skipBtn) {
      skipBtn.addEventListener("click", () => {
        writeSaved({ step: 0, completed: true, skipped: true });
        closeIntro();
        refreshFirstHint();
      });
    }

    const prevBtn = $("tutorial-prev");
    if (prevBtn) prevBtn.addEventListener("click", () => goStep(TUT.index - 1, true));
    const nextBtn = $("tutorial-next");
    if (nextBtn) nextBtn.addEventListener("click", () => {
      const step = stepAt(TUT.index);
      if (step && !step.await) goStep(TUT.index + 1, false);
    });
    const skipStep = $("tutorial-skip-step");
    if (skipStep) skipStep.addEventListener("click", () => goStep(TUT.index + 1, true));
    const exitStep = $("tutorial-exit-step");
    if (exitStep) exitStep.addEventListener("click", exitToMenu);

    const again = $("tutorial-again");
    if (again) again.addEventListener("click", () => {
      const c = $("tutorial-complete");
      if (c) c.classList.add("hidden");
      startFrom(0);
    });
    const backMenu = $("tutorial-back-menu");
    if (backMenu) backMenu.addEventListener("click", exitToMenu);
    const startBattle = $("tutorial-start-battle");
    if (startBattle) {
      startBattle.addEventListener("click", () => {
        const c = $("tutorial-complete");
        if (c) c.classList.add("hidden");
        exitToMenu();
        window.GameAPI.startAI();
      });
    }

    // Block ending the turn outside the steps that explicitly teach ending a turn.
    const gameSkip = $("skip-btn");
    if (gameSkip) {
      gameSkip.addEventListener("click", (e) => {
        if (!TUT.active || TUT.finished) return;
        const step = stepAt(TUT.index);
        if (step && !step.allowEndTurn) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setHint("当前步骤还不需要结束回合，请按上方教程提示操作。");
        }
      }, true);
    }
    // Block using a talisman unless the current step is teaching talisman use.
    const gameTalisman = $("talisman-btn");
    if (gameTalisman) {
      gameTalisman.addEventListener("click", (e) => {
        if (!TUT.active || TUT.finished) return;
        const step = stepAt(TUT.index);
        if (step && !step.allowTalisman) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setHint("当前步骤不需要使用锦囊，请先按上方教程提示操作。");
        }
      }, true);
    }
  }

  window.GameTutorial = {
    get active() { return TUT.active; },
    beforeClick,
    afterRender,
    startFrom,
    exitToMenu,
    getIndex: () => TUT.index,
    getStepCount: () => STEPS.length,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initTutorialUI);
  } else {
    initTutorialUI();
  }
})();
