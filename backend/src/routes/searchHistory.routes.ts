import { Router } from "express";

import { SearchHistoryController } from "../controllers/SearchHistoryController";

const searchHistoryRouter = Router();
const searchHistoryController = new SearchHistoryController();

searchHistoryRouter.get("/", searchHistoryController.getItems);
searchHistoryRouter.post("/", searchHistoryController.saveKeyword);

export default searchHistoryRouter;
