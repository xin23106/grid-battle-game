/* Optional combat readability enhancements; only the existing rendered DOM is read.
   No hidden game state, no damage, turn, AI or network logic is altered. */
(() => {
  'use strict';
  const board=document.getElementById('board'), log=document.getElementById('log');
  const overview=document.getElementById('battle-overview'), coords=document.getElementById('board-coordinates');
  const query=document.getElementById('log-search'), result=document.getElementById('log-filter-result');
  if(!board||!log||!overview||!coords||!query||!result)return;
  let showCoordinates=false;
  try{showCoordinates=localStorage.getItem('hero-chess-coordinates')==='1';}catch(e){}
  function setCoordinates(v){
    showCoordinates=!!v;board.classList.toggle('show-coordinates',showCoordinates);
    coords.setAttribute('aria-pressed',String(showCoordinates));
    try{localStorage.setItem('hero-chess-coordinates',showCoordinates?'1':'0');}catch(e){}
  }
  coords.addEventListener('click',()=>setCoordinates(!showCoordinates));
  setCoordinates(showCoordinates);
  let prior=new Map(), pending=false;
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  function health(u){
    // The title already displays these exact values, including over-heal and shield.
    const title=u.getAttribute('title')||'';
    const h=title.match(/生命\s+([\d.]+)\s*\/\s*([\d.]+)/);
    const sh=title.match(/护盾\s+([\d.]+)/);
    if(!h)return null;
    const hp=Number(h[1]),max=Number(h[2]),shield=sh?Number(sh[1]):0;
    return max>0&&Number.isFinite(hp+max+shield)?{hp,max,shield}:null;
  }
  function renderBoardEnhancements(){
    pending=false;
    const sums=[null,{hp:0,max:0,shield:0,count:0},{hp:0,max:0,shield:0,count:0}];
    const next=new Map();
    [...board.children].forEach((cell,i)=>{
      if(!cell.classList.contains('cell'))return;
      const coord=String.fromCharCode(65+i%6)+(Math.floor(i/6)+1);
      if(!cell.querySelector('.cell-coordinate')){
        const badge=document.createElement('span');badge.className='cell-coordinate';badge.textContent=coord;
        badge.setAttribute('aria-hidden','true');cell.append(badge);
      }
      const unit=cell.querySelector(':scope > .unit');
      if(!unit)return;
      const h=health(unit);if(!h)return;
      const side=unit.classList.contains('p1')?1:unit.classList.contains('p2')?2:0;
      if(!side)return;
      const uid=unit.dataset.uid, hero=unit.dataset.hero;
      const previous=uid?prior.get(uid):null;
      if(uid)next.set(uid,{...h,hero});
      const ratio=clamp(h.hp/h.max,0,1);
      const bar=unit.querySelector('.hp-bar');
      if(bar){
        bar.style.setProperty('--hp-steps',String(clamp(Math.ceil(h.max),1,24)));
        bar.classList.toggle('hp-low',ratio<=.33);
        bar.classList.toggle('hp-mid',ratio>.33&&ratio<=.6);
        if(!bar.querySelector('.hp-segments')){
          const ticks=document.createElement('span');ticks.className='hp-segments';ticks.setAttribute('aria-hidden','true');bar.append(ticks);
        }
        if(previous&&previous.hero===hero&&previous.hp>h.hp&&previous.max===h.max&&!bar.querySelector('.hp-trail')){
          const trail=document.createElement('span');trail.className='hp-trail';
          trail.setAttribute('aria-hidden','true');
          trail.style.setProperty('--hp-before',clamp(previous.hp/h.max,0,1)*100+'%');
          trail.style.setProperty('--hp-after',ratio*100+'%');
          bar.prepend(trail);
        }
      }
      sums[side].hp+=h.hp;sums[side].max+=h.max;sums[side].shield+=h.shield;sums[side].count++;
    });
    prior=next;
    for(const side of [1,2]){
      const s=sums[side],el=overview.querySelector('[data-side="'+side+'"]');
      const ratio=clamp(s.max?s.hp/s.max:0,0,1);
      el.querySelector('.team-hp').textContent=s.count? s.hp+' / '+s.max:'—';
      el.querySelector('.team-shield').textContent=s.shield?'护盾 '+s.shield:'';
      el.querySelector('.team-fill').style.width=ratio*100+'%';
    }
    overview.hidden=!sums[1].count&&!sums[2].count;
    const selected=board.querySelector('.cell.selected');
    const current=document.getElementById('selected-coordinate');
    current.textContent=selected&&showCoordinates?'选中 '+selected.querySelector('.cell-coordinate')?.textContent:'';
  }
  function queueBoard(){
    if(!pending){pending=true;requestAnimationFrame(renderBoardEnhancements);}
  }
  // render() rebuilds the 36 direct children; our decorative grandchildren do not retrigger this observer.
  new MutationObserver(queueBoard).observe(board,{childList:true});
  queueBoard();

  function filterLog(){
    const term=query.value.trim().toLocaleLowerCase();
    let shown=0;
    for(const line of log.querySelectorAll('.log-line')){
      const match=!term||(line.textContent||'').toLocaleLowerCase().includes(term);
      line.classList.toggle('log-filter-hidden',!match);if(match)shown++;
    }
    result.textContent=term?(shown?'匹配 '+shown+' 条':'没有匹配记录'):'';
    log.scrollTop=log.scrollHeight;
  }
  query.addEventListener('input',filterLog);
  new MutationObserver(filterLog).observe(log,{childList:true});
  filterLog();
  const copy=document.getElementById('copy-battle-log');
  copy.addEventListener('click',async()=>{
    const lines=[...log.querySelectorAll('.log-line:not(.log-filter-hidden)')].map(x=>x.textContent).join('\n');
    try{
      if(!lines){result.textContent='暂无可复制的日志';return;}
      await navigator.clipboard.writeText(lines);copy.textContent='已复制';
    }catch(e){copy.textContent='复制失败';}
    setTimeout(()=>{copy.textContent='复制';},1300);
  });
  const audition=document.getElementById('combat-audition-buttons'), auditionStatus=document.getElementById('combat-audition-status');
  const samples={
    steel:()=>window.SFX.playSkill('dash',{hero:'asura'}),
    heavy:()=>window.SFX.playSkill('damage_single',{hero:'hillking'}),
    thunder:()=>window.SFX.playSkill('thunder',{hero:'thunder'}),
    fire:()=>window.SFX.playSkill('damage_single',{hero:'longren'}),
    water:()=>window.SFX.playSkill('duanlang',{hero:'cang'}),
    shield:()=>window.SFX.play('shieldBreak',{hero:'guardian'})
  };
  audition.addEventListener('click',e=>{
    const b=e.target.closest('button[data-audition]');if(!b)return;
    const sfx=window.SFX;
    if(!sfx||!sfx.getSettings().enabled){auditionStatus.textContent='请先开启战斗音效';return;}
    if(b.dataset.audition!=='shield'&&!sfx.getSettings().skills){auditionStatus.textContent='请先开启技能音效';return;}
    sfx.unlock();
    const played=samples[b.dataset.audition]?.();
    auditionStatus.textContent=played?'正在试听：'+b.textContent:'请稍候再试听';
  });
})();
