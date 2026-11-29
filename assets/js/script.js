const proxyInput = document.getElementById("proxy-input");
const clearInputBtn = document.getElementById("clear-input-button");
const errorOutput = document.getElementById("error-output");
const outputSection = document.getElementById("output-section");
const yamlOutput = document.getElementById("yaml-output");
const outputActions = document.querySelector(".output-actions");
const yamlLabel = document.getElementById("yaml-output-label");
const protocolBadge = document.getElementById("detected-protocol-badge");

const CHECK_ICON_SVG = `
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="20 6 9 17 4 12"></polyline>
    </svg>
`;

function updateClearButtonState() {
    if (!clearInputBtn || !proxyInput) return;
    clearInputBtn.classList.toggle("visible", proxyInput.value.length > 0);
}

function clearInput() {
    proxyInput.value = "";
    updateClearButtonState();
    hideError();
    outputSection.style.display = "none";
    yamlOutput.style.display = "none";
    outputActions.style.display = "none";
    yamlLabel.style.display = "none";
    yamlOutput.value = "";
    proxyInput.focus();
}

function showError(message) {
    errorOutput.textContent = message;
    errorOutput.style.display = "block";
    outputSection.style.display = "none";
    yamlOutput.style.display = "none";
    outputActions.style.display = "none";
    yamlLabel.style.display = "none";
}

function hideError() {
    errorOutput.style.display = "none";
}

function setTemporaryButtonFeedback(button, label, duration) {
    if (!button.dataset.originalHtml) {
        button.dataset.originalHtml = button.innerHTML;
    }
    if (button._feedbackTimer) {
        clearTimeout(button._feedbackTimer);
    }

    button.innerHTML = `<span class="button-icon-group">${CHECK_ICON_SVG}<span>${label}</span></span>`;
    button.classList.add("copied");

    button._feedbackTimer = setTimeout(() => {
        button.innerHTML = button.dataset.originalHtml;
        button.classList.remove("copied");
        button._feedbackTimer = null;
    }, duration);
}

function fallbackCopy(text) {
    const tempInput = document.createElement("textarea");
    tempInput.value = text;
    tempInput.style.position = "fixed";
    tempInput.style.opacity = "0";
    document.body.appendChild(tempInput);
    tempInput.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(tempInput);
    if (!ok) {
        throw new Error("execCommand copy failed");
    }
}

async function copyToClipboard(text, button) {
    if (!text) return;
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
        } else {
            fallbackCopy(text);
        }
        setTemporaryButtonFeedback(button, "Скопировано!", 1500);
    } catch (err) {
        try {
            fallbackCopy(text);
            setTemporaryButtonFeedback(button, "Скопировано!", 1500);
        } catch (fallbackErr) {
            showError("Не удалось скопировать текст. Используйте Ctrl+C.");
            console.error("Ошибка при копировании:", fallbackErr);
        }
    }
}

function pasteFromClipboard(button) {
    const targetId = button.dataset.targetId;
    const inputField = document.getElementById(targetId);

    if (navigator.clipboard && navigator.clipboard.readText) {
        navigator.clipboard
            .readText()
            .then((text) => {
                inputField.value = text;
                updateClearButtonState();
                handleGenerate();
                setTemporaryButtonFeedback(button, "Вставлено!", 1000);
            })
            .catch(() => {
                showError("Не удалось получить доступ к буферу обмена. Вставьте ключ вручную.");
            });
    } else {
        showError("Ваш браузер не поддерживает автоматическую вставку из буфера обмена.");
    }
}

function parseProxy(proxyUrl) {
    try {
        hideError();

        const isVless = proxyUrl.startsWith("vless://");
        const isHysteria2 = proxyUrl.startsWith("hysteria2://");

        if (!isVless && !isHysteria2) {
            throw new Error('Ключ должен начинаться с "vless://" или "hysteria2://"');
        }

        const protocol = isVless ? "vless" : "hysteria2";
        const parts = proxyUrl.split("#");
        const urlString = parts[0];
        const proxyName = parts[1] ? decodeURIComponent(parts[1]) : (isVless ? "VLESS" : "HYSTERIA2");

        const url = new URL(urlString);
        const userInfo = url.username;
        const hostname = url.hostname;
        const port = url.port || (isVless ? "443" : "8443");

        if (!userInfo || !hostname) {
            throw new Error("Не удалось извлечь учетные данные или адрес сервера.");
        }

        const params = url.searchParams;
        const result = {
            protocol: protocol,
            name: proxyName,
            server: hostname,
            port: port,
            credentials: userInfo,
            sni: params.get("sni") || hostname,
            fp: params.get("fp") || "chrome"
        };

        if (isVless) {
            result.pbk = params.get("pbk") || "";
            result.sid = params.get("sid") || "";
            result.flow = params.get("flow") || "xtls-rprx-vision";
        } else if (isHysteria2) {
            result.obfs = params.get("obfs") || "";
            result.obfsPassword = params.get("obfs-password") || "";
            result.alpn = params.get("alpn") || "h3";
        }

        return result;
    } catch (error) {
        console.error("Ошибка парсинга:", error);
        showError("Ошибка парсинга ключа: " + error.message);
        return null;
    }
}

function generateYaml(data) {
    if (!data.credentials || !data.server || !data.port) {
        showError("Недостаточно данных для генерации YAML.");
        return null;
    }

    let proxyConfig = "";

    // Блок для VLESS
    if (data.protocol === "vless") {
        proxyConfig = `
  - name: "${data.name}"
    type: vless
    server: ${data.server}
    port: ${data.port}
    uuid: "${data.credentials}"
    flow: ${data.flow}
    network: tcp
    udp: true
    tls: true
    servername: "${data.sni}"
    reality-opts:
      public-key: "${data.pbk}"
      short-id: "${data.sid}"
    client-fingerprint: ${data.fp}`;
    }
    // Блок для Hysteria2
    else if (data.protocol === "hysteria2") {
        let obfsConfig = "";
        if (data.obfs) {
            obfsConfig = `
    obfs: ${data.obfs}
    obfs-password: "${data.obfsPassword}"`;
        }
        proxyConfig = `
  - name: "${data.name}"
    type: hysteria2
    server: ${data.server}
    port: ${data.port}
    password: "${data.credentials}"
    sni: "${data.sni}"
    client-fingerprint: ${data.fp}
    alpn:
      - ${data.alpn}
    skip-cert-verify: false${obfsConfig}`;
    }

    const yamlTemplate = `mixed-port: 7890
allow-lan: false
tcp-concurrent: true
enable-process: true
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
    - 192.168.0.0/16
    - fc00::/7
tun:
  enable: true
  stack: gvisor
  auto-route: true
  auto-detect-interface: true
  dns-hijack:
    - any:53
    - tcp://any:53
  strict-route: true
dns:
  enable: true
  prefer-h3: false
  use-hosts: true
  use-system-hosts: true
  ipv6: false
  enhanced-mode: fake-ip
  fake-ip-range: 198.18.0.1/16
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

proxies:${proxyConfig}

proxy-groups:
  - name: "PROXY"
    type: select
    proxies:
      - "${data.name}"
      - "DIRECT"

rules:
  # Пропишите правила здесь
  - DOMAIN-SUFFIX,local,DIRECT
  - IP-CIDR,127.0.0.0/8,DIRECT
  - IP-CIDR,172.16.0.0/12,DIRECT
  - IP-CIDR,192.168.0.0/16,DIRECT
  - IP-CIDR,10.0.0.0/8,DIRECT
  - IP-CIDR,17.0.0.0/8,DIRECT
  - IP-CIDR,100.64.0.0/10,DIRECT

  - GEOSITE,category-ads-all,REJECT
  - GEOSITE,win-spy,REJECT

  - MATCH,DIRECT`;

    return yamlTemplate;
}

function downloadYaml() {
    const yamlContent = yamlOutput.value;
    if (!yamlContent) {
        showError("Нет данных для скачивания. Сначала сгенерируйте YAML.");
        return;
    }

    const blob = new Blob([yamlContent], { type: "text/yaml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url;
    a.download = "proxy_config.yaml";

    document.body.appendChild(a);
    a.click();

    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

function handleGenerate() {
    const proxyUrl = proxyInput.value.trim();
    if (!proxyUrl) {
        showError("Пожалуйста, введите ключ VLESS или Hysteria2.");
        return;
    }

    const parsedData = parseProxy(proxyUrl);
    if (parsedData) {
        const yaml = generateYaml(parsedData);
        if (yaml) {
            yamlOutput.value = yaml.trim();
            if (protocolBadge) {
                protocolBadge.textContent = parsedData.protocol === "vless" ? "VLESS • REALITY" : "HYSTERIA2";
            }
            outputSection.style.display = "flex";
            yamlOutput.style.display = "block";
            outputActions.style.display = "flex";
            yamlLabel.style.display = "block";
        }
    }
}

if (proxyInput) {
    proxyInput.addEventListener("input", updateClearButtonState);
    proxyInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            handleGenerate();
        }
    });
}

/* Оптимизированный трекинг свечения курсора и карточек через rAF */
(() => {
    const hasHover = window.matchMedia("(hover: hover)").matches;
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!hasHover || prefersReducedMotion) return;

    const spotlight = document.getElementById("spotlight");
    let mouseX = 0;
    let mouseY = 0;
    let spotlightRafPending = false;

    window.addEventListener("mousemove", (e) => {
        mouseX = e.clientX;
        mouseY = e.clientY;
        if (!spotlightRafPending && spotlight) {
            spotlightRafPending = true;
            requestAnimationFrame(() => {
                spotlight.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0)`;
                spotlightRafPending = false;
            });
        }
    }, { passive: true });

    const cards = document.querySelectorAll("[data-glow-card]");
    const invalidateRects = () => {
        cards.forEach((card) => { card._cachedRect = null; });
    };

    window.addEventListener("resize", invalidateRects, { passive: true });
    window.addEventListener("scroll", invalidateRects, { passive: true });

    cards.forEach((card) => {
        let cardX = 0;
        let cardY = 0;
        let cardRafPending = false;

        card.addEventListener("mouseenter", () => {
            card._cachedRect = card.getBoundingClientRect();
        }, { passive: true });

        card.addEventListener("mousemove", (e) => {
            if (!card._cachedRect) {
                card._cachedRect = card.getBoundingClientRect();
            }
            cardX = e.clientX - card._cachedRect.left;
            cardY = e.clientY - card._cachedRect.top;
            if (!cardRafPending) {
                cardRafPending = true;
                requestAnimationFrame(() => {
                    card.style.setProperty("--card-x", `${cardX}px`);
                    card.style.setProperty("--card-y", `${cardY}px`);
                    cardRafPending = false;
                });
            }
        }, { passive: true });
    });
})();
