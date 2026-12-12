# Web Grabber

Web Grabber is a local web application with several specialized web collection workflows:

- Jobs.cz vacancy search, pagination, export, and selected vacancy details;
- manual URL content extraction;
- Sreality apartment search, pagination, and TXT export.

The application keeps each source-specific collector independent while sharing a small browser and UI foundation.

## Local development

From the repository root, run the following in Windows PowerShell.

```powershell
npm.cmd ci --include=dev
npm.cmd run dev
```

The backend's development script installs the matching Playwright Chromium Headless Shell when it is missing. The first run may need to download the browser.

- Frontend at [localhost:5173](http://localhost:5173)
- Backend health check at [localhost:4000/api/health](http://localhost:4000/api/health)

## Jobs.cz category search

The Obory catalog comes from the [Jobs.cz homepage](https://www.jobs.cz/). Category search defaults to Praha, a radius of 0 km and **Limited** mode with three pages per category and a shared budget of 100 pages. Choose **All Czechia** for a countrywide search. **All** mode follows the available pagination without a fixed page cap and stops on a repeated page or a loss of access. The summary distinguishes confirmed pagination endings, errors, user limits and unconfirmed endings. CSV export includes the collected rows and their matching categories.

The [Alma Career user terms](https://almacareer.com/legal/cz/podminky-pouzivani) restrict automated and bulk reading or copying. The [Jobs.cz robots.txt](https://www.jobs.cz/robots.txt) describes crawler exclusions. Obtain authorization for automated collection. The category batch stops on CAPTCHA, access denial or rate limiting.

Run `npm.cmd test` after launching the development stack once to install Chromium. The collector tests use local HTML fixtures and make no requests to Jobs.cz. Run `npm.cmd run check` to type-check both workspaces.
