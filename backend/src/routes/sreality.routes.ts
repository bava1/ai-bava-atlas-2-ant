import { Router } from "express";

import { SrealitySearchController } from "../controllers/SrealitySearchController";

const srealityRouter = Router();
const srealitySearchController = new SrealitySearchController();

srealityRouter.post("/search-preview", srealitySearchController.searchPreview);

export default srealityRouter;
