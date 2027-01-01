import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import { firmaIntegridad, eventoValido, sha256 } from '../src/wompi.js';
import { normalizarCelular } from '../src/whatsapp.js';

const EVENTOS = 'test_events_abc';
const INTEGRIDAD = 'test_integrity_abc';
const modulos = ['index', 'wompi', 'whatsapp', 'paginas'].map(n => ({ type: 'ESModule', path: `src/${n}.js` }));

let meta, recibidos = [], respuestaMeta = 200, demora = 0;
const abiertos = [];

async function worker(extra = {}) {
  const mf = new Miniflare({
    modules: modulos, compatibilityDate: '2026-08-01', d1Databases: ['DB'],
    bindings: {
      MODO: 'prueba', CURSOS: '{"abierto":{"nombre":"Curso abierto","precio":150000}}', URL_REGRESO: 'https://qualiatech.org/',
      WOMPI_LLAVE_PUBLICA: 'pub_test_x', WOMPI_INTEGRIDAD: INTEGRIDAD, WOMPI_EVENTOS: EVENTOS,
      WHATSAPP_TOKEN: 'token', WHATSAPP_NUMERO_ID: '999', WHATSAPP_PLANTILLA: 'confirmacion_pago', WHATSAPP_IDIOMA: 'es',
      META_API: `http://127.0.0.1:${meta.address().port}`, ...extra,
    },
  });
  abiertos.push(mf);
  const db = await mf.getD1Database('DB');
  const sql = (await readFile('esquema.sql', 'utf8')).replace(/--.*$/gm, '').replace(/\s+/g, ' ');
  await db.exec(sql);
  return { mf, db };
}

const enviarFormulario = (mf, campos = {}) => mf.dispatchFetch('http://x/pagar', {
  method: 'POST', redirect: 'manual',
  body: new URLSearchParams({ curso: 'abierto', nombre: 'Ana  Ruiz', telefono: '300 123 4567', acepta: 'si', ...campos }),
});

async function comprar(mf) {
  const r = await enviarFormulario(mf);
  assert.equal(r.status, 303);
  return new URL(r.headers.get('location')).searchParams;
}

async function evento(reference, cambios = {}, secreto = EVENTOS) {
  const transaction = { id: '1-2', status: 'APPROVED', amount_in_cents: 15000000, currency: 'COP', reference, ...cambios };
  const timestamp = 1767279600;
  return {
    event: 'transaction.updated', data: { transaction }, timestamp,
    signature: {
      properties: ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'],
      checksum: await sha256(`${transaction.id}${transaction.status}${transaction.amount_in_cents}${timestamp}${secreto}`),
    },
  };
}
const avisar = (mf, e) => mf.dispatchFetch('http://x/wompi', { method: 'POST', body: JSON.stringify(e) });

before(async () => {
  meta = createServer(async (req, res) => {
    let cuerpo = '';
    for await (const c of req) cuerpo += c;
    recibidos.push({ url: req.url, auth: req.headers.authorization, cuerpo: JSON.parse(cuerpo) });
    await new Promise(r => setTimeout(r, demora));
    res.writeHead(respuestaMeta, { 'Content-Type': 'application/json' }).end('{"error":{"code":131000}}');
  });
  await new Promise(r => meta.listen(0, '127.0.0.1', r));
});
beforeEach(() => { recibidos = []; respuestaMeta = 200; demora = 0; });
after(async () => { await Promise.allSettled(abiertos.map(m => m.dispose())); meta.close(); });

test('las firmas siguen los ejemplos de la documentación de Wompi', async () => {
  assert.equal(
    await firmaIntegridad('sk8-438k4-xmxm392-sn2m', 2490000, 'COP', 'prod_integrity_Z5mMke9x0k8gpErbDqwrJXMqsI6SFli6'),
    '37c8407747e595535433ef8f6a811d853cd943046624a0ec04662b17bbf33bf5');
  // La documentación publica otro resultado (3476DDA5...) que no es el SHA-256 de la cadena que ella misma muestra.
  // Aquí se firma esa misma cadena, en mayúsculas como en el ejemplo.
  const secreto = 'prod_events_OcHnIzeBl5socpwByQ4hA52Em3USQ93Z';
  assert.ok(await eventoValido({
    data: { transaction: { id: '1234-1610641025-49201', status: 'APPROVED', amount_in_cents: 4490000 } }, timestamp: 1530291411,
    signature: {
      properties: ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'],
      checksum: (await sha256(`1234-1610641025-49201APPROVED44900001530291411${secreto}`)).toUpperCase(),
    },
  }, secreto));
});

test('normaliza celulares colombianos', () => {
  for (const t of ['3001234567', '+57 300 123 4567', '57-300-123-4567']) assert.equal(normalizarCelular(t), '573001234567');
  for (const t of ['6041234567', '300123', '', null, '+1 300 123 4567']) assert.equal(normalizarCelular(t), null);
});

test('del formulario a Wompi y del pago aprobado a un solo WhatsApp', async () => {
  const { mf, db } = await worker();
  const q = await comprar(mf);
  assert.equal(q.get('amount-in-cents'), '15000000');
  assert.equal(q.get('signature:integrity'), await firmaIntegridad(q.get('reference'), 15000000, 'COP', INTEGRIDAD));
  const e = await evento(q.get('reference'));
  assert.equal((await avisar(mf, e)).status, 200);
  assert.equal((await avisar(mf, e)).status, 200);
  assert.equal(recibidos.length, 1);
  assert.equal(recibidos[0].url, '/999/messages');
  assert.equal(recibidos[0].auth, 'Bearer token');
  assert.equal(recibidos[0].cuerpo.to, '573001234567');
  assert.deepEqual(recibidos[0].cuerpo.template.components[0].parameters.map(p => p.text), ['Ana Ruiz', 'Curso abierto']);
  assert.equal((await db.prepare('SELECT aviso FROM pagos').first()).aviso, 'enviado');
});

test('dos avisos simultáneos mandan un solo mensaje', async () => {
  const { mf } = await worker();
  const e = await evento((await comprar(mf)).get('reference'));
  demora = 300;
  const estados = (await Promise.all([avisar(mf, e), avisar(mf, e)])).map(r => r.status).sort();
  assert.deepEqual(estados, [200, 503]);
  assert.equal(recibidos.length, 1);
});

test('si WhatsApp falla, pide reintento y el reintento lo envía', async () => {
  const { mf } = await worker();
  const e = await evento((await comprar(mf)).get('reference'));
  respuestaMeta = 500;
  assert.equal((await avisar(mf, e)).status, 500);
  respuestaMeta = 200;
  assert.equal((await avisar(mf, e)).status, 200);
  assert.equal(recibidos.length, 2);
});

test('no escribe si la firma, el estado, el monto o la referencia no cuadran', async () => {
  const { mf, db } = await worker();
  const ref = (await comprar(mf)).get('reference');
  assert.equal((await avisar(mf, await evento(ref, {}, 'otro'))).status, 401);
  assert.equal((await avisar(mf, null)).status, 401);
  assert.equal((await avisar(mf, await evento(ref, { amount_in_cents: 100 }))).status, 200);
  assert.equal((await avisar(mf, await evento('otra'))).status, 200);
  assert.equal((await db.prepare('SELECT estado FROM pagos').first()).estado, 'PENDING');
  assert.equal((await avisar(mf, await evento(ref, { status: 'DECLINED' }))).status, 200);
  assert.equal(recibidos.length, 0);
});

test('un pago anulado no manda mensaje aunque llegue tarde la aprobación', async () => {
  const { mf, db } = await worker();
  const ref = (await comprar(mf)).get('reference');
  await avisar(mf, await evento(ref, { status: 'VOIDED' }));
  await avisar(mf, await evento(ref));
  assert.equal(recibidos.length, 0);
  assert.equal((await db.prepare('SELECT estado FROM pagos').first()).estado, 'VOIDED');
});

test('rechaza datos incompletos y llaves reales en modo prueba', async () => {
  const { mf } = await worker();
  for (const c of [{ nombre: ' ' }, { telefono: '123' }, { acepta: '' }, { curso: 'toString' }]) {
    assert.equal((await enviarFormulario(mf, c)).status, 400);
  }
  const real = await worker({ WOMPI_LLAVE_PUBLICA: 'pub_prod_x' });
  assert.equal((await enviarFormulario(real.mf)).status, 503);
});

test('sin token simula en prueba y falla en producción', async () => {
  const a = await worker({ WHATSAPP_TOKEN: '' });
  const r = await avisar(a.mf, await evento((await comprar(a.mf)).get('reference')));
  assert.equal(await r.text(), 'simulado');
  const b = await worker({ WHATSAPP_TOKEN: '', MODO: 'produccion', WOMPI_LLAVE_PUBLICA: 'pub_prod_x' });
  assert.equal((await avisar(b.mf, await evento((await comprar(b.mf)).get('reference')))).status, 500);
  assert.equal(recibidos.length, 0);
});
