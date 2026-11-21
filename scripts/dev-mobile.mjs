// نفس تشغيل الموقع العادي، بس يفتحه على الشبكة عشان تجربه من الجوال (START-MOBILE.bat)
process.env.FAZAA_LAN = '1';
process.env.SALLAH_NO_BROWSER = '1';
await import('./dev.mjs');
