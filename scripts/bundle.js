const fs = require("node:fs");
require("esbuild").buildSync({
  entryPoints: ["pet/render.mjs"],
  outfile: "app/companion.js",
  bundle: true,
  minify: true,
  platform: "browser",
  target: "es2022",
  legalComments: "inline",
  banner: { js: "/*! Includes Three.js, MIT. See THREE-LICENSE.txt */" },
});
fs.copyFileSync("app/companion.js", "site/companion.js");
fs.copyFileSync("node_modules/three/LICENSE", "app/THREE-LICENSE.txt");
fs.copyFileSync("node_modules/three/LICENSE", "site/THREE-LICENSE.txt");
