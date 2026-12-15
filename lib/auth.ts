import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "./prisma";
import { sessionActiveBranchIdForUser } from "./branch-scope";

export const { handlers, signIn, signOut, auth } = NextAuth({
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
  },
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const user = await prisma.user.findUnique({
          where: { email: credentials.email as string },
          include: { branch: true },
        });

        if (!user || !user.isActive) return null;

        const valid = await bcrypt.compare(credentials.password as string, user.password);
        if (!valid) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          branchId: user.branchId,
          branchName: user.branch?.name || null,
          branchSlug: user.branch?.slug || null,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const u = user as typeof user & {
          role?: string;
          branchId?: string | null;
          branchName?: string | null;
          branchSlug?: string | null;
        };
        token.userId = user.id;
        token.role = u.role;
        token.branchId = u.branchId;
        token.branchName = u.branchName;
        token.branchSlug = u.branchSlug;
        token.activeBranchId = u.branchId;
      }
      return token;
    },
    async session({ session, token }) {
      const user = await prisma.user.findUnique({
        where: { id: token.userId as string },
        select: {
          activeBranchId: true,
          role: true,
          branchId: true,
          isActive: true,
          branch: { select: { name: true, slug: true } },
        },
      });
      session.user.id = token.userId as string;
      // Re-read role/branch from DB every request so demotions/role changes
      // take effect immediately instead of lasting until the JWT expires.
      session.user.role = (user?.role ?? token.role) as string;
      session.user.branchId = (user?.branchId ?? token.branchId) as string | null;
      session.user.branchName = (user?.branch?.name ?? token.branchName) as string | null;
      session.user.branchSlug = (user?.branch?.slug ?? token.branchSlug) as string | null;
      session.user.activeBranchId = sessionActiveBranchIdForUser(
        user,
        token.activeBranchId as string | null | undefined
      );
      session.user.isActive = user?.isActive ?? false;
      return session;
    },
  },
});
