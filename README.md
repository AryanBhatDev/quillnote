# quillnote

Take notes from your terminal. Notes are stored on your machine, as JSON or SQLite.

> **Work in progress.** This repo is being rebuilt as `quillnote` on the `feat/quillnote` branch. Progress is tracked in [#9](https://github.com/AryanBhatDev/note-taking-cli-in-js/issues/9).

## Layout

This is a [pnpm](https://pnpm.io) workspace driven by [Turborepo](https://turborepo.com).

```
apps/
  cli/              # the quillnote CLI (npm package `quillnote`, command `quill`)
  web/              # the install site (Next.js), coming in #5
packages/
  tsconfig/         # shared TypeScript config
```

## Development

Requires Node 22.13 or newer and pnpm 10.

```bash
pnpm install
pnpm test          # run every package's tests
pnpm build         # build every package
```

Build and run the CLI:

```bash
pnpm build
node apps/cli/dist/bin.mjs config --dir ~/Notes   # remembered in ~/.config/note
node apps/cli/dist/bin.mjs new "Buy milk"
node apps/cli/dist/bin.mjs list
NOTE_DIR=/tmp/scratch node apps/cli/dist/bin.mjs list   # another folder, for one run
```

## Docker

The web app ships as a Docker image (Next.js standalone output, pruned with `turbo prune`, running as a non-root user). Build and run it from the repo root:

```bash
docker build -t quillnote-web .
docker run -p 3000:3000 quillnote-web   # then open http://localhost:3000
```

`pnpm test:docker` builds the image and checks that it serves the site on port 3000, runs as non-root and holds only the standalone output and static assets.

## License

MIT
