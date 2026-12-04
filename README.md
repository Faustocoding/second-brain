# 🧠 Second Brain

**English** · [Español](README.es.md)

**Your photos, PDFs, notes and links, always at hand. Plus reminders, expiry dates and habits.**
A web app for the iPhone (it installs on the home screen) that you can host for free on your own Supabase and Vercel accounts.

**AI is optional.** With a Claude API key, the app files everything for you and understands searches like *"the electricity bill from March"*. Without a key it still works; only those features turn off.

> The app's interface is in Spanish (Argentina). Categories, prompts and texts are easy to change; see [Customize](#customize).

![Second Brain screenshots](docs/screenshots/portada.png)

---

## Features

- **Memory**: save photos (including iPhone HEIC), PDFs and notes. Several photos can share one card, like the front and back of an ID.
- **Links**: save a page, video or article and it gets the page's title, description and cover image. Paste it in the app or share it from Safari, YouTube or any app.
- **Search**: instant filtering as you type, plus full-text search across titles, tags, notes and descriptions.
- **Expiry dates**: insurance, documents, warranties… a banner at the top when something is about to expire.
- **Copyable details**: policy numbers, license plates, bank details and account numbers, one tap away.
- **Always at hand**: pin cards to view them **offline**.
- **Reminders** with iPhone notifications (once, weekly, monthly or yearly).
- **Habits** in the style of [Loop Habit Tracker](https://github.com/iSoron/uhabits): yes/no, quantities or things to avoid, with flexible frequency ("3 times a week"), habit strength, streaks, charts and a calendar.
- **iPhone Shortcut**: save from the Share menu of any app.
- Light and dark mode, iOS-style motion.

## With or without AI

| | Without `ANTHROPIC_API_KEY` | With `ANTHROPIC_API_KEY` |
|---|---|---|
| Save photos, PDFs, notes and links | ✅ | ✅ |
| Title and category | Taken from the file name or the note, with a category guessed from keywords. Fix them with «Editar» (Edit). | Claude reads the photo or PDF and sets the title, category, tags and document date |
| Links | Title, description and cover image from the page; category guessed from keywords | Same, plus Claude reads the page and sets the title, category and tags |
| Expiry date and copyable details | Entered by hand | Detected automatically (insurance policy, ID, vehicle inspection…) |
| Search | By keywords, across everything saved | Understands the sentence: synonyms, category and dates ("from March", "last year") |
| Reminders | Pick a date and time | Also typed in plain words: *"pay the car tax on the 10th at 9"* |
| Habits, notifications, Shortcut, offline | ✅ | ✅ |

You can add or remove the key at any time. On Vercel, redeploy after changing it (**Deployments → Redeploy**).

## Screenshots

| Home | Card | AI search |
|---|---|---|
| ![Home](docs/screenshots/01-inicio.png) | ![Card](docs/screenshots/02-ficha.png) | ![Search](docs/screenshots/03-busqueda.png) |

| Habits | Habit detail | Dark mode |
|---|---|---|
| ![Habits](docs/screenshots/04-habitos.png) | ![Habit](docs/screenshots/05-habito.png) | ![Dark mode](docs/screenshots/06-oscuro.png) |

| Links | A saved link | Saving a link |
|---|---|---|
| ![Links](docs/screenshots/07-links.png) | ![Link](docs/screenshots/08-link.png) | ![Saving a link](docs/screenshots/09-guardar-link.png) |

<sub>Screenshots use sample data.</sub>

## How it's built

- **[Next.js](https://nextjs.org)** (App Router) + **React** + **Tailwind CSS**: an installable web app (PWA).
- **[Supabase](https://supabase.com)**: Postgres database, file storage, login, and the clock (`pg_cron`) that triggers notifications.
- **[Claude](https://www.anthropic.com/api)** (optional), through the Anthropic API: auto-filing and natural-language search.
- **[Vercel](https://vercel.com)**: hosting.

Everyone runs their own copy: your data lives in **your** Supabase and nobody else can see it. Tables use row-level security (RLS) and files go to a private bucket.

---

## Setup (one time, ~20 minutes)

### 1. Supabase (database and files)
1. Create an account at [supabase.com](https://supabase.com) and a new project (the free plan is enough).
2. Go to **SQL Editor → New query** and run each file in [`supabase/`](supabase), **in this order**:
   `schema.sql`, `02-atajo.sql`, `03-vencimientos-y-paginas.sql`, `04-recordatorios.sql`, `05-datos-y-a-mano.sql`, `06-habitos.sql`, `07-links.sql`.
   In `04-recordatorios.sql`, replace `TU-APP.vercel.app` with your app's address (you get it in step 4; you can run the file again later).
3. In **Project Settings → API**, copy the **Project URL** and the **anon / publishable key**.

### 2. Claude (optional)
1. Go to [console.anthropic.com](https://console.anthropic.com) and add some credit (USD 5 lasts months of personal use).
2. Under **API Keys**, create a key and copy it.

Skip this step if you don't want AI.

### 3. Run it locally (optional)
```bash
cp .env.example .env.local   # fill in at least the 2 Supabase variables
npm install
npm run dev                  # open http://localhost:3000
```

### 4. Deploy to Vercel
1. Fork this repo (or push it to your own GitHub).
2. On [vercel.com](https://vercel.com) → **Add New → Project**, import the repo.
3. Under **Environment Variables**, add the variables (see the table below).
4. **Deploy.** You get an address like `https://your-app.vercel.app`.

### 5. Create your account and lock the door
1. Open the app, tap «crear mi cuenta» (create my account) and sign up. If Supabase asks you to confirm your email, open the message it sends you.
2. In Supabase → **Authentication → Sign In / Providers**, turn off **Allow new users to sign up**. That way nobody else can create an account on your app.

### 6. Install it on the iPhone
Open the address in **Safari** → **Share → Add to Home Screen**. It opens like an app, without the Safari bar.

## Environment variables

| Variable | Required? | What it's for |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase anon / publishable key |
| `ANTHROPIC_API_KEY` | No | Turns on AI (auto-filing, smart search, plain-language reminders) |
| `SUPABASE_SECRET_KEY` | For the Shortcut and notifications | Supabase secret key. **Never share it.** |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | For notifications | Push notification keys: `npx web-push generate-vapid-keys` |
| `CRON_SECRET` | For notifications | A long random string, the same one you store in Supabase (see below) |
| `VAPID_SUBJECT` | No | `https://your-app…` or `mailto:…`. Filled in automatically on Vercel. |

## iPhone notifications (optional)
Reminders, a daily summary of expiring items, and habit reminders.
1. Generate the keys with `npx web-push generate-vapid-keys` and add them to Vercel, together with `SUPABASE_SECRET_KEY` and a `CRON_SECRET` you make up.
2. In the Supabase SQL Editor, store the same `CRON_SECRET` in the Vault:
   ```sql
   select vault.create_secret('THE-SAME-VALUE-AS-CRON_SECRET', 'avisos_cron_secret');
   ```
3. Make sure you ran `04-recordatorios.sql` with your app's address. It creates a clock that asks the app every minute whether there's anything to notify.
4. On the iPhone, with the app opened from the home screen: **⚙️ → Activar avisos** (turn on notifications).

## iPhone Shortcut (optional)
Save photos, PDFs and links from the Share menu of any app, with a single shortcut.
1. Add `SUPABASE_SECRET_KEY` to Vercel and redeploy.
2. In the app: **⚙️ → Generar clave para el Atajo** (generate Shortcut key) → copy it.
3. In the Shortcuts app, build a shortcut that receives **images, PDFs, URLs and text** from the share sheet and, for each item (**Repeat with Each**), sends a `POST` to `https://your-app.vercel.app/api/atajo` with:
   - Header `Authorization: Bearer <your key>`
   - Body **Form**: `archivo` (File) **and** `url` (Text), both set to the same **Repeat Item** variable, and optionally `nota` (Text). If it's a photo or PDF the file is used; otherwise, the link.
   - Then **Show Notification** with the result.

Limit: about 4.5 MB per file (a Vercel limit). Upload larger files from the app.

## Customize
- **Categories**: [`src/lib/categories.ts`](src/lib/categories.ts). The keywords for filing without AI are in [`src/lib/basic-classify.ts`](src/lib/basic-classify.ts).
- **Claude model and prompts**: [`src/lib/claude.ts`](src/lib/claude.ts).
- **Notification time zone**: `TZ` in [`src/lib/reminders.ts`](src/lib/reminders.ts) (Argentina by default).

Links are read by your own server: it only opens public internet addresses (never your local network), with a time and size limit.

## Approximate costs
- Supabase and Vercel: free for personal use (Supabase includes 1 GB of file storage).
- Claude (if you use it): a few cents per saved item or smart search.

## License
[MIT](LICENSE). Use it, change it and share it.
