/** What one look at, or one install of, the bundled launch catalog found. */
export interface LaunchCatalogResult {
  /** Skills in the bundled catalog that can be installed. */
  total: number;
  /** Copied into the skills folder by this call. */
  installed: number;
  /** Already in the skills folder, so left alone. */
  existing: number;
  /** Could not be installed, such as a description over the limit or a full skills folder. */
  skipped: number;
  /** The folder the skills live in. */
  folder: string;
}
