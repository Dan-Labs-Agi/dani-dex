# dani-dex Slack app

Slack CLI projects for the one dani-dex Slack app. A workspace installs it through
`POST /v2/slack/authorize`, and the workspace is linked to the dani-dex server that connected it.
People mention @dani-dex or send it a direct message, and the Slack Orchestrator agent on that server
asks the right agent and answers. No code runs here: each directory holds only the manifest.

| Directory | App | App ID | Home team | Redirect URL |
| --- | --- | --- | --- | --- |
| `production` | `dani-dex` | `A0C5H5C95NH` | `openbotdev` (`T0C5B1XG542`) | `https://auth.dani.danlab.dev/v2/slack/callback` |
| `development` | `dani-dex (dev)` | `A0C5G5XGS83` | `openbotdev` (`T0C5B1XG542`) | Test Worker (`bun run deploy:test`) |

`.slack/apps.json` links each directory to its app. Run the Slack CLI from inside a directory.

The packaged Dani app receives events and button presses at
`https://auth.dani.danlab.dev/v1/slack/events`. The development manifest still targets
`https://signal.openbot.run/v1/slack/events`. For local work, `bun run dev:slack` prints a tunnel
address: set it as the development app's request URL while you test.

## Apply a manifest

The manifest uses only normal bot scopes. Before changing the production request URL, apply the
account D1 migrations and deploy `apps/dani-account` with the Slack secrets below. Slack checks the
request URL. Workspace routes in the old account service do not transfer: reconnect any existing
installation from the packaged app before switching traffic. The Slack app has only one event URL,
so switching it also stops delivery to hosts that still use the old account service.

```sh
cd apps/slack-app/production
slack manifest validate --app A0C5H5C95NH
slack manifest sync --app A0C5H5C95NH
```

Do the same in `development` with `--app A0C5G5XGS83`. Keep the bot scopes the same as
`SLACK_BOT_SCOPES` in `packages/contracts/src/slack-app.ts`.

## Manual settings

The manifest cannot set these. Use `slack app settings --app <id>`:

- **Basic Information**: copy the client ID, the client secret and the signing secret.
  - The packaged account Worker gets `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, and a random
    `SLACK_STATE_SECRET` of at least 32 bytes. It also gets `SLACK_SIGNING_SECRET` as
    `<app ID>:<signing secret>` (comma-separated if it serves more than one app).
  - Keep the development app's values in the development Worker and Signal configuration only.
- **Basic Information**: set the app icon.
- **Manage Distribution**: turn on distribution. When it is on, any workspace can install the app.
  See `LAUNCH.md` for when to do this.

Do not install the app in its home team from the settings page. Workspaces install it through dani-dex.

## Check the connection

Follow [Connect Slack](../../docs/messaging.md#connect-slack) to install the app and add the Slack
Orchestrator. Keep the host online and select an available model. Send the app a direct message,
then mention it in a channel it has joined. Each message starts its own Slack thread: check for
the working status and the answer there. Reply in either thread without a mention to continue
that conversation.

Run `bun run test:messaging-slack-ping-reply` to check the host path without Slack credentials.
The check uses signed local HTTP requests, the Slack driver, a fake Slack Web API and a fake
Hermes agent. It does not install the Slack app, use a live Slack workspace, or connect to Signal.

Run `bun run test:desktop -- apps/dani-account/src/slack.test.ts` to check the packaged account
path with local D1, its Signal Durable Object, and a fake Slack OAuth response.
