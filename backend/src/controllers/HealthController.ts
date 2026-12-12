import type { NextFunction, Request, Response } from "express";

export class HealthController {
  public check = (
    _req: Request,
    res: Response,
    _next: NextFunction,
  ): void => {
    res.json({
      status: "ok",
      service: "Web Grabber API",
    });
  };
}
