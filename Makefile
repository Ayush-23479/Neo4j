PY ?= backend/.venv/bin/python

.PHONY: up down test lint seed rollup

up:
	docker compose up --build

down:
	docker compose down

test:
	cd backend && .venv/bin/python -m pytest

lint:
	cd backend && ruff check . && cd ../frontend && npm run lint

seed:
	$(PY) generator/generate.py
	$(PY) generator/loader.py

rollup:
	$(PY) generator/loader.py --rollup
