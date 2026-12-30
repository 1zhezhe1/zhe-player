# Установка на телевизор (Samsung UE55TU7172UXXH, Tizen 5.5)

## 1. Публикация адаптеров
Приложение берёт адаптеры и `channels.json` с GitHub Pages.
1. Публичный репозиторий `zhe-player`, в настройках включить Pages (ветка с проектом, папка `/`).
2. В `app/js/config.js` заменить `ACCOUNT` на имя аккаунта.
3. Проверить: `https://<account>.github.io/zhe-player/adapters/probe.js` открывается.

## 2. Компьютер и телевизор
1. Установить Tizen Studio с расширениями «TV Extension» и «Samsung Certificate Extension» (лицензии принимаете вы).
2. В Certificate Manager создать профиль Samsung для этого телевизора (нужен вход в аккаунт Samsung).
3. На телевизоре: Apps → набрать 12345 → Developer mode On → IP компьютера → выключить и включить телевизор.
4. `sdb connect <IP телевизора>`

## 3. Сборка и установка
```
tizen package -t wgt -s <имя профиля> -- app
tizen install -n app/zhe-player.wgt
tizen run -p ZhePlayer0.zheplayer
```

## 4. Проверка телевизора (до обычной работы)
В `app/config.xml` временно указать `<content src="probe.html"/>`, собрать и установить.
На экране строки «да/НЕТ»; кнопки: 1 — плеер lostfilms, 2 — плеер doramy, 3 — mp4 AnimeVost, Back — выход.
Записать: движок, какие строки «НЕТ», играет ли чужой плеер и управляется ли пультом, работает ли Back после OK внутри плеера.
Затем вернуть `index.html`.

## Не проверено без телевизора
- AVPlay: видно ли видео под интерфейсом, перемотка, `http`-ссылки.
- Чужие плееры в iframe (lostfilms, doramy) и их управление пультом.
- Загрузка doramy и lostfilms (в браузере мешает CORS).
- Коды кнопок пульта.
