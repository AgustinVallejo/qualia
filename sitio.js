// Datos de contacto. Mientras estén vacíos, el sitio no muestra botones de contacto.
// whatsapp: número con indicativo y sin espacios, por ejemplo '573001234567'.
const CONTACTO = { whatsapp: '', correo: 'info@qualiatech.org' };

const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;

for (const p of document.querySelectorAll('.contacto')) {
  const mensaje = encodeURIComponent(p.dataset.mensaje);
  const enlace = (texto, href) => {
    const a = document.createElement('a');
    a.textContent = texto;
    a.href = href;
    p.append(a);
  };
  if (CONTACTO.whatsapp) enlace('Escríbenos por WhatsApp', `https://wa.me/${CONTACTO.whatsapp}?text=${mensaje}`);
  if (CONTACTO.correo) enlace(`Escríbenos a ${CONTACTO.correo}`, `mailto:${CONTACTO.correo}?subject=Cursos%20Qualia&body=${mensaje}`);
}

/* ---------- Burbujas: cada una abre el detalle de su curso ---------- */

const burbujas = [...document.querySelectorAll('.burbuja')];
const dialogos = [...document.querySelectorAll('dialog')];

// El enlace (#abierto, #empresas) manda, así el botón Atrás cierra y cada curso se puede compartir.
function mostrarSegunEnlace() {
  const id = location.hash.slice(1);
  for (const d of dialogos) {
    if (d.id !== id) { if (d.open) d.close(); continue; }
    if (d.open) continue;
    const r = document.querySelector(`.burbuja.${id}`).getBoundingClientRect();
    d.style.setProperty('--cx', `${r.left + r.width * 0.48}px`);
    d.style.setProperty('--cy', `${r.top + r.height * 0.46}px`);
    d.style.setProperty('--r', `${r.width * 0.39}px`);
    d.showModal();
    d.scrollTop = 0;
  }
}
for (const d of dialogos) {
  d.querySelector('.cerrar').addEventListener('click', () => d.close());
  d.addEventListener('close', () => {
    if (location.hash.slice(1) === d.id) history.replaceState(null, '', location.pathname + location.search);
  });
}
addEventListener('hashchange', mostrarSegunEnlace);
mostrarSegunEnlace();

/* ---------- Gradiente que sigue el mouse ---------- */

const lienzo = document.getElementById('fondo');
const gl = lienzo.getContext('webgl', { antialias: false });
let pintar = () => {};

if (gl) {
  const sombra = (tipo, codigo) => {
    const s = gl.createShader(tipo);
    gl.shaderSource(s, codigo);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sombra(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'));
  // Mismos colores y misma mezcla de los fondos de las diapositivas, más dos manchas que persiguen el mouse.
  gl.attachShader(prog, sombra(gl.FRAGMENT_SHADER, `
    precision highp float;
    uniform vec2 tam, cerca, lejos;
    uniform float t;
    vec3 num; float den;
    void mancha(vec2 p, vec2 c, float s, float fuerza, vec3 color, float prop){
      vec2 d = (p - c) * vec2(prop, 1.);
      float g = exp(-dot(d, d) / (2. * s * s)) * fuerza;
      num += g * color; den += g;
    }
    void main(){
      vec2 p = gl_FragCoord.xy / tam; p.y = 1. - p.y;
      float prop = clamp(tam.x / tam.y, .6, 1.8);
      vec2 q = p + vec2(.07 * sin(3.1 * p.y + t * .5) + .03 * sin(6. * p.y - t * .3),
                        .08 * sin(2.7 * p.x + 1.7 + t * .4));
      num = vec3(.827, .863, .984) * .35; den = .35;
      mancha(q, vec2(.05, .10), .35, 1.6, vec3(.651, .800, .969), prop);
      mancha(q, vec2(.95, .05), .35, 1.6, vec3(.765, .698, .969), prop);
      mancha(q, vec2(.50, .55), .30, 1.6, vec3(.851, .886, .988), prop);
      mancha(q, vec2(.95, .95), .35, 1.6, vec3(.663, .714, .965), prop);
      mancha(q, vec2(.05, .95), .35, 1.6, vec3(.812, .776, .980), prop);
      vec2 m = q - p;
      mancha(p + m * .6, lejos, .26, 3.2, vec3(.718, .600, 1.), prop);
      mancha(p + m * .6, cerca, .17, 5.5, vec3(.490, .780, 1.), prop);
      gl_FragColor = vec4(num / den, 1.);
    }`));
  gl.linkProgram(prog);
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(prog, 0, 'p');
  gl.vertexAttribPointer(gl.getAttribLocation(prog, 'p'), 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(['tam', 'cerca', 'lejos', 't'].map(n => [n, gl.getUniformLocation(prog, n)]));

  const ajustar = () => {
    // Un gradiente suave no necesita resolución completa: a la mitad se ve igual y gasta menos.
    lienzo.width = Math.ceil(innerWidth / 2);
    lienzo.height = Math.ceil(innerHeight / 2);
    gl.viewport(0, 0, lienzo.width, lienzo.height);
    gl.uniform2f(u.tam, lienzo.width, lienzo.height);
  };
  addEventListener('resize', ajustar);
  ajustar();
  pintar = (t, cerca, lejos) => {
    gl.uniform1f(u.t, t);
    gl.uniform2f(u.cerca, cerca.x, cerca.y);
    gl.uniform2f(u.lejos, lejos.x, lejos.y);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

// Ruido fino encima del gradiente, como en las diapositivas.
{
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    img.data.fill(Math.random() < 0.5 ? 0 : 255, i, i + 3);
    img.data[i + 3] = Math.random() * 26;
  }
  ctx.putImageData(img, 0, 0);
  document.getElementById('grano').style.background = `url(${c.toDataURL()})`;
}

/* ---------- Animación ---------- */

const mouse = { x: 0.62, y: 0.4 };
const cerca = { ...mouse };
const lejos = { ...mouse };
let ultimoMovimiento = -Infinity;

for (const tipo of ['pointermove', 'pointerdown']) {
  addEventListener(tipo, e => {
    mouse.x = e.clientX / innerWidth;
    mouse.y = e.clientY / innerHeight;
    ultimoMovimiento = performance.now();
  }, { passive: true });
}

let antes = performance.now();
function cuadro(ahora) {
  const dt = Math.min((ahora - antes) / 1000, 0.1);
  antes = ahora;
  const t = quieto ? 0 : ahora / 1000;

  // Sin mouse (celular, o nadie lo mueve hace rato) el color pasea solo.
  if (!quieto && ahora - ultimoMovimiento > 6000) {
    const k = 1 - Math.exp(-dt * 0.8);
    mouse.x += (0.5 + 0.36 * Math.sin(t * 0.37) - mouse.x) * k;
    mouse.y += (0.5 + 0.34 * Math.cos(t * 0.29) - mouse.y) * k;
  }
  const seguir = (punto, meta, rapidez) => {
    const k = 1 - Math.exp(-dt * rapidez);
    punto.x += (meta.x - punto.x) * k;
    punto.y += (meta.y - punto.y) * k;
  };
  seguir(cerca, mouse, 7);
  seguir(lejos, cerca, 1.8);

  // Con un curso abierto el fondo está tapado: no se pinta.
  if (!dialogos.some(d => d.open)) {
    pintar(t, cerca, lejos);
    const cajas = burbujas.map(b => b.getBoundingClientRect());
    burbujas.forEach((b, i) => {
      const r = cajas[i];
      const dx = cerca.x * innerWidth - (r.left + r.width * 0.48);
      const dy = cerca.y * innerHeight - (r.top + r.height * 0.31);
      const d = Math.hypot(dx, dy) || 1;
      const fuerza = Math.min(d / (r.width * 0.5), 1);
      b.style.setProperty('--ox', `${dx / d * fuerza * 13}px`);
      b.style.setProperty('--oy', `${dy / d * fuerza * 8}px`);
      if (!quieto) {
        b.style.setProperty('--x', `${(cerca.x - 0.5) * (i ? -22 : 22)}px`);
        b.style.setProperty('--y', `${(cerca.y - 0.5) * (i ? -16 : 16)}px`);
      }
    });
  }
  requestAnimationFrame(cuadro);
}
requestAnimationFrame(cuadro);
