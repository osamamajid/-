import prisma from '../config/prisma';
import { JWTPayload } from '../types';

export const userHasPermission = async (user: JWTPayload | undefined, code: string): Promise<boolean> => {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  const count = await prisma.user.count({
    where: { id: user.userId, isActive: true, role: { permissions: { some: { permission: { code } } } } },
  });
  return count > 0;
};
