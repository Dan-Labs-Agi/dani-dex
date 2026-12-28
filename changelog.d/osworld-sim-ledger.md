### Added

- The offline harness loop can keep a record of the changes it tried, the harness problem each one
  addressed, and what the evaluation then measured. With `--sim`, it does not propose a change that
  was already measured without a gain under the same model, tasks and step cap.
