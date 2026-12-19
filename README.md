<div align="center">
<img src="https://capsule-render.vercel.app/api?type=rect&color=0:181825,100:2a243d&height=130&section=header&text=YAML%20Generator&fontSize=36&fontColor=fab387&fontAlignY=42&desc=Convert%20VLESS%20%2F%20Hysteria%202%20URIs%20into%20ready-to-use%20proxy%20configs&descSize=14&descAlignY=68&descColor=cdd6f4" width="100%" />
</div>

## Что это?

Страница преобразует одну ссылку VLESS или Hysteria 2 в YAML-профиль для Mihomo и клиентов на его основе, например Clash Verge Rev. Ссылка обрабатывается в браузере.

## Как пользоваться

1. Откройте [генератор](https://rknbypass.github.io/yaml-generator/).
2. Вставьте ссылку, начинающуюся с `vless://`, `hysteria2://` или `hy2://`.
3. Скачайте YAML, добавьте свои правила в секцию `rules` и импортируйте файл как профиль. В Clash Verge Rev режим TUN включается в настройках приложения.

Генератор поддерживает VLESS с TCP, WebSocket, HTTP Upgrade, gRPC, HTTP/2 и базовым XHTTP, а также Hysteria 2 с одним портом или списком портов. Расширенные настройки XHTTP через `extra` и режим Hysteria 2 Realm требуют отдельной настройки.

## Как добавить правила маршрутизации

Вставьте свои правила после блока рекламы и телеметрии и выше завершающего `MATCH,DIRECT`. Для проксирования используйте группу `PROXY`, которая создаётся автоматически.

```yaml
  - PROCESS-NAME,Notion.exe,PROXY
  - IP-CIDR,203.0.113.0/24,PROXY,no-resolve
  - DOMAIN-SUFFIX,example.org,PROXY
```

Локальные домены и частные подсети имеют приоритет. Остальной трафик идёт напрямую по `MATCH,DIRECT`.

## Проверка

```sh
node --test tests/config.test.cjs
```
