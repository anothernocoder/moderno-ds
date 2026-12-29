---
"@moderno-ui/react": patch
"@moderno-ui/core": patch
---

Importing one component no longer pulls in every other component. Both packages now publish one file per module, so a bundler drops what you do not import: with Vite 8, `import { Toggle } from "@moderno-ui/react"` goes from about 147 KB to 5.5 KB (minified and gzipped, without React). The exports and types are the same.
