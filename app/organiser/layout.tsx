import { AdminFrame } from "@/components/admin-frame";

export const metadata = { title: "Control room · NBA-SBL" };

export default function OrganiserLayout({ children }: { children: React.ReactNode }) {
  return <AdminFrame>{children}</AdminFrame>;
}
