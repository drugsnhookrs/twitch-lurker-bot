# Twitch Lurker Bot

A simple script to join multiple Twitch.tv channel chats under a user account.

## Description

### What to use it for

The primary purpose of this script is to increase your account activity in channels' chat-related actions while not actually watching the stream at the given moment, for example:

- Increase your chances of receiving a community sub gift
- Gain points in various watchtime-related point systems
- And more...

### What to keep in mind

Even though the script allows you to join a large number of channels, please, consider using it only for channels you would spend your time in nonetheless. Running the script presents you an advantage compared to other regular users, so use it only for channels you actively support and watch. Always be sure to follow Twitch.tv's [Terms of Service](https://www.twitch.tv/p/legal/terms-of-service/).

Note that Twitch limits how many channels a regular account can join at once (historically 20). If you configure more than that, some joins may fail — the bot logs a warning and reports how many channels it actually joined.

### How it works

The script is based on [tmi.js](https://github.com/tmijs/tmi.js), a Node.js package for the Twitch Messaging Interface. Once you provide an authorization token to your account and a list of channels, the script joins chat rooms for these channels with your account. It does not connect to the actual stream and therefore it does not count towards the viewer count - usage of this script is not viewer botting.

It also logs subscription gifts (including anonymous ones) received by your account, so you can spot them in the logs.

## Requirements

- Node.js **20 or newer** (see `.nvmrc`), or Docker with Docker Compose v2 (`docker compose`).

## Configuration

You can configure the bot either with a `config.js` file **or** with environment variables. Environment variables take precedence when all three are set.

### Option A: `config.js` file

Copy `config.example.js` as `config.js` and provide your account username, authentication token and list of channels to join. For example:

```
module.exports = {
  username: "TheBiggestFan123",
  token: "oauth:<YOUR-TWITCH-AUTH-TOKEN>",
  channels: [
    "FamousStreamer",
    "PlayerOne",
    "FunnyGuy"
  ]
};
```

Obtain the authentication token for your Twitch.tv account here: [https://twitchapps.com/tmi/](https://twitchapps.com/tmi/)

`config.js` is listed in `.gitignore` and `.dockerignore` — never commit it or bake it into a Docker image. Treat the token like a password: if it leaks, revoke it (e.g. by changing your Twitch password) and generate a new one.

### Option B: environment variables

```
TWITCH_USERNAME=TheBiggestFan123
TWITCH_TOKEN=oauth:<YOUR-TWITCH-AUTH-TOKEN>
TWITCH_CHANNELS=FamousStreamer,PlayerOne,FunnyGuy
```

With Docker Compose you can put these in a `.env` file next to `docker-compose.yml` (also git-ignored), uncomment the `TWITCH_*` entries in `docker-compose.yml`, and remove the `volumes:` section.

## Instructions

### Usage with Docker/Docker Compose

1. Install Docker and Docker Compose:
   [https://docs.docker.com/engine/install/](https://docs.docker.com/engine/install/)

2. Clone or download the Twitch Lurker Bot script to your desired location:

   ```
   git clone git@github.com:drugsnhookrs/twitch-lurker-bot.git
   ```

3. Configure the bot using Option A or Option B above. For Option A, make sure `config.js` exists *before* starting the service — otherwise Docker may create a directory named `config.js` in its place.

4. Start up the service:

   ```
   docker compose up --build -d
   ```

5. See the service logs:

   ```
   docker compose logs -f
   ```

6. Stop the service:

   ```
   docker compose down
   ```

Log timestamps use the `TZ` environment variable (UTC by default in the container); set e.g. `TZ=Europe/Oslo` in `.env` or your shell to match your local time.

### Usage with Node.js

1. Download and install Node.js 20 or newer on your machine:
   [https://nodejs.org/en/download/](https://nodejs.org/en/download/)

2. Clone or download the Twitch Lurker Bot script to your desired location:

   ```
   git clone git@github.com:drugsnhookrs/twitch-lurker-bot.git
   ```

3. Install the script dependencies:

   ```
   npm install
   ```

4. Configure the bot using Option A or Option B above.

5. To start the script, navigate to the location of `lurker.js` file and run:

   ```
   npm start
   ```

   _Tip: If you don't want to keep your terminal window open while running the script, you can try running the script in a [detached process](https://www.google.com/search?q=how+to+detach+a+process)._

Press `Ctrl+C` to stop the bot; it disconnects cleanly before exiting.

### Development

```
npm test   # run the test suite (node:test, no extra dependencies)
npm run lint
```

## Troubleshooting

- **`Configuration not found`** — you have neither a `config.js` file nor the `TWITCH_*` environment variables. Copy `config.example.js` to `config.js` first.
- **`still the placeholder`** — you copied `config.example.js` but didn't replace the `<...>` values with your own.
- **`Failed to connect to Twitch`** — usually a wrong/revoked token or no network. Generate a fresh token at [twitchapps.com/tmi](https://twitchapps.com/tmi/), make sure it starts with `oauth:`, and try again. Note that changing your Twitch password revokes existing tokens.
- **Bot exits immediately / keeps restarting in Docker** — check `docker compose logs` for the `[ERROR]` line; configuration problems now exit with a non-zero code so they are visible instead of silently succeeding.
- **Fewer channels joined than configured** — Twitch limits simultaneous joins for regular accounts; see the note under "What to keep in mind".

## Updating

- Node.js: `git pull && npm install`
- Docker: `git pull && docker compose up --build -d`

## Disclaimer

Use the script at your own risk, the repository owners and/or contributors are not responsible for any actions taken as a result of installing, setting up or running this script. Never share your authentication token with other people or store it at publicly available locations. Always be sure to follow Twitch.tv's [Terms of Service](https://www.twitch.tv/p/legal/terms-of-service/).
