import { useState } from "react";

const jobPortals = [
  "Volnamista.cz (Seznam)",
  "Prace.cz",
  "Jobstack.it",
  "StartupJobs.cz",
  "JenPrace.cz",
  "ITjobs.cz",
  "Dobraprace.cz",
  "PraceZaRohem.cz",
  "Easy-prace.cz",
  "Profesia.cz",
] as const;

export default function OtherJobPortals(): JSX.Element {
  const [portal, setPortal] = useState<string>(jobPortals[0]);

  return (
    <section className="portal-selector" aria-label="Other Job Portals">
      <label className="field">
        <span id="job-portal-label">Job portal</span>
        <select aria-labelledby="job-portal-label" value={portal} onChange={(event) => setPortal(event.target.value)}>
          {jobPortals.map((name) => <option key={name}>{name}</option>)}
        </select>
      </label>
      <p role="status">{portal} — Not implemented</p>
    </section>
  );
}
