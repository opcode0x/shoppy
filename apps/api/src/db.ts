import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { Kysely, PostgresDialect, SqliteDialect, sql } from "kysely";
import { Pool } from "pg";
import type { ShoppingListIcon } from "@shoppy/shared";

type UserRow = { id: string; name: string; email: string };
type ListRow = { id: string; owner_id: string; name: string; icon: ShoppingListIcon | null; created_at: string; updated_at: string };
type ItemRow = { id: string; list_id: string; name: string; category: string | null; description: string | null; quantity: string | null; product_url: string | null; completed_at: string | null; archived_at: string | null; created_at: string; updated_at: string };
type MemberRow = { list_id: string; user_id: string; joined_at: string };
type InvitationRow = { id: string; list_id: string; email: string; invited_by: string; created_at: string };
type ShareLinkRow = { list_id: string; token: string; created_at: string };
type PushTokenRow = { token: string; user_id: string; created_at: string };
type PushQueueRow = { id: string; user_id: string; list_id: string; kind: string; item_count: number; actor_name: string; list_name: string; due_at: string; created_at: string };
type PushReceiptRow = { id: string; token: string; created_at: string };
type PushThrottleRow = { user_id: string; list_id: string; sent_at: string };

export type ShoppingDatabase = {
  user: UserRow;
  shopping_lists: ListRow;
  shopping_items: ItemRow;
  shopping_list_members: MemberRow;
  shopping_list_invitations: InvitationRow;
  shopping_list_share_links: ShareLinkRow;
  push_tokens: PushTokenRow;
  push_queue: PushQueueRow;
  push_receipts: PushReceiptRow;
  push_throttle: PushThrottleRow;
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
    name TEXT NOT NULL, category TEXT, description TEXT, quantity TEXT, product_url TEXT, completed_at TEXT, archived_at TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )`.execute(db);
  if (postgres) {
    const columns = await sql<{ column_name: string }>`SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'shopping_items'`.execute(db);
    if (!columns.rows.some((column) => column.column_name === "description")) await sql`ALTER TABLE shopping_items RENAME COLUMN quantity TO description`.execute(db);
    await sql`ALTER TABLE shopping_items ADD COLUMN IF NOT EXISTS quantity TEXT`.execute(db);
    await sql`ALTER TABLE shopping_items ADD COLUMN IF NOT EXISTS product_url TEXT`.execute(db);
  } else {
    const columns = sqlite!.pragma("table_info(shopping_items)") as Array<{ name: string }>;
    if (!columns.some((column) => column.name === "description")) {
      sqlite!.exec("ALTER TABLE shopping_items RENAME COLUMN quantity TO description");
      sqlite!.exec("ALTER TABLE shopping_items ADD COLUMN quantity TEXT");
    }
    if (!columns.some((column) => column.name === "product_url")) sqlite!.exec("ALTER TABLE shopping_items ADD COLUMN product_url TEXT");
  }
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
  await sql`CREATE TABLE IF NOT EXISTS push_tokens (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL)`.execute(db);
  await sql`CREATE INDEX IF NOT EXISTS push_tokens_user_idx ON push_tokens(user_id)`.execute(db);
  await sql`CREATE TABLE IF NOT EXISTS push_queue (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, list_id TEXT NOT NULL, kind TEXT NOT NULL, item_count INTEGER NOT NULL, actor_name TEXT NOT NULL, list_name TEXT NOT NULL, due_at TEXT NOT NULL, created_at TEXT NOT NULL)`.execute(db);
  await sql`CREATE INDEX IF NOT EXISTS push_queue_due_idx ON push_queue(due_at)`.execute(db);
  await sql`CREATE TABLE IF NOT EXISTS push_receipts (id TEXT PRIMARY KEY, token TEXT NOT NULL, created_at TEXT NOT NULL)`.execute(db);
  await sql`CREATE TABLE IF NOT EXISTS push_throttle (user_id TEXT NOT NULL, list_id TEXT NOT NULL, sent_at TEXT NOT NULL, PRIMARY KEY (user_id, list_id))`.execute(db);
}
