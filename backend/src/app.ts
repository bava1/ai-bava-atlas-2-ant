import express from "express";

import collectorRouter from "./routes/collector.routes";
import healthRouter from "./routes/health.routes";
import jobDetailExtractionRouter from "./routes/jobDetailExtraction.routes";
import manualUrlExtractionRouter from "./routes/manualUrlExtraction.routes";
import searchHistoryRouter from "./routes/searchHistory.routes";
import srealityRouter from "./routes/sreality.routes";

const app = express();

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "http://localhost:5173");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }

  next();
});
app.use(express.json());
app.use("/api/collect", collectorRouter);
app.use("/api/extract-details", jobDetailExtractionRouter);
app.use("/api/extract-manual-urls", manualUrlExtractionRouter);
app.use("/api/health", healthRouter);
app.use("/api/search-history", searchHistoryRouter);
app.use("/api/sreality", srealityRouter);

export default app;
