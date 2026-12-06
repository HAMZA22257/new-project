// اختبارات الواجهة للجولة 8: المحادثة داخل الطلب (نص وصورة)، البحث بالصوت، توزيع صور الإعلانات،
// قالب Excel بهوية فزعة، والصور المتجاوبة
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '../lib/i18n.jsx';
import { ToastProvider } from '../lib/toast.jsx';
import { get, post, upload } from '../lib/api.js';
import { RequestChat } from '../components/RequestChat.jsx';
import { understandSpeech } from '../lib/voice.js';
import { matchPhoto } from '../pages/market/BulkPhotos.jsx';
import { mapRows } from '../pages/market/BulkListings.jsx';
import { srcSet } from '../lib/images.js';

vi.mock('../lib/api.js', async (orig) => ({ ...(await orig()), get: vi.fn(), post: vi.fn(), upload: vi.fn() }));

// المحادثة ما تنفتح إلا بعد الموافقة على شروطها (تتسجل في الخادم)
const agree = async () => {
  await userEvent.click(await screen.findByRole('button', { name: 'قرأت وأوافق، ابدأ المحادثة' }));
  expect(post).toHaveBeenCalledWith('/me/chat-terms', { chat: 'request', id: expect.any(String) });
  vi.mocked(post).mockClear();
};

function renderChat(props) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider>
        <ToastProvider>
          <MemoryRouter><RequestChat {...props} /></MemoryRouter>
        </ToastProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}

describe('chat inside a request', () => {
  beforeEach(() => {
    vi.mocked(get).mockReset();
    vi.mocked(post).mockReset().mockResolvedValue({});
    vi.mocked(upload).mockReset().mockResolvedValue({});
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    URL.revokeObjectURL = vi.fn();
    // المتصفح المحاكى ما فيه scrollTo (المحادثة تنزل لآخر رسالة)
    Element.prototype.scrollTo = vi.fn();
  });

  it('shows the messages and sends a text message', async () => {
    vi.mocked(get).mockResolvedValue({ canSend: true, messages: [{ id: 1, mine: false, body: 'هلا، متى يناسبك نجي؟', createdAt: new Date().toISOString() }] });
    renderChat({ r: { ref: 'R100', company: { name: 'مؤسسة البرودة' } }, side: 'customer' });
    expect(await screen.findByText('هلا، متى يناسبك نجي؟')).toBeInTheDocument();
    await agree();
    const box = screen.getByPlaceholderText('اكتب رسالتك…');
    await userEvent.type(box, 'بكرة العصر');
    await userEvent.click(screen.getByRole('button', { name: 'أرسل' }));
    expect(post).toHaveBeenCalledWith('/requests/R100/messages', { body: 'بكرة العصر' });
    await waitFor(() => expect(box).toHaveValue(''));
  });

  it('attaches a photo and sends it as a form', async () => {
    vi.mocked(get).mockResolvedValue({ canSend: true, messages: [] });
    const { container } = renderChat({ r: { ref: 'R200', company: { name: 'شركة' } }, side: 'customer' });
    expect(screen.getByText('ما فيه رسايل للحين. اكتب أول رسالة تحت')).toBeInTheDocument();
    await agree();
    await screen.findByPlaceholderText('اكتب رسالتك…');
    const file = new File(['x'], 'leak.jpg', { type: 'image/jpeg' });
    await userEvent.upload(container.querySelector('input[type="file"]'), file);
    expect(screen.getByAltText('الصورة اللي بترسلها')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'أرسل' }));
    expect(upload).toHaveBeenCalledTimes(1);
    const [path, form] = vi.mocked(upload).mock.calls[0];
    expect(path).toBe('/requests/R200/messages');
    expect(form.get('photo').name).toBe('leak.jpg');
    expect(post).not.toHaveBeenCalled();
  });

  it('hides the message box when the chat is closed', async () => {
    vi.mocked(get).mockResolvedValue({ canSend: false, messages: [{ id: 1, mine: true, body: 'شكرًا', createdAt: new Date().toISOString() }] });
    renderChat({ r: { ref: 'R300', company: { name: 'شركة' } }, side: 'customer' });
    await screen.findByText('شكرًا');
    expect(screen.queryByPlaceholderText('اكتب رسالتك…')).not.toBeInTheDocument();
  });
});

describe('voice search', () => {
  const services = [
    { id: 1, slug: 'plumbing', nameAr: 'سباكة', nameEn: 'Plumbing' },
    { id: 2, slug: 'ac', nameAr: 'تكييف', nameEn: 'Air conditioning' },
    { id: 3, slug: 'electric', nameAr: 'كهرباء', nameEn: 'Electrical' },
  ];
  const cities = [
    { id: 1, nameAr: 'الرياض', nameEn: 'Riyadh' },
    { id: 2, nameAr: 'جدة', nameEn: 'Jeddah' },
  ];
  it('understands a spoken sentence: service + city, without the filler words', () => {
    const r = understandSpeech('أبي سباك في الرياض لو سمحت', { services, cities });
    expect(r.service?.slug).toBe('plumbing');
    expect(r.city?.nameEn).toBe('Riyadh');
    expect(r.text).toBe('سباك');
  });
  it('finds the city even when the word is joined (بجدة)', () => {
    const r = understandSpeech('احتاج فني تكييف بجدة', { services, cities });
    expect(r.service?.slug).toBe('ac');
    expect(r.city?.nameEn).toBe('Jeddah');
  });
  it('picks nothing when it is not sure', () => {
    expect(understandSpeech('مرحبا كيف الحال', { services, cities }).service).toBeNull();
  });
});

describe('bulk photos: each photo goes to the right listing', () => {
  const listings = [
    { id: 125, title: 'حديد تسليح فائض 16 ملم' },
    { id: 7, title: 'بلاط سيراميك أرضيات' },
  ];
  it('matches by listing number in the file name', () => {
    expect(matchPhoto('125.jpg', listings)?.id).toBe(125);
    expect(matchPhoto('125-2.JPG', listings)?.id).toBe(125);
    expect(matchPhoto('7_3.png', listings)?.id).toBe(7);
  });
  it('matches by words from the title, and refuses a guess', () => {
    expect(matchPhoto('حديد تسليح 1.jpg', listings)?.id).toBe(125);
    expect(matchPhoto('بلاط-سيراميك.webp', listings)?.id).toBe(7);
    expect(matchPhoto('IMG_2034.jpg', listings)).toBeNull();
    expect(matchPhoto('999.jpg', listings)).toBeNull();
  });
});

describe('branded Excel template', () => {
  it('skips the title band, the yellow example row and empty rows', () => {
    const rows = [
      ['قالب إعلانات فزعة ⚡ — املأ صف لكل إعلان'],
      [],
      ['العنوان *', 'التصنيف *', 'الوحدة *', 'الكمية *', 'سعر الوحدة *', 'المدينة *'],
      ['مثال: حديد تسليح', 'حديد وصلب', 'طن', '10', '2500', 'الرياض'],
      ['حديد تسليح فائض', 'حديد وصلب', 'طن', '12', '2600', 'الرياض'],
      ['', '', '', '', '', ''],
    ];
    const mapped = mapRows(rows, {
      categories: [{ id: 1, nameAr: 'معادن', nameEn: 'Metals', children: [{ id: 7, nameAr: 'حديد وصلب', nameEn: 'Steel', children: [] }] }],
      cities: [{ id: 3, nameAr: 'الرياض', nameEn: 'Riyadh' }],
    });
    expect(mapped).toHaveLength(1);
    expect(mapped[0].row).toBe(5);
    expect(mapped[0].errors).toEqual([]);
    expect(mapped[0].body).toMatchObject({ title: 'حديد تسليح فائض', categoryId: 7, cityId: 3, unit: 'ton', quantity: 12, unitPrice: 2600 });
  });
  it('reports rows over the limit instead of dropping them silently', () => {
    const rows = [['العنوان *', 'التصنيف *', 'الوحدة *', 'الكمية *', 'سعر الوحدة *', 'المدينة *']];
    for (let i = 0; i < 60; i++) rows.push([`حديد تسليح ${i}`, 'حديد وصلب', 'طن', '1٫5', '2,600', 'الرياض']);
    const mapped = mapRows(rows, {
      categories: [{ id: 1, nameAr: 'معادن', nameEn: 'Metals', children: [{ id: 7, nameAr: 'حديد وصلب', nameEn: 'Steel', children: [] }] }],
      cities: [{ id: 3, nameAr: 'الرياض', nameEn: 'Riyadh' }],
    });
    expect(mapped).toHaveLength(50);
    expect(mapped.dropped).toBe(10);
    expect(mapped[0].body).toMatchObject({ quantity: 1.5, unitPrice: 2600 });
  });
});

describe('responsive images', () => {
  it('offers the small copy to phones and the full one to big screens', () => {
    expect(srcSet({ url: '/u/a.webp', thumb: '/u/a-t.webp', width: 1600, height: 1200 })).toBe('/u/a-t.webp 640w, /u/a.webp 1600w');
    expect(srcSet({ url: '/u/b.webp', thumb: '/u/b-t.webp', width: 1200, height: 1600 })).toBe('/u/b-t.webp 480w, /u/b.webp 1200w');
  });
  it('skips srcset when there is nothing to choose', () => {
    expect(srcSet({ url: '/u/c.webp', thumb: '/u/c-t.webp', width: 500, height: 400 })).toBeUndefined();
    expect(srcSet({ url: '/u/d.webp' })).toBeUndefined();
  });
});
