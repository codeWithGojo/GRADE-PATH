// Use Drizzle's supported native driver. electron-rebuild compiles the addon
// for the app's Electron ABI, and electron-builder unpacks its .node binary.
export { drizzle } from "drizzle-orm/better-sqlite3";
