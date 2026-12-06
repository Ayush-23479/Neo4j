PY ?= backend/.venv/bin/python

.PHONY: up down test lint seed rollup setup demo report tamper

up:
	docker compose up --build

down:
	docker compose down

setup:
	@test -x $(PY) || (python3 -m venv backend/.venv && backend/.venv/bin/python -m pip install --quiet -e "backend[dev]")

test: setup
	cd backend && .venv/bin/python -m pytest

lint:
	cd backend && ruff check . && cd ../frontend && npm run lint

seed: setup
	$(PY) generator/generate.py
	$(PY) generator/loader.py

rollup:
	$(PY) generator/loader.py --rollup

demo: setup
	bash scripts/demo.sh

report: setup
	cd backend && PYTHONPATH=. .venv/bin/python ../scripts/make_report.py

tamper: setup
	cd backend && PYTHONPATH=. .venv/bin/python ../scripts/tamper_demo.py