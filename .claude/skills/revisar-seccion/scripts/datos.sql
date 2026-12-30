-- Datos reales para capturar.js: pásala con execute_sql (solo lee) y copia el fichero que guarda la herramienta a la carpeta de --datos.
-- Una columna por tabla (con las tablas enlazadas y el orden que pide web/src/datos) o por función (rpc_NOMBRE).
-- Si capturar.js dice «SIN DATOS», añade esa columna aquí o en otra consulta; todos los ficheros de la carpeta se juntan.
with c as (select * from fondos.cartera where not archivada),
     cf as (select * from fondos.cartera_fondo where cartera_id in (select id from c)),
     i as (select isin from cf union select isin from fondos.seguimiento),
     f as (select * from fondos.fondo where isin in (select isin from i))
select
  (select jsonb_agg(to_jsonb(c) || jsonb_build_object('cartera_fondo', (select coalesce(jsonb_agg(jsonb_build_object('peso', cf.peso, 'fondo', to_jsonb(f))), '[]') from cf join f using (isin) where cf.cartera_id = c.id), 'cartera_cambio', (select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc), '[]') from fondos.cartera_cambio x where x.cartera_id = c.id)) order by nombre) from c) as cartera,
  (select jsonb_agg(to_jsonb(cf) || jsonb_build_object('cartera', jsonb_build_object('id', c.id, 'nombre', c.nombre, 'archivada', false)) order by cf.peso desc) from cf join c on c.id = cf.cartera_id) as cartera_fondo,
  (select jsonb_agg(to_jsonb(x) order by id desc) from fondos.cartera_cambio x where cartera_id in (select id from c)) as cartera_cambio,
  (select jsonb_agg(to_jsonb(x) || jsonb_build_object('fondo', (select to_jsonb(g) from fondos.fondo g where g.isin = x.entra)) order by orden, sale) from fondos.cartera_mejora x where cartera_id in (select id from c)) as cartera_mejora,
  (select jsonb_agg(to_jsonb(x)) from fondos.diversificacion_base x) as diversificacion_base,
  (select jsonb_agg(to_jsonb(p) || jsonb_build_object('plan_hueco', (select coalesce(jsonb_agg(to_jsonb(h)), '[]') from fondos.plan_hueco h where h.plan_id = p.id)) order by nombre) from fondos.plan p) as plan,
  (select jsonb_agg(to_jsonb(x)) from fondos.plan_hueco x) as plan_hueco,
  (select jsonb_agg(to_jsonb(x) || jsonb_build_object('fondo', to_jsonb(f)) order by alta desc) from fondos.seguimiento x join f using (isin)) as seguimiento,
  (select jsonb_agg(to_jsonb(f)) from f) as fondo,
  (select jsonb_agg(to_jsonb(x) order by isin, ventana, nombre) from fondos.metrica x where isin in (select isin from i)) as metrica,
  (select jsonb_agg(to_jsonb(x) order by isin, fecha) from fondos.nota_semanal x where isin in (select isin from i)) as nota_semanal,
  (select jsonb_agg(to_jsonb(x)) from fondos.composicion_completa x where isin in (select isin from cf)) as composicion_completa,
  (select jsonb_agg(jsonb_build_object('isin', isin) || (datos - 'posiciones' - 'nombres' - 'isins' - 'pesos' - 'clases')) from fondos.composicion where isin in (select proxy_isin from fondos.indice)) as composicion, -- los índices, para su marca en Exposición
  (select jsonb_agg(jsonb_build_object('isin', isin, 'fecha', fecha, 'valor', valor) order by isin, fecha) from fondos.valor_liquidativo where fecha > current_date - 1900 and isin in (select isin from cf)) as valor_liquidativo,
  (select jsonb_agg(to_jsonb(x) order by nombre) from fondos.indice x) as indice,
  (select jsonb_agg(jsonb_build_object('clave', clave, 'datos', case when clave = 'screener' -- una muestra del universo: entero son unos 12 MB
      then (select jsonb_agg(x) from jsonb_array_elements(datos::jsonb) x where x ->> 'isin' like 'IE00B%') else datos::jsonb end))
    from fondos.precalculado where clave in ('screener', 'categorias')) as precalculado,
  (select jsonb_agg(to_jsonb(x)) from fondos.referencia_serie x where clave like 'indice:%' or clave in (select 'media:' || categoria from f)) as referencia_serie,
  (select jsonb_agg(jsonb_build_object('isin', isin, 'abierto', abierto)) from fondos.myinvestor where isin in (select isin from i)) as myinvestor,
  (select jsonb_agg(to_jsonb(x) order by clave) from fondos.ajuste x) as ajuste,
  (select jsonb_agg(to_jsonb(x) order by id) from fondos.perfil_screener x) as perfil_screener,
  (select jsonb_agg(to_jsonb(x) order by ts desc) from fondos.registro_descarga x where fuente = 'vigilancia' and ts > now() - interval '15 days') as registro_descarga,
  (select jsonb_agg(to_jsonb(x) || jsonb_build_object('fondo', jsonb_build_object('isin', f.isin)) order by fecha desc) from fondos.cambio_gestor x join f on f.id = x.fondo_id) as cambio_gestor,
  (select jsonb_agg(jsonb_build_object('fecha', fecha, 'patrimonio_meur', x.patrimonio_meur, 'fondo', jsonb_build_object('isin', f.isin)) order by fecha) from fondos.historial_patrimonio x join f on f.id = x.fondo_id) as historial_patrimonio,
  (select jsonb_agg(to_jsonb(x) || jsonb_build_object('fondo', jsonb_build_object('isin', f.isin)) order by fecha_cartera) from fondos.historial_rf x join f on f.id = x.fondo_id) as historial_rf,
  (select jsonb_object_agg(categoria, (select jsonb_agg(to_jsonb(x)) from fondos.distribucion_categoria(categoria) x)) from (select distinct categoria from f where categoria is not null) k) as rpc_distribucion_categoria,
  (select jsonb_agg(to_jsonb(x)) from fondos.nota_fiabilidad_media x) as nota_fiabilidad_media,
  (select jsonb_agg(jsonb_build_object('fecha', fecha)) from (select min(fecha) as fecha from fondos.nota_foto) x) as nota_foto,
  fondos.pares((select array_agg(distinct categoria) from f)) as rpc_pares,
  '{"total": 150000000, "tablas": []}'::jsonb as rpc_tamano_base  -- inventado: la función solo responde al propietario
;
-- Aparte, solo para el Screener y Mercado:
-- select fondos.mercado() as rpc_mercado, fondos.puestos_semanales() as rpc_puestos_semanales
