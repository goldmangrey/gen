import { DatabaseSync } from "node:sqlite";
import { DB_PATH, ensureDataDirs } from "../utils/paths.js";
import { initSchema } from "./schema.js";

ensureDataDirs();

const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

initSchema(db);

export { db };
