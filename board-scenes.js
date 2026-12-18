(() => {
  "use strict";
  const scenes = [
    { id: "starfall", name: "星渊遗迹" },
    { id: "ember", name: "熔火圣殿" },
    { id: "jade", name: "翡翠天庭" },
    { id: "frost", name: "霜月雪原" },
    { id: "nether", name: "幽冥战场" },
  ];
  const classes = scenes.map((scene) => `scene-${scene.id}`);
  let current = "";
  let announceTimer = 0;

  function readLast() {
    try { return sessionStorage.getItem("hero-chess.board-scene") || ""; }
    catch (_) { return current; }
  }

  function next(options = {}) {
    const wrap = document.querySelector(".board-wrap");
    if (!wrap) return null;
    const last = current || readLast();
    const pool = scenes.filter((scene) => scene.id !== last);
    const chosen = pool[Math.floor(Math.random() * pool.length)] || scenes[0];
    current = chosen.id;
    try { sessionStorage.setItem("hero-chess.board-scene", chosen.id); } catch (_) {}

    wrap.classList.remove(...classes);
    // 强制下一帧再挂新主题，让连续开局也有平滑换景。
    requestAnimationFrame(() => wrap.classList.add(`scene-${chosen.id}`));
    wrap.dataset.scene = chosen.id;
    wrap.setAttribute("aria-label", `当前战场：${chosen.name}`);

    if (options.announce !== false) {
      let badge = wrap.querySelector(".scene-announcer");
      if (!badge) {
        badge = document.createElement("div");
        badge.className = "scene-announcer";
        badge.setAttribute("aria-live", "polite");
        wrap.appendChild(badge);
      }
      badge.innerHTML = `<small>战场降临</small>${chosen.name}`;
      badge.classList.remove("show");
      void badge.offsetWidth;
      badge.classList.add("show");
      clearTimeout(announceTimer);
      announceTimer = setTimeout(() => badge.classList.remove("show"), 2000);
    }
    return { ...chosen };
  }

  function select(id, options = {}) {
    const scene = scenes.find((item) => item.id === id);
    const wrap = document.querySelector(".board-wrap");
    if (!scene || !wrap) return null;
    current = scene.id;
    try { sessionStorage.setItem("hero-chess.board-scene", scene.id); } catch (_) {}
    wrap.classList.remove(...classes);
    wrap.classList.add(`scene-${scene.id}`);
    wrap.dataset.scene = scene.id;
    wrap.setAttribute("aria-label", `当前战场：${scene.name}`);
    if (options.announce !== false) {
      let badge = wrap.querySelector(".scene-announcer");
      if (!badge) {
        badge = document.createElement("div");
        badge.className = "scene-announcer";
        wrap.appendChild(badge);
      }
      badge.innerHTML = `<small>战场降临</small>${scene.name}`;
      badge.classList.remove("show");
      void badge.offsetWidth;
      badge.classList.add("show");
    }
    return { ...scene };
  }

  window.BoardScenes = { next, select, current: () => current, list: () => scenes.map((scene) => ({ ...scene })) };
})();
