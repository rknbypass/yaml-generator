<div align="center">
<img src="https://capsule-render.vercel.app/api?type=rect&color=0:181825,100:2a243d&height=130&section=header&text=YAML%20Generator&fontSize=36&fontColor=fab387&fontAlignY=42&desc=Convert%20VLESS%20%2F%20Hysteria%202%20URIs%20into%20ready-to-use%20proxy%20configs&descSize=14&descAlignY=68&descColor=cdd6f4" width="100%" />
</div>

## Что это?
Страница, которая преобразует VLESS-ключ / Hysteria2-ключ в полностью готовый YAML-конфиг для использования в прокси-клиентах. Остается лишь прописать свои правила маршрутизации.

## Как пользоваться?
1. Открыть страницу [**тут**](https://rknbypass.github.io/yaml-generator).
2. Вставить свой VLESS-ключ / Hysteria2-ключ.
3. Скачать конфиг и импортировать в свой прокси-клиент.

## Как добавить правила маршрутизации?
В блок **rules** добавляем правила по принципу:  
- **Процессы** прописываются в формате: `- PROCESS-NAME,<process_name>.exe,PROXY-NAME`.  
- **IP-адреса** прописываются в формате: `- IP-CIDR,<ip_address>,PROXY-NAME`.  
- **Домены** прописываются в формате: `- DOMAIN-SUFFIX,<somedomain>,PROXY-NAME`.

Например:
```yaml
rules:
- PROCESS-NAME,Notion.exe,PROXY-NAME
- IP-CIDR,173.245.48.0/20,PROXY-NAME
- DOMAIN-SUFFIX,7tv.app,PROXY-NAME
```
