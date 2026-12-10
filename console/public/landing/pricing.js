(function(){
  var btn=document.querySelector('[data-menu-toggle]'), menu=document.getElementById('mobileMenu');
  if(!btn||!menu) return;
  function set(open){ if(open){menu.removeAttribute('hidden');} else {menu.setAttribute('hidden','');} btn.setAttribute('aria-expanded', open?'true':'false'); }
  btn.addEventListener('click', function(){ set(menu.hasAttribute('hidden')); });
  menu.querySelectorAll('[data-menu-close]').forEach(function(a){ a.addEventListener('click', function(){ set(false); }); });
})();
(function(){
  var STEPS=[1000,2500,5000,10000,25000,50000,100000,250000,500000];
  var packs=[['Starter',5000],['Growth',10500],['Business',27000],['Scale',55000]];
  var r=document.getElementById('usage'); if(!r) return;
  var open=-1, fit=1;
  function fmt(n){ return Math.round(n).toLocaleString('en-US'); }
  function last(credit,cost){
    var m=credit/cost;
    if(m>=24) return 'Lasts 2 years or more';
    if(m>=1.05) return 'Lasts about '+m.toFixed(1)+' months';
    if(m>=0.95) return 'Lasts about one month';
    var d=Math.round(m*30.4);
    if(d<7){ d=Math.max(1,d); return 'Lasts about '+d+(d===1?' day':' days'); }
    var w=Math.round(d/7); return 'Lasts about '+w+(w===1?' week':' weeks');
  }
  function cls(){
    document.querySelectorAll('[data-pack]').forEach(function(a){ var i=+a.getAttribute('data-pack'); a.className='pk2'+(i===1?' rec':'')+(i===fit?' fit':'')+(i===open?' open':''); });
    document.querySelectorAll('[data-pk-tog]').forEach(function(b){ b.setAttribute('aria-expanded', (+b.getAttribute('data-pk-tog'))===open?'true':'false'); });
  }
  function upd(){
    var idx=parseInt(r.value,10); if(isNaN(idx)||idx<0||idx>=STEPS.length) idx=5;
    var reqs=STEPS[idx], cost=reqs*((2000*55+500*170)/1000000);
    fit=-1; for(var i=0;i<packs.length;i++){ if(packs[i][1]>=cost){ fit=i; break; } }
    var label;
    if(fit<0) label='That is more than the Scale package covers. Build a custom top-up or talk to sales.';
    else { var m=packs[fit][1]/cost; label=packs[fit][0]+' covers this for '+(m>=24?'two years or more':(m<1.05?'about one month':'about '+m.toFixed(1)+' months'))+'.'; }
    document.getElementById('reqLabel').textContent=fmt(reqs);
    r.setAttribute('aria-valuetext', fmt(reqs)+' chat requests a month');
    document.getElementById('costLabel').textContent='Rs '+fmt(cost);
    document.getElementById('fitLabel').textContent=label;
    document.querySelectorAll('[data-last]').forEach(function(s){ s.textContent=last(packs[+s.getAttribute('data-last')][1],cost); });
    cls();
  }
  document.querySelectorAll('[data-pk-tog]').forEach(function(b){ b.addEventListener('click', function(){ var i=+b.getAttribute('data-pk-tog'); open=(open===i)?-1:i; cls(); }); });
  r.addEventListener('input', upd); r.addEventListener('change', upd); upd();
})();
;(function(){
  var els=[].slice.call(document.querySelectorAll('.rv'));
  if(!els.length) return;
  if(!('IntersectionObserver' in window)){ els.forEach(function(e){e.classList.add('rv-in');}); return; }
  var io=new IntersectionObserver(function(es){ es.forEach(function(x){ if(x.isIntersecting){ x.target.classList.add('rv-in'); io.unobserve(x.target); } }); },{threshold:0.1, rootMargin:'0px 0px -5% 0px'});
  els.forEach(function(e){ io.observe(e); });
})();

