/** رأس الصفحات الداخلية: فاتح وهادئ بشبكة شوارع خفيفة (نفس هوية الرئيسية)، والهيدر يطفو فوقه */
export default function PageHero({ title, subtitle, children, aside }) {
  return (
    <div className="page-top under-header">
      <div className="street-grid" aria-hidden="true" />
      <div className="container-page relative py-10 sm:py-14">
        <div className={aside ? 'grid items-end gap-8 lg:grid-cols-[1fr_auto]' : undefined}>
          <div>
            <h1 className="h-section">
              <span className="line-mask"><span>{title}</span></span>
            </h1>
            {subtitle && (
              <p className="animate-rise lede mt-3" style={{ '--delay': '90ms' }}>
                {subtitle}
              </p>
            )}
          </div>
          {aside}
        </div>
        {children}
      </div>
    </div>
  );
}
