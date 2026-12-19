"use client";

import { useRouter } from "next/navigation";
import { copy } from "@/copy";
import { Select } from "@/components/ui";

export function LiftPicker({ lifts, value, range }: { lifts: Array<{ id: number; name: string }>; value: number; range: string }) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2">
      <span className="label text-muted">{copy.train.chooseLift}</span>
      <Select value={value} onChange={(e) => router.replace(`/train?lift=${e.target.value}&range=${range}`, { scroll: false })} className="w-auto">
        {lifts.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </Select>
    </label>
  );
}
