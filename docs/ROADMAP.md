# Affix — Project Roadmap

## Phase 1: Foundation (Current - v1.0.0)
- [x] In-process selection monitor using Meta.Selection
- [x] Wayland synthetic paste via Clutter.VirtualInputDevice
- [x] Context-aware terminal detection (Ctrl+Shift+V vs Ctrl+V)
- [x] Live search with instant filtering
- [x] Pinned snippets with auto-flush immunity
- [x] Rolling unpinned history buffer (25 items)
- [x] Non-blocking JSON persistence in XDG config directory

## Phase 2: Planned Enhancements
- [x] Configurable hotkeys via GNOME Settings UI
- [ ] Export/import pinned bookmarks
- [x] Quick paste numeric shortcuts (1-9)
- [x] Password manager hint filtering & pause/incognito mode

## Deliberately Out of Scope
- Heavy background daemons or external databases (preserves zero-bloat architecture)
- Cloud synchronization (preserves local privacy)
