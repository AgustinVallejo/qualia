CREATE TABLE IF NOT EXISTS pagos (
  referencia  TEXT PRIMARY KEY,
  curso       TEXT NOT NULL,
  nombre      TEXT NOT NULL,
  telefono    TEXT NOT NULL,
  centavos    INTEGER NOT NULL,
  estado      TEXT NOT NULL DEFAULT 'PENDING',
  transaccion TEXT,
  -- aviso: NULL (sin enviar), 'enviando', 'enviado' o 'simulado'
  aviso       TEXT,
  aviso_desde INTEGER,
  creado      INTEGER NOT NULL
);
