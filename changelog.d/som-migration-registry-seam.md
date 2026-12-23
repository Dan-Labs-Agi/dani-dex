### Changed

- Migration tests no longer module-mock the migrations registry; `migrateDaniDexDatabase` accepts an optional migration list, so simulating an older build is a plain option instead of a module swap.
