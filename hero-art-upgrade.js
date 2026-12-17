/* Pure presentation layer: replace vector art without changing combat state. */
(() => {
  const v = window.HeroVisuals, art = window.HeroArtData;
  if (!v || !art) return;
  const originalVisual = v.visualHTML, originalPortrait = v.portraitHTML;
  function asset(id, form) {
    const k = id === 'wolfking' && form === 'wolf' ? 'wolfking_wolf' :
      id === 'dragonknight' && ['ice','fire'].includes(form) ? 'dragonknight_'+form : id;
    return Object.prototype.hasOwnProperty.call(art,k) ? art[k] : null;
  }
  function boardImage(svg,src) {
    return '<span class="hero-rendered-sprite"><img class="hero-figure hero-sprite-image" alt="" draggable="false" src="'+src+
      '" onerror="this.parentNode.classList.add(\'sprite-failed\')"><span class="hero-sprite-fallback">'+svg+'</span></span>';
  }
  v.visualHTML = function(id, cls, form) {
    const base = originalVisual(id,cls,form), a = asset(id,form);
    return a ? base.replace(/<svg class="hero-figure"[\s\S]*?<\/svg>/,svg => boardImage(svg,a[0])) : base;
  };
  v.portraitHTML = function(id,cls,form) {
    const a = asset(id,form);
    if (!a) return originalPortrait(id,cls,form);
    const mini = /mini|hc-portrait/.test(cls || '');
    return '<span class="hero-art-wrap hero-art-premium '+(cls||'')+'"><img class="hero-art-img" alt="" draggable="false" src="'+a[mini?1:0]+
      '" onerror="this.parentNode.classList.add(\'hero-art-failed\')"><span class="hero-art-fallback">'+originalVisual(id,'',form)+'</span></span>';
  };
  window.HeroVisuals.ART_EDITION = 'fantasy-2026-12';
})();
