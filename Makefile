WEB := npm --prefix apps/web
export NEXT_PUBLIC_API_ORIGIN ?= http://127.0.0.1:8000
export NEXT_PUBLIC_FIXTURE_MODE :=
.PHONY: setup api dev generate check build smoke

setup:
	npm ci
	$(WEB) ci

api:
	STAGE=local WEB_ORIGIN=http://localhost:3000 node --import tsx services/api-ts/local.ts

dev:
	@set -eu; STAGE=local WEB_ORIGIN=http://localhost:3000 node --import tsx services/api-ts/local.ts & pid=$$!; \
	trap 'kill "$$pid" 2>/dev/null || true' EXIT; \
	for i in 1 2 3 4 5 6 7 8 9 10; do \
		if curl --silent --fail http://127.0.0.1:8000/v1/health >/dev/null; then break; fi; \
		sleep 0.25; \
	done; \
	kill -0 "$$pid"; $(WEB) run dev

generate:
	npm run catalogue:generate
	apps/web/node_modules/.bin/openapi-typescript contracts/openapi.yaml -o apps/web/src/contracts/generated.d.ts

check:
	npm run catalogue:check
	npm run typecheck
	npm run test:api
	apps/web/node_modules/.bin/openapi-typescript contracts/openapi.yaml -o apps/web/src/contracts/generated.d.ts --check
	$(WEB) run typecheck
	$(WEB) run lint
	$(WEB) test

build:
	npm run build:netlify
	@if grep -rEq "tok_tree_aarav|u_aarav|setFixtureClockOffsetMs" apps/web/out/_next/static; then echo "Fixture data in production bundle"; exit 1; fi

smoke:
	@set -eu; \
	NOOK_STATIC_EXPORT="" NEXT_PUBLIC_API_ORIGIN=http://127.0.0.1:8000 $(WEB) run build; \
	(cd apps/web && exec node_modules/.bin/next start -p 3100 -H 127.0.0.1) & web=$$!; \
	trap 'kill "$$web" 2>/dev/null || true' EXIT; \
	curl --silent --fail --retry 10 --retry-connrefused --retry-delay 1 http://127.0.0.1:3100/ >/dev/null; \
	kill -0 "$$web"; node --import tsx scripts/smoke.ts
