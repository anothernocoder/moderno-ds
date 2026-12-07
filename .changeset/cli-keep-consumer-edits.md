---
"@moderno-ui/cli": patch
---

`moderno add` no longer resets a dependency the consumer edited: adding a block or screen keeps an installed dependency whose files changed, reports those files as kept, and leaves it to `moderno update`. `moderno update` now records the files it rewrote even when it keeps an edited one, so the next update no longer reports untouched files as locally edited.
