/**
 * La IA es opcional: si no hay ANTHROPIC_API_KEY, la app funciona igual
 * (guardar, buscar, recordatorios, hábitos) y solo se apagan las funciones de Claude.
 */
export function aiEnabled(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}
