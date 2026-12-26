import { AppLayout } from "@/components/app-layout-server";

export default function AppLayoutRoute({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return <AppLayout>{children}</AppLayout>;
}
