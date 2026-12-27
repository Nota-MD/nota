/** AUR templates and the lockfile must work with strict npm registries. */

import { readFileSync } from "node:fs";

let passed = 0;
let failed = 0;

function testCase(name: string, body: () => void): void {
  try {
    body();
    passed += 1;
    console.log(`  PASS ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`  FAIL ${name}`);
    console.log(`       ${error instanceof Error ? error.message : String(error)}`);
  }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const read = (path: string) => readFileSync(path, "utf8");

console.log("\n[AUR packaging]");

testCase("the lockfile resolves packages from the official npm registry", () => {
  const lock = JSON.parse(read("package-lock.json")) as {
    packages?: Record<string, { resolved?: unknown }>;
  };
  const remote = Object.values(lock.packages ?? {})
    .map((entry) => entry.resolved)
    .filter((value): value is string => typeof value === "string" && /^https?:/.test(value));
  assert(remote.length > 0, "the lockfile has no remote package URLs");
  const hosts = new Set(remote.map((value) => new URL(value).host));
  assert(
    hosts.size === 1 && hosts.has("registry.npmjs.org"),
    `unexpected package hosts: ${[...hosts].sort().join(", ")}`,
  );
  const workflow = read(".github/workflows/release.yml");
  assert(
    workflow.includes("npm ci --no-audit --no-fund") &&
      !workflow.includes("npm install --no-audit --no-fund"),
    "release builds do not install deterministically from the lockfile",
  );
});

testCase("nota-md source builds pin and link the kulangsu core", () => {
  const pkgbuild = read("packaging/aur/nota-md/PKGBUILD.in");
  assert(
    pkgbuild.includes("kulangsu-${pkgver}.tar.gz::https://github.com/Nota-MD/kulangsu/archive/@KULANGSU_REV@.tar.gz"),
    "the source package does not download the pinned core archive",
  );
  assert(
    pkgbuild.includes("'@KULANGSU_SHA256@'"),
    "the core archive checksum is not verified",
  );
  assert(
    pkgbuild.includes('ln -s "kulangsu-@KULANGSU_REV@" ../kulangsu') &&
      pkgbuild.includes('../kulangsu/node_modules'),
    "the source build does not place the core beside Nota with shared node_modules",
  );
  const script = read("tools/prepare-aur-release.mjs");
  assert(
    script.includes("kulangsu.rev") &&
      script.includes("KULANGSU_REV") &&
      script.includes("KULANGSU_SHA256"),
    "AUR preparation does not read and hash the pinned core revision",
  );
  const rev = read("kulangsu.rev").trim();
  assert(/^[0-9a-f]{40}$/.test(rev), "kulangsu.rev is not a full commit id");
});

for (const packageName of ["nota-md", "nota-md-bin"]) {
  testCase(`${packageName} finds the Debian payload extension dynamically`, () => {
    const pkgbuild = read(`packaging/aur/${packageName}/PKGBUILD.in`);
    assert(
      !pkgbuild.includes("data.tar.gz"),
      "the PKGBUILD still hardcodes data.tar.gz",
    );
    assert(
      pkgbuild.includes("bsdtar -tf") &&
        pkgbuild.includes("/^data\\.tar\\./") &&
        pkgbuild.includes("found = 1") &&
        pkgbuild.includes("exit !found"),
      "the PKGBUILD does not inspect the .deb for data.tar.*",
    );
    assert(
      pkgbuild.includes('"$data_tar"') &&
        pkgbuild.includes('"${srcdir}/${data_tar}"'),
      "the detected payload name is not used for both extraction steps",
    );
  });
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
