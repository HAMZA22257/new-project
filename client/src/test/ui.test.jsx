// اختبارات الواجهة لأهم الأجزاء الجديدة: قوائم الاختيار، الميزانية، البحث، المقارنة، وتقسيم الصفحات القانونية
import { describe, expect, it, vi } from 'vitest';
import { render, screen, renderHook, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { useState } from 'react';
import { I18nProvider } from '../lib/i18n.jsx';
import { Picker, BudgetPicker } from '../components/Picker.jsx';
import { useCompare, COMPARE_MAX } from '../lib/compare.js';
import { splitSections } from '../pages/Static.jsx';

// كتالوج ثابت للاختبار (مدينتين، وأحياء للرياض، وخدمتين)
vi.mock('../lib/catalog.js', async (orig) => {
  const real = await orig();
  const cities = [
    { id: 1, slug: 'riyadh', nameAr: 'الرياض', nameEn: 'Riyadh', lat: 24.7, lng: 46.7, areas: [{ id: 11, slug: 'olaya', nameAr: 'العليا', nameEn: 'Olaya' }, { id: 12, slug: 'malqa', nameAr: 'الملقا', nameEn: 'Malqa' }] },
    { id: 2, slug: 'jeddah', nameAr: 'جدة', nameEn: 'Jeddah', lat: 21.5, lng: 39.2, areas: [] },
  ];
  const category = { nameAr: 'صيانة', nameEn: 'Maintenance' };
  const services = [
    { id: 5, slug: 'ac', nameAr: 'تكييف', nameEn: 'AC', icon: 'snowflake', category },
    { id: 6, slug: 'plumbing', nameAr: 'سباكة', nameEn: 'Plumbing', icon: 'droplet', category },
  ];
  return {
    ...real,
    useCatalog: () => ({
      cities,
      services,
      cityBySlug: (s) => cities.find((c) => c.slug === s),
      serviceBySlug: (s) => services.find((x) => x.slug === s),
      cityById: (id) => cities.find((c) => c.id === id),
    }),
  };
});

const wrap = (ui) => render(<I18nProvider>{ui}</I18nProvider>);

function CityPicker() {
  const [v, setV] = useState('');
  return (
    <>
      <Picker label="المدينة" value={v} onChange={setV} allLabel="كل المدن" searchable options={[{ value: 'riyadh', label: 'الرياض' }, { value: 'jeddah', label: 'جدة' }, { value: 'dammam', label: 'الدمام' }]} />
      <output data-testid="value">{v}</output>
    </>
  );
}

describe('Picker (بدل قائمة المتصفح)', () => {
  it('opens a rounded list, filters by typing, and picks with the keyboard', async () => {
    const user = userEvent.setup();
    wrap(<CityPicker />);
    const trigger = screen.getByRole('button', { name: /المدينة/ });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('option')).toHaveLength(4); // كل المدن + 3

    await user.type(screen.getByPlaceholderText('اكتب للبحث...'), 'جد');
    const options = screen.getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['كل المدن', 'جدة']);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(screen.getByTestId('value')).toHaveTextContent('jeddah');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveTextContent('جدة');
  });

  it('closes on Escape without changing the value', async () => {
    const user = userEvent.setup();
    wrap(<CityPicker />);
    await user.click(screen.getByRole('button', { name: /المدينة/ }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByTestId('value')).toHaveTextContent('');
  });
});

describe('BudgetPicker', () => {
  function Budget() {
    const [v, setV] = useState('');
    return (
      <>
        <BudgetPicker label="الميزانية" value={v} onChange={setV} />
        <output data-testid="budget">{v}</output>
      </>
    );
  }
  it('sets a preset with one tap, or a typed amount', async () => {
    const user = userEvent.setup();
    wrap(<Budget />);
    await user.click(screen.getByRole('button', { name: /الميزانية/ }));
    await user.click(screen.getByRole('button', { name: /حتى ٥٠٠|حتى 500/ }));
    expect(screen.getByTestId('budget')).toHaveTextContent('500');

    await user.click(screen.getByRole('button', { name: /الميزانية/ }));
    const input = screen.getByPlaceholderText('أو اكتب مبلغ');
    await user.clear(input);
    await user.type(input, '750');
    await user.click(screen.getByRole('button', { name: 'تم' }));
    expect(screen.getByTestId('budget')).toHaveTextContent('750');
  });
});

describe('SearchBox', () => {
  function Where() {
    const loc = useLocation();
    return <output data-testid="url">{loc.pathname + loc.search}</output>;
  }
  it('searches with the picked city, district and budget', async () => {
    const { default: SearchBox } = await import('../components/SearchBox.jsx');
    const user = userEvent.setup();
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route path="/" element={<SearchBox />} />
            <Route path="/search" element={<Where />} />
          </Routes>
        </MemoryRouter>
      </I18nProvider>
    );
    // الحي مقفول لين تختار مدينة
    expect(screen.getByRole('button', { name: /^الحي:/ })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /^المدينة:/ }));
    await user.click(within(screen.getByRole('listbox')).getByRole('button', { name: /الرياض/ }));
    await user.click(screen.getByRole('button', { name: /^الحي:/ }));
    await user.click(within(screen.getByRole('listbox')).getByRole('button', { name: /الملقا/ }));
    await user.click(screen.getByRole('button', { name: /^الميزانية:/ }));
    await user.click(screen.getByRole('button', { name: /حتى ٣٠٠|حتى 300/ }));
    await user.type(screen.getByRole('combobox'), 'تكييف');
    await user.click(screen.getByRole('button', { name: /دوّر$/ }));
    const url = screen.getByTestId('url').textContent;
    expect(url).toMatch(/^\/search\?/);
    const q = new URLSearchParams(url.split('?')[1]);
    expect(q.get('service')).toBe('ac');
    expect(q.get('city')).toBe('riyadh');
    expect(q.get('area')).toBe('malqa');
    expect(q.get('priceMax')).toBe('300');
  });
});

describe('compare companies', () => {
  it(`keeps up to ${COMPARE_MAX} companies and toggles them`, () => {
    const { result } = renderHook(() => useCompare());
    const co = (n) => ({ slug: `c${n}`, name: `شركة ${n}` });
    act(() => {
      result.current.toggle(co(1));
      result.current.toggle(co(2));
      result.current.toggle(co(3));
    });
    expect(result.current.items).toHaveLength(3);
    let added;
    act(() => {
      added = result.current.toggle(co(4));
    });
    expect(added).toBe(false);
    act(() => result.current.toggle(co(2)));
    expect(result.current.items.map((c) => c.slug)).toEqual(['c1', 'c3']);
    expect(result.current.has('c3')).toBe(true);
    act(() => result.current.clear());
    expect(result.current.items).toHaveLength(0);
  });
});

describe('legal pages', () => {
  it('splits free text written by the owner into titled sections for the contents list', () => {
    const text = 'طبيعة الخدمة\nفزعة منصة وسيطة بين العميل والشركة.\n\n2. الحسابات\nأنت مسؤول عن كلمة مرورك.\n\nفقرة عادية بدون عنوان.';
    expect(splitSections(text)).toEqual([
      ['طبيعة الخدمة', 'فزعة منصة وسيطة بين العميل والشركة.'],
      ['الحسابات', 'أنت مسؤول عن كلمة مرورك.'],
      ['', 'فقرة عادية بدون عنوان.'],
    ]);
  });
});

describe('bulk listings (Excel / CSV)', () => {
  it('reads Arabic CSV rows, maps names to ids, and flags bad rows', async () => {
    const { parseCsv, mapRows } = await import('../pages/market/BulkListings.jsx');
    const csv = '﻿العنوان,التصنيف,الوحدة,الكمية,أقل كمية للطلب,سعر الوحدة,المدينة,توصيل\n"حديد تسليح، فائض",حديد وصلب,طن,15,2,2600,الرياض,نعم\nغلط,غير موجود,وحدة,0,,0,مكان,\n';
    const rows = parseCsv(csv);
    expect(rows).toHaveLength(3);
    expect(rows[1][0]).toBe('حديد تسليح، فائض');
    const mapped = mapRows(rows, {
      categories: [{ id: 1, nameAr: 'معادن', nameEn: 'Metals', children: [{ id: 7, nameAr: 'حديد وصلب', nameEn: 'Steel', children: [] }] }],
      cities: [{ id: 3, nameAr: 'الرياض', nameEn: 'Riyadh' }],
    });
    expect(mapped[0].errors).toEqual([]);
    expect(mapped[0].body).toMatchObject({ categoryId: 7, cityId: 3, unit: 'ton', quantity: 15, minOrderQty: 2, unitPrice: 2600, deliveryAvailable: true });
    expect(mapped[1].errors.length).toBeGreaterThan(2);
  });
});
