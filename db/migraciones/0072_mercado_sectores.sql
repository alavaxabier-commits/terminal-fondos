-- El resto de sectores de la bolsa mundial, para verlos en Mercado: ninguna categoría los usa de referencia (`regla_indice` no cambia).
-- Tras aplicarla: `alta` de los sustitutos sin ficha, sacarlos de `seguimiento` (alta los mete), `precios` y `metricas`.
insert into fondos.indice (id, nombre, proxy_isin) values
  ('msci-world-tec',        'MSCI World Information Technology', 'IE00BM67HT60'),  -- Xtrackers, clases 1C (2016)
  ('msci-world-fin',        'MSCI World Financials',             'IE00BM67HL84'),
  ('msci-world-ind',        'MSCI World Industrials',            'IE00BM67HV82'),
  ('msci-world-ciclico',    'MSCI World Consumer Discretionary', 'IE00BM67HP23'),
  ('msci-world-basico',     'MSCI World Consumer Staples',       'IE00BM67HN09'),
  ('msci-world-com',        'MSCI World Communication Services', 'IE00BM67HR47'),
  ('msci-world-electricas', 'MSCI World Utilities',              'IE00BM67HQ30'),
  ('inmobiliario',          'FTSE EPRA Nareit Developed',        'LU1437018838');  -- Amundi FTSE EPRA NAREIT Global, Acc
