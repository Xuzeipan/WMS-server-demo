import type { Response } from "express";

export function errorResponse(
  res: Response,
  status: number,
  code: string,
  message: string,
) {
  return res.status(status).json({ error: { message, code } });
}
