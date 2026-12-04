# 🧠 Second Brain (Segundo Cerebro)

[English](README.md) · **Español**

**Tus fotos, PDFs, notas y links, siempre a mano. Con recordatorios, vencimientos y hábitos.**
Una web app para el iPhone (se instala en la pantalla de inicio) que podés hostear gratis con tu propia cuenta de Supabase y Vercel.

La **IA es opcional**: con una clave de Claude, la app clasifica todo sola y entiende búsquedas como *"la factura de luz de marzo"*. Sin clave funciona igual; solo se apagan esas partes.

![Capturas de Second Brain](docs/screenshots/portada.png)

---

## Qué hace

- **Memoria**: guardá fotos (también HEIC del iPhone), PDFs y notas. Varias fotos pueden ir en la misma ficha (frente y dorso de un documento).
- **Links**: guardá una página, un video o un artículo y se queda con el título, la descripción y la imagen de portada. Pegalo en la app o compartilo desde Safari, YouTube o cualquier app.
- **Búsqueda**: filtro instantáneo mientras escribís y búsqueda completa en títulos, tags, notas y descripciones.
- **Vencimientos**: seguros, documentos, garantías… un aviso arriba cuando algo está por vencer.
- **Datos para copiar**: N° de póliza, patente, CBU, número de cliente, a un toque.
- **Siempre a mano**: fijá fichas para verlas **sin conexión**.
- **Recordatorios** con avisos en el iPhone (una vez, cada semana, mes o año).
- **Hábitos** al estilo [Loop Habit Tracker](https://github.com/iSoron/uhabits): sí/no, cantidades o cosas para evitar, con frecuencia flexible ("3 veces por semana"), fuerza del hábito, rachas, gráficos y calendario.
- **Atajo de iPhone**: guardá desde el menú Compartir de cualquier app.
- Modo claro y oscuro, movimiento al estilo iOS.

## Con IA o sin IA

| | Sin `ANTHROPIC_API_KEY` | Con `ANTHROPIC_API_KEY` |
|---|---|---|
| Guardar fotos, PDFs, notas y links | ✅ | ✅ |
| Título y categoría | Del nombre del archivo o de la nota, con una categoría adivinada por palabras clave. Se corrigen con «Editar». | Claude mira la foto o el PDF y pone título, categoría, tags y fecha del documento |
| Links | Título, descripción e imagen de la página; categoría adivinada por palabras clave | Lo mismo, y además Claude lee la página y pone título, categoría y tags |
| Vencimiento y datos para copiar | Se cargan a mano | Se detectan solos (póliza, DNI, VTV…) |
| Búsqueda | Por palabras, en todo lo guardado | Entiende la frase: sinónimos, categoría y fechas ("de marzo", "del año pasado") |
| Recordatorios | Se cargan con fecha y hora | También escribiéndolos como te salgan: *"pagar la patente el 10 a las 9"* |
| Hábitos, avisos, Atajo, sin conexión | ✅ | ✅ |

La clave se puede agregar o sacar cuando quieras. En Vercel, después de cambiarla hay que volver a publicar (**Deployments → Redeploy**).

## Capturas

| Inicio | Ficha | Búsqueda con IA |
|---|---|---|
| ![Inicio](docs/screenshots/01-inicio.png) | ![Ficha](docs/screenshots/02-ficha.png) | ![Búsqueda](docs/screenshots/03-busqueda.png) |

| Hábitos | Detalle de un hábito | Modo oscuro |
|---|---|---|
| ![Hábitos](docs/screenshots/04-habitos.png) | ![Hábito](docs/screenshots/05-habito.png) | ![Modo oscuro](docs/screenshots/06-oscuro.png) |

| Links | Un link guardado | Guardar un link |
|---|---|---|
| ![Links](docs/screenshots/07-links.png) | ![Link](docs/screenshots/08-link.png) | ![Guardar un link](docs/screenshots/09-guardar-link.png) |

<sub>Las capturas usan datos de ejemplo.</sub>

## Cómo está hecha

- **[Next.js](https://nextjs.org)** (App Router) + **React** + **Tailwind CSS**: web app instalable (PWA).
- **[Supabase](https://supabase.com)**: base de datos Postgres, archivos, login y el reloj (`pg_cron`) que dispara los avisos.
- **[Claude](https://www.anthropic.com/api)** (opcional), vía la API de Anthropic: clasificación y búsqueda en lenguaje natural.
- **[Vercel](https://vercel.com)**: hosting.

Cada persona instala su propia copia: los datos viven en **tu** Supabase y nadie más los ve. Las tablas tienen seguridad por fila (RLS) y los archivos van a un bucket privado.

---

## Instalación (una sola vez, ~20 minutos)

### 1. Supabase (base de datos y archivos)
1. Creá una cuenta en [supabase.com](https://supabase.com) y un proyecto nuevo (el plan gratis alcanza).
2. Andá a **SQL Editor → New query** y corré, **en este orden**, cada archivo de [`supabase/`](supabase):
   `schema.sql`, `02-atajo.sql`, `03-vencimientos-y-paginas.sql`, `04-recordatorios.sql`, `05-datos-y-a-mano.sql`, `06-habitos.sql`, `07-links.sql`.
   En `04-recordatorios.sql`, cambiá `TU-APP.vercel.app` por la dirección de tu app (la tenés después del paso 4; lo podés volver a correr).
3. En **Project Settings → API**, copiá la **Project URL** y la **anon / publishable key**.

### 2. Claude (opcional)
1. Entrá a [console.anthropic.com](https://console.anthropic.com) y cargá un poco de crédito (con USD 5 sobra para meses de uso personal).
2. En **API Keys**, creá una clave y copiala.

Si no vas a usar IA, salteá este paso.

### 3. Probar en la compu (opcional)
```bash
cp .env.example .env.local   # completá al menos las 2 variables de Supabase
npm install
npm run dev                  # abrí http://localhost:3000
```

### 4. Publicar en Vercel
1. Hacé un fork de este repo (o subilo a tu GitHub).
2. En [vercel.com](https://vercel.com) → **Add New → Project**, importá el repo.
3. En **Environment Variables** cargá las variables (ver la tabla de abajo).
4. **Deploy.** Te da una dirección tipo `https://tu-app.vercel.app`.

### 5. Crear tu cuenta y cerrar la puerta
1. Abrí la app, tocá «crear mi cuenta» y registrate (si Supabase te pide confirmar el email, abrí el mail que te llega).
2. En Supabase → **Authentication → Sign In / Providers**, desactivá **Allow new users to sign up**. Así nadie más puede crearse una cuenta en tu app.

### 6. Instalarla en el iPhone
Abrí la dirección en **Safari** → **Compartir → Agregar a pantalla de inicio**. Se abre como una app, sin la barra de Safari.

## Variables de entorno

| Variable | ¿Obligatoria? | Para qué |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Sí | Project URL de Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Sí | anon / publishable key de Supabase |
| `ANTHROPIC_API_KEY` | No | Activa la IA (clasificación, búsqueda inteligente, recordatorios en texto libre) |
| `SUPABASE_SECRET_KEY` | Para el Atajo y los avisos | Secret key de Supabase. **No la compartas.** |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Para los avisos | Claves de notificaciones: `npx web-push generate-vapid-keys` |
| `CRON_SECRET` | Para los avisos | Un texto largo al azar, el mismo que guardes en Supabase (ver abajo) |
| `VAPID_SUBJECT` | No | `https://tu-app…` o `mailto:…`. En Vercel se completa solo. |

## Avisos en el iPhone (opcional)
Recordatorios, resumen diario de vencimientos y avisos de hábitos.
1. Generá las claves con `npx web-push generate-vapid-keys` y cargalas en Vercel junto con `SUPABASE_SECRET_KEY` y un `CRON_SECRET` inventado.
2. En el SQL Editor de Supabase, guardá el mismo `CRON_SECRET` en el Vault:
   ```sql
   select vault.create_secret('EL-MISMO-VALOR-QUE-CRON_SECRET', 'avisos_cron_secret');
   ```
3. Asegurate de haber corrido `04-recordatorios.sql` con la dirección de tu app: crea un reloj que cada minuto le pide a la app que revise si hay algo para avisar.
4. En el iPhone, con la app abierta desde la pantalla de inicio: **⚙️ → Activar avisos**.

## Atajo de iPhone (opcional)
Para guardar fotos, PDFs y links desde el menú Compartir de cualquier app, con un solo atajo.
1. Cargá `SUPABASE_SECRET_KEY` en Vercel y volvé a publicar.
2. En la app: **⚙️ → Generar clave para el Atajo** → copiala.
3. En la app Atajos, armá un atajo que reciba **imágenes, PDFs, URL y texto** desde la hoja de compartir y, para cada elemento (**Repetir con cada elemento**), haga un `POST` a `https://tu-app.vercel.app/api/atajo` con:
   - Encabezado `Authorization: Bearer <tu clave>`
   - Cuerpo **Formulario**: `archivo` (Archivo) **y** `url` (Texto), los dos con la misma variable **Elemento repetido**, y opcional `nota` (Texto). Si es foto o PDF se usa el archivo; si no, el link.
   - Después, **Mostrar notificación** con el resultado.

Límite: unos 4,5 MB por archivo (límite de Vercel). Los más pesados, subilos desde la app.

## Personalizar
- **Categorías**: [`src/lib/categories.ts`](src/lib/categories.ts). Las palabras clave para clasificar sin IA están en [`src/lib/basic-classify.ts`](src/lib/basic-classify.ts).
- **Modelo de Claude y prompts**: [`src/lib/claude.ts`](src/lib/claude.ts).
- **Zona horaria** de los avisos: `TZ` en [`src/lib/reminders.ts`](src/lib/reminders.ts) (por defecto, Argentina).

Los links los lee tu propio servidor: solo abre direcciones de internet pública (nunca tu red local), con tiempo y tamaño máximos.

## Costos aproximados
- Supabase y Vercel: gratis para uso personal (Supabase incluye 1 GB de archivos).
- Claude (si lo usás): unos centavos de dólar por cada cosa guardada o búsqueda inteligente.

## Licencia
[MIT](LICENSE). Usala, cambiala y compartila.
