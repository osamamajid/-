import { Request, Response, NextFunction } from 'express';
import { verifyToken } from '../utils/jwt.utils';
import { sendError } from '../utils/response.utils';
import prisma from '../config/prisma';
import { JWTPayload } from '../types';

export const authenticate = async (req: Request, res: Response, next: NextFunction) => {
  let decoded: JWTPayload;
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      return sendError(res, 'يرجى تسجيل الدخول للوصول إلى هذا المورد', 401);
    }

    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token || token.length < 20) {
      return sendError(res, 'رمز المصادقة غير صالح', 401);
    }

    decoded = verifyToken(token);
    if (!decoded?.userId || typeof decoded.userId !== 'string') {
      return sendError(res, 'رمز المصادقة غير صالح', 401);
    }

  } catch (error: any) {
    return sendError(res, 'انتهت صلاحية الجلسة أو الرمز غير صالح', 401);
  }

  try {
    // الرمز وحده لا يكفي: يجب أن يكون الحساب فعالاً ولم تُنهَ جلساته، والدور يؤخذ من قاعدة البيانات
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        isActive: true,
        tokenVersion: true,
        mustChangePassword: true,
        role: { select: { name: true, displayName: true } },
      },
    });

    if (!user || !user.isActive || user.tokenVersion !== (decoded.tokenVersion ?? 0)) {
      return sendError(res, 'انتهت الجلسة، يرجى تسجيل الدخول من جديد', 401);
    }

    req.user = {
      ...decoded,
      role: user.role.name,
      roleName: user.role.displayName,
      mustChangePassword: user.mustChangePassword,
    };
  } catch (error) {
    return sendError(res, 'تعذر التحقق من الجلسة، يرجى المحاولة لاحقاً', 503);
  }

  next();
};
