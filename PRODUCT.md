# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Electron (xterm.js + node-pty for real shells). Chosen by the user. Personal macOS tool, not distributed.

## Users
One developer (the owner) running many Claude Code sessions at once across their own project folders.

## Product Purpose
A personal multi-terminal workspace: open many Claude Code sessions from project folders and see them all on one screen.

## Operating Context
- Side panel works like a VS Code file explorer: the user adds root folders, browses the tree.
- Each folder has a + button that opens a new terminal in that folder and starts Claude Code.
  - Inside `~/Desktop/neWwave/` the command is `claude-newwave` (a zsh alias in ~/.zshrc); everywhere else `claude`.
- Terminal grid: 3 columns × 2 rows = 6 per screen; more terminals continue on further pages reached by scrolling down.
- Small in-app editing of files, mainly `.env` files, opened from the explorer.

## Capabilities and Constraints
- Shells must be interactive zsh so user aliases load.
- Editing is light (env/config files), not a full IDE.

## Brand Commitments
User asked for: mostly dark, simple.

## Product Principles
- Terminals are the content; chrome stays out of the way.
- Everything is one click from a folder.
- Familiar over novel: VS Code-like explorer conventions.
