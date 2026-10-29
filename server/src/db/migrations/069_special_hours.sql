-- "دوام رمضان والعيد": الشركة تحدد دوام خاص لفترة (رمضان، العيد، اليوم الوطني...) ويطلع على بطاقتها وصفحتها لحاله
ALTER TABLE companies ADD COLUMN special_hours jsonb;
