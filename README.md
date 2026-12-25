# Photo Book

Upload photos, choose a themed template, and get an automatically laid-out photo album.
See [specification.md](specification.md) for the full product specification and roadmap.

## Tech stack

| Part | Technology |
|------|------------|
| Frontend | Vue 3, TypeScript, Vite, Pinia, Vue Router, Tailwind CSS 4 |
| Backend | Node.js, TypeScript, Fastify 5 (run with `tsx`) |
| Database | SQLite (embedded, `better-sqlite3`) with Drizzle ORM |
| Images | `sharp` (resize, EXIF rotation, dominant colour), `exifr` (capture date) |
| Tests | Vitest |

## Getting started

Requires Node.js 22 or newer.

```bash
npm install
npm run dev        # API on http://127.0.0.1:3000, web app on http://localhost:5173
```

Open http://localhost:5173. The Vite dev server proxies `/api` to the backend.

### Other commands

```bash
npm test           # backend unit + API tests
npm run typecheck  # type-check backend and frontend
npm run build      # build the frontend into apps/web/dist
npm start          # run the API; it also serves apps/web/dist if it exists
npm run db:generate  # create a new migration after changing apps/api/src/db/schema.ts
```

### Configuration (environment variables)

| Variable | Default | Purpose |
|----------|---------|---------|
| `PORT` | `3000` | API port |
| `HOST` | `127.0.0.1` | API bind address |
| `DATA_DIR` | `./storage` | SQLite file and uploaded photos |
| `DB_FILE` | `$DATA_DIR/photo-book.db` | SQLite file location |
| `SESSION_SECRET` | dev value | Cookie signing secret. **Required** when `NODE_ENV=production` |

Migrations run automatically at startup. Templates are re-seeded from `templates/` at startup.

## Project structure

```
apps/
  api/                 Fastify backend
    src/routes/        photos, templates/recommendations, albums
    src/services/      images, auto-layout engine, recommendation scoring, catalog
    src/db/            Drizzle schema + connection
    drizzle/           SQL migrations
    test/              Vitest tests
  web/                 Vue 3 frontend
    src/views/         Home, Create (wizard), Templates, Photos, Albums, Album (viewer/editor)
    src/components/    AlbumPage (renders any page from template data), uploader, previews
packages/
  shared/              Types shared by frontend and backend
templates/
  layouts.json         Reusable page layouts (slot positions in % of a square page)
  albums/*.json        Album templates (theme, style, which layouts to use)
  samples/             Sample photos used in template previews (samples.json manifest, Unsplash License)
storage/               Uploaded photos + database (git-ignored)
```

## Adding a template

1. Create `templates/albums/<id>.json`; copy an existing file as a starting point.
2. Use layout ids from `templates/layouts.json`, or add new layouts there.
3. Restart the API. The file is validated at startup, and an error names the problem.
