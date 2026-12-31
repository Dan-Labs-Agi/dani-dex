### Fixed

- Dani Free offers its models again. The free proxy lists them with a `~` in the id
  (`openrouter/~google/gemini-helium-latest`), and the app refused every one as an invalid model id,
  so the free route had nothing to pick and Model 1 could not answer. A model id may now carry a `~`
  after its first character.
