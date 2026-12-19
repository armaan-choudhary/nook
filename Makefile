VENV ?= .venv
PY := $(VENV)/bin/python
WEB := npm --prefix apps/web
SAM ?= sam
export SAM_CLI_TELEMETRY := 0
export NEXT_PUBLIC_API_ORIGIN := http://127.0.0.1:8000
export NEXT_PUBLIC_FIXTURE_MODE :=
.PHONY: setup api dev generate check build infra

setup:
	python3.12 -m venv $(VENV)
	$(PY) -m pip install -r tests/requirements.txt
	$(WEB) ci

api:
	STAGE=local WEB_ORIGIN=http://localhost:3000 $(PY) -m services.api.local

dev:
	@set -eu; STAGE=local WEB_ORIGIN=http://localhost:3000 $(PY) -m services.api.local & pid=$$!; \
	trap 'kill "$$pid" 2>/dev/null || true' EXIT; \
	$(PY) -c 'import time,urllib.request; time.sleep(.5); urllib.request.urlopen("http://127.0.0.1:8000/v1/health",timeout=3)'; \
	kill -0 "$$pid"; $(WEB) run dev

generate:
	$(PY) scripts/catalogue.py
	apps/web/node_modules/.bin/openapi-typescript contracts/openapi.yaml -o apps/web/src/contracts/generated.d.ts

check:
	$(PY) scripts/catalogue.py --check
	$(VENV)/bin/ruff check services tests
	$(VENV)/bin/ruff format --check services tests
	$(VENV)/bin/mypy --strict services/api
	$(PY) -m pytest -q tests
	apps/web/node_modules/.bin/openapi-typescript contracts/openapi.yaml -o apps/web/src/contracts/generated.d.ts --check
	$(WEB) run typecheck
	$(WEB) run lint
	$(WEB) test

infra:
	$(SAM) validate --lint --region us-east-1 -t infra/template.yaml
	$(SAM) build -t infra/template.yaml

build: infra
	$(WEB) run build
	@if grep -rEq "tok_tree_aarav|u_aarav|setFixtureClockOffsetMs" apps/web/.next/static/chunks; then echo "Fixture data in production bundle"; exit 1; fi

.PHONY: smoke
smoke:
	@set -eu; \
	(cd apps/web && exec node_modules/.bin/next start -p 3100 -H 127.0.0.1) & web=$$!; \
	trap 'kill "$$web" 2>/dev/null || true' EXIT; \
	curl --silent --fail --retry 10 --retry-connrefused --retry-delay 1 http://127.0.0.1:3100/ >/dev/null; \
	kill -0 "$$web"; PYTHONPATH=. $(PY) tests/smoke.py

.PHONY: hosted
hosted:
	$(PY) scripts/hosting.py
