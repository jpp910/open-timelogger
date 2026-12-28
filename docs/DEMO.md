# Demo

The demo is the app without a server: the same screens (`components/app`) and rules (`core`), with the hours in the browser's storage. It has no sign-in, sends nothing to anyone, and each browser has its own copy.

What changes is in `demo/`: `browser-api.ts` answers what the server would, and `navigation.tsx` and `use-search.ts` keep the address after `#`, so any static host can serve it. The samples (`core/sample.ts`) follow the calendar until the visitor changes something.

- `pnpm demo:dev`: on this computer, port 3003.
- `pnpm demo:build`: static site in `demo/dist`.
- `pnpm test:demo`: its tests, on a computer and a phone size.
