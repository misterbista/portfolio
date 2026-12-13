Piyushraj Bista's portfolio, built with [Next.js](https://nextjs.org) and run with [Bun](https://bun.sh).

## Getting started

Install [Bun](https://bun.sh) 1.4 or later, then:

```bash
bun install
bun dev
```

Open [http://localhost:3000](http://localhost:3000). The page lives in `app/page.tsx` and updates as you edit.

## Scripts

| Command | What it does |
| --- | --- |
| `bun dev` | Development server |
| `bun run build` | Production build |
| `bun start` | Serve the production build |
| `bun run lint` | Lint with ESLint |
| `bun test` | Run the tests with Bun's built-in test runner |

Every script runs on the Bun runtime (`bun --bun`), and the code uses Bun's built-ins where they replace hand-rolled work: the social preview image is encoded with `Bun.deflateSync`, `Bun.hash.crc32` and `Bun.hash.adler32` (`app/png.ts`). The dithered artwork is drawn off the main thread in a Web Worker (`app/dither.worker.ts`), which Bun's bundler builds to `public/dither-worker.js` before every build and rebuilds on change during `bun dev`. Dependencies are locked in `bun.lock`; use `bun add` / `bun remove` rather than npm, yarn or pnpm.

## Deploying

Vercel detects `bun.lock` and installs and builds with Bun automatically.
