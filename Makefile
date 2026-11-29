.PHONY: install dev test lint build

install:
	python -m pip install -e .

dev:
	python -m pip install -e ".[dev]"
	npm ci

test:
	pytest
	npm test

lint:
	ruff check .
	npm run lint

build:
	python -m build
