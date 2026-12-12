import type { NextFunction, Request, Response } from "express";

import { SearchHistoryService } from "../services/SearchHistoryService";

interface SaveSearchHistoryRequestBody {
  keyword?: unknown;
}

export class SearchHistoryController {
  private readonly searchHistoryService = new SearchHistoryService();

  public getItems = async (
    _req: Request,
    res: Response,
    _next: NextFunction,
  ): Promise<void> => {
    const items = await this.searchHistoryService.getItems();

    res.json({
      items,
    });
  };

  public saveKeyword = async (
    req: Request<unknown, unknown, SaveSearchHistoryRequestBody>,
    res: Response,
    _next: NextFunction,
  ): Promise<void> => {
    const keyword = typeof req.body.keyword === "string" ? req.body.keyword : "";
    const items = await this.searchHistoryService.saveKeyword(keyword);

    res.json({
      items,
    });
  };
}
