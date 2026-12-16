# Privacy and controls

## Before you start

Preview runs locally without desktop input, a microphone or screen capture. Starting a live session sends your microphone audio, selected display video, the complete list of running application names, foreground and visibility information and tool results to MOSS over an authenticated WebSocket at `api.mosi.cn`. Sharing continues between requests, including when you are silent. A live model can make mistakes and follow misleading text in other windows. Close sensitive tabs, pause notifications and use sample documents. Provider terms and charges apply.

Both modes make desktop metadata available across all displays, including background apps and unshared displays. The list includes helpers and services reported by NSWorkspace. MOSS can query process and bundle identifiers, cursor position, window titles and bounds, and whether an app is in front. These can include private information. Screen selection limits video only. Visibility estimates use window geometry. Invokery uses the macOS Accessibility permission for mouse and keyboard input. It does not read the Accessibility tree. Quit sensitive apps before starting a live session.

**Test devices** opens your microphone and primary display locally for two seconds to count audio and video frames. It does not store media or send it to MOSS. **Test connection** opens a MOSS session without media.

The MOSS key stays in the main process after entry. If you save it, Electron safeStorage encrypts it on this Mac. An environment value takes precedence. Remove a saved key in Settings. The app does not write session recordings or transcripts to disk. A custom companion is copied into the app data directory. Names, size and appearance are local preferences. The GLB file is never sent as a model asset. Visible Invokery windows, including your companion, captions and pointer, can appear in screenshots, screen recordings and the shared display stream sent to MOSS.

## Desktop input

**Agent · Full access** acts directly during a live session with the macOS permissions you grant. It can open any installed app by name or bundle ID, activate apps or drag visible windows, click, drag, type and use keyboard shortcuts without individual approvals. Selecting a display controls video sharing. It does not sandbox the active app, keyboard or window actions. Mode and display choices are saved locally. Check the mode and shared displays before starting a session.

**Guide** explains what’s on screen and points to controls. It cannot open apps or send mouse or keyboard input. New installations and upgrades from retired modes start in Guide.

Click Pip or use **Stop** or **⌘ Shift .** to end a session immediately. Speech recognition may lag, so use the shortcut for urgent interruptions. An action already delivered to macOS cannot be undone by stopping. Do not use this developer preview for transactions, passwords, private messages or other sensitive activity.

## Reporting

Report issues privately through [GitHub security advisories](https://github.com/ufcenterxyz/invokery/security/advisories/new). Use dummy data and omit tokens, transcripts, personal screenshots and private assets.
