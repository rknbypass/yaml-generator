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
    clearOutput();
    proxyInput.focus();
}

function clearOutput() {
    outputSection.style.display = "none";
    yamlOutput.value = "";
}

function showError(message) {
    errorOutput.textContent = message;
    errorOutput.style.display = "block";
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
        clearOutput();
        showError("Пожалуйста, введите ключ VLESS или Hysteria 2.");
        return;
    }
    try {
        const proxy = parseProxy(proxyUrl);
        yamlOutput.value = generateYaml(proxy);
        protocolBadge.textContent = proxy.type === "vless"
            ? (proxy["reality-opts"] ? "VLESS • REALITY" : (proxy.tls ? "VLESS • TLS" : "VLESS"))
            : "HYSTERIA 2";
        hideError();
        outputSection.style.display = "flex";
        yamlOutput.style.display = "block";
        outputActions.style.display = "flex";
        yamlLabel.style.display = "block";
    } catch (error) {
        clearOutput();
        showError(error.message);
    }
}

if (proxyInput) {
    proxyInput.addEventListener("input", () => {
        updateClearButtonState();
        clearOutput();
        hideError();
    });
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
