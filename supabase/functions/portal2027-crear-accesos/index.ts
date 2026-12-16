// portal2027-crear-accesos — Edge Function (servidor), solo administración.
// Etapa 7: usa seguridad compartida y conserva la contraseña de las cuentas ya vinculadas.
// Recibe { accesos: [{ codigo, cedula }] }. Las cuentas nuevas mantienen el flujo
// anterior hasta activar PORTAL2027_CLAVES_TEMPORALES=true en el servidor.
// En modo temporal devuelve la clave solo al administrador que crea la cuenta.
// Restablecer una cuenta existente requiere restablecer:true, una sola cuenta y confirmación en Administración.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';

import { comprobarSolicitudPortal, comprobarAdministradorPortal, responderPortal as responder } from '../_shared/portal2027-seguridad.ts';

const DOMINIO = 'estudiantes.portal2027.app'; // dominio interno; no recibe correos
const MAX_LOTE = 200;

function generarClaveTemporal() {
  // 64 símbolos: el módulo no introduce sesgo en bytes aleatorios.
  const alfabeto = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return 'J7' + Array.from(bytes, b => alfabeto[b % 64]).join('');
}

// Misma regla que en la pantalla de entrada: solo letras y números, en mayúsculas.
// "8-123-456" y "8123456" dan la misma contraseña.
const normalizarCedula = (c: string) => String(c || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
const correoDe = (codigo: string) => codigo.toLowerCase().replace(/[^a-z0-9]/g, '') + '@' + DOMINIO;

// Guarda la cédula cifrada (control de duplicados y «ver cédula» en Administración).
// Si el estudiante ya tiene una guardada, no se cambia (reimportar no altera nada).
// deno-lint-ignore no-explicit-any
async function guardarCedulaPrivada(servicio: any, id: string, clave: string, soloSiFalta: boolean): Promise<string | null> {
  if (clave.length < 6) return null;
  if (soloSiFalta) {
    const { data } = await servicio.from('portal2027_cedulas_privadas').select('estudiante_id').eq('estudiante_id', id).maybeSingle();
    if (data) return null;
  }
  const { error } = await servicio.rpc('portal2027_guardar_cedula_privada', { p_id: id, p_cedula: clave });
  return error ? error.message : null;
}

Deno.serve(async (req) => {
  const rechazo = comprobarSolicitudPortal(req);
  if (rechazo) return rechazo;

  const servicio = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const permiso = await comprobarAdministradorPortal(req, servicio);
  if (permiso.respuesta) return permiso.respuesta;
  const usuario = permiso.usuario;
  if (!usuario) return responder({ error: 'Inicie sesión nuevamente.' }, 401);

  let cuerpo: { accesos?: { codigo?: string; cedula?: string }[]; restablecer?: boolean };
  try { cuerpo = await req.json(); } catch { return responder({ error: 'Solicitud no válida' }, 400); }
  const accesos = cuerpo?.accesos;
  const restablecer = cuerpo?.restablecer === true;
  const usarTemporal = Deno.env.get('PORTAL2027_CLAVES_TEMPORALES') === 'true';
  if (!Array.isArray(accesos) || accesos.length === 0) return responder({ error: 'No hay accesos para crear' }, 400);
  if (restablecer && accesos.length !== 1) return responder({ error: 'Restablezca una sola cuenta por vez.' }, 400);
  if (accesos.length > MAX_LOTE) return responder({ error: 'Máximo ' + MAX_LOTE + ' por envío' }, 400);

  const resultados: { codigo: string; estado: 'creado' | 'actualizado' | 'error'; detalle?: string; clave_temporal?: string }[] = [];

  for (const a of accesos) {
    const codigo = String(a?.codigo || '').trim();
    const clave = normalizarCedula(a?.cedula || '');
    const fallo = (detalle: string) => resultados.push({ codigo, estado: 'error', detalle });

    if (!codigo) { fallo('Falta el código'); continue; }
    if ((restablecer || !usarTemporal) && (clave.length < 6 || clave.length > 30)) { fallo('Cédula inválida (6 a 30 letras o números)'); continue; }

    const { data: ficha } = await servicio.from('portal2027_estudiantes')
      .select('id, nombres, apellidos, usuario_id').ilike('codigo', codigo).maybeSingle();
    if (!ficha) { fallo('No existe un estudiante con ese código'); continue; }
    if (restablecer && !ficha.usuario_id) { fallo('El estudiante todavía no tiene cuenta vinculada. Cree su acceso primero.'); continue; }

    // Repetir una importación nunca debe deshacer una contraseña personal.
    // Se conserva "actualizado" para que el panel actual interprete la respuesta;
    // en este caso significa acceso ya vinculado, sin cambiar la contraseña.
    if (ficha.usuario_id) {
      if (restablecer) {
        const { error: cambio } = await servicio.auth.admin.updateUserById(ficha.usuario_id, { password: clave });
        if (cambio) { fallo('No se pudo restablecer el acceso: ' + cambio.message); continue; }
        const ec = await guardarCedulaPrivada(servicio, ficha.id, clave, false);
        if (ec) { fallo('Contraseña restablecida, pero no se pudo actualizar la cédula privada: ' + ec); continue; }
        resultados.push({ codigo, estado: 'actualizado', detalle: 'Contraseña restablecida con la cédula indicada.' });
        continue;
      }
      const ec0 = await guardarCedulaPrivada(servicio, ficha.id, clave, true);
      if (ec0) { fallo('Acceso ya vinculado, pero no se guardó la cédula privada: ' + ec0); continue; }
      resultados.push({
        codigo,
        estado: 'actualizado',
        detalle: 'Cuenta ya vinculada. Se conservó su contraseña; no se restableció.',
      });
      continue;
    }

    const claveIngreso = usarTemporal ? generarClaveTemporal() : clave;
    const { data: nuevo, error: ec } = await servicio.auth.admin.createUser({
      email: correoDe(codigo),
      password: claveIngreso,
      email_confirm: true,
      ...(usarTemporal ? { app_metadata: { portal2027_requiere_cambio_clave: true } } : {}),
      user_metadata: { nombres: ficha.nombres, apellidos: ficha.apellidos },
    });
    if (ec || !nuevo?.user) { fallo('No se pudo crear la cuenta: ' + (ec?.message || 'error')); continue; }
    const uid = nuevo.user.id;

    const { error: e1 } = await servicio.from('portal2027_estudiantes')
      .update({ usuario_id: uid, invitado_en: new Date().toISOString() }).eq('id', ficha.id);
    if (e1) { fallo('Cuenta creada pero no se pudo vincular: ' + e1.message); continue; }
    const { error: e2 } = await servicio.from('portal2027_roles_usuario')
      .upsert({ usuario_id: uid, rol: 'estudiante', asignado_por: usuario.id }, { onConflict: 'usuario_id,rol', ignoreDuplicates: true });
    if (e2) { fallo('Cuenta vinculada pero sin rol: ' + e2.message); continue; }
    const e3 = await guardarCedulaPrivada(servicio, ficha.id, clave, false);
    if (e3) { fallo('Cuenta creada pero no se guardó la cédula privada: ' + e3); continue; }
    resultados.push({ codigo, estado: 'creado',
      ...(usarTemporal ? { clave_temporal: claveIngreso } : {}),
    });
  }

  return responder({ ok: true, resultados });
});
