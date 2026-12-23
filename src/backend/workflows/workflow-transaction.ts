import type { DaniDexDatabase } from "../dani-dex-database";
import { withTransaction } from "../database/sqlite-transaction";

export function workflowTransaction<T>(database: DaniDexDatabase, work: () => T): T {
  return withTransaction(database.connection, work);
}
