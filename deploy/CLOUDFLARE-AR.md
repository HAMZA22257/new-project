# Cloudflare قدّام فزعة — خطوة بخطوة

الدومين `fazaaapp.com` محجوز في Cloudflare، فالـ DNS عندهم أصلًا. لما نشغّل "البرتقالي" (Proxy)
قدّام الموقع، الزائر في السعودية ياخذ الصور والملفات من أقرب سيرفر لـ Cloudflare، والموقع ينحمي من الهجمات. **كل هذا ببلاش.**

> الموقع نفسه جاهز: الملفات الثابتة والصور عليها `Cache-Control` طويل (سنة / 30 يوم)، والصفحات والـ API ما تنحفظ (`no-cache` / `no-store`)،
> فـ Cloudflare يحفظ بس اللي ينفع ينحفظ — بدون أي قواعد إضافية.

## 1) ربط الدومين بالاستضافة (Render)
1. في Render: افتح خدمة الموقع ← **Settings ← Custom Domains ← Add** ← اكتب `fazaaapp.com` وبعدها `www.fazaaapp.com`.
2. Render يعطيك عنوان مثل `fazaa.onrender.com`.
3. في Cloudflare: **DNS ← Records ← Add record**:
   - Type `CNAME`، Name `@`، Target العنوان اللي من Render، **Proxy status: Proxied (برتقالي)**.
   - Type `CNAME`، Name `www`، نفس الـ Target، **Proxied**.
4. ارجع لـ Render ودوس **Verify** — يطلع "Certificate issued" خلال دقايق.

## 2) إعدادات الأمان والسرعة في Cloudflare
| المكان | الإعداد | ليه |
|---|---|---|
| SSL/TLS ← Overview | **Full (strict)** | التشفير كامل من الزائر لين السيرفر |
| SSL/TLS ← Edge Certificates | **Always Use HTTPS: On** | أي رابط http يتحول https |
| SSL/TLS ← Edge Certificates | **Automatic HTTPS Rewrites: On** | |
| SSL/TLS ← Edge Certificates | **Minimum TLS Version: 1.2** | |
| Speed ← Optimization | **Brotli: On** (عادة شغّال) | ضغط أفضل |
| Caching ← Configuration | **Browser Cache TTL: Respect Existing Headers** | الموقع هو اللي يحدد |
| Security ← Settings | **Security Level: Medium** | |
| Security ← Bots | **Bot Fight Mode: Off** ⚠️ | لو انشغّل ممكن يوقف إشعارات الدفع من ميسّر |

## 3) عنوان الزائر الحقيقي (مهم للأمان)
1. في Render ← **Environment** ← أضف `ORIGIN_SECRET` بقيمة عشوائية طويلة (40 حرف وأكثر)، واترك `TRUST_PROXY` على `1`.
2. في Cloudflare ← **Rules ← Transform Rules ← Modify Request Header ← Create rule**: على كل الطلبات (All incoming requests) ← **Set static** ← Header name: `X-Origin-Auth` ← Value: نفس القيمة بالضبط.

بكذا الموقع يعرف عنوان كل زائر من Cloudflare، وحدود المحاولات (مثل محاولات الدخول) تشتغل لكل زائر لحاله.
**لا تخلّي `TRUST_PROXY` = `2`**: اللي يكلّم عنوان Render مباشرة يقدر وقتها يزوّر عنوانه ويتخطى حدود المحاولات.

## 4) لو صار هجوم
**Overview ← Under Attack Mode: On** — يفحص كل زائر ثواني قبل ما يدخل. رجّعه Off أول ما يهدى الوضع.

## 5) للتأكد إن كل شي تمام
- افتح `https://fazaaapp.com` ← القفل 🔒 ظاهر.
- من الكمبيوتر: F12 ← Network ← افتح أي صورة ← في الـ Headers تلاقي `cf-cache-status: HIT` من ثاني مرة.
