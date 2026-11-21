# Affix — Architecture Decision Records (ADRs)

This document records the foundational architectural, linguistic, and design choices made during the creation of Affix.

---

## ADR-001: Project Name Selection (`Affix`)

### Context
We evaluated naming options to establish a unique open-source identity for this GNOME clipboard tool. We wanted to avoid generic names crowded on GitHub and avoid positioning the project as a mere "Windows clone."

### Candidates Evaluated
1. **`WinV`**:
   * *Pros:* Instantly recognizable for users searching Google/GitHub for Windows-like clipboard functionality.
   * *Cons:* Sells the project short. Positions it as an imitation rather than a proud, native Linux tool that is smarter than Windows.
2. **`ClipFlow` / `QuickClip` / `Klip`**:
   * *Pros:* Familiar, directly mentions "clip".
   * *Cons:* Highly saturated namespace across GitHub, KDE (Klipper), macOS (Clipy), and existing GNOME extensions.
3. **`Clipra`**:
   * *Pros:* Coined, unique, modern startup-style name with the "clip" root.
   * *Cons:* Slightly generic prefix; lacks the literary elegance of GNOME's native app naming conventions.
4. **`Affix`**:
   * *Pros:* 5 letters, proper English word (*to attach, fasten, or insert into place*). Directly captures the core feature of *affixing* text into the cursor. Perfectly aligns with GNOME Core applications (*Loupe*, *Snapshot*, *Ptyxis*, *Decibels*). 100% available on GNOME Extensions.

### Decision
Adopt **`Affix`** as the official project name and `affix@karan.github.io` as the GNOME Shell extension UUID.

---

## ADR-002: Language and Runtime Choice (GJS vs. C / Rust / Python)

### Context
When building a utility on Windows, developers can choose C++, C#, Rust, or Go to run background system tray apps. On Linux/GNOME, we evaluated what language and execution runtime to adopt.

### Options Considered
1. **Rust / C / Python as a Background Process (Daemon):**
   * *How it works:* A compiled binary runs as a systemd user daemon, listens to Wayland clipboard portals, and talks to GNOME Shell via D-Bus IPC.
   * *Drawback:* Recreates the exact flaw of GPaste! It introduces inter-process communication overhead, background RAM consumption, daemon crashes, and packaging complexity. Under Wayland, a background process cannot inject keystrokes into other windows without elevated root privileges (`/dev/uinput` or `ydotoold`).
2. **Pure Modern JavaScript via GJS (GNOME JavaScript):**
   * *How it works:* Runs directly inside GNOME Shell's SpiderMonkey JavaScript engine. It has native C-binding access to Mutter, Clutter, GLib, Gio, and St via GObject Introspection.
   * *Advantages:*
     * **Zero Daemon:** No background process. It runs inside the compositor event loop.
     * **Zero Privilege Escalation:** It already has native compositor authority to simulate virtual keyboard events on Wayland via `Clutter.VirtualInputDevice`.
     * **Zero Idle Overhead:** Uses negligible memory.
     * **Universal Portability:** Works out of the box on any GNOME Linux distribution without compilation or package dependencies.

### Decision
Implement Affix in **pure modern ECMAScript (ESM) using GJS**. Do not introduce external background daemons or foreign runtimes.

---

## ADR-003: In-Process Memory Store vs. SQLite Relational Database

### Context
GPaste and other clipboard managers store history in an SQLite database with schema versions and migrations. We evaluated whether a database is necessary.

### Analysis
* A user's active working clipboard history typically consists of 20 to 50 items.
* 50 text snippets of average length 500 characters consume less than **50 Kilobytes of memory**.
* Running an embedded SQLite database, managing locks, handling WAL mode, and running schema migrations introduces unnecessary latency, disk I/O, and crash surfaces.

### Decision
Store active history in an **in-memory JavaScript array** (split into `pinned` and `history`). Debounce state changes and serialize directly to a simple, human-readable JSON file (`~/.config/affix/history.json`).

---

## ADR-004: Wayland-Native Direct Keystroke Simulation

### Context
The primary complaint with GPaste is that clicking an item only copies it to the clipboard, requiring an extra manual `Ctrl+V`.

### Decision
Leverage Mutter’s `Clutter.VirtualInputDevice` to emit synthetic `PRESSED` and `RELEASED` keyboard events:
1. Upon user selection, close the menu and yield the event loop for 80ms to restore window focus.
2. Emit the appropriate key combination through the virtual device.
3. Automatically insert the text directly into the cursor location.

---

## ADR-005: Context-Aware Smart Paste (Terminal vs. Standard Apps)

### Context
Linux terminal emulators use <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>V</kbd> to paste, because <kbd>Ctrl</kbd> + <kbd>C</kbd> and <kbd>Ctrl</kbd> + <kbd>V</kbd> are reserved for POSIX process interrupts (`SIGINT`, literal escape). Standard GUI apps use <kbd>Ctrl</kbd> + <kbd>V</kbd>.

### Decision
Before closing the Affix popup, inspect the focused window's `WM_CLASS` and application ID.
* If the window matches known terminal signatures (`ptyxis`, `gnome-terminal`, `alacritty`, `kitty`, `foot`, `konsole`, `wezterm`, `xterm`), emit <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>V</kbd>.
* For all other applications, emit <kbd>Ctrl</kbd> + <kbd>V</kbd>.

---

## ADR-006: Data Scope (Text, Code, File URIs vs. Raw Bitmaps)

### Context
Should the history store raw bitmap images (screenshots)?

### Analysis
* Storing high-resolution raw image bitmaps in GNOME Shell’s JavaScript heap can cause garbage collection pauses, frame drops in Shell animations, and ballooning memory.
* Wayland already handles single-image copy-paste natively.
* File copies in Nautilus provide `text/uri-list`, which can be captured and formatted cleanly as file paths.

### Decision
Affix focuses strictly on **Text, Code snippets, URLs, and File URIs**. Raw multi-megabyte image buffers are deliberately excluded from history to maintain a sub-millisecond, stutter-free desktop experience.
