if(new URLSearchParams(location.search).has('integrado'))document.documentElement.classList.add('diagnostico-integrado');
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
const f=document.getElementById('f'), E=(t,x,p=f)=>{const n=document.createElement(t);if(x)n.textContent=x;p.append(n);return n};
const db=window.portal2027&&window.portal2027.db,nav=document.getElementById('nav');
let yo=null,grado=null,habilitado=false,lista=null;
function resultado(d,previo=false){
  f.replaceChildren();const box=E('section',null);box.className='r';
  E('h2',(previo?'Vista previa · ':'')+d.correctas+' de '+d.total+' correctas',box);
  E('p',d.incorrectas+' incorrectas. Este diagnóstico no lleva nota.',box);
  if(d.inicial!==null && d.inicial!==undefined){
    E('p','Inicio: '+d.inicial+' de '+d.total+' · Final: '+d.correctas+' de '+d.total+' · Diferencia: '+(d.correctas-d.inicial>0?'+':'')+(d.correctas-d.inicial)+' aciertos.',box);
    if(d.respuestas_iniciales){E('h3','Comparación por pregunta',box);d.respuestas.forEach((r,i)=>E('p',(i+1)+'. Inicio: '+(d.respuestas_iniciales[i]===0?'correcta':'incorrecta')+' · Final: '+(r===0?'correcta':'incorrecta'),box))}
  }
  E('p',previo?'Vista previa: no se guardó.':'Resultado guardado.',box);
  const pr=E('button','Imprimir',box);pr.type='button';pr.onclick=()=>print();
}
function ver(n){
  grado=String(n);const g=B[grado];f.replaceChildren();f.onsubmit=null;
  E('h2',g[0]);if(yo)E('p','Estudiante: '+yo.nombre);else E('p','Vista previa: las respuestas no se guardan.');
  const inicial=yo&&yo.correctas!==null;
  if(inicial && (!habilitado || yo.correctas_final!==null)){
    E('p','Inicio del trimestre: '+yo.correctas+' de '+g[1].length+' correctas.');
    if(yo.correctas_final!==null)E('p','Final del trimestre: '+yo.correctas_final+' de '+g[1].length+' correctas. Diferencia: '+(yo.correctas_final-yo.correctas>0?'+':'')+(yo.correctas_final-yo.correctas)+'.');
    else E('p','La segunda aplicación estará disponible cuando el profesor la habilite.');
    return;
  }
  if(yo && !inicial)E('p','Aplicación inicial · una sola oportunidad.');
  if(yo && inicial)E('p','Aplicación final · responde las mismas preguntas para comparar tus resultados.');
  const respuestas=[];let paso=0;
  function mostrar(){
    f.querySelectorAll('fieldset,.progreso,.p').forEach(x=>x.remove());
    const progreso=E('p','Pregunta '+(paso+1)+' de '+g[1].length);progreso.className='progreso';
    const q=g[1][paso],s=E('fieldset');E('legend',q[0],s);
    q.slice(1).map((t,i)=>({t,i})).sort(()=>Math.random()-.5).forEach(({t,i})=>{
      const l=E('label',null,s),r=E('input',null,l);r.type='radio';r.name='respuesta';r.value=String(i);l.append(' '+t);
      r.onchange=()=>{s.querySelectorAll('input').forEach(el=>el.disabled=true);respuestas.push(i);paso++;setTimeout(()=>{if(paso<g[1].length)mostrar();else guardar()},250)};
    });
  }
  async function guardar(){
    f.querySelectorAll('fieldset,.progreso').forEach(x=>x.remove());E('p','Guardando respuestas…');
    const total=g[1].length,correctas=respuestas.filter(x=>x===0).length;
    if(!yo){resultado({total,correctas,incorrectas:total-correctas,inicial:null},true);return}
    const fase=inicial?'final':'inicial';
    const r=await db.rpc('portal2027_diagnostico_guardar_respuestas',{p_fase:fase,p_respuestas:respuestas});
    if(r.error){f.replaceChildren();E('p','No se pudieron guardar tus respuestas. Anota el resultado y avisa a tu profesor: '+correctas+' de '+total+'.');return}
    const d=r.data;resultado({total,correctas:d.correctas,incorrectas:total-d.correctas,inicial:fase==='final'?yo.correctas:null,respuestas,respuestas_iniciales:d.respuestas_iniciales});
  }
  mostrar();
}
async function iniciar(){
  nav.hidden=true;f.textContent='Cargando…';
  const sesion=db&&(await db.auth.getSession()).data.session;
  if(!sesion){f.textContent='Entra primero al portal con tu cuenta y vuelve a abrir el diagnóstico.';return}
  const [r,estado]=await Promise.all([db.rpc('portal2027_diagnostico_yo'),db.rpc('portal2027_diagnostico_estado')]);
  if(r.error||estado.error){f.textContent='No se pudo cargar el diagnóstico. Avisa a tu profesor.';return}
  habilitado=!!estado.data;yo=r.data[0]||null;
  if(yo){ver(yo.grado);return}
  nav.hidden=false;document.querySelectorAll('[data-g]').forEach(x=>x.onclick=()=>ver(x.dataset.g));
  const q=new URLSearchParams(location.search).get('g');ver(B[q]?q:'7');
  const l=await db.rpc('portal2027_diagnostico_lista');if(l.error)return;
  lista=document.createElement('section');lista.className='r';f.before(lista);
  E('h2','Resultados guardados',lista);
  const boton=E('button',habilitado?'Cerrar aplicación final':'Habilitar aplicación final',lista);boton.type='button';
  boton.onclick=async()=>{boton.disabled=true;const x=await db.rpc('portal2027_diagnostico_activar_final',{p_activo:!habilitado});if(x.error)alert('No se pudo cambiar la disponibilidad.');else{habilitado=!habilitado;boton.textContent=habilitado?'Cerrar aplicación final':'Habilitar aplicación final'}boton.disabled=false};
  l.data.forEach(x=>E('p',x.salon+' · '+x.nombre+': inicio '+x.correctas+'/10 · final '+(x.correctas_final===null?'pendiente':x.correctas_final+'/10')+(x.correctas_final===null?'':' · diferencia '+(x.correctas_final-x.correctas)),lista));
}
iniciar();
document.getElementById('regresar').addEventListener('click',e=>{if(history.length>1){e.preventDefault();history.back()}});
