"use strict";

const fs = require("node:fs");
const path = require("node:path");
const tmi = require("tmi.js");

const PLACEHOLDER_PATTERN = /<[^>]+>/;
const TWITCH_USERNAME_PATTERN = /^[a-z0-9_]{4,25}$/;

// Twitch caps the number of channels a regular account can join at once
// (historically 20). Warn rather than hard-fail so moderators/bots above
// the limit still work where Twitch allows it.
const JOIN_LIMIT_WARNING_THRESHOLD = 20;

const pad = (value) => String(value).padStart(2, "0");

const formatTimestamp = (date = new Date()) => {
    return `[${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}]`;
};

const isPlaceholder = (value) => typeof value === "string" && PLACEHOLDER_PATTERN.test(value.trim());

const normalizeChannel = (channel) => channel.trim().replace(/^#+/, "").toLowerCase();

const parseEnvConfig = (env = process.env) => {
    const username = env.TWITCH_USERNAME;
    const token = env.TWITCH_TOKEN;
    const channels = env.TWITCH_CHANNELS;

    if (!username && !token && !channels) {
        return null;
    }

    const missing = [];
    if (!username) missing.push("TWITCH_USERNAME");
    if (!token) missing.push("TWITCH_TOKEN");
    if (!channels) missing.push("TWITCH_CHANNELS");

    if (missing.length > 0) {
        throw new Error(
            `Incomplete environment configuration: set TWITCH_USERNAME, TWITCH_TOKEN and TWITCH_CHANNELS (comma-separated). Missing: ${missing.join(", ")}.`
        );
    }

    return {
        username,
        token,
        channels: channels.split(",").map((channel) => channel.trim()).filter(Boolean),
    };
};

const loadConfig = ({ env = process.env, configPath = path.join(__dirname, "config.js") } = {}) => {
    const fromEnv = parseEnvConfig(env);
    if (fromEnv) {
        return fromEnv;
    }

    if (!fs.existsSync(configPath)) {
        throw new Error(
            "Configuration not found. Copy config.example.js to config.js and fill in your username, token and channels, " +
            "or set the TWITCH_USERNAME, TWITCH_TOKEN and TWITCH_CHANNELS environment variables."
        );
    }

    // Local, user-supplied config file (see config.example.js).
    return require(configPath);
};

const validateConfig = (rawConfig) => {
    if (!rawConfig || typeof rawConfig !== "object" || Array.isArray(rawConfig)) {
        throw new Error("Configuration must be an object with username, token and channels (see config.example.js).");
    }

    const { username, token, channels } = rawConfig;

    if (typeof username !== "string" || username.trim() === "") {
        throw new Error("You need to provide a username!");
    }
    if (isPlaceholder(username)) {
        throw new Error("Username is still the placeholder from config.example.js — replace it with your Twitch username!");
    }
    const user = username.trim().toLowerCase();
    if (!TWITCH_USERNAME_PATTERN.test(user)) {
        throw new Error(`Invalid Twitch username "${username}": expected 4–25 letters, numbers or underscores.`);
    }

    if (typeof token !== "string" || token.trim() === "") {
        throw new Error("You need to provide a client token!");
    }
    if (isPlaceholder(token)) {
        throw new Error("Token is still the placeholder from config.example.js — replace it with your Twitch auth token!");
    }
    const trimmedToken = token.trim();
    if (/\s/.test(trimmedToken)) {
        throw new Error("Invalid token: the auth token must not contain whitespace.");
    }
    const normalizedToken = trimmedToken.startsWith("oauth:") ? trimmedToken : `oauth:${trimmedToken}`;
    if (normalizedToken.length <= "oauth:".length) {
        throw new Error("You need to provide a client token!");
    }

    if (!Array.isArray(channels)) {
        throw new Error("Channels must be a list, e.g. channels: [\"SomeChannel\", \"OtherChannel\"].");
    }
    const normalizedChannels = [];
    channels.forEach((channel, index) => {
        if (typeof channel !== "string" || channel.trim() === "") {
            throw new Error(`Channel at index ${index} must be a non-empty string.`);
        }
        if (isPlaceholder(channel)) {
            throw new Error(`Channel at index ${index} is still a placeholder from config.example.js — replace it with a real channel name!`);
        }
        const normalized = normalizeChannel(channel);
        if (!normalizedChannels.includes(normalized)) {
            normalizedChannels.push(normalized);
        }
    });
    if (normalizedChannels.length < 1) {
        throw new Error("You need to provide at least one channel!");
    }

    return { username: user, token: normalizedToken, channels: normalizedChannels };
};

const channelLabel = (channel) => (typeof channel === "string" ? channel.replace(/^#+/, "") : "");

const createHandlers = ({ user, channels = [], log = console.log, now = () => new Date() } = {}) => {
    const joinedChannels = new Set();
    const stamp = () => formatTimestamp(now());
    const matchesUser = (name) => typeof name === "string" && name.toLowerCase() === user;

    const handlers = {
        joinedChannels,

        onConnected: (server, port) => {
            log(`${stamp()} Connected to the Twitch server (${server}:${port}).`);
        },

        onLogon: () => {
            log(`${stamp()} Authenticating to Twitch as user "${user}"...`);
        },

        onJoin: (channel, username) => {
            if (!matchesUser(username)) {
                return;
            }
            const label = channelLabel(channel);
            joinedChannels.add(label.toLowerCase());
            log(`${stamp()} Joined channel "${label}".`);
            if (channels.length > 0 && joinedChannels.size === channels.length) {
                log(`${stamp()} Joined all ${channels.length} configured channel(s).`);
            }
        },

        onPart: (channel, username) => {
            if (!matchesUser(username)) {
                return;
            }
            const label = channelLabel(channel);
            joinedChannels.delete(label.toLowerCase());
            log(`${stamp()} Disconnected from channel "${label}".`);
        },

        onSubgift: (channel, username, _streakMonths, recipient) => {
            if (!matchesUser(recipient)) {
                return;
            }
            const gifter = typeof username === "string" && username !== "" ? username : "someone";
            log(`${stamp()} Received a subscription gift from user "${gifter}" in channel "${channelLabel(channel)}"!`);
        },

        // Anonymous gifts arrive as a separate tmi.js event:
        // anonsubgift(channel, streakMonths, recipient, methods, userstate)
        onAnonSubgift: (channel, _streakMonths, recipient) => {
            if (!matchesUser(recipient)) {
                return;
            }
            log(`${stamp()} Received an anonymous subscription gift in channel "${channelLabel(channel)}"!`);
        },

        onReconnect: () => {
            log(`${stamp()} Trying to reconnect to the Twitch server...`);
        },

        onDisconnected: (reason) => {
            const text = reason === undefined || reason === null || reason === "" ? "unknown" : String(reason);
            log(`${stamp()} Disconnected from the Twitch server. Reason: "${text}".`);
        },
    };

    return handlers;
};

const createShutdownHandler = (client, { log = console.log, exit = (code) => process.exit(code), now = () => new Date() } = {}) => {
    let shuttingDown = false;

    return async (signal) => {
        if (shuttingDown) {
            return;
        }
        shuttingDown = true;
        log(`${formatTimestamp(now())} Received ${signal}, disconnecting...`);
        try {
            await client.disconnect();
        } catch {
            // Already disconnected / socket not open — nothing to clean up.
        }
        exit(0);
    };
};

const defaultClientFactory = (options) => new tmi.client(options);

const main = async ({ rawConfig, clientFactory = defaultClientFactory, log = console.log, registerSignals = true, exit } = {}) => {
    const config = validateConfig(rawConfig);

    if (config.channels.length > JOIN_LIMIT_WARNING_THRESHOLD) {
        log(`${formatTimestamp()} Warning: ${config.channels.length} channels configured. Twitch limits how many channels a regular account can join at once, so some joins may fail.`);
    }

    const client = clientFactory({
        connection: {
            reconnect: true,
            secure: true,
        },
        identity: {
            username: config.username,
            password: config.token,
        },
        channels: config.channels,
    });

    const handlers = createHandlers({ user: config.username, channels: config.channels, log });

    client.on("connected", handlers.onConnected);
    client.on("logon", handlers.onLogon);
    client.on("join", handlers.onJoin);
    client.on("part", handlers.onPart);
    client.on("subgift", handlers.onSubgift);
    client.on("anonsubgift", handlers.onAnonSubgift);
    client.on("reconnect", handlers.onReconnect);
    client.on("disconnected", handlers.onDisconnected);

    if (registerSignals) {
        const shutdown = createShutdownHandler(client, { log, exit });
        process.once("SIGINT", () => { shutdown("SIGINT"); });
        process.once("SIGTERM", () => { shutdown("SIGTERM"); });
    }

    try {
        await client.connect();
    } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        throw new Error(`Failed to connect to Twitch. Check your username/token and network connection. Reason: "${reason}".`, { cause: err });
    }

    return { client, config, handlers };
};

if (require.main === module) {
    (async () => {
        try {
            const rawConfig = loadConfig();
            await main({ rawConfig });
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            console.error(`[ERROR] ${message}`);
            process.exit(1);
        }
    })();
}

module.exports = {
    formatTimestamp,
    normalizeChannel,
    parseEnvConfig,
    loadConfig,
    validateConfig,
    createHandlers,
    createShutdownHandler,
    main,
};
