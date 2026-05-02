# RepoMon Worker

Docker-first static analyzer for RepoMon.

The worker only clones and scans source. It must not install dependencies, run package scripts, build projects, or execute tests from analyzed repositories.

## Local

```bash
pnpm analyze:local /absolute/path/to/repo
pnpm analyze:local vercel/next.js
pnpm analyze:local https://github.com/vercel/next.js
```

## Docker

```bash
docker build -f worker/Dockerfile -t repomon-worker .
docker run --rm -v "$PWD:/workspace:ro" repomon-worker /workspace
docker run --rm repomon-worker vercel/next.js
docker run --rm -e OPENAI_API_KEY repomon-worker vercel/next.js
```

The image includes `git`, `scc`, `gitleaks`, and `jscpd`. Results are written as JSON to stdout. If `OPENAI_API_KEY` is present, lore is generated with the AI SDK using `OPENAI_MODEL` or `gpt-5-mini`; otherwise the deterministic fallback lore is used.
