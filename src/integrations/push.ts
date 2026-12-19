import { sendNotification, setVapidDetails } from "web-push";
import { eq } from "drizzle-orm";
import type { Db } from "@/server/db";
import { pushSubscriptions } from "@/server/db/schema";

export interface PushSender {
  readonly kind: "live" | "fake";
  send(db: Db, payload: { title: string; body: string; url: string; tag: string }): Promise<number>;
}

export function livePush(publicKey: string, privateKey: string, subject: string): PushSender {
  setVapidDetails(subject, publicKey, privateKey);
  return {
    kind: "live",
    async send(db, payload) {
      const subs = db.select().from(pushSubscriptions).all();
      let delivered = 0;
      for (const s of subs) {
        try {
          await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600 });
          delivered += 1;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          // Gone or not found: the browser dropped the subscription.
          if (status === 404 || status === 410) db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id)).run();
        }
      }
      return delivered;
    },
  };
}

export function fakePush(): PushSender {
  const sent: Array<{ title: string }> = [];
  return {
    kind: "fake",
    async send(_db, payload) {
      sent.push(payload);
      return 0;
    },
  };
}
