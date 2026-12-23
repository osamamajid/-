import { Request, Response } from 'express';
import { sendError, sendSuccess } from './response.utils';

export const respond =
  (action: (req: Request) => Promise<unknown>, message: string, status = 200) =>
  async (req: Request, res: Response) => {
    try {
      return sendSuccess(res, await action(req), message, status);
    } catch (error: any) {
      return sendError(res, error.message || 'تعذر إتمام العملية', 400);
    }
  };
