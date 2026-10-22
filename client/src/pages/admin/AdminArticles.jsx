import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Eye, ImagePlus, PenLine, Plus, Trash2 } from 'lucide-react';
import { ArticleBody } from '../Tips.jsx';
import { Badge, Button, ConfirmModal, EmptyState, ErrorAlert, PageLoader, Pagination, Segmented, SelectField, TextArea, TextField, useForm } from '../../components/ui.jsx';
import NotFound from '../NotFound.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { del, get, patch, post, upload } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { formatDate } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

export function AdminArticles() {
  const { tr, L, locale } = useI18n();
  usePageTitle(tr('نصائح فزعة', 'Fazaa tips'));
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-articles', page], queryFn: () => get(`/admin/articles?page=${page}`) });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-slate-600">{tr('مقالات قصيرة تطلع في صفحة "نصائح فزعة" وفي الرئيسية، وتجيب زيارات من جوجل.', 'Short articles shown on the tips page and home page — they also bring visits from Google.')}</p>
        <Button to="/admin/articles/new"><Plus className="size-4" /> {tr('مقال جديد', 'New article')}</Button>
      </div>
      <ErrorAlert error={error} />
      {isLoading ? (
        <PageLoader />
      ) : data?.articles.length ? (
        <>
          <ul className="card divide-y divide-slate-100 overflow-hidden">
            {data.articles.map((a) => (
              <li key={a.id}>
                <Link to={`/admin/articles/${a.id}`} className="flex items-center gap-4 px-4 py-3.5 transition hover:bg-slate-50 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{L(a, 'title')}</p>
                    <p className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-slate-500">
                      <bdi className="font-mono">/tips/{a.slug}</bdi>
                      {a.service && <span>{L(a.service)}</span>}
                      {a.publishedAt && <span>{formatDate(a.publishedAt, locale)}</span>}
                    </p>
                  </div>
                  <Badge tone={a.status === 'published' ? 'green' : 'slate'}>{a.status === 'published' ? tr('منشور', 'Published') : tr('مسودة', 'Draft')}</Badge>
                  <PenLine className="size-4 text-slate-400" />
                </Link>
              </li>
            ))}
          </ul>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      ) : (
        <EmptyState icon={BookOpen} title={tr('ما فيه مقالات', 'No articles')} action={<Button to="/admin/articles/new">{tr('اكتب أول مقال', 'Write the first one')}</Button>} />
      )}
    </div>
  );
}

const EMPTY = { titleAr: '', titleEn: '', excerptAr: '', excerptEn: '', bodyAr: '', bodyEn: '', serviceId: '', slug: '', status: 'draft' };

function toForm(a) {
  return {
    titleAr: a.titleAr,
    titleEn: a.titleEn || '',
    excerptAr: a.excerptAr || '',
    excerptEn: a.excerptEn || '',
    bodyAr: a.bodyAr,
    bodyEn: a.bodyEn || '',
    serviceId: a.serviceId ? String(a.serviceId) : '',
    slug: a.slug,
    status: a.status,
  };
}

export function AdminArticle() {
  const { id } = useParams();
  const isNew = id === 'new';
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-article', id], queryFn: () => get(`/admin/articles/${id}`), enabled: !isNew });
  if (!isNew && isLoading) return <PageLoader />;
  if (!isNew && (error?.status === 404 || !data)) return error?.status === 404 ? <NotFound /> : <ErrorAlert error={error} />;
  return <ArticleEditor key={id} article={isNew ? null : data.article} />;
}

function ArticleEditor({ article }) {
  const { tr, L, locale } = useI18n();
  const { categories } = useCatalog();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  usePageTitle(article ? tr('تعديل مقال', 'Edit article') : tr('مقال جديد', 'New article'));
  const f = useForm(article ? toForm(article) : EMPTY);
  const [preview, setPreview] = useState(false);
  const [cover, setCover] = useState(article?.cover || null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileRef = useRef(null);
  const v = f.values;

  async function save(e) {
    e.preventDefault();
    const res = await f.submit((vals) => {
      const body = { ...vals, serviceId: vals.serviceId ? Number(vals.serviceId) : null };
      return article ? patch(`/admin/articles/${article.id}`, body) : post('/admin/articles', body);
    });
    if (!res?.article) return;
    qc.invalidateQueries({ queryKey: ['admin-articles'] });
    qc.invalidateQueries({ queryKey: ['articles'] });
    qc.setQueryData(['admin-article', String(res.article.id)], { article: res.article });
    toast.success(res.article.status === 'published' ? tr('انحفظ المقال ونشرناه', 'Saved and published') : tr('انحفظت المسودة', 'Draft saved'));
    if (!article) navigate(`/admin/articles/${res.article.id}`, { replace: true });
    else f.setValues(toForm(res.article));
  }

  async function uploadCover(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const form = new FormData();
    form.append('cover', file);
    setCoverBusy(true);
    try {
      const res = await upload(`/admin/articles/${article.id}/cover`, form);
      setCover(res.cover);
      toast.success(tr('انرفعت صورة الغلاف', 'Cover uploaded'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setCoverBusy(false);
    }
  }

  async function removeCover() {
    setCoverBusy(true);
    try {
      await del(`/admin/articles/${article.id}/cover`);
      setCover(null);
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setCoverBusy(false);
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await del(`/admin/articles/${article.id}`);
      qc.invalidateQueries({ queryKey: ['admin-articles'] });
      qc.invalidateQueries({ queryKey: ['articles'] });
      toast.success(tr('انحذف المقال', 'Article deleted'));
      navigate('/admin/articles', { replace: true });
    } catch (err) {
      toast.error(errorMessage(err, locale));
      setDeleting(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/admin/articles" className="link text-sm">{tr('← كل المقالات', '← All articles')}</Link>
        <div className="flex flex-wrap gap-2">
          {article?.status === 'published' && (
            <Button size="sm" variant="secondary" href={`/tips/${article.slug}`} target="_blank" rel="noopener noreferrer"><Eye className="size-4" /> {tr('شوفه في الموقع', 'View on site')}</Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setPreview((p) => !p)}>{preview ? tr('رجوع للتحرير', 'Back to editing') : tr('معاينة', 'Preview')}</Button>
        </div>
      </div>
      <ErrorAlert error={f.error} />

      {preview ? (
        <div className="card p-6">
          <h1 className="text-2xl font-bold">{v.titleAr}</h1>
          {v.excerptAr && <p className="mt-2 text-lg text-slate-600">{v.excerptAr}</p>}
          <div className="mt-6"><ArticleBody text={v.bodyAr} /></div>
        </div>
      ) : (
        <>
          <div className="card space-y-4 p-5">
            <div className="grid gap-4 md:grid-cols-2">
              <TextField label={tr('العنوان (عربي)', 'Title (Arabic)')} required maxLength={160} value={v.titleAr} onChange={f.set('titleAr')} error={f.errors.titleAr} />
              <TextField label={tr('العنوان (إنجليزي)', 'Title (English)')} dir="ltr" maxLength={160} value={v.titleEn} onChange={f.set('titleEn')} error={f.errors.titleEn} />
              <TextArea label={tr('ملخص قصير (عربي)', 'Short summary (Arabic)')} rows={2} maxLength={300} value={v.excerptAr} onChange={f.set('excerptAr')} error={f.errors.excerptAr} hint={tr('يطلع في البطاقة وفي نتائج جوجل.', 'Shown on cards and in Google results.')} />
              <TextArea label={tr('ملخص قصير (إنجليزي)', 'Short summary (English)')} dir="ltr" rows={2} maxLength={300} value={v.excerptEn} onChange={f.set('excerptEn')} error={f.errors.excerptEn} />
            </div>
            <TextArea
              label={tr('نص المقال (عربي)', 'Article body (Arabic)')}
              required
              rows={16}
              maxLength={20000}
              value={v.bodyAr}
              onChange={f.set('bodyAr')}
              error={f.errors.bodyAr}
              hint={tr('اكتب فقرات بينها سطر فاضي. ابدأ السطر بـ "## " لعنوان فرعي، وبـ "- " لنقطة في قائمة.', 'Separate paragraphs with a blank line. Start a line with "## " for a heading and "- " for a bullet.')}
            />
            <TextArea label={tr('نص المقال (إنجليزي، اختياري)', 'Article body (English, optional)')} dir="ltr" rows={8} maxLength={20000} value={v.bodyEn} onChange={f.set('bodyEn')} error={f.errors.bodyEn} hint={tr('إذا خلّيته فاضي يطلع النص العربي لزوار الإنجليزي.', 'If empty, English visitors see the Arabic text.')} />
          </div>

          <div className="card grid gap-4 p-5 md:grid-cols-2">
            <SelectField label={tr('الخدمة المرتبطة (اختياري)', 'Related service (optional)')} value={v.serviceId} onChange={f.set('serviceId')} error={f.errors.serviceId} hint={tr('يطلع في المقال زر يوديك لشركات هذي الخدمة.', 'Adds a button to this service’s companies.')}>
              <option value="">{tr('بدون', 'None')}</option>
              {categories.map((c) => (
                <optgroup key={c.id} label={L(c)}>
                  {c.services.map((s) => <option key={s.id} value={s.id}>{L(s)}</option>)}
                </optgroup>
              ))}
            </SelectField>
            <TextField label={tr('رابط المقال', 'Article link')} dir="ltr" maxLength={80} placeholder="ac-maintenance" value={v.slug} onChange={f.set('slug')} error={f.errors.slug} hint={tr('حروف إنجليزية صغيرة وأرقام وشرطة. خلّه فاضي وينسوّى تلقائيًا.', 'Lowercase letters, numbers, dashes. Leave empty to generate.')} />
            <div className="md:col-span-2">
              <p className="label">{tr('الحالة', 'Status')}</p>
              <Segmented value={v.status} onChange={f.set('status')} options={[{ value: 'draft', label: tr('مسودة', 'Draft') }, { value: 'published', label: tr('منشور', 'Published') }]} />
            </div>
          </div>

          {article && (
            <div className="card p-5">
              <p className="label">{tr('صورة الغلاف (اختيارية)', 'Cover image (optional)')}</p>
              <div className="flex flex-wrap items-center gap-4">
                {cover ? <img src={cover} alt="" className="h-28 w-48 rounded-xl object-cover" /> : <span className="flex h-28 w-48 items-center justify-center rounded-xl bg-slate-100 text-slate-500"><ImagePlus className="size-8" /></span>}
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" loading={coverBusy} onClick={() => fileRef.current?.click()}>{cover ? tr('غيّر الصورة', 'Change image') : tr('ارفع صورة', 'Upload image')}</Button>
                  {cover && <Button size="sm" variant="ghost" disabled={coverBusy} onClick={removeCover}>{tr('شيل', 'Remove')}</Button>}
                </div>
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={uploadCover} />
              </div>
            </div>
          )}
        </>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="submit" loading={f.submitting} disabled={v.titleAr.trim().length < 3 || v.bodyAr.trim().length < 20}>
          {v.status === 'published' ? tr('احفظ وانشر', 'Save & publish') : tr('احفظ كمسودة', 'Save draft')}
        </Button>
        {article && <Button variant="danger-soft" onClick={() => setConfirmDelete(true)}><Trash2 className="size-4" /> {tr('احذف المقال', 'Delete article')}</Button>}
      </div>

      <ConfirmModal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={remove}
        loading={deleting}
        title={tr('تحذف المقال نهائيًا؟', 'Delete this article?')}
        message={tr('المقال بيختفي من الموقع ومن جوجل، وما تقدر ترجعه.', 'It will disappear from the site and Google. This cannot be undone.')}
        confirmLabel={tr('احذف', 'Delete')}
      />
    </form>
  );
}
