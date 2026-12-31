-- pg_net fuera de public (aviso de seguridad de Supabase); no admite «set schema», así que se quita y se vuelve a poner. Sus funciones siguen en «net».
drop extension pg_net;
create extension pg_net with schema extensions;
