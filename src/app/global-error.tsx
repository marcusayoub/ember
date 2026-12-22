"use client";

import "./globals.css";
import { ErrorScreen } from "@/components/shell/ErrorScreen";

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en-GB">
      <body className="bg-bg font-sans text-body text-text antialiased">
        <ErrorScreen error={error} retry={retry} />
      </body>
    </html>
  );
}
