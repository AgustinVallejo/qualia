// Deja el celular como 57XXXXXXXXXX, o null si no es un celular colombiano.
export function normalizarCelular(texto) {
  const d = String(texto ?? '').replace(/\D/g, '').replace(/^57(?=3\d{9}$)/, '');
  return /^3\d{9}$/.test(d) ? `57${d}` : null;
}

// Envía la plantilla aprobada por Meta: {{1}} es el nombre y {{2}} el curso.
export async function enviarConfirmacion({ telefono, nombre, curso }, env) {
  if (!env.WHATSAPP_TOKEN) {
    if (env.MODO !== 'prueba') throw new Error('falta WHATSAPP_TOKEN');
    return 'simulado';
  }
  const r = await fetch(`${env.META_API}/${env.WHATSAPP_NUMERO_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: telefono,
      type: 'template',
      template: {
        name: env.WHATSAPP_PLANTILLA,
        language: { code: env.WHATSAPP_IDIOMA },
        components: [{ type: 'body', parameters: [nombre, curso].map(text => ({ type: 'text', text })) }],
      },
    }),
  });
  if (!r.ok) {
    const { error } = await r.json().catch(() => ({}));
    throw new Error(`Meta respondió ${r.status}, código ${error?.code ?? 'desconocido'}`);
  }
  return 'enviado';
}
