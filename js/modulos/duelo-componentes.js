/* Duelo Científico · componentes compartidos
   - Lista desplegable personalizada para el emparejamiento (reemplaza el <select> nativo).
   - Pregunta de acentuación en dos partes: palabra con tilde + clasificación (botones).
   - Normalización y evaluación independientes de palabra y clasificación (misma lógica que el servidor).
   Se usa tanto en el circuito autónomo (práctica y evaluación) como en el juego con profesor. */
(function (root) {
  'use strict';

  const CLASES = ['aguda', 'grave', 'esdrújula', 'sobresdrújula'];
  const ETIQUETAS = { aguda: 'Aguda', grave: 'Grave', 'esdrújula': 'Esdrújula', 'sobresdrújula': 'Sobresdrújula' };
  const TILDES = ['á', 'é', 'í', 'ó', 'ú'];

  /* ---------- Normalización y evaluación (sin DOM) ---------- */

  // Minúsculas, sin espacios sobrantes, Unicode compuesto (NFC). CONSERVA las tildes.
  function normalizarPalabra(x) {
    return String(x == null ? '' : x)
      .normalize('NFC')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/[\s\u00A0]+/g, ' ')
      .trim()
      .toLocaleLowerCase('es')
      .normalize('NFC');
  }

  // Devuelve 'aguda' | 'grave' | 'esdrújula' | 'sobresdrújula' o '' si no se reconoce.
  function normalizarClase(x) {
    const t = normalizarPalabra(x).replace(/[.:;,]+$/g, '');
    if (t === 'aguda') return 'aguda';
    if (t === 'grave' || t === 'llana') return 'grave';
    if (t === 'esdrújula' || t === 'esdrujula') return 'esdrújula';
    if (t === 'sobresdrújula' || t === 'sobresdrujula' || t === 'sobreesdrújula' || t === 'sobreesdrujula') return 'sobresdrújula';
    return '';
  }

  // "científico - esdrújula" -> { palabra, clase }. Si no trae clasificación, clase = ''.
  function separar(texto) {
    const t = String(texto == null ? '' : texto).normalize('NFC').trim();
    const m = t.match(/^(.*?)\s*[-\u2013\u2014]\s*([^\s\-\u2013\u2014]+)\s*$/u);
    if (m && normalizarClase(m[2])) return { palabra: m[1].trim(), clase: normalizarClase(m[2]) };
    return { palabra: t, clase: '' };
  }

  // La respuesta puede ser {palabra, clase}, un JSON con esos campos o el texto antiguo "palabra - clase".
  function leerRespuesta(resp) {
    if (resp && typeof resp === 'object') return { palabra: String(resp.palabra == null ? '' : resp.palabra), clase: String(resp.clase == null ? '' : resp.clase) };
    const t = String(resp == null ? '' : resp).trim();
    if (t.charAt(0) === '{') {
      try {
        const o = JSON.parse(t);
        if (o && typeof o === 'object') return { palabra: String(o.palabra == null ? '' : o.palabra), clase: String(o.clase == null ? '' : o.clase) };
      } catch (e) { /* texto normal */ }
    }
    return separar(t);
  }

  // Evalúa por separado la escritura de la palabra y su clasificación.
  function evaluarAcento(respuesta, correcta) {
    const c = separar(correcta);
    const r = leerRespuesta(respuesta);
    const pideClase = c.clase !== '';
    const palabraOk = normalizarPalabra(r.palabra) !== '' && normalizarPalabra(r.palabra) === normalizarPalabra(c.palabra);
    const claseOk = pideClase ? normalizarClase(r.clase) === c.clase : null;
    return { pideClase, palabraOk, claseOk, ok: palabraOk && (claseOk === null || claseOk === true) };
  }

  // Texto de retroalimentación: indica exactamente qué se acertó y qué se falló.
  function describirAcento(ev, correcta) {
    const c = separar(correcta);
    const partes = [ev.palabraOk ? '✓ Palabra bien escrita' : '✗ Palabra mal escrita (revisa la tilde)'];
    if (ev.pideClase) partes.push(ev.claseOk ? '✓ Clasificación correcta' : '✗ Clasificación incorrecta');
    const texto = partes.join(' · ');
    if (ev.ok || !correcta) return texto;
    return texto + ' · Respuesta correcta: ' + c.palabra + (c.clase ? ' (' + c.clase + ')' : '');
  }

  // Compatibilidad con el juego de pareja: texto que viaja en duelo_respuestas.texto.
  function serializarAcento(palabra, clase) {
    const p = String(palabra == null ? '' : palabra).trim();
    return clase ? p + ' - ' + clase : p;
  }

  /* ---------- DOM ---------- */

  const el = (tag, cls, texto, padre) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texto != null) n.textContent = texto;
    if (padre) padre.append(n);
    return n;
  };
  let contador = 0;
  const abiertos = new Set();

  function cerrarOtros(excepto) {
    for (const c of [...abiertos]) {
      if (c === excepto) continue;
      if (!c.raiz.isConnected) { abiertos.delete(c); continue; }
      c.cerrar();
    }
  }
  let oyenteGlobal = false;
  function instalarOyente() {
    if (oyenteGlobal) return;
    oyenteGlobal = true;
    document.addEventListener('pointerdown', ev => {
      for (const c of [...abiertos]) {
        if (!c.raiz.isConnected) { abiertos.delete(c); continue; }
        if (!c.raiz.contains(ev.target)) c.cerrar();
      }
    }, true);
  }

  /* Emparejamiento: una lista desplegable por concepto.
     - Las definiciones elegidas se ven con fondo verde y ✓ en TODAS las listas.
     - En las demás listas esa definición muestra «Ya utilizada» y no se puede volver a elegir.
     - No se informa si la pareja es correcta: eso solo ocurre al comprobar. */
  function crearEmparejamiento(padre, cfg) {
    const conceptos = cfg.conceptos, opciones = cfg.opciones;
    const valores = conceptos.map((_, i) => {
      const v = cfg.valores && cfg.valores[i];
      return v !== undefined && v !== null && v !== '' && opciones[Number(v)] !== undefined ? String(v) : '';
    });
    let bloqueado = !!cfg.bloqueado;
    const id = 'dd' + (++contador);
    const caja = el('div', 'dd-lista', null, padre);
    const lista = conceptos.map((concepto, i) => {
      const fila = el('div', 'dd-fila', null, caja);
      const rotulo = el('strong', 'dd-concepto', concepto, fila);
      rotulo.id = id + '-c' + i;
      const raiz = el('div', 'dd', null, fila);
      const boton = el('button', 'dd-boton matching-select', '', raiz);
      boton.type = 'button';
      boton.id = id + '-b' + i;
      boton.setAttribute('aria-haspopup', 'listbox');
      boton.setAttribute('aria-expanded', 'false');
      boton.setAttribute('aria-labelledby', rotulo.id + ' ' + boton.id);
      boton.setAttribute('aria-controls', id + '-l' + i);
      if (cfg.version) boton.dataset.version = cfg.version;
      const texto = el('span', 'dd-texto', '', boton);
      el('span', 'dd-flecha', '▾', boton).setAttribute('aria-hidden', 'true');
      const panel = el('div', 'dd-panel', null, raiz);
      panel.id = id + '-l' + i;
      panel.setAttribute('role', 'listbox');
      panel.setAttribute('aria-labelledby', rotulo.id);
      panel.hidden = true;
      const items = [];
      const ph = el('div', 'dd-opcion dd-vacia', 'Selecciona una definición', panel);
      ph.id = id + '-o' + i + '-x';
      ph.setAttribute('role', 'option');
      items.push({ el: ph, valor: '' });
      opciones.forEach((o, j) => {
        const it = el('div', 'dd-opcion', null, panel);
        it.id = id + '-o' + i + '-' + j;
        it.setAttribute('role', 'option');
        el('span', 'dd-marca', '✓', it).setAttribute('aria-hidden', 'true');
        el('span', 'dd-def', o, it);
        el('span', 'dd-etiqueta', '', it);
        items.push({ el: it, valor: String(j) });
      });
      const ctl = {
        raiz, abierto: false, activo: 0,
        cerrar() {
          if (!ctl.abierto) return;
          ctl.abierto = false; panel.hidden = true; raiz.classList.remove('dd-abierto');
          boton.setAttribute('aria-expanded', 'false'); boton.removeAttribute('aria-activedescendant');
          abiertos.delete(ctl);
        },
        abrir() {
          if (bloqueado || ctl.abierto) return;
          cerrarOtros(ctl);
          ctl.abierto = true; panel.hidden = false; raiz.classList.add('dd-abierto');
          boton.setAttribute('aria-expanded', 'true');
          abiertos.add(ctl); instalarOyente();
          const k = items.findIndex(x => x.valor === valores[i]);
          mover(k < 0 ? 0 : k, 1);
          try { items[ctl.activo].el.scrollIntoView({ block: 'nearest' }); } catch (e) { /* sin scroll */ }
        }
      };
      const habilitada = k => items[k].valor === '' || !usadaPorOtro(items[k].valor, i);
      function mover(k, paso) {
        let n = k;
        for (let t = 0; t < items.length; t++) {
          if (n >= 0 && n < items.length && habilitada(n)) break;
          n += paso;
          if (n < 0 || n >= items.length) { n = k; break; }
        }
        ctl.activo = Math.max(0, Math.min(items.length - 1, n));
        items.forEach((x, q) => x.el.classList.toggle('dd-activa', q === ctl.activo));
        boton.setAttribute('aria-activedescendant', items[ctl.activo].el.id);
        try { items[ctl.activo].el.scrollIntoView({ block: 'nearest' }); } catch (e) { /* sin scroll */ }
      }
      function elegir(k) {
        if (!habilitada(k)) return;
        valores[i] = items[k].valor;
        ctl.cerrar(); refrescar();
        if (cfg.onChange) cfg.onChange(valores.slice());
        boton.focus({ preventScroll: true });
      }
      boton.addEventListener('click', () => { ctl.abierto ? ctl.cerrar() : ctl.abrir(); });
      boton.addEventListener('keydown', ev => {
        if (bloqueado) return;
        const k = ev.key;
        if (!ctl.abierto) {
          if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Enter' || k === ' ') { ev.preventDefault(); ctl.abrir(); }
          return;
        }
        if (k === 'ArrowDown') { ev.preventDefault(); mover(ctl.activo + 1, 1); }
        else if (k === 'ArrowUp') { ev.preventDefault(); mover(ctl.activo - 1, -1); }
        else if (k === 'Home') { ev.preventDefault(); mover(0, 1); }
        else if (k === 'End') { ev.preventDefault(); mover(items.length - 1, -1); }
        else if (k === 'Enter' || k === ' ') { ev.preventDefault(); elegir(ctl.activo); }
        else if (k === 'Escape') { ev.preventDefault(); ctl.cerrar(); }
        else if (k === 'Tab') ctl.cerrar();
      });
      panel.addEventListener('mousedown', ev => ev.preventDefault()); // el foco se queda en el botón
      items.forEach((x, k) => x.el.addEventListener('click', () => elegir(k)));
      return { ctl, boton, texto, items };
    });

    function usadaPorOtro(valor, i) { return valores.some((v, k) => k !== i && v === valor); }

    function refrescar() {
      lista.forEach((d, i) => {
        const elegido = valores[i] !== '';
        d.boton.classList.toggle('dd-elegida', elegido);
        d.texto.textContent = elegido ? '✓ ' + opciones[Number(valores[i])] : 'Selecciona una definición';
        d.boton.disabled = bloqueado;
        d.items.forEach(x => {
          if (x.valor === '') {
            x.el.setAttribute('aria-selected', String(valores[i] === ''));
            return;
          }
          const propia = valores[i] === x.valor;
          const otra = !propia && usadaPorOtro(x.valor, i);
          const marcada = propia || otra;
          x.el.classList.toggle('dd-marcada', marcada);
          x.el.classList.toggle('dd-usada', otra);
          x.el.setAttribute('aria-selected', String(propia));
          if (otra) x.el.setAttribute('aria-disabled', 'true'); else x.el.removeAttribute('aria-disabled');
          x.el.querySelector('.dd-etiqueta').textContent = otra ? 'Ya utilizada' : propia ? 'Seleccionada' : '';
        });
      });
    }
    refrescar();
    return {
      valores: () => valores.slice(),
      completo: () => valores.every(v => v !== '') && new Set(valores).size === valores.length,
      setBloqueado(b) { bloqueado = !!b; if (bloqueado) lista.forEach(d => d.ctl.cerrar()); refrescar(); }
    };
  }

  /* Acentuación: campo de texto para la palabra + botones de clasificación (+ teclas de tilde). */
  function crearAcentuacion(padre, cfg) {
    const pideClase = cfg.pideClase !== false;
    const ini = cfg.borrador && typeof cfg.borrador === 'object' ? cfg.borrador : { palabra: '', clase: '' };
    let clase = CLASES.includes(ini.clase) ? ini.clase : '';
    let bloqueado = !!cfg.bloqueado;
    const caja = el('div', 'acento', null, padre);

    const e1 = el('label', 'acento-rotulo', (pideClase ? '1. ' : '') + 'Escribe la palabra con tilde', caja);
    const campo = el('input', 'respuesta-escrita acento-campo', '', caja);
    campo.type = 'text';
    campo.id = 'acento-palabra-' + (++contador);
    e1.htmlFor = campo.id;
    campo.maxLength = 60;
    campo.autocomplete = 'off';
    campo.spellcheck = false;
    campo.setAttribute('autocorrect', 'off');
    campo.setAttribute('autocapitalize', 'none');
    campo.setAttribute('lang', 'es');
    campo.setAttribute('enterkeyhint', 'done');
    campo.placeholder = 'Palabra con tilde';
    campo.value = ini.palabra || '';

    const teclas = el('div', 'acento-teclas', null, caja);
    teclas.setAttribute('role', 'group');
    teclas.setAttribute('aria-label', 'Vocales con tilde');
    const botonesTilde = TILDES.map(t => {
      const b = el('button', 'acento-tecla', t, teclas);
      b.type = 'button';
      b.setAttribute('aria-label', 'Insertar ' + t);
      b.addEventListener('mousedown', ev => ev.preventDefault()); // no quita el foco del campo (teclado del celular abierto)
      b.addEventListener('click', () => {
        if (bloqueado) return;
        const a = campo.selectionStart == null ? campo.value.length : campo.selectionStart;
        const z = campo.selectionEnd == null ? a : campo.selectionEnd;
        if (campo.value.length - (z - a) + 1 > campo.maxLength) return;
        campo.setRangeText(t, a, z, 'end');
        campo.focus({ preventScroll: true });
        cambio();
      });
      return b;
    });

    let botonesClase = [];
    if (pideClase) {
      el('div', 'acento-rotulo', '2. Elige la clasificación', caja);
      const grupo = el('div', 'acento-clases', null, caja);
      grupo.setAttribute('role', 'group');
      grupo.setAttribute('aria-label', 'Clasificación de la palabra');
      botonesClase = CLASES.map(c => {
        const b = el('button', 'acento-clase', ETIQUETAS[c], grupo);
        b.type = 'button';
        b.dataset.clase = c;
        b.addEventListener('click', () => { if (bloqueado) return; clase = c; pintar(); cambio(); });
        return b;
      });
    }
    el('p', 'acento-ayuda', pideClase ? 'No necesitas escribir guiones: escribe solo la palabra y elige su clasificación.' : 'Escribe solo la palabra; las mayúsculas no importan.', caja);

    function pintar() {
      botonesClase.forEach(b => {
        const on = b.dataset.clase === clase;
        b.classList.toggle('acento-elegida', on);
        b.setAttribute('aria-pressed', String(on));
        b.textContent = (on ? '✓ ' : '') + ETIQUETAS[b.dataset.clase];
        b.disabled = bloqueado;
      });
      botonesTilde.forEach(b => { b.disabled = bloqueado; });
      campo.disabled = bloqueado;
    }
    const api = {
      campo,
      valor: () => ({ palabra: campo.value.trim(), clase }),
      listo: () => normalizarPalabra(campo.value) !== '' && (!pideClase || clase !== ''),
      setBloqueado(b) { bloqueado = !!b; pintar(); },
      onEnter: null
    };
    function cambio() { if (cfg.onChange) cfg.onChange(api.valor(), api.listo()); }
    campo.addEventListener('input', cambio);
    campo.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') { ev.preventDefault(); if (api.listo() && cfg.onEnviar) cfg.onEnviar(); }
    });
    pintar();
    return api;
  }

  const api = {
    CLASES, TILDES, normalizarPalabra, normalizarClase, separar, leerRespuesta,
    evaluarAcento, describirAcento, serializarAcento, crearEmparejamiento, crearAcentuacion
  };
  root.DueloUI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
