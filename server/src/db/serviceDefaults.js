// القيم الافتراضية لأسئلة الطلب الجاهزة وتذكير الصيانة الدورية (تُطبق مرة وحدة، والإدارة تقدر تعدلها بعدها)

const o = (ar, en) => ({ ar, en });
const choice = (id, ar, en, options, required = false) => ({ id, ar, en, kind: 'choice', options, required });
const number = (id, ar, en, max = 50, required = false) => ({ id, ar, en, kind: 'number', min: 1, max, required });
const text = (id, ar, en, max = 60, required = false) => ({ id, ar, en, kind: 'text', max, required });
const other = o('غيره', 'Other');

export const SERVICE_QUESTIONS = {
  ac: [
    choice('ac_type', 'نوع المكيف', 'AC type', [o('سبليت', 'Split'), o('شباك', 'Window'), o('مركزي', 'Central'), o('دولابي', 'Floor-standing')], true),
    number('units', 'كم وحدة؟', 'How many units?'),
    choice('issue', 'وش تحتاج؟', 'What do you need?', [o('ما يبرد', 'Not cooling'), o('صوته عالي', 'Noisy'), o('يسرّب ماء', 'Leaking water'), o('تنظيف دوري', 'Routine cleaning'), o('تركيب جديد', 'New installation'), other]),
  ],
  plumbing: [
    choice('place', 'وين المشكلة؟', 'Where is the problem?', [o('المطبخ', 'Kitchen'), o('الحمام', 'Bathroom'), o('خزان الماء', 'Water tank'), o('السخان', 'Water heater'), other], true),
    choice('issue', 'نوع المشكلة', 'Problem type', [o('تسريب', 'Leak'), o('انسداد', 'Blockage'), o('تركيب', 'Installation'), o('ضعف الماء', 'Low pressure'), other]),
  ],
  electricity: [
    choice('issue', 'وش تحتاج؟', 'What do you need?', [o('انقطاع كهرباء', 'Power cut'), o('تركيب إنارة', 'Lighting'), o('أفياش ومفاتيح', 'Sockets & switches'), o('لوحة الكهرباء', 'Electrical panel'), other], true),
    choice('place', 'نوع المكان', 'Place', [o('شقة', 'Apartment'), o('فيلا', 'Villa'), o('محل أو مكتب', 'Shop or office')]),
  ],
  'pest-control': [
    choice('pest', 'وش نوع الحشرات؟', 'Which pests?', [o('صراصير', 'Cockroaches'), o('نمل أبيض', 'Termites'), o('بق الفراش', 'Bed bugs'), o('فئران', 'Rodents'), o('ناموس', 'Mosquitoes'), other], true),
    choice('place', 'نوع المكان', 'Place', [o('شقة', 'Apartment'), o('فيلا', 'Villa'), o('محل أو مكتب', 'Shop or office')]),
    number('rooms', 'كم غرفة تقريبًا؟', 'Roughly how many rooms?'),
  ],
  cleaning: [
    choice('place', 'نوع المكان', 'Place', [o('شقة', 'Apartment'), o('فيلا', 'Villa'), o('مكتب', 'Office')], true),
    number('rooms', 'كم غرفة؟', 'How many rooms?'),
    choice('kind', 'نوع التنظيف', 'Cleaning type', [o('تنظيف عام', 'General'), o('تنظيف عميق', 'Deep clean'), o('بعد الترميم', 'After renovation')]),
  ],
  'sofa-carpet': [
    choice('items', 'وش تبي تنظف؟', 'What to clean?', [o('كنب', 'Sofas'), o('سجاد', 'Carpets'), o('مراتب', 'Mattresses'), o('ستائر', 'Curtains')], true),
    number('count', 'كم قطعة تقريبًا؟', 'Roughly how many pieces?', 100),
  ],
  'tank-cleaning': [choice('tank', 'نوع الخزان', 'Tank type', [o('أرضي', 'Ground'), o('علوي', 'Roof'), o('الاثنين', 'Both')], true)],
  moving: [
    choice('from', 'النقل من', 'Moving from', [o('شقة', 'Apartment'), o('فيلا', 'Villa'), o('مكتب', 'Office')], true),
    number('rooms', 'كم غرفة؟', 'How many rooms?'),
    choice('packing', 'تحتاج فك وتغليف؟', 'Need packing & dismantling?', [o('إيه', 'Yes'), o('لا', 'No')]),
  ],
  towing: [
    choice('car', 'نوع السيارة', 'Vehicle type', [o('صالون', 'Sedan'), o('دفع رباعي', 'SUV'), o('ونيت أو بيك أب', 'Pickup'), o('شاحنة صغيرة', 'Small truck')], true),
    choice('state', 'وش صار للسيارة؟', 'What happened?', [o('ما تشتغل', "Won't start"), o('حادث', 'Accident'), o('بنشر', 'Flat tyre'), other]),
  ],
  'car-maintenance': [
    choice('need', 'وش تحتاج؟', 'What do you need?', [o('تغيير زيت', 'Oil change'), o('فحص عام', 'General check'), o('فرامل', 'Brakes'), o('عطل في المحرك', 'Engine fault'), other], true),
    text('car', 'السيارة وموديلها', 'Car make & model'),
  ],
  'car-ac': [choice('issue', 'وش المشكلة؟', 'What is the problem?', [o('ما يبرد', 'Not cooling'), o('تعبئة فريون', 'Gas refill'), o('صوت', 'Noise'), other], true)],
  appliances: [
    choice('device', 'الجهاز', 'Appliance', [o('غسالة', 'Washer'), o('ثلاجة', 'Fridge'), o('فرن', 'Oven'), o('نشافة', 'Dryer'), o('غسالة صحون', 'Dishwasher'), other], true),
    text('brand', 'الماركة (اختياري)', 'Brand (optional)', 40),
  ],
  painting: [
    choice('place', 'وش تبي تدهن؟', 'What to paint?', [o('غرفة', 'A room'), o('شقة كاملة', 'Whole apartment'), o('فيلا', 'Villa'), o('واجهة', 'Facade')], true),
    number('rooms', 'كم غرفة؟', 'How many rooms?'),
  ],
  locksmith: [choice('lock', 'وش تبي تفتح؟', 'What needs opening?', [o('باب بيت', 'House door'), o('سيارة', 'Car'), o('خزنة', 'Safe'), o('تغيير قفل', 'Change a lock')], true)],
  tires: [choice('need', 'وش تحتاج؟', 'What do you need?', [o('بنشر', 'Puncture'), o('تغيير كفر', 'Tyre change'), o('ترصيص ووزن', 'Balancing & alignment')], true)],
};

// بعد كم شهر نذكّر العميل بنفس الخدمة (صيانة دورية)
export const REMINDER_MONTHS = {
  ac: 6,
  'pest-control': 3,
  'tank-cleaning': 6,
  'sofa-carpet': 6,
  'car-maintenance': 6,
  'car-ac': 12,
  'water-filters': 6,
  disinfection: 6,
  'fire-safety': 12,
  generators: 6,
  'kitchen-equipment': 6,
  pools: 1,
};

export const SERVICE_DEFAULTS_VERSION = 1;

/** تُطبق مرة وحدة لكل إصدار (على الخدمات اللي ما عُدّلت أسئلتها من الإدارة) */
export async function applyServiceDefaults(tx) {
  const [row] = await tx`SELECT value FROM platform_settings WHERE key = 'catalog.serviceDefaults'`;
  if (row && Number(row.value) >= SERVICE_DEFAULTS_VERSION) return;
  for (const [slug, questions] of Object.entries(SERVICE_QUESTIONS)) {
    await tx`UPDATE services SET questions = ${tx.json(questions)} WHERE slug = ${slug} AND questions = '[]'::jsonb`;
  }
  for (const [slug, months] of Object.entries(REMINDER_MONTHS)) {
    await tx`UPDATE services SET reminder_months = ${months} WHERE slug = ${slug} AND reminder_months IS NULL`;
  }
  await tx`
    INSERT INTO platform_settings (key, value) VALUES ('catalog.serviceDefaults', ${tx.json(SERVICE_DEFAULTS_VERSION)})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
}
