// requireAuth — extracts a Bearer token, validates it against the in-memory
// session store, and attaches the resolved Session to req.session.
// Routes that need authentication put this middleware before their handler.

import type { NextFunction, Request, Response } from "express";
import { getSession, type Session } from "../services/session.js";

declare global {
  namespace Express {
    interface Request {
      session?: Session;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const auth = req.header("Authorization");
  if (!auth || !auth.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Missing Bearer token" });
  }
  const token = auth.slice("Bearer ".length).trim();
  const session = getSession(token);
  if (!session) {
    return res.status(401).json({ error: "Invalid or expired session" });
  }
  req.session = session;
  next();
}
