"use client";

import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { setTimezoneAction } from "@/app/(app)/calendar/actions";
import { copy } from "@/copy";
import { Button, Input } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { zoneCity } from "@/domain/calendarView";
import { Sheet } from "./EventSheet";

const noop = () => () => {};

/** The zone the phone or computer is set to. Null while rendering on the server. */
export function usePhoneZone(): string | null {
  return useSyncExternalStore(
    noop,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || null,
    () => null,
  );
}

function useSetZone() {
  const toast = useToast();
  const [pending, start] = useTransition();
  const set = (tz: string, after?: () => void) =>
    start(async () => {
      const r = await setTimezoneAction(tz).catch(() => ({ ok: false }));
      if (r.ok) {
        toast({ message: copy.calendar.zoneSaved(zoneCity(tz)) });
        after?.();
      } else toast({ message: copy.calendar.zoneFailed, tone: "alert" });
    });
  return { set, pending };
}

/** The zone in use, as a button that opens the picker. */
export function ZonePicker({ tz }: { tz: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const phone = usePhoneZone();
  const { set, pending } = useSetZone();
  const zones = useMemo(() => {
    if (!open) return [];
    const all = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
    // The zone in use comes first, so it is easy to see what is set.
    return [tz, ...all.filter((z) => z !== tz)];
  }, [open, tz]);
  const q = query.trim().toLowerCase().replace(/\s+/g, " ");
  const matches = q ? zones.filter((z) => z.toLowerCase().replace(/_/g, " ").includes(q)) : zones;
  const pick = (z: string) => set(z, () => setOpen(false));
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={copy.calendar.zoneButtonLabel(zoneCity(tz))}
        className="label inline-flex min-h-11 items-center gap-2 border-b border-[var(--cal-2)] text-[var(--cal-1)] hover:text-text"
      >
        {copy.calendar.zoneButton(zoneCity(tz))}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={copy.calendar.zoneTitle}>
        <h3 className="text-heading font-bold">{copy.calendar.zoneTitle}</h3>
        <p className="text-small text-muted">{copy.calendar.zoneIntro}</p>
        {phone && phone !== tz && (
          <Button variant="primary" disabled={pending} onClick={() => pick(phone)}>
            {copy.calendar.usePhone(zoneCity(phone))}
          </Button>
        )}
        <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
          // A search box eats the first Escape to clear itself. Here Escape closes the picker, as everywhere else.
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              setOpen(false);
            }
          }}
          placeholder={copy.calendar.zoneSearch} aria-label={copy.calendar.zoneSearch} autoComplete="off" />
        <ul className="-mx-4 max-h-[45svh] overflow-y-auto border-t border-line">
          {matches.length === 0 && <li className="px-4 py-3 text-small text-muted">{copy.calendar.zoneNone}</li>}
          {matches.map((z) => (
            <li key={z}>
              <button
                type="button"
                disabled={pending}
                aria-current={z === tz ? "true" : undefined}
                onClick={() => (z === tz ? setOpen(false) : pick(z))}
                className="flex min-h-11 w-full items-center justify-between gap-3 border-b border-line px-4 text-left text-body hover:bg-[var(--cal-4)] aria-[current=true]:text-[var(--cal-now)]"
              >
                <span className="break-all">{z.replace(/_/g, " ")}</span>
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}

const keptKey = (phone: string, app: string) => `pp-zone-kept:${phone}:${app}`;
const keptListeners = new Set<() => void>();

/** Offers to switch when the phone's zone differs from the app's. Keeping it is remembered on this device. */
export function ZoneBanner({ tz }: { tz: string }) {
  const phone = usePhoneZone();
  const key = phone ? keptKey(phone, tz) : null;
  const kept = useSyncExternalStore(
    (cb) => {
      keptListeners.add(cb);
      return () => keptListeners.delete(cb);
    },
    () => (key ? localStorage.getItem(key) === "1" : true),
    () => true,
  );
  const { set, pending } = useSetZone();
  if (!phone || !key || phone === tz || kept) return null;
  const keep = () => {
    localStorage.setItem(key, "1");
    keptListeners.forEach((l) => l());
  };
  return (
    <div role="status" className="flex flex-col gap-3 rounded-field border-l-[3px] border-[var(--cal-now)] bg-[var(--cal-5)] px-3 py-3">
      <p className="text-small text-text">{copy.calendar.phoneDiffers(zoneCity(phone), zoneCity(tz))}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={pending} onClick={() => set(phone)}>
          {copy.calendar.switchTo(zoneCity(phone))}
        </Button>
        <Button variant="ghost" onClick={keep}>
          {copy.calendar.keep(zoneCity(tz))}
        </Button>
      </div>
    </div>
  );
}
