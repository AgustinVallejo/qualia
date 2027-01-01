import { eventoValido, urlCheckout } from './wompi.js';
import { enviarConfirmacion, normalizarCelular } from './whatsapp.js';
import { pagina, formulario } from './paginas.js';

const ENVIO_ABANDONADO = 5 * 60_000;

export default {
  async fetch(request, env) {
    const { pathname, searchParams } = new URL(request.url);
    const ruta = `${request.method} ${pathname}`;
    if (ruta === 'GET /') return mostrarFormulario(searchParams.get('curso'), env);
    if (ruta === 'POST /pagar') return pagar(request, env);
    if (ruta === 'POST /wompi') return recibirEvento(request, env);
    return pagina('No encontramos esta página', '', 404);
  },
};

function buscarCurso(id, env) {
  const cursos = JSON.parse(env.CURSOS);
  return Object.hasOwn(cursos, id) ? cursos[id] : null;
}

function mostrarFormulario(id, env) {
  const curso = buscarCurso(id ?? 'abierto', env);
  if (!curso) return pagina('No encontramos ese curso', '', 404);
  return formulario(id ?? 'abierto', curso);
}

async function pagar(request, env) {
  const prefijo = env.MODO === 'prueba' ? 'pub_test_' : 'pub_prod_';
  if (!env.WOMPI_LLAVE_PUBLICA?.startsWith(prefijo) || !env.WOMPI_INTEGRIDAD) {
    console.error('llaves de Wompi ausentes o de otro modo');
    return pagina('Los pagos no están disponibles por ahora', '', 503);
  }
  const datos = await request.formData().catch(() => null);
  const id = String(datos?.get('curso') ?? '');
  const curso = buscarCurso(id, env);
  // Las plantillas de WhatsApp no aceptan saltos de línea ni espacios seguidos.
  const nombre = String(datos?.get('nombre') ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const telefono = normalizarCelular(datos?.get('telefono'));
  if (!curso) return pagina('No encontramos ese curso', '', 400);
  if (!nombre || !telefono || datos.get('acepta') !== 'si') {
    return pagina('Revisa tus datos', 'Necesitamos tu nombre, un celular colombiano y tu autorización para escribirte.', 400);
  }

  const referencia = `qualia-${crypto.randomUUID()}`;
  const centavos = curso.precio * 100; // el precio sale de aquí, nunca del navegador
  await env.DB.prepare('INSERT INTO pagos (referencia, curso, nombre, telefono, centavos, creado) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(referencia, curso.nombre, nombre, telefono, centavos, Date.now()).run();
  return Response.redirect(await urlCheckout({ referencia, centavos, nombre, telefono, env }), 303);
}

// Wompi reintenta a los 30 minutos, 3 horas y 24 horas si no respondemos 200.
async function recibirEvento(request, env) {
  const evento = await request.json().catch(() => null);
  if (!(await eventoValido(evento, env.WOMPI_EVENTOS))) return new Response('firma inválida', { status: 401 });
  if (evento.event !== 'transaction.updated') return new Response('ignorado');

  const t = evento.data.transaction;
  const pago = await env.DB.prepare('SELECT * FROM pagos WHERE referencia = ?').bind(String(t.reference)).first();
  if (!pago) return new Response('ignorado'); // por ejemplo, un link de pago creado a mano
  if (t.amount_in_cents !== pago.centavos || t.currency !== 'COP') {
    console.error('monto distinto al esperado', pago.referencia);
    return new Response('ignorado');
  }

  // Un evento atrasado no puede devolver un pago aprobado a otro estado, salvo que se anule,
  // ni revivir uno anulado.
  await env.DB.prepare(`UPDATE pagos SET estado = ?1, transaccion = ?2 WHERE referencia = ?3
    AND estado != 'VOIDED' AND (estado != 'APPROVED' OR ?1 = 'VOIDED')`)
    .bind(t.status, t.id, pago.referencia).run();
  if (t.status !== 'APPROVED') return new Response('registrado');

  // Aparta el envío en un solo paso para que dos avisos simultáneos no manden dos mensajes.
  const ahora = Date.now();
  const apartado = await env.DB.prepare(`UPDATE pagos SET aviso = 'enviando', aviso_desde = ?1 WHERE referencia = ?2
    AND estado = 'APPROVED' AND (aviso IS NULL OR (aviso = 'enviando' AND aviso_desde < ?3))`)
    .bind(ahora, pago.referencia, ahora - ENVIO_ABANDONADO).run();
  if (!apartado.meta.changes) {
    const { aviso } = await env.DB.prepare('SELECT aviso FROM pagos WHERE referencia = ?').bind(pago.referencia).first();
    return aviso === 'enviando' ? new Response('en curso', { status: 503 }) : new Response('ya procesado');
  }

  let aviso = null;
  try {
    aviso = await enviarConfirmacion(pago, env);
  } catch (e) {
    console.error('no salió el WhatsApp', pago.referencia, e.message);
  }
  await env.DB.prepare('UPDATE pagos SET aviso = ? WHERE referencia = ?').bind(aviso, pago.referencia).run();
  return aviso ? new Response(aviso) : new Response('reintentar', { status: 500 });
}
