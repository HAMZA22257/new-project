import { CalendarPlus } from 'lucide-react';
import { Button } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useToast } from '../lib/toast.jsx';
import { get } from '../lib/api.js';

/** "أضف مواعيدي لتقويم الجوال": رابط سري يتحدث لحاله (صاحب الشركة: كل المواعيد، الفني: مواعيده) */
export default function CalendarFeedButton() {
  const { tr } = useI18n();
  const toast = useToast();
  async function copy() {
    try {
      const { url } = await get('/me/calendar-feed');
      await navigator.clipboard.writeText(url);
      toast.success(tr('نسخنا رابط التقويم ✓ في قوقل: «إضافة تقويم ← من رابط URL». في الآيفون: الإعدادات ← التقويم ← الحسابات ← إضافة حساب ← تقويم مشترك.', 'Calendar link copied ✓ Google Calendar: Add calendar → From URL. iPhone: Settings → Calendar → Accounts → Subscribed calendar.'));
    } catch {
      toast.error(tr('ما قدرنا ننسخ الرابط — جرّب مرة ثانية', 'Could not copy the link — try again'));
    }
  }
  return (
    <Button variant="secondary" size="sm" onClick={copy}>
      <CalendarPlus className="size-4" /> {tr('أضفها لتقويم جوالي', 'Add to my phone calendar')}
    </Button>
  );
}
