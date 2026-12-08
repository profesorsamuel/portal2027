/* Reloj de fondo del Duelo Científico: un Worker no es frenado por el navegador cuando la pestaña del profesor queda oculta. */
let t=null;
onmessage=e=>{if(e.data==='start'&&!t)t=setInterval(()=>postMessage(1),1000);if(e.data==='stop'){clearInterval(t);t=null}};
