# 📎 Affix

> **Smart, lightweight clipboard injection for GNOME Shell.**  
> *One-click paste, terminal awareness, zero daemons, 100% Wayland-native.*

---

## ✨ Features

* **⚡ True One-Step Paste:** Click an item, press <kbd>Enter</kbd>, or use <kbd>Alt</kbd>+<kbd>1</kbd>–<kbd>9</kbd> to paste directly into your active input box. No manual <kbd>Ctrl+V</kbd> required.
* **🧠 Context-Aware Smart Paste:** Automatically detects your focused window. Uses <kbd>Ctrl+Shift+V</kbd> in terminals (*Ptyxis, Alacritty, Kitty, Ghostty, WezTerm, GNOME Terminal*, plus custom classes) and <kbd>Ctrl+V</kbd> in GUI apps.
* **🔍 Live Multi-Term Search:** Press <kbd>Super+V</kbd> and instantly filter your clipboard history as you type.
* **📌 Pinned Snippets:** Pin frequently used commands, tokens, or links. Pinned items stay at the top and **never auto-flush**.
* **🛡️ Privacy & Password Manager Protection:** Skips entries tagged with `x-kde-passwordManagerHint` and supports one-click **Pause Recording** (or middle-click the panel icon).
* **⚙️ Native GNOME Settings UI:** Configure history size, custom terminal classes, smart terminal paste, privacy toggles, and global shortcuts via `gnome-extensions prefs`.
* **🪶 Zero Daemons / Zero Bloat:** Runs 100% in-process inside GNOME Shell's native JavaScript engine (GJS). Consumes virtually zero RAM and no background CPU.
* **🌐 Wayland First:** Built directly on Mutter's selection bus (`Meta.Selection`) and Clutter's virtual input device.

---

## 📖 Documentation

* [Product & Design Philosophy](docs/PHILOSOPHY.md) — The contrast between Windows, KDE, and GNOME, the minimalist dilemma, and our design pillars.
* [Technical Architecture](docs/ARCHITECTURE.md) — Event loops, Wayland input injection, terminal detection, and data models.
* [Architecture Decision Records (ADRs)](docs/DECISIONS.md) — Detailed rationale for name choice, language selection (GJS vs Rust/C), and memory vs database.
* [Roadmap](docs/ROADMAP.md) — Completed milestones and upcoming ideas.

---

## 🚀 Installation & Development

> **Target:** GNOME Shell 51 (Wayland)

### 1. Clone the repository
```bash
git clone https://github.com/karansinghverma979/affix.git ~/Projects/affix
cd ~/Projects/affix
```

### 2. Compile GSettings schemas
```bash
glib-compile-schemas schemas/
```

### 3. Symlink into GNOME Shell extensions
```bash
ln -s ~/Projects/affix ~/.local/share/gnome-shell/extensions/affix@karan.github.io
```

### 4. Enable the extension
```bash
gnome-extensions enable affix@karan.github.io
```

To open preferences:
```bash
gnome-extensions prefs affix@karan.github.io
```

---

## ⌨️ Keyboard Shortcuts

| Action | Shortcut |
| :--- | :--- |
| **Open Affix History** | <kbd>Super</kbd> + <kbd>V</kbd> *(configurable)* |
| **Search History** | Type immediately upon opening |
| **Navigate** | <kbd>↑</kbd> / <kbd>↓</kbd> Arrow Keys |
| **Affix (Paste) Snippet** | <kbd>Enter</kbd> or Left Click |
| **Quick Paste (1–9)** | <kbd>Alt</kbd> + <kbd>1</kbd>…<kbd>9</kbd> |
| **Copy Only (No Paste)** | <kbd>Shift</kbd> + <kbd>Enter</kbd> or <kbd>Ctrl</kbd> + <kbd>C</kbd> |
| **Pin / Unpin Focused Item** | <kbd>P</kbd> |
| **Delete Focused Item** | <kbd>Delete</kbd> or <kbd>Backspace</kbd> |
| **Toggle Pause Recording** | Middle-click panel icon |
| **Close Menu** | <kbd>Esc</kbd> |

---

## 📜 License

MIT License. Designed with care for the Linux & GNOME community.
