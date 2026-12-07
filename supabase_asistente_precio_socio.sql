-- Asistentes externos con precio de socio (autorizado por la presidenta)
-- Ejecutar una sola vez en Supabase > SQL Editor.
alter table actividad_asistentes add column if not exists precio_socio boolean not null default false;
