# portal-next

The Silt portal rebuilt on open-source code (see NOTICE, and design/REBUILD-PLAN.md at the repo root).
React 19, TypeScript, Vite, TanStack Router, Tailwind, Talisman Portal's UI kit. It reads the chain
and indexer through the same modules as the current portal (`../portal`, aliased as `@silt`).

    pnpm install --frozen-lockfile
    pnpm dev                       # http://127.0.0.1:5173/?net=testnet  (no ?net = mock data)
    pnpm build                     # dist/ : static files, hash routes, served under /portal-next/
    pnpm typecheck && pnpm test

The current portal in `../portal` is untouched and stays live as the fallback.

Content-Security-Policy: scripts stay `'self'` only. Talisman's UI kit writes its styles at run time
(emotion), so styles need `style-src 'self' 'unsafe-inline'`, in the page's meta tag and in the
server's header for /portal-next/.

## Colours

Every colour is defined once, in `src/palette.js`. Tailwind (`tailwind.config.js`), Talisman's theme (`src/ui/theme.tsx`),
the status colours (`src/App.Theme.tsx`) and the charts all read it. To change the look, edit that file.
Components use role names (`text-up`, `text-down`, `text-warn`, `bg-card`), never hex values.

## Tooltips

Terms are explained with Talisman's own Tooltip (`src/ui/atoms/Tooltip.tsx`): instant on hover, on keyboard focus, and on a tap.
Table headings, tile labels and detail labels pick up their explanation from the shared glossary
(`../portal/lib/glossary.mjs`) unless the page passes its own. No native `title` attributes.
