# Pagos de Qualia

Función de Cloudflare Workers que cobra con Wompi y manda un WhatsApp cuando el pago queda aprobado. Está en **modo de prueba**: no acepta llaves reales de Wompi.

1. `GET /?curso=abierto` muestra el formulario: nombre, celular y autorización.
2. `POST /pagar` guarda el pago, lo firma y lleva a la persona a Wompi.
3. `POST /wompi` recibe el aviso de Wompi, revisa la firma y el monto, y envía el WhatsApp una sola vez. Si WhatsApp falla, responde 500 para que Wompi reintente (30 minutos, 3 horas y 24 horas).

El sitio solo necesita un enlace al formulario.

## Probar en el computador

```
npm install
npm test
```

## Publicar en modo de prueba

```
npx wrangler login
npx wrangler d1 create qualia-pagos        # copiar el database_id a wrangler.toml
npx wrangler d1 execute qualia-pagos --remote --file esquema.sql
npx wrangler secret put WOMPI_LLAVE_PUBLICA   # pub_test_...
npx wrangler secret put WOMPI_INTEGRIDAD
npx wrangler secret put WOMPI_EVENTOS
npx wrangler deploy
```

En el panel de Wompi, ambiente Sandbox, poner como URL de eventos la dirección de la función terminada en `/wompi`.

Sin `WHATSAPP_TOKEN` el envío se simula. Para enviar de verdad: `npx wrangler secret put WHATSAPP_TOKEN` y `WHATSAPP_NUMERO_ID`.

Este repositorio es para publicarse: las llaves van solo con `wrangler secret`, nunca en un archivo.

## Plantilla de WhatsApp

Nombre `confirmacion_pago`, categoría utilidad, idioma español (`es`):

> Hola {{1}}, recibimos tu pago de {{2}}. Tu cupo está confirmado. Pronto te escribimos por aquí con la fecha y el lugar.

## Antes de cobrar de verdad

- Definir la tarifa en `CURSOS` y si el IVA va incluido (hoy no se le informa a Wompi).
- Publicar una política de tratamiento de datos y enlazarla en el formulario.
- Cambiar `MODO` a `produccion`, usar las llaves y la URL de eventos de producción, y una base de datos distinta de la de prueba.
