# Development setup

Requirements: Node.js 22+, npm, Python 3.12+.

## Web
`npm install`
`npm run dev`
`npm run typecheck`
`npm test`
`npm run build`

The repository currently does not commit a package-lock.json, so use `npm install` rather than `npm ci`. The CI audit checks moderate and higher dependency advisories.

## API
`python -m venv .venv`
Activate the virtual environment, then:
`pip install -r apps/api/requirements.txt`
`cd apps/api && pytest`
`uvicorn app.main:app --reload --port 8000`

Web preview: http://localhost:5173
API health: http://localhost:8000/api/v1/health
API schema: http://localhost:8000/api/docs

To use the API for reconciliation previews, copy `.env.example` to `.env` and set `VITE_API_BASE_URL=http://localhost:8000/api/v1`, then restart Vite. If no API base URL is configured, the web app uses its local deterministic preview. If the API is configured but unreachable, the UI shows a visible error and falls back to the local preview.

All records are fabricated. Browser client and exception state is localStorage demonstration data. The API preview is stateless; it does not persist imports, runs, clients or exceptions and is not a production backend.
