# The local development stack: thin wrappers around the pnpm scripts in package.json, which stay the
# source of truth. Deploying is not here: it runs from GitHub Actions (docs/deploying.md).
.PHONY: help init check dev seed specimen

help: ## Show this list
	@grep -hE '^[a-z-]+:.*?## ' $(MAKEFILE_LIST) \
		| awk 'BEGIN {FS = ":.*?## "} {printf "  make %-9s %s\n", $$1, $$2}'

init: ## Write the gitignored dev files, generate the Worker types and apply D1 migrations locally (once per checkout)
	pnpm dev:init

check: ## The CI lane: lint, typecheck, unit and route tests, build dry runs
	pnpm check

dev: ## Worker on :8790 (local D1, no Access: admin@localhost) and the page on :5180 (core keeps 8787/5173)
	pnpm dev

seed: ## A real film list (108 westerns) in the local database, through the running `make dev`; SEED_USER=<email> puts it under your own local user
	node scripts/seed-list.mjs

specimen: ## The design system's cards and the boards (prototypes) -> http://localhost:5185, no Worker needed
	pnpm dev:specimen
