import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { errorResponse } from "../utils/errors.js";

const jwtSecret = process.env.JWT_SECRET || "dev_secret_change_me";

export type AuthPayload = {
  uid: number;
  roleId: number;
};

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header) {
    return errorResponse(res, 401, "AUTH_REQUIRED", "Authorization required");
  }

  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) {
    return errorResponse(res, 401, "AUTH_INVALID", "Invalid authorization");
  }

  try {
    const payload = jwt.verify(token, jwtSecret) as AuthPayload;
    req.user = payload;
    return next();
  } catch (_err) {
    return errorResponse(res, 401, "AUTH_INVALID", "Invalid token");
  }
}

export function requireRole(roleId: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return errorResponse(res, 401, "AUTH_REQUIRED", "Authorization required");
    }
    if (req.user.roleId !== roleId) {
      return errorResponse(res, 403, "FORBIDDEN", "Forbidden");
    }
    return next();
  };
}
