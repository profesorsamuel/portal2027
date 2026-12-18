const buttons=[...document.querySelectorAll('[data-i]')];function show(i){buttons.forEach(b=>{let active=b.dataset.i==i;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active)});document.querySelectorAll('.panel').forEach(p=>p.hidden=p.id!=='sec'+i)}/*p*/buttons.forEach(b=>b.addEventListener('click',()=>show(Number(b.dataset.i))));show(0);

let cur=0;const $=id=>document.getElementById(id),base=show;show=i=>{cur=i;base(i);$('prev').disabled=!i;$('next').disabled=i==buttons.length-1;$('pos').textContent=(i+1)+' de '+buttons.length};show(0);
const go=i=>{show(i);document.querySelector('.layout').scrollIntoView()};$('prev').onclick=()=>go(cur-1);$('next').onclick=()=>go(cur+1);
const d=document.createElement('dialog');document.body.append(d);d.onclick=()=>d.close();document.querySelectorAll('figure img').forEach(m=>m.onclick=()=>{d.innerHTML='';d.append(m.cloneNode());d.showModal()});
document.getElementById('regresar').addEventListener('click',e=>{if(history.length>1){e.preventDefault();history.back()}});
if(window.self!==window.top)document.getElementById('regresar').hidden=true;

(function(){if(window.self!==window.top)document.documentElement.classList.add('incrustado');})();


// Usa la misma ficha del portal de estudiantes dentro del panel 8.
(function(){
  const zona=document.getElementById('ficha-en-introduccion');
  let cargada=false;
  async function cargarFicha(){
    if(cargada||!zona)return;
    cargada=true;zona.textContent='Cargando tu ficha…';
    try{
      const db=window.portal2027.db;
      const r=await db.auth.getSession();
      if(r.error)throw r.error;
      if(!r.data.session){zona.textContent='Inicia sesión como estudiante para completar tu ficha.';return}
      zona.replaceChildren();
      await window.portal2027.renderEstudianteFicha(zona,{sesion:r.data.session});
    }catch(err){zona.textContent='No se pudo cargar tu ficha. Recarga la página e inténtalo de nuevo.';console.error('Ficha de introducción',err);cargada=false}
  }
  buttons.find(b=>b.dataset.i==='7').addEventListener('click',cargarFicha);
  $('prev').addEventListener('click',()=>{if(cur===7)cargarFicha()});
  $('next').addEventListener('click',()=>{if(cur===7)cargarFicha()});
})();

// El ejercicio se responde dentro del panel de introducción.
(function(){
  const seleccion=document.getElementById('seleccion-diagnostico');
  const zona=document.getElementById('diagnostico-en-panel');
  const marco=document.getElementById('marco-diagnostico');
  const cambiar=document.getElementById('cambiar-diagnostico');
  function ajustar(){try{const doc=marco.contentDocument;if(doc&&doc.documentElement)marco.style.height=Math.max(380,Math.ceil(doc.documentElement.scrollHeight)+12)+'px'}catch(e){}}
  seleccion.addEventListener('click',e=>{
    const boton=e.target.closest('[data-diagnostico-grado]');if(!boton)return;
    seleccion.hidden=true;zona.hidden=false;
    marco.src='diagnostico-2027.html?g='+boton.dataset.diagnosticoGrado+'&integrado=1';
  });
  cambiar.addEventListener('click',()=>{marco.removeAttribute('src');zona.hidden=true;seleccion.hidden=false});
  marco.addEventListener('load',()=>{ajustar();try{const doc=marco.contentDocument;if(doc&&typeof ResizeObserver!=='undefined')new ResizeObserver(ajustar).observe(doc.body)}catch(e){}});
})();
