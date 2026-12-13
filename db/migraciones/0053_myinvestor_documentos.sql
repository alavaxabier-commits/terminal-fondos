-- Enlaces a los documentos de cada fondo que publica el catálogo de MyInvestor: {folleto, semestral, memoria} (solo los que
-- trae). «folleto» es su urlKiid: según el fondo, el folleto completo o el documento de datos fundamentales (KID).
alter table fondos.myinvestor add column documentos jsonb;
