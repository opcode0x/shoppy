import { ListDetailScreen } from "@/features/shopping-lists";
export default async function ListPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ListDetailScreen key={id} id={id} />;
}
