import { SharingScreen } from "@/features/sharing";
export default async function SharingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <SharingScreen key={id} id={id} />;
}
