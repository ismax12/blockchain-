// Last-resort Express error & 404 handlers. Routes call `next(err)` to land here.

import type {
  ErrorRequestHandler,
  NextFunction,
  Request,
  Response,
} from "express";
import { logger } from "../services/logger.js";

export const notFound = (_req: Request, res: Response, _next: NextFunction) => {
  res.status(404).json({ error: "Not Found" });
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const status =
    typeof err?.status === "number"
      ? err.status
      : typeof err?.statusCode === "number"
        ? err.statusCode
        : 500;
  const message =
    typeof err?.message === "string" ? err.message : "Internal Server Error";

  logger.error(`${req.method} ${req.originalUrl} -> ${status}: ${message}`);
  if (status >= 500 && err?.stack) logger.error(String(err.stack));

  res.status(status).json({ error: message });
};
