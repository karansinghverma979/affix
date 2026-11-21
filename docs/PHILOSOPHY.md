# Affix — Design & Product Philosophy

> *"A desktop should get out of your way, but it should never withhold the tools you need to think clearly."*

---

## 1. The Core Problem

In modern knowledge work (software development, research, system administration, and communication), the clipboard is not an afterthought—it is a cognitive extension of the human working memory.

### The Contrast: Windows vs. GNOME Out-of-the-Box
* **Windows (`Win + V`):** A single keypress brings up a visual history. Selecting any snippet immediately pastes it into the active text input box in **one seamless motion**.
* **KDE Plasma (Klipper):** A built-in, first-class desktop component for over two decades. It offers search, auto-paste, regex actions, and privacy rules out of the box.
* **GNOME Shell (Default):** Zero clipboard history. You copy one item, and the previous copy vanishes forever into the void.

Without clipboard history, a user copying three items from a browser into a document must perform **8 to 10 context switches** (Copy item 1 ➔ Alt+Tab ➔ Paste ➔ Alt+Tab ➔ Copy item 2 ➔ Alt+Tab ➔ Paste...). This repetitive switching shatters concentration and degrades productivity.

---

## 2. Why GPaste and Existing Extensions Failed

When Linux users look for solutions, they typically encounter tools like **GPaste** or heavy store extensions. In practice, these tools introduce a different set of severe frustrations:

| Pain Point | GPaste / Heavy Extensions | The Reality |
| :--- | :--- | :--- |
| **No Direct Paste** | Upstream authors explicitly refused to implement "auto-paste on click". | Selecting an item only copies it back into the clipboard buffer. The user must *still* manually press `Ctrl+V` every time. It is a 2-step chore. |
| **Architectural Bloat** | Runs standalone C/Vala daemons (`gpaste-daemon`), D-Bus services, SQLite databases, and web-upload scripts. | Consumes 80–100MB of RAM and background CPU cycles just to store a few plain strings. |
| **Update Fragility** | Complex, multi-thousand-line codebases tightly coupled to private Mutter APIs. | Every major GNOME release breaks the extension, leaving users stranded until third-party authors rewrite their code. |
| **Context Blindness** | Sends `Ctrl+V` blindly without knowing the target window. | Fails completely in terminal emulators where paste is `Ctrl+Shift+V` or `Shift+Insert`. |

---

## 3. The GNOME Developer Dilemma (Why Core GNOME Lacks This)

GNOME's core design team has deliberate philosophical reasons for omitting clipboard history:

1. **Radical Minimalism & The Curated Desktop:** The GNOME Human Interface Guidelines (HIG) prioritize "convention over configuration." The design team considers clipboard history a specialized power-user feature rather than an everyday essential.
2. **The Password / Secret Liability:** If GNOME ships native clipboard history, it becomes liable for capturing passwords, 2FA tokens, and private keys copied from password managers. Because cross-desktop secret-scrubbing standards were historically fragmented, GNOME chose to omit the feature entirely rather than ship a flawed implementation.
3. **Wayland Input Isolation:** Wayland was designed to prevent malicious background processes from logging keystrokes or snooping clipboard data. While this hardened security, it made building third-party clipboard injectors harder.
4. **The Extension Offload:** GNOME’s official answer has always been *"use extensions for customization."* But because GNOME treats extensions as in-process monkey patches rather than maintaining a frozen, stable API, updates routinely break extensions.

---

## 4. The Affix Philosophy: Pragmatic Minimalism

Affix is born out of a refusal to accept both extremes:
* We **reject GNOME’s dogma** that clipboard history is an unnecessary luxury.
* We **reject the bloatware trap** of running heavy background daemons and relational databases for simple text memory.

### The Five Pillars of Affix:

1. **One-Action Flow (Affix on Click):** Clicking or pressing Enter on an item must immediately affix (paste) that text directly into the focused application with zero extra keystrokes.
2. **Context-Aware Intelligence:** Affix knows the target environment. If you are focused on a Linux terminal (Ptyxis, Alacritty, Kitty, GNOME Terminal), it automatically adapts and sends `Ctrl+Shift+V`. If you are in a web browser or editor, it sends `Ctrl+V`.
3. **Zero Daemons / Zero Bloat:** Affix runs 100% in-process inside GNOME Shell's native JavaScript engine (GJS). It has no external C binaries, no D-Bus background services, no SQLite database, and consumes virtually zero idle RAM.
4. **Search & Pin as First-Class Citizens:**
   * **Live Search:** Instant fuzzy filtering upon opening.
   * **Pinned Protection:** Important snippets (server IPs, boilerplate commands, tokens) can be pinned (`📌`). Pinned items stay at the top and **never auto-flush**, even when history is cleared or rolling buffers roll over.
5. **Code Ownership & Longevity:** Under 150–200 lines of clean, readable, modern JavaScript. It uses only stable, long-lived Mutter and Clutter APIs. You own the code; when GNOME updates, maintenance takes seconds, not months.
