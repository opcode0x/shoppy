import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { Kysely, PostgresDialect, SqliteDialect, sql } from "kysely";
import { Pool } from "pg";
import type { ShoppingListIcon } from "@shoppy/shared";

type UserRow = { id: string; name: string; email: string };
type ListRow = { id: string; owner_id: string; name: string; icon: ShoppingListIcon | null; created_at: string; updated_at: string };
type ItemRow = { id: string; list_id: string; name: string; category: string | null; quantity: string | null; completed_at: string | null; archived_at: string | null; created_at: string; updated_at: string };
type MemberRow = { list_id: string; user_id: string; joined_at: string };
type InvitationRow = { id: string; list_id: string; email: string; invited_by: string; created_at: string };
type ShareLinkRow = { list_id: string; token: string; created_at: string };

export type ShoppingDatabase = {
  user: UserRow;
  shopping_lists: ListRow;
  shopping_items: ItemRow;
  shopping_list_members: MemberRow;
  shopping_list_invitations: InvitationRow;
  shopping_list_share_links: ShareLinkRow;
};

const connectionString = process.env.DATABASE_URL?.trim();
export const postgres = connectionString ? new Pool({ connectionString }) : null;
const databasePath = resolve(process.env.DATABASE_PATH ?? "./data/shoppy.sqlite");
if (!postgres) mkdirSync(dirname(databasePath), { recursive: true });
export const sqlite = postgres ? null : new Database(databasePath);
if (sqlite) {
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
}

export const db = new Kysely<ShoppingDatabase>({ dialect: postgres
  ? new PostgresDialect({ pool: postgres })
  : new SqliteDialect({ database: sqlite! }) });

export async function prepareDatabase() {
  await sql`CREATE TABLE IF NOT EXISTS shopping_lists (
    id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, name TEXT NOT NULL, icon TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )`.execute(db);
  if (postgres) {
    await sql`ALTER TABLE shopping_lists ADD COLUMN IF NOT EXISTS icon TEXT`.execute(db);
  } else {
    const columns = sqlite!.pragma("table_info(shopping_lists)") as Array<{ name: string }>;
    if (!columns.some((column) => column.name === "icon")) sqlite!.exec("ALTER TABLE shopping_lists ADD COLUMN icon TEXT");
  }
  await sql`CREATE INDEX IF NOT EXISTS shopping_lists_owner_idx ON shopping_lists(owner_id)`.execute(db);
  await sql`CREATE TABLE IF NOT EXISTS shopping_items (
    id TEXT PRIMARY KEY, list_id TEXT NOT NULL REFERENCES shopping_lists(id) ON DELETE CASCADE,
    name TEXT NOT NULL, category TEXT, quantity TEXT, completed_at TEXT, archived_at TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )`.execute(db);
  await sql`CREATE INDEX IF NOT EXISTS shopping_items_list_idx ON shopping_items(list_id)`.execute(db);
  await sql`CREATE TABLE IF NOT EXISTS shopping_list_members (
    list_id TEXT NOT NULL REFERENCES shopping_lists(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL, joined_at TEXT NOT NULL,
    PRIMARY KEY (list_id, user_id)
  )`.execute(db);
  await sql`CREATE INDEX IF NOT EXISTS shopping_list_members_user_idx ON shopping_list_members(user_id)`.execute(db);
  await sql`CREATE TABLE IF NOT EXISTS shopping_list_invitations (
    id TEXT PRIMARY KEY, list_id TEXT NOT NULL REFERENCES shopping_lists(id) ON DELETE CASCADE,
    email TEXT NOT NULL, invited_by TEXT NOT NULL, created_at TEXT NOT NULL
  )`.execute(db);
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS shopping_list_invitations_list_email_idx ON shopping_list_invitations(list_id, email)`.execute(db);
  await sql`CREATE INDEX IF NOT EXISTS shopping_list_invitations_email_idx ON shopping_list_invitations(email)`.execute(db);
  await sql`CREATE TABLE IF NOT EXISTS shopping_list_share_links (
    list_id TEXT PRIMARY KEY REFERENCES shopping_lists(id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL
  )`.execute(db);
}
