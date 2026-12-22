-- Umbrales de la señal «Copia al índice» (web/src/calculo/senales.ts), editables en Ajustes.
insert into fondos.ajuste (clave, valor, descripcion) values
  ('indice_r2',  95, 'Copia al índice: fondo activo con un R² a 3 años con su índice desde este valor (0–100) y que no lo bate'),
  ('indice_ter', 1,  'Copia al índice: y con un TER desde este %')
on conflict (clave) do nothing;
