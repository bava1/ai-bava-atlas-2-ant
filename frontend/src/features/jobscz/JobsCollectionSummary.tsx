import type { CollectMeta } from "../../../../shared/types/CollectResult";
import { getCollectionReport, getCoverage } from "./collectionReport";

function Coverage({ value }: { value: ReturnType<typeof getCoverage> }): JSX.Element {
  return (
    <>
      {value.label}
      {value.warning ? <span className="coverage-warning"> · {value.warning}</span> : null}
    </>
  );
}

export default function JobsCollectionSummary({ meta, total }: { meta: CollectMeta; total: number }): JSX.Element {
  const report = getCollectionReport(meta, total);
  return (
    <section className="category-summary" aria-labelledby="category-summary-heading">
      <h3 id="category-summary-heading">Collection summary</h3>
      <dl>
        <div><dt>Completion status</dt><dd><strong>{report.completion}</strong></dd></div>
        <div><dt>Natural pagination end</dt><dd>{report.paginationEnd}</dd></div>
        <div className="summary-wide"><dt>Stop reason</dt><dd>{report.reason}</dd></div>
        <div><dt>Collection mode</dt><dd>{report.mode}</dd></div>
        {report.categories.length > 0 ? (
          <div className="summary-wide">
            <dt>Selected categories</dt><dd>{report.categories.map(({ name }) => name).join(", ")}</dd>
          </div>
        ) : null}
        <div><dt>Reported vacancies</dt><dd>{report.reported ?? "Unknown"}</dd></div>
        <div><dt>Collected unique vacancies</dt><dd>{total}</dd></div>
        <div><dt>Approximate coverage</dt><dd><Coverage value={report.coverage} /></dd></div>
        <div><dt>Pages processed</dt><dd>{meta.pagesVisited}</dd></div>
        <div><dt>Total pages</dt><dd>{report.totalPages ?? "Unknown"}</dd></div>
        <div><dt>Duration</dt><dd>{report.duration}</dd></div>
        <div>
          <dt>Last successfully processed page</dt>
          <dd>{meta.lastPageUrl ? (
            <a href={meta.lastPageUrl} title={meta.lastPageUrl} target="_blank" rel="noreferrer">Open page</a>
          ) : "None"}</dd>
        </div>
      </dl>
      {report.categoryRows.length > 1 ? (
        <>
          <p className="hint">Jobs.cz reports each category separately. Categories may overlap.</p>
          <div className="summary-table-shell">
            <table aria-label="Results by category">
              <thead>
                <tr>
                  <th scope="col">Category</th>
                  <th scope="col">Reported</th>
                  <th scope="col">Collected</th>
                  <th scope="col">Coverage</th>
                  <th scope="col">Pages</th>
                  <th scope="col">Total pages</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {report.categoryRows.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">{row.name}</th>
                    <td>{row.reported ?? "Unknown"}</td>
                    <td>{row.received}</td>
                    <td><Coverage value={row.coverage} /></td>
                    <td>{row.pagesVisited}</td>
                    <td>{row.totalPages ?? "Unknown"}</td>
                    <td>
                      {row.completion}
                      {row.completion !== "Completed" && row.reason !== row.completion ? (
                        <div className="hint">{row.reason}</div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  );
}
