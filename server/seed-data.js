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
  whiteblack: ['efefef', 'Белый/чёрный', 'Ак/кара', 'White/black'],
  whitemulti: ['f2efe9', 'Белый/мультицвет', 'Ак/көп түстүү', 'White/multicolor'],
  multi: ['b8a98a', 'Мультицвет', 'Көп түстүү', 'Multicolor'],
  orange: ['e0682b', 'Оранжевый', 'Кызгылт сары', 'Orange'],
  mint: ['a9cfb4', 'Мятный', 'Жалбыз түс', 'Mint'],
  purple: ['7b5ea7', 'Фиолетовый', 'Кызгылт көк', 'Purple'],
  coral: ['e8665f', 'Коралловый', 'Маржан түс', 'Coral'],
  camo: ['6b6a4f', 'Камуфляж', 'Камуфляж', 'Camo'],
};

const SIZES = {
  apparel: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
  pants: ['28', '30', '32', '34', '36'],
  shoes: ['38', '39', '40', '41', '42', '43', '44', '45'],
  one: ['ONE SIZE'],
};

const CATEGORIES = [
  ['tshirts', 'Футболки', 'Футболкалар', 'T-shirts'],
  ['shirts', 'Рубашки', 'Көйнөктөр', 'Shirts'],
  ['hoodies', 'Худи и свитшоты', 'Худи жана свитшоттор', 'Hoodies & sweatshirts'],
  ['sweaters', 'Свитеры и кофты', 'Свитерлер жана кофталар', 'Sweaters & knitwear'],
  ['jeans', 'Джинсы', 'Джинсылар', 'Jeans'],
  ['pants', 'Брюки', 'Шымдар', 'Trousers'],
  ['jackets', 'Куртки', 'Курткалар', 'Jackets'],
  ['shoes', 'Кроссовки и кеды', 'Кроссовкалар жана кедалар', 'Sneakers'],
  ['accessories', 'Аксессуары', 'Аксессуарлар', 'Accessories'],
];

const BRANDS = [
  { slug: 'nike', name: 'Nike', country: 'USA', founded: 1964, accent: '#f5f5f5',
    d: ['Американский спортивный бренд из Бивертона, Орегон. Кроссовки Air Force 1 и Air Max, спортивная одежда и линия Jordan.',
      'Бивертондон (Орегон) чыккан америкалык спорттук бренд. Air Force 1 жана Air Max кроссовкалары, спорттук кийимдер жана Jordan линиясы.',
      'American sportswear brand from Beaverton, Oregon — Air Force 1 and Air Max sneakers, apparel and the Jordan line.'] },
  { slug: 'adidas', name: 'adidas', country: 'Germany', founded: 1949, accent: '#f5f5f5',
    d: ['Немецкий бренд из Херцогенаураха: три полоски, кеды Superstar и одежда Adicolor.',
      'Херцогенаурахтан чыккан немис бренди: үч сызык, Superstar кедалары жана Adicolor кийимдери.',
      'German brand from Herzogenaurach: the three stripes, Superstar shoes and Adicolor apparel.'] },
  { slug: 'puma', name: 'PUMA', country: 'Germany', founded: 1948, accent: '#f5f5f5',
    d: ['Немецкий спортивный бренд из Херцогенаураха. Легендарные кеды Suede и Clyde, ретро-кроссовки Future Rider и фирменная полоса Formstrip.',
      'Херцогенаурахтан чыккан немис спорттук бренди. Атактуу Suede жана Clyde кедалары, Future Rider ретро-кроссовкалары жана фирмалык Formstrip сызыгы.',
      'German sports brand from Herzogenaurach: the iconic Suede and Clyde, Future Rider retro runners and the Formstrip.'] },
  { slug: 'converse', name: 'Converse', country: 'USA', founded: 1908, accent: '#e8e8e8',
    d: ['Американский бренд из Бостона, создатель кед Chuck Taylor All Star.',
      'Бостондон чыккан америкалык бренд, Chuck Taylor All Star кедаларынын жаратуучусу.',
      'Boston-born brand behind the Chuck Taylor All Star.'] },
  { slug: 'vans', name: 'Vans', country: 'USA', founded: 1966, accent: '#e8e8e8',
    d: ['Калифорнийский бренд скейт-культуры: кеды Old Skool с боковой полосой.',
      'Калифорниядагы скейт-маданияттын бренди: капталында сызыгы бар Old Skool кедалары.',
      'Californian skate brand: the Old Skool with its side stripe.'] },
  { slug: 'new-balance', name: 'New Balance', country: 'USA', founded: 1906, accent: '#e8e8e8',
    d: ['Американский бренд из Бостона, известный беговыми и lifestyle-кроссовками, в том числе классической моделью 574.',
      'Чуркоо жана lifestyle кроссовкалары, анын ичинде классикалык 574 модели менен белгилүү Бостондогу америкалык бренд.',
      'Boston brand known for running and lifestyle sneakers, including the classic 574.'] },
  { slug: 'uniqlo', name: 'UNIQLO', country: 'Japan', founded: 1984, accent: '#e8e8e8',
    d: ['Японский бренд базовой одежды LifeWear: футболки, рубашки, брюки и трикотаж на каждый день.',
      'LifeWear базалык кийимдеринин жапон бренди: күндөлүк футболкалар, көйнөктөр, шымдар жана трикотаж.',
      'Japanese LifeWear basics: everyday tees, shirts, trousers and knitwear.'] },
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
  { slug: 'calvin-klein', name: 'Calvin Klein', country: 'USA', founded: 1968, accent: '#e8e8e8',
    d: ['Американский дом моды из Нью-Йорка: минимализм, узнаваемый логотип и джинсовая линия Calvin Klein Jeans.',
      'Нью-Йорктогу америкалык мода үйү: минимализм, таанымал логотип жана Calvin Klein Jeans линиясы.',
      'New York fashion house known for minimalism, its logo and the Calvin Klein Jeans line.'] },
  { slug: 'herschel', name: 'Herschel Supply Co.', country: 'Canada', founded: 2009, accent: '#e8e8e8',
    d: ['Канадский бренд рюкзаков и сумок из Ванкувера с узнаваемой нашивкой на клапане.',
      'Ванкуверден чыккан рюкзак жана сумкалардын канадалык бренди, капкагында таанымал жамаачысы бар.',
      'Vancouver brand of backpacks and bags with its signature front label.'] },
  { slug: 'prada', name: 'Prada', country: 'Italy', founded: 1913, accent: '#9fc3e0',
    d: ['Итальянский дом моды из Милана. Узнаваемый треугольный логотип и одежда из нейлона Re-Nylon.',
      'Милан шаарынан чыккан италиялык мода үйү. Таанымал үч бурчтуу логотип жана Re-Nylon нейлон кийимдери.',
      'Milan fashion house known for its triangle logo and Re-Nylon pieces.'] },
  { slug: 'zara', name: 'Zara', country: 'Spain', founded: 1975, accent: '#d9d2c5',
    d: ['Испанский fashion-бренд группы Inditex.', 'Inditex тобундагы испан fashion-бренди.', 'Spanish fashion brand from the Inditex group.'] },
];

/*
 * Реальные модели. Фото — бесплатные снимки с Pexels (лицензия Pexels: бесплатно, без обязательной атрибуции; автора указываем).
 * Каждое фото проверено вручную (бренд, модель, цвет, тип вещи, нет чужих логотипов) — см. CATALOG.md.
 * match: 'exact'   — на фото именно эта модель (видно название/характерные детали модели);
 *        'brand'   — на фото вещь этого бренда с его логотипом, модель названа по тому, что видно на фото;
 *        'similar' — иллюстративное фото: тот же тип вещи и цвет, без логотипов (ни своего, ни чужого бренда).
 * Фото с логотипом другого бренда (в том числе на обуви, головном уборе, сумке или вывеске в кадре), другим цветом
 * или другим типом вещи в каталог не допускаются.
 * Фото привязано только к своему цвету; цвета без проверенного фото в каталог не попадают.
 * more — дополнительные фото того же цвета.
 */
const PX = (id, author, match, more = [], focus) => ({ id, author, match, more, focus }); // focus — точка кадрирования (object-position), если товар не в центре снимка
const PRODUCTS = [
  // --- Кроссовки и кеды ---
  { brand: 'nike', cat: 'shoes', gender: 'unisex', type: 'sneakers', en: "Nike Air Force 1 '07", ru: "Кроссовки Nike Air Force 1 '07", ky: "Nike Air Force 1 '07 кроссовкасы", price: 11990, colors: [['white', PX(4277507, 'Nathan J Hilton', 'exact')], ['whitered', PX(4277508, 'Nathan J Hilton', 'exact')]], sizes: 'shoes', isNew: 0, pop: 99, mat: 'leather' },
  { brand: 'nike', cat: 'shoes', gender: 'unisex', type: 'sneakers', en: 'Nike Air Max 1/97 Sean Wotherspoon', ru: 'Кроссовки Nike Air Max 1/97 Sean Wotherspoon', ky: 'Nike Air Max 1/97 Sean Wotherspoon кроссовкасы', price: 42990, colors: [['multi', PX(18946637, '', 'exact')]], sizes: 'shoes', isNew: 1, pop: 80, mat: 'suede' },
  { brand: 'adidas', cat: 'shoes', gender: 'unisex', type: 'sneakers', en: 'adidas Superstar', ru: 'Кеды adidas Superstar', ky: 'adidas Superstar кедалары', price: 9990, colors: [['white', PX(1099231, '', 'exact')]], sizes: 'shoes', isNew: 0, pop: 95, mat: 'leather' },
  { brand: 'puma', cat: 'shoes', gender: 'unisex', type: 'sneakers', en: 'PUMA Suede Classic', ru: 'Кеды PUMA Suede Classic', ky: 'PUMA Suede Classic кедалары', price: 8490, colors: [['black', PX(2882861, '', 'exact')]], sizes: 'shoes', isNew: 0, pop: 92, mat: 'suede' },
  { brand: 'puma', cat: 'shoes', gender: 'unisex', type: 'sneakers', en: 'PUMA Clyde', ru: 'Кеды PUMA Clyde', ky: 'PUMA Clyde кедалары', price: 9490, colors: [['whitemulti', PX(2759783, 'Suraj B', 'exact', [{ id: 2759785, author: 'Suraj B' }])]], sizes: 'shoes', isNew: 1, pop: 86, mat: 'leather' },
  { brand: 'puma', cat: 'shoes', gender: 'unisex', type: 'sneakers', en: 'PUMA Future Rider', ru: 'Кроссовки PUMA Future Rider', ky: 'PUMA Future Rider кроссовкасы', price: 7990, colors: [['multi', PX(6776561, '', 'exact')]], sizes: 'shoes', isNew: 1, pop: 81, mat: 'suede' },
  { brand: 'converse', cat: 'shoes', gender: 'unisex', type: 'sneakers', en: 'Converse Chuck Taylor All Star Hi', ru: 'Кеды Converse Chuck Taylor All Star Hi', ky: 'Converse Chuck Taylor All Star Hi кедалары', price: 6490, colors: [['black', PX(7900619, '', 'exact')]], sizes: 'shoes', isNew: 0, pop: 93, mat: 'canvas' },
  { brand: 'vans', cat: 'shoes', gender: 'unisex', type: 'sneakers', en: 'Vans Old Skool', ru: 'Кеды Vans Old Skool', ky: 'Vans Old Skool кедалары', price: 6990, colors: [['black', PX(593163, 'Kaique Rocha', 'exact')]], sizes: 'shoes', isNew: 0, pop: 90, mat: 'suede' },
  { brand: 'new-balance', cat: 'shoes', gender: 'unisex', type: 'sneakers', en: 'New Balance 574', ru: 'Кроссовки New Balance 574', ky: 'New Balance 574 кроссовкасы', price: 9490, colors: [['grey', PX(12607446, 'Wayne Lee', 'exact')]], sizes: 'shoes', isNew: 1, pop: 88, mat: 'suede' },
  // --- Футболки ---
  { brand: 'nike', cat: 'tshirts', gender: 'men', type: 'tshirt', en: 'Nike Sportswear Club T-Shirt', ru: 'Футболка Nike Sportswear Club', ky: 'Nike Sportswear Club футболкасы', price: 2490, old: 2990, colors: [['black', PX(18843499, '', 'similar')]], sizes: 'apparel', isNew: 0, pop: 92, mat: 'cotton' },
  { brand: 'nike', cat: 'tshirts', gender: 'women', type: 'tshirt', en: 'Nike Sportswear Futura Logo T-Shirt Women', ru: 'Женская футболка Nike Sportswear с логотипом Futura', ky: 'Nike Sportswear Futura логотиби бар аялдар футболкасы', price: 2790, colors: [['black', PX(10371081, '', 'brand')]], sizes: 'apparel', isNew: 1, pop: 87, mat: 'cotton' },
  { brand: 'adidas', cat: 'tshirts', gender: 'men', type: 'tshirt', en: 'adidas 3-Stripes Training Jersey', ru: 'Тренировочная футболка adidas с тремя полосками', ky: 'adidas үч сызыктуу машыгуу футболкасы', price: 3490, colors: [['whiteblack', PX(11726363, '', 'brand')]], sizes: 'apparel', isNew: 1, pop: 79, mat: 'poly' },
  { brand: 'uniqlo', cat: 'tshirts', gender: 'unisex', type: 'tshirt', en: 'UNIQLO U Crew Neck T-Shirt', ru: 'Футболка UNIQLO U Crew Neck', ky: 'UNIQLO U Crew Neck футболкасы', price: 1490, colors: [['white', PX(17858295, 'Estefania Milazzo', 'similar')]], sizes: 'apparel', isNew: 0, pop: 85, mat: 'cotton' },
  { brand: 'carhartt-wip', cat: 'tshirts', gender: 'men', type: 'tshirt', en: 'Carhartt WIP Pocket T-Shirt', ru: 'Футболка Carhartt WIP Pocket', ky: 'Carhartt WIP Pocket футболкасы', price: 3290, colors: [['black', PX(9558707, 'MART PRODUCTION', 'similar')]], sizes: 'apparel', isNew: 1, pop: 74, mat: 'cotton' },
  { brand: 'levis', cat: 'tshirts', gender: 'unisex', type: 'tshirt', en: "Levi's Classic Crewneck T-Shirt", ru: "Футболка Levi's Classic Crewneck", ky: "Levi's Classic Crewneck футболкасы", price: 2490, colors: [['white', PX(8498700, 'Ivan S', 'similar')]], sizes: 'apparel', isNew: 0, pop: 70, mat: 'cotton' },
  { brand: 'hm', cat: 'tshirts', gender: 'men', type: 'tshirt', en: 'H&M Regular Fit T-shirt', ru: 'Футболка H&M Regular Fit', ky: 'H&M Regular Fit футболкасы', price: 990, colors: [['white', PX(9775889, 'SHVETS production', 'similar')]], sizes: 'apparel', isNew: 0, pop: 78, mat: 'cotton' },
  // --- Рубашки ---
  { brand: 'uniqlo', cat: 'shirts', gender: 'men', type: 'shirt', en: 'UNIQLO Easy Care Stretch Slim Fit Shirt', ru: 'Рубашка UNIQLO Easy Care Stretch Slim Fit', ky: 'UNIQLO Easy Care Stretch Slim Fit көйнөгү', price: 2490, colors: [['white', PX(4098353, 'cottonbro studio', 'similar')], ['navy', PX(18516993, '', 'similar')]], sizes: 'apparel', isNew: 1, pop: 83, mat: 'stretch' },
  { brand: 'hm', cat: 'shirts', gender: 'men', type: 'shirt', en: 'H&M Regular Fit Checked Cotton Shirt', ru: 'Рубашка H&M Regular Fit в клетку', ky: 'H&M Regular Fit чакмак көйнөгү', price: 1790, colors: [['blue', PX(18838537, '', 'similar')]], sizes: 'apparel', isNew: 0, pop: 71, mat: 'cotton' },
  { brand: 'zara', cat: 'shirts', gender: 'men', type: 'shirt', en: 'Zara Check Overshirt', ru: 'Рубашка-куртка Zara в клетку', ky: 'Zara чакмак көйнөк-курткасы', price: 3990, colors: [['beige', PX(34947524, '', 'similar')]], sizes: 'apparel', isNew: 1, pop: 76, mat: 'flannel' },
  { brand: 'hm', cat: 'shirts', gender: 'women', type: 'shirt', en: 'H&M Oversized Linen-blend Shirt', ru: 'Рубашка H&M оверсайз из льна', ky: 'H&M зыгыр аралаш оверсайз көйнөгү', price: 2290, colors: [['white', PX(13347111, 'Mathilde Langevin', 'similar')]], sizes: 'apparel', isNew: 1, pop: 74, mat: 'linen' },
  // --- Худи и свитшоты ---
  { brand: 'champion', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'Champion Reverse Weave Hoodie', ru: 'Худи Champion Reverse Weave', ky: 'Champion Reverse Weave худиси', price: 6490, colors: [['white', PX(6311503, 'Monstera Production', 'similar')]], sizes: 'apparel', isNew: 0, pop: 79, mat: 'fleece' },
  { brand: 'adidas', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'adidas Adicolor Classics Trefoil Hoodie', ru: 'Худи adidas Adicolor Classics Trefoil', ky: 'adidas Adicolor Classics Trefoil худиси', price: 5990, colors: [['blue', PX(48013, 'Kaique Rocha', 'exact')]], sizes: 'apparel', isNew: 0, pop: 81, mat: 'fleece' },
  { brand: 'uniqlo', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'UNIQLO Sweat Pullover Hoodie', ru: 'Худи UNIQLO Sweat Pullover', ky: 'UNIQLO Sweat Pullover худиси', price: 2990, colors: [['mint', PX(9775733, '', 'similar')]], sizes: 'apparel', isNew: 1, pop: 64, mat: 'fleece' },
  { brand: 'calvin-klein', cat: 'hoodies', gender: 'men', type: 'longsleeve', en: 'Calvin Klein Logo Crewneck Sweatshirt', ru: 'Свитшот Calvin Klein с логотипом', ky: 'Calvin Klein логотиби бар свитшоту', price: 6990, colors: [['white', PX(9689607, 'Santiago Sauceda González', 'brand')]], sizes: 'apparel', isNew: 1, pop: 84, mat: 'fleece' },
  // --- Джинсы ---
  { brand: 'levis', cat: 'jeans', gender: 'men', type: 'jeans', en: "Levi's 501 Original Fit Jeans", ru: "Джинсы Levi's 501 Original Fit", ky: "Levi's 501 Original Fit джинсысы", price: 7990, colors: [['denim', PX(13976002, '', 'similar')]], sizes: 'pants', isNew: 0, pop: 94, mat: 'denim' },
  { brand: 'levis', cat: 'jeans', gender: 'men', type: 'jeans', en: "Levi's 511 Slim Jeans", ru: "Джинсы Levi's 511 Slim", ky: "Levi's 511 Slim джинсысы", price: 6990, old: 7990, colors: [['denim', PX(16390581, 'Wolf Art', 'similar')]], sizes: 'pants', isNew: 0, pop: 83, mat: 'denim' },
  { brand: 'wrangler', cat: 'jeans', gender: 'men', type: 'jeans', en: 'Wrangler Texas Regular Jeans', ru: 'Джинсы Wrangler Texas Regular', ky: 'Wrangler Texas Regular джинсысы', price: 4990, colors: [['lightblue', PX(603022, 'NEOSiAM', 'similar')]], sizes: 'pants', isNew: 0, pop: 66, mat: 'denim' },
  // --- Брюки ---
  { brand: 'levis', cat: 'pants', gender: 'men', type: 'pants', en: "Levi's XX Chino Standard Taper", ru: "Брюки-чинос Levi's XX Chino Standard Taper", ky: "Levi's XX Chino Standard Taper чинос шымы", price: 5490, colors: [['beige', PX(8525633, 'Pavel Danilyuk', 'similar')]], sizes: 'pants', isNew: 1, pop: 77, mat: 'stretch' },
  { brand: 'uniqlo', cat: 'pants', gender: 'men', type: 'pants', en: 'UNIQLO Smart Ankle Pants', ru: 'Брюки UNIQLO Smart Ankle', ky: 'UNIQLO Smart Ankle шымы', price: 2990, colors: [['cream', PX(12056637, 'Elina Volkova', 'similar')]], sizes: 'pants', isNew: 0, pop: 69, mat: 'stretch' },
  { brand: 'zara', cat: 'pants', gender: 'women', type: 'pants', en: 'Zara High-Waist Wide-Leg Trousers', ru: 'Широкие брюки Zara с высокой посадкой', ky: 'Zara бийик белдүү кенен шымы', price: 3490, colors: [['beige', PX(18173600, '', 'similar')]], sizes: 'apparel', isNew: 1, pop: 75, mat: 'viscose' },
  // --- Куртки ---
  { brand: 'the-north-face', cat: 'jackets', gender: 'men', type: 'puffer', en: 'The North Face Aconcagua Jacket', ru: 'Пуховик The North Face Aconcagua', ky: 'The North Face Aconcagua пуховиги', price: 19990, colors: [['black', PX(16430970, '', 'similar')]], sizes: 'apparel', isNew: 1, pop: 89, mat: 'down' },
  { brand: 'columbia', cat: 'jackets', gender: 'women', type: 'puffer', en: 'Columbia Puffect Jacket', ru: 'Куртка Columbia Puffect', ky: 'Columbia Puffect курткасы', price: 11990, colors: [['brown', PX(7494678, '', 'similar')]], sizes: 'apparel', isNew: 0, pop: 73, mat: 'down' },
  // фото — официальная предметная съёмка из папки photos/ (prada-re-nylon-belted-jacket.jpg)
  { brand: 'prada', cat: 'jackets', gender: 'women', type: 'jacket', en: 'Prada Re-Nylon Belted Jacket', ru: 'Куртка Prada Re-Nylon с ремнём', ky: 'Prada Re-Nylon курчоочу менен курткасы', price: 289990, colors: [['black']], own: true, sizes: 'apparel', isNew: 1, pop: 91, mat: 'nylon' },
  { brand: 'zara', cat: 'jackets', gender: 'men', type: 'jacket', en: 'Zara Faux Leather Jacket', ru: 'Куртка Zara из эко-кожи', ky: 'Zara эко-булгаары курткасы', price: 7990, colors: [['black', PX(1824561, '', 'similar')]], sizes: 'apparel', isNew: 0, pop: 75, mat: 'leather' },
  // ===== Женская коллекция =====
  { brand: 'nike', cat: 'hoodies', gender: 'women', type: 'hoodie', en: 'Nike Sportswear Phoenix Fleece Oversized Hoodie', ru: 'Женское худи Nike Sportswear Phoenix Fleece оверсайз', ky: 'Nike Sportswear Phoenix Fleece аялдар оверсайз худиси', price: 7490, colors: [['pink', PX(10877553, 'Елена Вотинцева', 'similar')]], sizes: 'apparel', isNew: 1, pop: 89, mat: 'fleece' },
  { brand: 'champion', cat: 'hoodies', gender: 'women', type: 'hoodie', en: 'Champion Reverse Weave Hoodie Women', ru: 'Женское худи Champion Reverse Weave', ky: 'Champion Reverse Weave аялдар худиси', price: 6490, colors: [['lightblue', PX(2395842, 'Tina Johnstone', 'similar')]], sizes: 'apparel', isNew: 0, pop: 77, mat: 'fleece' },
  { brand: 'hm', cat: 'hoodies', gender: 'women', type: 'hoodie', en: 'H&M Zip-through Hoodie', ru: 'Худи H&M на молнии', ky: 'H&M сыдырмалуу худиси', price: 2490, old: 2990, colors: [['white', PX(24797011, 'Daniel Duarte', 'similar')]], sizes: 'apparel', isNew: 0, pop: 76, mat: 'fleece' },
  { brand: 'uniqlo', cat: 'hoodies', gender: 'women', type: 'hoodie', en: 'UNIQLO Sweat Pullover Hoodie Women', ru: 'Женское худи UNIQLO Sweat Pullover', ky: 'UNIQLO Sweat Pullover аялдар худиси', price: 2990, colors: [['purple', PX(6311498, 'Monstera Production', 'similar')]], sizes: 'apparel', isNew: 1, pop: 68, mat: 'fleece' },
  { brand: 'zara', cat: 'sweaters', gender: 'women', type: 'longsleeve', en: 'Zara Chunky Cable-Knit Sweater', ru: 'Объёмный свитер Zara с косами', ky: 'Zara өрүм оймолуу калың свитери', price: 4990, colors: [['cream', PX(6789127, 'Ivan S', 'similar')]], sizes: 'apparel', isNew: 1, pop: 80, mat: 'wool' },
  { brand: 'zara', cat: 'sweaters', gender: 'women', type: 'longsleeve', en: 'Zara Openwork Knit Sweater with Collar', ru: 'Ажурный свитер Zara с воротником', ky: 'Zara жакалуу ажур свитери', price: 5490, colors: [['cream', PX(9551263, 'Lada Rezantseva', 'similar')]], sizes: 'apparel', isNew: 0, pop: 73, mat: 'wool' },
  { brand: 'uniqlo', cat: 'sweaters', gender: 'women', type: 'longsleeve', en: 'UNIQLO Souffle Yarn Crew Neck Sweater', ru: 'Свитер UNIQLO Souffle Yarn с круглым вырезом', ky: 'UNIQLO Souffle Yarn тегерек моюнчалуу свитери', price: 3490, colors: [['beige', PX(7760243, 'cottonbro studio', 'similar')]], sizes: 'apparel', isNew: 0, pop: 71, mat: 'wool' },
  { brand: 'hm', cat: 'sweaters', gender: 'women', type: 'longsleeve', en: 'H&M Rib-knit Turtleneck Sweater', ru: 'Водолазка H&M в рубчик', ky: 'H&M рубчик водолазкасы', price: 1990, colors: [['beige', PX(5491145, 'cottonbro studio', 'similar')]], sizes: 'apparel', isNew: 0, pop: 66, mat: 'wool' },
  { brand: 'levis', cat: 'tshirts', gender: 'women', type: 'tshirt', en: "Levi's The Perfect Tee", ru: "Женская футболка Levi's The Perfect Tee", ky: "Levi's The Perfect Tee аялдар футболкасы", price: 2290, colors: [['white', PX(6786614, 'Artem Podrez', 'similar')]], sizes: 'apparel', isNew: 0, pop: 75, mat: 'cotton' },
  { brand: 'hm', cat: 'tshirts', gender: 'women', type: 'tshirt', en: 'H&M Oversized Cotton T-shirt', ru: 'Женская футболка H&M оверсайз', ky: 'H&M оверсайз аялдар футболкасы', price: 790, colors: [['black', PX(9558252, 'MART PRODUCTION', 'similar')]], sizes: 'apparel', isNew: 0, pop: 65, mat: 'cotton' },
  { brand: 'levis', cat: 'jeans', gender: 'women', type: 'jeans', en: "Levi's 501 Original Jeans Women", ru: "Женские джинсы Levi's 501 Original", ky: "Levi's 501 Original аялдар джинсысы", price: 7990, colors: [['lightblue', PX(17745134, 'Dmitriy Steinke', 'similar')]], sizes: 'pants', isNew: 0, pop: 85, mat: 'denim' },
  { brand: 'levis', cat: 'jackets', gender: 'women', type: 'jacket', en: "Levi's Original Trucker Jacket Women", ru: "Женская джинсовая куртка Levi's Original Trucker", ky: "Levi's Original Trucker аялдар джинсы курткасы", price: 8490, colors: [['lightblue', PX(7707376, '', 'similar')]], sizes: 'apparel', isNew: 0, pop: 78, mat: 'denim' },
  // ===== Мужская коллекция: худи, свитшоты, свитеры =====
  { brand: 'nike', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'Nike Sportswear Club Fleece Pullover Hoodie', ru: 'Худи Nike Sportswear Club Fleece', ky: 'Nike Sportswear Club Fleece худиси', price: 5990, colors: [['white', PX(8217419, 'MART PRODUCTION', 'similar', [{ id: 8217415, author: 'MART PRODUCTION' }])]], sizes: 'apparel', isNew: 0, pop: 87, mat: 'fleece' },
  { brand: 'hm', cat: 'hoodies', gender: 'men', type: 'hoodie', en: 'H&M Relaxed Fit Short-sleeve Hoodie', ru: 'Худи H&M Relaxed Fit с коротким рукавом', ky: 'H&M Relaxed Fit кыска жеңдүү худиси', price: 2290, colors: [['coral', PX(8422783, 'Pavel Danilyuk', 'similar')]], sizes: 'apparel', isNew: 1, pop: 67, mat: 'fleece' },
  { brand: 'zara', cat: 'sweaters', gender: 'men', type: 'longsleeve', en: 'Zara Textured Knit Sweater', ru: 'Фактурный свитер Zara', ky: 'Zara фактуралуу свитери', price: 4490, colors: [['beige', PX(3754251, 'Ba Tik', 'similar')]], sizes: 'apparel', isNew: 0, pop: 78, mat: 'wool' },
  { brand: 'uniqlo', cat: 'sweaters', gender: 'men', type: 'longsleeve', en: 'UNIQLO Extra Fine Merino Ribbed Turtleneck', ru: 'Водолазка UNIQLO Extra Fine Merino в рубчик', ky: 'UNIQLO Extra Fine Merino рубчик водолазкасы', price: 3990, colors: [['grey', PX(20359830, '', 'similar')]], sizes: 'apparel', isNew: 1, pop: 74, mat: 'wool' },
  // ===== Аксессуары =====
  { brand: 'nike', cat: 'accessories', gender: 'unisex', type: 'cap', en: 'Nike Air Jordan Jumpman Snapback Cap', ru: 'Кепка Nike Air Jordan Jumpman Snapback', ky: 'Nike Air Jordan Jumpman Snapback кепкасы', price: 2990, colors: [['black', PX(5343089, 'Nathan J Hilton', 'brand')]], sizes: 'one', isNew: 1, pop: 83, mat: 'cotton' },
  { brand: 'uniqlo', cat: 'accessories', gender: 'unisex', type: 'cap', en: 'UNIQLO HEATTECH Knitted Beanie', ru: 'Шапка-бини UNIQLO HEATTECH', ky: 'UNIQLO HEATTECH токулган бини баш кийими', price: 990, colors: [['black', PX(7494112, 'cottonbro studio', 'similar')]], sizes: 'one', isNew: 0, pop: 72, mat: 'acrylic' },
  { brand: 'herschel', cat: 'accessories', gender: 'unisex', type: 'backpack', en: 'Herschel Supply Co. Classic Backpack Camo', ru: 'Рюкзак Herschel Supply Co. Classic камуфляж', ky: 'Herschel Supply Co. Classic камуфляж рюкзагы', price: 6990, colors: [['camo', PX(174662, 'Pineapple Supply Co.', 'brand', [{ id: 137127, author: 'Pineapple Supply Co.', focus: '12% 60%' }], '92% 55%')]], sizes: 'one', isNew: 1, pop: 79, mat: 'poly' },
  { brand: 'hm', cat: 'accessories', gender: 'unisex', type: 'bag', en: 'H&M Cotton Canvas Tote Bag', ru: 'Сумка-шопер H&M из хлопкового канваса', ky: 'H&M пахта канвас шопер сумкасы', price: 790, colors: [['cream', PX(6787035, 'Artem Podrez', 'similar')]], sizes: 'one', isNew: 0, pop: 63, mat: 'canvas' },
];

/**
 * Старые адреса товаров → новые (после проверки фото часть моделей переименована по тому, что реально на снимке).
 * Нужны, чтобы не ломались напечатанные QR-коды (/p/<slug>), закладки и ссылки.
 */
const SLUG_ALIASES = {
  'nike-sportswear-club-fleece-full-zip-hoodie': 'nike-sportswear-club-fleece-pullover-hoodie',
  'the-north-face-1996-retro-nuptse-jacket-women': 'the-north-face-aconcagua-jacket',
  'levis-510-skinny-jeans': 'levis-511-slim-jeans',
  'levis-original-housemark-tee': 'levis-classic-crewneck-t-shirt',
  'adidas-adicolor-essentials-trefoil-hoodie': 'adidas-adicolor-classics-trefoil-hoodie',
  'the-north-face-1996-retro-nuptse-jacket': 'the-north-face-aconcagua-jacket',
  'zara-faux-leather-biker-jacket': 'zara-faux-leather-jacket',
  'nike-sportswear-club-fleece-hoodie-women': 'nike-sportswear-futura-logo-t-shirt-women',
  'h-and-m-oversized-hoodie': 'h-and-m-zip-through-hoodie',
  'uniqlo-sweat-full-zip-hoodie-women': 'uniqlo-sweat-pullover-hoodie-women',
  'zara-soft-knit-sweater': 'zara-chunky-cable-knit-sweater',
  'zara-cable-knit-sweater': 'zara-openwork-knit-sweater-with-collar',
  'h-and-m-fitted-cotton-t-shirt': 'h-and-m-oversized-cotton-t-shirt',
  'zara-wide-leg-high-waist-jeans': 'zara-high-waist-wide-leg-trousers',
  'h-and-m-relaxed-fit-hoodie': 'h-and-m-relaxed-fit-short-sleeve-hoodie',
  'uniqlo-extra-fine-merino-crew-neck-sweater': 'uniqlo-extra-fine-merino-ribbed-turtleneck',
};

/** Что проверено на фото — выводится из уровня соответствия (заполняется при ручной проверке) */
const CHECKS = {
  exact: { brand: true, model: true, color: true, type: true, noForeignLogo: true },
  brand: { brand: true, model: false, color: true, type: true, noForeignLogo: true },
  similar: { brand: false, model: false, color: true, type: true, noForeignLogo: true },
};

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
  acrylic: ['мягкий акрил', 'жумшак акрил', 'soft acrylic'],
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

module.exports = { COLORS, SIZES, CATEGORIES, BRANDS, PRODUCTS, CHECKS, SLUG_ALIASES, describe, PROMOS, pexelsImage, pexelsPage, CATALOG_VERSION: 7 };
