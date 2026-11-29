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
  ['tshirts', 'Футболки', 'Футболкалар', 'T-shirts'],
  ['hoodies', 'Худи и свитшоты', 'Худи жана свитшоттор', 'Hoodies & sweatshirts'],
  ['sweaters', 'Свитеры и кофты', 'Свитерлер жана кофталар', 'Sweaters & knitwear'],
  ['jeans', 'Джинсы', 'Джинсылар', 'Jeans'],
  ['jackets', 'Куртки', 'Курткалар', 'Jackets'],
  ['shoes', 'Кроссовки и кеды', 'Кроссовкалар жана кедалар', 'Sneakers'],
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
  { slug: 'converse', name: 'Converse', country: 'USA', founded: 1908, accent: '#e8e8e8',
    d: ['Американский бренд из Бостона, создатель кед Chuck Taylor All Star.',
      'Бостондон чыккан америкалык бренд, Chuck Taylor All Star кедаларынын жаратуучусу.',
      'Boston-born brand behind the Chuck Taylor All Star.'] },
  { slug: 'vans', name: 'Vans', country: 'USA', founded: 1966, accent: '#e8e8e8',
    d: ['Калифорнийский бренд скейт-культуры: кеды Old Skool с боковой полосой.',
      'Калифорниядагы скейт-маданияттын бренди: капталында сызыгы бар Old Skool кедалары.',
      'Californian skate brand: the Old Skool with its side stripe.'] },
  { slug: 'new-balance', name: 'New Balance', country: 'USA', founded: 1906, accent: '#e8e8e8',
    d: ['Американский бренд из Бостона, известный беговыми и lifestyle-кроссовками.',
      'Чуркоо жана lifestyle кроссовкалары менен белгилүү Бостондогу америкалык бренд.',
      'Boston brand known for running and lifestyle sneakers.'] },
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
  { slug: 'wrangler', name: 'Wrangler', country: 'USA', founded: 1947, accent: '#d6dbe8',
    d: ['Американский денимовый бренд с ковбойскими корнями.', 'Ковбойлук тамыры бар америкалык деним бренди.', 'American denim brand with western roots.'] },
  { slug: 'the-north-face', name: 'The North Face', country: 'USA', founded: 1966, accent: '#e8e8e8',
    d: ['Американский outdoor-бренд: пуховик Nuptse и экипировка для гор.', 'Америкалык outdoor бренди: Nuptse пуховиги жана тоо жабдуулары.', 'American outdoor brand: the Nuptse puffer and mountain gear.'] },
  { slug: 'columbia', name: 'Columbia', country: 'USA', founded: 1938, accent: '#d6e0e8',
    d: ['Outdoor-бренд из Портленда: утеплённые куртки и флис.', 'Портленддеги outdoor бренди: жылуу курткалар жана флис.', 'Portland outdoor brand: insulated jackets and fleece.'] },
  { slug: 'prada', name: 'Prada', country: 'Italy', founded: 1913, accent: '#9fc3e0',
    d: ['Итальянский дом моды из Милана. Узнаваемый треугольный логотип и одежда из нейлона Re-Nylon.',
      'Милан шаарынан чыккан италиялык мода үйү. Таанымал үч бурчтуу логотип жана Re-Nylon нейлон кийимдери.',
      'Milan fashion house known for its triangle logo and Re-Nylon pieces.'] },
  { slug: 'zara', name: 'Zara', country: 'Spain', founded: 1975, accent: '#d9d2c5',
    d: ['Испанский fashion-бренд группы Inditex.', 'Inditex тобундагы испан fashion-бренди.', 'Spanish fashion brand from the Inditex group.'] },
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
  // --- Кроссовки и кеды ---
  { brand: 'nike', cat: 'shoes', gender: 'unisex', type: 'sneakers', en: "Nike Air Force 1 '07", ru: "Кроссовки Nike Air Force 1 '07", ky: "Nike Air Force 1 '07 кроссовкасы", price: 11990, colors: [['white', PX(4277507, 'Nathan J Hilton', 'exact')], ['whitered', PX(4277508, 'Nathan J Hilton', 'exact')]], sizes: 'shoes', isNew: 0, pop: 99, mat: 'leather' },
  { brand: 'nike', cat: 'shoes', gender: 'unisex', type: 'sneakers', en: 'Nike Air Max 1/97 Sean Wotherspoon', ru: 'Кроссовки Nike Air Max 1/97 Sean Wotherspoon', ky: 'Nike Air Max 1/97 Sean Wotherspoon кроссовкасы', price: 42990, colors: [['multi', PX(18946637, '', 'exact')]], sizes: 'shoes', isNew: 1, pop: 80, mat: 'suede' },
  { brand: 'adidas', cat: 'shoes', gender: 'unisex', type: 'sneakers', en: 'adidas Superstar', ru: 'Кеды adidas Superstar', ky: 'adidas Superstar кедалары', price: 9990, colors: [['white', PX(1099231, '', 'exact')], ['black']], sizes: 'shoes', isNew: 0, pop: 95, mat: 'leather' },
  { brand: 'converse', cat: 'shoes', gender: 'unisex', type: 'sneakers', en: 'Converse Chuck Taylor All Star Hi', ru: 'Кеды Converse Chuck Taylor All Star Hi', ky: 'Converse Chuck Taylor All Star Hi кедалары', price: 6490, colors: [['black', PX(7900619, '', 'exact')], ['white']], sizes: 'shoes', isNew: 0, pop: 93, mat: 'canvas' },
  { brand: 'vans', cat: 'shoes', gender: 'unisex', type: 'sneakers', en: 'Vans Old Skool', ru: 'Кеды Vans Old Skool', ky: 'Vans Old Skool кедалары', price: 6990, colors: [['black', PX(593163, 'Kaique Rocha', 'exact')], ['navy']], sizes: 'shoes', isNew: 0, pop: 90, mat: 'suede' },
  { brand: 'new-balance', cat: 'shoes', gender: 'unisex', type: 'sneakers', en: 'New Balance 574', ru: 'Кроссовки New Balance 574', ky: 'New Balance 574 кроссовкасы', price: 9490, colors: [['white', PX(18202641, 'Wolrider YURTSEVEN', 'brand')], ['grey']], sizes: 'shoes', isNew: 1, pop: 88, mat: 'suede' },
  // --- Футболки ---
  { brand: 'nike', cat: 'tshirts', gender: 'men', type: 'tshirt', en: 'Nike Sportswear Club T-Shirt', ru: 'Футболка Nike Sportswear Club', ky: 'Nike Sportswear Club футболкасы', price: 2490, old: 2990, colors: [['black', PX(18843499, '', 'similar')], ['white']], sizes: 'apparel', isNew: 0, pop: 92, mat: 'cotton' },
  { brand: 'uniqlo', cat: 'tshirts', gender: 'unisex', type: 'tshirt', en: 'UNIQLO U Crew Neck T-Shirt', ru: 'Футболка UNIQLO U Crew Neck', ky: 'UNIQLO U Crew Neck футболкасы', price: 1490, colors: [['white', PX(17858295, 'Estefania Milazzo', 'similar')], ['black'], ['navy']], sizes: 'apparel', isNew: 0, pop: 85, mat: 'cotton' },
  { brand: 'carhartt-wip', cat: 'tshirts', gender: 'men', type: 'tshirt', en: 'Carhartt WIP Pocket T-Shirt', ru: 'Футболка Carhartt WIP Pocket', ky: 'Carhartt WIP Pocket футболкасы', price: 3290, colors: [['black', PX(9558707, 'MART PRODUCTION', 'similar')], ['beige']], sizes: 'apparel', isNew: 1, pop: 74, mat: 'cotton' },
  { brand: 'levis', cat: 'tshirts', gender: 'unisex', type: 'tshirt', en: "Levi's Original Housemark Tee", ru: "Футболка Levi's Original Housemark", ky: "Levi's Original Housemark футболкасы", price: 2490, colors: [['white', PX(8498700, 'Ivan S', 'similar')], ['grey']], sizes: 'apparel', isNew: 0, pop: 70, mat: 'cotton' },
  { brand: 'hm', cat: 'tshirts', gender: 'men', type: 'tshirt', en: 'H&M Regular Fit T-shirt', ru: 'Футболка H&M Regular Fit', ky: 'H&M Regular Fit футболкасы', price: 990, colors: [['white', PX(9775889, 'SHVETS production', 'similar')], ['black']], sizes: 'apparel', isNew: 0, pop: 78, mat: 'cotton' },
  // --- Худи и свитшоты ---
  { brand: 'nike', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'Nike Sportswear Club Fleece Full-Zip Hoodie', ru: 'Худи на молнии Nike Sportswear Club Fleece', ky: 'Nike Sportswear Club Fleece сыдырмалуу худиси', price: 6990, colors: [['red', PX(7741187, 'Vally Thutlwe', 'brand')], ['black']], sizes: 'apparel', isNew: 0, pop: 86, mat: 'fleece' },
  { brand: 'nike', cat: 'hoodies', gender: 'men', type: 'longsleeve', en: 'Nike Sportswear Club Fleece Crew', ru: 'Свитшот Nike Sportswear Club Fleece', ky: 'Nike Sportswear Club Fleece свитшоту', price: 5490, colors: [['orange', PX(2905719, 'Julian Nielsen', 'brand')], ['grey']], sizes: 'apparel', isNew: 1, pop: 72, mat: 'fleece' },
  { brand: 'champion', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'Champion Reverse Weave Hoodie', ru: 'Худи Champion Reverse Weave', ky: 'Champion Reverse Weave худиси', price: 6490, colors: [['white', PX(6311503, 'Monstera Production', 'similar')], ['grey']], sizes: 'apparel', isNew: 0, pop: 79, mat: 'fleece' },
  { brand: 'adidas', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'adidas Adicolor Essentials Trefoil Hoodie', ru: 'Худи adidas Adicolor Essentials Trefoil', ky: 'adidas Adicolor Essentials Trefoil худиси', price: 5990, colors: [['black', PX(6311502, 'Monstera Production', 'similar')], ['white']], sizes: 'apparel', isNew: 0, pop: 81, mat: 'fleece' },
  { brand: 'uniqlo', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'UNIQLO Sweat Pullover Hoodie', ru: 'Худи UNIQLO Sweat Pullover', ky: 'UNIQLO Sweat Pullover худиси', price: 2990, colors: [['mint', PX(9775733, '', 'similar')], ['grey']], sizes: 'apparel', isNew: 1, pop: 64, mat: 'fleece' },
  // --- Джинсы ---
  { brand: 'levis', cat: 'jeans', gender: 'men', type: 'jeans', en: "Levi's 501 Original Fit Jeans", ru: "Джинсы Levi's 501 Original Fit", ky: "Levi's 501 Original Fit джинсысы", price: 7990, colors: [['denim', PX(13976002, '', 'similar')], ['black']], sizes: 'pants', isNew: 0, pop: 94, mat: 'denim' },
  { brand: 'levis', cat: 'jeans', gender: 'men', type: 'jeans', en: "Levi's 511 Slim Jeans", ru: "Джинсы Levi's 511 Slim", ky: "Levi's 511 Slim джинсысы", price: 6990, old: 7990, colors: [['denim', PX(16390581, 'Wolf Art', 'similar')]], sizes: 'pants', isNew: 0, pop: 83, mat: 'denim' },
  { brand: 'levis', cat: 'jeans', gender: 'men', type: 'jeans', en: "Levi's 510 Skinny Jeans", ru: "Джинсы Levi's 510 Skinny", ky: "Levi's 510 Skinny джинсысы", price: 6490, colors: [['black', PX(3201765, 'Andrew Neel', 'similar')]], sizes: 'pants', isNew: 1, pop: 69, mat: 'denim' },
  { brand: 'wrangler', cat: 'jeans', gender: 'men', type: 'jeans', en: 'Wrangler Texas Regular Jeans', ru: 'Джинсы Wrangler Texas Regular', ky: 'Wrangler Texas Regular джинсысы', price: 4990, colors: [['lightblue', PX(603022, 'NEOSiAM', 'similar')], ['denim']], sizes: 'pants', isNew: 0, pop: 66, mat: 'denim' },
  // --- Куртки ---
  { brand: 'the-north-face', cat: 'jackets', gender: 'men', type: 'puffer', en: 'The North Face 1996 Retro Nuptse Jacket', ru: 'Пуховик The North Face 1996 Retro Nuptse', ky: 'The North Face 1996 Retro Nuptse пуховиги', price: 24990, colors: [['black', PX(16430970, '', 'similar')], ['olive']], sizes: 'apparel', isNew: 1, pop: 97, mat: 'down' },
  { brand: 'columbia', cat: 'jackets', gender: 'women', type: 'puffer', en: 'Columbia Puffect Jacket', ru: 'Куртка Columbia Puffect', ky: 'Columbia Puffect курткасы', price: 11990, colors: [['brown', PX(7494678, '', 'similar')], ['black']], sizes: 'apparel', isNew: 0, pop: 73, mat: 'down' },
  { brand: 'levis', cat: 'jackets', gender: 'men', type: 'jacket', en: "Levi's Trucker Jacket", ru: "Джинсовая куртка Levi's Trucker", ky: "Levi's Trucker джинсы курткасы", price: 8990, colors: [['denim', PX(1040945, '', 'similar')], ['black']], sizes: 'apparel', isNew: 0, pop: 84, mat: 'denim' },
  { brand: 'wrangler', cat: 'jackets', gender: 'men', type: 'jacket', en: 'Wrangler Icons Denim Jacket', ru: 'Джинсовая куртка Wrangler Icons', ky: 'Wrangler Icons джинсы курткасы', price: 7490, colors: [['grey', PX(2344601, 'Steshka Croes', 'similar')]], sizes: 'apparel', isNew: 1, pop: 61, mat: 'denim' },
  // фото — официальная предметная съёмка из папки photos/ (prada-re-nylon-belted-jacket.jpg)
  { brand: 'prada', cat: 'jackets', gender: 'women', type: 'jacket', en: 'Prada Re-Nylon Belted Jacket', ru: 'Куртка Prada Re-Nylon с ремнём', ky: 'Prada Re-Nylon курчоочу менен курткасы', price: 289990, colors: [['black']], own: true, sizes: 'apparel', isNew: 1, pop: 91, mat: 'nylon' },
  { brand: 'zara', cat: 'jackets', gender: 'men', type: 'jacket', en: 'Zara Faux Leather Biker Jacket', ru: 'Куртка-косуха Zara из эко-кожи', ky: 'Zara эко-булгаары косуха курткасы', price: 7990, colors: [['black', PX(12746023, 'Vitaly Gorbachev', 'similar')]], sizes: 'apparel', isNew: 0, pop: 75, mat: 'leather' },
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
  { brand: 'levis', cat: 'jeans', gender: 'women', type: 'jeans', en: "Levi's 501 Original Jeans Women", ru: "Женские джинсы Levi's 501 Original", ky: "Levi's 501 Original аялдар джинсысы", price: 7990, colors: [['denim', PX(17745134, 'Dmitriy Steinke', 'similar')]], sizes: 'pants', isNew: 0, pop: 85, mat: 'denim' },
  { brand: 'zara', cat: 'jeans', gender: 'women', type: 'jeans', en: 'Zara Wide Leg High-Waist Jeans', ru: 'Широкие джинсы Zara с высокой посадкой', ky: 'Zara бийик белдүү кенен джинсысы', price: 3990, colors: [['denim', PX(8217483, 'MART PRODUCTION', 'similar')]], sizes: 'pants', isNew: 1, pop: 72, mat: 'denim' },
  { brand: 'levis', cat: 'jackets', gender: 'women', type: 'jacket', en: "Levi's Original Trucker Jacket Women", ru: "Женская джинсовая куртка Levi's Original Trucker", ky: "Levi's Original Trucker аялдар джинсы курткасы", price: 8490, colors: [['denim', PX(28174872, 'Huy Nguyễn', 'similar')]], sizes: 'apparel', isNew: 0, pop: 78, mat: 'denim' },
  { brand: 'the-north-face', cat: 'jackets', gender: 'women', type: 'puffer', en: 'The North Face 1996 Retro Nuptse Jacket Women', ru: 'Женский пуховик The North Face 1996 Retro Nuptse', ky: 'The North Face 1996 Retro Nuptse аялдар пуховиги', price: 24990, colors: [['black', PX(17474393, '', 'similar')]], sizes: 'apparel', isNew: 1, pop: 90, mat: 'down' },
  // ===== Мужская коллекция: худи, свитшоты, свитеры =====
  { brand: 'carhartt-wip', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'Carhartt WIP Hooded Chase Sweat', ru: 'Худи Carhartt WIP Hooded Chase', ky: 'Carhartt WIP Hooded Chase худиси', price: 8990, colors: [['black', PX(30095394, 'Anastasia Nagibina', 'similar')]], sizes: 'apparel', isNew: 1, pop: 83, mat: 'fleece' },
  { brand: 'the-north-face', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'The North Face Drew Peak Hoodie', ru: 'Худи The North Face Drew Peak', ky: 'The North Face Drew Peak худиси', price: 6990, colors: [['grey', PX(6311719, 'Monstera Production', 'similar')]], sizes: 'apparel', isNew: 0, pop: 80, mat: 'fleece' },
  { brand: 'nike', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'Nike Sportswear Club Fleece Pullover Hoodie', ru: 'Худи Nike Sportswear Club Fleece', ky: 'Nike Sportswear Club Fleece худиси', price: 5990, colors: [['white', PX(8217419, 'MART PRODUCTION', 'similar')]], sizes: 'apparel', isNew: 0, pop: 87, mat: 'fleece' },
  { brand: 'hm', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'H&M Relaxed Fit Hoodie', ru: 'Худи H&M Relaxed Fit', ky: 'H&M Relaxed Fit худиси', price: 2290, colors: [['pink', PX(8422783, 'Pavel Danilyuk', 'similar')]], sizes: 'apparel', isNew: 1, pop: 67, mat: 'fleece' },
  { brand: 'champion', cat: 'hoodies', gender: 'men', type: 'longsleeve', en: 'Champion Reverse Weave Crewneck Sweatshirt', ru: 'Свитшот Champion Reverse Weave', ky: 'Champion Reverse Weave свитшоту', price: 5490, colors: [['white', PX(18819441, 'Youssef Samuil', 'similar')]], sizes: 'apparel', isNew: 0, pop: 70, mat: 'fleece' },
  { brand: 'zara', cat: 'sweaters', gender: 'men', type: 'longsleeve', en: 'Zara Textured Knit Sweater', ru: 'Фактурный свитер Zara', ky: 'Zara фактуралуу свитери', price: 4490, colors: [['beige', PX(3754251, 'Ba Tik', 'similar')]], sizes: 'apparel', isNew: 0, pop: 78, mat: 'wool' },
  { brand: 'uniqlo', cat: 'sweaters', gender: 'men', type: 'longsleeve', en: 'UNIQLO Extra Fine Merino Crew Neck Sweater', ru: 'Свитер UNIQLO Extra Fine Merino', ky: 'UNIQLO Extra Fine Merino свитери', price: 3990, colors: [['orange', PX(10939141, 'Nishant Kumar', 'similar')]], sizes: 'apparel', isNew: 1, pop: 74, mat: 'wool' },
  { brand: 'levis', cat: 'sweaters', gender: 'men', type: 'longsleeve', en: "Levi's Battery Crewneck Sweater", ru: "Свитер Levi's Battery", ky: "Levi's Battery свитери", price: 4990, colors: [['white', PX(9689607, 'Santiago Sauceda González', 'similar')]], sizes: 'apparel', isNew: 0, pop: 69, mat: 'wool' },
  { brand: 'hm', cat: 'sweaters', gender: 'men', type: 'longsleeve', en: 'H&M Regular Fit Fine-knit Jumper', ru: 'Джемпер H&M тонкой вязки', ky: 'H&M ичке токулган джемпери', price: 1990, colors: [['pink', PX(3616389, 'Rodolfo Magalhães', 'similar')]], sizes: 'apparel', isNew: 0, pop: 62, mat: 'wool' },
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

module.exports = { COLORS, SIZES, CATEGORIES, BRANDS, PRODUCTS, describe, PROMOS, pexelsImage, pexelsPage, CATALOG_VERSION: 6 };
