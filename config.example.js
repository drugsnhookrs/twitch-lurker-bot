// Copy this file to config.js and fill in your own values:
//   cp config.example.js config.js
// config.js is git-ignored and docker-ignored — never commit your token.
//
// Alternatively, skip this file entirely and configure via environment
// variables: TWITCH_USERNAME, TWITCH_TOKEN, TWITCH_CHANNELS (comma-separated).
module.exports = {
    username: "<YOUR-TWITCH-USERNAME>",
    token: "<YOUR-TWITCH-AUTH-TOKEN>",
    channels: [
        "<CHANNEL-1>",
        "<CHANNEL-2>",
        "<CHANNEL-3>"
    ]
}
