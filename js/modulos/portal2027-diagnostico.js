// Cada pregunta: [enunciado, respuesta correcta, distractor, distractor]
const B={
7:['Diagnóstico de Ciencias · 7°',[
['¿Cuál es la unidad básica de los seres vivos?','La célula','El átomo','El órgano'],
['¿Qué necesitan las plantas para la fotosíntesis?','Luz, agua y dióxido de carbono','Solo tierra','Oxígeno y oscuridad'],
['El agua que hierve pasa a estado…','gaseoso','sólido','plasma'],
['¿Qué planeta está tercero desde el Sol?','La Tierra','Marte','Venus'],
['¿Qué órgano bombea la sangre?','El corazón','El pulmón','El hígado'],
['¿Cuál es una mezcla?','Agua con sal','Oro puro','Oxígeno puro'],
['Antes de experimentar se propone una…','hipótesis','conclusión','calificación'],
['¿Qué instrumento mide la temperatura?','Termómetro','Balanza','Regla'],
['¿Qué parte de la planta absorbe el agua del suelo?','La raíz','La hoja','La flor'],
['¿Cuál de estos es un ser vivo?','Un árbol','Una roca','El agua']]],
8:['Diagnóstico de Informática · 8°',[
['¿Cuál es un dispositivo de entrada?','Teclado','Monitor','Parlante'],
['¿Qué es el hardware?','Las partes físicas del equipo','Los programas','Internet'],
['¿Cuál es un sistema operativo?','Windows','Word','Google'],
['¿Qué programa sirve para hojas de cálculo?','Excel','PowerPoint','Paint'],
['¿Qué atajo copia un texto?','Ctrl + C','Ctrl + V','Ctrl + Z'],
['Una contraseña segura…','combina letras, números y símbolos','es tu nombre','es 123456'],
['Si un desconocido te envía un enlace, debes…','no abrirlo y avisar a un adulto','abrirlo','reenviarlo'],
['¿Para qué sirve un navegador?','Para visitar páginas web','Para imprimir solamente','Para apagar el equipo'],
['¿Qué significa guardar un archivo?','Conservarlo para usarlo después','Borrarlo para siempre','Imprimirlo'],
['¿Para qué sirve el correo electrónico?','Para enviar y recibir mensajes','Para medir la temperatura','Para escuchar la radio']]],
9:['Diagnóstico de Ciencias · 9°',[
['¿Qué partícula tiene carga negativa?','Electrón','Protón','Neutrón'],
['El número atómico indica la cantidad de…','protones','neutrones','moléculas'],
['La fórmula del agua es…','H₂O','CO₂','O₂'],
['¿Cuál es un cambio químico?','Quemar papel','Cortar papel','Derretir hielo'],
['¿Dónde se encuentra principalmente el ADN en la célula humana?','En el núcleo','En la membrana','En el plasma sanguíneo'],
['La unidad de fuerza en el SI es el…','newton','julio','vatio'],
['La rapidez se calcula como…','distancia ÷ tiempo','tiempo ÷ distancia','masa × volumen'],
['¿Qué sistema coordina el cuerpo con impulsos eléctricos?','Nervioso','Digestivo','Óseo'],
['¿Cuál es el símbolo químico del oxígeno?','O','Ox','Au'],
['La energía no se crea ni se destruye, solo se…','transforma','agota','duplica']]]};
const f=document.getElementById('f'),E=(t,x,p=f)=>{const n=document.createElement(t);if(x)n.textContent=x;p.append(n);return n};
let g;
function ver(n){g=B[n];f.textContent='';E('h2',g[0]);if(yo){E('p','Estudiante: '+yo.nombre);if(yo.correctas!==null){E('p','Ya realizaste este diagnóstico: '+yo.correctas+' de '+g[1].length+' correctas.');return}}else E('p','Vista previa: nada se guarda.');
g[1].forEach((q,i)=>{const s=E('fieldset');E('legend',(i+1)+'. '+q[0],s);q.slice(1).map(t=>[Math.random(),t]).sort((a,b)=>a[0]-b[0]).forEach(([,t])=>{const l=E('label',0,s),r=E('input',0,l);r.type='radio';r.name='q'+i;r.value=t;r.required=true;l.append(' '+t)})});
const b=E('button','Ver mi resultado');b.className='p';
f.onsubmit=async e=>{e.preventDefault();b.disabled=true;const rep=g[1].filter((q,i)=>f.elements['q'+i].value!==q[1]);const d=E('div');d.className='r';E('h3',(yo?yo.nombre+': ':'')+(g[1].length-rep.length)+' de '+g[1].length+' correctas',d);E('p',rep.length?'Temas para repasar:':'¡Excelente comienzo!',d);rep.forEach(q=>E('p','• '+q[0]+' Respuesta: '+q[1],d));const aviso=E('p',yo?'Guardando…':'Vista previa: no se guardó.',d);const pr=E('button','Imprimir',d);pr.type='button';pr.onclick=()=>print();d.scrollIntoView();if(yo){const x=await db.rpc('portal2027_diagnostico_guardar',{p_correctas:g[1].length-rep.length});aviso.textContent=x.error?'No se pudo guardar. Muestra este resultado a tu profesor.':'Resultado guardado.';}}}
const db=window.portal2027&&window.portal2027.db,nav=document.getElementById('nav');
let yo=null;
async function iniciar(){
  nav.hidden=true;f.textContent='Cargando…';
  const sesion=db&&(await db.auth.getSession()).data.session;
  if(!sesion){f.textContent='Entra primero al portal con tu cuenta y vuelve a abrir el diagnóstico.';return}
  const r=await db.rpc('portal2027_diagnostico_yo');
  if(r.error){f.textContent='No se pudo cargar tu información. Avisa a tu profesor.';return}
  yo=r.data[0]||null;
  if(yo){ver(yo.grado);return}
  nav.hidden=false;
  document.querySelectorAll('[data-g]').forEach(x=>x.onclick=()=>ver(x.dataset.g));
  const q=new URLSearchParams(location.search).get('g');ver(B[q]?q:'7');
  const l=await db.rpc('portal2027_diagnostico_lista');
  if(l.error||!l.data.length)return;
  const c=document.createElement('section');c.className='r';f.before(c);
  E('h2','Resultados guardados',c);
  l.data.forEach(x=>E('p',x.salon+' · '+x.nombre+': '+x.correctas+' de 10',c));
}
iniciar();
document.getElementById('regresar').addEventListener('click',e=>{if(history.length>1){e.preventDefault();history.back()}});
