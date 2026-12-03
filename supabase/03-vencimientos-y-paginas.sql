-- Segundo Cerebro: vencimientos y varias fotos por ficha.
-- Pegalo entero en Supabase > SQL Editor > New query y tocá "Run". Se puede correr más de una vez.

-- 1. Fecha de vencimiento (seguros, DNI, registro, VTV, garantías…)
alter table public.items add column if not exists expires_on date;
-- Si lo ocultás del aviso rojo de arriba (sigue marcado como vencido en la ficha)
alter table public.items add column if not exists expiry_hidden boolean not null default false;

create index if not exists items_user_expires_idx
  on public.items (user_id, expires_on)
  where expires_on is not null;

-- 2. Páginas extra de una misma ficha (ej. DNI frente y dorso).
--    La primera foto sigue en file_path / preview_path; las demás van acá:
--    [{ "path": "...", "preview_path": "...", "mime": "image/jpeg", "size": 12345, "name": "IMG_1.jpg" }]
alter table public.items add column if not exists pages jsonb not null default '[]'::jsonb;

-- 3. Volvemos a crear la búsqueda para que devuelva las columnas nuevas.
create or replace function public.buscar_items(
  tsq   text,
  cat   text default null,
  tipo  text default null,
  desde date default null,
  hasta date default null
)
returns setof public.items
language sql
stable
set search_path = public
as $$
  select i.*
  from public.items i
  where i.user_id = auth.uid()
    and (cat   is null or i.category = cat)
    and (tipo  is null or i.kind = tipo)
    and (desde is null or coalesce(i.doc_date, i.created_at::date) >= desde)
    and (hasta is null or coalesce(i.doc_date, i.created_at::date) <= hasta)
    and (coalesce(tsq, '') = '' or i.search @@ to_tsquery('spanish', tsq))
  order by
    case when coalesce(tsq, '') = '' then 0
         else ts_rank(i.search, to_tsquery('spanish', tsq)) end desc,
    i.created_at desc
  limit 60;
$$;
