import { redirect } from "next/navigation";

/** The traditional fan profile was retired — this space is now the Transfer Market. */
export default function ProfilePage() {
  redirect("/transfers");
}
