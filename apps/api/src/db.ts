import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { index, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

// Better Auth owns this table; the projection lets shopping-list queries show people.
export const users = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
});

export const lists = sqliteTable("shopping_lists", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  name: text("name").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [index("shopping_lists_owner_idx").on(table.ownerId)]);

export const items = sqliteTable("shopping_items", {
  id: text("id").primaryKey(),
  listId: text("list_id").notNull().references(() => lists.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  category: text("category"),
  quantity: text("quantity"),
  completedAt: text("completed_at"),
  archivedAt: text("archived_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [index("shopping_items_list_idx").on(table.listId)]);

export const listMembers = sqliteTable("shopping_list_members", {
  listId: text("list_id").notNull().references(() => lists.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  joinedAt: text("joined_at").notNull(),
}, (table) => [primaryKey({ columns: [table.listId, table.userId] }), index("shopping_list_members_user_idx").on(table.userId)]);

export const listInvitations = sqliteTable("shopping_list_invitations", {
  id: text("id").primaryKey(),
  listId: text("list_id").notNull().references(() => lists.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  invitedBy: text("invited_by").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("shopping_list_invitations_list_email_idx").on(table.listId, table.email), index("shopping_list_invitations_email_idx").on(table.email)]);

const databasePath = resolve(process.env.DATABASE_PATH ?? "./data/shoppy.sqlite");
mkdirSync(dirname(databasePath), { recursive: true });
export const sqlite = new Database(databasePath);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS shopping_lists (
    id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, name TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS shopping_lists_owner_idx ON shopping_lists(owner_id);
  CREATE TABLE IF NOT EXISTS shopping_items (
    id TEXT PRIMARY KEY, list_id TEXT NOT NULL REFERENCES shopping_lists(id) ON DELETE CASCADE,
    name TEXT NOT NULL, category TEXT, quantity TEXT, completed_at TEXT, archived_at TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS shopping_items_list_idx ON shopping_items(list_id);
  CREATE TABLE IF NOT EXISTS shopping_list_members (
    list_id TEXT NOT NULL REFERENCES shopping_lists(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL, joined_at TEXT NOT NULL,
    PRIMARY KEY (list_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS shopping_list_members_user_idx ON shopping_list_members(user_id);
  CREATE TABLE IF NOT EXISTS shopping_list_invitations (
    id TEXT PRIMARY KEY, list_id TEXT NOT NULL REFERENCES shopping_lists(id) ON DELETE CASCADE,
    email TEXT NOT NULL, invited_by TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS shopping_list_invitations_list_email_idx ON shopping_list_invitations(list_id, email);
  CREATE INDEX IF NOT EXISTS shopping_list_invitations_email_idx ON shopping_list_invitations(email);
`);
export const db = drizzle(sqlite);
