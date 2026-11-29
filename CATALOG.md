# Каталог NOIR FIT AI

Файл создан автоматически из `server/seed-data.js` (`npm run catalog-md`). 54 товаров, 18 брендов, 9 категорий. Цены — примерные розничные цены в Бишкеке, в сомах.

## Как проверены фотографии

Каждое фото открыто и проверено вручную по пяти пунктам: **бренд**, **модель**, **цвет**, **тип вещи**, **нет логотипов других брендов**. Результат хранится в базе у каждого изображения (`product_images.match` и `product_images.checks`) и показывается на странице товара в блоке «Соответствие фото».

| Уровень | Что значит | Цветов |
|---|---|---|
| Точная модель | на фото именно эта модель: видно название или характерные детали (например, «Classic 574» на язычке, «Clyde» на боковине) | 12 |
| Фото бренда | на фото вещь этого бренда с его логотипом; товар назван по тому, что видно на снимке | 5 |
| Иллюстрация | тот же тип вещи и цвет, без каких-либо логотипов; на витрине помечено «Фото-иллюстрация» | 39 |

Фото с логотипом другого бренда, другим цветом или другим типом вещи в каталог не допускаются. Чужим логотипом считается любой знак другого бренда в кадре — на самой вещи, обуви, головном уборе, сумке или вывеске. При проверке в версии 7 каталога были убраны или заменены снимки, где на «Levi's» был свитшот Calvin Klein, на «Champion» — логотип discovery, на худи — принты «RUN» и «FRIENDS», на джинсовой куртке — бельё Calvin Klein, на куртке Nike — шляпа Kangol, на худи adidas — кроссовки Nike, на джинсах Levi's — кроссовки Air Jordan, на куртке Wrangler — язычок Levi's, а также фото другой модели New Balance и снимок, удалённый с Pexels. Товары, у которых модель на фото не совпадала с названием, переименованы по фото; старые адреса перенаправляются на новые (`SLUG_ALIASES`), поэтому напечатанные QR-коды продолжают работать.

Официальная съёмка бренда (папка `photos/` или загрузка в админке) автоматически становится главным фото и получает уровень «Точная модель». Список цветов, которым нужна официальная съёмка, — в админке: «Проверка фото» → «Нужны официальные фото».

Фото — бесплатные снимки Pexels (лицензия Pexels разрешает бесплатное использование, автора указываем). Логотипы брендов — `server/brand-logos/SOURCES.md`.

## Товары

| # | Бренд | Модель | Категория | Для кого | Цвета | Размеры | Цена, сом | Фото и соответствие |
|---|---|---|---|---|---|---|---|---|
| 1 | Nike | Nike Sportswear Club T-Shirt | Футболки | муж. | Чёрный | XS–XXL | 2 490 (было 2 990) | Чёрный: [18843499](https://www.pexels.com/photo/18843499/) — иллюстрация (тип и цвет, без логотипов) |
| 2 | Nike | Nike Sportswear Futura Logo T-Shirt Women | Футболки | жен. | Чёрный | XS–XXL | 2 790 | Чёрный: [10371081](https://www.pexels.com/photo/10371081/) — фото бренда (логотип виден) |
| 3 | adidas | adidas 3-Stripes Training Jersey | Футболки | муж. | Белый/чёрный | XS–XXL | 3 490 | Белый/чёрный: [11726363](https://www.pexels.com/photo/11726363/) — фото бренда (логотип виден) |
| 4 | UNIQLO | UNIQLO U Crew Neck T-Shirt | Футболки | унисекс | Белый | XS–XXL | 1 490 | Белый: [17858295, Estefania Milazzo](https://www.pexels.com/photo/17858295/) — иллюстрация (тип и цвет, без логотипов) |
| 5 | Carhartt WIP | Carhartt WIP Pocket T-Shirt | Футболки | муж. | Чёрный | XS–XXL | 3 290 | Чёрный: [9558707, MART PRODUCTION](https://www.pexels.com/photo/9558707/) — иллюстрация (тип и цвет, без логотипов) |
| 6 | Levi's | Levi's Classic Crewneck T-Shirt | Футболки | унисекс | Белый | XS–XXL | 2 490 | Белый: [8498700, Ivan S](https://www.pexels.com/photo/8498700/) — иллюстрация (тип и цвет, без логотипов) |
| 7 | H&M | H&M Regular Fit T-shirt | Футболки | муж. | Белый | XS–XXL | 990 | Белый: [9775889, SHVETS production](https://www.pexels.com/photo/9775889/) — иллюстрация (тип и цвет, без логотипов) |
| 8 | Levi's | Levi's The Perfect Tee | Футболки | жен. | Белый | XS–XXL | 2 290 | Белый: [6786614, Artem Podrez](https://www.pexels.com/photo/6786614/) — иллюстрация (тип и цвет, без логотипов) |
| 9 | H&M | H&M Oversized Cotton T-shirt | Футболки | жен. | Чёрный | XS–XXL | 790 | Чёрный: [9558252, MART PRODUCTION](https://www.pexels.com/photo/9558252/) — иллюстрация (тип и цвет, без логотипов) |
| 10 | UNIQLO | UNIQLO Easy Care Stretch Slim Fit Shirt | Рубашки | муж. | Белый, Тёмно-синий | XS–XXL | 2 490 | Белый: [4098353, cottonbro studio](https://www.pexels.com/photo/4098353/) — иллюстрация (тип и цвет, без логотипов)<br>Тёмно-синий: [18516993](https://www.pexels.com/photo/18516993/) — иллюстрация (тип и цвет, без логотипов) |
| 11 | H&M | H&M Regular Fit Checked Cotton Shirt | Рубашки | муж. | Синий | XS–XXL | 1 790 | Синий: [18838537](https://www.pexels.com/photo/18838537/) — иллюстрация (тип и цвет, без логотипов) |
| 12 | Zara | Zara Check Overshirt | Рубашки | муж. | Бежевый | XS–XXL | 3 990 | Бежевый: [34947524](https://www.pexels.com/photo/34947524/) — иллюстрация (тип и цвет, без логотипов) |
| 13 | H&M | H&M Oversized Linen-blend Shirt | Рубашки | жен. | Белый | XS–XXL | 2 290 | Белый: [13347111, Mathilde Langevin](https://www.pexels.com/photo/13347111/) — иллюстрация (тип и цвет, без логотипов) |
| 14 | Champion | Champion Reverse Weave Hoodie | Худи и свитшоты | муж. | Белый | XS–XXL | 6 490 | Белый: [6311503, Monstera Production](https://www.pexels.com/photo/6311503/) — иллюстрация (тип и цвет, без логотипов) |
| 15 | adidas | adidas Adicolor Classics Trefoil Hoodie | Худи и свитшоты | муж. | Синий | XS–XXL | 5 990 | Синий: [48013, Kaique Rocha](https://www.pexels.com/photo/48013/) — точная модель |
| 16 | UNIQLO | UNIQLO Sweat Pullover Hoodie | Худи и свитшоты | муж. | Мятный | XS–XXL | 2 990 | Мятный: [9775733](https://www.pexels.com/photo/9775733/) — иллюстрация (тип и цвет, без логотипов) |
| 17 | Calvin Klein | Calvin Klein Logo Crewneck Sweatshirt | Худи и свитшоты | муж. | Белый | XS–XXL | 6 990 | Белый: [9689607, Santiago Sauceda González](https://www.pexels.com/photo/9689607/) — фото бренда (логотип виден) |
| 18 | Nike | Nike Sportswear Phoenix Fleece Oversized Hoodie | Худи и свитшоты | жен. | Розовый | XS–XXL | 7 490 | Розовый: [10877553, Елена Вотинцева](https://www.pexels.com/photo/10877553/) — иллюстрация (тип и цвет, без логотипов) |
| 19 | Champion | Champion Reverse Weave Hoodie Women | Худи и свитшоты | жен. | Голубой | XS–XXL | 6 490 | Голубой: [2395842, Tina Johnstone](https://www.pexels.com/photo/2395842/) — иллюстрация (тип и цвет, без логотипов) |
| 20 | H&M | H&M Zip-through Hoodie | Худи и свитшоты | жен. | Белый | XS–XXL | 2 490 (было 2 990) | Белый: [24797011, Daniel Duarte](https://www.pexels.com/photo/24797011/) — иллюстрация (тип и цвет, без логотипов) |
| 21 | UNIQLO | UNIQLO Sweat Pullover Hoodie Women | Худи и свитшоты | жен. | Фиолетовый | XS–XXL | 2 990 | Фиолетовый: [6311498, Monstera Production](https://www.pexels.com/photo/6311498/) — иллюстрация (тип и цвет, без логотипов) |
| 22 | Nike | Nike Sportswear Club Fleece Pullover Hoodie | Худи и свитшоты | муж. | Белый | XS–XXL | 5 990 | Белый: [8217419, MART PRODUCTION](https://www.pexels.com/photo/8217419/) + [8217415, MART PRODUCTION](https://www.pexels.com/photo/8217415/) — иллюстрация (тип и цвет, без логотипов) |
| 23 | H&M | H&M Relaxed Fit Short-sleeve Hoodie | Худи и свитшоты | муж. | Коралловый | XS–XXL | 2 290 | Коралловый: [8422783, Pavel Danilyuk](https://www.pexels.com/photo/8422783/) — иллюстрация (тип и цвет, без логотипов) |
| 24 | Zara | Zara Chunky Cable-Knit Sweater | Свитеры и кофты | жен. | Молочный | XS–XXL | 4 990 | Молочный: [6789127, Ivan S](https://www.pexels.com/photo/6789127/) — иллюстрация (тип и цвет, без логотипов) |
| 25 | Zara | Zara Openwork Knit Sweater with Collar | Свитеры и кофты | жен. | Молочный | XS–XXL | 5 490 | Молочный: [9551263, Lada Rezantseva](https://www.pexels.com/photo/9551263/) — иллюстрация (тип и цвет, без логотипов) |
| 26 | UNIQLO | UNIQLO Souffle Yarn Crew Neck Sweater | Свитеры и кофты | жен. | Бежевый | XS–XXL | 3 490 | Бежевый: [7760243, cottonbro studio](https://www.pexels.com/photo/7760243/) — иллюстрация (тип и цвет, без логотипов) |
| 27 | H&M | H&M Rib-knit Turtleneck Sweater | Свитеры и кофты | жен. | Бежевый | XS–XXL | 1 990 | Бежевый: [5491145, cottonbro studio](https://www.pexels.com/photo/5491145/) — иллюстрация (тип и цвет, без логотипов) |
| 28 | Zara | Zara Textured Knit Sweater | Свитеры и кофты | муж. | Бежевый | XS–XXL | 4 490 | Бежевый: [3754251, Ba Tik](https://www.pexels.com/photo/3754251/) — иллюстрация (тип и цвет, без логотипов) |
| 29 | UNIQLO | UNIQLO Extra Fine Merino Ribbed Turtleneck | Свитеры и кофты | муж. | Серый | XS–XXL | 3 990 | Серый: [20359830](https://www.pexels.com/photo/20359830/) — иллюстрация (тип и цвет, без логотипов) |
| 30 | Levi's | Levi's 501 Original Fit Jeans | Джинсы | муж. | Деним | 28–36 | 7 990 | Деним: [13976002](https://www.pexels.com/photo/13976002/) — иллюстрация (тип и цвет, без логотипов) |
| 31 | Levi's | Levi's 511 Slim Jeans | Джинсы | муж. | Деним | 28–36 | 6 990 (было 7 990) | Деним: [16390581, Wolf Art](https://www.pexels.com/photo/16390581/) — иллюстрация (тип и цвет, без логотипов) |
| 32 | Wrangler | Wrangler Texas Regular Jeans | Джинсы | муж. | Голубой | 28–36 | 4 990 | Голубой: [603022, NEOSiAM](https://www.pexels.com/photo/603022/) — иллюстрация (тип и цвет, без логотипов) |
| 33 | Levi's | Levi's 501 Original Jeans Women | Джинсы | жен. | Голубой | 28–36 | 7 990 | Голубой: [17745134, Dmitriy Steinke](https://www.pexels.com/photo/17745134/) — иллюстрация (тип и цвет, без логотипов) |
| 34 | Levi's | Levi's XX Chino Standard Taper | Брюки | муж. | Бежевый | 28–36 | 5 490 | Бежевый: [8525633, Pavel Danilyuk](https://www.pexels.com/photo/8525633/) — иллюстрация (тип и цвет, без логотипов) |
| 35 | UNIQLO | UNIQLO Smart Ankle Pants | Брюки | муж. | Молочный | 28–36 | 2 990 | Молочный: [12056637, Elina Volkova](https://www.pexels.com/photo/12056637/) — иллюстрация (тип и цвет, без логотипов) |
| 36 | Zara | Zara High-Waist Wide-Leg Trousers | Брюки | жен. | Бежевый | XS–XXL | 3 490 | Бежевый: [18173600](https://www.pexels.com/photo/18173600/) — иллюстрация (тип и цвет, без логотипов) |
| 37 | The North Face | The North Face Aconcagua Jacket | Куртки | муж. | Чёрный | XS–XXL | 19 990 | Чёрный: [16430970](https://www.pexels.com/photo/16430970/) — иллюстрация (тип и цвет, без логотипов) |
| 38 | Columbia | Columbia Puffect Jacket | Куртки | жен. | Коричневый | XS–XXL | 11 990 | Коричневый: [7494678](https://www.pexels.com/photo/7494678/) — иллюстрация (тип и цвет, без логотипов) |
| 39 | Prada | Prada Re-Nylon Belted Jacket | Куртки | жен. | Чёрный | XS–XXL | 289 990 | Чёрный: официальное фото (папка photos/) |
| 40 | Zara | Zara Faux Leather Jacket | Куртки | муж. | Чёрный | XS–XXL | 7 990 | Чёрный: [1824561](https://www.pexels.com/photo/1824561/) — иллюстрация (тип и цвет, без логотипов) |
| 41 | Levi's | Levi's Original Trucker Jacket Women | Куртки | жен. | Голубой | XS–XXL | 8 490 | Голубой: [7707376](https://www.pexels.com/photo/7707376/) — иллюстрация (тип и цвет, без логотипов) |
| 42 | Nike | Nike Air Force 1 '07 | Кроссовки и кеды | унисекс | Белый, Белый/красный | 38–45 | 11 990 | Белый: [4277507, Nathan J Hilton](https://www.pexels.com/photo/4277507/) — точная модель<br>Белый/красный: [4277508, Nathan J Hilton](https://www.pexels.com/photo/4277508/) — точная модель |
| 43 | Nike | Nike Air Max 1/97 Sean Wotherspoon | Кроссовки и кеды | унисекс | Мультицвет | 38–45 | 42 990 | Мультицвет: [18946637](https://www.pexels.com/photo/18946637/) — точная модель |
| 44 | adidas | adidas Superstar | Кроссовки и кеды | унисекс | Белый | 38–45 | 9 990 | Белый: [1099231](https://www.pexels.com/photo/1099231/) — точная модель |
| 45 | PUMA | PUMA Suede Classic | Кроссовки и кеды | унисекс | Чёрный | 38–45 | 8 490 | Чёрный: [2882861](https://www.pexels.com/photo/2882861/) — точная модель |
| 46 | PUMA | PUMA Clyde | Кроссовки и кеды | унисекс | Белый/мультицвет | 38–45 | 9 490 | Белый/мультицвет: [2759783, Suraj B](https://www.pexels.com/photo/2759783/) + [2759785, Suraj B](https://www.pexels.com/photo/2759785/) — точная модель |
| 47 | PUMA | PUMA Future Rider | Кроссовки и кеды | унисекс | Мультицвет | 38–45 | 7 990 | Мультицвет: [6776561](https://www.pexels.com/photo/6776561/) — точная модель |
| 48 | Converse | Converse Chuck Taylor All Star Hi | Кроссовки и кеды | унисекс | Чёрный | 38–45 | 6 490 | Чёрный: [7900619](https://www.pexels.com/photo/7900619/) — точная модель |
| 49 | Vans | Vans Old Skool | Кроссовки и кеды | унисекс | Чёрный | 38–45 | 6 990 | Чёрный: [593163, Kaique Rocha](https://www.pexels.com/photo/593163/) — точная модель |
| 50 | New Balance | New Balance 574 | Кроссовки и кеды | унисекс | Серый | 38–45 | 9 490 | Серый: [12607446, Wayne Lee](https://www.pexels.com/photo/12607446/) — точная модель |
| 51 | Nike | Nike Air Jordan Jumpman Snapback Cap | Аксессуары | унисекс | Чёрный | ONE SIZE | 2 990 | Чёрный: [5343089, Nathan J Hilton](https://www.pexels.com/photo/5343089/) — фото бренда (логотип виден) |
| 52 | UNIQLO | UNIQLO HEATTECH Knitted Beanie | Аксессуары | унисекс | Чёрный | ONE SIZE | 990 | Чёрный: [7494112, cottonbro studio](https://www.pexels.com/photo/7494112/) — иллюстрация (тип и цвет, без логотипов) |
| 53 | Herschel Supply Co. | Herschel Supply Co. Classic Backpack Camo | Аксессуары | унисекс | Камуфляж | ONE SIZE | 6 990 | Камуфляж: [174662, Pineapple Supply Co.](https://www.pexels.com/photo/174662/) + [137127, Pineapple Supply Co.](https://www.pexels.com/photo/137127/) — фото бренда (логотип виден) |
| 54 | H&M | H&M Cotton Canvas Tote Bag | Аксессуары | унисекс | Молочный | ONE SIZE | 790 | Молочный: [6787035, Artem Podrez](https://www.pexels.com/photo/6787035/) — иллюстрация (тип и цвет, без логотипов) |
