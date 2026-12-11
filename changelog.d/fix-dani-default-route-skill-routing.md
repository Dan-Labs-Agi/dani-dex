### Fixed

- Marketplace skill routing now runs on the default Dani route (`dani` and `hermes`) and on steered user turns. `routeCarriesTools` now returns `true` to match the hosted free-route proxy and worker, `delivery-content` includes the routed skill instruction with a direct-answer note so the model answers the request instead of acknowledging the router, and `AgentService` falls back to the skill slug when a catalog skill identifier contains path separators or exceeds the conversation event length limit.
