import { redirect } from "next/navigation";

/** The app opens on Habits. */
export default function RootPage() {
  redirect("/habits");
}
