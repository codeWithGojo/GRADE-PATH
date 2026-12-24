// Packages GradePath Super Admin from this folder: npm run dist:superadmin. It is for GradePath's team, so it is never put on the public
// releases page (publish: null). It needs no updates of its own: what it shows is the live website.
const { build, version } = require("../package.json");
module.exports = {
  appId: "ng.gradepath.superadmin",
  productName: "GradePath Super Admin",
  artifactName: "GradePath-Super-Admin-Setup-${version}.${ext}",
  directories: { output: "dist-superadmin" },
  extraMetadata: { name: "gradepath-super-admin", productName: "GradePath Super Admin", description: "GradePath Super Admin for the GradePath team", main: "superadmin/main.mjs", version, dependencies: {} },
  files: ["package.json", "superadmin/main.mjs", "desktop/online-window.js", "desktop/offline.*", "public/theme.css", "!node_modules/**"],
  win: { ...build.win, target: [{ target: "nsis", arch: ["x64"] }] },
  nsis: { oneClick: true, perMachine: false, createDesktopShortcut: true, createStartMenuShortcut: true, shortcutName: "GradePath Super Admin" },
  npmRebuild: false,
  publish: null
};
