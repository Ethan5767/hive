# Design

Dark, quiet workspace; terminals are the content.

- Ground `#111315`, sidebar/tile headers `#15181b`, terminal `#0c0e10`, lines `#24292d` / `#343a40`.
- Text `#d9dcdf`, muted `#8b9298`, faint `#5d646a`.
- Accent amber `#e3a957`: new-terminal `+`, `.env` files, unsaved dot, active page tick. Nothing decorative.
- State: running `#6cc28a`, exited faint grey, error `#e5736b`.
- Tile light (border + soft glow): focused orange `#f0843c` > needs-your-OK red pulse > working yellow `#e8c547` > done green (finished while you were elsewhere, clears when you visit).
- Usage strip above the office: one mono row per `~/.claude*` account, `5h` and `7d` percent, green / yellow ≥70 / red ≥90.
- Type: system UI 13px for chrome; SF Mono 12px for terminals and the editor.
- Grid: 3×2 tiles per page, 6px gaps, 8px tile radius, pages snap vertically; right-edge rail shows one tick per page.
- Destructive close is two-click (`Close?`) when a terminal is alive or a file is unsaved.
- Grid adapts per page: 1 tile fills the screen, 2 → halves, 3 → thirds, 4 → 2×2, 5–6 → 3×2; 7+ continues on the next page.
- Pixel office (sidebar bottom, 256px = one room at 2× nearest-neighbour): isometric, warm-lit, drawn in code in `office.js` (no sprite assets). One room per table of 4 terminals; rooms sit side by side and the strip scrolls to the focused terminal's room. Characters walk in to their seat, type while their terminal is printing, sit still when idle; click one to jump to its terminal.
- Speech bubbles show what each working agent is doing, read off the bottom of its Claude Code screen: the latest `⏺` tool line (Reading x, Editing x, Running cmd, Fetching web content…), else the spinner verb, else the terminal title. An amber bubble ("Needs your OK") means a permission prompt is waiting.
