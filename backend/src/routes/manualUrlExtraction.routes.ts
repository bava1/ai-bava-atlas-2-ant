import { Router } from "express";

import { ManualUrlExtractionController } from "../controllers/ManualUrlExtractionController";

const manualUrlExtractionRouter = Router();
const manualUrlExtractionController = new ManualUrlExtractionController();

manualUrlExtractionRouter.post("/", manualUrlExtractionController.extract);

export default manualUrlExtractionRouter;
