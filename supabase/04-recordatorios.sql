-- Segundo Cerebro: recordatorios y avisos en el iPhone.
-- Pegalo entero en Supabase > SQL Editor > New query y tocá "Run". Se puede correr más de una vez.
-- La clave del reloj va aparte (ver "Avisos en el iPhone" en el README):
--   select vault.create_secret('EL-MISMO-VALOR-QUE-CRON_SECRET', 'avisos_cron_secret');

-- 1. Dónde mandar los avisos: un registro por cada iPhone (o navegador) que los activó.
create table if not exists public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now(),
  last_ok_at  timestamptz
);

alter table public.push_subscriptions enable row level security;
drop policy if exists "avisos propios: ver" on public.push_subscriptions;
drop policy if exists "avisos propios: crear" on public.push_subscriptions;
drop policy if exists "avisos propios: editar" on public.push_subscriptions;
drop policy if exists "avisos propios: borrar" on public.push_subscriptions;
create policy "avisos propios: ver"    on public.push_subscriptions for select using (user_id = auth.uid());
create policy "avisos propios: crear"  on public.push_subscriptions for insert with check (user_id = auth.uid());
create policy "avisos propios: editar" on public.push_subscriptions for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "avisos propios: borrar" on public.push_subscriptions for delete using (user_id = auth.uid());

-- 2. Recordatorios (sueltos o atados a una ficha).
create table if not exists public.reminders (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  item_id     uuid references public.items on delete cascade,
  title       text not null,
  remind_at   timestamptz not null,
  repeat      text not null default 'nunca' check (repeat in ('nunca', 'semanal', 'mensual', 'anual')),
  sent_at     timestamptz,            -- cuándo se mandó el aviso (los que se repiten pasan solos a la próxima fecha)
  done_at     timestamptz,            -- cuándo lo marcaste como hecho
  created_at  timestamptz not null default now()
);

create index if not exists reminders_due_idx on public.reminders (remind_at) where done_at is null and sent_at is null;
create index if not exists reminders_user_idx on public.reminders (user_id, remind_at);

alter table public.reminders enable row level security;
drop policy if exists "recordatorios propios: ver" on public.reminders;
drop policy if exists "recordatorios propios: crear" on public.reminders;
drop policy if exists "recordatorios propios: editar" on public.reminders;
drop policy if exists "recordatorios propios: borrar" on public.reminders;
create policy "recordatorios propios: ver"    on public.reminders for select using (user_id = auth.uid());
create policy "recordatorios propios: crear"  on public.reminders for insert with check (user_id = auth.uid());
create policy "recordatorios propios: editar" on public.reminders for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "recordatorios propios: borrar" on public.reminders for delete using (user_id = auth.uid());

-- 3. Para no mandar dos veces el resumen de vencimientos de las 9:00 el mismo día.
create table if not exists public.push_digest_log (
  user_id  uuid not null references auth.users on delete cascade,
  day      date not null,
  primary key (user_id, day)
);
alter table public.push_digest_log enable row level security; -- solo lo usa el servidor

-- 4. El reloj: cada minuto le pide a la app que revise si hay algo para avisar.
--    ⚠️ Antes de correrlo, cambiá TU-APP.vercel.app por la dirección de tu app en Vercel.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'segundo-cerebro-avisos',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://TU-APP.vercel.app/api/avisos',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || coalesce(
        (select decrypted_secret from vault.decrypted_secrets where name = 'avisos_cron_secret'), '')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000
  );
  $$
);
