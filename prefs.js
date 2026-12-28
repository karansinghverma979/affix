// SPDX-FileCopyrightText: 2026 Karan Singh Verma
// SPDX-License-Identifier: MIT

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

function formatShortcut(settings) {
    const accel = settings.get_strv('toggle-shortcut')[0];
    return accel || 'Disabled';
}

function isModifierKey(keyval) {
    return [
        Gdk.KEY_Shift_L, Gdk.KEY_Shift_R,
        Gdk.KEY_Control_L, Gdk.KEY_Control_R,
        Gdk.KEY_Alt_L, Gdk.KEY_Alt_R,
        Gdk.KEY_Super_L, Gdk.KEY_Super_R,
        Gdk.KEY_Meta_L, Gdk.KEY_Meta_R,
        Gdk.KEY_Hyper_L, Gdk.KEY_Hyper_R,
    ].includes(keyval);
}

export default class AffixPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        const page = new Adw.PreferencesPage({
            title: 'General',
            icon_name: 'preferences-system-symbolic',
        });
        window.add(page);

        // Behavior group
        const behaviorGroup = new Adw.PreferencesGroup({
            title: 'Clipboard & Paste Behavior',
        });
        page.add(behaviorGroup);

        const maxItemsRow = new Adw.SpinRow({
            title: 'Maximum History Items',
            subtitle: 'Unpinned snippets retained in rolling history',
            adjustment: new Gtk.Adjustment({
                lower: 5,
                upper: 200,
                step_increment: 5,
                page_increment: 10,
            }),
        });
        settings.bind('max-history-items', maxItemsRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        behaviorGroup.add(maxItemsRow);

        const smartTerminalRow = new Adw.SwitchRow({
            title: 'Smart Terminal Paste',
            subtitle: 'Use Ctrl+Shift+V automatically in terminal emulators',
        });
        settings.bind('smart-terminal-paste', smartTerminalRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        behaviorGroup.add(smartTerminalRow);

        const customTerminalsRow = new Adw.EntryRow({
            title: 'Custom Terminal Classes',
        });
        customTerminalsRow.set_tooltip_text('Comma-separated WM_CLASS or app IDs (e.g. warp, tabby)');
        settings.bind('custom-terminals', customTerminalsRow, 'text', Gio.SettingsBindFlags.DEFAULT);
        behaviorGroup.add(customTerminalsRow);

        // Privacy group
        const privacyGroup = new Adw.PreferencesGroup({
            title: 'Privacy & Protection',
        });
        page.add(privacyGroup);

        const ignorePasswordsRow = new Adw.SwitchRow({
            title: 'Ignore Password Managers',
            subtitle: 'Skip entries tagged with x-kde-passwordManagerHint',
        });
        settings.bind('ignore-password-managers', ignorePasswordsRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        privacyGroup.add(ignorePasswordsRow);

        const pausedRow = new Adw.SwitchRow({
            title: 'Pause Recording',
            subtitle: 'Temporarily stop capturing new clipboard items',
        });
        settings.bind('paused', pausedRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        privacyGroup.add(pausedRow);

        // Shortcut group
        const shortcutGroup = new Adw.PreferencesGroup({
            title: 'Keyboard Shortcut',
        });
        page.add(shortcutGroup);

        const shortcutRow = new Adw.ActionRow({
            title: 'Toggle Affix Menu',
            subtitle: 'Press Enter or click Change to set a new global shortcut',
        });

        const shortcutLabel = new Gtk.ShortcutLabel({
            accelerator: settings.get_strv('toggle-shortcut')[0] ?? '',
            disabled_text: 'Disabled',
            valign: Gtk.Align.CENTER,
        });
        shortcutRow.add_suffix(shortcutLabel);

        const changeBtn = new Gtk.Button({
            label: 'Change',
            valign: Gtk.Align.CENTER,
        });
        changeBtn.connect('clicked', () => {
            this._promptForShortcut(window, settings, shortcutLabel);
        });
        shortcutRow.add_suffix(changeBtn);

        const resetBtn = new Gtk.Button({
            icon_name: 'edit-undo-symbolic',
            tooltip_text: 'Reset to <Super>v',
            valign: Gtk.Align.CENTER,
        });
        resetBtn.connect('clicked', () => {
            settings.reset('toggle-shortcut');
            shortcutLabel.set_accelerator(settings.get_strv('toggle-shortcut')[0] ?? '');
        });
        shortcutRow.add_suffix(resetBtn);
        shortcutRow.activatable_widget = changeBtn;

        shortcutGroup.add(shortcutRow);
    }

    _promptForShortcut(parent, settings, shortcutLabel) {
        const dialog = new Adw.AlertDialog({
            heading: 'Set Shortcut',
            body: `Current: ${formatShortcut(settings)}\nPress the new key combination, Backspace to disable, or Esc to cancel.`,
        });
        dialog.add_response('cancel', 'Cancel');
        dialog.set_close_response('cancel');

        const controller = new Gtk.EventControllerKey();
        controller.connect('key-pressed', (ctrl, keyval, keycode, state) => {
            if (isModifierKey(keyval)) {
                return Gdk.EVENT_PROPAGATE;
            }

            if (keyval === Gdk.KEY_Escape) {
                dialog.close();
                return Gdk.EVENT_STOP;
            }

            if (keyval === Gdk.KEY_BackSpace) {
                settings.set_strv('toggle-shortcut', []);
                shortcutLabel.set_accelerator('');
                dialog.close();
                return Gdk.EVENT_STOP;
            }

            const mask = state & Gtk.accelerator_get_default_mod_mask();
            if (Gtk.accelerator_valid(keyval, mask)) {
                const accel = Gtk.accelerator_name(keyval, mask);
                settings.set_strv('toggle-shortcut', [accel]);
                shortcutLabel.set_accelerator(accel);
                dialog.close();
                return Gdk.EVENT_STOP;
            }

            return Gdk.EVENT_PROPAGATE;
        });

        dialog.add_controller(controller);
        dialog.present(parent);
    }
}
