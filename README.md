# quillnote

Take notes from your terminal. Notes live in a folder you choose, in one file: `notes.json` or `notes.db` (SQLite).

## What's here

```
apps/
  cli/              # the CLI: npm package `quillnote`, commands `quill` and `note` (its README is the npm page)
  web/              # the install site (Next.js, Tailwind 4, Rive hero)
packages/
  tsconfig/         # shared TypeScript configs (node, nextjs)
docs/
  design/           # direction.md: the visual direction for the site and the terminal UI
  adr/              # architecture decision records
scripts/
  test-docker.sh    # builds the web image and checks what it contains and serves
  test-pack.sh      # packs the CLI and installs it globally into a temp prefix
Dockerfile          # multi-stage image for apps/web
```

This is a [pnpm](https://pnpm.io) workspace driven by [Turborepo](https://turborepo.com). Everything is strict TypeScript, tested with Vitest; the site also has Playwright tests.

## The CLI

Run `quill` with no arguments in a terminal to open the full-screen notes view: a list on the left, a preview on the right, `↑`/`↓` or `j`/`k` to move, `/` to search, `n` to write a note, `e` to edit the selected one in your editor, `d` to delete it, `q` to quit. The first run asks where to keep notes and whether to use JSON or SQLite, then remembers it.

The plain commands work in scripts too (the full user guide is [`apps/cli/README.md`](apps/cli/README.md)):

| Command | What it does |
| --- | --- |
| `quill new "text"` | Save a note. `-t work,urgent` adds tags; piped stdin becomes the body. |
| `quill list` | Notes, most recently edited first. `--tag work` filters. |
| `quill find <text>` | Exact, case-insensitive search across title, body and tags. |
| `quill show <id>` | Print one note. Any unambiguous id prefix works. |
| `quill edit <id>` | Open the note in `$VISUAL` / `$EDITOR`; saved only if it changed. |
| `quill rm <id>` | Delete after confirming; `--yes` skips the question. |
| `quill config` | Show or change the notes folder (`--dir`) and format (`--format`). |
| `quill migrate --to sqlite\|json` | Convert your notes; the old file is kept as a `.bak`. |

- `--json` on `list`, `find` and `show` prints machine-readable output.
- `NOTE_DIR=<folder>` uses another folder for one run.
- `NO_COLOR` or a non-terminal stdout gives plain output.
- Exit codes: `0` success, `1` user error, `2` usage error, `130` cancelled with Ctrl+C.
- The config lives in `$XDG_CONFIG_HOME/note/config.json` (default `~/.config/note/config.json`).

## Development

Requires Node 22.13 or newer and pnpm 10.

```bash
pnpm install
pnpm build         # build every package
pnpm test          # every package's tests (the site's Playwright tests run against the production build)
pnpm typecheck
```

The site's Playwright tests need Chromium once: `pnpm --filter @quillnote/web exec playwright install chromium`.

Run the CLI from source:

```bash
pnpm --filter quillnote build
node apps/cli/dist/bin.mjs                          # first run: setup, then the notes view
node apps/cli/dist/bin.mjs new "Buy milk" -t home
NOTE_DIR=/tmp/scratch node apps/cli/dist/bin.mjs list
```

Run the site locally:

```bash
pnpm --filter @quillnote/web dev    # http://localhost:3000
```

## Releasing the CLI

`pnpm test:pack` checks the package without publishing it: the tarball holds only the bundle, README, LICENSE and package.json, and a global install into a temp prefix gives working `quill` and `note` commands (JSON and SQLite). Set `NODE=/path/to/node` to try another Node version. `npm publish` runs from `apps/cli`, and its `prepack` script builds the bundle first.

## Docker

The site ships as a Docker image: Next.js standalone output, pruned with `turbo prune`, running as a non-root user. Build and run it from the repo root:

```bash
docker build -t quillnote-web .
docker run -p 3000:3000 quillnote-web   # then open http://localhost:3000
```

`pnpm test:docker` builds the image and checks that it serves the site, the Rive file and the Rive runtime on port 3000, runs as non-root, and holds only the standalone output and static assets.

## Hosting (S3 + CloudFront)

The site needs no server, so it's hosted as static files: `NEXT_OUTPUT=export` makes Next.js write plain files to `apps/web/out`, which sit in a private S3 bucket behind CloudFront. `infra/site.yml` is the CloudFormation stack (bucket, Origin Access Control, distribution, bucket policy). Set a region first, for example `export AWS_REGION=us-east-1`.

```bash
# once: create the bucket and the CloudFront distribution
aws cloudformation deploy --stack-name quillnote-site --template-file infra/site.yml

# every release: build, upload with per-file cache headers, clear CloudFront's cache
scripts/deploy-site.sh
```

The script prints the site's URL at the end. Hashed assets under `_next/` are cached for a year, pages are revalidated on every request, and the Rive runtime is served as `application/wasm`.

## License

MIT
