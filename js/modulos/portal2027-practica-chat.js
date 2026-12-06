/* portal2027-practica-chat.js — pantalla del chatbot de práctica (estudiante).
   Habla con la Edge Function portal2027-practica-chat. El navegador solo muestra preguntas y envía
   respuestas: los conteos, la corrección y la nota los decide el servidor. */
(function () {
  'use strict';

  var P = window.portal2027;
  var el = P.el;
  var db = P.db;

  async function llamar(cuerpo) {
    var r = await db.functions.invoke('portal2027-practica-chat', { body: cuerpo });
    if (r.error) {
      var msg = 'No se pudo conectar con el tutor. Intenta de nuevo.';
      try { var j = await r.error.context.json(); if (j && j.error) { msg = j.error; } } catch (e) { /* mensaje genérico */ }
      throw new Error(msg);
    }
    return r.data;
  }

  // Devuelve un bloque con el botón que abre la práctica. alTerminar() recarga la lista de tareas.
  P.practicaChat = function (tarea, alTerminar) {
    var caja = el('div', { clase: 'bloque practica-caja' });
    var abrir = el('button', { type: 'button', clase: 'boton boton-principal', texto: '🤖 Practicar con el chatbot' });
    var meta = Number(String(tarea.instrucciones).split('\n')[0].split(':')[1]) || 30;
    var dialogo = el('dialog', { clase: 'practica-pantalla' });
    var cerrar = el('button', { type: 'button', clase: 'boton', texto: 'Volver a tareas' });
    var contador = el('span', { clase: 'practica-contador', texto: '0 / ' + meta + ' correctas' });
    var barra = el('div', { clase: 'practica-barra-relleno' });
    var chat = el('div', { clase: 'practica-chat', role: 'log', 'aria-live': 'polite' });
    var entrada = el('div', { clase: 'practica-entrada' });
    var estado = el('p', { clase: 'practica-estado', role: 'status' });
    var ocupado = false, terminada = false;

    dialogo.append(
      el('header', { clase: 'practica-encabezado' }, [cerrar, el('strong', { texto: tarea.titulo }), contador]),
      el('div', { clase: 'practica-barra' }, [barra]),
      chat, estado, entrada
    );
    caja.append(abrir, dialogo);

    function burbuja(quien, texto, extra) {
      var b = el('div', { clase: 'practica-burbuja practica-' + quien + (extra ? ' ' + extra : '') });
      b.textContent = texto;
      chat.appendChild(b);
      chat.scrollTop = chat.scrollHeight;
      return b;
    }
    function pintarProgreso(p) {
      if (!p) { return; }
      contador.textContent = p.correctas + ' / ' + p.meta + ' correctas';
      barra.style.width = Math.min(100, Math.round(100 * p.correctas / p.meta)) + '%';
    }
    function bloquear(si) { ocupado = si; entrada.querySelectorAll('button,textarea').forEach(function (x) { x.disabled = si; }); }

    async function enviar(texto) {
      if (ocupado || terminada || !texto.trim()) { return; }
      burbuja('yo', texto);
      bloquear(true);
      estado.textContent = 'El tutor está revisando tu respuesta…';
      try {
        var r = await llamar({ accion: 'responder', tarea: tarea.id, respuesta: texto.trim() });
        estado.textContent = '';
        mostrar(r);
      } catch (e) {
        estado.textContent = e.message;
        bloquear(false);
      }
    }

    function agregarConsulta() {
      var panel = el('div', { clase: 'practica-consulta' });
      var duda = el('textarea', { rows: '2', maxlength: '600', placeholder: 'Pregunta al tutor sobre el tema…', 'aria-label': 'Tu duda' });
      var boton = el('button', { type: 'button', clase: 'boton', texto: '💬 Consultar al tutor', onclick: async function () {
        var texto = duda.value.trim();
        if (!texto || ocupado || terminada) return;
        burbuja('yo', 'Consulta: ' + texto); bloquear(true);
        estado.textContent = 'El tutor está preparando una explicación…';
        try {
          var r = await llamar({ accion: 'consultar', tarea: tarea.id, respuesta: texto });
          if (r.estado !== 'consulta') { mostrar(r); return; }
          burbuja('bot', r.explicacion); pintarProgreso(r.progreso); duda.value = ''; estado.textContent = '';
        } catch (e) { estado.textContent = e.message; }
        finally { bloquear(false); }
      } });
      panel.append(duda, boton); entrada.appendChild(panel);
    }
    function pintarEntrada(q) {
      entrada.textContent = '';
      if (!q) { return; }
      if (q.tipo === 'opcion' || q.tipo === 'vf') {
        var etiquetas = q.tipo === 'vf' ? [['V', 'Verdadero'], ['F', 'Falso']] : q.opciones.map(function (o, i) { return ['ABCD'[i], o]; });
        etiquetas.forEach(function (x) {
          entrada.appendChild(el('button', { type: 'button', clase: 'boton practica-opcion', texto: x[0] + ') ' + x[1], onclick: function () { enviar(x[0]); } }));
        });
        agregarConsulta();
        return;
      }
      var campo = el('textarea', { rows: '3', maxlength: '600', placeholder: q.tipo === 'explica' ? 'Explícalo con tus palabras…' : 'Escribe tu respuesta…', 'aria-label': 'Tu respuesta' });
      var ir = el('button', { type: 'button', clase: 'boton boton-principal', texto: 'Enviar respuesta', onclick: function () { var v = campo.value; campo.value = ''; enviar(v); } });
      entrada.append(campo, ir);
      agregarConsulta();
      campo.focus();
    }

    function mostrar(r) {
      pintarProgreso(r.progreso);
      if (r.retro) {
        var icono = r.veredicto === 'correcta' ? '✅ ' : r.veredicto === 'parcial' ? '🟡 ' : '❌ ';
        burbuja('bot', icono + r.retro, 'practica-' + (r.veredicto || 'incorrecta'));
      }
      if (r.estado === 'completada') {
        terminada = true; entrada.textContent = '';
        burbuja('bot', '🎉 ¡Meta lograda! ' + (r.detalle || '') + ' · Guardada en tu apreciación de la semana.', 'practica-final');
        cerrar.onclick = function () { dialogo.close(); if (alTerminar) { alTerminar(); } };
        abrir.disabled = true;
        return;
      }
      if (r.estado === 'agotada') {
        terminada = true; entrada.textContent = '';
        burbuja('bot', r.mensaje || 'Llegaste al máximo de respuestas. Habla con tu profesor.', 'practica-incorrecta');
        return;
      }
      var q = r.pregunta;
      var cab = r.bienvenida ? r.bienvenida + '\n\n' : '';
      burbuja('bot', cab + 'Pregunta ' + q.n + ': ' + q.texto);
      pintarEntrada(q);
      bloquear(false);
    }

    async function iniciar() {
      chat.textContent = ''; entrada.textContent = ''; terminada = false;
      estado.textContent = 'Preparando tu práctica con el PDF de la clase…';
      try {
        var r = await llamar({ accion: 'iniciar', tarea: tarea.id });
        estado.textContent = '';
        if (r.estado === 'completada') { terminada = true; pintarProgreso(r.progreso); burbuja('bot', '🎉 Ya completaste esta práctica. ' + (r.detalle || ''), 'practica-final'); abrir.disabled = true; return; }
        mostrar(r);
      } catch (e) { estado.textContent = e.message; }
    }

    cerrar.onclick = function () { dialogo.close(); if (alTerminar && terminada) { alTerminar(); } };
    dialogo.addEventListener('cancel', function (ev) { ev.preventDefault(); cerrar.click(); });
    abrir.onclick = function () { dialogo.showModal(); iniciar(); };
    return caja;
  };
})();
