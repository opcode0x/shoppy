import { notFound } from "next/navigation";
import { InvitationScreen } from "@/features/sharing";
export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  if (!/^[0-9a-f]{64}$/.test(token)) notFound();
  return <InvitationScreen token={token} />;
}
