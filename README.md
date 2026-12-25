# quillnote

Take notes from your terminal. Browse and search them in a full-screen view, or use plain commands in scripts. Everything is saved in one file on your own disk.

[Website](https://quillnote.littlelift.tech) · [npm](https://www.npmjs.com/package/quillnote) · [User guide](apps/cli/README.md)

[![The quillnote website, showing a list of notes with a preview beside it](docs/screenshots/hero-1440-dark.png)](https://quillnote.littlelift.tech)

## Install

Works on macOS 13 or newer and on Linux, on ARM and Intel/AMD processors.

**Windows:** set up [WSL](https://learn.microsoft.com/windows/wsl/install) and run one of these inside it. quill doesn't run on Windows itself: npm refuses to install it there, bun skips it, and pnpm installs it but it can't start.

```bash
npm install -g quillnote
quill
```

The first run asks where to keep your notes, then opens the notes view.

## Use

In the notes view, move with the arrow keys or `j`/`k`. Press `/` to search, `n` to write a note, `e` to edit one (it's saved as you type), `E` to use your own editor, `y` to copy it, `d` to move it to Trash (`Ctrl+Z` brings it back) and `q` to quit. `Ctrl+K` finds any command by name, and `?` shows every key.

Or skip the view and use commands:

```bash
quill new "Buy milk" -t home        # save a note with a tag
make 2>&1 | quill new "Build log"   # piped text becomes the body
quill list --tag home
quill find milk
quill edit k3f                      # any unambiguous start of an id works
quill list --json | jq '.[].title'
```

The [user guide](apps/cli/README.md) covers every command, key and setting.

## How it's built

- **CLI:** TypeScript, compiled with [Bun](https://bun.sh) into one program per platform, with [Ink](https://github.com/vadimdemedes/ink) (React for the terminal) drawing the interactive screens.
- **Storage:** one SQLite database, through Bun's built-in driver, with a full-text index.
- **Search:** a full-text index in the same SQLite file, searched on a thread of its own so typing never waits. See [`store/search.ts`](apps/cli/src/store/search.ts).
- **Website:** Next.js and Tailwind CSS, with a Rive animation in the hero.
- **Tests:** Vitest for the CLI and site, plus Playwright for the site in a real browser.

```
apps/cli    the CLI, published to npm as quillnote
apps/web    the website
packages    shared TypeScript config
```

## Development

You need pnpm 10. The repo is a pnpm workspace run with Turborepo.

```bash
pnpm install
pnpm build
pnpm --filter @quillnote/web exec playwright install chromium   # once, for the site's tests
pnpm test
pnpm typecheck
pnpm test:pack   # installs the packages with npm, pnpm and bun; add --docker all for Linux
```

Run the CLI from source, with a scratch folder so your own notes stay untouched:

```bash
NOTE_DIR=/tmp/scratch pnpm --filter quillnote dev
```

Run the website at `http://localhost:3000`:

```bash
pnpm --filter @quillnote/web dev
```

## License

[MIT](LICENSE)
