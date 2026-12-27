# Frontend

The Next.js interface of Cloud9 Esports Intelligence. Setup for the whole project, including the
data, database and API, is in the [main README](../README.md#quick-start).

The app expects the API at `http://127.0.0.1:8000/api/v1`. To use another address, set
`NEXT_PUBLIC_API_URL` in `frontend/.env.local`.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Installs the dependencies |
| `npm run dev` | Starts the development server at <http://127.0.0.1:3000> |
| `npm run build`, then `npm run start` | Builds and serves the production version |
| `npm run typecheck` | Generates the route types and runs the TypeScript check |
| `npm run lint` | Runs ESLint |
| `npm test` | Plays whole analyses with a clock of their own: the start, the robot, its sound, a lost connection |
| `npm run gen:api` | Regenerates `openapi.json` and `src/lib/api-types.ts` from the FastAPI app |

## Structure

| Folder | Contents |
|---|---|
| `src/app/` | One folder per route |
| `src/components/` | Shared parts (`ui/`, `kit/`, `shell/`, `charts/`, `domain/`) and page views (`views/`) |
| `src/lib/` | API client, generated types, queries, filter scope and metric descriptions |

## Deployment

Do not deploy the app with the hackathon data to a public URL. The data license does not allow it.
See [Data license and repository safety](../README.md#data-license-and-repository-safety).

The [public demo](../README.md#public-demo) is a build with `NEXT_PUBLIC_DEMO=1` on invented matches. It expects the API at
its own address (`/api/v1`), unless `NEXT_PUBLIC_API_URL` says otherwise.
