import { generateVAPIDKeys } from "web-push";
import { describe, expect, it } from "vitest";
import { livePush } from "@/integrations/push";

describe("live push sender", () => {
  it("starts with real VAPID keys", () => {
    const keys = generateVAPIDKeys();
    const sender = livePush(keys.publicKey, keys.privateKey, "mailto:owner@example.com");
    expect(sender.kind).toBe("live");
  });
});
