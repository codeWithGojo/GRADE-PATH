// Checks that better-sqlite3 loads. Version 13 ships N-API prebuilds for every
// platform (prebuilds/win32-x64.node etc.), so the same binary works in Node and Electron.
const Database = require("better-sqlite3");
const db = new Database(":memory:");
console.log("better-sqlite3 OK, SQLite " + db.prepare("select sqlite_version() v").get().v);
db.close();
