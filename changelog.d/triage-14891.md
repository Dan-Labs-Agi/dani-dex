### Fixed

- When a local script or an agent changes an agent's model with `dani-dex-cli` to a model of a provider that is not installed, dani-dex now refuses the change with the reason, such as "OpenCode is not installed.". Before, the change failed with only "internal error". For an agent on a server, the server must be on the new version.
