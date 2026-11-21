# Affix — Technical Architecture & Specification

## 1. System Overview

Affix is an in-process GNOME Shell extension built using modern ECMAScript (ESM) and GNOME JavaScript (GJS). It bridges GNOME’s native display selection manager (`Meta.Selection`), Clutter’s virtual input device subsystem (`Clutter.VirtualInputDevice`), and GNOME Shell's UI toolkit (`St` / `Shell`).

```
┌─────────────────────────────────────────────────────────────┐
│                      GNOME SHELL                            │
│                                                             │
│   ┌───────────────────┐             ┌───────────────────┐   │
│   │   Meta.Selection  │ ──event──>  │   Affix Manager   │   │
│   │  (owner-changed)  │             │ (History & Pins)  │   │
│   └───────────────────┘             └─────────┬─────────┘   │
│                                               │             │
│   ┌───────────────────┐                       │             │
│   │   Global Keybind  │ ──<Super>+V───────────┤             │
│   │   (Main.wm.bind)  │                       ▼             │
│   └───────────────────┘             ┌───────────────────┐   │
│                                     │ Affix Panel Popup │   │
│                                     │  - Search Field   │   │
│                                     │  - Pinned Items   │   │
│                                     │  - Recent Items   │   │
│                                     └─────────┬─────────┘   │
│                                               │             │
│                                         user select         │
│                                               │             │
│                                               ▼             │
│                                     ┌───────────────────┐   │
│                                     │  Context Inspector│   │
│                                     │ (Window WM_CLASS) │   │
│                                     └─────────┬─────────┘   │
│                                               │             │
│                                         inject paste        │
│                                               │             │
│                                               ▼             │
│                                     ┌───────────────────┐   │
│                                     │ Clutter Virtual   │   │
│                                     │ Keyboard Device   │   │
│                                     └─────────┬─────────┘   │
└───────────────────────────────────────────────┼─────────────┘
                                                │
                                    Wayland synthetic input
                                                ▼
                             ┌──────────────────────────────────────┐
                             │ Target Application (Terminal / GUI)  │
                             └──────────────────────────────────────┘
```

---

## 2. Component Breakdown

### 2.1 The Clipboard Listener (`Meta.Selection`)
Instead of polling the clipboard in a background timer loop, Affix hooks directly into the Wayland compositor’s selection event bus:
* **Object:** `global.display.get_selection()`
* **Signal:** `'owner-changed'`
* **Filter:** `Meta.SelectionType.SELECTION_CLIPBOARD`

When a new copy occurs, Affix reads the text asynchronously via `St.Clipboard.get_default().get_text()`:
* Trims extraneous whitespace.
* Ignores empty or duplicate entries.
* Moves recently copied existing items to the top (deduplication).
* Appends to the internal rolling buffer while leaving pinned items untouched.

### 2.2 In-Memory Data Model & Persistence
Affix maintains two distinct tiers of snippets:

```javascript
{
  "pinned": [
    { "id": "p-1", "text": "192.168.1.50", "timestamp": 1732179600 }
  ],
  "history": [
    { "id": "h-1", "text": "git commit -m 'Initial commit'", "timestamp": 1732180000 },
    { "id": "h-2", "text": "https://github.com/karan/affix", "timestamp": 1732179800 }
  ]
}
```

* **Capacity Constraint:** The `history` array has a maximum boundary (default: 25 items). When `history.length > MAX_HISTORY`, the oldest unpinned item is dropped.
* **Pinned Invariant:** Items in `pinned` are **immutable to auto-pruning**. They survive history clearing and buffer overflow.
* **Persistence:** On state changes, the model is debounced and serialized to `~/.config/affix/history.json`.

---

## 3. The "Affix On Click" & Context-Aware Injection Subsystem

### 3.1 Wayland Input Injection
Under Wayland, security policies prohibit external applications from synthesising key events into other windows. However, because Affix runs **inside the Mutter compositor process**, it possesses the native privilege to create a virtual input device:

```javascript
const seat = Clutter.get_default_backend().get_default_seat();
const virtualKeyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
```

### 3.2 Target Context Detection (Terminal vs GUI)
Before the Affix popup closes and loses focus, it inspects the focused window:

```javascript
function resolvePasteStrategy() {
    const focusedWindow = global.display.focus_window;
    if (!focusedWindow) return 'STANDARD';

    const wmClass = (
        focusedWindow.get_wm_class() ||
        focusedWindow.get_sandboxed_app_id() ||
        ''
    ).toLowerCase();

    // Known Linux terminal emulators
    const terminalRegex = /ptyxis|gnome-terminal|terminal|console|alacritty|kitty|foot|wezterm|xterm|konsole/;
    return terminalRegex.test(wmClass) ? 'TERMINAL' : 'STANDARD';
}
```

### 3.3 Keystroke Synthesis Sequence
1. Set the selected text into `St.Clipboard`.
2. Close the Affix popup menu (restores window focus to the target application).
3. Wait 80ms for the compositor to re-establish window focus.
4. Execute keystrokes based on strategy:
   * **TERMINAL Strategy:** <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>V</kbd>
   * **STANDARD Strategy:** <kbd>Ctrl</kbd> + <kbd>V</kbd>

---

## 4. User Interface Architecture

* **Container:** `PanelMenu.Button` docked cleanly into GNOME Shell's top panel.
* **Header / Search:** Embedded `St.Entry` at the top of the menu.
  * Instant real-time filtering as you type.
  * <kbd>↓</kbd> (Down arrow) automatically moves focus from search to the top result.
* **Item Row Layout:**
  * Left: Snippet preview (truncated cleanly with ellipsis, single line or two lines).
  * Right: Pin action button (`📌`), Delete action button (`✕`).
* **Footer:**
  * "Clear History" button (wipes unpinned history; leaves pinned bookmarks intact).
  * Item count indicator.
