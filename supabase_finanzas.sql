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
  tipo        text not null check (tipo in ('ingreso','gasto','carolina','cuenta')),
  persona     text,                   -- solo tipo 'cuenta': con quien es la cuenta (Carolina, Luis Castro, ...)
  categoria   text,
  descripcion text,
  monto       bigint not null,        -- 'cuenta': positivo = Carolina me debe, negativo = yo le debo
  total       bigint,                 -- gasto compartido: total del gasto (monto = la mitad que corresponde a la otra persona)
  estado      text,                   -- ingreso: recibido/esperado, gasto: pagado/pendiente, carolina: pendiente/liquidado
  recurrente  boolean not null default false,
  creado_en   timestamptz not null default now()
);
alter table public.fin_movimientos add column if not exists total bigint;
alter table public.fin_movimientos add column if not exists persona text;
alter table public.fin_movimientos drop constraint if exists fin_movimientos_tipo_check;
alter table public.fin_movimientos add constraint fin_movimientos_tipo_check check (tipo in ('ingreso','gasto','carolina','cuenta'));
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
  if coalesce(p_fila->>'tipo', '') not in ('ingreso','gasto','cuenta') then raise exception 'Tipo invalido'; end if;
  if (p_fila->>'tipo') = 'cuenta' and nullif(trim(coalesce(p_fila->>'persona', '')), '') is null then
    raise exception 'Falta el nombre de la persona';
  end if;
  if nullif(p_fila->>'fecha', '') is null then raise exception 'Falta la fecha'; end if;
  if nullif(p_fila->>'monto', '') is null then raise exception 'Falta el monto'; end if;
  if (p_fila->>'tipo') <> 'cuenta' and (p_fila->>'monto')::bigint < 0 then
    raise exception 'El monto no puede ser negativo';
  end if;
  v_id := nullif(p_fila->>'id', '')::uuid;
  if v_id is null then
    insert into public.fin_movimientos(fecha, tipo, persona, categoria, descripcion, monto, total, estado, recurrente)
    values ((p_fila->>'fecha')::date, p_fila->>'tipo',
            case when p_fila->>'tipo' = 'cuenta' then nullif(trim(coalesce(p_fila->>'persona', '')), '') end,
            nullif(trim(coalesce(p_fila->>'categoria', '')), ''),
            nullif(trim(coalesce(p_fila->>'descripcion', '')), ''),
            (p_fila->>'monto')::bigint,
            nullif(p_fila->>'total', '')::bigint,
            nullif(p_fila->>'estado', ''),
            coalesce((p_fila->>'recurrente')::boolean, false))
    returning * into r;
  else
    update public.fin_movimientos set
      fecha = (p_fila->>'fecha')::date,
      tipo = p_fila->>'tipo',
      persona = case when p_fila->>'tipo' = 'cuenta' then nullif(trim(coalesce(p_fila->>'persona', '')), '') end,
      categoria = nullif(trim(coalesce(p_fila->>'categoria', '')), ''),
      descripcion = nullif(trim(coalesce(p_fila->>'descripcion', '')), ''),
      monto = (p_fila->>'monto')::bigint,
      total = nullif(p_fila->>'total', '')::bigint,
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
-- Las fechas de los gastos compartidos son aproximadas: editalas desde la app.
insert into public.fin_movimientos(fecha, tipo, persona, categoria, descripcion, monto, total, estado, recurrente)
select v.* from (values
  (date '2026-12-27', 'cuenta',  'Carolina', 'Deuda',             'Deuda de Carolina',                    2000000::bigint, null::bigint,   'pendiente', false),
  (date '2026-12-27', 'cuenta',  'Carolina', 'Gastos de Roberto', 'Vive Futbol (pague yo)',                 18500::bigint,   37000::bigint,  'pendiente', false),
  (date '2026-12-27', 'cuenta',  'Carolina', 'Gastos de Roberto', 'Regalo de Navidad de Roberto (pague yo)', 77500::bigint,  155000::bigint, 'pendiente', false),
  (date '2026-12-27', 'cuenta',  'Carolina', 'Gastos de Roberto', 'Atencion dental de Roberto (pague yo)',  31500::bigint,   63000::bigint,  'pendiente', false),
  (date '2026-12-27', 'cuenta',  'Carolina', 'Gastos de Roberto', 'Regalos de profesoras de Roberto (pago Carolina)', -22500::bigint, 45000::bigint, 'pendiente', false),
  (date '2026-12-29', 'ingreso', null,       'Reembolso',         'Reembolso dental (llega a la cuenta de Carolina y me lo traspasa)', 434046::bigint, null::bigint, 'esperado', false),
  (date '2026-12-27', 'gasto',   null,       'Casa',              'Aporte mensual a Carolina para la casa', 230000::bigint, null::bigint,  'pendiente', true)
) as v(fecha, tipo, persona, categoria, descripcion, monto, total, estado, recurrente)
where not exists (select 1 from public.fin_movimientos);

-- Migraciones de versiones anteriores (seguras de repetir)
-- 1) linea de -125.000 mal cargada -> linea unica de +105.000
update public.fin_movimientos
   set categoria = 'Gastos de Roberto',
       descripcion = 'Mitad de gastos de Roberto: VF 37.000 + regalo 155.000 + dental 63.000 - regalos profesoras 45.000 = 210.000, mitad 105.000',
       monto = 105000
 where tipo in ('carolina', 'cuenta') and categoria = 'Deuda' and monto = -125000
   and descripcion like 'Mitades de gastos de Roberto%';
-- 2) linea unica de +105.000 -> cuatro gastos separados
with borrada as (
  delete from public.fin_movimientos
   where tipo in ('carolina', 'cuenta') and descripcion like 'Mitad de gastos de Roberto: VF%' and total is null
   returning 1
)
insert into public.fin_movimientos(fecha, tipo, persona, categoria, descripcion, monto, total, estado, recurrente)
select v.* from (values
  (date '2026-12-27', 'cuenta', 'Carolina', 'Gastos de Roberto', 'Vive Futbol (pague yo)',                 18500::bigint,   37000::bigint,  'pendiente', false),
  (date '2026-12-27', 'cuenta', 'Carolina', 'Gastos de Roberto', 'Regalo de Navidad de Roberto (pague yo)', 77500::bigint,  155000::bigint, 'pendiente', false),
  (date '2026-12-27', 'cuenta', 'Carolina', 'Gastos de Roberto', 'Atencion dental de Roberto (pague yo)',  31500::bigint,   63000::bigint,  'pendiente', false),
  (date '2026-12-27', 'cuenta', 'Carolina', 'Gastos de Roberto', 'Regalos de profesoras de Roberto (pago Carolina)', -22500::bigint, 45000::bigint, 'pendiente', false)
) as v(fecha, tipo, persona, categoria, descripcion, monto, total, estado, recurrente)
where exists (select 1 from borrada);
-- 3) las cuentas ahora son por persona: lo que era 'carolina' pasa a 'cuenta' con persona Carolina
update public.fin_movimientos set tipo = 'cuenta', persona = coalesce(persona, 'Carolina') where tipo = 'carolina';
update public.fin_movimientos set persona = 'Carolina' where tipo = 'cuenta' and persona is null;

-- 4) Salida a Fantasilandia (26-12-2026): pago todo Carolina; yo le debo mi parte + la mitad de la de Roberto
insert into public.fin_movimientos(fecha, tipo, persona, categoria, descripcion, monto, total, estado, recurrente)
select v.* from (values
  (date '2026-12-26', 'cuenta', 'Carolina', 'Fantasilandia', 'Entradas: mi entrada 13.000 + mitad de Roberto 5.000',                 -18000::bigint, null::bigint, 'pendiente', false),
  (date '2026-12-26', 'cuenta', 'Carolina', 'Fantasilandia', 'Estacionamiento 8.000: 8.000/4 mi parte + 8.000/8 Roberto',            -3000::bigint, null::bigint, 'pendiente', false),
  (date '2026-12-26', 'cuenta', 'Carolina', 'Fantasilandia', 'Bilz y pap de Roberto 1.400: mitad',                                          -700::bigint, null::bigint, 'pendiente', false),
  (date '2026-12-26', 'cuenta', 'Carolina', 'Fantasilandia', 'Almuerzo 32.400: /4 mi parte + /8 Roberto',                            -12150::bigint, null::bigint, 'pendiente', false),
  (date '2026-12-26', 'cuenta', 'Carolina', 'Fantasilandia', 'Helados 3.800: uno para mi (1.900) + mitad del de Roberto (950)',       -2850::bigint, null::bigint, 'pendiente', false),
  (date '2026-12-26', 'cuenta', 'Carolina', 'Fantasilandia', 'Botes 10.000: /4 mi entrada + /8 Roberto',                              -3750::bigint, null::bigint, 'pendiente', false)
) as v(fecha, tipo, persona, categoria, descripcion, monto, total, estado, recurrente)
where not exists (select 1 from public.fin_movimientos where categoria = 'Fantasilandia');
