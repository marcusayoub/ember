import { redirect } from "next/navigation";

/** Calendar lives inside Tasks. Old links land on that section. */
export default function CalendarPage() {
  redirect("/tasks#calendar");
}
