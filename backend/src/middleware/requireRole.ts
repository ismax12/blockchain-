// Role-gating middleware. Use *after* `requireAuth` so req.session exists.
//
//   app.post("/api/announcement", requireAuth, requireRole("PROFESSOR"), handler);
//   app.get ("/api/admin/...",   requireAuth, requireAdmin,             handler);
//
// Following on-chain semantics: ADMIN, PROFESSOR, STUDENT are *peer* roles
// at the contract level — there is no implicit privilege escalation.
// If a route should accept multiple, list them: requireRole("ADMIN", "PROFESSOR").

import type { NextFunction, Request, Response } from "express";
import type { RoleName } from "../services/session.js";

export function requireRole(...allowed: RoleName[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.session) {
      return res.status(401).json({ error: "Not authenticated" });
    }
    if (!allowed.includes(req.session.role)) {
      return res.status(403).json({
        error: "Forbidden",
        required: allowed,
        actual: req.session.role,
      });
    }
    next();
  };
}

// Named shorthands for readability at call sites.
export const requireAdmin     = requireRole("ADMIN");
export const requireProfessor = requireRole("PROFESSOR");
export const requireStudent   = requireRole("STUDENT");
