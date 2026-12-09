# Tour Virtual Hoyo 20

Aplicacion para manejar categorias A/B, resultados semanales, pagos, final, donaciones, reportes PNG y standings overall.

## Stack

- Frontend: React + Vite
- Backend: ASP.NET Core 8
- Base de datos local: SQLite
- Base de datos en hosting: Postgres via `DATABASE_URL`

## Desarrollo local

Instala dependencias del frontend:

```powershell
cd ClientApp
npm.cmd install
```

Corre el backend:

```powershell
dotnet run --project server/TourVirtual.Api --urls http://localhost:5000
```

En otra terminal, corre React:

```powershell
cd ClientApp
npm.cmd run dev
```

Abre:

```text
http://localhost:5173
```

## Produccion local en un solo servidor

Compila React hacia el `wwwroot` del backend:

```powershell
cd ClientApp
npm.cmd run build:server
```

Luego corre el backend:

```powershell
dotnet run --project server/TourVirtual.Api
```

## Deploy recomendado

### 1. Base de datos

Usa Neon Postgres o Supabase Postgres.

Guarda el connection string como variable de entorno:

```text
DATABASE_URL
```

### 2. Backend en Render

Render puede levantar este repo con Docker usando el archivo `render.yaml`.

Variables de entorno necesarias:

```text
DATABASE_URL=postgres://...
ALLOWED_ORIGINS=https://tu-url-de-vercel.vercel.app,http://localhost:5173
```

### 3. Frontend en Vercel

Configura Vercel con:

```text
Root Directory: ClientApp
Build Command: npm run build
Output Directory: dist
```

Variable de entorno:

```text
VITE_API_BASE_URL=https://tu-backend-en-render.onrender.com
```

## API

### Scorecard vision (optional)

Configure only on the backend (Render Environment), never in Vercel or source control:

```text
OPENAI_API_KEY=your-secret-key
OPENAI_VISION_MODEL=gpt-5.4-mini
```

The model variable is optional. The API key needs Responses write access.
Photo imports accept JPG/JPEG/JFIF, PNG, HEIC/HEIF, WebP, AVIF, GIF and BMP
(up to 40 MB and 80 megapixels). The browser applies orientation, flattens
transparency on white and normalizes color into sRGB PNG, with high-quality
JPEG fallback for large outputs (maximum edge 2000 pixels, upload up to 8 MB).
Both vision and local OCR receive this same normalized image. Unsupported
HEIC/HEIF browser decoding falls back to the lazily loaded
[heic-to 1.6.7](https://github.com/hoppergee/heic-to) converter (LGPL-3.0;
license distributed at `/heic-to-license.txt`). RAW and damaged files are not
supported; some device-specific variants may still require exporting to JPG.
Photo imports send the normalized image to OpenAI through an
authenticated backend endpoint. Images and upstream responses are not logged;
requests use `store: false`. Standard provider data policies still apply.
The client validates gross/OUT/IN/relative totals and calculates played-hole par
and the last three played holes. It never applies a score without the existing
import confirmation flow. When vision is unavailable, it falls back to local OCR
and shows the reason. If a successful vision response contains no valid group,
the client can request one additional reading of the detected, perspective-corrected
scorecard crop. This can incur one extra vision charge per photo and counts toward
the request limit. API/network failures are not automatically retried. Totals are
never repaired by adding inferred strokes.
The backend allows two simultaneous requests and 60 photos per user per hour
per server instance (in-memory limit, resets on restart). Set provider project
spending controls separately; this is not a dollar spending cap.

An explicit **Empate total** in the tiebreak dropdown shares the points and prizes
of the occupied positions equally among the currently unresolved tied teams.
It does not create an extra prize or move the next team up. Cash shares are
rounded down to cents, leaving any indivisible cents undistributed. Removing
the tie or changing a team's score/last holes restores normal awards. Shared
awards are used by weekly results, cumulative standings and exported reports.

The Reports menu copies the weekly results or overall standings as separate PNG
images directly to the clipboard; there is no report preview/download step.
Clipboard image copying requires HTTPS (or localhost) and browser permission.
The PNG promise is passed to ClipboardItem during the user click, before loading
the logo or rendering. Images use the compact framed social layout, with the
winner above second/third and the remaining teams in a list. Names wrap in their
own reserved area without ellipses; report height adapts to long names and up to
20 teams. Weekly exports retain score, points, weekly money and total money;
overall exports show accumulated points and total money. Shared tie awards are
copied from the existing calculations, not recalculated by the image renderer.

Official overall standings (on screen and copied image) stop at the last completed
week, including points and accumulated prize money. A week completes when all
active teams have a valid score (including E/0), or at 00:00 Wednesday in
America/Santo_Domingo. With a tour start date, each seven-day tour week uses its
first Wednesday on/after its start; future tour weeks never count early. Without
a start date, the selected current week uses the current calendar Wednesday.
Weekly results remain live. The overall PNG labels the completed week, not the
week currently being edited; if no week is complete it is not generated.

Tests without paid API calls:

Hole details are stored in the existing database-backed tour state at
`categories[category].weeks[week].holeRecords[teamId]`. Each entry contains all
18 actual hole numbers with nullable par, strokes and relative result, played
status, OCR/manual origin, confirmation status and update time. Empty fields are
unknown, never automatic pars. Confirmed legacy OCR histories migrate without
inventing strokes or course par. Manual corrections survive total-score changes
and take precedence over repeated OCR readings. Uncertain OCR readings remain
available for review but do not feed Wrapped until confirmed. The manual register
is available from the team's score dialog through `Registrar hoyos (1-18)`.
It accepts incomplete rounds and does not replace the overall score automatically.

```text
node --test ClientApp/scorecard-vision.test.mjs ClientApp/scorecard-ocr.test.mjs ClientApp/photo-import-events.test.mjs
dotnet run --project server/tests/ScorecardVision.Tests
```

- `GET /api/state`
- `PUT /api/state`

El frontend conserva la misma estructura de datos anterior para no perder reglas existentes: categorias A/B, semanas, equipos, pagos, inscripcion, final, donacion, reportes y standings.
