// Run after a signed build. Never embed signing credentials in artifacts.
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { version } = require("../package.json");
const identity = process.env.INVOKERY_SIGN_IDENTITY,
  profile = process.env.INVOKERY_NOTARY_PROFILE;
if (!identity || !profile)
  throw Error("Set INVOKERY_SIGN_IDENTITY and INVOKERY_NOTARY_PROFILE.");
const run = (cmd, args) => execFileSync(cmd, args, { stdio: "inherit" });
const release = path.resolve("dist/release");
const source = path.join(release, "Invokery-darwin-" + process.arch);
const app = path.join(source, "Invokery.app");
const name = "Invokery-" + version + "-" + process.arch + ".dmg";
const dmg = path.join(release, name);
run("codesign", [
  "--verify",
  "--deep",
  "--strict",
  "-R=anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.13] exists",
  app,
]);
const staging = fs.mkdtempSync(path.join(release, "image-"));
try {
  run("ditto", [app, path.join(staging, "Invokery.app")]);
  fs.symlinkSync("/Applications", path.join(staging, "Applications"));
  const licenses = path.join(staging, "Licenses");
  fs.mkdirSync(licenses);
  for (const file of ["LICENSE", "LICENSES.chromium.html"])
    fs.copyFileSync(path.join(source, file), path.join(licenses, file));
  for (const file of ["LICENSE", "NOTICE.md", "app/THREE-LICENSE.txt"])
    fs.copyFileSync(
      file,
      path.join(
        licenses,
        file === "LICENSE" ? "Invokery.txt" : path.basename(file),
      ),
    );
  run("hdiutil", [
    "create",
    "-volname",
    "Invokery",
    "-fs",
    "HFS+",
    "-format",
    "UDZO",
    "-srcfolder",
    staging,
    "-ov",
    dmg,
  ]);
} finally {
  fs.rmSync(staging, { recursive: true, force: true });
}
run("codesign", ["--sign", identity, "--timestamp", dmg]);
run("xcrun", [
  "notarytool",
  "submit",
  dmg,
  "--keychain-profile",
  profile,
  "--wait",
]);
for (const product of [dmg, app]) {
  run("xcrun", ["stapler", "staple", product]);
  run("xcrun", ["stapler", "validate", product]);
}
run("spctl", ["--assess", "--type", "execute", "--verbose=2", app]);
run("spctl", [
  "--assess",
  "--type",
  "open",
  "--context",
  "context:primary-signature",
  "--verbose=2",
  dmg,
]);
const sha = createHash("sha256").update(fs.readFileSync(dmg)).digest("hex");
fs.writeFileSync(dmg + ".sha256", sha + "  " + name + "\n");
console.log(sha, name);
