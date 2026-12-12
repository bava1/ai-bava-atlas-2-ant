import { useState } from "react";

import { downloadTextFile } from "../../utils/downloadTextFile";
import { checkSrealityResultCount, SrealityRequestError } from "./srealityApi";
import type { SrealitySearchPreviewResponse } from "./srealityTypes";

const PRICE_OPTIONS = [
  { value: 1_000_000, label: "1 000 000 Kč" },
  { value: 1_100_000, label: "1 100 000 Kč" },
  { value: 1_200_000, label: "1 200 000 Kč" },
  { value: 1_300_000, label: "1 300 000 Kč" },
  { value: 1_400_000, label: "1 400 000 Kč" },
  { value: 1_500_000, label: "1 500 000 Kč" },
] as const;

function formatTimestamp(value: Date): string {
  const pad = (part: number) => String(part).padStart(2, "0");

  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(
    value.getDate(),
  )} ${pad(value.getHours())}:${pad(value.getMinutes())}`;
}

function formatPrice(value: number): string {
  return `${new Intl.NumberFormat("cs-CZ").format(value)} Kč`;
}

export function createSrealityTxt(
  result: SrealitySearchPreviewResponse,
): string {
  return [
    "============================================================",
    "SREALITY SEARCH RESULT",
    "============================================================",
    "",
    "Collection status:",
    result.status.toUpperCase(),
    "",
    "Generated at:",
    formatTimestamp(new Date()),
    "",
    "Source:",
    result.source,
    "",
    "Requested URL:",
    result.requestedUrl,
    "",
    "Result URL:",
    result.resultUrl,
    "",
    "------------------------------------------------------------",
    "FILTERS",
    "------------------------------------------------------------",
    "",
    "Property type:",
    result.filters.propertyType,
    "",
    "Offer type:",
    result.filters.offerType,
    "",
    "Layouts:",
    ...result.filters.layouts,
    "",
    "Maximum price:",
    formatPrice(result.filters.priceTo),
    "",
    "------------------------------------------------------------",
    "RESULT",
    "------------------------------------------------------------",
    "",
    "Reported total:",
    String(result.reportedTotal),
    "",
    "Reported total text:",
    result.reportedTotalText,
    "",
    "------------------------------------------------------------",
    "COLLECTION",
    "------------------------------------------------------------",
    "",
    "Pages visited:",
    String(result.pagesVisited),
    "",
    "Collected listings:",
    String(result.collectedTotal),
    "",
    "Stopped by:",
    result.stoppedBy,
    "",
    ...(result.status === "partial"
      ? [
          "Collection error:",
          result.error ?? "Unknown pagination error",
          "",
        ]
      : []),
    "------------------------------------------------------------",
    "LISTINGS",
    "------------------------------------------------------------",
    "",
    ...result.listings.flatMap((listing, index) => [
      `LISTING ${index + 1}`,
      "",
      "Title:",
      listing.title,
      "",
      "Location:",
      listing.location,
      "",
      "Price:",
      listing.price,
      "",
      "URL:",
      listing.url,
      "",
      "Page:",
      String(listing.page),
      "",
      "------------------------------------------------------------",
      "",
    ]),
  ].join("\n");
}

export default function SrealitySearchTab(): JSX.Element {
  const [priceTo, setPriceTo] = useState(String(PRICE_OPTIONS[0].value));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SrealitySearchPreviewResponse | null>(null);

  const handlePriceChange = (value: string) => {
    setPriceTo(value);
    setResult(null);
    setError("");
  };

  const handleCheck = async () => {
    const parsedPrice = Number(priceTo);

    if (!PRICE_OPTIONS.some((option) => option.value === parsedPrice)) {
      setError("Please select a valid maximum price.");
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);

    try {
      setResult(await checkSrealityResultCount({ priceTo: parsedPrice }));
    } catch (requestError) {
      const message =
        requestError instanceof SrealityRequestError
          ? requestError.message
          : "Sreality request failed";
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = () => {
    if (!result) {
      return;
    }

    downloadTextFile(
      createSrealityTxt(result),
      `sreality-search-result-${result.filters.priceTo}.txt`,
    );
  };

  return (
    <section className="sreality-search-tab" aria-labelledby="sreality-title">
      <div>
        <h2 id="sreality-title">Sreality apartment search</h2>
        <p className="hint">
          Search sale apartment listings using fixed property and layout filters.
          Enter only the maximum price.
        </p>
      </div>

      <label className="field sreality-price-field">
        <span>Maximum price</span>
        <select
          value={priceTo}
          onChange={(event) => handlePriceChange(event.target.value)}
          disabled={loading}
        >
          {PRICE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <button type="button" onClick={handleCheck} disabled={loading}>
        {loading ? "Checking..." : "Check result count"}
      </button>

      {error ? <p className="message error">{error}</p> : null}

      {result ? (
        <div className="sreality-preview-result">
          <h3>Search preview</h3>
          <dl className="preview-details">
            <div><dt>Source</dt><dd>{result.source}</dd></div>
            <div><dt>Reported total</dt><dd>{result.reportedTotal}</dd></div>
            <div><dt>Reported total text</dt><dd>{result.reportedTotalText}</dd></div>
            <div><dt>Collected total</dt><dd>{result.collectedTotal}</dd></div>
            <div><dt>Pages visited</dt><dd>{result.pagesVisited}</dd></div>
            <div><dt>Maximum price</dt><dd>{formatPrice(result.filters.priceTo)}</dd></div>
            <div>
              <dt>Applied fixed filters</dt>
              <dd>
                {result.filters.propertyType}; {result.filters.offerType};{" "}
                {result.filters.layouts.join(", ")}
              </dd>
            </div>
            <div><dt>Result URL</dt><dd className="result-url"><a href={result.resultUrl} target="_blank" rel="noreferrer">{result.resultUrl}</a></dd></div>
          </dl>
          <button type="button" onClick={handleDownload}>Download TXT</button>
        </div>
      ) : null}
    </section>
  );
}
