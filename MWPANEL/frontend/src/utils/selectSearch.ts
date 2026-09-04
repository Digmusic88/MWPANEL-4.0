type SearchableSelectOption = {
  label?: unknown;
};

const normalizeSelectSearchText = (value: unknown): string =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es-ES')
    .trim();

export const matchesSelectOptionLabel = (
  input: string,
  option?: SearchableSelectOption
): boolean =>
  normalizeSelectSearchText(option?.label).includes(
    normalizeSelectSearchText(input)
  );

