const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../assets/js/config.js"), "utf8");
const { parseProxy, generateYaml } = vm.runInNewContext(
    source + "\n({ parseProxy, generateYaml })",
    { URL, TextEncoder }
);

const uuid = "12c4962e-397c-4cc4-95d2-a02c48fce93d";
const vless = "vless://" + uuid + "@node.example:443";
const publicKey = "A".repeat(43);

test("plain VLESS does not acquire TLS, REALITY, or Vision", () => {
    const proxy = parseProxy(vless);
    assert.equal(proxy.tls, false);
    assert.equal(proxy.network, "tcp");
    assert.equal(proxy.flow, undefined);
    assert.equal(proxy["reality-opts"], undefined);
    assert.equal(parseProxy("vless://custom-vless-id@node.example:443").uuid, "custom-vless-id");
});

test("VLESS REALITY keeps its public key, short ID, and explicit flow", () => {
    const proxy = parseProxy(vless + "?security=reality&pbk=" + publicKey +
        "&sid=0123&flow=xtls-rprx-vision&sni=front.example&fp=firefox");
    assert.equal(proxy["reality-opts"]["public-key"], publicKey);
    assert.equal(proxy["reality-opts"]["short-id"], "0123");
    assert.equal(proxy.flow, "xtls-rprx-vision");
    assert.equal(proxy.servername, "front.example");
    assert.equal(proxy["client-fingerprint"], "firefox");
});

test("VLESS WebSocket with TLS preserves transport and TLS parameters", () => {
    const proxy = parseProxy(vless +
        "?type=ws&security=tls&path=%2Fsocket%3Fa%3Db&host=front.example&ed=2048&alpn=h2%2Chttp%2F1.1");
    assert.equal(proxy.network, "ws");
    assert.equal(proxy.tls, true);
    assert.equal(proxy["ws-opts"].path, "/socket?a=b");
    assert.equal(proxy["ws-opts"].headers.Host, "front.example");
    assert.equal(proxy["ws-opts"]["max-early-data"], 2048);
    assert.equal(proxy.alpn.join(","), "h2,http/1.1");
});

test("VLESS maps gRPC, HTTP Upgrade, and XHTTP to their Mihomo options", () => {
    assert.equal(parseProxy(vless + "?type=grpc&serviceName=my%2Fservice")["grpc-opts"]["grpc-service-name"], "my/service");
    const upgrade = parseProxy(vless + "?type=httpupgrade&ed=1");
    assert.equal(upgrade.network, "ws");
    assert.equal(upgrade["ws-opts"]["v2ray-http-upgrade"], true);
    assert.equal(upgrade["ws-opts"]["v2ray-http-upgrade-fast-open"], true);
    assert.equal(parseProxy(vless + "?type=xhttp&mode=packet-up")["xhttp-opts"].mode, "packet-up");
});

test("Hysteria 2 accepts hy2, defaults to 443, and decodes the whole auth component", () => {
    const proxy = parseProxy("hy2://user:p%40ss%3Aword@node.example");
    assert.equal(proxy.type, "hysteria2");
    assert.equal(proxy.password, "user:p@ss:word");
    assert.equal(proxy.port, 443);
    assert.equal(proxy["skip-cert-verify"], undefined);
});

test("Hysteria 2 preserves IPv6, port hopping, and handshake parameters", () => {
    const pin = "ab".repeat(32);
    const proxy = parseProxy("hysteria2://p@[2001:db8::1]:443,2000-3000/?" +
        "sni=front.example&obfs=salamander&obfs-password=abc%23xyz&insecure=1&pinSHA256=" + pin);
    assert.equal(proxy.server, "2001:db8::1");
    assert.equal(proxy.port, 443);
    assert.equal(proxy.ports, "443,2000-3000");
    assert.equal(proxy["obfs-password"], "abc#xyz");
    assert.equal(proxy["skip-cert-verify"], true);
    assert.equal(proxy.fingerprint, pin);
});

test("YAML quotes string values and isolates user data from the template", () => {
    const yaml = generateYaml(parseProxy("hy2://true@node.example#name%22%5C%0Arules%3A%20%23"));
    assert.match(yaml, /name: "name\\"\\\\\\nrules: #"/);
    assert.match(yaml, /password: "true"/);
    assert.equal((yaml.match(/^rules:/gm) || []).length, 1);
    assert.match(generateYaml(parseProxy(vless + "#PROXY")), /name: "PROXY \(узел\)"/);
});

test("template lets the app manage TUN and checks ads before user rules", () => {
    const yaml = generateYaml(parseProxy(vless));
    assert.doesNotMatch(yaml, /^(tun:|\s+dns-hijack:)|17\.0\.0\.0\/8/m);
    const local = yaml.indexOf("IP-CIDR,10.0.0.0/8,DIRECT,no-resolve");
    const ads = yaml.indexOf("GEOSITE,category-ads-all,REJECT");
    const custom = yaml.indexOf("# - DOMAIN-SUFFIX,example.org,PROXY");
    assert.ok(local >= 0 && local < ads && ads < custom);
    assert.match(yaml, /- MATCH,DIRECT\n$/);
});

test("invalid links and unsupported settings fail before creating YAML", () => {
    const invalid = [
        "https://node.example",
        "vless://this-id-is-too-long-and-is-not-a-uuid@node.example:443",
        vless + "?security=reality",
        vless + "?security=tls&type=kcp",
        vless + "?type=grpc&mode=multi",
        vless + "?type=xhttp&extra=%7B%22headers%22%3A%7B%7D%7D",
        vless + "?security=tls&sni=%FF",
        "hy2://secret@node.example:0",
        "hy2://secret@node.example:8444-8443",
        "hy2://secret@node.example?obfs=salamander",
        "hy2://secret@node.example?pinSHA256=invalid"
    ];
    for (const uri of invalid) {
        assert.throws(() => parseProxy(uri), (error) =>
            error.name === "Error" && !error.message.includes("secret"));
    }
});
