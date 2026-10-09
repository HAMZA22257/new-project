import { sql } from './index.js';
import { buildSearchText, normalizeArabic } from '../lib/text.js';

// البيانات المرجعية فقط (تصنيفات، خدمات، مدن، أحياء، باقات) — تُضاف مرة واحدة عند أول تشغيل،
// وبعدها تُدار بالكامل من لوحة الإدارة. لا توجد هنا أي شركات أو مستخدمين أو تقييمات وهمية.

const CATALOG = [
  {
    slug: 'home', name_ar: 'خدمات المنزل', name_en: 'Home', icon: 'home',
    services: [
      { slug: 'electricity', name_ar: 'كهرباء', name_en: 'Electrical', icon: 'zap', keywords: 'كهربائي كهربا فيش افياش اناره لمبات قاطع تمديدات electrician',
        types: [['تمديدات كهربائية', 'Wiring'], ['إصلاح أعطال', 'Fault repair'], ['تركيب إنارة', 'Lighting installation'], ['لوحات وقواطع', 'Panels & breakers']] },
      { slug: 'plumbing', name_ar: 'سباكة', name_en: 'Plumbing', icon: 'droplets', keywords: 'سباك تسريب تسرب مويه ماء مواسير حنفيه سخان مجاري plumber',
        types: [['كشف تسربات', 'Leak detection'], ['صيانة سباكة', 'Plumbing repair'], ['تركيب أدوات صحية', 'Fixture installation'], ['تسليك مجاري', 'Drain cleaning'], ['سخانات', 'Water heaters']] },
      { slug: 'ac', name_ar: 'تكييف', name_en: 'Air conditioning', icon: 'snowflake', keywords: 'مكيف مكيفات تكييف سبليت شباك مركزي مخفي فريون تبريد يبرد ac',
        types: [['صيانة', 'Maintenance'], ['تنظيف', 'Cleaning'], ['تركيب', 'Installation'], ['فك وتركيب', 'Removal & reinstall'], ['تعبئة فريون', 'Freon refill'], ['إصلاح عطل', 'Fault repair']] },
      { slug: 'pest-control', name_ar: 'مكافحة حشرات', name_en: 'Pest control', icon: 'bug', keywords: 'حشرات صراصير نمل ابيض فيران فئران رش مبيد',
        types: [['رش مبيدات', 'Spraying'], ['مكافحة النمل الأبيض', 'Termites'], ['مكافحة القوارض', 'Rodents']] },
      { slug: 'moving', name_ar: 'نقل أثاث', name_en: 'Furniture moving', icon: 'truck', keywords: 'نقل عفش اثاث تغليف دينا',
        types: [['نقل داخل المدينة', 'Within city'], ['نقل بين المدن', 'Between cities'], ['فك وتركيب أثاث', 'Disassembly & assembly'], ['تغليف', 'Packing']] },
      { slug: 'carpentry', name_ar: 'نجارة', name_en: 'Carpentry', icon: 'hammer', keywords: 'نجار ابواب خشب دواليب مطابخ خشبيه',
        types: [['أبواب', 'Doors'], ['خزائن ودواليب', 'Cabinets & wardrobes'], ['إصلاح أثاث', 'Furniture repair']] },
    ],
  },
  {
    slug: 'cars', name_ar: 'السيارات', name_en: 'Cars', icon: 'car',
    services: [
      { slug: 'car-maintenance', name_ar: 'صيانة سيارات', name_en: 'Car maintenance', icon: 'wrench', keywords: 'ميكانيكي ورشه زيت فرامل محرك مكينه سياره سيارات',
        types: [['صيانة دورية', 'Periodic service'], ['تغيير زيت', 'Oil change'], ['فرامل', 'Brakes'], ['ميكانيكا', 'Mechanical']] },
      { slug: 'car-electric', name_ar: 'كهرباء سيارات', name_en: 'Car electrical', icon: 'battery-charging', keywords: 'بطاريه كهربائي سيارات برمجه سياره',
        types: [['بطاريات', 'Batteries'], ['برمجة', 'Programming'], ['أعطال كهربائية', 'Electrical faults']] },
      { slug: 'car-ac', name_ar: 'تكييف سيارات', name_en: 'Car A/C', icon: 'fan', keywords: 'مكيف سياره سيارات فريون',
        types: [['تعبئة فريون', 'Freon refill'], ['صيانة كمبروسر', 'Compressor repair']] },
      { slug: 'car-wash', name_ar: 'غسيل سيارات', name_en: 'Car wash', icon: 'spray-can', keywords: 'غسيل تلميع بوليش سياره سيارات مغسله',
        types: [['غسيل خارجي', 'Exterior'], ['غسيل داخلي', 'Interior'], ['تلميع', 'Polishing'], ['غسيل متنقل', 'Mobile wash']] },
      { slug: 'towing', name_ar: 'سحب سيارات', name_en: 'Towing', icon: 'truck', keywords: 'سطحه ونش سحب سياره سيارات',
        types: [['سطحة داخل المدينة', 'Within city'], ['سطحة بين المدن', 'Between cities']] },
    ],
  },
  {
    slug: 'construction', name_ar: 'البناء والمقاولات', name_en: 'Construction', icon: 'building',
    services: [
      { slug: 'contracting', name_ar: 'مقاولات', name_en: 'Contracting', icon: 'hard-hat', keywords: 'مقاول بناء ترميم عظم ملحق',
        types: [['بناء', 'Building'], ['ترميم', 'Renovation'], ['ملاحق', 'Annexes']] },
      { slug: 'painting', name_ar: 'دهانات', name_en: 'Painting', icon: 'paint-roller', keywords: 'دهان صباغ بويه ورق جدران',
        types: [['دهان داخلي', 'Interior'], ['دهان خارجي', 'Exterior'], ['ورق جدران', 'Wallpaper']] },
      { slug: 'finishing', name_ar: 'تشطيبات', name_en: 'Finishing', icon: 'layers', keywords: 'جبس بلاط سيراميك رخام ديكور تشطيب',
        types: [['جبس', 'Gypsum'], ['بلاط وسيراميك', 'Tiles'], ['أرضيات', 'Flooring']] },
      { slug: 'insulation', name_ar: 'عزل', name_en: 'Insulation', icon: 'shield', keywords: 'عزل اسطح تسربات سطح مائي حراري',
        types: [['عزل أسطح', 'Roof'], ['عزل مائي', 'Waterproofing'], ['عزل حراري', 'Thermal']] },
      { slug: 'installation', name_ar: 'تركيب', name_en: 'Installation', icon: 'drill', keywords: 'تركيب مطابخ ابواب شبابيك المنيوم ستائر',
        types: [['أبواب ونوافذ', 'Doors & windows'], ['مطابخ', 'Kitchens'], ['ستائر', 'Curtains']] },
    ],
  },
  {
    slug: 'tech', name_ar: 'التقنية', name_en: 'Technology', icon: 'laptop',
    services: [
      { slug: 'computer-repair', name_ar: 'صيانة كمبيوتر', name_en: 'Computer repair', icon: 'monitor', keywords: 'لابتوب كمبيوتر حاسب حاسوب طابعه',
        types: [['صيانة لابتوب', 'Laptop repair'], ['صيانة طابعات', 'Printer repair'], ['استعادة بيانات', 'Data recovery']] },
      { slug: 'networks', name_ar: 'شبكات', name_en: 'Networking', icon: 'wifi', keywords: 'شبكه انترنت واي فاي راوتر سيرفر',
        types: [['تمديد شبكات', 'Cabling'], ['واي فاي', 'Wi-Fi'], ['سيرفرات', 'Servers']] },
      { slug: 'cctv', name_ar: 'كاميرات مراقبة', name_en: 'CCTV', icon: 'cctv', keywords: 'كاميرات كاميرا مراقبه انذار',
        types: [['تركيب كاميرات', 'Installation'], ['صيانة كاميرات', 'Repair'], ['أنظمة إنذار', 'Alarm systems']] },
      { slug: 'programming', name_ar: 'برمجة', name_en: 'Software development', icon: 'code', keywords: 'مبرمج برمجه تطبيق نظام برنامج',
        types: [['تطبيقات جوال', 'Mobile apps'], ['أنظمة', 'Systems'], ['أتمتة', 'Automation']] },
      { slug: 'web-design', name_ar: 'تصميم مواقع', name_en: 'Web design', icon: 'globe', keywords: 'موقع مواقع متجر تصميم سيو',
        types: [['موقع تعريفي', 'Company website'], ['متجر إلكتروني', 'E-commerce'], ['تحسين محركات البحث', 'SEO']] },
    ],
  },
  {
    slug: 'maintenance', name_ar: 'الصيانة', name_en: 'Maintenance', icon: 'wrench',
    services: [
      { slug: 'appliances', name_ar: 'صيانة أجهزة منزلية', name_en: 'Appliance repair', icon: 'washing-machine', keywords: 'غساله ثلاجه فرن بوتجاز نشافه اجهزه منزليه',
        types: [['غسالات', 'Washing machines'], ['ثلاجات', 'Refrigerators'], ['أفران', 'Ovens'], ['أجهزة صغيرة', 'Small appliances']] },
      { slug: 'building-maintenance', name_ar: 'صيانة مباني', name_en: 'Building maintenance', icon: 'building-2', keywords: 'صيانه عامه عماره مبنى مباني',
        types: [['صيانة عامة', 'General maintenance'], ['عقود صيانة', 'Maintenance contracts']] },
      { slug: 'mobile-repair', name_ar: 'صيانة جوالات', name_en: 'Phone repair', icon: 'smartphone', keywords: 'جوال جوالات ايفون شاشه بطاريه سامسونج',
        types: [['تغيير شاشة', 'Screen replacement'], ['تغيير بطارية', 'Battery replacement'], ['إصلاح أعطال', 'Fault repair']] },
      { slug: 'elevators', name_ar: 'صيانة مصاعد', name_en: 'Elevator maintenance', icon: 'arrow-up-down', keywords: 'مصعد مصاعد اسانسير',
        types: [['صيانة دورية', 'Periodic service'], ['إصلاح أعطال', 'Fault repair']] },
    ],
  },
  {
    slug: 'cleaning', name_ar: 'التنظيف', name_en: 'Cleaning', icon: 'sparkles',
    services: [
      { slug: 'cleaning', name_ar: 'تنظيف منازل', name_en: 'Home cleaning', icon: 'sparkles', keywords: 'نظافه تنظيف عامله بيت منزل شقه فيلا',
        types: [['تنظيف عام', 'General cleaning'], ['تنظيف بعد الترميم', 'Post-renovation'], ['تنظيف عميق', 'Deep cleaning']] },
      { slug: 'sofa-carpet', name_ar: 'تنظيف كنب وسجاد', name_en: 'Sofa & carpet cleaning', icon: 'sofa', keywords: 'كنب سجاد موكيت مجالس غسيل',
        types: [['كنب', 'Sofas'], ['سجاد وموكيت', 'Carpets'], ['مجالس', 'Majlis']] },
      { slug: 'tank-cleaning', name_ar: 'تنظيف خزانات', name_en: 'Water tank cleaning', icon: 'container', keywords: 'خزان خزانات تعقيم مياه',
        types: [['خزانات علوية', 'Rooftop tanks'], ['خزانات أرضية', 'Underground tanks'], ['تعقيم', 'Sterilization']] },
      { slug: 'facade-cleaning', name_ar: 'تنظيف واجهات', name_en: 'Facade cleaning', icon: 'building', keywords: 'واجهات زجاج مباني شركات',
        types: [['واجهات زجاجية', 'Glass facades'], ['واجهات حجر', 'Stone facades']] },
    ],
  },
  {
    slug: 'other', name_ar: 'خدمات أخرى', name_en: 'Other', icon: 'grid',
    services: [
      { slug: 'gardening', name_ar: 'تنسيق حدائق', name_en: 'Gardening', icon: 'trees', keywords: 'حديقه حدائق زراعه عشب نخيل ري',
        types: [['تنسيق حدائق', 'Landscaping'], ['عشب صناعي', 'Artificial grass'], ['شبكات ري', 'Irrigation']] },
      { slug: 'photography', name_ar: 'تصوير', name_en: 'Photography', icon: 'camera', keywords: 'مصور تصوير فيديو مناسبات منتجات',
        types: [['تصوير مناسبات', 'Events'], ['تصوير منتجات', 'Products']] },
      { slug: 'events', name_ar: 'تنظيم مناسبات', name_en: 'Event services', icon: 'party-popper', keywords: 'مناسبات حفلات زواج تنظيم ضيافه',
        types: [['تنظيم حفلات', 'Party planning'], ['ضيافة', 'Hospitality']] },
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
    features: { websiteLink: false, featured: false, analyticsDays: 30 }, sort_order: 0,
  },
  {
    code: 'pro_monthly', tier: 'pro', billing_period: 'monthly', name_ar: 'صلّح Pro — شهري', name_en: 'Sallah Pro — Monthly',
    description_ar: 'معرض أعمال بلا حدود، ظهور مميز، روابط موقعك وحساباتك، وإحصائيات لسنة كاملة.',
    description_en: 'Unlimited portfolio, featured placement, website & social links, and a full year of analytics.',
    price_halalas: 10000, duration_days: 30, max_photos: null, max_services: null,
    features: { websiteLink: true, featured: true, analyticsDays: 365 }, sort_order: 1,
  },
  {
    code: 'pro_yearly', tier: 'pro', billing_period: 'yearly', name_ar: 'صلّح Pro — سنوي', name_en: 'Sallah Pro — Yearly',
    description_ar: 'كل مزايا Pro بسعر مخفّض عند الدفع سنويًا.', description_en: 'All Pro features, discounted when paid yearly.',
    price_halalas: 50000, duration_days: 365, max_photos: null, max_services: null,
    features: { websiteLink: true, featured: true, analyticsDays: 365 }, sort_order: 2,
  },
];

// تصنيفات صلّح Market (مستويان) — تُدار بعدها من لوحة الإدارة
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

export async function seedReferenceData() {
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(73215002)`;

    const [{ n: categories }] = await tx`SELECT COUNT(*)::int AS n FROM categories`;
    if (!categories) {
      for (const [ci, cat] of CATALOG.entries()) {
        const [{ id: catId }] = await tx`
          INSERT INTO categories (slug, name_ar, name_en, icon, sort_order)
          VALUES (${cat.slug}, ${cat.name_ar}, ${cat.name_en}, ${cat.icon}, ${ci}) RETURNING id`;
        for (const [si, svc] of cat.services.entries()) {
          const [{ id: svcId }] = await tx`
            INSERT INTO services (category_id, slug, name_ar, name_en, icon, keywords, search_text, sort_order)
            VALUES (${catId}, ${svc.slug}, ${svc.name_ar}, ${svc.name_en}, ${svc.icon}, ${svc.keywords}, ${serviceSearchText(svc)}, ${si})
            RETURNING id`;
          for (const [ti, [ar, en]] of svc.types.entries()) {
            await tx`INSERT INTO service_types (service_id, name_ar, name_en, sort_order) VALUES (${svcId}, ${ar}, ${en}, ${ti})`;
          }
        }
      }
    }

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
  });
}
