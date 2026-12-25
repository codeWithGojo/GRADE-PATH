// Packages GradePath Student from this folder: electron-builder --config student/builder.cjs
// It shares School Box's version and release, so one tag publishes both. Its update file is student.yml, not latest.yml.
const { build, version } = require("../package.json");
module.exports = {
  appId: "ng.gradepath.student",
  productName: "GradePath Student",
  artifactName: "GradePath-Student-Setup-${version}.${ext}",
  directories: { output: "dist-student" },
  extraMetadata: { name: "gradepath-student", productName: "GradePath Student", description: "GradePath Student: notes, practice and mocks with no internet", main: "student/main.mjs", version },
  /* Only what the student app loads: no exam server, database or staff pages. */
  files: [
    "package.json", "student/**", "!student/builder.cjs", "shared/**", "!shared/school/**",
    "src/brand-rules.js", "src/offline-helper.js", "src/shared.js", "src/updates.js", "public/brand.js", "public/study/box-study.css",
    "node_modules/**", "!node_modules/{better-sqlite3,drizzle-orm,@electric-sql,pg,pg-*,pgpass,postgres-*,express,read-excel-file,qrcode,ulid}/**", "!**/*.test.js"
  ],
  win: { ...build.win, target: [{ target: "nsis", arch: ["x64"] }] },
  nsis: { oneClick: true, perMachine: false, createDesktopShortcut: true, createStartMenuShortcut: true, shortcutName: "GradePath Student" },
  npmRebuild: false,
  publish: [{ ...build.publish[0], channel: "student" }]
};
