-- كلمات كانت ناقصة (من اختبار المساعد): الثلاجة والغسالة بالإنجليزي كانت تروح للتكييف، والحشرات بكلمات ثانية
UPDATE services SET keywords = keywords || ' fridge refrigerator freezer washer washing machine dryer oven dishwasher ثلاجه فريزر نشافه غساله صحون',
  search_text = search_text || ' fridge refrigerator freezer washer washing machine dryer oven dishwasher ثلاجه فريزر نشافه غساله صحون'
WHERE slug = 'appliances' AND keywords NOT LIKE '%fridge%';
UPDATE services SET keywords = keywords || ' صرصور صراصير حشره بق بقه نمل cockroach cockroaches roaches pests termites bed bugs',
  search_text = search_text || ' صرصور صراصير حشره بق بقه نمل cockroach cockroaches roaches pests termites bed bugs'
WHERE slug = 'pest-control' AND keywords NOT LIKE '%cockroach%';
