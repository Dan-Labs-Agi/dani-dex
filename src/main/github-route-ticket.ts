import { decodeRecord, requiredString } from "@dani-dex/contracts/ipc-decoding";
import { isBoolean, isDynamicRecord, isNumber, isString } from "@dani-dex/contracts/runtime-values";
import {
  GITHUB_REPOSITORY_NAME_PATTERN,
  type GitHubRouteRepository,
} from "@dani-dex/contracts/signal-protocol/github-route";

export interface GitHubRouteTicketRepository extends GitHubRouteRepository {
  fullName: string;
  events: boolean;
}

export interface GitHubRouteTicket {
  ticket: string;
  repositories: GitHubRouteTicketRepository[];
}

export function decodeGitHubRouteTicket(value: unknown): GitHubRouteTicket {
  const record = decodeRecord(value, "GitHub route");
  const repositories = record.repositories;
  if (!Array.isArray(repositories)) throw new Error("The GitHub route has no repository list.");
  return {
    ticket: requiredString(record, "ticket"),
    repositories: repositories.map((repository) => {
      if (
        !isDynamicRecord(repository) ||
        !isNumber(repository.id) ||
        !isNumber(repository.installationId) ||
        !isString(repository.fullName) ||
        !GITHUB_REPOSITORY_NAME_PATTERN.test(repository.fullName) ||
        !isBoolean(repository.events)
      )
        throw new Error("The GitHub route has an invalid repository.");
      return {
        id: repository.id,
        installationId: repository.installationId,
        fullName: repository.fullName,
        events: repository.events,
      };
    }),
  };
}
