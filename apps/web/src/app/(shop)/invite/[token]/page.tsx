import { notFound } from "next/navigation";
import { Invitation } from "@/components/invitation";
export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  if (!/^[0-9a-f]{64}$/.test(token)) notFound();
  return <Invitation token={token} />;
}
