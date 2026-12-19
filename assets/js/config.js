function parseProxy(proxyUri) {
    const uri = proxyUri.trim();
    const parts = /^(vless|hysteria2|hy2):\/\/([^/?#]+)(.*)$/i.exec(uri);
    if (!parts || /[\t\r\n]/.test(uri)) {
        throw new Error("Введите одну ссылку vless://, hysteria2:// или hy2://.");
    }

    const [, scheme, authority, suffix] = parts;
    const type = scheme.toLowerCase() === "vless" ? "vless" : "hysteria2";
    const authEnd = authority.lastIndexOf("@");
    if (authEnd < 1) {
        throw new Error("В ссылке отсутствуют данные авторизации.");
    }

    const endpoint = /^(\[[^\]]+\]|[^:[\]\\\s]+)(?::([^:]+))?$/.exec(authority.slice(authEnd + 1));
    if (!endpoint || endpoint[1].includes("@")) {
        throw new Error("Проверьте адрес и порт сервера. Для IPv6 используйте квадратные скобки.");
    }

    const [, host, portString = "443"] = endpoint;
    let url;
    let server;
    let credentials;
    let name;
    try {
        server = new URL("https://" + host + "/").hostname.replace(/^\[|\]$/g, "");
        url = new URL("https://proxy.invalid" + suffix);
        credentials = decodeURIComponent(authority.slice(0, authEnd));
        name = decodeURIComponent(url.hash.slice(1)).trim();
        decodeURIComponent(url.search);
    } catch {
        throw new Error("В ссылке указан неверный адрес или повреждённое URL-кодирование.");
    }
    if (!credentials || (url.pathname !== "/" && url.pathname !== "")) {
        throw new Error("Проверьте данные авторизации и формат ссылки.");
    }
    const portRanges = portString.split(",");
    if (type === "vless" && (portRanges.length !== 1 || portString.includes("-"))) {
        throw new Error("Для VLESS требуется один порт.");
    }
    for (const range of portRanges) {
        const match = /^([0-9]{1,5})(?:-([0-9]{1,5}))?$/.exec(range);
        if (!match || Number(match[1]) < 1 || Number(match[2] ?? match[1]) > 65535 ||
            Number(match[1]) > Number(match[2] ?? match[1])) {
            throw new Error("Укажите порт от 1 до 65535 или корректный диапазон портов Hysteria 2.");
        }
    }

    name = name || type.toUpperCase();
    if (/^(PROXY|DIRECT|REJECT|REJECT-DROP|REJECT-TINYGIF|PASS|COMPATIBLE|GLOBAL)$/i.test(name)) {
        name = name + " (узел)";
    }
    const proxy = { name, type, server, port: Number(portRanges[0].split("-")[0]) };
    if (type === "vless") {
        configureVless(proxy, credentials, url.searchParams);
    } else {
        configureHysteria(proxy, credentials, url.searchParams);
        if (portRanges.length > 1 || portString.includes("-")) {
            proxy.ports = portString;
        }
    }
    return proxy;
}

function configureVless(proxy, credentials, params) {
    const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(credentials);
    if (!uuid && new TextEncoder().encode(credentials).length >= 30) {
        throw new Error("В ссылке VLESS указан некорректный идентификатор пользователя.");
    }
    const publicKey = params.get("pbk");
    const security = params.get("security") || (publicKey ? "reality" : "none");
    const transport = params.get("type") || "tcp";
    const headerType = params.get("headerType") || "none";
    const flow = params.get("flow");
    if (!["none", "tls", "reality"].includes(security)) {
        throw new Error("Режим защиты из ссылки VLESS не поддерживается.");
    }
    if (!["tcp", "raw", "ws", "httpupgrade", "grpc", "http", "h2", "xhttp"].includes(transport) ||
        !["none", "http"].includes(headerType) ||
        (headerType === "http" && !["tcp", "raw"].includes(transport))) {
        throw new Error("Транспорт из ссылки VLESS не поддерживается.");
    }
    if (flow && (flow !== "xtls-rprx-vision" || !["tcp", "raw"].includes(transport) ||
        security === "none" || headerType !== "none")) {
        throw new Error("Для xtls-rprx-vision требуется TCP с TLS или REALITY.");
    }
    if (["extra", "fm", "pqv", "authority"].some((key) => params.get(key)) ||
        (transport === "grpc" && !["", "gun"].includes(params.get("mode") || ""))) {
        throw new Error("В ссылке VLESS есть дополнительные параметры, которые генератор не поддерживает.");
    }
    if (publicKey && security !== "reality") {
        throw new Error("Ключ REALITY указан для другого режима защиты.");
    }

    proxy.uuid = credentials;
    proxy.udp = true;
    proxy.tls = security !== "none";
    if (flow) proxy.flow = flow;
    const encryption = params.get("encryption");
    if (encryption && encryption !== "none") proxy.encryption = encryption;
    const packetEncoding = params.get("packetEncoding");
    if (packetEncoding && packetEncoding !== "none") {
        if (!["packet", "packetaddr", "xudp"].includes(packetEncoding)) {
            throw new Error("В ссылке указано неподдерживаемое кодирование UDP.");
        }
        proxy["packet-encoding"] = packetEncoding === "packet" ? "packetaddr" : packetEncoding;
    }
    if (proxy.tls) {
        setTlsOptions(proxy, params, {
            sniField: "servername",
            insecureParam: "allowInsecure",
            pinParam: "pcs"
        });
        if (params.get("vcn")) proxy["name-cert-verify"] = params.get("vcn");
        if (params.get("fp") || security === "reality") {
            proxy["client-fingerprint"] = params.get("fp") || "chrome";
        }
    }
    if (security === "reality") {
        const shortId = params.get("sid") || "";
        if (!/^[a-z0-9_-]{43}=?$/i.test(publicKey || "") || !/^(?:[a-f0-9]{2}){0,8}$/i.test(shortId)) {
            throw new Error("Проверьте публичный ключ и short ID узла REALITY.");
        }
        proxy["reality-opts"] = { "public-key": publicKey, "short-id": shortId };
    }

    const path = params.get("path") || "/";
    const host = params.get("host");
    if (["ws", "httpupgrade"].includes(transport)) {
        const options = { path };
        if (host) options.headers = { Host: host };
        const earlyData = params.get("ed");
        if (earlyData !== null && (!/^\d+$/.test(earlyData) || !Number.isSafeInteger(Number(earlyData)))) {
            throw new Error("В ссылке указан некорректный размер ранних данных WebSocket.");
        }
        if (transport === "httpupgrade") {
            options["v2ray-http-upgrade"] = true;
            if (Number(earlyData) > 0) options["v2ray-http-upgrade-fast-open"] = true;
        } else if (Number(earlyData) > 0) {
            options["max-early-data"] = Number(earlyData);
            options["early-data-header-name"] = "Sec-WebSocket-Protocol";
        }
        if (params.get("eh")) options["early-data-header-name"] = params.get("eh");
        proxy.network = "ws";
        proxy["ws-opts"] = options;
    } else if (transport === "grpc") {
        proxy.network = "grpc";
        proxy["grpc-opts"] = { "grpc-service-name": params.get("serviceName") || "" };
    } else if (transport === "xhttp") {
        proxy.network = "xhttp";
        proxy["xhttp-opts"] = { path, ...(host && { host }) };
        if (params.get("mode")) proxy["xhttp-opts"].mode = params.get("mode");
    } else if (transport === "http" || transport === "h2") {
        proxy.network = "h2";
        proxy["h2-opts"] = { path, ...(host && { host: host.split(",") }) };
    } else if (headerType === "http") {
        proxy.network = "http";
        proxy["http-opts"] = {
            path: [path],
            ...(host && { headers: { Host: host.split(",") } })
        };
    } else {
        proxy.network = "tcp";
    }
}

function configureHysteria(proxy, credentials, params) {
    proxy.password = credentials;
    setTlsOptions(proxy, params, {
        sniField: "sni",
        insecureParam: "insecure",
        pinParam: "pinSHA256"
    });
    const obfs = params.get("obfs");
    const obfsPassword = params.get("obfs-password");
    if (obfs || obfsPassword) {
        if (!["salamander", "gecko"].includes(obfs) || !obfsPassword) {
            throw new Error("Проверьте тип обфускации Hysteria 2 и её пароль.");
        }
        proxy.obfs = obfs;
        proxy["obfs-password"] = obfsPassword;
    }
}

function setTlsOptions(proxy, params, { sniField, insecureParam, pinParam }) {
    if (params.get("sni")) proxy[sniField] = params.get("sni");
    const alpn = params.get("alpn");
    if (alpn) {
        proxy.alpn = alpn.split(",").map((value) => value.trim()).filter(Boolean);
        if (!proxy.alpn.length) throw new Error("В ссылке указан пустой список ALPN.");
    }
    const insecure = params.get(insecureParam);
    if (insecure !== null) {
        if (!["0", "1", "false", "true"].includes(insecure)) {
            throw new Error("В ссылке указан некорректный параметр проверки сертификата.");
        }
        proxy["skip-cert-verify"] = insecure === "1" || insecure === "true";
    }
    const pin = params.get(pinParam);
    if (pin) {
        const fingerprint = pin.replace(/:/g, "").toLowerCase();
        if (!/^[a-f0-9]{64}$/.test(fingerprint)) {
            throw new Error("Отпечаток сертификата должен содержать 64 шестнадцатеричные цифры.");
        }
        proxy.fingerprint = fingerprint;
    }
    if (params.get("ech")) proxy["ech-opts"] = { enable: true, config: params.get("ech") };
}

function yamlScalar(value) {
    return JSON.stringify(value).replace(/[\u007f-\u009f\u2028\u2029]/g, (character) =>
        "\\u" + character.charCodeAt(0).toString(16).padStart(4, "0")
    );
}

function yamlFields(object, indent) {
    const padding = " ".repeat(indent);
    return Object.entries(object).map(([key, value]) => {
        if (typeof value === "object" && !Array.isArray(value)) {
            return padding + key + ":\n" + yamlFields(value, indent + 2);
        }
        return padding + key + ": " + yamlScalar(value);
    }).join("\n");
}

function generateYaml({ name, ...options }) {
    return `mixed-port: 7890
allow-lan: false
tcp-concurrent: true
find-process-mode: always
mode: rule
log-level: info
ipv6: false
keep-alive-interval: 30
unified-delay: true
profile:
  store-selected: true
  store-fake-ip: true
sniffer:
  enable: true
  force-dns-mapping: true
  parse-pure-ip: true
  override-destination: false
  sniff:
    HTTP:
      ports:
        - 80
        - 8080-8880
      override-destination: true
    TLS:
      ports:
        - 443
        - 8443
  skip-dst-address:
    - 0.0.0.0/8
    - 10.0.0.0/8
    - 127.0.0.0/8
    - 172.16.0.0/12
    - 192.168.0.0/16
    - fc00::/7
dns:
  enable: true
  prefer-h3: false
  use-hosts: true
  use-system-hosts: true
  ipv6: false
  enhanced-mode: fake-ip
  fake-ip-range: 198.18.0.1/16
  fake-ip-filter:
    - '+.local'
    - '+.lan'
  nameserver-policy:
    '+.local': system
    '+.lan': system
  default-nameserver:
    - 77.88.8.8
    - 94.140.14.14
  proxy-server-nameserver:
    - https://1.1.1.1/dns-query
    - https://8.8.8.8/dns-query
  nameserver:
    - https://1.1.1.1/dns-query
    - https://8.8.8.8/dns-query
    - https://94.140.14.14/dns-query
geodata-mode: true
geo-auto-update: true
geo-update-interval: 24

proxies:
  - name: ${yamlScalar(name)}
${yamlFields(options, 4)}

proxy-groups:
  - name: "PROXY"
    type: select
    proxies:
      - ${yamlScalar(name)}
      - "DIRECT"

rules:
  # DIRECT · Локальные домены и сети
  - DOMAIN-SUFFIX,local,DIRECT
  - DOMAIN-SUFFIX,lan,DIRECT
  - IP-CIDR,127.0.0.0/8,DIRECT,no-resolve
  - IP-CIDR,10.0.0.0/8,DIRECT,no-resolve
  - IP-CIDR,172.16.0.0/12,DIRECT,no-resolve
  - IP-CIDR,192.168.0.0/16,DIRECT,no-resolve
  - IP-CIDR,100.64.0.0/10,DIRECT,no-resolve

  # REJECT · Реклама и телеметрия
  - GEOSITE,category-ads-all,REJECT
  - GEOSITE,win-spy,REJECT

  # PROXY · Добавьте здесь свои правила
  # - DOMAIN-SUFFIX,example.org,PROXY

  # DIRECT · Остальной трафик
  - MATCH,DIRECT
`;
}
