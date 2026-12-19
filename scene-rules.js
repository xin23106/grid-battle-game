/* 战场场景规则（本地 / AI）；联机状态由服务器权威同步。 */
(() => {
  "use strict";
  const SIZE = 6;
  const DIRS = [[-1,0],[1,0],[0,-1],[0,1]];
  let state = freshState();

  function freshState() {
    return { id: "", round: 0, turn: 0, lava: [], starWarnings: [], bonusTalismans: { 1: [], 2: [] } };
  }
  const api = () => window.GameAPI;
  const board = () => api().board;
  const inB = (r,c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;
  const key = (r,c) => `${r}_${c}`;
  const allCells = () => Array.from({length:SIZE*SIZE},(_,i)=>({r:Math.floor(i/SIZE),c:i%SIZE}));
  const unit = (cell) => !!cell && !cell.sword && !cell.pillar && !cell.hammer && !cell.titanPart;
  const posOf = (u) => api().findPos(u);
  function log(text) { api().addLog(text); }
  function emptyCells(filter) {
    const out = [];
    for (let r=0;r<SIZE;r++) for (let c=0;c<SIZE;c++) if (!board()[r][c] && (!filter || filter(r,c))) out.push({r,c});
    return out;
  }
  function sample(list, n) {
    const pool = list.slice(), out = [];
    while (pool.length && out.length < n) out.push(pool.splice(Math.floor(Math.random()*pool.length),1)[0]);
    return out;
  }
  function sceneId() {
    return (window.BoardScenes && window.BoardScenes.current()) || document.querySelector(".board-wrap")?.dataset.scene || "starfall";
  }
  function makeNeutral(kind, hp) {
    return {
      uid: api().allocUnitUid(), heroId: kind, player: 0, hp, maxHp: hp, shield: 0, shieldLayers: [], frozen: 0,
      statuses: {}, skillTurnUsed: {}, usesLeft: 0, usesArr: [], swords: 0,
      neutral: true, neutralKind: kind, neutralNoFlank: true, active: false, targetUid: 0,
    };
  }
  function placeNeutral(kind, hp, cell) {
    if (!cell || board()[cell.r][cell.c]) return null;
    const u = makeNeutral(kind, hp);
    board()[cell.r][cell.c] = u;
    return u;
  }
  function makePillar(cell, owner) {
    if (!cell || board()[cell.r][cell.c]) return;
    board()[cell.r][cell.c] = { pillar: true, uid: api().allocUnitUid(), owner, turns: 999, scenePillar: true };
  }

  function start() {
    if (api().gameMode === "online") return;
    state = freshState();
    state.id = sceneId();
    if (state.id === "ember") {
      state.lava = sample(emptyCells(), 5);
      log("🌋 熔火圣殿：战场生成 5 个岩浆格；英雄站在上面结束自己的回合时受到 0.5 点伤害。");
    } else if (state.id === "frost") {
      sample(emptyCells((r,c)=>c<3),2).forEach((p)=>makePillar(p,1));
      sample(emptyCells((r,c)=>c>=3),2).forEach((p)=>makePillar(p,2));
      log("❄ 霜月雪原：双方半场各升起 2 根永久冰霜石柱。");
    } else if (state.id === "nether") {
      const tl = emptyCells().sort((a,b)=>(a.r+a.c)-(b.r+b.c))[0];
      const br = emptyCells().sort((a,b)=>(b.r+b.c)-(a.r+a.c))[0];
      placeNeutral("nether_lord",4,tl); placeNeutral("nether_lord",4,br);
      log("👹 幽冥战场：两名 4 血幽冥领主降临；未受攻击前保持中立与静止。");
    }
    decorate();
  }

  function beforeTurnEnd(player) {
    if (api().gameMode === "online" || api().phase !== "battle") return;
    if (state.id === "ember") {
      const lava = new Set(state.lava.map((p)=>key(p.r,p.c)));
      for (const u of board().flat().filter((v)=>unit(v) && v.player===player)) {
        const p=posOf(u); if (!p || !(api().titanCells?.(u) || [[p.r,p.c]]).some(([r,c])=>lava.has(key(r,c)))) continue;
        log(`🌋 岩浆灼烧：${u.player ? "玩家"+u.player+"·" : ""}英雄 受到 0.5 点伤害。`);
        api().applyDamage(u,.5,"scene",null);
      }
    }
    if (state.id === "starfall" && state.starWarnings.length) {
      const due = [];
      // Count each side once, even when a march card grants consecutive turns.
      for (const w of state.starWarnings) {
        w.pending = (w.pending || [1, 2]).filter(id => id !== player);
        w.turns = w.pending.length;
        if (!w.turns) due.push(w);
      }
      const impacted = new Set();
      for (const w of due) {
        const target = api().unitAt?.(w.r,w.c) || board()[w.r][w.c];
        if (impacted.has(target)) {
          window.BFX?.meteorImpact?.({r:w.r,c:w.c,cells:[[w.r,w.c]],owner:0});
          continue;
        }
        if (unit(target)) impacted.add(target);
        log(`☄ 星渊陨石坠落在 (${w.r+1},${w.c+1})${unit(target) ? "，造成 1 点伤害" : "，落点无人"}。`);
        if (window.BFX?.meteorImpact) window.BFX.meteorImpact({r:w.r,c:w.c,cells:[[w.r,w.c]],owner:0});
        if (unit(target)) api().applyDamage(target,1,"scene",null);
      }
      state.starWarnings = state.starWarnings.filter((w)=>!due.includes(w));
    }
  }

  function afterTurnEnd(endedPlayer) {
    if (api().gameMode === "online" || api().phase !== "battle") return;
    state.turn += 1;
    if (endedPlayer !== 2) return;
    state.round += 1;
    if (state.id === "starfall" && state.round % 3 === 0) {
      state.starWarnings = sample(allCells(),4).map((p)=>({...p,turns:2,pending:[1,2]}));
      log("☄ 星渊异动：4 个格子出现陨石预警，双方各结束一个回合后坠落，命中造成 1 点伤害。");
    }
    if (state.id === "nether") neutralPhase();
  }

  function candidatesFor(u) {
    if (u.neutralKind === "nether_lord") {
      if (!u.active || !u.targetUid) return [];
      const t = board().flat().find((v)=>unit(v)&&v.uid===u.targetUid);
      return t ? [t] : [];
    }
    return board().flat().filter((v)=>unit(v)&&v!==u&&v.player!==0);
  }
  function nearest(u) {
    const p=posOf(u); if (!p) return null;
    return candidatesFor(u).map((t)=>({t,p:posOf(t)})).filter(x=>x.p)
      .sort((a,b)=>(Math.abs(a.p.r-p.r)+Math.abs(a.p.c-p.c))-(Math.abs(b.p.r-p.r)+Math.abs(b.p.c-p.c)))[0] || null;
  }
  function neutralPhase() {
    const neutrals=board().flat().filter((u)=>unit(u)&&u.player===0&&u.active).slice();
    for (const u of neutrals) {
      const p=posOf(u), hit=nearest(u); if (!p || !hit) continue;
      let d=Math.abs(hit.p.r-p.r)+Math.abs(hit.p.c-p.c);
      if (d>1) {
        const steps=DIRS.map(([dr,dc])=>({r:p.r+dr,c:p.c+dc})).filter(q=>inB(q.r,q.c)&&!board()[q.r][q.c])
          .sort((a,b)=>(Math.abs(a.r-hit.p.r)+Math.abs(a.c-hit.p.c))-(Math.abs(b.r-hit.p.r)+Math.abs(b.c-hit.p.c)));
        if (steps[0]) { board()[steps[0].r][steps[0].c]=u; board()[p.r][p.c]=null; }
      }
      const np=posOf(u), tp=posOf(hit.t); d=np&&tp?Math.abs(np.r-tp.r)+Math.abs(np.c-tp.c):99;
      if (d===1) {
        log(`👹 幽冥领主 攻击目标，造成 1 点伤害。`);
        api().applyDamage(hit.t,1,"scene",u);
      }
    }
  }

  function onDamage(target, source) {
    if (!target || target.neutralKind!=="nether_lord" || target.active || !source || source.player===0) return;
    target.active=true; target.targetUid=source.uid;
    log(`👹 幽冥领主被激怒，锁定攻击者并开始追击！`);
  }
  function grantTalisman(player) {
    if (player!==1&&player!==2) return;
    const id=api().drawTalismanId();
    const occupied=api().getTalisman(player) && !api().getTalismanUsed()[player];
    if (occupied) state.bonusTalismans[player].push(id);
    else api().setTalisman(player,id);
    log(`🎴 击败幽冥领主：玩家${player} 获得一张额外锦囊。`);
  }
  function afterTalismanUse(player) {
    const q=state.bonusTalismans[player] || [];
    if (!q.length) return;
    const id=q.shift();
    setTimeout(()=>{ api().setTalisman(player,id); log(`🎴 幽冥战利品：玩家${player} 的额外锦囊已进入手牌。`); api().render(); },0);
  }
  function onDeath(target, source, pos) {
    if (!target || !target.neutral) return false;
    board()[pos.r][pos.c]=null;
    if (target.neutralKind==="nether_lord" && source) grantTalisman(source.player);
    log(`👹 幽冥领主 被击败。`);
    if (window.BFX) window.BFX.death({r:pos.r,c:pos.c,color:target.neutralKind==="nether_lord"?"#a855f7":"#34d399"});
    return true;
  }

  function decorate() {
    const cells=document.querySelectorAll("#board .cell"); if (cells.length!==36) return;
    for (const p of state.lava) {
      const c=cells[p.r*SIZE+p.c]; if (!c) continue; c.classList.add("scene-lava-cell");
      const el=document.createElement("span"); el.className="scene-lava"; el.innerHTML="<i></i><i></i><i></i>"; c.prepend(el);
    }
    for (const w of state.starWarnings) {
      const c=cells[w.r*SIZE+w.c]; if (!c) continue; c.classList.add("scene-meteor-cell");
      const el=document.createElement("span"); el.className="scene-meteor"; el.title=w.turns===2?"双方各结束一个回合后坠落":"另一方结束回合后坠落"; el.innerHTML=`<b>☄</b><small>${w.turns}</small>`; c.appendChild(el);
    }
    cells.forEach((c,i) => {
      const u=board()[Math.floor(i/SIZE)]?.[i%SIZE];
      if (u?.neutralKind) c.classList.add("scene-neutral",`scene-neutral-${u.neutralKind}`);
    });
    const wrap=document.querySelector('.board-wrap');
    if(wrap){
      let badge=wrap.querySelector('.scene-rule-badge');
      if(!badge){badge=document.createElement('div');badge.className='scene-rule-badge';wrap.appendChild(badge);}
      const text={starfall:'每3轮预警4格 · 双方各行动一回合后落下',ember:'5格岩浆 · 回合末-0.5',frost:'双方各2根永久石柱',nether:'4血领主 · 击败得锦囊'}[state.id]||'';
      badge.innerHTML=`<b>场景规则</b><span>${text}</span><small>第 ${state.round||0} 回合</small>`;
    }
  }

  function importState(next,id) {
    if (!next) return;
    state=JSON.parse(JSON.stringify(next));
    if (id && window.BoardScenes) window.BoardScenes.select(id,{announce:false});
  }
  window.BattlefieldScenes={start,beforeTurnEnd,afterTurnEnd,onDamage,onDeath,afterTalismanUse,decorate,importState,getState:()=>JSON.parse(JSON.stringify(state))};
})();
