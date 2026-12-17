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
['¿Qué instrumento mide la temperatura?','Termómetro','Balanza','Regla']]],
8:['Diagnóstico de Informática · 8°',[
['¿Cuál es un dispositivo de entrada?','Teclado','Monitor','Parlante'],
['¿Qué es el hardware?','Las partes físicas del equipo','Los programas','Internet'],
['¿Cuál es un sistema operativo?','Windows','Word','Google'],
['¿Qué programa sirve para hojas de cálculo?','Excel','PowerPoint','Paint'],
['¿Qué atajo copia un texto?','Ctrl + C','Ctrl + V','Ctrl + Z'],
['Una contraseña segura…','combina letras, números y símbolos','es tu nombre','es 123456'],
['Si un desconocido te envía un enlace, debes…','no abrirlo y avisar a un adulto','abrirlo','reenviarlo'],
['¿Para qué sirve un navegador?','Para visitar páginas web','Para imprimir solamente','Para apagar el equipo']]],
9:['Diagnóstico de Ciencias · 9°',[
['¿Qué partícula tiene carga negativa?','Electrón','Protón','Neutrón'],
['El número atómico indica la cantidad de…','protones','neutrones','moléculas'],
['La fórmula del agua es…','H₂O','CO₂','O₂'],
['¿Cuál es un cambio químico?','Quemar papel','Cortar papel','Derretir hielo'],
['¿Dónde se encuentra principalmente el ADN en la célula humana?','En el núcleo','En la membrana','En el plasma sanguíneo'],
['La unidad de fuerza en el SI es el…','newton','julio','vatio'],
['La rapidez se calcula como…','distancia ÷ tiempo','tiempo ÷ distancia','masa × volumen'],
['¿Qué sistema coordina el cuerpo con impulsos eléctricos?','Nervioso','Digestivo','Óseo']]]};
const f=document.getElementById('f'),E=(t,x,p=f)=>{const n=document.createElement(t);if(x)n.textContent=x;p.append(n);return n};
let g;
function ver(n){g=B[n];f.textContent='';E('h2',g[0]);const nom=E('input');nom.type='text';nom.required=true;nom.placeholder='Nombre y apellido';
g[1].forEach((q,i)=>{const s=E('fieldset');E('legend',(i+1)+'. '+q[0],s);q.slice(1).map(t=>[Math.random(),t]).sort((a,b)=>a[0]-b[0]).forEach(([,t])=>{const l=E('label',0,s),r=E('input',0,l);r.type='radio';r.name='q'+i;r.value=t;r.required=true;l.append(' '+t)})});
const b=E('button','Ver mi resultado');b.className='p';
f.onsubmit=e=>{e.preventDefault();const rep=g[1].filter((q,i)=>f.elements['q'+i].value!==q[1]);const d=E('div');d.className='r';E('h3',nom.value+': '+(8-rep.length)+' de 8 correctas',d);E('p',rep.length?'Temas para repasar:':'¡Excelente comienzo!',d);rep.forEach(q=>E('p','• '+q[0]+' Respuesta: '+q[1],d));E('p','Muestra este resultado a tu profesor: no se guarda en el portal.',d);const pr=E('button','Imprimir',d);pr.type='button';pr.onclick=()=>print();b.disabled=true;d.scrollIntoView()}}
document.querySelectorAll('[data-g]').forEach(x=>x.onclick=()=>ver(x.dataset.g));
const q=new URLSearchParams(location.search).get('g');if(B[q]){ver(q);document.getElementById('nav').hidden=true}
