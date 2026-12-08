"""Config backends (``DANI_CORE_CONFIG_BACKEND``). Selected by ``dani_core.config_backend``
directly from the environment, never discovered through the general plugin loader: that loader
reads config.yaml, and the backend is what serves config.yaml (D11). User plugins cannot supply a
config backend."""
