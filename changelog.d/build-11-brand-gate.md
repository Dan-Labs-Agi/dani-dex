### Added

- A CI brand gate checks every pull request for retired product names and domains in the strings people can see: translations, provider display names, app metadata, workflows, documentation and marketplace content. A hit in a new file, or more hits in a file than the allowlist records, fails the build. Each allowlisted file carries the reason it cannot change yet - the load-bearing application identifier, a domain still to repoint, the historical changelog - so cleanup work shrinks the list instead of growing it.
