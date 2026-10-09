import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessagesSquare, Send, ShieldCheck, ArrowRight, ArrowLeft, Flag, Heart, Lock } from 'lucide-react';
import { Button, EmptyState, ErrorAlert, PageLoader, cx } from '../../components/ui.jsx';
import { ListingCard, OrderStatusBadge } from '../../components/market/MarketUI.jsx';
import { ReportModal } from './ListingPage.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { get, post } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { timeAgo, formatDateTime } from '../../lib/format.js';
import { systemMessageText } from '../../lib/market.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

function ThreadList({ threads, activeId }) {
  const { tr, locale } = useI18n();
  if (!threads.length) {
    return (
      <EmptyState
        icon={MessagesSquare}
        title={tr('لا توجد محادثات بعد', 'No conversations yet')}
        description={tr('ابدأ محادثة من صفحة أي إعلان بالضغط على «استفسار من البائع».', 'Start one from any listing with “Ask the seller”.')}
        className="border-0"
      />
    );
  }
  return (
    <ul className="divide-y divide-ink-100">
      {threads.map((t) => (
        <li key={t.id}>
          <Link to={`/market/messages/${t.id}`} className={cx('flex gap-3 p-3 transition hover:bg-slate-50', String(t.id) === String(activeId) && 'bg-brand-50')}>
            {t.listing.image ? <img src={t.listing.image} alt="" className="size-12 shrink-0 rounded-lg object-cover" /> : <span className="size-12 shrink-0 rounded-lg bg-ink-50" />}
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-ink-700">{t.counterpart}</span>
                <span className="shrink-0 text-xs text-slate-500">{timeAgo(t.lastMessageAt, locale)}</span>
              </span>
              <span className="block truncate text-xs text-slate-500">{t.listing.title} · {t.side === 'buyer' ? tr('أنت المشتري', 'You buy') : tr('أنت البائع', 'You sell')}</span>
              <span className="flex items-center justify-between gap-2">
                <span className="truncate text-sm text-slate-600">{t.lastSide === 'system' ? tr('تحديث على الطلب', 'Order update') : t.lastMessage}</span>
                {t.unread > 0 && <span className="shrink-0 rounded-full bg-coral-500 px-1.5 text-xs font-bold text-white">{t.unread}</span>}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ThreadView({ id }) {
  const { tr, locale, isAr } = useI18n();
  const qc = useQueryClient();
  const key = ['market-thread', id];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => get(`/market/threads/${id}`), refetchInterval: 10_000, retry: false });
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState(null);
  const [reportId, setReportId] = useState(null);
  const endRef = useRef(null);
  const count = data?.thread.messages.length;
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
    qc.invalidateQueries({ queryKey: ['market-unread'] });
    qc.invalidateQueries({ queryKey: ['market-threads'] });
  }, [count, qc]);

  if (isLoading) return <PageLoader />;
  if (error) return <div className="p-4"><ErrorAlert error={error} /></div>;
  const t = data.thread;
  const Back = isAr ? ArrowRight : ArrowLeft;

  async function send(e) {
    e.preventDefault();
    if (!body.trim()) return;
    setSending(true);
    setSendError(null);
    try {
      const res = await post(`/market/threads/${id}/messages`, { body });
      qc.setQueryData(key, { thread: { ...t, messages: [...t.messages, res.message] } });
      setBody('');
    } catch (err) {
      setSendError(err);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex h-full min-h-[60vh] flex-col">
      <div className="flex items-center gap-3 border-b border-ink-100 p-3">
        <Link to="/market/messages" className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label={tr('رجوع', 'Back')}><Back className="size-5" /></Link>
        {t.listing.image ? <img src={t.listing.image} alt="" className="size-11 rounded-lg object-cover" /> : null}
        <div className="min-w-0 flex-1">
          <Link to={`/market/l/${t.listing.id}`} className="block truncate font-bold text-ink-700 hover:text-brand-700">{t.listing.title}</Link>
          <p className="truncate text-sm text-slate-500">{t.side === 'buyer' ? t.seller.name : t.buyer.name}</p>
        </div>
      </div>
      {t.orders.length > 0 && (
        <div className="flex gap-2 overflow-x-auto border-b border-ink-100 px-3 py-2">
          {t.orders.map((o) => (
            <Link key={o.ref} to={`/market/orders/${o.ref}`} className="flex shrink-0 items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1 text-sm hover:bg-slate-100">
              <span className="ltr font-mono text-xs">{o.ref}</span> <OrderStatusBadge status={o.status} />
            </Link>
          ))}
        </div>
      )}
      <div className="flex-1 space-y-2 overflow-y-auto bg-canvas p-3" style={{ maxHeight: '60vh' }}>
        <p className="mx-auto flex max-w-md items-start gap-2 rounded-xl bg-white p-2.5 text-xs text-slate-600 ring-1 ring-ink-100">
          <ShieldCheck className="size-4 shrink-0 text-brand-600" />
          {t.unlocked
            ? tr('اكتملت صفقة في هذه المحادثة، ويمكن الآن تبادل بيانات التواصل.', 'A deal in this conversation completed; contact details can now be shared.')
            : tr('للحماية: أرقام الجوال والبريد والروابط وحسابات التواصل تُمنع حتى تكتمل الصفقة. كل ما يُتفق عليه هنا موثّق.', 'For your protection, phone numbers, emails, links and social handles are blocked until the deal completes. Everything agreed here is on record.')}
        </p>
        {t.messages.map((m) =>
          m.side === 'system' ? (
            <p key={m.id} className="mx-auto w-fit rounded-full bg-ink-100 px-3 py-1 text-center text-xs font-semibold text-ink-700">
              {systemMessageText(m.body, m.orderRef, tr)}
            </p>
          ) : (
            <div key={m.id} className={cx('flex', m.mine ? 'justify-end' : 'justify-start')}>
              <div className={cx('group max-w-[80%] rounded-2xl px-3.5 py-2 text-[15px] shadow-sm', m.mine ? 'bg-brand-600 text-white' : 'bg-white text-slate-800 ring-1 ring-ink-100')}>
                {m.hidden ? <span className="italic opacity-70">{tr('أخفت الإدارة هذه الرسالة', 'Hidden by the admin')}</span> : <span className="whitespace-pre-line break-words">{m.body}</span>}
                <span className={cx('mt-0.5 flex items-center gap-2 text-[11px]', m.mine ? 'text-white/70' : 'text-slate-400')}>
                  {formatDateTime(m.createdAt, locale)}
                  {!m.mine && !m.hidden && t.side !== 'admin' && (
                    <button type="button" onClick={() => setReportId(m.id)} className="opacity-0 transition group-hover:opacity-100 focus:opacity-100" aria-label={tr('الإبلاغ عن الرسالة', 'Report message')}>
                      <Flag className="size-3" />
                    </button>
                  )}
                </span>
              </div>
            </div>
          )
        )}
        <div ref={endRef} />
      </div>
      {t.side !== 'admin' && (
        <form onSubmit={send} className="border-t border-ink-100 p-3">
          {sendError && (
            <p className={cx('mb-2 flex items-start gap-2 rounded-lg p-2.5 text-sm', sendError.code === 'contact_info_blocked' ? 'bg-amber-50 text-amber-900' : 'bg-red-50 text-red-700')} role="alert">
              {sendError.code === 'contact_info_blocked' && <Lock className="mt-0.5 size-4 shrink-0" />}
              {errorMessage(sendError, locale)}
            </p>
          )}
          <div className="flex items-end gap-2">
            <label className="sr-only" htmlFor="msg-body">{tr('رسالتك', 'Your message')}</label>
            <textarea
              id="msg-body"
              rows={2}
              maxLength={2000}
              className="input min-h-11 flex-1 resize-none"
              placeholder={tr('اكتب رسالتك...', 'Write a message...')}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) send(e);
              }}
            />
            <Button type="submit" size="icon" loading={sending} disabled={!body.trim()} aria-label={tr('إرسال', 'Send')}><Send className="size-4.5 rtl:-scale-x-100" /></Button>
          </div>
        </form>
      )}
      <ReportModal open={!!reportId} onClose={() => setReportId(null)} target={{ targetType: 'message', messageId: reportId }} />
    </div>
  );
}

export function MarketMessages() {
  const { id } = useParams();
  const { tr } = useI18n();
  usePageTitle(tr('رسائل السوق', 'Market messages'));
  const { data, isLoading, error } = useQuery({ queryKey: ['market-threads'], queryFn: () => get('/market/threads'), refetchInterval: 20_000 });
  return (
    <div className="container-page py-6 sm:py-8">
      <h1 className={cx('mb-4 text-2xl sm:text-3xl', id && 'hidden lg:block')}>{tr('الرسائل', 'Messages')}</h1>
      <ErrorAlert error={error} />
      <div className="card grid overflow-hidden lg:grid-cols-[340px_1fr]">
        <div className={cx('max-h-[75vh] overflow-y-auto border-ink-100 lg:border-e', id && 'hidden lg:block')}>
          {isLoading ? <PageLoader /> : <ThreadList threads={data?.threads || []} activeId={id} />}
        </div>
        <div className={cx('min-w-0', !id && 'hidden lg:block')}>
          {id ? (
            <ThreadView key={id} id={id} />
          ) : (
            <div className="flex h-full min-h-[50vh] items-center justify-center p-6 text-center text-slate-500">
              <p className="flex flex-col items-center gap-2"><MessagesSquare className="size-10 text-ink-200" /> {tr('اختر محادثة لعرضها', 'Choose a conversation')}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function MarketSaved() {
  const { tr } = useI18n();
  usePageTitle(tr('الإعلانات المحفوظة', 'Saved listings'));
  const { data, isLoading, error } = useQuery({ queryKey: ['market-favorites'], queryFn: () => get('/market/favorites') });
  return (
    <div className="container-page py-8">
      <h1 className="text-2xl sm:text-3xl">{tr('الإعلانات المحفوظة', 'Saved listings')}</h1>
      <ErrorAlert error={error} className="mt-4" />
      <div className="mt-5">
        {isLoading ? <PageLoader /> : data?.listings.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{data.listings.map((l) => <ListingCard key={l.id} listing={l} />)}</div>
        ) : (
          <EmptyState icon={Heart} title={tr('لا توجد إعلانات محفوظة', 'No saved listings')} description={tr('اضغط على القلب في أي إعلان لحفظه هنا.', 'Tap the heart on any listing to save it here.')} action={<Button variant="secondary" to="/market/search">{tr('تصفح المواد', 'Browse materials')}</Button>} />
        )}
      </div>
    </div>
  );
}

export { ThreadView };
