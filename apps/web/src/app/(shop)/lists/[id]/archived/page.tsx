import { ListDetailScreen } from "@/features/shopping-lists";
export default async function ArchivedPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ListDetailScreen key={id} id={id} archived />;
}
