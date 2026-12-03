"use client";

import { supabaseBrowser } from "./supabase-browser";
import { ENTRY_COLUMNS, HABIT_COLUMNS, type Habit, type HabitEntry } from "./habits";

const COPY_KEY = "cerebro:habitos";

export type HabitsData = { habits: Habit[]; entries: HabitEntry[] };

/** Todos los hábitos y todos sus registros (Supabase devuelve de a 1000 filas). */
export async function loadHabits(): Promise<HabitsData> {
  const sb = supabaseBrowser();
  const { data: habits, error } = await sb
    .from("habits")
    .select(HABIT_COLUMNS)
    .order("position")
    .order("created_at")
    .returns<Habit[]>();
  if (error) throw new Error(error.message);

  const entries: HabitEntry[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error: e } = await sb
      .from("habit_entries")
      .select(ENTRY_COLUMNS)
      .order("day")
      .range(from, from + 999)
      .returns<HabitEntry[]>();
    if (e) throw new Error(e.message);
    entries.push(...(data ?? []).map((x) => ({ ...x, value: Number(x.value) })));
    if (!data || data.length < 1000) break;
  }
  const out = { habits: (habits ?? []).map(normalize), entries };
  try {
    localStorage.setItem(COPY_KEY, JSON.stringify(out));
  } catch {
    /* sin espacio */
  }
  return out;
}

export function readHabitsCopy(): HabitsData | null {
  try {
    const raw = localStorage.getItem(COPY_KEY);
    return raw ? (JSON.parse(raw) as HabitsData) : null;
  } catch {
    return null;
  }
}

const normalize = (h: Habit): Habit => ({ ...h, target: Number(h.target) });

export type HabitInput = Omit<Habit, "id" | "user_id" | "created_at" | "last_reminded_on" | "archived_at" | "position">;

export async function createHabit(input: HabitInput, position: number): Promise<Habit> {
  const { data, error } = await supabaseBrowser()
    .from("habits")
    .insert({ ...input, position })
    .select(HABIT_COLUMNS)
    .single<Habit>();
  if (error || !data) throw new Error("No pude crear el hábito: " + (error?.message ?? ""));
  return normalize(data);
}

export async function updateHabit(id: string, fields: Partial<Habit>): Promise<Habit> {
  const { data, error } = await supabaseBrowser().from("habits").update(fields).eq("id", id).select(HABIT_COLUMNS).single<Habit>();
  if (error || !data) throw new Error("No pude guardar: " + (error?.message ?? ""));
  return normalize(data);
}

export async function deleteHabit(id: string) {
  const { error } = await supabaseBrowser().from("habits").delete().eq("id", id);
  if (error) throw new Error("No pude borrarlo: " + error.message);
}

/** Guarda el registro de un día; `null` lo borra (vuelve a "sin marcar"). */
export async function setEntry(habitId: string, day: string, entry: { value: number; skipped: boolean } | null) {
  const sb = supabaseBrowser();
  if (!entry) {
    const { error } = await sb.from("habit_entries").delete().eq("habit_id", habitId).eq("day", day);
    if (error) throw new Error("No pude guardar: " + error.message);
    return;
  }
  const { error } = await sb
    .from("habit_entries")
    .upsert({ habit_id: habitId, day, value: entry.value, skipped: entry.skipped, updated_at: new Date().toISOString() }, { onConflict: "habit_id,day" });
  if (error) throw new Error("No pude guardar: " + error.message);
}
