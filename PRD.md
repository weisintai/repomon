# RepoMon PRD

## Summary

RepoMon turns public GitHub repositories into ASCII monster cards. A user submits a public GitHub repo URL, the app scans repo metadata and static code signals, then generates deterministic stats, a procedural ASCII sprite, funny evidence, and LLM-written lore.

Core joke: "Your codebase evolved into a monster."

## Goals

- Analyze any public GitHub repo without login.
- Produce a shareable RepoMon card in under 2 minutes for normal-sized repos.
- Use real static analysis signals, but present them with absurd game-like labels.
- Keep all repo execution safe: no installs, no builds, no tests, no package scripts.
- Make the app visually feel like a terminal Pokedex.

## Non-Goals

- Private repo support.
- GitHub OAuth.
- Full security audit.
- Accurate code quality scoring.
- Running project test suites or build commands.
- Persisting cloned source after analysis.

## Target User

Hackathon judges, developers, and friends who want to paste a repo URL and laugh at what the codebase becomes.

## Core User Flow

1. User opens homepage.
2. User enters public GitHub repo URL.
3. App creates analysis job.
4. Worker clones repo into temp directory.
5. Worker runs static analyzers and custom scanners.
6. Worker computes RepoMon stats.
7. Worker creates procedural ASCII sprite.
8. Worker asks LLM for name, ability, move, and lore.
9. App shows RepoMon card with stats and evidence.
10. User can share result URL.

## MVP Feature Set

### Repo Input

- Accept URLs like:
  - `https://github.com/owner/repo`
  - `github.com/owner/repo`
  - `owner/repo`
- Validate owner/repo format.
- Reject non-GitHub URLs.
- Reject inaccessible or missing repos.

### Analysis Job States

- `queued`
- `cloning`
- `scanning`
- `scoring`
- `generating_lore`
- `done`
- `failed`

### Static Analysis

Use CLI tools where possible, plus custom regex scanner.

Required MVP tools:

- `scc`: language breakdown, LOC, file counts, complexity estimates.
- `jscpd`: duplicate-code detection.
- `gitleaks`: secret detection. Results must be redacted.
- Custom scanner: comedy and smell signals.

Optional later:

- `semgrep`: deeper multi-language static rules.
- `eslint`: JS/TS lint findings.
- `ruff`: Python lint findings.

### Custom Scanner Signals

Scan text files only. Ignore binary files and generated/vendor directories.

Keywords:

- `TODO`
- `FIXME`
- `HACK`
- `XXX`
- `temporary`
- `quick fix`
- `for now`
- `do not touch`
- `works on my machine`
- `legacy`
- `console.log`
- `print(`
- `debugger`
- `eslint-disable`
- `ts-ignore`
- `@ts-ignore`
- `any`
- `sleep(`
- `password`
- `secret`
- `private_key`
- `id_rsa`
- `final_final`

File smells:

- files over 500 lines
- files over 1,000 lines
- very large JSON files
- too many config files
- missing README
- README under 200 characters
- no detected tests
- no `.github/workflows`
- committed `.env`-like files

Ignored directories:

- `.git`
- `node_modules`
- `dist`
- `build`
- `.next`
- `.nuxt`
- `coverage`
- `vendor`
- `target`
- `.venv`
- `venv`
- `__pycache__`
- `.turbo`
- `.cache`

## RepoMon Stats

Stats should be deterministic from analysis result.

### HP

Meaning: repo mass and survival.

Inputs:

- repo age
- commit count if available
- total LOC
- number of files

### Attack

Meaning: social/project impact.

Inputs:

- stars
- forks
- open issues
- recent push activity

### Defense

Meaning: maintainability armor.

Inputs:

- tests detected
- CI detected
- lower secret findings
- lower duplicate code
- lower slop score
- README quality

### Speed

Meaning: freshness and ease of movement.

Inputs:

- recent commits/push date
- smaller repo size
- fewer dependencies/config files
- lower clone/scan time

### Slop

Meaning: funny code smell pressure.

Inputs:

- TODO/FIXME/HACK count
- long files
- duplicated code
- `eslint-disable` / `ts-ignore`
- debug statements
- suspicious keywords
- missing tests

### Ritual Complexity

Meaning: how much ceremony repo needs.

Inputs:

- config file count
- package manager files
- number of scripts in `package.json`
- Docker/compose/k8s files
- CI workflows

### Forbidden Knowledge

Meaning: dangerous or secret-like artifacts.

Inputs:

- gitleaks findings
- custom secret keyword hits
- committed `.env`-like files

Never display raw secret values.

## Score Normalization

Each stat uses 0-100 range.

Rules:

- Cap extreme values.
- Use logarithmic scaling for stars, LOC, files, and commits.
- Store raw evidence alongside normalized score.
- Prefer funny consistency over scientific accuracy.

Example:

```txt
Slop = min(100,
  todoCount * 2 +
  hackCount * 4 +
  longFiles500 * 3 +
  longFiles1000 * 8 +
  duplicateBlocks * 2 +
  tsIgnoreCount * 3 +
  debugStatementCount
)
```

## Evidence Output

Every card must show receipts.

Example:

```txt
Slop Evidence
- 37 TODO/FIXME/HACK markers found
- 4 files over 1,000 lines
- 18 duplicate blocks detected
- 11 `eslint-disable` comments
- no test files detected
```

Evidence rules:

- Show file paths, counts, and labels.
- Do not show raw secrets.
- Keep max 8 evidence lines per category.
- Prefer specific funny examples.

## ASCII Sprite System

Sprites are procedural, not image-generated.

Inputs:

- repo name hash
- primary language
- slop score
- tests detected
- CI detected
- stars
- repo age
- forbidden knowledge score
- ritual complexity

Sprite rules:

- Fixed width: 32 chars.
- Fixed height: 16 lines.
- Monospace only.
- Deterministic: same repo + same scan result = same sprite.

Mutations:

- high stars: crown
- CI present: `<CI>` badge
- tests present: shield
- high slop: cracks, wires, `TODO`
- old repo: scars, `#`
- secrets found: `███` censor block
- high config count: antennae

Example:

```txt
          \WWW/
          <CI>
        .-Y-Y-.
      _(  o_o  )_
     / |  ███  | \
    /__| TODO  |__\
       |#____#|
        / || \
       /__||__\
```

## LLM Lore Generation

LLM generates text only after deterministic scoring.

Inputs to LLM:

- repo name
- primary languages
- stats
- top evidence
- detected archetype

Outputs:

- RepoMon name
- type pair
- nature
- ability
- signature move
- 2-3 sentence lore

Constraints:

- Keep it funny, not cruel.
- Do not claim source code was executed.
- Do not reveal secret values.
- Keep lore under 80 words.

Example:

```txt
Name: Configasaur
Type: TypeScript / Ritual
Nature: Avoidant
Ability: Passes On Rerun
Move: npm install --force
Lore: Configasaur nests inside monorepos and feeds on expired lockfiles. It appears calm until approached with a clean install.
```

## Frontend Product

Visual direction: terminal Pokedex.

Core screens:

- Home/analyze screen
- Loading/job status screen
- RepoMon card result screen
- Error screen

Result screen sections:

- ASCII sprite
- repo metadata
- stat bars
- evidence log
- lore panel
- share button

Style:

- monospace font
- ASCII borders
- black/white base
- one accent color by type
- character stat bars: `██████░░░░`
- tabs: `[STATS] [EVIDENCE] [LORE]`

## Backend Architecture

Recommended MVP stack:

- Frontend/API: Next.js on Vercel.
- DB: Supabase Postgres.
- Worker: Node.js service on Railway.
- LLM: OpenAI API for lore only.

Architecture:

```txt
Vercel Next.js app
  -> POST /api/analyze creates job
  -> GET /api/jobs/:id returns status/result

Supabase Postgres
  -> analysis_jobs table
  -> analysis_results JSONB

Railway worker
  -> polls queued jobs
  -> clones repo
  -> runs analyzers
  -> scores result
  -> writes result
```

## API Contract

### POST `/api/analyze`

Request:

```json
{
  "repoUrl": "https://github.com/owner/repo"
}
```

Response:

```json
{
  "jobId": "uuid",
  "status": "queued"
}
```

### GET `/api/jobs/:id`

Response:

```json
{
  "jobId": "uuid",
  "status": "done",
  "repo": {
    "owner": "owner",
    "name": "repo",
    "url": "https://github.com/owner/repo"
  },
  "result": {
    "stats": {},
    "sprite": "",
    "evidence": [],
    "lore": {}
  }
}
```

## Database Sketch

### `analysis_jobs`

- `id uuid primary key`
- `repo_owner text`
- `repo_name text`
- `repo_url text`
- `status text`
- `error text null`
- `created_at timestamptz`
- `updated_at timestamptz`
- `started_at timestamptz null`
- `finished_at timestamptz null`

### `analysis_results`

- `job_id uuid primary key references analysis_jobs(id)`
- `metadata jsonb`
- `metrics jsonb`
- `stats jsonb`
- `sprite text`
- `evidence jsonb`
- `lore jsonb`
- `created_at timestamptz`

## Worker Safety

- Clone into temp directory.
- Delete temp directory after scan.
- Use shallow clone.
- Never run install/build/test/package scripts.
- Timeout each analyzer.
- Timeout whole job.
- Max repo size.
- Max file count.
- Max output size per analyzer.
- Redact secrets.
- Treat scan failures as partial results where possible.

Recommended caps:

- max job time: 180 seconds MVP
- max repo size: 250 MB
- max files scanned: 20,000
- max file size scanned as text: 1 MB
- max evidence lines: 100

## Deployment

### MVP

- Vercel: Next.js frontend/API.
- Railway: worker with Dockerfile installing `git`, `scc`, `jscpd`, `gitleaks`.
- Supabase: Postgres.

### Later

- Replace Railway with Cloud Run Jobs or Vercel Sandbox.
- Add queue service like Inngest, Trigger.dev, or Upstash Redis.
- Add GitHub OAuth for private repos.

## Build Milestones

### Milestone 1: Static Mock

- Build terminal-style result page.
- Hardcode one RepoMon result.
- Verify visual direction.

### Milestone 2: Scoring Engine

- Create local analyzer CLI.
- Given a local repo path, output result JSON.
- Add `scc`, custom scanner, sprite generator.

### Milestone 3: Worker

- Add job polling.
- Clone public repo.
- Run analyzer.
- Save result to DB.

### Milestone 4: Web Flow

- Add repo URL input.
- Create job via API.
- Poll job status.
- Render real result.

### Milestone 5: Lore

- Add LLM lore generation.
- Add fallback template if LLM fails.

### Milestone 6: Demo Polish

- Add shareable result URLs.
- Add loading animations.
- Add better error states.
- Add 3-5 known demo repos.

## Launch Demo Script

1. Paste repo URL.
2. App shows terminal scan states.
3. RepoMon card appears.
4. Read funny evidence.
5. Show sprite mutations.
6. Share card.
7. Optional: compare two repos in fake battle.

## Open Questions

- App name: RepoMon, GitCritters, Commit Creatures, Codebeasts?
- Battle mode in MVP or post-MVP?
- Use Semgrep in MVP or keep custom scanner first?
- Store results forever or expire after 7 days?
- Allow user to re-run scan manually?

