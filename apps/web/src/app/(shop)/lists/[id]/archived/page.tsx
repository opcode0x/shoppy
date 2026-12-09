import { ListDetail } from "@/components/list-detail";
export default async function ArchivedPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ListDetail key={id} id={id} archived />;
}
