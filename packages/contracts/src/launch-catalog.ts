/** What one look at, or one install of, the bundled launch catalog found. */
export interface LaunchCatalogResult {
  /** Skills in the bundled catalog that can be installed. */
  total: number;
  /** Copied into the skills folder by this call. */
  installed: number;
  /** Already in the skills folder, so left alone. */
  existing: number;
  skipped: number;
  issues: LaunchCatalogIssue[];
  /** The folder the skills live in. */
  folder: string;
}

export interface LaunchCatalogIssue {
  entry: string;
  reason: "duplicate" | "invalid" | "unreadable" | "conflict" | "copyFailed" | "missing";
}
