"use strict";

const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const path = require("node:path");
const test = require("node:test");

const {
    formatTimestamp,
    normalizeChannel,
    parseEnvConfig,
    loadConfig,
    validateConfig,
    createHandlers,
    createShutdownHandler,
    main,
} = require("../lurker");

const validConfig = () => ({
    username: "SomeUser",
    token: "oauth:abc123",
    channels: ["SomeChannel"],
});

// --- validateConfig -------------------------------------------------------

test("validateConfig normalises username, token and channels", () => {
    const config = validateConfig({
        username: "  SomeUser ",
        token: "abc123",
        channels: ["#SomeChannel", " otherchannel ", "SOMECHANNEL"],
    });

    assert.equal(config.username, "someuser");
    assert.equal(config.token, "oauth:abc123");
    assert.deepEqual(config.channels, ["somechannel", "otherchannel"]);
});

test("validateConfig keeps an existing oauth: prefix", () => {
    assert.equal(validateConfig(validConfig()).token, "oauth:abc123");
});

test("validateConfig rejects missing or placeholder values", () => {
    assert.throws(() => validateConfig({ ...validConfig(), username: "" }), /username/i);
    assert.throws(() => validateConfig({ ...validConfig(), username: "<YOUR-TWITCH-USERNAME>" }), /placeholder/i);
    assert.throws(() => validateConfig({ ...validConfig(), username: 42 }), /username/i);
    assert.throws(() => validateConfig({ ...validConfig(), token: "" }), /token/i);
    assert.throws(() => validateConfig({ ...validConfig(), token: "<YOUR-TWITCH-AUTH-TOKEN>" }), /placeholder/i);
    assert.throws(() => validateConfig({ ...validConfig(), token: "oauth:" }), /token/i);
    assert.throws(() => validateConfig(null), /object/i);
});

test("validateConfig rejects invalid channels", () => {
    assert.throws(() => validateConfig({ ...validConfig(), channels: "somechannel" }), /list/i);
    assert.throws(() => validateConfig({ ...validConfig(), channels: [] }), /at least one channel/i);
    assert.throws(() => validateConfig({ ...validConfig(), channels: [""] }), /non-empty/i);
    assert.throws(() => validateConfig({ ...validConfig(), channels: [42] }), /non-empty/i);
    assert.throws(() => validateConfig({ ...validConfig(), channels: ["<CHANNEL-1>"] }), /placeholder/i);
});

// --- loadConfig / parseEnvConfig ------------------------------------------

test("parseEnvConfig returns null when no env vars are set", () => {
    assert.equal(parseEnvConfig({}), null);
});

test("parseEnvConfig builds config from environment variables", () => {
    const config = parseEnvConfig({
        TWITCH_USERNAME: "SomeUser",
        TWITCH_TOKEN: "oauth:abc123",
        TWITCH_CHANNELS: "OneChannel, TwoChannel",
    });

    assert.deepEqual(config, {
        username: "SomeUser",
        token: "oauth:abc123",
        channels: ["OneChannel", "TwoChannel"],
    });
});

test("parseEnvConfig rejects partial environment configuration", () => {
    assert.throws(() => parseEnvConfig({ TWITCH_USERNAME: "someuser" }), /TWITCH_TOKEN.*TWITCH_CHANNELS/);
});

test("loadConfig gives a friendly error when config.js is missing", () => {
    assert.throws(
        () => loadConfig({ env: {}, configPath: path.join(__dirname, "does-not-exist.js") }),
        /Copy config\.example\.js to config\.js/
    );
});

// --- formatting / normalisation -------------------------------------------

test("formatTimestamp formats local time as [yyyy-mm-dd HH:MM:ss]", () => {
    assert.equal(formatTimestamp(new Date(2024, 0, 2, 3, 4, 5)), "[2024-01-02 03:04:05]");
});

test("normalizeChannel trims, strips # and lowercases", () => {
    assert.equal(normalizeChannel("  #SomeChannel "), "somechannel");
});

// --- event handlers --------------------------------------------------------

const makeHandlers = (overrides = {}) => {
    const lines = [];
    const handlers = createHandlers({
        user: "someuser",
        channels: ["one", "two"],
        log: (line) => lines.push(line),
        now: () => new Date(2024, 0, 2, 3, 4, 5),
        ...overrides,
    });
    return { handlers, lines };
};

test("onJoin logs only for the bot user and summarises completion", () => {
    const { handlers, lines } = makeHandlers();

    handlers.onJoin("#one", "someoneelse");
    assert.equal(lines.length, 0);

    handlers.onJoin("#one", "SomeUser");
    handlers.onJoin("#two", "someuser");

    assert.match(lines[0], /Joined channel "one"/);
    assert.match(lines[1], /Joined channel "two"/);
    assert.match(lines[2], /Joined all 2 configured channel\(s\)/);
});

test("onSubgift logs gifts to the bot user, case-insensitively", () => {
    const { handlers, lines } = makeHandlers();

    handlers.onSubgift("#one", "gifter", 3, "SomeUser");
    handlers.onSubgift("#one", "gifter", 3, "otheruser");

    assert.equal(lines.length, 1);
    assert.match(lines[0], /subscription gift from user "gifter" in channel "one"/);
});

test("onSubgift does not throw when recipient is missing", () => {
    const { handlers, lines } = makeHandlers();

    assert.doesNotThrow(() => handlers.onSubgift("#one", "gifter", 3, undefined));
    assert.doesNotThrow(() => handlers.onSubgift("#one", "gifter", 3, null));
    assert.equal(lines.length, 0);
});

test("onAnonSubgift logs anonymous gifts to the bot user", () => {
    const { handlers, lines } = makeHandlers();

    handlers.onAnonSubgift("#one", 3, "someuser");
    handlers.onAnonSubgift("#one", 3, "otheruser");

    assert.equal(lines.length, 1);
    assert.match(lines[0], /anonymous subscription gift in channel "one"/);
});

test("onPart only logs when the bot user parts", () => {
    const { handlers, lines } = makeHandlers();

    handlers.onPart("#one", "someoneelse");
    handlers.onPart("#one", "someuser");

    assert.equal(lines.length, 1);
    assert.match(lines[0], /Disconnected from channel "one"/);
});

// --- shutdown --------------------------------------------------------------

test("shutdown handler disconnects once and exits 0", async () => {
    let disconnects = 0;
    let exitCode = null;
    const shutdown = createShutdownHandler(
        { disconnect: async () => { disconnects += 1; } },
        { log: () => {}, exit: (code) => { exitCode = code; } }
    );

    await shutdown("SIGTERM");
    await shutdown("SIGTERM");

    assert.equal(disconnects, 1);
    assert.equal(exitCode, 0);
});

// --- main ------------------------------------------------------------------

class FakeClient extends EventEmitter {
    async connect() {
        return ["irc-ws.chat.twitch.tv", 443];
    }

    async disconnect() {
        return ["irc-ws.chat.twitch.tv", 443];
    }
}

test("main wires handlers and connects with normalised config", async () => {
    let seenOptions = null;
    const fakeClient = new FakeClient();

    const { client, config } = await main({
        rawConfig: { username: "SomeUser", token: "abc123", channels: ["#One"] },
        clientFactory: (options) => {
            seenOptions = options;
            return fakeClient;
        },
        log: () => {},
        registerSignals: false,
    });

    assert.equal(client, fakeClient);
    assert.equal(config.username, "someuser");
    assert.equal(seenOptions.identity.username, "someuser");
    assert.equal(seenOptions.identity.password, "oauth:abc123");
    assert.deepEqual(seenOptions.channels, ["one"]);
    assert.ok(fakeClient.listenerCount("subgift") >= 1);
    assert.ok(fakeClient.listenerCount("anonsubgift") >= 1);
    assert.ok(fakeClient.listenerCount("join") >= 1);
});

test("main wraps connection failures in a friendly error", async () => {
    class FailingClient extends EventEmitter {
        async connect() {
            throw "Connection refused";
        }
    }

    await assert.rejects(
        () => main({
            rawConfig: validConfig(),
            clientFactory: () => new FailingClient(),
            log: () => {},
            registerSignals: false,
        }),
        /Failed to connect to Twitch/
    );
});
