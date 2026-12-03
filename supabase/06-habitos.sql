-- Segundo Cerebro: hábitos (al estilo Loop Habit Tracker).
-- Pegalo entero en Supabase > SQL Editor > New query y tocá "Run". Se puede correr más de una vez.

-- 1. Hábitos
create table if not exists public.habits (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users on delete cascade,
  name             text not null,
  question         text not null default '',
  kind             text not null default 'si_no' check (kind in ('si_no', 'cantidad', 'evitar')),
  unit             text not null default '',                 -- solo "cantidad": vasos, minutos, km…
  target           numeric not null default 1,               -- solo "cantidad": meta por período
  target_type      text not null default 'al_menos' check (target_type in ('al_menos', 'como_maximo')),
  freq_num         int not null default 1 check (freq_num >= 1),   -- frecuencia: freq_num veces cada freq_den días
  freq_den         int not null default 1 check (freq_den >= 1),
  color            text not null default 'naranja',
  reminder_time    time,                                     -- hora del aviso (null = sin aviso)
  reminder_days    int[] not null default '{0,1,2,3,4,5,6}', -- 0 = domingo … 6 = sábado
  last_reminded_on date,
  notes            text not null default '',
  position         int not null default 0,
  archived_at      timestamptz,
  created_at       timestamptz not null default now()
);

create index if not exists habits_user_idx on public.habits (user_id, position);

alter table public.habits enable row level security;
drop policy if exists "habitos propios: ver" on public.habits;
drop policy if exists "habitos propios: crear" on public.habits;
drop policy if exists "habitos propios: editar" on public.habits;
drop policy if exists "habitos propios: borrar" on public.habits;
create policy "habitos propios: ver"    on public.habits for select using (user_id = auth.uid());
create policy "habitos propios: crear"  on public.habits for insert with check (user_id = auth.uid());
create policy "habitos propios: editar" on public.habits for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "habitos propios: borrar" on public.habits for delete using (user_id = auth.uid());

-- 2. Registros: uno por hábito y por día
--    si_no: value 1 = hecho · evitar: value 1 = lo hice (fallé) · cantidad: value = cuánto
--    skipped = día salteado (no suma ni resta)
create table if not exists public.habit_entries (
  habit_id   uuid not null references public.habits on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  day        date not null,
  value      numeric not null default 0,
  skipped    boolean not null default false,
  note       text not null default '',
  updated_at timestamptz not null default now(),
  primary key (habit_id, day)
);

create index if not exists habit_entries_user_idx on public.habit_entries (user_id, day);

alter table public.habit_entries enable row level security;
drop policy if exists "registros propios: ver" on public.habit_entries;
drop policy if exists "registros propios: crear" on public.habit_entries;
drop policy if exists "registros propios: editar" on public.habit_entries;
drop policy if exists "registros propios: borrar" on public.habit_entries;
create policy "registros propios: ver"    on public.habit_entries for select using (user_id = auth.uid());
create policy "registros propios: crear"  on public.habit_entries for insert with check (user_id = auth.uid());
create policy "registros propios: editar" on public.habit_entries for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "registros propios: borrar" on public.habit_entries for delete using (user_id = auth.uid());
