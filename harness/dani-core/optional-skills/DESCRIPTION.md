# Optional Skills

Official skills maintained by Dani that are **not activated by default**.

These skills ship with the dani-core repository but are not copied to
`~/.dani-core/skills/` during setup. They are discoverable via the Skills Hub:

```bash
dani-core skills browse               # browse all skills, official shown first
dani-core skills browse --source official  # browse only official optional skills
dani-core skills search <query>       # finds optional skills labeled "official"
dani-core skills install <identifier> # copies to ~/.dani-core/skills/ and activates
```

## Why optional?

Some skills are useful but not broadly needed by every user:

- **Niche integrations** — specific paid services, specialized tools
- **Experimental features** — promising but not yet proven
- **Heavyweight dependencies** — require significant setup (API keys, installs)

By keeping them optional, we keep the default skill set lean while still
providing curated, tested, official skills for users who want them.
