import {
  jobsCzCategories,
  jobsCzLocations,
  maxJobsCzPages,
  type JobsCzLocationId,
} from "../../../../shared/config/jobsCz";
import type { CategoryCollectionMode } from "../../../../shared/types/CollectResult";

export interface CategorySearchForm {
  categoryIds: string[];
  location: JobsCzLocationId;
  radius: string;
  mode: CategoryCollectionMode;
  maxPages: string;
}

interface CategorySearchFieldsProps {
  value: CategorySearchForm;
  onChange: (value: CategorySearchForm) => void;
  disabled: boolean;
}

export default function CategorySearchFields({
  value,
  onChange,
  disabled,
}: CategorySearchFieldsProps): JSX.Element {
  const selectedIds = new Set(value.categoryIds);

  return (
    <div className="category-layout">
      <fieldset className="category-panel" disabled={disabled}>
        <legend>Obory</legend>
        <div className="category-actions">
          <button
            type="button"
            className="secondary"
            disabled={selectedIds.size === jobsCzCategories.length}
            onClick={() => onChange({ ...value, categoryIds: jobsCzCategories.map(({ id }) => id) })}
          >
            Select all
          </button>
          <button
            type="button"
            className="secondary"
            disabled={selectedIds.size === 0}
            onClick={() => onChange({ ...value, categoryIds: [] })}
          >
            Clear all
          </button>
          <span className="category-count" aria-live="polite">
            {selectedIds.size} of {jobsCzCategories.length} selected
          </span>
        </div>
        <div className="category-list">
          {jobsCzCategories.map(({ id, name }) => (
            <label key={id}>
              <input
                type="checkbox"
                checked={selectedIds.has(id)}
                onChange={(event) => {
                  const categoryIds = event.target.checked
                    ? [...value.categoryIds, id]
                    : value.categoryIds.filter((selectedId) => selectedId !== id);
                  onChange({ ...value, categoryIds });
                }}
              />
              {name}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="category-panel" disabled={disabled}>
        <legend>Collection settings</legend>
        <div className="collection-mode" role="group" aria-label="Collection mode">
          <label>
            <input
              type="radio"
              name="category-collection-mode"
              checked={value.mode === "limited"}
              onChange={() => onChange({ ...value, mode: "limited" })}
            />
            Limited
          </label>
          <label>
            <input
              type="radio"
              name="category-collection-mode"
              checked={value.mode === "all"}
              onChange={() => onChange({ ...value, mode: "all" })}
            />
            All
          </label>
        </div>
        <div className="category-settings-fields">
          <label className="field">
            <span id="category-location-label">Location</span>
            <select
              aria-labelledby="category-location-label"
              value={value.location}
              onChange={(event) => {
                const location = jobsCzLocations.find(({ id }) => id === event.target.value);
                if (location) onChange({ ...value, location: location.id });
              }}
            >
              {jobsCzLocations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Radius (km)</span>
            <input
              type="number"
              min="0"
              step="1"
              value={value.location === "all" ? "" : value.radius}
              disabled={value.location === "all"}
              onChange={(event) => onChange({ ...value, radius: event.target.value })}
            />
          </label>
          {value.mode === "limited" ? (
            <label className="field">
              <span>Max pages per category</span>
              <input
                type="number"
                min="1"
                max={maxJobsCzPages}
                step="1"
                required
                value={value.maxPages}
                onChange={(event) => onChange({ ...value, maxPages: event.target.value })}
              />
            </label>
          ) : null}
        </div>
        <p className="hint">
          {value.mode === "limited"
            ? `Up to ${maxJobsCzPages} pages in total per search.`
            : "Follows available result pages until pagination ends or access is interrupted."}
        </p>
      </fieldset>
    </div>
  );
}
