-- Segundo Cerebro: esquema de base de datos.
-- Pegalo entero en Supabase > SQL Editor > New query y tocá "Run". Se puede correr más de una vez.

create extension if not exists unaccent with schema extensions;

-- 1. Tabla principal: cada foto, PDF o nota es un "item".
create table if not exists public.items (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  kind         text not null check (kind in ('foto', 'pdf', 'nota')),
  title        text not null default '',
  note         text not null default '',          -- lo que escribiste vos
  description  text not null default '',          -- lo que escribe la IA (con sinónimos para buscar)
  category     text,
  tags         text[] not null default '{}',
  doc_date     date,                              -- fecha del documento (ej. fecha de la factura)
  file_name    text,
  file_path    text,                              -- archivo original en Storage
  preview_path text,                              -- versión liviana (solo fotos)
  mime         text,
  size         bigint,
  status       text not null default 'procesando' check (status in ('procesando', 'listo', 'error')),
  search       tsvector,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists items_user_created_idx on public.items (user_id, created_at desc);
create index if not exists items_search_idx on public.items using gin (search);
create index if not exists items_tags_idx on public.items using gin (tags);

-- 2. Índice de búsqueda: se recalcula solo cada vez que se guarda un item.
create or replace function public.items_search_update()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  new.search :=
    setweight(to_tsvector('spanish', extensions.unaccent(coalesce(new.title, ''))), 'A') ||
    setweight(to_tsvector('spanish', extensions.unaccent(array_to_string(new.tags, ' '))), 'A') ||
    setweight(to_tsvector('spanish', extensions.unaccent(coalesce(new.category, ''))), 'B') ||
    setweight(to_tsvector('spanish', extensions.unaccent(coalesce(new.note, ''))), 'B') ||
    setweight(to_tsvector('spanish', extensions.unaccent(coalesce(new.description, ''))), 'C') ||
    setweight(to_tsvector('spanish', extensions.unaccent(coalesce(new.file_name, ''))), 'D');
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists items_search_trg on public.items;
create trigger items_search_trg
  before insert or update on public.items
  for each row execute function public.items_search_update();

-- 3. Seguridad: cada usuario ve y toca solo lo suyo.
alter table public.items enable row level security;

drop policy if exists "items propios: ver" on public.items;
drop policy if exists "items propios: crear" on public.items;
drop policy if exists "items propios: editar" on public.items;
drop policy if exists "items propios: borrar" on public.items;
create policy "items propios: ver"    on public.items for select using (user_id = auth.uid());
create policy "items propios: crear"  on public.items for insert with check (user_id = auth.uid());
create policy "items propios: editar" on public.items for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "items propios: borrar" on public.items for delete using (user_id = auth.uid());

-- 4. Búsqueda: palabras clave (OR) + filtros opcionales.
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

-- 5. Archivos: bucket privado; cada usuario usa su propia carpeta ({user_id}/...).
insert into storage.buckets (id, name, public)
values ('archivos', 'archivos', false)
on conflict (id) do nothing;

drop policy if exists "archivos propios: ver" on storage.objects;
drop policy if exists "archivos propios: subir" on storage.objects;
drop policy if exists "archivos propios: editar" on storage.objects;
drop policy if exists "archivos propios: borrar" on storage.objects;
create policy "archivos propios: ver" on storage.objects for select
  using (bucket_id = 'archivos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "archivos propios: subir" on storage.objects for insert
  with check (bucket_id = 'archivos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "archivos propios: editar" on storage.objects for update
  using (bucket_id = 'archivos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "archivos propios: borrar" on storage.objects for delete
  using (bucket_id = 'archivos' and (storage.foldername(name))[1] = auth.uid()::text);
