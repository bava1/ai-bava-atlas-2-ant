const rowsPerPageOptions = [10, 20, 30, 50, 100];
export const defaultRowsPerPage = 30;

interface JobsResultsPaginationProps {
  page: number;
  pageCount: number;
  rowsPerPage: number;
  startIndex: number;
  total: number;
  onPageChange: (page: number) => void;
  onRowsPerPageChange: (rows: number) => void;
}

export default function JobsResultsPagination({
  page, pageCount, rowsPerPage, startIndex, total, onPageChange, onRowsPerPageChange,
}: JobsResultsPaginationProps): JSX.Element {
  return (
    <nav className="results-pagination" aria-label="Results pagination">
      <span className="results-range" aria-live="polite">
        {startIndex + 1}–{Math.min(startIndex + rowsPerPage, total)} of {total}
      </span>
      <label>
        <span>Rows per page</span>
        <select aria-label="Rows per page" value={rowsPerPage} onChange={(event) => onRowsPerPageChange(Number(event.target.value))}>
          {rowsPerPageOptions.map((rows) => <option key={rows}>{rows}</option>)}
        </select>
      </label>
      <div className="page-controls">
        <button type="button" className="secondary" disabled={page === 1} onClick={() => onPageChange(1)}>First</button>
        <button type="button" className="secondary" disabled={page === 1} onClick={() => onPageChange(page - 1)}>Previous</button>
        <label>
          <span>Page</span>
          <select aria-label="Page number" value={page} onChange={(event) => onPageChange(Number(event.target.value))}>
            {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) =>
              <option key={number}>{number}</option>,
            )}
          </select>
        </label>
        <button type="button" className="secondary" disabled={page === pageCount} onClick={() => onPageChange(page + 1)}>Next</button>
        <button type="button" className="secondary" disabled={page === pageCount} onClick={() => onPageChange(pageCount)}>Last</button>
      </div>
    </nav>
  );
}
