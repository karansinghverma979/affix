// SPDX-FileCopyrightText: 2026 Karan Singh Verma
// SPDX-License-Identifier: MIT

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';

function formatPreview(text) {
    if (!text) return '';
    if (text.startsWith('file://')) {
        try {
            const lines = text.split('\n').filter(Boolean);
            const names = lines.map(uri => {
                const clean = decodeURIComponent(uri.replace(/^file:\/\//, ''));
                return clean.split('/').pop() || clean;
            });
            return `📄 ${names.join(', ')}`;
        } catch {
            // fallback to raw text
        }
    }
    return text.replace(/\s+/g, ' ').trim();
}

class AffixItem extends PopupMenu.PopupBaseMenuItem {
    static {
        GObject.registerClass(this);
    }

    constructor(text, isPinned, onSelect, onTogglePin, onDelete, onActive) {
        super({
            style_class: 'affix-item',
            reactive: true,
            can_focus: true,
        });

        this._rawText = text;
        this._isPinned = isPinned;

        const preview = formatPreview(text);

        this._label = new St.Label({
            text: preview,
            style_class: `affix-item-label ${isPinned ? 'affix-item-pinned' : ''}`,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._label.clutter_text.set_ellipsize(Pango.EllipsizeMode.END);
        this.add_child(this._label);

        const actionsBox = new St.BoxLayout({
            style_class: 'affix-actions-box',
            y_align: Clutter.ActorAlign.CENTER,
        });

        // Pin button
        const pinBtn = new St.Button({
            style_class: `affix-icon-btn ${isPinned ? 'affix-icon-btn-active' : ''}`,
            can_focus: true,
        });
        pinBtn.add_child(new St.Icon({
            icon_name: isPinned ? 'view-pin-symbolic' : 'bookmark-new-symbolic',
            icon_size: 14,
        }));
        pinBtn.connect('clicked', () => {
            onTogglePin(this._rawText);
            return Clutter.EVENT_STOP;
        });
        actionsBox.add_child(pinBtn);

        // Delete button
        const delBtn = new St.Button({
            style_class: 'affix-icon-btn',
            can_focus: true,
        });
        delBtn.add_child(new St.Icon({
            icon_name: 'edit-delete-symbolic',
            icon_size: 14,
        }));
        delBtn.connect('clicked', () => {
            onDelete(this._rawText);
            return Clutter.EVENT_STOP;
        });
        actionsBox.add_child(delBtn);

        this.add_child(actionsBox);

        this.connect('activate', () => {
            onSelect(this._rawText);
        });

        // Keyboard navigation shortcuts when focused
        this.connect('key-press-event', (actor, event) => {
            const sym = event.get_key_symbol();
            if (sym === Clutter.KEY_Delete || sym === Clutter.KEY_BackSpace) {
                onDelete(this._rawText);
                return Clutter.EVENT_STOP;
            } else if (sym === Clutter.KEY_p || sym === Clutter.KEY_P) {
                onTogglePin(this._rawText);
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });

        // Auto-scroll when navigated with arrow keys or tab
        this.connect('notify::active', () => {
            if (this.active && onActive) {
                onActive(this);
            }
        });
    }

    get rawText() {
        return this._rawText;
    }

    matches(query) {
        if (!query) return true;
        const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
        if (terms.length === 0) return true;
        const text = this._rawText.toLowerCase();
        return terms.every(term => text.includes(term));
    }
}

class AffixIndicator extends PanelMenu.Button {
    static {
        GObject.registerClass(this);
    }

    constructor(extension) {
        super(0.0, 'Affix', false);
        this._extension = extension;

        const icon = new St.Icon({
            icon_name: 'edit-paste-symbolic',
            style_class: 'system-status-icon',
        });
        this.add_child(icon);

        this.menu.box.add_style_class_name('affix-menu');

        this._searchContainer = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'affix-search-container',
        });

        this._searchEntry = new St.Entry({
            style_class: 'affix-search-entry',
            hint_text: 'Type to filter history...',
            can_focus: true,
            x_expand: true,
        });
        this._searchContainer.add_child(this._searchEntry);
        this.menu.addMenuItem(this._searchContainer);

        this._searchEntry.clutter_text.connect('text-changed', () => {
            this._extension.filter(this._searchEntry.get_text());
        });

        this._searchEntry.clutter_text.connect('key-press-event', (actor, event) => {
            const sym = event.get_key_symbol();
            if (sym === Clutter.KEY_Escape) {
                this.menu.close();
                return Clutter.EVENT_STOP;
            } else if (sym === Clutter.KEY_Return || sym === Clutter.KEY_KP_Enter) {
                const first = this._extension.getFirstVisibleItem();
                if (first) {
                    this._extension.affixItem(first.rawText);
                    return Clutter.EVENT_STOP;
                }
            } else if (sym === Clutter.KEY_Down) {
                const first = this._extension.getFirstVisibleItem();
                if (first) {
                    first.grab_key_focus();
                    return Clutter.EVENT_STOP;
                }
            }
            return Clutter.EVENT_PROPAGATE;
        });

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // Pinned header and section
        this._pinnedHeader = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'affix-section-header',
        });
        this._pinnedHeader.add_child(new St.Label({text: 'PINNED'}));
        this.menu.addMenuItem(this._pinnedHeader);

        this._pinnedSection = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._pinnedSection);

        // History header and scrollable section
        this._historyHeader = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'affix-section-header',
        });
        this._historyHeader.add_child(new St.Label({text: 'RECENT'}));
        this.menu.addMenuItem(this._historyHeader);

        this._historySection = new PopupMenu.PopupMenuSection();
        this._scrollView = new St.ScrollView({
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            overlay_scrollbars: true,
            style_class: 'affix-scroll-view',
        });
        this._scrollView.child = this._historySection.actor;
        this.menu.box.add_child(this._scrollView);

        // Empty state placeholder
        this._emptyItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'affix-empty-label',
        });
        this._emptyItem.add_child(new St.Label({text: 'Clipboard history is empty'}));
        this.menu.addMenuItem(this._emptyItem);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // Footer with clear button and count
        this._footer = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'affix-footer',
        });
        const footerBox = new St.BoxLayout({x_expand: true, y_align: Clutter.ActorAlign.CENTER});

        this._clearBtn = new St.Button({
            label: 'Clear History',
            style_class: 'affix-clear-btn',
            can_focus: true,
        });
        this._clearBtn.connect('clicked', () => {
            this._extension.clearHistory();
        });
        footerBox.add_child(this._clearBtn);

        this._countLabel = new St.Label({
            text: '0 items',
            style_class: 'affix-count-label',
            x_expand: true,
            x_align: Clutter.ActorAlign.END,
            y_align: Clutter.ActorAlign.CENTER,
        });
        footerBox.add_child(this._countLabel);

        this._footer.add_child(footerBox);
        this.menu.addMenuItem(this._footer);

        this.menu.connect('open-state-changed', (menu, isOpen) => {
            if (isOpen) {
                this._extension.snapshotTargetWindow();
                if (this._extension.isMenuDirty) {
                    this._extension.rebuildMenu();
                }
                this._searchEntry.set_text('');
                this._extension.filter('');
                this._searchEntry.grab_key_focus();
            }
        });
    }

    ensureVisible(actor) {
        if (this._scrollView && actor) {
            try {
                ensureActorVisibleInScrollView(this._scrollView, actor);
            } catch {
                // Ignore if not in scroll tree
            }
        }
    }

    get pinnedSection() { return this._pinnedSection; }
    get historySection() { return this._historySection; }
    get pinnedHeader() { return this._pinnedHeader; }
    get historyHeader() { return this._historyHeader; }
    get emptyItem() { return this._emptyItem; }
    get countLabel() { return this._countLabel; }
    get searchEntry() { return this._searchEntry; }
    get scrollView() { return this._scrollView; }
}

export default class AffixExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._pinned = [];
        this._history = [];
        this._items = [];
        this._isInternalCopy = false;
        this._lastNormalWindow = null;
        this._saveTimeoutId = 0;
        this._vkb = null;
        this._menuDirty = true;

        this._loadHistory();

        this._indicator = new AffixIndicator(this);
        Main.panel.addToStatusArea('affix', this._indicator);

        this._bindShortcuts();
        this._setupListeners();
        this._rebuildMenu();
    }

    disable() {
        if (this._saveTimeoutId) {
            GLib.Source.remove(this._saveTimeoutId);
            this._saveTimeoutId = 0;
        }

        this._unbindShortcuts();
        this._teardownListeners();

        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }

        this._pinned = [];
        this._history = [];
        this._items = [];
        this._settings = null;
        this._vkb = null;
        this._lastNormalWindow = null;
    }

    get isMenuDirty() {
        return this._menuDirty;
    }

    rebuildMenu() {
        this._rebuildMenu();
    }

    snapshotTargetWindow() {
        this._snapshotTargetWindow();
    }

    _getVirtualKeyboard() {
        if (!this._vkb) {
            try {
                // In modern GNOME Shell (45+ / 51+), get Clutter.Seat from the active input device
                const device = global.backend?.get_last_input_device?.();
                const seat = device ? device.get_seat() : null;
                if (seat) {
                    this._vkb = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
                } else {
                    console.warn('[Affix] Could not retrieve Clutter.Seat from active input device');
                }
            } catch (e) {
                console.error(`[Affix] Failed to create virtual keyboard device: ${e}`);
            }
        }
        return this._vkb;
    }

    _bindShortcuts() {
        try {
            Main.wm.addKeybinding(
                'toggle-shortcut',
                this._settings,
                Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
                Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
                () => {
                    this._snapshotTargetWindow();
                    this._indicator.menu.toggle();
                }
            );
        } catch (e) {
            console.error(`[Affix] Failed to bind shortcut: ${e}`);
        }
    }

    _unbindShortcuts() {
        try {
            Main.wm.removeKeybinding('toggle-shortcut');
        } catch {
            // Ignore if not bound
        }
    }

    _setupListeners() {
        // Track normal application window focus
        this._focusWindowId = global.display.connect('notify::focus-window', () => {
            const win = global.display.focus_window;
            if (win && win.get_window_type() === Meta.WindowType.NORMAL) {
                this._lastNormalWindow = win;
            }
        });

        // Listen for system clipboard changes
        this._selection = global.display.get_selection();
        this._ownerChangedId = this._selection.connect('owner-changed', (sel, type) => {
            if (type === Meta.SelectionType.SELECTION_CLIPBOARD) {
                if (this._isInternalCopy) return;

                St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD, (cb, text) => {
                    if (!text || !text.trim()) return;
                    this._addClipboardText(text);
                });
            }
        });
    }

    _teardownListeners() {
        if (this._focusWindowId) {
            global.display.disconnect(this._focusWindowId);
            this._focusWindowId = 0;
        }

        if (this._ownerChangedId && this._selection) {
            this._selection.disconnect(this._ownerChangedId);
            this._ownerChangedId = 0;
        }
    }

    _snapshotTargetWindow() {
        const win = global.display.focus_window;
        if (win && win.get_window_type() === Meta.WindowType.NORMAL) {
            this._lastNormalWindow = win;
        }
    }

    _isTargetTerminal() {
        const win = this._lastNormalWindow;
        if (!win) return false;
        const wmClass = (
            win.get_wm_class() ||
            win.get_sandboxed_app_id() ||
            ''
        ).toLowerCase();
        return /ptyxis|terminal|console|alacritty|kitty|foot|wezterm|xterm|konsole|ghostty|blackbox|tilix|rio|guake|tilda/.test(wmClass);
    }

    _addClipboardText(text) {
        // If already in pinned, do nothing
        if (this._pinned.includes(text)) return;

        // If in history, move to top
        const existingIdx = this._history.indexOf(text);
        if (existingIdx !== -1) {
            this._history.splice(existingIdx, 1);
        }

        this._history.unshift(text);

        const maxItems = this._settings.get_int('max-history-items') || 25;
        if (this._history.length > maxItems) {
            this._history.pop();
        }

        this._menuDirty = true;
        if (this._indicator?.menu?.isOpen) {
            this._rebuildMenu();
        }
        this._queueSave();
    }

    affixItem(text) {
        if (!text) return;

        const isTerminal = this._settings.get_boolean('smart-terminal-paste')
            ? this._isTargetTerminal()
            : false;

        this._isInternalCopy = true;
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, text);

        this._indicator.menu.close();

        // Yield for window focus restoration, then inject keystroke
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 80, () => {
            try {
                if (this._lastNormalWindow) {
                    this._lastNormalWindow.activate(global.get_current_time());
                }

                const vkb = this._getVirtualKeyboard();
                if (!vkb) return GLib.SOURCE_REMOVE;

                let time = GLib.get_monotonic_time();
                const press = (key) => vkb.notify_keyval(time++, key, Clutter.KeyState.PRESSED);
                const release = (key) => vkb.notify_keyval(time++, key, Clutter.KeyState.RELEASED);

                if (isTerminal) {
                    press(Clutter.KEY_Control_L);
                    press(Clutter.KEY_Shift_L);
                    press(Clutter.KEY_v);
                    release(Clutter.KEY_v);
                    release(Clutter.KEY_Shift_L);
                    release(Clutter.KEY_Control_L);
                } else {
                    press(Clutter.KEY_Control_L);
                    press(Clutter.KEY_v);
                    release(Clutter.KEY_v);
                    release(Clutter.KEY_Control_L);
                }
            } catch (e) {
                console.error(`[Affix] Failed to inject keystroke: ${e}`);
            } finally {
                this._isInternalCopy = false;
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    togglePin(text) {
        const pinIdx = this._pinned.indexOf(text);
        if (pinIdx !== -1) {
            // Unpin: move back to recent history
            this._pinned.splice(pinIdx, 1);
            if (!this._history.includes(text)) {
                this._history.unshift(text);
            }
        } else {
            // Pin: remove from history and add to pinned
            const histIdx = this._history.indexOf(text);
            if (histIdx !== -1) {
                this._history.splice(histIdx, 1);
            }
            this._pinned.unshift(text);
        }

        this._rebuildMenu();
        this._queueSave();
    }

    deleteItem(text) {
        const pinIdx = this._pinned.indexOf(text);
        if (pinIdx !== -1) {
            this._pinned.splice(pinIdx, 1);
        }

        const histIdx = this._history.indexOf(text);
        if (histIdx !== -1) {
            this._history.splice(histIdx, 1);
        }

        this._rebuildMenu();
        this._queueSave();
    }

    clearHistory() {
        this._history = [];
        this._rebuildMenu();
        this._queueSave();
    }

    filter(query) {
        for (const item of this._items) {
            item.visible = item.matches(query);
        }

        // Adjust section headers visibility
        const hasVisiblePinned = this._items.some(it => it._isPinned && it.visible);
        const hasVisibleHistory = this._items.some(it => !it._isPinned && it.visible);

        this._indicator.pinnedHeader.visible = hasVisiblePinned;
        this._indicator.historyHeader.visible = hasVisibleHistory;
        this._indicator.emptyItem.visible = (!hasVisiblePinned && !hasVisibleHistory);
    }

    getFirstVisibleItem() {
        return this._items.find(it => it.visible) || null;
    }

    _rebuildMenu() {
        if (!this._indicator) return;

        this._indicator.pinnedSection.removeAll();
        this._indicator.historySection.removeAll();
        this._items = [];

        // Build pinned items
        for (const text of this._pinned) {
            const item = new AffixItem(
                text,
                true,
                (t) => this.affixItem(t),
                (t) => this.togglePin(t),
                (t) => this.deleteItem(t),
                null
            );
            this._indicator.pinnedSection.addMenuItem(item);
            this._items.push(item);
        }

        // Build history items
        for (const text of this._history) {
            const item = new AffixItem(
                text,
                false,
                (t) => this.affixItem(t),
                (t) => this.togglePin(t),
                (t) => this.deleteItem(t),
                (it) => this._indicator.ensureVisible(it)
            );
            this._indicator.historySection.addMenuItem(item);
            this._items.push(item);
        }

        const totalCount = this._history.length + this._pinned.length;
        const hasPinned = this._pinned.length > 0;
        const hasHistory = this._history.length > 0;

        this._indicator.pinnedHeader.visible = hasPinned;
        this._indicator.historyHeader.visible = hasHistory;
        this._indicator.emptyItem.visible = (totalCount === 0);

        this._indicator.countLabel.text = `${this._history.length} items (${this._pinned.length} pinned)`;
        this._menuDirty = false;
    }

    _loadHistory() {
        try {
            const path = GLib.build_filenamev([GLib.get_user_config_dir(), 'affix', 'history.json']);
            const file = Gio.File.new_for_path(path);
            if (file.query_exists(null)) {
                const [ok, bytes] = file.load_contents(null);
                if (ok) {
                    const decoder = new TextDecoder('utf-8');
                    const data = JSON.parse(decoder.decode(bytes));
                    this._pinned = Array.isArray(data.pinned) ? data.pinned : [];
                    this._history = Array.isArray(data.history) ? data.history : [];
                }
            }
        } catch (e) {
            console.warn(`[Affix] Could not load history file: ${e}`);
            this._pinned = [];
            this._history = [];
        }
    }

    _queueSave() {
        if (this._saveTimeoutId) {
            GLib.Source.remove(this._saveTimeoutId);
            this._saveTimeoutId = 0;
        }

        this._saveTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => {
            this._saveTimeoutId = 0;
            this._saveHistory();
            return GLib.SOURCE_REMOVE;
        });
    }

    _saveHistory() {
        try {
            const configDir = GLib.build_filenamev([GLib.get_user_config_dir(), 'affix']);
            GLib.mkdir_with_parents(configDir, 0o755);

            const path = GLib.build_filenamev([configDir, 'history.json']);
            const file = Gio.File.new_for_path(path);
            const json = JSON.stringify({
                pinned: this._pinned,
                history: this._history,
            }, null, 2);

            file.replace_contents_async(
                new TextEncoder().encode(json),
                null,
                false,
                Gio.FileCreateFlags.REPLACE_DESTINATION,
                null,
                null
            );
        } catch (e) {
            console.error(`[Affix] Error saving history: ${e}`);
        }
    }
}
