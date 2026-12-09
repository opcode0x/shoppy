import { randomUUID } from "node:crypto";
import { db } from "./db.js";

type Kind = "invitation" | "added" | "removed";
const tokenPattern = /^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]+\]$/;
const now = () => new Date().toISOString();

export async function registerPushToken(userId: string, token: string) {
  if (!tokenPattern.test(token)) throw new Error("Invalid Expo push token");
  await db.insertInto("push_tokens").values({ token, user_id: userId, created_at: now() })
    .onConflict((oc) => oc.column("token").doUpdateSet({ user_id: userId, created_at: now() })).execute();
}
export async function unregisterPushToken(userId: string, token: string) {
  await db.deleteFrom("push_tokens").where("user_id", "=", userId).where("token", "=", token).execute();
}

export async function queuePush(userIds: string[], actorId: string, listId: string, kind: Kind, count = 1) {
  const recipients = [...new Set(userIds)].filter((id) => id !== actorId);
  if (!recipients.length) return;
  const [list, actor] = await Promise.all([
    db.selectFrom("shopping_lists").select("name").where("id", "=", listId).executeTakeFirst(),
    db.selectFrom("user").select("name").where("id", "=", actorId).executeTakeFirst(),
  ]);
  if (!list || !actor) return;
  const created = now();
  for (const userId of recipients) {
    const hasToken = await db.selectFrom("push_tokens").select("token").where("user_id", "=", userId).executeTakeFirst();
    if (!hasToken) continue;
    if (kind !== "invitation") {
      const pending = await db.selectFrom("push_queue").selectAll().where("user_id", "=", userId).where("list_id", "=", listId).where("kind", "=", kind).executeTakeFirst();
      if (pending) {
        await db.updateTable("push_queue").set({ item_count: pending.item_count + count, actor_name: actor.name, list_name: list.name }).where("id", "=", pending.id).execute();
        continue;
      }
    }
    await db.insertInto("push_queue").values({ id: randomUUID(), user_id: userId, list_id: listId, kind, item_count: count,
      actor_name: actor.name, list_name: list.name, created_at: created,
      due_at: new Date(Date.now() + (kind === "invitation" ? 0 : 15 * 60_000)).toISOString() }).execute();
  }
}

type Ticket = { status: "ok" | "error"; id?: string; details?: { error?: string } };
async function postExpo<T>(path: string, body: object): Promise<T> {
  const response = await fetch(`https://exp.host/--/api/v2/push/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Expo push ${path} returned ${response.status}`);
  return response.json() as Promise<T>;
}
const message = (row: { kind: string; actor_name: string; item_count: number; list_name: string }) => {
  if (row.kind === "invitation") return { title: "Shopping list invitation", body: `${row.actor_name} invited you to ${row.list_name}` };
  const action = row.kind === "added" ? "added" : "removed";
  return { title: row.list_name, body: `${row.actor_name} ${action} ${row.item_count} ${row.item_count === 1 ? "item" : "items"}` };
};
let busy = false;
export async function processPushQueue() {
  if (busy) return;
  busy = true;
  try {
    const rows = await db.selectFrom("push_queue").selectAll().where("due_at", "<=", now()).orderBy("due_at").limit(25).execute();
    for (const row of rows) {
      const list = await db.selectFrom("shopping_lists").select("owner_id").where("id", "=", row.list_id).executeTakeFirst();
      const member = await db.selectFrom("shopping_list_members").select("user_id").where("list_id", "=", row.list_id).where("user_id", "=", row.user_id).executeTakeFirst();
      const recipient = row.kind === "invitation" ? await db.selectFrom("user").select("email").where("id", "=", row.user_id).executeTakeFirst() : null;
      const invitation = recipient ? await db.selectFrom("shopping_list_invitations").select("id")
        .where("list_id", "=", row.list_id).where("email", "=", recipient.email.toLowerCase()).executeTakeFirst() : null;
      if (!list || (row.kind === "invitation" ? !invitation : list.owner_id !== row.user_id && !member)) {
        await db.deleteFrom("push_queue").where("id", "=", row.id).execute();
        continue;
      }
      if (row.kind !== "invitation") {
        const throttle = await db.selectFrom("push_throttle").select("sent_at").where("user_id", "=", row.user_id).where("list_id", "=", row.list_id).executeTakeFirst();
        if (throttle && Date.now() - Date.parse(throttle.sent_at) < 60 * 60_000) {
          await db.updateTable("push_queue").set({ due_at: new Date(Date.parse(throttle.sent_at) + 60 * 60_000).toISOString() }).where("id", "=", row.id).execute();
          continue;
        }
      }
      const tokens = await db.selectFrom("push_tokens").select("token").where("user_id", "=", row.user_id).execute();
      if (!tokens.length) { await db.deleteFrom("push_queue").where("id", "=", row.id).execute(); continue; }
      try {
        const payload = tokens.map(({ token }) => ({ to: token, sound: "default", ...message(row), data: { listId: row.list_id, kind: row.kind }, channelId: "shopping" }));
        const result = await postExpo<{ data: Ticket[] }>("send", payload);
        if (!Array.isArray(result.data) || result.data.length !== tokens.length) throw new Error("Invalid Expo push ticket response");
        for (let index = 0; index < tokens.length; index++) {
          const ticket = result.data[index];
          if (ticket.status === "ok" && ticket.id) await db.insertInto("push_receipts").values({ id: ticket.id, token: tokens[index].token, created_at: now() }).execute();
          if (ticket.details?.error === "DeviceNotRegistered") await db.deleteFrom("push_tokens").where("token", "=", tokens[index].token).execute();
        }
        await db.deleteFrom("push_queue").where("id", "=", row.id).execute();
        if (row.kind !== "invitation") await db.insertInto("push_throttle").values({ user_id: row.user_id, list_id: row.list_id, sent_at: now() })
          .onConflict((oc) => oc.columns(["user_id", "list_id"]).doUpdateSet({ sent_at: now() })).execute();
      } catch (error) {
        console.error("Push delivery failed", error);
        await db.updateTable("push_queue").set({ due_at: new Date(Date.now() + 60_000).toISOString() }).where("id", "=", row.id).execute();
      }
    }
    const receipts = await db.selectFrom("push_receipts").selectAll().where("created_at", "<=", new Date(Date.now() - 15 * 60_000).toISOString()).limit(100).execute();
    if (receipts.length) {
      try {
        const result = await postExpo<{ data: Record<string, { status: string; details?: { error?: string } }> }>("getReceipts", { ids: receipts.map((receipt) => receipt.id) });
        for (const receipt of receipts) {
          if (result.data?.[receipt.id]?.details?.error === "DeviceNotRegistered") await db.deleteFrom("push_tokens").where("token", "=", receipt.token).execute();
          if (result.data?.[receipt.id] || Date.now() - Date.parse(receipt.created_at) > 23 * 60 * 60_000) await db.deleteFrom("push_receipts").where("id", "=", receipt.id).execute();
        }
      } catch (error) { console.error("Push receipt check failed", error); }
    }
  } finally { busy = false; }
}
export function startPushWorker() {
  const timer = setInterval(() => { void processPushQueue().catch((error) => console.error("Push worker failed", error)); }, 10_000);
  (timer as unknown as { unref?: () => void }).unref?.();
  void processPushQueue().catch((error) => console.error("Push worker failed", error));
}
