import { redirect } from "next/navigation";
import { getViewer } from "@/server/session";

export default async function MyProfile() {
  const v = await getViewer();
  redirect(v ? `/profile/${v.username}` : "/login?next=/profile");
}
