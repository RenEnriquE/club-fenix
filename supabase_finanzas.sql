-- ============================================================
-- FINANZAS PERSONALES (solo admin) - Club Fenix
-- Ejecutar UNA vez en Supabase > SQL Editor.
-- Requiere haber ejecutado antes supabase_usuarios.sql (usa app_check_admin).
-- La tabla queda con RLS activo y sin politicas: el navegador solo puede
-- leer o escribir a traves de las funciones fin_*, que exigen token de admin.
-- ============================================================

create table if not exists public.fin_movimientos (
  id          uuid primary key default gen_random_uuid(),
  fecha       date not null,
  tipo        text not null check (tipo in ('ingreso','gasto','carolina')),
  categoria   text,
  descripcion text,
  monto       bigint not null,        -- 'carolina': positivo = Carolina me debe, negativo = yo le debo
  estado      text,                   -- ingreso: recibido/esperado, gasto: pagado/pendiente, carolina: pendiente/liquidado
  recurrente  boolean not null default false,
  creado_en   timestamptz not null default now()
);
create index if not exists idx_fin_movimientos_fecha on public.fin_movimientos(fecha);

alter table public.fin_movimientos enable row level security;
revoke all on public.fin_movimientos from anon, authenticated;

create or replace function public.fin_listar(p_token text)
returns json language plpgsql security definer set search_path = public, extensions as $$
begin
  perform app_check_admin(p_token);
  return coalesce((select json_agg(f order by f.fecha desc, f.creado_en desc) from public.fin_movimientos f), '[]'::json);
end $$;

create or replace function public.fin_guardar(p_token text, p_fila jsonb)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id uuid;
  r public.fin_movimientos;
begin
  perform app_check_admin(p_token);
  if coalesce(p_fila->>'tipo', '') not in ('ingreso','gasto','carolina') then raise exception 'Tipo invalido'; end if;
  if nullif(p_fila->>'fecha', '') is null then raise exception 'Falta la fecha'; end if;
  if nullif(p_fila->>'monto', '') is null then raise exception 'Falta el monto'; end if;
  if (p_fila->>'tipo') <> 'carolina' and (p_fila->>'monto')::bigint < 0 then
    raise exception 'El monto no puede ser negativo';
  end if;
  v_id := nullif(p_fila->>'id', '')::uuid;
  if v_id is null then
    insert into public.fin_movimientos(fecha, tipo, categoria, descripcion, monto, estado, recurrente)
    values ((p_fila->>'fecha')::date, p_fila->>'tipo',
            nullif(trim(coalesce(p_fila->>'categoria', '')), ''),
            nullif(trim(coalesce(p_fila->>'descripcion', '')), ''),
            (p_fila->>'monto')::bigint,
            nullif(p_fila->>'estado', ''),
            coalesce((p_fila->>'recurrente')::boolean, false))
    returning * into r;
  else
    update public.fin_movimientos set
      fecha = (p_fila->>'fecha')::date,
      tipo = p_fila->>'tipo',
      categoria = nullif(trim(coalesce(p_fila->>'categoria', '')), ''),
      descripcion = nullif(trim(coalesce(p_fila->>'descripcion', '')), ''),
      monto = (p_fila->>'monto')::bigint,
      estado = nullif(p_fila->>'estado', ''),
      recurrente = coalesce((p_fila->>'recurrente')::boolean, false)
    where id = v_id
    returning * into r;
    if not found then raise exception 'Movimiento no encontrado'; end if;
  end if;
  return row_to_json(r);
end $$;

create or replace function public.fin_borrar(p_token text, p_id uuid)
returns json language plpgsql security definer set search_path = public, extensions as $$
begin
  perform app_check_admin(p_token);
  delete from public.fin_movimientos where id = p_id;
  return json_build_object('ok', true);
end $$;

grant execute on function
  public.fin_listar(text),
  public.fin_guardar(text, jsonb),
  public.fin_borrar(text, uuid)
to anon, authenticated;

-- Datos iniciales (solo si la tabla esta vacia). Se pueden editar o borrar desde la app.
insert into public.fin_movimientos(fecha, tipo, categoria, descripcion, monto, estado, recurrente)
select v.* from (values
  (date '2026-12-27', 'carolina', 'Deuda',     'Deuda de Carolina',                                                         2000000::bigint, 'pendiente', false),
  (date '2026-12-27', 'carolina', 'Deuda',     'Mitades de gastos de Roberto (VF, regalo, dental) descontadas de la deuda', -125000::bigint, 'pendiente', false),
  (date '2026-12-29', 'ingreso',  'Reembolso', 'Reembolso dental (llega a la cuenta de Carolina y me lo traspasa)',          434046::bigint,  'esperado',  false),
  (date '2026-12-27', 'gasto',    'Casa',      'Aporte mensual a Carolina para la casa',                                     230000::bigint,  'pendiente', true)
) as v(fecha, tipo, categoria, descripcion, monto, estado, recurrente)
where not exists (select 1 from public.fin_movimientos);
