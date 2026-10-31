/*
  "جهّز قبل الزيارة": نصايح قصيرة للعميل حسب الخدمة — الفني يخلص أسرع والشغل يطلع أنظف.
  المفتاح جزء من اسم الخدمة (slug)، وفيه نصايح عامة لأي خدمة ثانية.
*/
const TIPS = [
  [/^(ac|car-ac)$/, [['فضّي المكان حوالين المكيف الداخلي (متر تقريبًا) وغطّ الأثاث القريب.', 'Clear about a meter around the indoor unit and cover nearby furniture.'], ['تأكد إن الوصول للوحدة الخارجية سهل (السطح أو البلكونة).', 'Make sure the outdoor unit is reachable (roof or balcony).'], ['جهّز ريموت المكيف، واكتب متى بدأت المشكلة.', 'Have the remote ready and note when the problem started.']]],
  [/plumbing|septic|tank|water/, [['اعرف مكان محبس الماي الرئيسي.', 'Know where the main water valve is.'], ['فضّي الخزانة اللي تحت المغسلة أو المكان اللي فيه التسريب.', 'Empty the cabinet under the sink or around the leak.'], ['صوّر التسريب أو المشكلة قبل لا تنظفها.', 'Photograph the leak before cleaning it up.']]],
  [/electric|generators|solar|smart-home|cctv|networks/, [['اعرف مكان لوحة الكهرباء (الطبلون).', 'Know where the electrical panel is.'], ['لا تحاول تصلح شي بنفسك قبل ما يوصل الفني.', 'Don’t try fixing anything yourself before the technician arrives.'], ['جهّز أي قطع أو أجهزة تبي تركيبها.', 'Have any parts or devices you want installed ready.']]],
  [/pest|disinfection/, [['غطّ أو شيل الأكل والصحون المكشوفة.', 'Cover or put away food and open dishes.'], ['اطلع الأطفال والحيوانات الأليفة وقت الرش.', 'Keep children and pets out during treatment.'], ['خلّ الشبابيك جاهزة للتهوية بعد الرش.', 'Be ready to ventilate after the treatment.']]],
  [/clean|sofa-carpet|laundry|facade|marble-polishing/, [['شيل الأغراض الصغيرة والقيمة من الأماكن اللي بتتنظف.', 'Put away small and valuable items from areas to be cleaned.'], ['تأكد إن الماي والكهرباء شغالين.', 'Make sure water and electricity are on.'], ['حدد للفريق الأماكن اللي تبيها بالضبط.', 'Show the team exactly which areas you want done.']]],
  [/^car|tires|towing|roadside|body-paint|auto-glass|mobile-mechanic/, [['جهّز مفتاح السيارة واستمارتها.', 'Have the car key and registration ready.'], ['شيل أغراضك الخاصة من السيارة.', 'Remove your personal items from the car.'], ['اكتب أي صوت أو تنبيه يطلع لك في الطبلون.', 'Note any noise or dashboard warning.']]],
  [/painting|finishing|carpentry|insulation|construction|metalwork|aluminum|wood|marble/, [['فضّي المكان أو غطّ الأثاث اللي ما ينشال.', 'Clear the area or cover furniture that can’t be moved.'], ['اتفق على الألوان أو المقاسات قبل الزيارة.', 'Agree on colors or measurements before the visit.'], ['خلّ مكان مناسب للفني يحط أدواته.', 'Leave a spot for the technician’s tools.']]],
  [/moving/, [['رتّب الأغراض في كراتين وعلّم القابل للكسر.', 'Pack items in boxes and mark fragile ones.'], ['تأكد من المصعد أو الدرج في المكانين.', 'Check the elevator or stairs at both places.'], ['جهّز عنوان المكان الجديد بالخريطة.', 'Have the new address on the map ready.']]],
];
const GENERAL = [
  ['خلّ جوالك قريب — الفني يتصل لما يقرّب.', 'Keep your phone close — the technician calls when nearby.'],
  ['جهّز الموقع على الخريطة (زر «أرسل موقعي» في المحادثة).', 'Share your location from the chat (Send my location).'],
  ['لو فيه موقف للسيارة، قول للفني.', 'If there’s parking, tell the technician.'],
];

/** نصايح الخدمة ([عربي، إنجليزي]) — 3 خاصة بالخدمة + أول نصيحة عامة */
export function prepTips(slug) {
  const hit = TIPS.find(([re]) => re.test(slug || ''));
  return hit ? [...hit[1], GENERAL[0]] : GENERAL;
}
