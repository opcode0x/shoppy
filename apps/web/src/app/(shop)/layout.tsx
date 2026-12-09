import { AppShell } from "@/widgets/app-shell/app-shell";
export default function ShopLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AppShell>{children}</AppShell>;
}
