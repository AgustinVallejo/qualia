const escapar = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

const html = (titulo, cuerpo, status = 200) => new Response(`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapar(titulo)} · Qualia</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 1.05rem/1.5 system-ui, sans-serif; color: #1f2440;
    background: linear-gradient(135deg, #a6ccf7, #d9e2fc 50%, #c3b2f7); }
  main { box-sizing: border-box; width: min(100%, 27rem); padding: 2rem 1.5rem; }
  h1 { margin: 0 0 .25rem; font-size: 1.8rem; line-height: 1.15; }
  label { display: block; margin-top: 1.1rem; font-weight: 600; }
  input:not([type=checkbox]) { box-sizing: border-box; width: 100%; margin-top: .3rem; padding: .75rem; font: inherit; border: 1px solid #7d86b8; border-radius: .7rem; background: #fff; }
  .acepta { display: flex; gap: .6rem; align-items: start; font-weight: 400; font-size: .95rem; }
  .acepta input { margin-top: .3rem; }
  button { width: 100%; margin-top: 1.5rem; padding: .9rem; font: inherit; font-weight: 700; color: #fff; background: #3340a8; border: 0; border-radius: 99px; cursor: pointer; }
</style></head><body><main><h1>${escapar(titulo)}</h1>${cuerpo}</main></body></html>`,
  { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });

export const pagina = (titulo, texto, status) => html(titulo, `<p>${escapar(texto)}</p>`, status);

export const formulario = (id, curso) => html(curso.nombre, `
  <p>$${curso.precio.toLocaleString('es-CO')} COP</p>
  <form method="post" action="/pagar">
    <input type="hidden" name="curso" value="${escapar(id)}">
    <label>Nombre<input name="nombre" autocomplete="name" maxlength="80" required></label>
    <label>Celular con WhatsApp<input name="telefono" type="tel" inputmode="tel" autocomplete="tel" placeholder="300 123 4567" required></label>
    <label class="acepta"><input type="checkbox" name="acepta" value="si" required>
      <span>Autorizo a Qualia a guardar estos datos y a escribirme por WhatsApp sobre mi pago y mi curso.</span></label>
    <button>Ir a pagar</button>
  </form>`);
