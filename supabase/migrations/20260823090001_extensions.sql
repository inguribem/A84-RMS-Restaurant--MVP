-- Extensiones necesarias para uuids y funciones criptográficas.
-- Supabase las trae habilitadas por defecto; se declaran aquí para que la migración
-- sea reproducible también en un Postgres local/limpio.
create extension if not exists pgcrypto;
