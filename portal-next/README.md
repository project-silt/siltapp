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
