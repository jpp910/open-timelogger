import { ServerApp } from "@/components/app/server-app";
import { requireCtx } from "@/server/auth/session";
import { prisma } from "@/server/data/db";
import { answer } from "@/server/data/hours";

/** Everything here needs a session. */
export default async function AppLayout({ children }: LayoutProps<"/[locale]">) {
  const { userId, name, email, isAdmin } = await requireCtx();
  const base = await answer(prisma, userId, { type: "base" });
  return (
    <ServerApp initial={base!} person={{ name, email, isAdmin }}>
      {children}
    </ServerApp>
  );
}
