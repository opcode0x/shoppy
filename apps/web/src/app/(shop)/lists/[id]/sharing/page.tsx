import { Sharing } from "@/components/sharing";
export default async function SharingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <Sharing key={id} id={id} />;
}
