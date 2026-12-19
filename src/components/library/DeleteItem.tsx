"use client";

import { useTransition } from "react";
import { copy } from "@/copy";
import { deleteItemAction } from "@/app/(app)/library/actions";
import { Button } from "@/components/ui";

export function DeleteItem({ id }: { id: number }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="danger" disabled={pending} onClick={() => start(() => deleteItemAction(id))}>
      {copy.library.delete}
    </Button>
  );
}
