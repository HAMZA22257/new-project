// رابط خارجي مكتوب من مستخدم: http/https بس. أي شي ثاني (مثل javascript:) ما ينعرض
export const safeHref = (url) => (/^https?:\/\//i.test(String(url || '').trim()) ? url : undefined);
