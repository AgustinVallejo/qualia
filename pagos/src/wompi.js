export async function sha256(texto) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// https://docs.wompi.co/en/docs/colombia/widget-checkout-web/
export const firmaIntegridad = (referencia, centavos, moneda, secreto) =>
  sha256(`${referencia}${centavos}${moneda}${secreto}`);

// https://docs.wompi.co/en/docs/colombia/eventos/
// Wompi decide en cada evento qué campos firma, por eso la lista se lee de signature.properties.
export async function eventoValido(evento, secreto) {
  const { properties, checksum } = evento?.signature ?? {};
  if (!secreto || !Array.isArray(properties) || typeof checksum !== 'string') return false;
  // Lo que usamos para decidir tiene que estar cubierto por la firma.
  for (const campo of ['transaction.id', 'transaction.status', 'transaction.amount_in_cents']) {
    if (!properties.includes(campo)) return false;
  }
  const valores = properties.map(ruta => String(ruta).split('.').reduce((o, k) => o?.[k], evento.data));
  const esperado = await sha256(valores.join('') + evento.timestamp + secreto);
  const recibido = checksum.toLowerCase();
  if (recibido.length !== esperado.length) return false;
  let diferencia = 0;
  for (let i = 0; i < esperado.length; i++) diferencia |= esperado.charCodeAt(i) ^ recibido.charCodeAt(i);
  return diferencia === 0;
}

export async function urlCheckout({ referencia, centavos, nombre, telefono, env }) {
  const q = new URLSearchParams({
    'public-key': env.WOMPI_LLAVE_PUBLICA,
    currency: 'COP',
    'amount-in-cents': centavos,
    reference: referencia,
    'signature:integrity': await firmaIntegridad(referencia, centavos, 'COP', env.WOMPI_INTEGRIDAD),
    'redirect-url': env.URL_REGRESO,
    'customer-data:full-name': nombre,
    'customer-data:phone-number': telefono.slice(2),
    'customer-data:phone-number-prefix': '+57',
  });
  return `https://checkout.wompi.co/p/?${q}`;
}
