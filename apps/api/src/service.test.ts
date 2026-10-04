import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const directory = mkdtempSync(join(tmpdir(), "shoppy-test-"));
process.env.DATABASE_PATH = join(directory, "test.sqlite");
const service = await import("./service.js");
const { subscribeToChanges } = await import("./events.js");
const { sqlite } = await import("./db.js");
sqlite.exec("CREATE TABLE IF NOT EXISTS user (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL)");

test("lists are private and only completed items can be archived", () => {
  const list = service.createShoppingList("owner-a", { name: "Groceries" });
  assert.equal(service.listShoppingLists("owner-b").length, 0);
  assert.throws(() => service.getShoppingList("owner-b", list.id), service.NotFoundError);
  const item = service.addShoppingItem("owner-a", list.id, { name: "Milk", category: "Dairy", quantity: "2" });
  assert.throws(() => service.archiveShoppingItem("owner-a", list.id, item.id), service.ConflictError);
  assert.throws(() => service.updateShoppingItem("owner-b", list.id, item.id, { completed: true }), service.NotFoundError);
  service.updateShoppingItem("owner-a", list.id, item.id, { completed: true });
  service.archiveShoppingItem("owner-a", list.id, item.id);
  assert.equal(service.listShoppingItems("owner-a", list.id).length, 0);
  assert.equal(service.listShoppingItems("owner-a", list.id, true)[0]?.category, "Dairy");
  service.restoreShoppingItem("owner-a", list.id, item.id);
  assert.equal(service.listShoppingItems("owner-a", list.id).length, 1);
});

test("clearing archived items preserves active items and enforces ownership", () => {
  const list = service.createShoppingList("owner-a", { name: "Market" });
  const active = service.addShoppingItem("owner-a", list.id, { name: "Apples" });
  const done = service.addShoppingItem("owner-a", list.id, { name: "Bread" });
  service.updateShoppingItem("owner-a", list.id, done.id, { completed: true });
  service.archiveShoppingItem("owner-a", list.id, done.id);
  assert.throws(() => service.deleteArchivedItems("owner-b", list.id), service.NotFoundError);
  assert.deepEqual(service.deleteArchivedItems("owner-a", list.id), { deleted: 1 });
  assert.equal(service.listShoppingItems("owner-a", list.id)[0]?.id, active.id);
  assert.equal(service.listShoppingItems("owner-a", list.id, true).length, 0);
});

test("archiving completed items leaves unfinished items and enforces list access", () => {
  const list = service.createShoppingList("owner-a", { name: "Weekly shop" });
  const done = service.addShoppingItem("owner-a", list.id, { name: "Milk" });
  const open = service.addShoppingItem("owner-a", list.id, { name: "Bread" });
  service.updateShoppingItem("owner-a", list.id, done.id, { completed: true });
  assert.throws(() => service.archiveCompletedItems("owner-b", list.id), service.NotFoundError);
  assert.deepEqual(service.archiveCompletedItems("owner-a", list.id), { archived: 1 });
  assert.deepEqual(service.archiveCompletedItems("owner-a", list.id), { archived: 0 });
  assert.deepEqual(service.listShoppingItems("owner-a", list.id).map((item) => item.id), [open.id]);
  assert.deepEqual(service.listShoppingItems("owner-a", list.id, true).map((item) => item.id), [done.id]);
});

test("an invited person can collaborate, while ownership and removal stay private", () => {
  sqlite.prepare("INSERT INTO user (id, name, email) VALUES (?, ?, ?)").run("owner-a", "Alex", "alex@example.test");
  sqlite.prepare("INSERT INTO user (id, name, email) VALUES (?, ?, ?)").run("other-b", "Sam", "sam@example.test");
  const list = service.createShoppingList("owner-a", { name: "Shared groceries" });
  const invitation = service.inviteToList("owner-a", list.id, { email: " MEMBER@EXAMPLE.TEST " });
  assert.equal(invitation.email, "member@example.test");
  assert.throws(() => service.inviteToList("owner-a", list.id, { email: "member@example.test" }), service.ConflictError);
  assert.equal(service.listShoppingLists("member-c").length, 0);
  sqlite.prepare("INSERT INTO user (id, name, email) VALUES (?, ?, ?)").run("member-c", "Morgan", "member@example.test");
  assert.equal(service.listInvitationsForUser("member-c")[0]?.id, invitation.id);
  assert.throws(() => service.acceptInvitation("other-b", invitation.id), service.NotFoundError);
  assert.equal(service.acceptInvitation("member-c", invitation.id).role, "member");
  assert.equal(service.listShoppingLists("member-c").find((entry) => entry.id === list.id)?.role, "member");
  const item = service.addShoppingItem("member-c", list.id, { name: "Milk" });
  service.updateShoppingItem("member-c", list.id, item.id, { completed: true });
  assert.equal(service.listShoppingItems("owner-a", list.id)[0]?.completedAt !== null, true);
  assert.throws(() => service.renameShoppingList("member-c", list.id, { name: "Taken over" }), service.ForbiddenError);
  assert.throws(() => service.deleteShoppingList("member-c", list.id), service.ForbiddenError);
  assert.throws(() => service.inviteToList("member-c", list.id, { email: "sam@example.test" }), service.ForbiddenError);
  assert.equal(service.listSharing("owner-a", list.id).members[0]?.id, "member-c");
  service.removeMember("owner-a", list.id, "member-c");
  assert.throws(() => service.getShoppingList("member-c", list.id), service.NotFoundError);
  assert.throws(() => service.listShoppingItems("member-c", list.id), service.NotFoundError);
});

test("invitations can be declined or revoked and members can leave", () => {
  const list = service.createShoppingList("owner-a", { name: "Weekend shop" });
  const declined = service.inviteToList("owner-a", list.id, { email: "member@example.test" });
  service.declineInvitation("member-c", declined.id);
  assert.equal(service.listInvitationsForUser("member-c").length, 0);
  const revoked = service.inviteToList("owner-a", list.id, { email: "member@example.test" });
  service.revokeInvitation("owner-a", list.id, revoked.id);
  assert.throws(() => service.acceptInvitation("member-c", revoked.id), service.NotFoundError);
  const accepted = service.inviteToList("owner-a", list.id, { email: "member@example.test" });
  service.acceptInvitation("member-c", accepted.id);
  service.leaveList("member-c", list.id);
  assert.throws(() => service.getShoppingList("member-c", list.id), service.NotFoundError);
  assert.throws(() => service.leaveList("owner-a", list.id), service.ConflictError);
});

test("live changes reach collaborators but stop after access is removed", () => {
  sqlite.prepare("INSERT INTO user (id, name, email) VALUES (?, ?, ?)").run("live-owner", "Owner", "live-owner@example.test");
  sqlite.prepare("INSERT INTO user (id, name, email) VALUES (?, ?, ?)").run("live-member", "Member", "live-member@example.test");
  const ownerEvents: Array<{ listId?: string }> = [];
  const memberEvents: Array<{ listId?: string }> = [];
  const strangerEvents: Array<{ listId?: string }> = [];
  const stopOwner = subscribeToChanges("live-owner", (event) => ownerEvents.push(event));
  const stopMember = subscribeToChanges("live-member", (event) => memberEvents.push(event));
  const stopStranger = subscribeToChanges("live-stranger", (event) => strangerEvents.push(event));
  try {
    const list = service.createShoppingList("live-owner", { name: "Live list" });
    const invitation = service.inviteToList("live-owner", list.id, { email: "live-member@example.test" });
    assert.equal(memberEvents.at(-1)?.listId, list.id);
    service.acceptInvitation("live-member", invitation.id);
    ownerEvents.length = 0;
    memberEvents.length = 0;
    service.addShoppingItem("live-owner", list.id, { name: "Milk" });
    assert.deepEqual(ownerEvents, [{ listId: list.id }]);
    assert.deepEqual(memberEvents, [{ listId: list.id }]);
    assert.deepEqual(strangerEvents, []);
    service.removeMember("live-owner", list.id, "live-member");
    memberEvents.length = 0;
    service.addShoppingItem("live-owner", list.id, { name: "Bread" });
    assert.deepEqual(memberEvents, []);
  } finally {
    stopOwner(); stopMember(); stopStranger();
  }
});

test.after(() => { sqlite.close(); rmSync(directory, { recursive: true, force: true }); });
