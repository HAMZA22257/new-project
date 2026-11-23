// الشريط السفلي في الجوال: أزراره تتغير حسب نوع الحساب، ويختفي من الصفحات اللي لها أزرار ثابتة تحت
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import BottomNav from '../components/BottomNav.jsx';

vi.mock('../lib/auth.jsx', () => ({ useAuth: vi.fn() }));

function show(user, path = '/') {
  vi.mocked(useAuth).mockReturnValue({ user });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <BottomNav />
      </I18nProvider>
    </MemoryRouter>
  );
}
const labels = () => screen.getAllByRole('link').map((a) => a.getAttribute('href'));

describe('phone bottom bar', () => {
  afterEach(() => delete document.documentElement.dataset.bottomNav);

  it('shows the right links for each kind of account', () => {
    const cases = [
      [null, ['/', '/services', '/search', '/now', '/login']],
      // العميل: قسمين بس — الخدمات والشركات، وطلباته وحسابه (بدون أي شي يخص الشركات)
      [{ role: 'customer' }, ['/', '/services', '/search', '/account/requests', '/account']],
      [{ role: 'company' }, ['/company', '/company/requests', '/company/calendar', '/account/notifications', '/account/profile']],
      [{ role: 'staff' }, ['/team', '/account/notifications', '/account/profile']],
    ];
    for (const [user, want] of cases) {
      const { unmount } = show(user);
      expect(labels()).toEqual(want);
      unmount();
    }
  });

  it('caps the unread badge at 99+', () => {
    show({ role: 'customer', unreadNotifications: 150 });
    expect(screen.getByText('99+')).toBeTruthy();
  });

  it('hides on pages with their own bottom buttons and for admins', () => {
    for (const [user, path] of [[null, '/companies/abc'], [{ role: 'customer' }, '/account/requests/SL-1'], [{ role: 'admin' }, '/']]) {
      const { container, unmount } = show(user, path);
      expect(container.querySelector('nav')).toBeNull();
      expect(document.documentElement.dataset.bottomNav).toBeUndefined();
      unmount();
    }
  });

  it('tells the floating buttons to lift above it', () => {
    show(null);
    expect(document.documentElement.dataset.bottomNav).toBe('1');
  });
});
