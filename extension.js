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

const MAX_ENTRY_LENGTH = 100_000;
const PREVIEW_MAX_CHARS = 300;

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
    if (/^https?:\/\/\S+$/i.test(text.trim())) {
        return `🔗 ${text.trim().slice(0, PREVIEW_MAX_CHARS)}`;
    }
    return text.slice(0, PREVIEW_MAX_CHARS).replace(/\s+/g, ' ').trim();
}

function getQuickPasteIndex(event) {
    const state = event.get_state();
    if (!(state & Clutter.ModifierType.MOD1_MASK)) return -1;
    const sym = event.get_key_symbol();
    if (sym >= Clutter.KEY_1 && sym <= Clutter.KEY_9) {
        return sym - Clutter.KEY_1;
    }
    return -1;
}

class AffixItem extends PopupMenu.PopupBaseMenuItem {
    static {
        GObject.registerClass(this);
    }

    constructor(text, isPinned, callbacks) {
        super({
            style_class: `affix-item ${isPinned ? 'affix-item-pinned-row' : ''}`,
            reactive: true,
            can_focus: true,
        });

        this._rawText = text;
        this._isPinned = isPinned;

        this._indexLabel = new St.Label({
            text: '',
            style_class: 'affix-item-index',
            y_align: Clutter.ActorAlign.CENTER,
            visible: false,
        });
        this.add_child(this._indexLabel);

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
            callbacks.onTogglePin(this._rawText);
            return Clutter.EVENT_STOP;
        });
        actionsBox.add_child(pinBtn);

        // Delete button
        const delBtn = new St.Button({
            style_class: 'affix-icon-btn affix-delete-btn',
            can_focus: true,
        });
        delBtn.add_child(new St.Icon({
            icon_name: 'edit-delete-symbolic',
            icon_size: 14,
        }));
        delBtn.connect('clicked', () => {
            callbacks.onDelete(this._rawText);
            return Clutter.EVENT_STOP;
        });
        actionsBox.add_child(delBtn);

        this.add_child(actionsBox);

        this.connect('activate', () => {
            callbacks.onSelect(this._rawText);
        });

        // Keyboard navigation shortcuts when focused
        this.connect('key-press-event', (actor, event) => {
            const quickIdx = getQuickPasteIndex(event);
            if (quickIdx !== -1) {
                callbacks.onQuickPaste(quickIdx);
                return Clutter.EVENT_STOP;
            }

            const sym = event.get_key_symbol();
            const state = event.get_state();
            if ((sym === Clutter.KEY_Return || sym === Clutter.KEY_KP_Enter) &&
                (state & Clutter.ModifierType.SHIFT_MASK)) {
                callbacks.onCopyOnly(this._rawText);
                return Clutter.EVENT_STOP;
            } else if ((sym === Clutter.KEY_c || sym === Clutter.KEY_C) &&
                (state & Clutter.ModifierType.CONTROL_MASK)) {
                callbacks.onCopyOnly(this._rawText);
                return Clutter.EVENT_STOP;
            } else if (sym === Clutter.KEY_Delete || sym === Clutter.KEY_BackSpace) {
                callbacks.onDelete(this._rawText);
                return Clutter.EVENT_STOP;
            } else if (sym === Clutter.KEY_p || sym === Clutter.KEY_P) {
                callbacks.onTogglePin(this._rawText);
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });

        // Auto-scroll when navigated with arrow keys or tab
        this.connect('notify::active', () => {
            if (this.active && callbacks.onActive) {
                callbacks.onActive(this);
            }
        });
    }

    setQuickIndex(index) {
        const show = index >= 0 && index < 9;
        this._indexLabel.visible = show;
        this._indexLabel.text = show ? `${index + 1}` : '';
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

        this._icon = new St.Icon({
            icon_name: 'edit-paste-symbolic',
            style_class: 'system-status-icon',
        });
        this.add_child(this._icon);

        this.connect('button-press-event', (actor, event) => {
            if (event.get_button() === Clutter.BUTTON_MIDDLE) {
                this._extension.togglePaused();
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });

        this.menu.box.add_style_class_name('affix-menu');

        this._searchContainer = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'affix-search-container',
        });

        this._searchEntry = new St.Entry({
            style_class: 'affix-search-entry',
            hint_text: 'Search clipboard history...',
            can_focus: true,
            x_expand: true,
        });
        this._searchEntry.set_primary_icon(new St.Icon({
            icon_name: 'edit-find-symbolic',
            style_class: 'affix-search-icon',
            icon_size: 14,
        }));
        this._clearSearchIcon = new St.Icon({
            icon_name: 'edit-clear-symbolic',
            style_class: 'affix-search-icon',
            icon_size: 14,
        });
        this._searchEntry.connect('secondary-icon-clicked', () => {
            this._searchEntry.set_text('');
            this._searchEntry.grab_key_focus();
        });
        this._searchContainer.add_child(this._searchEntry);
        this.menu.addMenuItem(this._searchContainer);

        this._searchEntry.clutter_text.connect('text-changed', () => {
            const text = this._searchEntry.get_text();
            this._searchEntry.set_secondary_icon(text ? this._clearSearchIcon : null);
            this._extension.filter(text);
        });

        this._searchEntry.clutter_text.connect('key-press-event', (actor, event) => {
            const quickIdx = getQuickPasteIndex(event);
            if (quickIdx !== -1) {
                this._extension.affixVisibleIndex(quickIdx);
                return Clutter.EVENT_STOP;
            }

            const sym = event.get_key_symbol();
            const state = event.get_state();
            if (sym === Clutter.KEY_Escape) {
                this.menu.close();
                return Clutter.EVENT_STOP;
            } else if (sym === Clutter.KEY_Return || sym === Clutter.KEY_KP_Enter) {
                const first = this._extension.getFirstVisibleItem();
                if (first) {
                    if (state & Clutter.ModifierType.SHIFT_MASK) {
                        this._extension.copyOnly(first.rawText);
                    } else {
                        this._extension.affixItem(first.rawText);
                    }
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
            style_class: 'affix-empty-container',
        });
        const emptyBox = new St.BoxLayout({
            vertical: true,
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
            style_class: 'affix-empty-box',
        });
        emptyBox.add_child(new St.Icon({
            icon_name: 'edit-paste-symbolic',
            icon_size: 28,
            style_class: 'affix-empty-icon',
            x_align: Clutter.ActorAlign.CENTER,
        }));
        this._emptyTitle = new St.Label({
            text: 'Clipboard history is empty',
            style_class: 'affix-empty-label',
            x_align: Clutter.ActorAlign.CENTER,
        });
        emptyBox.add_child(this._emptyTitle);
        this._emptyItem.add_child(emptyBox);
        this.menu.addMenuItem(this._emptyItem);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // Footer with clear button and count
        this._footer = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'affix-footer',
        });
        const footerBox = new St.BoxLayout({
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'affix-footer-box',
        });

        this._clearBtn = new St.Button({
            label: 'Clear History',
            style_class: 'affix-clear-btn',
            can_focus: true,
        });
        this._clearBtn.connect('clicked', () => {
            this._extension.clearHistory();
        });
        footerBox.add_child(this._clearBtn);

        this._pauseBtn = new St.Button({
            style_class: 'affix-pause-btn',
            can_focus: true,
        });
        this._pauseIcon = new St.Icon({
            icon_name: 'media-playback-pause-symbolic',
            icon_size: 14,
        });
        this._pauseBtn.add_child(this._pauseIcon);
        this._pauseBtn.connect('clicked', () => {
            this._extension.togglePaused();
        });
        footerBox.add_child(this._pauseBtn);

        this._prefsBtn = new St.Button({
            style_class: 'affix-icon-btn',
            can_focus: true,
        });
        this._prefsBtn.add_child(new St.Icon({
            icon_name: 'preferences-system-symbolic',
            icon_size: 14,
        }));
        this._prefsBtn.connect('clicked', () => {
            this.menu.close();
            this._extension.openPreferences();
        });
        footerBox.add_child(this._prefsBtn);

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
            if (!this._extension) return;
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

    destroy() {
        this._extension = null;
        super.destroy();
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

    setPausedState(isPaused) {
        if (isPaused) {
            this._icon.add_style_class_name('affix-icon-paused');
            this._pauseBtn.add_style_class_name('affix-pause-btn-active');
            this._pauseIcon.icon_name = 'media-playback-start-symbolic';
        } else {
            this._icon.remove_style_class_name('affix-icon-paused');
            this._pauseBtn.remove_style_class_name('affix-pause-btn-active');
            this._pauseIcon.icon_name = 'media-playback-pause-symbolic';
        }
    }

    get pinnedSection() { return this._pinnedSection; }
    get historySection() { return this._historySection; }
    get pinnedHeader() { return this._pinnedHeader; }
    get historyHeader() { return this._historyHeader; }
    get emptyItem() { return this._emptyItem; }
    get emptyTitle() { return this._emptyTitle; }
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
        this._ignoreInternalText = null;
        this._lastNormalWindow = null;
        this._saveTimeoutId = 0;
        this._pasteTimeoutId = 0;
        this._internalCopyTimeoutId = 0;
        this._vkb = null;
        this._menuDirty = true;

        this._loadHistory();

        this._indicator = new AffixIndicator(this);
        Main.panel.addToStatusArea('affix', this._indicator);

        this._bindShortcuts();
        this._setupListeners();
        this._syncPausedState();
        this._rebuildMenu();
    }

    disable() {
        if (this._saveTimeoutId) {
            GLib.Source.remove(this._saveTimeoutId);
            this._saveTimeoutId = 0;
            this._saveHistory(true);
        }
        if (this._pasteTimeoutId) {
            GLib.Source.remove(this._pasteTimeoutId);
            this._pasteTimeoutId = 0;
        }
        if (this._internalCopyTimeoutId) {
            GLib.Source.remove(this._internalCopyTimeoutId);
            this._internalCopyTimeoutId = 0;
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
        this._ignoreInternalText = null;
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
                // Prefer the active input device's seat, falling back to the backend's default seat
                const device = global.backend?.get_last_input_device?.();
                const seat = device?.get_seat?.() ||
                    global.stage?.context?.get_backend?.()?.get_default_seat?.() ||
                    Clutter.get_default_backend?.()?.get_default_seat?.();
                if (seat) {
                    this._vkb = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
                } else {
                    console.warn('[Affix] Could not retrieve Clutter.Seat for virtual keyboard');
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

        // React to settings changes
        this._settingsChangedId = this._settings.connect('changed', (settings, key) => {
            if (key === 'paused') {
                this._syncPausedState();
            } else if (key === 'max-history-items') {
                const maxItems = this._settings.get_int('max-history-items') || 25;
                if (this._history.length > maxItems) {
                    this._history.length = maxItems;
                    this._rebuildMenu();
                    this._queueSave();
                }
            }
        });

        // Listen for system clipboard changes
        this._selection = global.display.get_selection();
        this._ownerChangedId = this._selection.connect('owner-changed', (sel, type) => {
            if (type !== Meta.SelectionType.SELECTION_CLIPBOARD) return;
            if (this._settings.get_boolean('paused')) return;

            if (this._settings.get_boolean('ignore-password-managers')) {
                try {
                    const mimetypes = this._selection.get_mimetypes(Meta.SelectionType.SELECTION_CLIPBOARD);
                    if (mimetypes.some(m => m.toLowerCase() === 'x-kde-passwordmanagerhint')) {
                        return;
                    }
                } catch {
                    // Continue if mimetypes cannot be queried
                }
            }

            St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD, (cb, text) => {
                if (!this._settings) return;
                if (!text || !text.trim()) return;
                if (this._ignoreInternalText !== null && text === this._ignoreInternalText) {
                    return;
                }
                this._addClipboardText(text);
            });
        });
    }

    _teardownListeners() {
        if (this._settingsChangedId && this._settings) {
            this._settings.disconnect(this._settingsChangedId);
            this._settingsChangedId = 0;
        }

        if (this._focusWindowId) {
            global.display.disconnect(this._focusWindowId);
            this._focusWindowId = 0;
        }

        if (this._ownerChangedId && this._selection) {
            this._selection.disconnect(this._ownerChangedId);
            this._ownerChangedId = 0;
        }
        this._selection = null;
    }

    togglePaused() {
        const next = !this._settings.get_boolean('paused');
        this._settings.set_boolean('paused', next);
    }

    _syncPausedState() {
        if (!this._indicator || !this._settings) return;
        this._indicator.setPausedState(this._settings.get_boolean('paused'));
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
        if (/ptyxis|terminal|console|alacritty|kitty|foot|wezterm|xterm|konsole|ghostty|blackbox|tilix|rio|guake|tilda/.test(wmClass)) {
            return true;
        }
        const custom = this._settings.get_string('custom-terminals')
            .split(',')
            .map(s => s.trim().toLowerCase())
            .filter(Boolean);
        return custom.some(term => wmClass.includes(term));
    }

    _addClipboardText(text) {
        if (text.length > MAX_ENTRY_LENGTH) return;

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

    _stageClipboardText(text) {
        if (this._internalCopyTimeoutId) {
            GLib.Source.remove(this._internalCopyTimeoutId);
            this._internalCopyTimeoutId = 0;
        }
        this._ignoreInternalText = text;
        this._internalCopyTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
            this._internalCopyTimeoutId = 0;
            this._ignoreInternalText = null;
            return GLib.SOURCE_REMOVE;
        });
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, text);
    }

    copyOnly(text) {
        if (!text) return;
        this._stageClipboardText(text);
        this._indicator.menu.close();
    }

    affixVisibleIndex(index) {
        const visible = this._items.filter(it => it.visible);
        if (index >= 0 && index < visible.length) {
            this.affixItem(visible[index].rawText);
        }
    }

    affixItem(text) {
        if (!text) return;

        const targetWindow = this._lastNormalWindow;
        const isTerminal = this._settings.get_boolean('smart-terminal-paste')
            ? this._isTargetTerminal()
            : false;

        this._stageClipboardText(text);
        this._indicator.menu.close();

        if (this._pasteTimeoutId) {
            GLib.Source.remove(this._pasteTimeoutId);
            this._pasteTimeoutId = 0;
        }

        // Yield for window focus restoration, then inject keystroke
        this._pasteTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 80, () => {
            this._pasteTimeoutId = 0;
            try {
                if (targetWindow) {
                    targetWindow.activate(global.get_current_time());
                }

                const vkb = this._getVirtualKeyboard();
                if (!vkb) return GLib.SOURCE_REMOVE;

                let time = GLib.get_monotonic_time();
                const press = (key) => {
                    vkb.notify_keyval(time, key, Clutter.KeyState.PRESSED);
                    time += 1000;
                };
                const release = (key) => {
                    vkb.notify_keyval(time, key, Clutter.KeyState.RELEASED);
                    time += 1000;
                };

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
        this._indicator.emptyTitle.text = query ? 'No matching snippets' : 'Clipboard history is empty';
        this._updateQuickIndices();
    }

    _updateQuickIndices() {
        let idx = 0;
        for (const item of this._items) {
            if (item.visible) {
                item.setQuickIndex(idx++);
            } else {
                item.setQuickIndex(-1);
            }
        }
    }

    getFirstVisibleItem() {
        return this._items.find(it => it.visible) || null;
    }

    _rebuildMenu() {
        if (!this._indicator) return;

        // Track focused visible item index so keyboard navigation survives rebuilds
        let focusedVisibleIdx = -1;
        if (this._indicator.menu.isOpen) {
            const keyFocus = global.stage?.get_key_focus?.();
            if (keyFocus) {
                const visibleBefore = this._items.filter(it => it.visible);
                focusedVisibleIdx = visibleBefore.findIndex(
                    it => it === keyFocus || it.contains(keyFocus)
                );
            }
        }

        this._indicator.pinnedSection.removeAll();
        this._indicator.historySection.removeAll();
        this._items = [];

        const itemCallbacks = {
            onSelect: (t) => this.affixItem(t),
            onCopyOnly: (t) => this.copyOnly(t),
            onQuickPaste: (idx) => this.affixVisibleIndex(idx),
            onTogglePin: (t) => this.togglePin(t),
            onDelete: (t) => this.deleteItem(t),
            onActive: null,
        };

        // Build pinned items
        for (const text of this._pinned) {
            const item = new AffixItem(text, true, itemCallbacks);
            this._indicator.pinnedSection.addMenuItem(item);
            this._items.push(item);
        }

        // Build history items
        const historyCallbacks = {
            ...itemCallbacks,
            onActive: (it) => this._indicator.ensureVisible(it),
        };
        for (const text of this._history) {
            const item = new AffixItem(text, false, historyCallbacks);
            this._indicator.historySection.addMenuItem(item);
            this._items.push(item);
        }

        const totalCount = this._history.length + this._pinned.length;
        const hasPinned = this._pinned.length > 0;
        const hasHistory = this._history.length > 0;

        this._indicator.pinnedHeader.visible = hasPinned;
        this._indicator.historyHeader.visible = hasHistory;
        this._indicator.emptyItem.visible = (totalCount === 0);
        this._indicator.emptyTitle.text = 'Clipboard history is empty';

        this._indicator.countLabel.text = `${this._history.length} items (${this._pinned.length} pinned)`;

        const query = this._indicator.searchEntry.get_text();
        if (query) {
            this.filter(query);
        } else {
            this._updateQuickIndices();
        }
        this._menuDirty = false;

        if (this._indicator.menu.isOpen && focusedVisibleIdx !== -1) {
            const visibleAfter = this._items.filter(it => it.visible);
            if (visibleAfter.length > 0) {
                const targetIdx = Math.min(focusedVisibleIdx, visibleAfter.length - 1);
                visibleAfter[targetIdx].grab_key_focus();
            } else {
                this._indicator.searchEntry.grab_key_focus();
            }
        }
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
            this._saveHistory(true);
        }

        this._saveTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => {
            this._saveTimeoutId = 0;
            this._saveHistory();
            return GLib.SOURCE_REMOVE;
        });
    }

    _saveHistory(sync = false) {
        try {
            const configDir = GLib.build_filenamev([GLib.get_user_config_dir(), 'affix']);
            GLib.mkdir_with_parents(configDir, 0o755);

            const path = GLib.build_filenamev([configDir, 'history.json']);
            const file = Gio.File.new_for_path(path);
            const json = JSON.stringify({
                pinned: this._pinned,
                history: this._history,
            }, null, 2);
            const bytes = new TextEncoder().encode(json);

            if (sync) {
                file.replace_contents(
                    bytes,
                    null,
                    false,
                    Gio.FileCreateFlags.REPLACE_DESTINATION,
                    null
                );
            } else {
                file.replace_contents_async(
                    bytes,
                    null,
                    false,
                    Gio.FileCreateFlags.REPLACE_DESTINATION,
                    null,
                    null
                );
            }
        } catch (e) {
            console.error(`[Affix] Error saving history: ${e}`);
        }
    }
}
