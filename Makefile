.PHONY: build dev start test lint typecheck clean

PORT ?= 3800

build:
	pnpm build

dev: build
	PORT=$(PORT) node server/server.mjs

start:
	PORT=$(PORT) node server/server.mjs

test:
	pnpm test

lint:
	pnpm lint

typecheck:
	pnpm typecheck

clean:
	rm -rf dist public/wasm public/pdfjs coverage
