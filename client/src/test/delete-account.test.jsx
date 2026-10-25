// شاشة حذف الحساب: الزر مقفل لين يكتب "احذف"، كلمة المرور اختيارية (اللي سجّل بجوجل)، والإدارة ما تشوفها
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '../lib/i18n.jsx';
import { ToastProvider } from '../lib/toast.jsx';
import { ApiError, del } from '../lib/api.js';
import DeleteAccount from '../components/DeleteAccount.jsx';

const auth = { user: { role: 'customer' }, logout: vi.fn(() => Promise.resolve()) };
vi.mock('../lib/auth.jsx', () => ({ useAuth: () => auth }));
vi.mock('../lib/api.js', async (orig) => ({ ...(await orig()), del: vi.fn() }));

// النافذة تحط المؤشر في أول خانة بعد لحظة — ننتظرها قبل الكتابة (وإلا على جهاز بطيء الحروف تروح للخانة الغلط)
async function openDialog() {
  await userEvent.click(screen.getByRole('button', { name: /احذف حسابي/ }));
  await waitFor(() => expect(screen.getByLabelText('كلمة المرور')).toHaveFocus());
}

const renderIt = () =>
  render(
    <MemoryRouter>
      <I18nProvider>
        <ToastProvider>
          <DeleteAccount />
        </ToastProvider>
      </I18nProvider>
    </MemoryRouter>
  );

describe('delete account', () => {
  beforeEach(() => {
    vi.mocked(del).mockReset().mockResolvedValue(null);
    auth.user = { role: 'customer' };
    auth.logout.mockClear();
  });

  it('stays locked until the word is typed, then deletes with the password', async () => {
    renderIt();
    await openDialog();
    const go = screen.getByRole('button', { name: 'احذف نهائيًا' });
    expect(go).toBeDisabled();
    await userEvent.type(screen.getByLabelText('كلمة المرور'), 'Strong#Pass2026');
    await userEvent.type(screen.getByLabelText(/للتأكيد/), 'احذف');
    expect(go).toBeEnabled();
    await userEvent.click(go);
    await waitFor(() => expect(del).toHaveBeenCalledWith('/me', { password: 'Strong#Pass2026' }));
    expect(auth.logout).toHaveBeenCalled();
  });

  it('works without a password (Google sign-up gets a code instead)', async () => {
    renderIt();
    await openDialog();
    await userEvent.type(screen.getByLabelText(/للتأكيد/), 'احذف');
    await userEvent.click(screen.getByRole('button', { name: 'احذف نهائيًا' }));
    await waitFor(() => expect(del).toHaveBeenCalledWith('/me', {}));
  });

  it('shows the reason when deletion is blocked', async () => {
    const err = new ApiError(409, 'has_open_requests');
    vi.mocked(del).mockRejectedValue(err);
    renderIt();
    await openDialog();
    await userEvent.type(screen.getByLabelText(/للتأكيد/), 'احذف');
    await userEvent.click(screen.getByRole('button', { name: 'احذف نهائيًا' }));
    expect(await screen.findByText(/طلبات أو طلبيات شغالة/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(auth.logout).not.toHaveBeenCalled();
  });

  it('is hidden for the admin', () => {
    auth.user = { role: 'admin' };
    renderIt();
    expect(screen.queryByRole('button', { name: /احذف حسابي/ })).not.toBeInTheDocument();
  });
});
