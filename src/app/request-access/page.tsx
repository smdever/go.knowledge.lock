import { redirect } from "next/navigation";

/** Early-access request links redirect cleanly to self-serve trial signup. */
export default function RequestAccessRedirect() {
  redirect("/get-started");
}
