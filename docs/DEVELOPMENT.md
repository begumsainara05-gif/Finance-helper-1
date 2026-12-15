# Development setup
Requirements: Node.js 22+, npm, Python 3.12+.

Web: npm ci; npm run dev; npm run typecheck; npm test; npm run build. Preview at http://localhost:5173.

API: python -m venv .venv; activate it; pip install -r apps/api/requirements.txt; cd apps/api && pytest; uvicorn app.main:app --reload --port 8000. Health at http://localhost:8000/api/v1/health; schema at http://localhost:8000/api/docs.

All records are fabricated. Browser data is localStorage demonstration state. API preview is stateless; it is not a production backend.
