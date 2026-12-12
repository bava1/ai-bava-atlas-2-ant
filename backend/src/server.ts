import app from "./app";
import { SearchHistoryService } from "./services/SearchHistoryService";

const port = Number(process.env.PORT ?? 4000);

async function startServer(): Promise<void> {
  await new SearchHistoryService().initialize();

  app.listen(port, () => {
    console.log(`Web Grabber backend listening on port ${port}`);
  });
}

void startServer();
