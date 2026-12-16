# Invokery

[Download for Mac](https://github.com/ufcenterxyz/invokery/releases/download/v0.3.6/Invokery-0.3.6-arm64.dmg) · [Website](https://invokery.com) · [Setup](#run-on-macos) · [Privacy and controls](SECURITY.md) · [Credits](NOTICE.md)

<img src="site/pip.png" width="195" align="right" alt="Pip, a small orange and ivory 3D radio robot">

Invokery is a voice-controlled desktop companion for macOS. Ask Pip to open an app, bring a window to the front or move it to another display. In Agent mode, Pip can use the mouse and keyboard across apps without asking before each action. You can replace Pip with a local 3D model.

One [MOSS-Live 1.1](https://platform.moss.cn/en/docs/models/moss-live-1.1) session handles speech, screen understanding, spoken replies and desktop tool calls. Invokery executes permitted actions locally. No Whisper server or additional model key is needed.

**Developer preview** · Agent can act directly on your Mac. Keep private apps and notifications away from shared displays. Press **⌘ Shift .** to stop at any time during a live session.

## Run on macOS

[Download the DMG](https://github.com/ufcenterxyz/invokery/releases/tag/v0.3.6) for Apple silicon running macOS 13 or later. The release is signed by SOXGROW LIMITED and notarized by Apple. Drag Invokery to Applications, then launch it from there.

1. Hover over Pip and click the gear for **Settings**. The Dock icon also opens the panel. Try **Session → Preview** without sharing or using a key.
2. In **Permissions**, follow the buttons for Microphone and Screen Recording. Check that each shows **Allowed**. Agent also requires Accessibility. Invokery rechecks on return. If your Mac lists an older copy, use **Already enabled?** to locate the current application. **Test devices** checks for audio and video frames for two seconds without storing or sending them.
3. In **MOSS**, save a [MOSS API key](https://platform.moss.cn/app/api-keys/). **Test connection** opens a session without sending audio or video. A `MOSS_API_KEY` launch environment variable takes precedence over any saved key.
4. Open **Session → Share screen**. Choose your primary display (default), another display or all displays. Select **Agent** to enable direct control or **Guide** for pointers only. Click Pip to start sharing your microphone and selected displays. Speak or use the keyboard icon. Invokery requests English replies.
5. Click Pip again, press **Stop** or use **⌘ Shift .** to end sharing and cancel pending input. Sent events cannot be undone.

### Choose a mode

| Mode | Try saying | What Pip does |
| --- | --- | --- |
| Guide | “Point to the search field.” | On-screen markers only. |
| Agent · Full access | “Open WeChat and bring it to the front.” | Opens installed apps, brings them forward, clicks, scrolls, drags, types and sends shortcuts directly. |

Agent uses macOS Launch Services without an app allowlist. It checks that the requested app is in the foreground and has an exposed window. MOSS locates targets in the shared image and sends coordinates for every mouse action. To move a window, share both displays and ask Pip to drag its title bar. Apps with multiple windows may require a separate click or keyboard shortcut to select the right one.

In Agent, try "press the left arrow" or "press the down arrow". MOSS decides which tool to call, including for single directions and games. The client only executes valid desktop tool calls. For continuous play, Pip is prompted to send short sequences and keep spoken feedback brief. Ask for commentary if you want it. You can interrupt a sequence mid-action. If an action fails, Agent can use another tool without a new voice prompt. MOSS can call `wait` to observe a changing app, request another screen detail or continue a multi-step task. A silent tool turn gets one follow-up decision. Continuous activity remains within the live session. [MOSS-Live](https://platform.moss.cn/en/docs/reference/moss-live/) limits a connection to 60 minutes.

On upgrade, a retired mode resets to Guide. Select Agent once to enable full desktop control. Invokery remembers the mode and the display choice for the current display setup. Multiple displays share one video frame arranged like your Mac desktop. For small text, MOSS can request a higher resolution still from a shared screen. Invokery crops the original video in memory and sends a JPEG to the same MOSS session. MOSS reads the image. No local OCR is used. Sharing determines what Pip sees. Agent can still open other apps and send keystrokes to the focused app on another display. When displays change, the app refreshes the shared image and coordinates automatically. All displays includes newly connected screens. Primary follows macOS. Disconnecting a specific selected screen pauses its video until it returns. Click the display label during a session to choose a different one.

### What Pip can inspect

During live sessions, expand the active app row to see the foreground app, exposed apps per display and all running applications. Both modes send MOSS the running application names, including hidden apps, menu bar utilities and background services. Display selection controls video. A window on a display without video can still be queried through macOS. Close sensitive windows and quit apps you do not want in the inventory before starting.

| Desktop query | Information available to MOSS |
| --- | --- |
| `inspect_desktop` | Frontmost app, display layout, cursor position, visibility by display, running and hidden apps, optional named app status |
| `list_apps` | Every application instance reported by NSWorkspace, including process ID, bundle ID, type and visibility |
| `list_windows` | WindowServer list including offscreen windows, titles when available, dimensions and stacking order. |
| `look_closer` | A still from a shared display. Omit arguments for the visible area of the foreground window, use a display number, or provide a point in the full video for a closer crop. |

Try “What’s on each display?”, “Is WeChat running in the background?” or “Bring it forward.” Guide can inspect and explain. Agent can also switch apps. Window coverage is estimated from rectangles and opacity on the current Spaces. Some apps hide their window titles. A running process, a visible window and readable pixels are different signals.

### Troubleshooting

- **Test devices** in Permissions checks local microphone and primary display frames without a MOSS connection. **Test connection** in MOSS opens an empty session without media. These checks can succeed independently.
- A WebSocket handshake rejected with HTTP 429 can indicate a MOSS capacity or quota limit. For `concurrency_limit_exceeded`, end unused live sessions under your account and retry after a slot becomes available. Live sessions automatically retry temporary failures with backoff. A dropped transport attempts to resume with the same session ID, without replaying input. Stop cancels retries.
- The release bundle ID is `com.invokery.desktop`. Ad hoc builds use `com.invokery.desktop.dev` so macOS can distinguish their permissions.

### Customize your companion

Drag Pip to move. Use the gear or right-click, then select Companion. Choose a name, color, size, visibility and animation preference. **Import GLB** loads a self-contained binary glTF 2.0 model up to 16 MiB. Use a trusted, uncompressed asset with embedded textures and no external URLs. Imported models keep their original materials. Animation clips named idle, listening, thinking, speaking or acting are selected when available. The first clip is the fallback. **Restore Pip** deletes the local imported copy and resets appearance.

To add a MOSS-Live voice on one Mac, create `~/Library/Application Support/Invokery/voice.json` with a display name and a compatible voice ID from your MOSS account, for example `{"name":"My voice","id":"your-voice-id"}`. Restart Invokery. Under **Companion → Voice**, choose that voice or **Default** for your next session. The app sends your selected voice ID to MOSS when connecting. It stays out of the app bundle. Invokery checks that MOSS confirms your selection on connection and reconnection. If the selected voice is rejected or MOSS reports a different voice, the session ends with a message. The same voice can still vary in tone across replies.

## Development

To run from source, use a Mac with Node.js 24, npm and Git. In macOS Privacy & Security, a source build runs as Electron with its own permission identity.

```sh
git clone https://github.com/ufcenterxyz/invokery.git
cd invokery
npm ci
npm start
```

### Checks and packaging

```sh
npm test
npm run smoke
./node_modules/.bin/electron scripts/check-media.js
npm run build
```

The media check exercises Chromium’s permission requests with a generated audio source and a hidden test page. The smoke test exercises the hidden Electron UI, Web Audio and VP8 with two generated video tracks, decoded frame checks and synthetic audio. It writes preview captures under `dist/preview`. The build requires the Xcode Command Line Tools and creates an ad hoc signed local application under `dist/`. For a release build, set `INVOKERY_SIGN_IDENTITY` to the Developer ID Application certificate fingerprint. Run `npm run build -- --release`. With an authorized notarytool Keychain profile named by `INVOKERY_NOTARY_PROFILE`, run `node scripts/distribute.js` to create and notarize the DMG, check Gatekeeper and generate a checksum. Release artifacts stay in `dist/release`.

- [MOSS protocol](app/live.js) handles the authenticated session, tool receipts, turn cancellation and tagged packets. [Media](app/media.js) streams 16 kHz microphone audio and VP8 video, plays 48 kHz audio and reports playback progress. [Protocol reference](https://platform.moss.cn/en/docs/reference/moss-live/)
- [Actions](app/actions.js) defines the local policy, validation and interruptible input sequences. [Desktop](app/desktop.js) dispatches actions. [Window actions](app/window-actions.js) checks foreground state, focus and placement. [Display geometry](app/displays.js) maps the video frame to macOS coordinates. Only the main process has access to the key and native driver.
- [Pip](pet/render.mjs) is a procedural Three.js model shared by the desktop and the [website](site/). Run `npm run bundle` before serving the static site. Only the contents of `site/` are published on Cloudflare Pages.

## License

[MIT](LICENSE). Derived from [saadkamal/opensky](https://github.com/saadkamal/opensky). Thanks to Saad Kamal and the Opensky contributors for the desktop and audio foundations. See [NOTICE](NOTICE.md) for attribution.
