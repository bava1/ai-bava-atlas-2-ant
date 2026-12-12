import { Router } from "express";

import { CollectorController } from "../controllers/CollectorController";

const collectorRouter = Router();
const collectorController = new CollectorController();

collectorRouter.post("/", collectorController.collect);

export default collectorRouter;
