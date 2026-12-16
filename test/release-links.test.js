const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { repository, version } = require("../package.json");

const releases = repository.url.replace(/\.git$/, "") + "/releases";
const dmg = `${releases}/download/v${version}/Invokery-${version}-arm64.dmg`;
const tag = `${releases}/tag/v${version}`;

for (const file of ["README.md", "site/index.html"]) {
  test(`${file} links to the packaged Mac version`, () => {
    const source = readFileSync(join(__dirname, "..", file), "utf8");
    const links =
      source.match(
        /https:\/\/github\.com\/[^\s")]+\/releases\/(?:tag|download)\/[^\s")]+/g,
      ) || [];
    assert.ok(links.includes(dmg));
    assert.ok(links.includes(tag));
    for (const link of links) assert.ok(link === tag || link === dmg, link);
    if (file === "site/index.html") {
      assert.equal(links.filter((link) => link === dmg).length, 2);
      const labels = source
        .replace(/<[^>]+>/g, " ")
        .match(/\bv\d+\.\d+\.\d+\b/g);
      assert.deepEqual(labels, [`v${version}`, `v${version}`]);
    }
  });
}
