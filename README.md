# 📎 Affix

> **Smart, lightweight clipboard injection for GNOME Shell.**  
> *One-click paste, terminal awareness, zero daemons, 100% Wayland-native.*

---

## ✨ Features

* **⚡ True One-Step Paste:** Click an item or press <kbd>Enter</kbd> to paste it directly into your active input box. No manual <kbd>Ctrl+V</kbd> required.
* **🧠 Context-Aware Smart Paste:** Automatically detects your focused window. Uses <kbd>Ctrl+Shift+V</kbd> in terminals (*Ptyxis, Alacritty, Kitty, GNOME Terminal*) and <kbd>Ctrl+V</kbd> in GUI apps.
* **🔍 Live Fuzzy Search:** Press <kbd>Super+V</kbd> and instantly search your clipboard history as you type.
* **📌 Pinned Snippets:** Pin frequently used commands, tokens, or links. Pinned items stay at the top and **never auto-flush**.
* **🪶 Zero Daemons / Zero Bloat:** Runs 100% in-process inside GNOME Shell's native JavaScript engine. Consumes virtually zero RAM and no background CPU.
* **🛡️ Wayland First:** Built directly on Mutter's selection bus (`Meta.Selection`) and Clutter's virtual input device.

---

## 📖 Documentation

* [Product & Design Philosophy](docs/PHILOSOPHY.md) — The contrast between Windows, KDE, and GNOME, the minimalist dilemma, and our design pillars.
* [Technical Architecture](docs/ARCHITECTURE.md) — Event loops, Wayland input injection, terminal detection, and data models.
* [Architecture Decision Records (ADRs)](docs/DECISIONS.md) — Detailed rationale for name choice, language selection (GJS vs Rust/C), and memory vs database.

---

## 🚀 Installation & Development

### 1. Clone the repository
```bash
git clone https://github.com/karan/affix.git ~/Projects/affix
```

### 2. Symlink into GNOME Shell extensions
```bash
ln -s ~/Projects/affix ~/.local/share/gnome-shell/extensions/affix@karan.github.io
```

### 3. Enable the extension
```bash
gnome-extensions enable affix@karan.github.io
```

---

## ⌨️ Default Shortcuts

| Action | Shortcut |
| :--- | :--- |
| **Open Affix History** | <kbd>Super</kbd> + <kbd>V</kbd> |
| **Search History** | Type immediately upon opening |
| **Navigate** | <kbd>↑</kbd> / <kbd>↓</kbd> Arrow Keys |
| **Affix (Paste) Snippet** | <kbd>Enter</kbd> or Left Click |
| **Close Menu** | <kbd>Esc</kbd> |

---

## 📜 License

MIT License. Designed with care for the Linux & GNOME community.
