export type ItemKind = "foto" | "pdf" | "nota" | "link";

export type Item = {
  id: string;
  user_id: string;
  kind: ItemKind;
  title: string;
  note: string;
  description: string;
  category: string | null;
  tags: string[];
  doc_date: string | null;
  file_name: string | null;
  file_path: string | null;
  preview_path: string | null;
  mime: string | null;
  size: number | null;
  status: "procesando" | "listo" | "error";
  /** Fecha de vencimiento AAAA-MM-DD (seguros, DNI, registro…) */
  expires_on: string | null;
  /** Oculto del aviso rojo de arriba (sigue figurando como vencido en la ficha) */
  expiry_hidden: boolean;
  /** Fotos extra de la misma ficha; la primera sigue en file_path / preview_path */
  pages: Page[];
  /** Datos clave para copiar (N° de póliza, patente, CUIT…) */
  fields: Field[];
  /** Fijado en "Siempre a mano": se guarda en el iPhone para verlo sin conexión */
  pinned: boolean;
  /** Dirección, solo en los links */
  url: string | null;
  created_at: string;
  updated_at: string;
};

/** Un dato clave de una ficha. */
export type Field = { label: string; value: string };

/** Una foto de una ficha. */
export type Page = {
  path: string;
  preview_path: string | null;
  mime: string | null;
  size: number | null;
  name: string | null;
};

/** Todas las fotos/archivos de una ficha, en orden (la principal primero). */
export function allPages(item: Pick<Item, "file_path" | "preview_path" | "mime" | "size" | "file_name" | "pages">): Page[] {
  if (!item.file_path) return [];
  return [
    { path: item.file_path, preview_path: item.preview_path, mime: item.mime, size: item.size, name: item.file_name },
    ...(item.pages ?? []),
  ];
}

/** Todo lo que la ficha tiene guardado en Storage (fotos, PDF y la imagen de portada de un link). */
export function storagePaths(item: Pick<Item, "file_path" | "preview_path" | "mime" | "size" | "file_name" | "pages">): string[] {
  const paths = allPages(item).flatMap((p) => [p.path, p.preview_path]);
  if (!item.file_path) paths.push(item.preview_path);
  return paths.filter((p): p is string => !!p);
}

/** Columnas que pedimos siempre (sin el índice de búsqueda). */
export const ITEM_COLUMNS =
  "id,user_id,kind,title,note,description,category,tags,doc_date,file_name,file_path,preview_path,mime,size,status,expires_on,expiry_hidden,pages,fields,pinned,url,created_at,updated_at";

export const BUCKET = "archivos";

export type SearchInterpretation = {
  palabras: string[];
  categoria: string | null;
  tipo: ItemKind | null;
  desde: string | null;
  hasta: string | null;
  relajada: boolean;
};
