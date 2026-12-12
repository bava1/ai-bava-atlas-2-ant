import { Router } from "express";

import { JobDetailExtractionController } from "../controllers/JobDetailExtractionController";

const jobDetailExtractionRouter = Router();
const jobDetailExtractionController = new JobDetailExtractionController();

jobDetailExtractionRouter.post("/", jobDetailExtractionController.extract);

export default jobDetailExtractionRouter;
