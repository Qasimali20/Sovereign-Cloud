(function(){
  var btn=document.querySelector('[data-menu-toggle]'), menu=document.getElementById('mobileMenu');
  if(!btn||!menu) return;
  function set(open){ if(open){menu.removeAttribute('hidden');} else {menu.setAttribute('hidden','');} btn.setAttribute('aria-expanded', open?'true':'false'); }
  btn.addEventListener('click', function(){ set(menu.hasAttribute('hidden')); });
  menu.querySelectorAll('[data-menu-close]').forEach(function(a){ a.addEventListener('click', function(){ set(false); }); });
})();
(function(){
  var nav=document.getElementById('siteNav'); if(!nav) return;
  function on(){ var y=window.scrollY||document.documentElement.scrollTop||0; nav.className=y>40?'nav nav-solid':'nav nav-top'; }
  window.addEventListener('scroll', on, {passive:true}); on();
})();
(function(){
  var full='1. Staff get 20 days of paid annual leave, plus public holidays.\n2. Leave needs manager approval at least two weeks ahead.\n3. Up to 5 unused days carry over to the next year.';
  var t=document.getElementById('demoText'), c=document.getElementById('demoCaret'), o=document.getElementById('demoOut'), k=document.getElementById('demoCost');
  if(!t) return;
  var n=0, hold=0;
  function draw(){ var out=Math.ceil(n/4); t.textContent=full.slice(0,n); o.textContent=String(out); k.textContent='Rs '+((412*55+out*170)/1000000).toFixed(4); c.style.display=n<full.length?'inline-block':'none'; }
  var reduce=false; try{ reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches; }catch{}
  if(reduce){ n=full.length; draw(); return; }
  draw();
  setInterval(function(){ if(n<full.length){ n=Math.min(full.length,n+2); } else if(hold<70){ hold++; } else { n=0; hold=0; } draw(); },40);
})();
(function(){
  var el=document.getElementById('how'); if(!el) return;
  function show(){ el.className='how how-in'; }
  if(!('IntersectionObserver' in window)){ show(); return; }
  var io=new IntersectionObserver(function(es){ if(es.some(function(x){return x.isIntersecting;})){ show(); io.disconnect(); } },{threshold:0.3});
  io.observe(el);
})();
(function(){
  var open=0;
  var items=[].slice.call(document.querySelectorAll('[data-acc-item]'));
  var btns=[].slice.call(document.querySelectorAll('[data-acc]'));
  var mks=[].slice.call(document.querySelectorAll('[data-mk]'));
  function draw(){
    items.forEach(function(li){ var i=+li.getAttribute('data-acc-item'); li.className=i===open?'acc-item acc-open':'acc-item'; });
    btns.forEach(function(b){ var i=+b.getAttribute('data-acc'); b.setAttribute('aria-expanded', i===open?'true':'false'); });
    mks.forEach(function(m){ var i=+m.getAttribute('data-mk'); m.className=i===open?'mk mk-on':'mk'; });
  }
  btns.forEach(function(b){ b.addEventListener('click', function(){ var i=+b.getAttribute('data-acc'); open=(open===i)?-1:i; draw(); }); });
  draw();
})();
;(function(){
  var els=[].slice.call(document.querySelectorAll('.rv'));
  if(!els.length) return;
  if(!('IntersectionObserver' in window)){ els.forEach(function(e){e.classList.add('rv-in');}); return; }
  var io=new IntersectionObserver(function(es){ es.forEach(function(x){ if(x.isIntersecting){ x.target.classList.add('rv-in'); io.unobserve(x.target); } }); },{threshold:0.1, rootMargin:'0px 0px -5% 0px'});
  els.forEach(function(e){ io.observe(e); });
})();

