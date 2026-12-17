/* Cosmetic relic layer: observes real rendered board only; never changes game state. */
(() => {
  "use strict";
  const bfx = window.BFX;
  if (!bfx) return;
  const originalSync = bfx.sync, originalClear = bfx.clear, originalSetOptions = bfx.setOptions;
  const assets = {cross:"relic-cross.webp?v=1", sword:"relic-sword.webp?v=1"};
  const ready = {cross:false,sword:false};
  const live = new Set();
  let last = null;
  const now = () => performance.now();
  const motion = () => {
    const opt = bfx.options || {};
    return opt.enabled !== false && !opt.reduce && !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  };
  const speed = () => Math.max(.5,Math.min(2,Number(bfx.options?.speed)||1));
  const key = (idx,type) => idx+":"+type;
  function removeFx(el) { if(!el)return; clearTimeout(el._relicTimer); el.remove(); live.delete(el); }
  function reset() { last=null;for(const el of live) removeFx(el);live.clear(); }
  function animateFx(cell, type, entering){
    if(!motion() || !ready[type] || live.size>=16) return;
    const wrap=cell.closest(".board-wrap");
    if(!wrap) return;
    const box=cell.getBoundingClientRect(), frame=wrap.getBoundingClientRect();
    if(box.width<1||box.height<1)return;
    const e=document.createElement("span");
    e.className="relic-transition relic-"+type+" "+(entering?"relic-appear":"relic-vanish");
    e.setAttribute("aria-hidden","true");
    Object.assign(e.style,{left:(box.left-frame.left)+"px",top:(box.top-frame.top)+"px",width:box.width+"px",height:box.height+"px"});
    e.style.setProperty("--relic-duration",(entering?720:680)/speed()+"ms");
    e.style.setProperty("--relic-image","url("+assets[type]+")");
    for(let i=0;i<9;i++){
      const p=document.createElement("i");
      p.className="relic-spark";
      const a=(i/9)*Math.PI*2+.24;
      p.style.setProperty("--dx",Math.cos(a)*(box.width*.30+((i*13)%8))+"px");
      p.style.setProperty("--dy",(Math.sin(a)*box.height*.30-(type==="cross"?box.height*.12:0))+"px");
      p.style.setProperty("--spark-delay",Math.round(i*15/speed())+"ms");
      e.appendChild(p);
    }
    const ring=document.createElement("b");ring.className="relic-impact-ring";e.appendChild(ring);
    if(!entering){const shade=document.createElement("b");shade.className="relic-fading-art";e.appendChild(shade);}
    wrap.appendChild(e);
    live.add(e);e._relicTimer=setTimeout(()=>removeFx(e),Math.ceil(950/speed()));
  }
  function apply(cell, el, type, count, birth){
    if(!ready[type])return;
    el.classList.add("relic-art","relic-"+type);
    cell.classList.add("relic-present");
    if(type==="cross"){
      cell.classList.add("relic-cross-cell");
      el.dataset.count=String(count);
      el.classList.toggle("relic-corner",!!cell.querySelector(".unit,.sword-obj,.hammer-obj,.pillar-obj,.mirror-obj")||cell.classList.contains("titan-part-cell"));
    }
    if(!motion()){el.classList.remove("relic-idle","relic-drop");return;}
    const age=(now()-birth)*speed();
    el.style.setProperty("--relic-speed",String(speed()));
    el.style.setProperty("--relic-idle-delay",(-((now()*speed())%3000)/speed())+"ms");
    el.style.setProperty("--relic-drop-delay",(-Math.max(0,age)/speed())+"ms");
    el.style.setProperty("--relic-drop-duration",720/speed()+"ms");
    el.classList.add("relic-idle");
    el.classList.toggle("relic-drop",age<720);
    clearTimeout(el._relicDropTimer);
    if(age<720) el._relicDropTimer=setTimeout(()=>el.classList.remove("relic-drop"), Math.max(0,(720-age)/speed()));
  }
  function scan(){
    const board=document.getElementById("board");
    if(!board || board.children.length!==36)return;
    const next=new Map(), time=now();
    const initial=last===null;
    const current=[...board.children];
    current.forEach((cell,idx)=>{
      const cross=cell.querySelector(".death-cross-layer"), sword=cell.querySelector(".sword-obj");
      const entries=[["cross",cross,cross?cross.querySelectorAll(".death-cross").length:0],["sword",sword,sword?1:0]];
      for(const [type,el,count] of entries){
        const k=key(idx,type),old=last?.get(k);
        if(!el||!count){
          if(old&&!initial)animateFx(cell,type,false);
          continue;
        }
        let birth=old?.birth ?? (initial?time-3000:time);
        if(!initial&&count>(old?.count||0)){birth=time;animateFx(cell,type,true);}
        if(old&&count<old.count) animateFx(cell,type,false);
        next.set(k,{birth,count});
        apply(cell,el,type,count,birth);
      }
    });
    last=next;
    board.classList.toggle("relic-motion",motion());
  }
  function safeScan(){try{scan();}catch(e){/* cosmetic layer cannot disrupt gameplay */}}
  bfx.sync=function(...args){const result=originalSync.apply(this,args);safeScan();return result;};
  bfx.clear=function(...args){reset();return originalClear.apply(this,args);};
  bfx.setOptions=function(...args){const result=originalSetOptions.apply(this,args);if(!motion()){for(const el of live)removeFx(el);}safeScan();return result;};
  // Preload both images; if loading fails, leave the original emoji/text untouched.
  for(const type of Object.keys(assets)){
    const image=new Image();
    image.onload=()=>{ready[type]=true;safeScan();};
    image.src=assets[type];
  }
  window.RelicVisuals={revision:1};
})();
