// Reloj en segundo plano para el Duelo Científico.
// Los temporizadores de una pestaña oculta o minimizada se frenan (hasta 1 vez por minuto);
// los de un Web Worker no. Cada "tic" despierta al juego aunque la pestaña esté en segundo plano.
let id=null;
self.onmessage=e=>{
  const ms=Number(e.data)||350;
  if(id)clearInterval(id);
  id=setInterval(()=>self.postMessage(1),ms);
};
