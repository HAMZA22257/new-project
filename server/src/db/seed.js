import { sql } from './index.js';
import { buildSearchText, normalizeArabic } from '../lib/text.js';
import { STARTER_ARTICLES } from './articlesSeed.js';
import { applyServiceDefaults } from './serviceDefaults.js';
import { GEO_VERSION, importGeo } from './geoSeed.js';

// البيانات المرجعية فقط (تصنيفات، خدمات، مدن، أحياء، باقات) — تُضاف مرة واحدة عند أول تشغيل،
// وبعدها تُدار بالكامل من لوحة الإدارة. لا توجد هنا أي شركات أو مستخدمين أو تقييمات وهمية.

// إصدار قائمة الخدمات: الخدمات الجديدة تحمل since = الإصدار الذي أضافها، فتُضاف مرة واحدة للمواقع القائمة
// بدون إعادة أي خدمة حذفها المالك من لوحة الإدارة.
const CATALOG_VERSION = 3;

const CATALOG = [
  {
    slug: 'home', name_ar: 'خدمات المنزل', name_en: 'Home', icon: 'home',
    services: [
      { slug: 'electricity', name_ar: 'كهرباء', name_en: 'Electrical', icon: 'zap', keywords: 'كهربائي كهربا فيش افياش اناره لمبات قاطع تمديدات electrician ثريا ثريات نجف سبوت مروحه مراوح انوار يكهرب يكهربني kahraba2y kahrabai جرس انتركوم ترمش طبلون',
        types: [['تمديدات كهربائية', 'Wiring'], ['إصلاح أعطال', 'Fault repair'], ['تركيب إنارة', 'Lighting installation'], ['لوحات وقواطع', 'Panels & breakers']] },
      { slug: 'plumbing', name_ar: 'سباكة', name_en: 'Plumbing', icon: 'droplets', keywords: 'سباك تسريب تسرب مويه ماء مواسير حنفيه سخان مجاري plumber sink clogged clog drain blocked toilet pipe leak leaking faucet tap مغسله مسدود مسدوده انسداد سيفون شطاف بلاعه sabbak sabak افرنجي كرسي يهرب يخر تهريب ماسوره مواسير انفجرت انفجر مصرفه دش ضغط يسلك تسليك يسرب خلاط حمام',
        types: [['كشف تسربات', 'Leak detection'], ['صيانة سباكة', 'Plumbing repair'], ['تركيب أدوات صحية', 'Fixture installation'], ['تسليك مجاري', 'Drain cleaning'], ['سخانات', 'Water heaters']] },
      { slug: 'ac', name_ar: 'تكييف', name_en: 'Air conditioning', icon: 'snowflake', keywords: 'مكيف مكيفات تكييف سبليت شباك مركزي مخفي فريون تبريد يبرد ac يقطر تقطير leaking dripping كمبروسر كمبرسور mukayyaf mukayef takyeef takyif ينظف تعبئه ريموت فك',
        types: [['صيانة', 'Maintenance'], ['تنظيف', 'Cleaning'], ['تركيب', 'Installation'], ['فك وتركيب', 'Removal & reinstall'], ['تعبئة فريون', 'Freon refill'], ['إصلاح عطل', 'Fault repair']] },
      { slug: 'pest-control', name_ar: 'مكافحة حشرات', name_en: 'Pest control', icon: 'bug', keywords: 'حشرات صراصير صرصور حشره بق نمل ابيض فيران فئران رش مبيد cockroach cockroaches roaches pests termites bed bugs كنب سرير فراش وزغ وزغه برص سحالي فار بلاعه sarasir بعوض ناموس معشش 7asharat hasharat طرد حمام',
        types: [['رش مبيدات', 'Spraying'], ['مكافحة النمل الأبيض', 'Termites'], ['مكافحة القوارض', 'Rodents']] },
      { slug: 'moving', name_ar: 'نقل أثاث', name_en: 'Furniture moving', icon: 'truck', keywords: 'نقل عفش اثاث تغليف دينا انقل انتقل اغراض اغراضي فك انقلها وانقلها عفشي اغراضي اشيل movers mover moving naql afsh',
        types: [['نقل داخل المدينة', 'Within city'], ['نقل بين المدن', 'Between cities'], ['فك وتركيب أثاث', 'Disassembly & assembly'], ['تغليف', 'Packing']] },
      { slug: 'carpentry', name_ar: 'نجارة', name_en: 'Carpentry', icon: 'hammer', keywords: 'نجار ابواب خشب دواليب مطابخ خشبيه دولاب دواليب خزانه باب مكسور carpenter كبت كبتات تفصيل كرسي درج ادراج يحك',
        types: [['أبواب', 'Doors'], ['خزائن ودواليب', 'Cabinets & wardrobes'], ['إصلاح أثاث', 'Furniture repair']] },
      { since: 2, urgent: true, slug: 'locksmith', name_ar: 'فتح أقفال ومفاتيح', name_en: 'Locksmith', icon: 'key', keywords: 'قفل اقفال مفتاح مفاتيح فتح باب نسخ مفاتيح خزنه داخل مقفل ينفتح قفلت locked كالون',
        types: [['فتح أبواب', 'Door opening'], ['نسخ مفاتيح', 'Key cutting'], ['تركيب وتغيير أقفال', 'Lock installation'], ['فتح خزائن', 'Safe opening']] },
      { since: 2, slug: 'satellite', name_ar: 'دش وتعليق شاشات', name_en: 'Satellite & TV mounting', icon: 'satellite-dish', keywords: 'دش الدش دشي ستلايت رسيفر شاشه شاشات تلفزيون تعليق برمجه تركيب',
        types: [['تركيب دش', 'Dish installation'], ['برمجة رسيفر', 'Receiver setup'], ['تعليق شاشات', 'TV wall mounting']] },
      { since: 2, slug: 'solar', name_ar: 'طاقة شمسية', name_en: 'Solar energy', icon: 'sun', keywords: 'طاقه شمسيه الواح شمسيه سخان شمسي',
        types: [['تركيب ألواح', 'Panel installation'], ['صيانة أنظمة', 'System maintenance'], ['سخانات شمسية', 'Solar water heaters']] },
      { since: 2, slug: 'pools', name_ar: 'مسابح', name_en: 'Swimming pools', icon: 'pool', keywords: 'مسبح مسابح سباحه فلاتر مضخات pool',
        types: [['إنشاء مسابح', 'Construction'], ['تنظيف وصيانة', 'Cleaning & maintenance'], ['فلاتر ومضخات', 'Filters & pumps']] },
      { since: 3, urgent: true, slug: 'septic', name_ar: 'شفط بيارات وصرف صحي', name_en: 'Septic & sewage pumping', icon: 'toilet', keywords: 'بياره بيارة شفط صرف صحي وايت صرف مجاري طفح سحب',
        types: [['شفط بيارات', 'Septic pumping'], ['تسليك صرف', 'Sewer unclogging'], ['تنظيف خزانات الصرف', 'Sewage tank cleaning']] },
      { since: 3, urgent: true, slug: 'water-tanker', name_ar: 'وايت ماء', name_en: 'Water tanker delivery', icon: 'droplet', keywords: 'وايت مويه موية ماء تحليه توصيل ماء صهريج تعبئه خزان',
        types: [['ماء تحلية', 'Desalinated water'], ['ماء شرب', 'Drinking water'], ['تعبئة خزانات', 'Tank filling']] },
      { since: 3, slug: 'gas', name_ar: 'تمديد وتوصيل غاز', name_en: 'Gas installation & delivery', icon: 'flame', keywords: 'غاز اسطوانه دبه غاز تمديد غاز مركزي تسريب غاز',
        types: [['تمديد غاز مركزي', 'Central gas lines'], ['توصيل أسطوانات', 'Cylinder delivery'], ['كشف تسرب الغاز', 'Gas leak detection']] },
      { since: 3, slug: 'garage-doors', name_ar: 'أبواب كراجات وأوتوماتيك', name_en: 'Garage & automatic doors', icon: 'warehouse', keywords: 'باب كراج ابواب كراجات شتر رول باب اوتوماتيك ريموت جراج قراج',
        types: [['أبواب كراجات', 'Garage doors'], ['أبواب شتر', 'Roller shutters'], ['محركات وريموت', 'Motors & remotes']] },
      { since: 3, slug: 'upholstery', name_ar: 'تنجيد وستائر', name_en: 'Upholstery & curtains', icon: 'armchair', keywords: 'تنجيد كنب ستائر ستاير مفروشات تفصيل قماش كراسي كرسي',
        types: [['تنجيد كنب', 'Sofa upholstery'], ['تفصيل ستائر', 'Custom curtains'], ['تركيب ستائر', 'Curtain installation']] },
    ],
  },
  {
    slug: 'cars', name_ar: 'السيارات', name_en: 'Cars', icon: 'car',
    services: [
      { slug: 'car-maintenance', name_ar: 'صيانة سيارات', name_en: 'Car maintenance', icon: 'wrench', keywords: 'ميكانيكي ورشه زيت فرامل محرك مكينه سياره سيارات وزيت زيوت فلتر شكمان اكزوز عادم ماكينه طبلون فحمات فحمه فرامل دركسون لمبه',
        types: [['صيانة دورية', 'Periodic service'], ['تغيير زيت', 'Oil change'], ['فرامل', 'Brakes'], ['ميكانيكا', 'Mechanical']] },
      { slug: 'car-electric', name_ar: 'كهرباء سيارات', name_en: 'Car electrical', icon: 'battery-charging', keywords: 'بطاريه بطريه كهربائي سيارات برمجه سياره تطقطق battery',
        types: [['بطاريات', 'Batteries'], ['برمجة', 'Programming'], ['أعطال كهربائية', 'Electrical faults']] },
      { slug: 'car-ac', name_ar: 'تكييف سيارات', name_en: 'Car A/C', icon: 'fan', keywords: 'مكيف سياره سيارات فريون تعبئه',
        types: [['تعبئة فريون', 'Freon refill'], ['صيانة كمبروسر', 'Compressor repair']] },
      { slug: 'car-wash', name_ar: 'غسيل سيارات', name_en: 'Car wash', icon: 'spray-can', keywords: 'غسيل تنظيف تلميع بوليش سياره سيارات مغسله متنقل يغسل يغسلها',
        types: [['غسيل خارجي', 'Exterior'], ['غسيل داخلي', 'Interior'], ['تلميع', 'Polishing'], ['غسيل متنقل', 'Mobile wash']] },
      { urgent: true, slug: 'towing', name_ar: 'سحب سيارات', name_en: 'Towing', icon: 'truck', keywords: 'سطحه ونش سحب سياره سيارات tow',
        types: [['سطحة داخل المدينة', 'Within city'], ['سطحة بين المدن', 'Between cities']] },
      { since: 2, urgent: true, slug: 'roadside', name_ar: 'مساعدة على الطريق', name_en: 'Roadside assistance', icon: 'life-buoy', keywords: 'فزعه طريق بطاريه اشتراك وقود بنزين فتح سياره مفتاح داخل بنشر',
        types: [['اشتراك بطارية', 'Jump start'], ['توصيل وقود', 'Fuel delivery'], ['فتح سيارة', 'Car unlocking'], ['تبديل إطار', 'Spare tire change']] },
      { since: 2, urgent: true, slug: 'tires', name_ar: 'بنشر وإطارات', name_en: 'Tires', icon: 'disc', keywords: 'بنشر كفر كفرات اطار اطارات ترصيص ميزان كفر كفري نايم بنشرت بنشر flat tire tyre puncture',
        types: [['تغيير إطارات', 'Tire change'], ['ترصيص وميزان', 'Balancing & alignment'], ['بنشر متنقل', 'Mobile tire service']] },
      { since: 2, slug: 'body-paint', name_ar: 'سمكرة ودهان', name_en: 'Body & paint', icon: 'paintbrush', keywords: 'سمكره دهان رش سياره صدمه حادث خدوش سمكري سمكريه صدام',
        types: [['سمكرة', 'Body repair'], ['دهان', 'Paint'], ['إزالة خدوش', 'Scratch removal']] },
      { since: 2, slug: 'car-tint', name_ar: 'تظليل وحماية', name_en: 'Tint & protection', icon: 'shield-check', keywords: 'تظليل عازل حراري نانو سيراميك حمايه طلاء',
        types: [['تظليل', 'Window tint'], ['نانو سيراميك', 'Ceramic coating'], ['حماية الطلاء', 'Paint protection film']] },
      { since: 2, slug: 'car-inspection', name_ar: 'فحص سيارات', name_en: 'Car inspection', icon: 'clipboard-check', keywords: 'فحص كمبيوتر قبل الشراء فحص سياره مستعمله',
        types: [['فحص قبل الشراء', 'Pre-purchase inspection'], ['فحص كمبيوتر', 'Diagnostics']] },
      { since: 3, urgent: true, slug: 'mobile-mechanic', name_ar: 'ميكانيكي متنقل', name_en: 'Mobile mechanic', icon: 'route', keywords: 'ميكانيكي متنقل يجي البيت صيانه بالموقع سياره خربانه',
        types: [['صيانة في الموقع', 'On-site repair'], ['فحص أعطال', 'Fault diagnosis'], ['تغيير زيت متنقل', 'Mobile oil change']] },
      { since: 3, slug: 'car-rental', name_ar: 'تأجير سيارات', name_en: 'Car rental', icon: 'car-front', keywords: 'تاجير ايجار سياره سيارات شهري يومي استاجر استئجار ايجار',
        types: [['تأجير يومي', 'Daily rental'], ['تأجير شهري', 'Monthly rental'], ['تأجير مع سائق', 'With driver']] },
      { since: 3, slug: 'auto-glass', name_ar: 'زجاج سيارات', name_en: 'Auto glass', icon: 'scan-line', keywords: 'زجاج سياره قزاز امامي شرخ',
        types: [['تبديل الزجاج الأمامي', 'Windshield replacement'], ['إصلاح الشروخ', 'Chip repair'], ['زجاج جانبي وخلفي', 'Side & rear glass']] },
      { since: 3, slug: 'car-upholstery', name_ar: 'تنجيد سيارات', name_en: 'Car upholstery', icon: 'brush', keywords: 'تنجيد سياره مراتب جلد سقف فرش',
        types: [['تنجيد مقاعد', 'Seat upholstery'], ['تجديد السقف', 'Headliner'], ['فرش أرضيات', 'Floor mats']] },
    ],
  },
  {
    slug: 'construction', name_ar: 'البناء والمقاولات', name_en: 'Construction', icon: 'building',
    services: [
      { slug: 'contracting', name_ar: 'مقاولات', name_en: 'Contracting', icon: 'hard-hat', keywords: 'مقاول بناء ترميم عظم ملحق',
        types: [['بناء', 'Building'], ['ترميم', 'Renovation'], ['ملاحق', 'Annexes']] },
      { slug: 'painting', name_ar: 'دهانات', name_en: 'Painting', icon: 'paint-roller', keywords: 'دهان صباغ بويه ورق جدران ادهن ادهنها دهن اصبغ صبغ painter painters paint apartment walls',
        types: [['دهان داخلي', 'Interior'], ['دهان خارجي', 'Exterior'], ['ورق جدران', 'Wallpaper']] },
      { slug: 'finishing', name_ar: 'تشطيبات', name_en: 'Finishing', icon: 'layers', keywords: 'جبس بلاط سيراميك رخام تشطيب',
        types: [['جبس', 'Gypsum'], ['بلاط وسيراميك', 'Tiles'], ['أرضيات', 'Flooring']] },
      { slug: 'insulation', name_ar: 'عزل', name_en: 'Insulation', icon: 'shield', keywords: 'عزل اسطح تسربات مائي حراري مطر تمطر سقف waterproofing roof',
        types: [['عزل أسطح', 'Roof'], ['عزل مائي', 'Waterproofing'], ['عزل حراري', 'Thermal']] },
      { slug: 'installation', name_ar: 'تركيب', name_en: 'Installation', icon: 'drill', keywords: 'تركيب مطابخ ابواب ستائر ستاره طاحت',
        types: [['أبواب ونوافذ', 'Doors & windows'], ['مطابخ', 'Kitchens'], ['ستائر', 'Curtains']] },
      { since: 2, slug: 'aluminum-glass', name_ar: 'ألمنيوم وزجاج', name_en: 'Aluminum & glass', icon: 'app-window', keywords: 'المنيوم زجاج شبابيك واجهات سكريت مرايا شبابيك تركيب',
        types: [['نوافذ وأبواب', 'Windows & doors'], ['واجهات زجاجية', 'Glass facades'], ['مرايا وسكريت', 'Mirrors & shower screens']] },
      { since: 2, slug: 'shades', name_ar: 'مظلات وسواتر', name_en: 'Shades & fences', icon: 'tent', keywords: 'مظلات مظله سواتر ساتر هناجر مظلات سيارات حدائق',
        types: [['مظلات سيارات', 'Car shades'], ['سواتر', 'Privacy fences'], ['هناجر', 'Steel structures']] },
      { since: 2, slug: 'metalwork', name_ar: 'حدادة', name_en: 'Metalwork', icon: 'anvil', keywords: 'حداد حداده ابواب حديد درابزين شبابيك حديد لحام باب ابواب',
        types: [['أبواب حديد', 'Steel doors'], ['درابزين', 'Railings'], ['لحام', 'Welding']] },
      { since: 2, slug: 'interior-design', name_ar: 'تصميم داخلي وديكور', name_en: 'Interior design', icon: 'lamp', keywords: 'ديكور تصميم داخلي مجالس اثاث',
        types: [['تصميم', 'Design'], ['تنفيذ ديكورات', 'Fit-out']] },
      { since: 2, slug: 'engineering', name_ar: 'استشارات هندسية', name_en: 'Engineering consulting', icon: 'ruler', keywords: 'مهندس مكتب هندسي مخطط مخططات رخصه بناء اشراف مهندس مهندسين مدني',
        types: [['تصاميم ومخططات', 'Plans & drawings'], ['إشراف', 'Supervision'], ['رخص بناء', 'Building permits']] },
      { since: 3, slug: 'marble-stone', name_ar: 'رخام وحجر', name_en: 'Marble & stone', icon: 'gem', keywords: 'رخام جرانيت حجر واجهات حجر مجالس درج تركيب',
        types: [['تركيب رخام', 'Marble installation'], ['واجهات حجر', 'Stone facades'], ['درج ومغاسل', 'Stairs & vanities']] },
      { since: 3, slug: 'equipment-rental', name_ar: 'تأجير معدات ثقيلة', name_en: 'Heavy equipment rental', icon: 'tractor', keywords: 'معدات شيول بوكلين كرين رافعه بلدوزر قلاب تاجير استاجر',
        types: [['شيول وبوكلين', 'Loaders & excavators'], ['رافعات وكرينات', 'Cranes'], ['قلابات', 'Dump trucks']] },
      { since: 3, slug: 'demolition', name_ar: 'هدم ونقل مخلفات', name_en: 'Demolition & debris removal', icon: 'pickaxe', keywords: 'هدم تكسير مخلفات بناء نقل انقاض ردم بلاط',
        types: [['هدم', 'Demolition'], ['نقل مخلفات', 'Debris removal'], ['ردم وتسوية', 'Backfill & leveling']] },
      { since: 3, slug: 'surveying', name_ar: 'مساحة أراضي', name_en: 'Land surveying', icon: 'map-pinned', keywords: 'مساح مساحه رفع مساحي تحديد اركان صك ارض',
        types: [['رفع مساحي', 'Topographic survey'], ['تحديد أركان', 'Boundary marking'], ['تقارير مساحية', 'Survey reports']] },
    ],
  },
  {
    slug: 'tech', name_ar: 'التقنية', name_en: 'Technology', icon: 'laptop',
    services: [
      { slug: 'computer-repair', name_ar: 'صيانة كمبيوتر', name_en: 'Computer repair', icon: 'monitor', keywords: 'لابتوب كمبيوتر حاسب حاسوب طابعه laptop ثقيل ويندوز windows فرمته',
        types: [['صيانة لابتوب', 'Laptop repair'], ['صيانة طابعات', 'Printer repair'], ['استعادة بيانات', 'Data recovery']] },
      { slug: 'networks', name_ar: 'شبكات', name_en: 'Networking', icon: 'wifi', keywords: 'شبكه انترنت واي فاي راوتر سيرفر wifi النت',
        types: [['تمديد شبكات', 'Cabling'], ['واي فاي', 'Wi-Fi'], ['سيرفرات', 'Servers']] },
      { slug: 'cctv', name_ar: 'كاميرات مراقبة', name_en: 'CCTV', icon: 'cctv', keywords: 'كاميرات كاميرا مراقبه انذار بكاميرات كاميرا cameras camera اراقب انتركوم',
        types: [['تركيب كاميرات', 'Installation'], ['صيانة كاميرات', 'Repair'], ['أنظمة إنذار', 'Alarm systems']] },
      { slug: 'programming', name_ar: 'برمجة', name_en: 'Software development', icon: 'code', keywords: 'مبرمج برمجه تطبيق نظام برنامج',
        types: [['تطبيقات جوال', 'Mobile apps'], ['أنظمة', 'Systems'], ['أتمتة', 'Automation']] },
      { slug: 'web-design', name_ar: 'تصميم مواقع', name_en: 'Web design', icon: 'globe', keywords: 'موقع مواقع متجر تصميم سيو',
        types: [['موقع تعريفي', 'Company website'], ['متجر إلكتروني', 'E-commerce'], ['تحسين محركات البحث', 'SEO']] },
      { since: 2, slug: 'smart-home', name_ar: 'المنزل الذكي', name_en: 'Smart home', icon: 'lightbulb', keywords: 'منزل ذكي سمارت هوم انظمه ذكيه اضاءه ذكيه اقفال ذكيه اتحكم تحكم انوار',
        types: [['إضاءة ذكية', 'Smart lighting'], ['أقفال ذكية', 'Smart locks'], ['أنظمة تحكم', 'Home automation']] },
      { since: 2, slug: 'graphic-design', name_ar: 'تصميم جرافيك', name_en: 'Graphic design', icon: 'pen-tool', keywords: 'تصميم شعار هويه بصريه جرافيك سوشيال لوقو لوجو logo شعار',
        types: [['شعارات وهويات', 'Logos & branding'], ['تصاميم سوشيال ميديا', 'Social media'], ['مطبوعات', 'Print design']] },
      { since: 3, slug: 'pos-systems', name_ar: 'أنظمة نقاط البيع', name_en: 'POS systems', icon: 'credit-card', keywords: 'كاشير نقاط بيع نظام محاسبي الكترونيه زاتكا',
        types: [['أجهزة كاشير', 'Cashier hardware'], ['الفوترة الإلكترونية', 'E-invoicing'], ['ربط المخزون', 'Inventory integration']] },
      { since: 3, slug: 'cybersecurity', name_ar: 'أمن معلومات', name_en: 'Cybersecurity', icon: 'fingerprint', keywords: 'امن سيبراني اختراق حمايه بيانات فحص ثغرات انهكر هكر اختراق مخترق',
        types: [['فحص الثغرات', 'Vulnerability testing'], ['حماية الشبكات', 'Network security'], ['استشارات أمنية', 'Security consulting']] },
      { since: 3, slug: 'telecom', name_ar: 'سنترالات واتصالات', name_en: 'Phone systems', icon: 'phone', keywords: 'سنترال بداله هاتف داخلي انتركم اتصالات اتصال',
        types: [['سنترالات', 'PBX systems'], ['انتركم', 'Intercom'], ['هواتف شبكية', 'IP phones']] },
      { since: 3, slug: 'console-repair', name_ar: 'صيانة أجهزة ألعاب', name_en: 'Game console repair', icon: 'gamepad-2', keywords: 'بلايستيشن بلاستيشن سوني اكس بوكس نينتندو يد تحكم',
        types: [['بلايستيشن', 'PlayStation'], ['إكس بوكس', 'Xbox'], ['أذرع التحكم', 'Controllers']] },
    ],
  },
  {
    slug: 'maintenance', name_ar: 'الصيانة', name_en: 'Maintenance', icon: 'wrench',
    services: [
      { slug: 'appliances', name_ar: 'صيانة أجهزة منزلية', name_en: 'Appliance repair', icon: 'washing-machine', keywords: 'غساله ثلاجه فريزر فرن بوتجاز نشافه غساله صحون اجهزه منزليه fridge refrigerator freezer washer washing machine dryer oven dishwasher ghassala ghasala ميكرويف مايكرويف نشافه صحون شفاط يسحب افران talaga tallaga سامسونج',
        types: [['غسالات', 'Washing machines'], ['ثلاجات', 'Refrigerators'], ['أفران', 'Ovens'], ['أجهزة صغيرة', 'Small appliances']] },
      { slug: 'building-maintenance', name_ar: 'صيانة مباني', name_en: 'Building maintenance', icon: 'building-2', keywords: 'صيانه عامه عماره مبنى مباني',
        types: [['صيانة عامة', 'General maintenance'], ['عقود صيانة', 'Maintenance contracts']] },
      { slug: 'mobile-repair', name_ar: 'صيانة جوالات', name_en: 'Phone repair', icon: 'smartphone', keywords: 'جوال جوالات ايفون شاشه بطاريه سامسونج جوالي شاشته شاشت بطاريته ثقيل سماعه iphone screen',
        types: [['تغيير شاشة', 'Screen replacement'], ['تغيير بطارية', 'Battery replacement'], ['إصلاح أعطال', 'Fault repair']] },
      { slug: 'elevators', name_ar: 'صيانة مصاعد', name_en: 'Elevator maintenance', icon: 'arrow-up-down', keywords: 'مصعد مصاعد اسانسير',
        types: [['صيانة دورية', 'Periodic service'], ['إصلاح أعطال', 'Fault repair']] },
      { since: 3, slug: 'fire-safety', name_ar: 'أنظمة السلامة والإطفاء', name_en: 'Fire safety systems', icon: 'fire-extinguisher', keywords: 'طفايات انذار حريق سلامه دفاع مدني رشاشات',
        types: [['طفايات وصيانتها', 'Extinguishers'], ['أنظمة الإنذار', 'Fire alarms'], ['متطلبات الدفاع المدني', 'Civil Defense compliance']] },
      { since: 3, slug: 'generators', name_ar: 'مولدات كهربائية', name_en: 'Generators', icon: 'plug-zap', keywords: 'مولد ماطور كهرباء تاجير مولد',
        types: [['صيانة مولدات', 'Generator maintenance'], ['تأجير مولدات', 'Generator rental'], ['تركيب', 'Installation']] },
      { since: 3, slug: 'kitchen-equipment', name_ar: 'معدات مطابخ تجارية', name_en: 'Commercial kitchen equipment', icon: 'cooking-pot', keywords: 'مطاعم مطبخ تجاري فرن شوايه ثلاجه عرض شفاط مطعم مطاعم فرن',
        types: [['صيانة المعدات', 'Equipment repair'], ['تركيب مطابخ تجارية', 'Installation'], ['تنظيف الشفاطات', 'Hood cleaning']] },
      { since: 3, slug: 'water-filters', name_ar: 'فلاتر ومحطات تحلية', name_en: 'Water filters', icon: 'filter', keywords: 'فلتر فلاتر ماء تحليه محطه تنقيه شمعات ماء مويه موية شرب مالح',
        types: [['فلاتر منزلية', 'Home filters'], ['محطات تحلية', 'RO plants'], ['تغيير الشمعات', 'Cartridge replacement']] },
    ],
  },
  {
    slug: 'cleaning', name_ar: 'التنظيف', name_en: 'Cleaning', icon: 'sparkles',
    services: [
      { slug: 'cleaning', name_ar: 'تنظيف منازل', name_en: 'Home cleaning', icon: 'sparkles', keywords: 'نظافه تنظيف عامله بيت منزل شقه فيلا cleaner cleaners maid ينظفه ينظفها',
        types: [['تنظيف عام', 'General cleaning'], ['تنظيف بعد الترميم', 'Post-renovation'], ['تنظيف عميق', 'Deep cleaning']] },
      { slug: 'sofa-carpet', name_ar: 'تنظيف كنب وسجاد', name_en: 'Sofa & carpet cleaning', icon: 'sofa', keywords: 'كنب سجاد موكيت مجالس غسيل زوليه زوالي',
        types: [['كنب', 'Sofas'], ['سجاد وموكيت', 'Carpets'], ['مجالس', 'Majlis']] },
      { slug: 'tank-cleaning', name_ar: 'تنظيف خزانات', name_en: 'Water tank cleaning', icon: 'container', keywords: 'خزان خزانات تعقيم مياه تانكي ينظفه ينظفها تنظيفه غسيل ترسبات',
        types: [['خزانات علوية', 'Rooftop tanks'], ['خزانات أرضية', 'Underground tanks'], ['تعقيم', 'Sterilization']] },
      { slug: 'facade-cleaning', name_ar: 'تنظيف واجهات', name_en: 'Facade cleaning', icon: 'building', keywords: 'واجهات مباني شركات عماره عمارات',
        types: [['واجهات زجاجية', 'Glass facades'], ['واجهات حجر', 'Stone facades']] },
      { since: 2, slug: 'laundry', name_ar: 'مغاسل ملابس', name_en: 'Laundry', icon: 'shirt', keywords: 'مغسله ملابس كوي غسيل ملابس تنظيف جاف توصيل دراي كلين',
        types: [['غسيل وكوي', 'Wash & iron'], ['تنظيف جاف', 'Dry cleaning'], ['استلام وتوصيل', 'Pickup & delivery']] },
      { since: 3, slug: 'disinfection', name_ar: 'تعقيم وتطهير', name_en: 'Disinfection', icon: 'shield-plus', keywords: 'تعقيم تطهير بكتيريا تعقيم منازل مكاتب',
        types: [['تعقيم منازل', 'Homes'], ['تعقيم منشآت', 'Businesses'], ['تعقيم خزانات', 'Water tanks']] },
      { since: 3, slug: 'office-cleaning', name_ar: 'تنظيف مكاتب ومنشآت', name_en: 'Office & commercial cleaning', icon: 'hotel', keywords: 'تنظيف مكاتب شركات عقود نظافه عمال نظافه مكتب',
        types: [['تنظيف يومي', 'Daily cleaning'], ['عقود نظافة', 'Cleaning contracts'], ['تنظيف بعد الدوام', 'After-hours cleaning']] },
      { since: 3, slug: 'marble-polishing', name_ar: 'جلي وتلميع رخام', name_en: 'Marble polishing', icon: 'sparkle', keywords: 'جلي رخام تلميع بلاط كريستال',
        types: [['جلي رخام', 'Marble grinding'], ['تلميع كريستال', 'Crystal polish'], ['تنظيف بلاط', 'Tile cleaning']] },
    ],
  },
  {
    since: 2, slug: 'business', name_ar: 'خدمات الأعمال', name_en: 'Business services', icon: 'briefcase',
    services: [
      { slug: 'government-services', name_ar: 'تعقيب ومعاملات', name_en: 'Government paperwork', icon: 'landmark', keywords: 'معقب تعقيب معاملات حكوميه جوازات مكتب عمل بلديه رخص اقامه اقام جواز تاشيره',
        types: [['معاملات حكومية', 'Government transactions'], ['رخص ومحلات', 'Licences'], ['خدمات العمالة', 'Labor services']] },
      { slug: 'accounting', name_ar: 'محاسبة', name_en: 'Accounting', icon: 'calculator', keywords: 'محاسب محاسبه زكاه ضريبه قيمه مضافه قوائم ماليه مراجع اقرار ضريبي ضريبه زكاه',
        types: [['مسك دفاتر', 'Bookkeeping'], ['الزكاة والضريبة', 'Zakat & VAT'], ['قوائم مالية', 'Financial statements']] },
      { slug: 'legal', name_ar: 'استشارات قانونية', name_en: 'Legal services', icon: 'scale', keywords: 'محامي محاماه قانوني عقود قضايا lawyer attorney',
        types: [['صياغة عقود', 'Contracts'], ['استشارات', 'Consultations'], ['تمثيل قضائي', 'Litigation']] },
      { slug: 'translation', name_ar: 'ترجمة', name_en: 'Translation', icon: 'languages', keywords: 'ترجمه معتمده مترجم translator',
        types: [['ترجمة معتمدة', 'Certified translation'], ['ترجمة عامة', 'General translation']] },
      { slug: 'marketing', name_ar: 'تسويق رقمي', name_en: 'Digital marketing', icon: 'megaphone', keywords: 'تسويق اعلانات سوشيال ميديا اعلان مؤثرين مسوق مسوقه',
        types: [['إدارة حسابات', 'Social media management'], ['حملات إعلانية', 'Ad campaigns'], ['صناعة محتوى', 'Content creation']] },
      { slug: 'printing', name_ar: 'طباعة ودعاية', name_en: 'Printing & signage', icon: 'printer', keywords: 'طباعه لوحات دعايه بنرات كروت مطبوعات مطبعه مطابع',
        types: [['لوحات إعلانية', 'Signage'], ['مطبوعات', 'Printing'], ['هدايا دعائية', 'Promotional items']] },
      { since: 3, slug: 'company-formation', name_ar: 'تأسيس شركات', name_en: 'Company formation', icon: 'file-signature', keywords: 'تاسيس شركه سجل تجاري مؤسسه استثمار اجنبي',
        types: [['تأسيس مؤسسات وشركات', 'Formation'], ['استخراج سجل تجاري', 'Commercial registration'], ['تراخيص الاستثمار', 'Investment licences']] },
      { since: 3, slug: 'recruitment', name_ar: 'توظيف وموارد بشرية', name_en: 'Recruitment & HR', icon: 'users', keywords: 'توظيف موارد بشريه سعوده رواتب استقدام عامله عماله خادمه',
        types: [['توظيف', 'Recruitment'], ['إدارة الرواتب', 'Payroll'], ['استشارات السعودة', 'Saudization advisory']] },
      { since: 3, slug: 'shipping-customs', name_ar: 'شحن وتخليص جمركي', name_en: 'Shipping & customs', icon: 'ship', keywords: 'شحن تخليص جمركي استيراد تصدير ميناء',
        types: [['شحن دولي', 'International shipping'], ['تخليص جمركي', 'Customs clearance'], ['شحن داخلي', 'Domestic freight']] },
    ],
  },
  {
    since: 3, slug: 'care', name_ar: 'الصحة والعناية', name_en: 'Health & care', icon: 'heart-pulse',
    services: [
      { slug: 'home-nursing', name_ar: 'تمريض ورعاية منزلية', name_en: 'Home nursing', icon: 'stethoscope', keywords: 'تمريض منزلي ممرض ممرضه رعايه كبار السن مرافق امي ابوي مسن مسنه رعايه يعتني يتابعه nurse nursing',
        types: [['تمريض منزلي', 'Home nursing'], ['رعاية كبار السن', 'Elderly care'], ['مرافق مريض', 'Patient companion']] },
      { slug: 'physiotherapy', name_ar: 'علاج طبيعي منزلي', name_en: 'Home physiotherapy', icon: 'activity', keywords: 'علاج طبيعي اخصائي تأهيل مساج طبي',
        types: [['علاج طبيعي', 'Physiotherapy'], ['تأهيل بعد العمليات', 'Post-surgery rehab']] },
      { slug: 'barber', name_ar: 'حلاق منزلي', name_en: 'Home barber', icon: 'scissors-dashed', keywords: 'حلاق حلاقه منزلي شعر لحيه 7allaq hallaq',
        types: [['حلاقة شعر', 'Haircut'], ['تهذيب اللحية', 'Beard trim'], ['حلاقة أطفال', 'Kids haircut']] },
      { slug: 'beauty', name_ar: 'مشاغل وتجميل', name_en: 'Beauty salons', icon: 'flower', keywords: 'مشغل مشاغل تجميل مكياج حنا عرايس نسائي كوافير كوافيره حناء حنايه نقش مكياجي makeup',
        types: [['مكياج', 'Makeup'], ['تسريحات', 'Hairstyling'], ['حناء', 'Henna']] },
      { slug: 'fitness', name_ar: 'مدرب رياضي', name_en: 'Personal trainer', icon: 'dumbbell', keywords: 'مدرب شخصي رياضه لياقه تمارين',
        types: [['تدريب شخصي', 'Personal training'], ['برامج غذائية', 'Nutrition plans']] },
    ],
  },
  {
    slug: 'other', name_ar: 'خدمات أخرى', name_en: 'Other', icon: 'grid',
    services: [
      { slug: 'gardening', name_ar: 'تنسيق حدائق', name_en: 'Gardening', icon: 'trees', keywords: 'حديقه حدائق زراعه عشب نخيل ري يقص اشجار gardener نخله تقليم garden',
        types: [['تنسيق حدائق', 'Landscaping'], ['عشب صناعي', 'Artificial grass'], ['شبكات ري', 'Irrigation']] },
      { slug: 'photography', name_ar: 'تصوير', name_en: 'Photography', icon: 'camera', keywords: 'مصور تصوير مناسبات منتجات photographer',
        types: [['تصوير مناسبات', 'Events'], ['تصوير منتجات', 'Products']] },
      { slug: 'events', name_ar: 'تنظيم مناسبات', name_en: 'Event services', icon: 'party-popper', keywords: 'مناسبات حفلات زواج تنظيم ضيافه تنسيق',
        types: [['تنظيم حفلات', 'Party planning'], ['ضيافة', 'Hospitality']] },
      { since: 2, slug: 'catering', name_ar: 'ضيافة وقهوجية', name_en: 'Catering', icon: 'coffee', keywords: 'قهوجي قهوجيه صبابين ضيافه بوفيه طبخ ولائم طباخ طباخه عزيمه حفلات حفله ذبايح ذبيحه مندي',
        types: [['قهوجية وصبابين', 'Coffee servers'], ['بوفيه', 'Buffet'], ['ولائم', 'Banquets']] },
      { since: 2, slug: 'sound-lighting', name_ar: 'صوتيات وإضاءة', name_en: 'Sound & lighting', icon: 'speaker', keywords: 'صوتيات سماعات اضاءه شاشات عرض مناسبات',
        types: [['أنظمة صوت', 'Sound systems'], ['إضاءة', 'Lighting'], ['شاشات عرض', 'Screens']] },
      { since: 2, slug: 'tutoring', name_ar: 'دروس خصوصية', name_en: 'Tutoring', icon: 'graduation-cap', keywords: 'مدرس معلم معلمه دروس خصوصيه تأسيس رياضيات انجليزي قدرات تحصيلي ولدي بنتي tutor teacher math',
        types: [['تأسيس', 'Foundation'], ['مواد دراسية', 'School subjects'], ['قدرات وتحصيلي', 'Qudurat & Tahsili'], ['لغات', 'Languages']] },
      { since: 2, slug: 'tailoring', name_ar: 'خياطة', name_en: 'Tailoring', icon: 'scissors', keywords: 'خياط خياطه ثوب ثياب تفصيل تعديل عبايات',
        types: [['تفصيل ثياب', 'Thobe tailoring'], ['تعديل ملابس', 'Alterations'], ['عبايات', 'Abayas']] },
      { since: 2, slug: 'pet-care', name_ar: 'العناية بالحيوانات الأليفة', name_en: 'Pet care', icon: 'paw-print', keywords: 'قطط كلاب حيوانات اليفه تجميل بيطري قطتي بقطتي كلب كلبي رعايه شعر يعتني',
        types: [['تجميل', 'Grooming'], ['إيواء', 'Boarding'], ['طبيب بيطري منزلي', 'Home vet visit']] },
      { since: 3, slug: 'camps', name_ar: 'مخيمات وخيام', name_en: 'Camps & tents', icon: 'caravan', keywords: 'مخيم مخيمات خيمه خيام كشته شتاء بر',
        types: [['تأجير مخيمات', 'Camp rental'], ['تجهيز الكشتات', 'Trip setup'], ['خيام مناسبات', 'Event tents']] },
      { since: 3, slug: 'courier', name_ar: 'توصيل ومشاوير', name_en: 'Courier & errands', icon: 'package-check', keywords: 'توصيل مندوب مشوار مشاوير طرود داخل المدينه اوصل غرض طرد',
        types: [['توصيل طرود', 'Parcel delivery'], ['مشاوير', 'Errands'], ['توصيل مستندات', 'Document delivery']] },
    ],
  },
];

const CITIES = [
  ['riyadh', 'الرياض', 'Riyadh', 'منطقة الرياض', 'Riyadh Region', 24.7136, 46.6753],
  ['jeddah', 'جدة', 'Jeddah', 'منطقة مكة المكرمة', 'Makkah Region', 21.4858, 39.1925],
  ['makkah', 'مكة المكرمة', 'Makkah', 'منطقة مكة المكرمة', 'Makkah Region', 21.3891, 39.8579],
  ['madinah', 'المدينة المنورة', 'Madinah', 'منطقة المدينة المنورة', 'Madinah Region', 24.5247, 39.5692],
  ['dammam', 'الدمام', 'Dammam', 'المنطقة الشرقية', 'Eastern Province', 26.4207, 50.0888],
  ['khobar', 'الخبر', 'Al Khobar', 'المنطقة الشرقية', 'Eastern Province', 26.2172, 50.1971],
  ['dhahran', 'الظهران', 'Dhahran', 'المنطقة الشرقية', 'Eastern Province', 26.2361, 50.0393],
  ['qatif', 'القطيف', 'Qatif', 'المنطقة الشرقية', 'Eastern Province', 26.5196, 50.0115],
  ['jubail', 'الجبيل', 'Jubail', 'المنطقة الشرقية', 'Eastern Province', 27.0046, 49.646],
  ['ahsa', 'الأحساء', 'Al Ahsa', 'المنطقة الشرقية', 'Eastern Province', 25.383, 49.586],
  ['hafar-albatin', 'حفر الباطن', 'Hafar Al-Batin', 'المنطقة الشرقية', 'Eastern Province', 28.4328, 45.9708],
  ['taif', 'الطائف', 'Taif', 'منطقة مكة المكرمة', 'Makkah Region', 21.2703, 40.4158],
  ['yanbu', 'ينبع', 'Yanbu', 'منطقة المدينة المنورة', 'Madinah Region', 24.0895, 38.0618],
  ['buraidah', 'بريدة', 'Buraidah', 'منطقة القصيم', 'Qassim Region', 26.326, 43.975],
  ['unaizah', 'عنيزة', 'Unaizah', 'منطقة القصيم', 'Qassim Region', 26.0843, 43.9935],
  ['alkharj', 'الخرج', 'Al Kharj', 'منطقة الرياض', 'Riyadh Region', 24.1556, 47.312],
  ['tabuk', 'تبوك', 'Tabuk', 'منطقة تبوك', 'Tabuk Region', 28.3835, 36.5662],
  ['abha', 'أبها', 'Abha', 'منطقة عسير', 'Asir Region', 18.2164, 42.5053],
  ['khamis-mushait', 'خميس مشيط', 'Khamis Mushait', 'منطقة عسير', 'Asir Region', 18.3, 42.7333],
  ['hail', 'حائل', 'Hail', 'منطقة حائل', 'Hail Region', 27.5114, 41.7208],
  ['jazan', 'جازان', 'Jazan', 'منطقة جازان', 'Jazan Region', 16.8892, 42.5511],
  ['najran', 'نجران', 'Najran', 'منطقة نجران', 'Najran Region', 17.4917, 44.1277],
  ['albaha', 'الباحة', 'Al Baha', 'منطقة الباحة', 'Al Baha Region', 20.0129, 41.4677],
  ['arar', 'عرعر', 'Arar', 'منطقة الحدود الشمالية', 'Northern Borders', 30.9753, 41.0381],
  ['sakaka', 'سكاكا', 'Sakaka', 'منطقة الجوف', 'Al Jouf Region', 29.9697, 40.2064],
];

// أحياء رئيسية في المدن الكبرى (بدون إحداثيات — تضيفها الإدارة عند الحاجة)
const AREAS = {
  riyadh: [
    ['olaya', 'العليا', 'Al Olaya'], ['malqa', 'الملقا', 'Al Malqa'], ['narjis', 'النرجس', 'An Narjis'], ['yasmin', 'الياسمين', 'Al Yasmin'],
    ['hittin', 'حطين', 'Hittin'], ['sahafah', 'الصحافة', 'As Sahafah'], ['rabi', 'الربيع', 'Ar Rabi'], ['wurud', 'الورود', 'Al Wurud'],
    ['sulimaniyah', 'السليمانية', 'As Sulimaniyah'], ['malaz', 'الملز', 'Al Malaz'], ['rawdah', 'الروضة', 'Ar Rawdah'], ['nasim', 'النسيم', 'An Nasim'],
    ['shifa', 'الشفا', 'Ash Shifa'], ['suwaidi', 'السويدي', 'As Suwaidi'], ['aziziyah', 'العزيزية', 'Al Aziziyah'], ['hamra', 'الحمراء', 'Al Hamra'],
    ['qurtubah', 'قرطبة', 'Qurtubah'], ['yarmuk', 'اليرموك', 'Al Yarmuk'], ['muruj', 'المروج', 'Al Muruj'], ['nakheel', 'النخيل', 'An Nakheel'],
    ['rimal', 'الرمال', 'Ar Rimal'], ['dhahrat-laban', 'ظهرة لبن', 'Dhahrat Laban'], ['tuwaiq', 'طويق', 'Tuwaiq'], ['aqiq', 'العقيق', 'Al Aqiq'],
  ],
  jeddah: [
    ['rawdah', 'الروضة', 'Al Rawdah'], ['hamra', 'الحمراء', 'Al Hamra'], ['shati', 'الشاطئ', 'Al Shati'], ['zahra', 'الزهراء', 'Al Zahra'],
    ['salamah', 'السلامة', 'Al Salamah'], ['naeem', 'النعيم', 'Al Naeem'], ['muhammadiyah', 'المحمدية', 'Al Muhammadiyah'], ['obhur-north', 'أبحر الشمالية', 'Obhur Al Shamaliyah'],
    ['safa', 'الصفا', 'Al Safa'], ['marwah', 'المروة', 'Al Marwah'], ['faisaliyah', 'الفيصلية', 'Al Faisaliyah'], ['aziziyah', 'العزيزية', 'Al Aziziyah'],
    ['rehab', 'الرحاب', 'Al Rehab'], ['naseem', 'النسيم', 'Al Naseem'], ['balad', 'البلد', 'Al Balad'], ['basateen', 'البساتين', 'Al Basateen'],
    ['andalus', 'الأندلس', 'Al Andalus'], ['khalidiyah', 'الخالدية', 'Al Khalidiyah'],
  ],
  makkah: [
    ['aziziyah', 'العزيزية', 'Al Aziziyah'], ['shawqiyah', 'الشوقية', 'Al Shawqiyah'], ['awali', 'العوالي', 'Al Awali'], ['zahir', 'الزاهر', 'Al Zahir'],
    ['naseem', 'النسيم', 'Al Naseem'], ['rusaifah', 'الرصيفة', 'Al Rusaifah'], ['sharaei', 'الشرائع', 'Al Sharaei'], ['otaibiyah', 'العتيبية', 'Al Otaibiyah'],
    ['kakiyah', 'الكعكية', 'Al Kakiyah'], ['batha-quraish', 'بطحاء قريش', 'Batha Quraish'],
  ],
  madinah: [
    ['quba', 'قباء', 'Quba'], ['awali', 'العوالي', 'Al Awali'], ['aziziyah', 'العزيزية', 'Al Aziziyah'], ['difa', 'الدفاع', 'Al Difa'],
    ['khalidiyah', 'الخالدية', 'Al Khalidiyah'], ['shuran', 'شوران', 'Shuran'], ['harrah-east', 'الحرة الشرقية', 'Al Harrah Al Sharqiyah'], ['saih', 'السيح', 'Al Saih'],
    ['qurban', 'قربان', 'Qurban'], ['jamiah', 'الجامعة', 'Al Jamiah'],
  ],
  dammam: [
    ['faisaliyah', 'الفيصلية', 'Al Faisaliyah'], ['shati-west', 'الشاطئ الغربي', 'Al Shati Al Gharbi'], ['shati-east', 'الشاطئ الشرقي', 'Al Shati Al Sharqi'],
    ['mazruiyah', 'المزروعية', 'Al Mazruiyah'], ['adamah', 'العدامة', 'Al Adamah'], ['jalawiyah', 'الجلوية', 'Al Jalawiyah'], ['nakheel', 'النخيل', 'An Nakheel'],
    ['faiha', 'الفيحاء', 'Al Faiha'], ['hamra', 'الحمراء', 'Al Hamra'], ['rayyan', 'الريان', 'Al Rayyan'], ['anwar', 'الأنوار', 'Al Anwar'], ['taibah', 'طيبة', 'Taibah'],
  ],
  khobar: [
    ['rakah-north', 'الراكة الشمالية', 'Ar Rakah Ash Shamaliyah'], ['rakah-south', 'الراكة الجنوبية', 'Ar Rakah Al Janubiyah'], ['thuqbah', 'الثقبة', 'Ath Thuqbah'],
    ['aqrabiyah', 'العقربية', 'Al Aqrabiyah'], ['khobar-north', 'الخبر الشمالية', 'Al Khobar Ash Shamaliyah'], ['golden-belt', 'الحزام الذهبي', 'Al Hizam Adh Dhahabi'],
    ['yarmuk', 'اليرموك', 'Al Yarmuk'], ['olaya', 'العليا', 'Al Olaya'], ['corniche', 'الكورنيش', 'Al Corniche'], ['qurtubah', 'قرطبة', 'Qurtubah'],
  ],
};

// الباقات الافتراضية (الأسعار والحدود تُعدل لاحقًا من لوحة الإدارة)
const PLANS = [
  {
    code: 'free', tier: 'free', billing_period: 'none', name_ar: 'المجانية', name_en: 'Free',
    description_ar: 'ظهور أساسي في نتائج البحث وصفحة شركة كاملة.', description_en: 'Basic listing with a full company page.',
    price_halalas: 0, duration_days: null, max_photos: 3, max_services: 10,
    features: { websiteLink: false, featured: false, analyticsDays: 30, teamMembers: 1, crm: false, autoReply: false, proBadge: false, searchBoost: false, marketCommissionDiscount: 0 }, sort_order: 0,
  },
  {
    code: 'pro_monthly', tier: 'pro', billing_period: 'monthly', name_ar: 'فزعة Pro — شهري', name_en: 'Fazaa Pro — Monthly',
    description_ar: 'تشوف طلبات السوق قبل غيرك بنص ساعة وتقدّم عروض بلا حد، وترتيب أقوى في البحث، وقسم الشركات المميزة، وشارة Pro، وفريق لين 15 فني، وسجل عملائك، والرد التلقائي، وأكواد خصم خاصة لعملائك، وExcel للمحاسب، ونص عمولة الماركت، وصور وخدمات بلا حدود.',
    description_en: 'See job-board posts 30 minutes before others with unlimited offers, stronger search ranking, the Featured section, a Pro badge, up to 15 technicians, your customer list, auto-reply, your own discount codes for customers, accountant Excel, half the market commission, and unlimited photos and services.',
    price_halalas: 19900, duration_days: 30, max_photos: null, max_services: null,
    features: { websiteLink: true, featured: true, analyticsDays: 365, teamMembers: 15, crm: true, autoReply: true, proBadge: true, searchBoost: true, marketCommissionDiscount: 50 }, sort_order: 1,
  },
  {
    code: 'pro_yearly', tier: 'pro', billing_period: 'yearly', name_ar: 'فزعة Pro — سنوي', name_en: 'Fazaa Pro — Yearly',
    description_ar: 'كل مزايا Pro بدفعة وحدة في السنة: 1,990 ريال بدل 2,388 — شهرين مجانًا.',
    description_en: 'All Pro features with one payment a year: 1,990 SAR instead of 2,388 — two months free.',
    price_halalas: 199000, duration_days: 365, max_photos: null, max_services: null,
    features: { websiteLink: true, featured: true, analyticsDays: 365, teamMembers: 15, crm: true, autoReply: true, proBadge: true, searchBoost: true, marketCommissionDiscount: 50 }, sort_order: 2,
  },
];

// تصنيفات فزعة ماركت (مستويان) — تُدار بعدها من لوحة الإدارة
const MARKET_CATEGORIES = [
  {
    slug: 'metals', name_ar: 'معادن', name_en: 'Metals', icon: 'layers',
    children: [
      ['steel', 'حديد وصلب', 'Steel'],
      ['aluminum', 'ألمنيوم', 'Aluminum'],
      ['copper', 'نحاس', 'Copper'],
      ['other-metals', 'معادن أخرى', 'Other metals'],
    ],
  },
  { slug: 'plastics', name_ar: 'بلاستيك', name_en: 'Plastics', icon: 'recycle', children: [] },
  { slug: 'wood', name_ar: 'أخشاب', name_en: 'Wood', icon: 'trees', children: [] },
  { slug: 'construction-materials', name_ar: 'مواد بناء', name_en: 'Construction materials', icon: 'brick-wall', children: [] },
  { slug: 'industrial-surplus', name_ar: 'فائض صناعي', name_en: 'Industrial surplus', icon: 'factory', children: [] },
  { slug: 'equipment', name_ar: 'معدات وآلات', name_en: 'Equipment', icon: 'cog', children: [] },
  { slug: 'other-materials', name_ar: 'مواد أخرى معتمدة', name_en: 'Other approved materials', icon: 'package', children: [] },
];

// مواد ممنوعة أو تحتاج مراجعة (يعدلها المالك من لوحة الإدارة). review = تُراجع قبل النشر (مثل المواد الكيميائية المرخصة)
const PROHIBITED_TERMS = [
  ['سلاح', 'block', 'الأسلحة ممنوعة', 'Weapons are prohibited'],
  ['أسلحة', 'block', 'الأسلحة ممنوعة', 'Weapons are prohibited'],
  ['weapon', 'block', 'الأسلحة ممنوعة', 'Weapons are prohibited'],
  ['ذخيرة', 'block', 'الذخيرة ممنوعة', 'Ammunition is prohibited'],
  ['ammunition', 'block', 'الذخيرة ممنوعة', 'Ammunition is prohibited'],
  ['متفجرات', 'block', 'المتفجرات ممنوعة', 'Explosives are prohibited'],
  ['explosive', 'block', 'المتفجرات ممنوعة', 'Explosives are prohibited'],
  ['ألعاب نارية', 'block', 'الألعاب النارية ممنوعة', 'Fireworks are prohibited'],
  ['fireworks', 'block', 'الألعاب النارية ممنوعة', 'Fireworks are prohibited'],
  ['مخدرات', 'block', 'المواد المخدرة ممنوعة', 'Narcotics are prohibited'],
  ['narcotics', 'block', 'المواد المخدرة ممنوعة', 'Narcotics are prohibited'],
  ['حشيش', 'block', 'المواد المخدرة ممنوعة', 'Narcotics are prohibited'],
  ['خمور', 'block', 'المشروبات الكحولية ممنوعة', 'Alcoholic beverages are prohibited'],
  ['مواد مشعة', 'block', 'المواد المشعة ممنوعة', 'Radioactive materials are prohibited'],
  ['radioactive', 'block', 'المواد المشعة ممنوعة', 'Radioactive materials are prohibited'],
  ['أسبستوس', 'block', 'الأسبستوس مادة خطرة ممنوعة', 'Asbestos is prohibited'],
  ['asbestos', 'block', 'الأسبستوس مادة خطرة ممنوعة', 'Asbestos is prohibited'],
  ['عاج', 'block', 'منتجات الحياة الفطرية المحمية ممنوعة', 'Protected wildlife products are prohibited'],
  ['ivory', 'block', 'منتجات الحياة الفطرية المحمية ممنوعة', 'Protected wildlife products are prohibited'],
  ['مقلد', 'block', 'البضائع المقلدة ممنوعة', 'Counterfeit goods are prohibited'],
  ['counterfeit', 'block', 'البضائع المقلدة ممنوعة', 'Counterfeit goods are prohibited'],
  ['replica', 'block', 'البضائع المقلدة ممنوعة', 'Counterfeit goods are prohibited'],
  ['أدوية', 'review', 'الأدوية تحتاج ترخيصًا ومراجعة', 'Medicines require a licence and review'],
  ['medicine', 'review', 'الأدوية تحتاج ترخيصًا ومراجعة', 'Medicines require a licence and review'],
  ['مبيدات', 'review', 'المبيدات تحتاج ترخيصًا ومراجعة', 'Pesticides require a licence and review'],
  ['pesticide', 'review', 'المبيدات تحتاج ترخيصًا ومراجعة', 'Pesticides require a licence and review'],
  ['نفايات خطرة', 'review', 'النفايات الخطرة تحتاج ترخيصًا بيئيًا', 'Hazardous waste requires an environmental licence'],
  ['hazardous waste', 'review', 'النفايات الخطرة تحتاج ترخيصًا بيئيًا', 'Hazardous waste requires an environmental licence'],
  ['زئبق', 'review', 'مادة خطرة تحتاج مراجعة', 'Hazardous material — needs review'],
  ['mercury', 'review', 'مادة خطرة تحتاج مراجعة', 'Hazardous material — needs review'],
];

export function serviceSearchText(s) {
  return buildSearchText(s.name_ar, s.name_en, s.keywords);
}

/**
 * يضيف الخدمات الأحدث من الإصدار fromVersion (0 = قاعدة جديدة: كل القائمة).
 * التصنيف الجديد يُدرج في مكانه من القائمة (ويُزاح ما بعده)، والخدمة الجديدة تُضاف في آخر تصنيفها.
 * لا يعيد أي خدمة أو تصنيف قديم حذفه المالك، ولا يغيّر الموجود.
 */
async function addCatalog(tx, fromVersion) {
  for (const [ci, cat] of CATALOG.entries()) {
    const fresh = cat.services.filter((s) => (s.since ?? cat.since ?? 1) > fromVersion);
    if (!fresh.length) continue;
    let [category] = await tx`SELECT id FROM categories WHERE slug = ${cat.slug}`;
    if (!category) {
      if ((cat.since ?? 1) <= fromVersion) continue; // تصنيف قديم حذفه المالك
      await tx`UPDATE categories SET sort_order = sort_order + 1 WHERE sort_order >= ${ci}`;
      [category] = await tx`
        INSERT INTO categories (slug, name_ar, name_en, icon, sort_order)
        VALUES (${cat.slug}, ${cat.name_ar}, ${cat.name_en}, ${cat.icon}, ${ci}) RETURNING id`;
    }
    const [{ next }] = await tx`SELECT COALESCE(MAX(sort_order) + 1, 0)::int AS next FROM services WHERE category_id = ${category.id}`;
    for (const [si, svc] of fresh.entries()) {
      const [created] = await tx`
        INSERT INTO services (category_id, slug, name_ar, name_en, icon, keywords, search_text, sort_order, is_urgent)
        VALUES (${category.id}, ${svc.slug}, ${svc.name_ar}, ${svc.name_en}, ${svc.icon}, ${svc.keywords}, ${serviceSearchText(svc)}, ${next + si}, ${!!svc.urgent})
        ON CONFLICT (slug) DO NOTHING RETURNING id`;
      if (!created) continue;
      for (const [ti, [ar, en]] of svc.types.entries()) {
        await tx`INSERT INTO service_types (service_id, name_ar, name_en, sort_order) VALUES (${created.id}, ${ar}, ${en}, ${ti})`;
      }
    }
  }
}

export async function seedReferenceData() {
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(73215002)`;

    // إصدار القائمة المطبّق: لا سجل = قاعدة جديدة (0)، أو موقع قائم من قبل نظام الإصدارات (1)
    const [{ n: categories }] = await tx`SELECT COUNT(*)::int AS n FROM categories`;
    const [versionRow] = await tx`SELECT value FROM platform_settings WHERE key = 'catalog.version'`;
    const catalogVersion = versionRow ? Number(versionRow.value) : categories ? 1 : 0;
    if (catalogVersion < CATALOG_VERSION) {
      await addCatalog(tx, catalogVersion);
      await tx`
        INSERT INTO platform_settings (key, value) VALUES ('catalog.version', ${tx.json(CATALOG_VERSION)})
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
    }

    // أسئلة الطلب الجاهزة وتذكير الصيانة الدورية (مرة وحدة لكل إصدار)
    await applyServiceDefaults(tx);

    const [{ n: cities }] = await tx`SELECT COUNT(*)::int AS n FROM cities`;
    if (!cities) {
      for (const [i, [slug, ar, en, rar, ren, lat, lng]] of CITIES.entries()) {
        await tx`
          INSERT INTO cities (slug, name_ar, name_en, region_ar, region_en, lat, lng, sort_order)
          VALUES (${slug}, ${ar}, ${en}, ${rar}, ${ren}, ${lat}, ${lng}, ${i})`;
      }
    }

    const [{ n: areas }] = await tx`SELECT COUNT(*)::int AS n FROM areas`;
    if (!areas) {
      for (const [citySlug, list] of Object.entries(AREAS)) {
        const city = (await tx`SELECT id FROM cities WHERE slug = ${citySlug}`)[0];
        if (!city) continue;
        for (const [i, [slug, ar, en]] of list.entries()) {
          await tx`INSERT INTO areas (city_id, slug, name_ar, name_en, sort_order) VALUES (${city.id}, ${slug}, ${ar}, ${en}, ${i})`;
        }
      }
    }

    const [geoRow] = await tx`SELECT value FROM platform_settings WHERE key = 'geo.version'`;
    if (Number(geoRow?.value ?? 0) < GEO_VERSION) {
      await importGeo(tx);
      await tx`
        INSERT INTO platform_settings (key, value) VALUES ('geo.version', ${tx.json(GEO_VERSION)})
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
    }

    const [{ n: plans }] = await tx`SELECT COUNT(*)::int AS n FROM plans`;
    if (!plans) {
      for (const p of PLANS) {
        await tx`
          INSERT INTO plans (code, tier, billing_period, name_ar, name_en, description_ar, description_en, price_halalas,
                             duration_days, max_photos, max_services, features, sort_order)
          VALUES (${p.code}, ${p.tier}, ${p.billing_period}, ${p.name_ar}, ${p.name_en}, ${p.description_ar}, ${p.description_en},
                  ${p.price_halalas}, ${p.duration_days}, ${p.max_photos}, ${p.max_services}, ${tx.json(p.features)}, ${p.sort_order})`;
      }
    }

    const [{ n: marketCategories }] = await tx`SELECT COUNT(*)::int AS n FROM market_categories`;
    if (!marketCategories) {
      for (const [i, cat] of MARKET_CATEGORIES.entries()) {
        const [{ id: parentId }] = await tx`
          INSERT INTO market_categories (slug, name_ar, name_en, icon, sort_order)
          VALUES (${cat.slug}, ${cat.name_ar}, ${cat.name_en}, ${cat.icon}, ${i}) RETURNING id`;
        for (const [j, [slug, ar, en]] of cat.children.entries()) {
          await tx`
            INSERT INTO market_categories (parent_id, slug, name_ar, name_en, icon, sort_order)
            VALUES (${parentId}, ${slug}, ${ar}, ${en}, ${cat.icon}, ${j})`;
        }
      }
    }

    const [{ n: terms }] = await tx`SELECT COUNT(*)::int AS n FROM market_prohibited_terms`;
    if (!terms) {
      for (const [term, action, ar, en] of PROHIBITED_TERMS) {
        await tx`
          INSERT INTO market_prohibited_terms (term, term_norm, action, reason_ar, reason_en)
          VALUES (${term}, ${normalizeArabic(term)}, ${action}, ${ar}, ${en}) ON CONFLICT (term_norm) DO NOTHING`;
      }
    }

    // مقالات "نصائح فزعة" الأولى: مرة واحدة فقط (لا تعود إذا حذفها المالك)
    const [articlesSeeded] = await tx`SELECT 1 FROM platform_settings WHERE key = 'articles.seeded'`;
    if (!articlesSeeded) {
      for (const [i, a] of STARTER_ARTICLES.entries()) {
        const [service] = a.service ? await tx`SELECT id FROM services WHERE slug = ${a.service}` : [];
        await tx`
          INSERT INTO articles (slug, title_ar, title_en, excerpt_ar, excerpt_en, body_ar, body_en, service_id, status, published_at)
          VALUES (${a.slug}, ${a.title_ar}, ${a.title_en}, ${a.excerpt_ar}, ${a.excerpt_en}, ${a.body_ar}, ${a.body_en},
                  ${service?.id ?? null}, 'published', now() - make_interval(days => ${i}))
          ON CONFLICT (slug) DO NOTHING`;
      }
      await tx`INSERT INTO platform_settings (key, value) VALUES ('articles.seeded', ${tx.json(true)})`;
    }
  });
}
