import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DB_PATH } from "../config.js";
import { SCHEMA_SQL } from "./schema.js";

export type DB = DatabaseSync;

let singleton: DB | null = null;

/** Abre (o reutiliza) la base de datos y aplica el esquema. */
export function openDatabase(dbPath: string = DB_PATH): DB {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(SCHEMA_SQL);
  return db;
}

export function getDatabase(): DB {
  if (!singleton) singleton = openDatabase();
  return singleton;
}

/** Helper: inserta y devuelve el id. */
export function insert(db: DB, sql: string, ...params: unknown[]): number {
  const stmt = db.prepare(sql);
  const res = stmt.run(...(params as never[]));
  return Number(res.lastInsertRowid);
}

export function run(db: DB, sql: string, ...params: unknown[]): { changes: number } {
  const stmt = db.prepare(sql);
  const res = stmt.run(...(params as never[]));
  return { changes: Number(res.changes) };
}

export function get<T = Record<string, unknown>>(db: DB, sql: string, ...params: unknown[]): T | undefined {
  const stmt = db.prepare(sql);
  return stmt.get(...(params as never[])) as T | undefined;
}

export function all<T = Record<string, unknown>>(db: DB, sql: string, ...params: unknown[]): T[] {
  const stmt = db.prepare(sql);
  return stmt.all(...(params as never[])) as T[];
}