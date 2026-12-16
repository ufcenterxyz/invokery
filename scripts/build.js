const { execFileSync: run } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
async function build() {
  if (process.platform !== "darwin")
    throw Error("Build this preview on a Mac.");
  const { packager } = await import("@electron/packager");
  const release = process.argv.includes("--release");
  const identity = process.env.INVOKERY_SIGN_IDENTITY;
  if (release && !identity)
    throw Error(
      "Set INVOKERY_SIGN_IDENTITY to the Developer ID Application certificate fingerprint.",
    );
  const out = path.resolve("dist", release ? "release" : ".");
  const icon = path.join(out, "Invokery.icns");
  const folder = path.join(out, "Invokery.iconset");
  fs.mkdirSync(folder, { recursive: true });
  run("swift", ["scripts/icon.swift", folder], { stdio: "inherit" });
  run("iconutil", ["-c", "icns", "-o", icon, folder]);
  const [dir] = await packager({
    name: "Invokery",
    dir: process.cwd(),
    out,
    icon,
    platform: "darwin",
    arch: process.arch,
    appBundleId: release ? "com.invokery.desktop" : "com.invokery.desktop.dev",
    appCategoryType: "public.app-category.productivity",
    extendInfo: {
      NSMicrophoneUsageDescription:
        "Invokery sends microphone audio to MOSS during a live session.",
      NSScreenCaptureUsageDescription:
        "Invokery shares the displays you select with MOSS during a live session.",
    },
    ignore: [
      /^\/(?!node_modules(?:\/|$)|app(?:\/|$)|package\.json$|LICENSE$|NOTICE\.md$|README\.md$)/,
    ],
    overwrite: true,
    asar: { unpack: "**/*.node" },
    osxSign: false,
  });
  const bundle = path.join(dir, "Invokery.app");
  const {
    flipFuses,
    FuseVersion,
    FuseV1Options: F,
  } = await import("@electron/fuses");
  await flipFuses(bundle, {
    version: FuseVersion.V1,
    [F.RunAsNode]: false,
    [F.EnableNodeOptionsEnvironmentVariable]: false,
    [F.EnableNodeCliInspectArguments]: false,
    [F.EnableEmbeddedAsarIntegrityValidation]: true,
    [F.OnlyLoadAppFromAsar]: true,
  });
  if (release) {
    const { sign } = await import("@electron/osx-sign");
    await sign({
      app: bundle,
      identity,
      platform: "darwin",
      // Locale packs contain data, sealed by their containing framework.
      ignore: (file) => file.endsWith(".pak"),
      preAutoEntitlements: false,
      preEmbedProvisioningProfile: false,
      optionsForFile(file) {
        const entitlements = ["com.apple.security.cs.allow-jit"];
        if (file === bundle || file.endsWith(" Helper.app"))
          entitlements.push("com.apple.security.device.audio-input");
        return { entitlements, hardenedRuntime: true };
      },
    });
  } else
    run("codesign", ["--force", "--deep", "--sign", "-", bundle], {
      stdio: "inherit",
    });
  run("codesign", ["--verify", "--deep", "--strict", bundle]);
  console.log(release ? "Signed build:" : "Local development build:", bundle);
}
build().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
