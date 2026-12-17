const buttons=[...document.querySelectorAll('[data-i]')];function show(i){buttons.forEach(b=>{let active=b.dataset.i==i;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active)});document.querySelectorAll('.panel').forEach(p=>p.hidden=p.id!=='sec'+i)}/*p*/buttons.forEach(b=>b.addEventListener('click',()=>show(Number(b.dataset.i))));show(0);

let cur=0;const $=id=>document.getElementById(id),base=show;show=i=>{cur=i;base(i);$('prev').disabled=!i;$('next').disabled=i==buttons.length-1;$('pos').textContent=(i+1)+' de '+buttons.length};show(0);
const go=i=>{show(i);document.querySelector('.layout').scrollIntoView()};$('prev').onclick=()=>go(cur-1);$('next').onclick=()=>go(cur+1);
const d=document.createElement('dialog');document.body.append(d);d.onclick=()=>d.close();document.querySelectorAll('figure img').forEach(m=>m.onclick=()=>{d.innerHTML='';d.append(m.cloneNode());d.showModal()});
document.getElementById('regresar').addEventListener('click',e=>{if(history.length>1){e.preventDefault();history.back()}});
if(window.self!==window.top)document.getElementById('regresar').hidden=true;

(function(){const c=new URLSearchParams(location.search).get('c'),as=document.querySelectorAll('.ir-diagnostico');if(c)as.forEach(a=>a.addEventListener('click',()=>{try{sessionStorage.setItem('p27-volver',c)}catch(e){}}))})();

(function(){if(window.self!==window.top)document.documentElement.classList.add('incrustado');})();

/* «8. Completa tu ficha» no tiene panel: lleva directo a «Mi información». */
(function(){
  const FICHA=7,DESTINO='portal2027-estudiante.html#apartado-0';
  const irFicha=()=>{
    try{if(window.self!==window.top){window.top.location.hash='apartado-0';try{window.top.dispatchEvent(new window.top.Event('popstate'))}catch(e){}return}}catch(e){}
    location.href=DESTINO;
  };
  document.querySelector('nav').addEventListener('click',e=>{const b=e.target.closest('[data-i]');if(b&&Number(b.dataset.i)===FICHA){e.stopImmediatePropagation();e.preventDefault();irFicha()}},true);
  const base2=show;
  show=i=>{base2(i);$('pos').textContent=(i>FICHA?i:i+1)+' de '+(buttons.length-1)};
  $('next').onclick=()=>{let n=cur+1;if(n===FICHA)n++;go(n)};
  $('prev').onclick=()=>{let n=cur-1;if(n===FICHA)n--;go(n)};
  show(cur);
})();
