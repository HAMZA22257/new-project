# جدول الصلاحيات — فزعة

مولّد آليًا من حرّاس المسارات في الكود (الصلاحية المقصودة). ✅ مسموح · ⛔ مرفوض (401/403) · ◐ مشروط بملكية المورد أو دوره داخل المعالج.


## /api/auth

| الطريقة | المسار | زائر | عميل | فني | شركة | إدارة | ملاحظة |
|---|---|---|---|---|---|---|---|
| GET | `/csrf` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/me` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/register` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/verify-email-code` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/change-email` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/login` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/login/mfa` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/step-up/email` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/step-up` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/login/mfa/email` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/logout` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/logout-all` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/verify-email` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/resend-verification` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/forgot-password` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/reset-password` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/change-password` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/sessions` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| DELETE | `/sessions/:id` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| GET | `/logins` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/devices` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| DELETE | `/devices/:id` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/2fa/setup` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/2fa/enable` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/2fa/disable` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/2fa/recovery-codes` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/google/start` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/google/callback` | ✅ | ✅ | ✅ | ✅ | ✅ |  |

## /api/me

| الطريقة | المسار | زائر | عميل | فني | شركة | إدارة | ملاحظة |
|---|---|---|---|---|---|---|---|
| PATCH | `/` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/avatar` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| DELETE | `/avatar` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/export` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| DELETE | `/` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/service-alerts` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/service-alerts` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| DELETE | `/service-alerts/:id` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/push` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| PUT | `/push/prefs` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/push` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| DELETE | `/push` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/push/test` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/addresses` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/addresses` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| PUT | `/addresses/:id` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| DELETE | `/addresses/:id` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/history` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/history/shares` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/history/shares` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| DELETE | `/history/shares/:id` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/company-mute/:companyId` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| PUT | `/company-mute/:companyId` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/company-invite` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/monthly-report` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| PUT | `/monthly-report` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/support` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/support/:id` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/support` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/support/:id/reply` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/calendar-feed` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/calendar-feed/reset` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/wallet` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/wallet/redeem` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/gifts/checkout` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/gifts/sync` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/plus` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/plus/checkout` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/plus/sync` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/assets` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/assets` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/assets/:id/serviced` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| DELETE | `/assets/:id` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/identity` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/identity` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/loyalty` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/referral` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/favorites` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/past-companies` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| PUT | `/favorites/:companyId` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| DELETE | `/favorites/:companyId` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/notifications` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/notifications/read` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/reviews` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/year` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |

## /api/requests

| الطريقة | المسار | زائر | عميل | فني | شركة | إدارة | ملاحظة |
|---|---|---|---|---|---|---|---|
| POST | `/` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| POST | `/instant` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| POST | `/quotes` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| POST | `/urgent` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| GET | `/quotes/:group` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/quotes/:group/choose` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| GET | `/drafts/:companyId` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| PUT | `/drafts/:companyId` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| DELETE | `/drafts/:companyId` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| GET | `/mine` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| GET | `/:ref` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/status` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/appointment` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/reschedule` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/reschedule/answer` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/assign` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/on-the-way` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| GET | `/:ref/messages` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| GET | `/:ref/messages/:id/photo` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/work-photos` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| GET | `/:ref/work-photos/:id` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| DELETE | `/:ref/work-photos/:id` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/work-photos/consent` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/work-photos/publish` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/coupon` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/quote/sign` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/quote/approve` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| GET | `/:ref/quote/signature` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| GET | `/:ref/partners` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/refer` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/arrive` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| GET | `/:ref/live` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/typing` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| GET | `/:ref/messages/:id/video` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| GET | `/:ref/messages/:id/voice` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/messages` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/:ref/quote` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/:ref/attachments/:id` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/review` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| GET | `/:ref/calendar.ics` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| PUT | `/:ref/review` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| GET | `/:ref/invoice` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/pay` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/pay/sync` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/release` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/pay-issue` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/pay-issue/:action` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/rate-customer` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/counter` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/counter/:action` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/schedule` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| PATCH | `/schedules/:id` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/live-location` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| DELETE | `/:ref/live-location` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/share` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| DELETE | `/:ref/share` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/warranty` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/warranty/respond` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:ref/warranty/resolve` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |

## /api/orgs

| الطريقة | المسار | زائر | عميل | فني | شركة | إدارة | ملاحظة |
|---|---|---|---|---|---|---|---|
| GET | `/mine` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| POST | `/` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| PATCH | `/` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| POST | `/invite` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| DELETE | `/invite` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| POST | `/join` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| POST | `/leave` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| PATCH | `/members/:id` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| DELETE | `/members/:id` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| GET | `/requests` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| GET | `/spend` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| GET | `/requests.csv` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |

## /api/jobs

| الطريقة | المسار | زائر | عميل | فني | شركة | إدارة | ملاحظة |
|---|---|---|---|---|---|---|---|
| POST | `/` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| GET | `/mine` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/board` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/:id` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/:id/close` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/:id/bids` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| DELETE | `/:id/bids` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/:id/choose` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |

## /api/questions

| الطريقة | المسار | زائر | عميل | فني | شركة | إدارة | ملاحظة |
|---|---|---|---|---|---|---|---|
| GET | `/` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/:id` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:id/answers` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/answers/:id/helpful` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| DELETE | `/:id` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| DELETE | `/answers/:id` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |

## /api/deals

| الطريقة | المسار | زائر | عميل | فني | شركة | إدارة | ملاحظة |
|---|---|---|---|---|---|---|---|
| GET | `/` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/company` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/:id/cancel` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/:id` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/:id/join` | ⛔ | ✅ | ⛔ | ⛔ | ⛔ |  |
| DELETE | `/:id/join` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |

## /api/company

| الطريقة | المسار | زائر | عميل | فني | شركة | إدارة | ملاحظة |
|---|---|---|---|---|---|---|---|
| GET | `/` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/cr-lookup` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| PATCH | `/` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| PUT | `/hours` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| PUT | `/areas` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/logo` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| DELETE | `/logo` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/offerings` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/offerings` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| PATCH | `/offerings/:id` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/offers` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/offers` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| PATCH | `/offers/:id` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| DELETE | `/offers/:id` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/plans` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/plans` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| PATCH | `/plans/:id` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| DELETE | `/plans/:id` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| DELETE | `/offerings/:id` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/gallery` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/gallery` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/gallery/pair` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| PATCH | `/gallery/:id` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| PUT | `/gallery/order` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| DELETE | `/gallery/:id` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/phone/send-code` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/phone/verify` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/phone/whatsapp-request` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/recheck-cr` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/submit` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| PUT | `/cr` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/documents` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/documents/:id` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| DELETE | `/documents/:id` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/billing` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/billing/checkout` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/billing/coupon` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/billing/bank-transfer` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/billing/bank-transfer/:ref/cancel` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/billing/payments/:ref/verify` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/billing/cancel` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/billing/resume` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/stats` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/replies` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/replies` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| PUT | `/auto-reply` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/performance` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| DELETE | `/replies/:id` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/requests` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/growth` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/qr.svg` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| PUT | `/special-hours` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| DELETE | `/special-hours` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/team/statement` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| PATCH | `/team/:userId/pay` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/team` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/team` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/team/:userId/invite` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| DELETE | `/team/:userId` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/quote-templates` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/quote-templates` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| DELETE | `/quote-templates/:id` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/intro-video` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| DELETE | `/intro-video` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/demand` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/coupons` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/coupons` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| PATCH | `/coupons/:id` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/customers` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/customers/:id` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| PUT | `/customers/:id/note` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/reviews` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/reviews/:id/reply` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/ai/write` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/export/month` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/opportunities` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/campaigns` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/campaigns` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |

## /api/staff

| الطريقة | المسار | زائر | عميل | فني | شركة | إدارة | ملاحظة |
|---|---|---|---|---|---|---|---|
| GET | `/jobs` | ⛔ | ⛔ | ✅ | ⛔ | ⛔ |  |
| GET | `/earnings` | ⛔ | ⛔ | ✅ | ⛔ | ⛔ |  |

## /api/reports

| الطريقة | المسار | زائر | عميل | فني | شركة | إدارة | ملاحظة |
|---|---|---|---|---|---|---|---|
| POST | `/` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |

## /api/market/seller

| الطريقة | المسار | زائر | عميل | فني | شركة | إدارة | ملاحظة |
|---|---|---|---|---|---|---|---|
| GET | `/template.xlsx` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/overview` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/listings` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/listings` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/listings/:id` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| PATCH | `/listings/:id` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/listings/bulk` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/listings/:id/submit` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/listings/:id/pause` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/listings/:id/resume` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| DELETE | `/listings/:id` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/listings/:id/images` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| PUT | `/listings/:id/images/order` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| DELETE | `/listings/:id/images/:imageId` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/listings/:id/documents` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| DELETE | `/listings/:id/documents/:docId` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/payout-account` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| PUT | `/payout-account` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| GET | `/payouts` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |

## /api/market

| الطريقة | المسار | زائر | عميل | فني | شركة | إدارة | ملاحظة |
|---|---|---|---|---|---|---|---|
| GET | `/meta` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/listings` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/listings/:id` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/listings/:id/documents/:docId` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/alerts` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/alerts` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| DELETE | `/alerts/:id` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| GET | `/favorites` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/listings/:id/favorite` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| DELETE | `/listings/:id/favorite` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/listings/:id/inquiries` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/orders` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/orders/:ref` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/orders/:ref/actions` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/orders/:ref/checkout` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/orders/:ref/payments/:pref/verify` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/orders/:ref/dispute` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/disputes/:ref` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/disputes/:ref/notes` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/disputes/:ref/evidence` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/disputes/:ref/entries/:id/file` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/disputes/:ref/withdraw` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/threads` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/unread` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/threads/:id` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/threads/:id/messages` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/threads/:id/messages/:mid/photo` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/listings/:id/messages` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/reports` | ⛔ | ✅ | ✅ | ✅ | ✅ |  |

## /api/market/wanted

| الطريقة | المسار | زائر | عميل | فني | شركة | إدارة | ملاحظة |
|---|---|---|---|---|---|---|---|
| GET | `/` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/mine` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| GET | `/:id` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/` | ⛔ | ◐ | ◐ | ◐ | ◐ | صاحب المورد فقط (يُفحص داخل المعالج) |
| POST | `/:id/close` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |
| POST | `/:id/offers` | ⛔ | ⛔ | ⛔ | ✅ | ⛔ |  |

## /api/admin/market

| الطريقة | المسار | زائر | عميل | فني | شركة | إدارة | ملاحظة |
|---|---|---|---|---|---|---|---|
| GET | `/overview` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/listings` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/listings/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/listings/:id/moderate` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/listings/bulk` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PATCH | `/listings/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/orders` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/orders/:ref` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/orders/:ref/actions` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/payments` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/commissions` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/payouts` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/pay-issues` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/pay-issues/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/service-payouts` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/service-payouts/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/service-payouts/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/payouts/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/payouts/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/payout-accounts` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/payout-accounts/:companyId` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/disputes` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/disputes/:ref` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/disputes/:ref/actions` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/reports` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/reports/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/threads/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/messages/:id/hide` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/flags` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/flags/:id/review` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/sellers/:companyId/suspension` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/buyers/:userId/suspension` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/participants` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/categories` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/categories` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PATCH | `/categories/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| DELETE | `/categories/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/prohibited` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/prohibited` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PATCH | `/prohibited/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| DELETE | `/prohibited/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/settings` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PUT | `/settings` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/audit` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |

## /api/admin

| الطريقة | المسار | زائر | عميل | فني | شركة | إدارة | ملاحظة |
|---|---|---|---|---|---|---|---|
| GET | `/stats` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/integrations` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/integrations/email/test` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/integrations/sms/test` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/integrations/whatsapp/test` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/integrations/whatsapp-link` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/integrations/whatsapp-link` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| DELETE | `/integrations/whatsapp-link` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/integrations/whatsapp-link/test` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/integrations/wathq/test` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/integrations/payments/test` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/companies` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/companies/:id/contact-whatsapp` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/companies/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/companies/:id/status` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/companies/bulk` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/companies/:id/verification` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/companies/:id/recheck-cr` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PATCH | `/companies/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| DELETE | `/companies/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/companies/:id/documents/:docId` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/companies/:id/documents/:docId` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/companies/:id/plan` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| DELETE | `/offerings/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| DELETE | `/gallery/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/plans` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PATCH | `/plans/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/plans` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/subscriptions` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/payments` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/billing/bank` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PUT | `/billing/bank` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/identity` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/identity/:userId/photo` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/identity/:userId` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/funnel` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/insights` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/export/:kind` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/errors` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/errors/:id/resolve` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/errors/resolve-all` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/backups` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/backups/:name/verify` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/storage/retention` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PUT | `/storage/retention` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PUT | `/backups/mirror` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/backups` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/backups/:name/restore` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/billing/growth` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PUT | `/billing/growth` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/billing/plus` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PUT | `/billing/plus` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/billing/service-commission` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PUT | `/billing/service-commission` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/assistants` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/assistants` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PATCH | `/assistants/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/campaign-pages` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/campaign-pages` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PATCH | `/campaign-pages/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/coverage` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/fraud` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/revenue` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/company-coupons` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/customer-coupons` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/customer-coupons` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PATCH | `/customer-coupons/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/coupons` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/coupons` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PATCH | `/coupons/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/payments/:ref/review` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/site` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PUT | `/site/:section` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/site/logo` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| DELETE | `/site/logo` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/users` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/users/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PATCH | `/users/:id/contact` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/users/:id/status` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PATCH | `/users/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| DELETE | `/users/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/reviews` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/reviews/:id/status` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/reviews/bulk` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| DELETE | `/reviews/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/articles` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/articles/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/articles` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PATCH | `/articles/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/articles/:id/cover` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| DELETE | `/articles/:id/cover` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| DELETE | `/articles/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/reports` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/reports/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| DELETE | `/reports/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/requests` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/messages` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/messages/:id/thread` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/messages/:id/reply` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/messages/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| DELETE | `/messages/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/notifications/broadcast` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/notification-types` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/catalog` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/categories` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PATCH | `/categories/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| DELETE | `/categories/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/services` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PATCH | `/services/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| DELETE | `/services/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/services/:id/types` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PATCH | `/types/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| DELETE | `/types/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/cities` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PATCH | `/cities/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| DELETE | `/cities/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| POST | `/cities/:id/areas` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| PATCH | `/areas/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| DELETE | `/areas/:id` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/audit` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/performance` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |
| GET | `/assistant` | ⛔ | ⛔ | ⛔ | ⛔ | ✅ | مع تحقق بخطوتين وصلاحية القسم |

## /api

| الطريقة | المسار | زائر | عميل | فني | شركة | إدارة | ملاحظة |
|---|---|---|---|---|---|---|---|
| GET | `/catalog` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/settings` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/push/key` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/plans` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/track/:token` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/funnel` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/vitals` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/assistant/abilities` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/assistant/photo` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/assistant/voice` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/assistant/topics` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/assistant/search` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/assistant/feedback` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/assistant` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/search` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/calendar/:file` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/campaigns/:slug` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/history/:token` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/offers` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/service-faq` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/price-guide` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/price-guide/areas` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/cities/:slug` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/best/:service/:city` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/companies/:slug/instant-slots` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/companies/:slug/video` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/status` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/companies/:slug` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/companies/:slug/reviews` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/articles` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/articles/:slug` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/companies/:slug/events` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/client-errors` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| POST | `/contact` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/home-proof` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| GET | `/features` | ✅ | ✅ | ✅ | ✅ | ✅ |  |

## /api/payments

| الطريقة | المسار | زائر | عميل | فني | شركة | إدارة | ملاحظة |
|---|---|---|---|---|---|---|---|
| POST | `/moyasar/webhook` | ◐ | ◐ | ◐ | ◐ | ◐ | خادم بوابة الدفع بسر مشترك |
| POST | `/moyasar/callback` | ◐ | ◐ | ◐ | ◐ | ◐ | خادم بوابة الدفع بسر مشترك |

## /uploads

| الطريقة | المسار | زائر | عميل | فني | شركة | إدارة | ملاحظة |
|---|---|---|---|---|---|---|---|
| GET | `/:folder/:file` | ✅ | ✅ | ✅ | ✅ | ✅ |  |
