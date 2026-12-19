"use client";

import { useEffect, useState } from "react";
import { copy } from "@/copy";
import { Button } from "@/components/ui";

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

type State = "unknown" | "unsupported" | "denied" | "off" | "on";

export function PushToggle({ publicKey }: { publicKey: string | null }) {
  const [state, setState] = useState<State>("unknown");
  useEffect(() => {
    const check = async (): Promise<State> => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || typeof Notification === "undefined") return "unsupported";
      if (Notification.permission === "denied") return "denied";
      const reg = await navigator.serviceWorker.ready;
      return (await reg.pushManager.getSubscription()) ? "on" : "off";
    };
    check()
      .then(setState)
      .catch(() => setState("unsupported"));
  }, []);

  if (!publicKey) return <p className="whitespace-pre-line text-small text-muted">{copy.agent.pushNotConnected}</p>;
  if (state === "unsupported") return <p className="whitespace-pre-line text-small text-muted">{copy.agent.pushUnsupported}</p>;
  if (state === "denied") return <p className="text-small text-muted">{copy.agent.pushDenied}</p>;
  if (state === "on") return <p className="text-small text-text">{copy.agent.pushEnabled}</p>;

  const enable = async () => {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") {
      setState(perm === "denied" ? "denied" : "off");
      return;
    }
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
    const res = await fetch("/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
    setState(res.ok ? "on" : "off");
  };
  return (
    <Button disabled={state === "unknown"} onClick={() => void enable()}>
      {copy.agent.pushEnable}
    </Button>
  );
}
