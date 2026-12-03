-- Segundo Cerebro: claves para el Atajo de iPhone.
-- Pegalo en Supabase > SQL Editor > New query y tocá "Run". Se puede correr más de una vez.

-- Guardamos solo el "hash" (una huella) de la clave, nunca la clave en sí.
create table if not exists public.api_tokens (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  token_hash   text not null unique,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);

alter table public.api_tokens enable row level security;

drop policy if exists "tokens propios: ver" on public.api_tokens;
drop policy if exists "tokens propios: crear" on public.api_tokens;
drop policy if exists "tokens propios: borrar" on public.api_tokens;
create policy "tokens propios: ver"    on public.api_tokens for select using (user_id = auth.uid());
create policy "tokens propios: crear"  on public.api_tokens for insert with check (user_id = auth.uid());
create policy "tokens propios: borrar" on public.api_tokens for delete using (user_id = auth.uid());
