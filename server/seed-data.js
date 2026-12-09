'use strict';
/** Тестовые данные магазина: бренды, категории, цвета, товары, промокоды. */

const COLORS = {
  black: ['111111', 'Чёрный', 'Кара', 'Black'],
  white: ['f4f4f2', 'Белый', 'Ак', 'White'],
  grey: ['8a8a8a', 'Серый', 'Боз', 'Grey'],
  navy: ['1f2d4a', 'Тёмно-синий', 'Кочкул көк', 'Navy'],
  beige: ['d8c6a8', 'Бежевый', 'Беж', 'Beige'],
  olive: ['5f6b45', 'Оливковый', 'Зайтун түс', 'Olive'],
  brown: ['6b4a32', 'Коричневый', 'Күрөң', 'Brown'],
  red: ['b3261e', 'Красный', 'Кызыл', 'Red'],
  blue: ['3b6ea8', 'Синий', 'Көк', 'Blue'],
  denim: ['4a6a8f', 'Деним', 'Деним', 'Denim'],
  lightblue: ['9fbad6', 'Голубой', 'Ачык көк', 'Light blue'],
  burgundy: ['5e1a26', 'Бордовый', 'Күрөң кызыл', 'Burgundy'],
  cream: ['efe6d4', 'Молочный', 'Сүт түс', 'Cream'],
  green: ['2f5d45', 'Зелёный', 'Жашыл', 'Green'],
  pink: ['e8b7c0', 'Розовый', 'Кызгылт', 'Pink'],
  whitered: ['ece7e1', 'Белый/красный', 'Ак/кызыл', 'White/red'],
  multi: ['b8a98a', 'Мультицвет', 'Көп түстүү', 'Multicolor'],
  orange: ['e0682b', 'Оранжевый', 'Кызгылт сары', 'Orange'],
  mint: ['a9cfb4', 'Мятный', 'Жалбыз түс', 'Mint'],
  purple: ['7b5ea7', 'Фиолетовый', 'Кызгылт көк', 'Purple'],
};

const SIZES = {
  apparel: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
  pants: ['28', '30', '32', '34', '36'],
  shoes: ['38', '39', '40', '41', '42', '43', '44', '45'],
  one: ['ONE SIZE'],
};

const CATEGORIES = [
  ['sweaters', 'Свитеры', 'Свитерлер', 'Sweaters'],
  ['sweatshirts', 'Свитшоты', 'Свитшоттор', 'Sweatshirts'],
  ['tshirts', 'Футболки', 'Футболкалар', 'T-shirts'],
  ['hoodies', 'Худи', 'Худилер', 'Hoodies'],
];

const BRANDS = [
  { slug: 'nike', name: 'Nike', country: 'USA', founded: 1964, accent: '#f5f5f5',
    d: ['Американский спортивный бренд из Бивертона, Орегон. Кроссовки Air Force 1 и Air Max, спортивная одежда.',
      'Бивертондон (Орегон) чыккан америкалык спорттук бренд. Air Force 1 жана Air Max кроссовкалары, спорттук кийимдер.',
      'American sportswear brand from Beaverton, Oregon — Air Force 1 and Air Max sneakers and apparel.'] },
  { slug: 'adidas', name: 'adidas', country: 'Germany', founded: 1949, accent: '#f5f5f5',
    d: ['Немецкий бренд из Херцогенаураха: три полоски, кеды Superstar и одежда Adicolor.',
      'Херцогенаурахтан чыккан немис бренди: үч сызык, Superstar кедалары жана Adicolor кийимдери.',
      'German brand from Herzogenaurach: the three stripes, Superstar shoes and Adicolor apparel.'] },
  { slug: 'uniqlo', name: 'UNIQLO', country: 'Japan', founded: 1984, accent: '#e8e8e8',
    d: ['Японский бренд базовой одежды LifeWear.', 'LifeWear базалык кийимдеринин жапон бренди.', 'Japanese LifeWear basics brand.'] },
  { slug: 'carhartt-wip', name: 'Carhartt WIP', country: 'USA / Germany', founded: 1989, accent: '#d8c3a5',
    d: ['Уличная линия американского рабочего бренда Carhartt: плотные футболки и куртки.',
      'Америкалык Carhartt жумушчу брендинин көчө линиясы: тыгыз футболкалар жана курткалар.',
      'Streetwear line of the American workwear brand Carhartt.'] },
  { slug: 'champion', name: 'Champion', country: 'USA', founded: 1919, accent: '#e8e8e8',
    d: ['Американский бренд спортивной одежды, автор технологии Reverse Weave для худи.',
      'Худилер үчүн Reverse Weave технологиясынын автору болгон америкалык спорттук бренд.',
      'American athletic brand, creator of Reverse Weave sweatshirts.'] },
  { slug: 'hm', name: 'H&M', country: 'Sweden', founded: 1947, accent: '#e0e0e0',
    d: ['Шведский бренд доступной моды и базовых вещей.', 'Жеткиликтүү мода жана базалык буюмдардын швед бренди.', 'Swedish affordable fashion and basics.'] },
  { slug: 'levis', name: "Levi's", country: 'USA', founded: 1853, accent: '#c9a9a6',
    d: ['Денимовый бренд из Сан-Франциско, создатель джинсов 501 и куртки Trucker.',
      'Сан-Францискодогу деним бренди, 501 джинсысынын жана Trucker курткасынын жаратуучусу.',
      'San Francisco denim brand, creator of the 501 jean and the Trucker jacket.'] },
  { slug: 'the-north-face', name: 'The North Face', country: 'USA', founded: 1966, accent: '#e8e8e8',
    d: ['Американский outdoor-бренд: пуховик Nuptse и экипировка для гор.', 'Америкалык outdoor бренди: Nuptse пуховиги жана тоо жабдуулары.', 'American outdoor brand: the Nuptse puffer and mountain gear.'] },
  { slug: 'zara', name: 'Zara', country: 'Spain', founded: 1975, accent: '#d9d2c5',
    d: ['Испанский fashion-бренд группы Inditex.', 'Inditex тобундагы испан fashion-бренди.', 'Spanish fashion brand from the Inditex group.'] },
  { slug: 'tommy-hilfiger', name: 'Tommy Hilfiger', country: 'USA', founded: 1985, accent: '#e8e8e8',
    d: ['Американский бренд, основанный Томми Хилфигером в Нью-Йорке в 1985 году: классический стиль преппи, худи, свитшоты и трикотаж с вышитым логотипом.',
      'Томми Хилфигер 1985-жылы Нью-Йоркто негиздеген америкалык бренд: классикалык преппи стили, логотип сайылган худилер, свитшоттор жана трикотаж.',
      'American brand founded by Tommy Hilfiger in New York in 1985: classic preppy style, hoodies, sweatshirts and knitwear with the embroidered logo.'] },
];

/*
 * Реальные модели. Фото — бесплатные снимки с Pexels (лицензия Pexels: бесплатно, без обязательной атрибуции; автора указываем).
 * match: 'exact'   — в названии фото на Pexels указана именно эта модель;
 *        'brand'   — на фото вещь этого бренда, модель может отличаться;
 *        'similar' — иллюстративное фото: тот же тип вещи и цвет.
 * Фото привязано только к своему цвету; остальные цвета показываются демо-изображением.
 */
const PX = (id, author, match) => ({ id, author, match });
const PRODUCTS = [
  // --- Футболки ---
  { brand: 'nike', cat: 'tshirts', gender: 'men', type: 'tshirt', en: 'Nike Sportswear Club T-Shirt', ru: 'Футболка Nike Sportswear Club', ky: 'Nike Sportswear Club футболкасы', price: 2490, old: 2990, colors: [['black', PX(18843499, '', 'similar')], ['white']], sizes: 'apparel', isNew: 0, pop: 92, mat: 'cotton' },
  { brand: 'uniqlo', cat: 'tshirts', gender: 'unisex', type: 'tshirt', en: 'UNIQLO U Crew Neck T-Shirt', ru: 'Футболка UNIQLO U Crew Neck', ky: 'UNIQLO U Crew Neck футболкасы', price: 1490, colors: [['white', PX(17858295, 'Estefania Milazzo', 'similar')], ['black'], ['navy']], sizes: 'apparel', isNew: 0, pop: 85, mat: 'cotton' },
  { brand: 'carhartt-wip', cat: 'tshirts', gender: 'men', type: 'tshirt', en: 'Carhartt WIP Pocket T-Shirt', ru: 'Футболка Carhartt WIP Pocket', ky: 'Carhartt WIP Pocket футболкасы', price: 3290, colors: [['black', PX(9558707, 'MART PRODUCTION', 'similar')], ['beige']], sizes: 'apparel', isNew: 1, pop: 74, mat: 'cotton' },
  { brand: 'levis', cat: 'tshirts', gender: 'unisex', type: 'tshirt', en: "Levi's Original Housemark Tee", ru: "Футболка Levi's Original Housemark", ky: "Levi's Original Housemark футболкасы", price: 2490, colors: [['white', PX(8498700, 'Ivan S', 'similar')], ['grey']], sizes: 'apparel', isNew: 0, pop: 70, mat: 'cotton' },
  { brand: 'hm', cat: 'tshirts', gender: 'men', type: 'tshirt', en: 'H&M Regular Fit T-shirt', ru: 'Футболка H&M Regular Fit', ky: 'H&M Regular Fit футболкасы', price: 990, colors: [['white', PX(9775889, 'SHVETS production', 'similar')], ['black']], sizes: 'apparel', isNew: 0, pop: 78, mat: 'cotton' },
  // --- Худи ---
  { brand: 'nike', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'Nike Sportswear Club Fleece Full-Zip Hoodie', ru: 'Худи на молнии Nike Sportswear Club Fleece', ky: 'Nike Sportswear Club Fleece сыдырмалуу худиси', price: 6990, colors: [['red', PX(7741187, 'Vally Thutlwe', 'brand')], ['black']], sizes: 'apparel', isNew: 0, pop: 86, mat: 'fleece' },
  { brand: 'nike', cat: 'sweatshirts', gender: 'men', type: 'longsleeve', en: 'Nike Sportswear Club Fleece Crew', ru: 'Свитшот Nike Sportswear Club Fleece', ky: 'Nike Sportswear Club Fleece свитшоту', price: 5490, colors: [['orange', PX(2905719, 'Julian Nielsen', 'brand')], ['grey']], sizes: 'apparel', isNew: 1, pop: 72, mat: 'fleece' },
  { brand: 'champion', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'Champion Reverse Weave Hoodie', ru: 'Худи Champion Reverse Weave', ky: 'Champion Reverse Weave худиси', price: 6490, colors: [['white', PX(6311503, 'Monstera Production', 'similar')], ['grey']], sizes: 'apparel', isNew: 0, pop: 79, mat: 'fleece' },
  { brand: 'adidas', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'adidas Adicolor Essentials Trefoil Hoodie', ru: 'Худи adidas Adicolor Essentials Trefoil', ky: 'adidas Adicolor Essentials Trefoil худиси', price: 5990, colors: [['black', PX(6311502, 'Monstera Production', 'similar')], ['white']], sizes: 'apparel', isNew: 0, pop: 81, mat: 'fleece' },
  { brand: 'uniqlo', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'UNIQLO Sweat Pullover Hoodie', ru: 'Худи UNIQLO Sweat Pullover', ky: 'UNIQLO Sweat Pullover худиси', price: 2990, colors: [['mint', PX(9775733, '', 'similar')], ['grey']], sizes: 'apparel', isNew: 1, pop: 64, mat: 'fleece' },
  // ===== Женская коллекция (фото Pexels: на снимке женщина в вещи того же типа и цвета) =====
  { brand: 'nike', cat: 'hoodies', gender: 'women', type: 'hoodie', en: 'Nike Sportswear Phoenix Fleece Oversized Hoodie', ru: 'Женское худи Nike Sportswear Phoenix Fleece оверсайз', ky: 'Nike Sportswear Phoenix Fleece аялдар оверсайз худиси', price: 7490, colors: [['pink', PX(10877553, 'Елена Вотинцева', 'similar')]], sizes: 'apparel', isNew: 1, pop: 89, mat: 'fleece' },
  { brand: 'nike', cat: 'hoodies', gender: 'women', type: 'hoodie', en: 'Nike Sportswear Club Fleece Hoodie Women', ru: 'Женское худи Nike Sportswear Club Fleece', ky: 'Nike Sportswear Club Fleece аялдар худиси', price: 5990, colors: [['black', PX(1040424, 'EVG Kowalievska', 'similar')]], sizes: 'apparel', isNew: 0, pop: 82, mat: 'fleece' },
  { brand: 'adidas', cat: 'hoodies', gender: 'women', type: 'hoodie', en: 'adidas Adicolor Essentials Fleece Hoodie Women', ru: 'Женское худи adidas Adicolor Essentials Fleece', ky: 'adidas Adicolor Essentials Fleece аялдар худиси', price: 6290, colors: [['grey', PX(6995863, 'Alena Shekhovtcova', 'similar')]], sizes: 'apparel', isNew: 0, pop: 84, mat: 'fleece' },
  { brand: 'champion', cat: 'hoodies', gender: 'women', type: 'hoodie', en: 'Champion Reverse Weave Hoodie Women', ru: 'Женское худи Champion Reverse Weave', ky: 'Champion Reverse Weave аялдар худиси', price: 6490, colors: [['lightblue', PX(2395842, 'Tina Johnstone', 'similar')]], sizes: 'apparel', isNew: 0, pop: 77, mat: 'fleece' },
  { brand: 'hm', cat: 'hoodies', gender: 'women', type: 'hoodie', en: 'H&M Oversized Hoodie', ru: 'Худи H&M оверсайз', ky: 'H&M оверсайз худиси', price: 2490, old: 2990, colors: [['white', PX(1188079, 'Dellon Thomas', 'similar')]], sizes: 'apparel', isNew: 0, pop: 76, mat: 'fleece' },
  { brand: 'uniqlo', cat: 'hoodies', gender: 'women', type: 'hoodie', en: 'UNIQLO Sweat Full-Zip Hoodie Women', ru: 'Женское худи на молнии UNIQLO Sweat', ky: 'UNIQLO Sweat аялдар сыдырмалуу худиси', price: 2990, colors: [['purple', PX(6311498, 'Monstera Production', 'similar')]], sizes: 'apparel', isNew: 1, pop: 68, mat: 'fleece' },
  { brand: 'zara', cat: 'sweaters', gender: 'women', type: 'longsleeve', en: 'Zara Soft Knit Sweater', ru: 'Мягкий вязаный свитер Zara', ky: 'Zara жумшак токулган свитери', price: 4990, colors: [['cream', PX(6789127, 'Ivan S', 'similar')]], sizes: 'apparel', isNew: 1, pop: 80, mat: 'wool' },
  { brand: 'zara', cat: 'sweaters', gender: 'women', type: 'longsleeve', en: 'Zara Cable Knit Sweater', ru: 'Свитер Zara с косами', ky: 'Zara өрүм оймолуу свитери', price: 5490, colors: [['white', PX(9551263, 'Lada Rezantseva', 'similar')]], sizes: 'apparel', isNew: 0, pop: 73, mat: 'wool' },
  { brand: 'uniqlo', cat: 'sweaters', gender: 'women', type: 'longsleeve', en: 'UNIQLO Souffle Yarn Crew Neck Sweater', ru: 'Свитер UNIQLO Souffle Yarn с круглым вырезом', ky: 'UNIQLO Souffle Yarn тегерек моюнчалуу свитери', price: 3490, colors: [['beige', PX(7760243, 'cottonbro studio', 'similar')]], sizes: 'apparel', isNew: 0, pop: 71, mat: 'wool' },
  { brand: 'hm', cat: 'sweaters', gender: 'women', type: 'longsleeve', en: 'H&M Rib-knit Turtleneck Sweater', ru: 'Водолазка H&M в рубчик', ky: 'H&M рубчик водолазкасы', price: 1990, colors: [['beige', PX(5491145, 'cottonbro studio', 'similar')]], sizes: 'apparel', isNew: 0, pop: 66, mat: 'wool' },
  { brand: 'levis', cat: 'tshirts', gender: 'women', type: 'tshirt', en: "Levi's The Perfect Tee", ru: "Женская футболка Levi's The Perfect Tee", ky: "Levi's The Perfect Tee аялдар футболкасы", price: 2290, colors: [['white', PX(6786614, 'Artem Podrez', 'similar')]], sizes: 'apparel', isNew: 0, pop: 75, mat: 'cotton' },
  { brand: 'hm', cat: 'tshirts', gender: 'women', type: 'tshirt', en: 'H&M Fitted Cotton T-shirt', ru: 'Женская приталенная футболка H&M', ky: 'H&M аялдар футболкасы', price: 790, colors: [['black', PX(9558252, 'MART PRODUCTION', 'similar')]], sizes: 'apparel', isNew: 0, pop: 65, mat: 'cotton' },
  // ===== Мужская коллекция: худи, свитшоты, свитеры =====
  { brand: 'carhartt-wip', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'Carhartt WIP Hooded Chase Sweat', ru: 'Худи Carhartt WIP Hooded Chase', ky: 'Carhartt WIP Hooded Chase худиси', price: 8990, colors: [['black', PX(30095394, 'Anastasia Nagibina', 'similar')]], sizes: 'apparel', isNew: 1, pop: 83, mat: 'fleece' },
  { brand: 'the-north-face', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'The North Face Drew Peak Hoodie', ru: 'Худи The North Face Drew Peak', ky: 'The North Face Drew Peak худиси', price: 6990, colors: [['grey', PX(6311719, 'Monstera Production', 'similar')]], sizes: 'apparel', isNew: 0, pop: 80, mat: 'fleece' },
  { brand: 'nike', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'Nike Sportswear Club Fleece Pullover Hoodie', ru: 'Худи Nike Sportswear Club Fleece', ky: 'Nike Sportswear Club Fleece худиси', price: 5990, colors: [['white', PX(8217419, 'MART PRODUCTION', 'similar')]], sizes: 'apparel', isNew: 0, pop: 87, mat: 'fleece' },
  { brand: 'hm', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'H&M Relaxed Fit Hoodie', ru: 'Худи H&M Relaxed Fit', ky: 'H&M Relaxed Fit худиси', price: 2290, colors: [['pink', PX(8422783, 'Pavel Danilyuk', 'similar')]], sizes: 'apparel', isNew: 1, pop: 67, mat: 'fleece' },
  { brand: 'champion', cat: 'sweatshirts', gender: 'men', type: 'longsleeve', en: 'Champion Reverse Weave Crewneck Sweatshirt', ru: 'Свитшот Champion Reverse Weave', ky: 'Champion Reverse Weave свитшоту', price: 5490, colors: [['white', PX(18819441, 'Youssef Samuil', 'similar')]], sizes: 'apparel', isNew: 0, pop: 70, mat: 'fleece' },
  { brand: 'zara', cat: 'sweaters', gender: 'men', type: 'longsleeve', en: 'Zara Textured Knit Sweater', ru: 'Фактурный свитер Zara', ky: 'Zara фактуралуу свитери', price: 4490, colors: [['beige', PX(3754251, 'Ba Tik', 'similar')]], sizes: 'apparel', isNew: 0, pop: 78, mat: 'wool' },
  { brand: 'uniqlo', cat: 'sweaters', gender: 'men', type: 'longsleeve', en: 'UNIQLO Extra Fine Merino Crew Neck Sweater', ru: 'Свитер UNIQLO Extra Fine Merino', ky: 'UNIQLO Extra Fine Merino свитери', price: 3990, colors: [['orange', PX(10939141, 'Nishant Kumar', 'similar')]], sizes: 'apparel', isNew: 1, pop: 74, mat: 'wool' },
  { brand: 'levis', cat: 'sweaters', gender: 'men', type: 'longsleeve', en: "Levi's Battery Crewneck Sweater", ru: "Свитер Levi's Battery", ky: "Levi's Battery свитери", price: 4990, colors: [['white', PX(9689607, 'Santiago Sauceda González', 'similar')]], sizes: 'apparel', isNew: 0, pop: 69, mat: 'wool' },
  { brand: 'hm', cat: 'sweaters', gender: 'men', type: 'longsleeve', en: 'H&M Regular Fit Fine-knit Jumper', ru: 'Джемпер H&M тонкой вязки', ky: 'H&M ичке токулган джемпери', price: 1990, colors: [['pink', PX(3616389, 'Rodolfo Magalhães', 'similar')]], sizes: 'apparel', isNew: 0, pop: 62, mat: 'wool' },
  // ===== Tommy Hilfiger: названия и цены — из магазина бренда (евро → сом, 1 € ≈ 100 сом); фото — Pexels, похожая вещь того же типа и цвета =====
  { brand: 'tommy-hilfiger', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'Tommy Hilfiger Logo Fleece Drawstring Hoody', ru: 'Худи Tommy Hilfiger Logo Fleece с кулиской', ky: 'Tommy Hilfiger Logo Fleece кулискалуу худиси', price: 4900, old: 9990, colors: [['black', PX(15964553, 'mohamed abdelghaffar', 'similar')]], sizes: 'apparel', isNew: 0, pop: 94, mat: 'fleece' },
  { brand: 'tommy-hilfiger', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'Tommy Hilfiger Linear Logo Fleece Drawstring Hoody', ru: 'Худи Tommy Hilfiger Linear Logo', ky: 'Tommy Hilfiger Linear Logo худиси', price: 4400, old: 8990, colors: [['beige', PX(6311605, 'Monstera Production', 'similar')]], sizes: 'apparel', isNew: 0, pop: 90, mat: 'fleece' },
  { brand: 'tommy-hilfiger', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'Tommy Hilfiger Logo Embroidery Fleece Drawstring Hoody', ru: 'Худи Tommy Hilfiger с вышитым логотипом', ky: 'Tommy Hilfiger логотиби сайылган худиси', price: 8300, old: 11990, colors: [['blue', PX(7955073, 'cottonbro studio', 'similar')]], sizes: 'apparel', isNew: 0, pop: 88, mat: 'fleece' },
  { brand: 'tommy-hilfiger', cat: 'sweatshirts', gender: 'men', type: 'longsleeve', en: 'Tommy Hilfiger Logo Embroidery Fleece Sweatshirt', ru: 'Свитшот Tommy Hilfiger с вышитым логотипом', ky: 'Tommy Hilfiger логотиби сайылган свитшоту', price: 5400, old: 10990, colors: [['brown', PX(5588220, 'Tony Schnagl', 'similar')]], sizes: 'apparel', isNew: 0, pop: 91, mat: 'fleece' },
  { brand: 'tommy-hilfiger', cat: 'sweatshirts', gender: 'men', type: 'longsleeve', en: 'Tommy Hilfiger Logo Relaxed Crew Neck Sweatshirt', ru: 'Свитшот Tommy Hilfiger Logo свободного кроя', ky: 'Tommy Hilfiger Logo кенен бычымдагы свитшоту', price: 5400, old: 10990, colors: [['grey', PX(20359830, 'Beyza Koeken', 'similar')]], sizes: 'apparel', isNew: 0, pop: 83, mat: 'fleece' },
  { brand: 'tommy-hilfiger', cat: 'sweatshirts', gender: 'men', type: 'longsleeve', en: 'Tommy Hilfiger Logo Fleece Quarter-Zip Sweatshirt', ru: 'Свитшот Tommy Hilfiger на молнии до груди', ky: 'Tommy Hilfiger көкүрөккө чейин сыдырмалуу свитшоту', price: 6400, old: 12990, colors: [['black', PX(8346035, 'Ron Lach', 'similar')]], sizes: 'apparel', isNew: 0, pop: 86, mat: 'fleece' },
  { brand: 'tommy-hilfiger', cat: 'sweatshirts', gender: 'men', type: 'longsleeve', en: 'Tommy Hilfiger Logo Zip-Thru Terry Sweatshirt', ru: 'Свитшот Tommy Hilfiger на молнии', ky: 'Tommy Hilfiger сыдырмалуу свитшоту', price: 5900, old: 11990, colors: [['black', PX(4101200, 'cottonbro studio', 'similar')]], sizes: 'apparel', isNew: 0, pop: 84, mat: 'cotton' },
  { brand: 'tommy-hilfiger', cat: 'sweaters', gender: 'men', type: 'longsleeve', en: 'Tommy Hilfiger Flag Embroidery Crew Neck Jumper', ru: 'Свитер Tommy Hilfiger с вышитым флагом', ky: 'Tommy Hilfiger желеги сайылган свитери', price: 9990, colors: [['blue', PX(28452450, 'Mâide Arslan', 'similar')]], sizes: 'apparel', isNew: 1, pop: 87, mat: 'cotton' },
  { brand: 'tommy-hilfiger', cat: 'sweaters', gender: 'men', type: 'longsleeve', en: 'Tommy Hilfiger Crew Neck Jumper With Cashmere', ru: 'Свитер Tommy Hilfiger с кашемиром', ky: 'Tommy Hilfiger кашемирлүү свитери', price: 11990, colors: [['blue', PX(7764005, 'cottonbro studio', 'similar')]], sizes: 'apparel', isNew: 0, pop: 82, mat: 'cashmere' },
  { brand: 'tommy-hilfiger', cat: 'sweaters', gender: 'men', type: 'longsleeve', en: 'Tommy Hilfiger Cable Knit Crew Neck Jumper', ru: 'Свитер Tommy Hilfiger косой вязки', ky: 'Tommy Hilfiger өрмө токулган свитери', price: 13990, colors: [['cream', PX(13917253, 'Amarande Ansias', 'similar')]], sizes: 'apparel', isNew: 1, pop: 85, mat: 'cotton' },
  { brand: 'tommy-hilfiger', cat: 'tshirts', gender: 'men', type: 'tshirt', en: 'Tommy Hilfiger Logo Jersey Crew Neck T-Shirt', ru: 'Футболка Tommy Hilfiger Logo Jersey', ky: 'Tommy Hilfiger Logo Jersey футболкасы', price: 3990, colors: [['white', PX(24779116, 'TMA Management', 'similar')]], sizes: 'apparel', isNew: 1, pop: 89, mat: 'cotton' },
];

const MATERIALS = {
  cotton: ['100% хлопок', '100% пахта', '100% cotton'],
  fleece: ['хлопок и полиэстер, мягкий флис', 'пахта жана полиэстер, жумшак флис', 'cotton-polyester soft fleece'],
  leather: ['натуральная кожа', 'табигый булгаары', 'genuine leather'],
  nylon: ['лёгкий нейлон', 'жеңил нейлон', 'lightweight nylon'],
  poly: ['переработанный полиэстер', 'кайра иштетилген полиэстер', 'recycled polyester'],
  suede: ['замша', 'замша', 'suede'],
  linen: ['лён и хлопок', 'зыгыр жана пахта', 'linen-cotton blend'],
  wool: ['шерсть и полиэстер', 'жүн жана полиэстер', 'wool-polyester blend'],
  cashmere: ['хлопок с кашемиром', 'кашемир кошулган пахта', 'cotton with cashmere'],
  satin: ['атлас', 'атлас', 'satin'],
  viscose: ['вискоза', 'вискоза', 'viscose'],
  denim: ['хлопковый деним', 'пахта деним', 'cotton denim'],
  down: ['пуховый утеплитель', 'мамык жылыткыч', 'down insulation'],
  canvas: ['плотный канвас', 'тыгыз канвас', 'heavy canvas'],
  mesh: ['сетка и кожа', 'тор жана булгаары', 'mesh and leather'],
  stretch: ['эластичный хлопок', 'ийкемдүү пахта', 'stretch cotton'],
  flannel: ['хлопковая фланель', 'пахта фланели', 'cotton flannel'],
};

function describe(name, mat) {
  const m = MATERIALS[mat] || MATERIALS.cotton;
  return {
    ru: `${name[1]} — оригинальная модель бренда. Материал: ${m[0]}. Продуманный крой, комфортная посадка и долговечность для ежедневной носки. Доступна виртуальная примерка NOIR FIT AI.`,
    ky: `${name[2]} — брендтин оригиналдуу модели. Материалы: ${m[1]}. Ойлонулган бычым, ыңгайлуу отуруу жана күн сайын кийүүгө туруктуулук. NOIR FIT AI виртуалдык кийип көрүү жеткиликтүү.`,
    en: `${name[0]} — an original model from the brand. Material: ${m[2]}. Considered cut, comfortable fit and durability for everyday wear. Virtual try-on with NOIR FIT AI is available.`,
  };
}

const PROMOS = [
  { code: 'NOIR10', kind: 'percent', value: 10, min_total: 0 },
  { code: 'WELCOME500', kind: 'fixed', value: 500, min_total: 3000 },
  { code: 'FREESHIP', kind: 'shipping', value: 0, min_total: 0 },
];

/** Прямая ссылка на изображение Pexels (CDN) + запасное демо-изображение после #fb= на случай, если фото не загрузится */
const pexelsImage = (id, fallback) => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=900${fallback ? '#fb=' + encodeURIComponent(fallback) : ''}`;
const pexelsPage = (id) => `https://www.pexels.com/photo/${id}/`;

/**
 * Оплата переводом по QR — реквизиты владельца магазина (MBANK, «Получить перевод»).
 * link — содержимое его QR-кода ELQR: по этой ссылке приложение любого банка Кыргызстана открывает перевод получателю.
 * Это не секрет (QR для того и выдаётся, чтобы его показывать плательщикам), списать деньги по нему нельзя.
 * Администратор может поменять реквизиты или выключить такую оплату в разделе «Оплата».
 */
const PAY_TRANSFER = { enabled: true, bank: 'MBANK', name: 'Максатбек Б.', phone: '+996 995 878 758', link: 'https://pay.payqr.kg/qr/#00020101021132440012c2c.mbank.kg01020210129969958787581302125204999953034175911Maksatbek%20B630471a5' };

module.exports = { COLORS, SIZES, CATEGORIES, BRANDS, PRODUCTS, describe, PROMOS, pexelsImage, pexelsPage, PAY_TRANSFER, CATALOG_VERSION: 9 };
