-- Segundo Cerebro: datos clave para copiar y "Siempre a mano".
-- Pegalo entero en Supabase > SQL Editor > New query y tocá "Run". Se puede correr más de una vez.

-- 1. Datos clave de cada ficha: [{ "label": "N° de póliza", "value": "123-456" }, …]
alter table public.items add column if not exists fields jsonb not null default '[]'::jsonb;

-- 2. Fijados en "Siempre a mano" (quedan guardados en el iPhone para verlos sin conexión)
alter table public.items add column if not exists pinned boolean not null default false;

-- 3. La búsqueda también mira los datos clave (ej. buscar "4587" encuentra la póliza)
create or replace function public.items_search_update()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
declare
  datos text;
begin
  select string_agg(coalesce(f->>'label', '') || ' ' || coalesce(f->>'value', ''), ' ')
    into datos
    from jsonb_array_elements(coalesce(new.fields, '[]'::jsonb)) f;

  new.search :=
    setweight(to_tsvector('spanish', extensions.unaccent(coalesce(new.title, ''))), 'A') ||
    setweight(to_tsvector('spanish', extensions.unaccent(array_to_string(new.tags, ' '))), 'A') ||
    setweight(to_tsvector('simple', extensions.unaccent(coalesce(datos, ''))), 'A') ||
    setweight(to_tsvector('spanish', extensions.unaccent(coalesce(new.category, ''))), 'B') ||
    setweight(to_tsvector('spanish', extensions.unaccent(coalesce(new.note, ''))), 'B') ||
    setweight(to_tsvector('spanish', extensions.unaccent(coalesce(new.description, ''))), 'C') ||
    setweight(to_tsvector('spanish', extensions.unaccent(coalesce(new.file_name, ''))), 'D');
  new.updated_at := now();
  return new;
end;
$$;

-- 4. Volvemos a crear la búsqueda para que devuelva las columnas nuevas.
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
