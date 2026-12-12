export const SREALITY_SELECTORS = {
  form: "#filters-form",
  submitButton: 'button[data-e2e="filters-submit-button"]',
  priceTo: 'input[name="price_to"]',
  propertyType: (label: string) =>
    `input[data-e2e="checkbox-group-item-category_main_cb-${label}"]`,
  offerType: (label: string) =>
    `input[data-e2e="checkbox-group-item-category_type_cb-${label}"]`,
  layout: (label: string) =>
    `input[data-e2e="checkbox-group-item-category_sub_cb-${label}"]`,
  resultsList: 'ul[data-e2e="estates-list"]',
  resultCards:
    'ul[data-e2e="estates-list"] > li[id^="estate-list-item-"]',
  nativeAdvertisements:
    'ul[data-e2e="estates-list"] > li[id^="estate-list-native-"], ul[data-e2e="estates-list"] [data-e2e="nativni"]',
  pagination: '[data-e2e="pagination"]',
  nextPageButton:
    'button[data-e2e="show-more-btn"][aria-label="Další stránka"]',
} as const;
