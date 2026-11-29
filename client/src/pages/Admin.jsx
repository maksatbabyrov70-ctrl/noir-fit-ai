import React, { useEffect, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Link, navigate } from '../lib/router.jsx';
import { get, post, put, patch, del, fileToDataUrl } from '../lib/api.js';
import { Spinner, Empty, Field, Modal, ColorDot } from '../components/Ui.jsx';
import { OrderItems } from './Shop.jsx';
import { BrandLogo } from './Brands.jsx';
import { date, confirmAction } from '../lib/format.js';
import { IconPlus, IconTrash, IconEdit, IconImage, IconCheck, IconArrow } from '../components/Icons.jsx';
import { loadImage } from '../lib/tryon-engine.js';

const TABS = ['dashboard', 'products', 'inventory', 'brands', 'categories', 'orders', 'promos', 'photos'];
const CHECK_KEYS = ['brand', 'model', 'color', 'type', 'noForeignLogo'];
const matchOf = (c) => (!(c.color && c.type && c.noForeignLogo) ? 'rejected' : c.brand && c.model ? 'exact' : c.brand ? 'brand' : 'similar');
const TYPES = ['tshirt', 'longsleeve', 'shirt', 'hoodie', 'jacket', 'puffer', 'pants', 'jeans', 'shorts', 'dress', 'skirt', 'sneakers', 'boots', 'cap', 'bag', 'backpack'];
const SIZE_PRESETS = { apparel: ['XS', 'S', 'M', 'L', 'XL', 'XXL'], pants: ['28', '30', '32', '34', '36'], shoes: ['38', '39', '40', '41', '42', '43', '44', '45'], one: ['ONE SIZE'] };
const STATUSES = ['new', 'confirmed', 'shipped', 'delivered', 'cancelled'];

export default function AdminPage({ params }) {
  const { t, user } = useApp();
  const tab = TABS.includes(params.tab) ? params.tab : 'dashboard';
  useEffect(() => { if (user === null) navigate('/login?next=/admin', { replace: true }); }, [user]);
  if (user === undefined) return <div className="container page"><Spinner /></div>;
  if (!user || user.role !== 'admin') return <div className="container page"><Empty title={t('err.FORBIDDEN')} action={<Link to="/" className="btn">{t('nav.home')}</Link>} /></div>;
  return (
    <div className="admin">
      <aside className="admin-nav">
        <span className="eyebrow">{t('nav.admin')}</span>
        {TABS.map((k) => <Link key={k} to={`/admin/${k}`} className={tab === k ? 'active' : ''}>{t(`admin.${k}`)}</Link>)}
        <Link to="/" className="link-muted small">← {t('admin.toSite')}</Link>
      </aside>
      <main className="admin-main">
        {tab === 'dashboard' && <Dashboard />}
        {tab === 'products' && (params.id ? <ProductEditor id={params.id} /> : <Products />)}
        {tab === 'inventory' && <Inventory />}
        {tab === 'brands' && <Brands />}
        {tab === 'categories' && <Categories />}
        {tab === 'orders' && <Orders />}
        {tab === 'promos' && <Promos />}
        {tab === 'photos' && <PhotoAudit />}
      </main>
    </div>
  );
}

function Dashboard() {
  const { t, tr, fmt, lang } = useApp();
  const [s, setS] = useState(null);
  useEffect(() => { get('/api/admin/stats').then(setS).catch(() => {}); }, []);
  if (!s) return <Spinner />;
  return (
    <>
      <h1>{t('admin.dashboard')}</h1>
      <div className="stat-grid">
        {[['revenue', fmt(s.revenue)], ['orders', s.orders], ['newOrders', s.newOrders], ['products', s.products], ['brands', s.brands], ['users', s.users], ['qrSessions', s.qrSessions], ['tryons', s.tryons]].map(([k, v]) => (
          <div key={k} className="stat"><small>{t(`admin.stat.${k}`)}</small><strong>{v}</strong></div>
        ))}
      </div>
      <div className="two-col">
        <div className="card">
          <div className="row-between"><h3>{t('admin.recentOrders')}</h3><Link to="/admin/orders" className="link-arrow">{t('home.viewAll')} <IconArrow size={14} /></Link></div>
          <table className="table"><tbody>
            {s.recentOrders.map((o) => <tr key={o.number}><td>{o.number}</td><td>{date(o.createdAt, lang)}</td><td><span className={`status status-${o.status}`}>{t(`status.${o.status}`)}</span></td><td className="num">{fmt(o.total)}</td></tr>)}
          </tbody></table>
        </div>
        <div className="card">
          <h3>{t('admin.lowStock')}</h3>
          {s.lowStock.length === 0 ? <p className="muted">—</p> : (
            <table className="table"><tbody>
              {s.lowStock.map((v) => <tr key={v.id}><td><Link to={`/admin/products/${v.productId}`}>{tr(v.name)}</Link></td><td>{tr(v.color)} · {v.size}</td><td className={`num ${v.stock === 0 ? 'danger' : ''}`}>{v.stock}</td></tr>)}
            </tbody></table>
          )}
        </div>
      </div>
    </>
  );
}

function Products() {
  const { t, tr, fmt } = useApp();
  const [list, setList] = useState(null);
  const [q, setQ] = useState('');
  useEffect(() => { get('/api/admin/products').then(setList).catch(() => setList([])); }, []);
  if (!list) return <Spinner />;
  const low = q.toLowerCase();
  const rows = list.filter((p) => !low || [p.name.ru, p.name.en, p.name.ky, p.brand.name].join(' ').toLowerCase().includes(low));
  return (
    <>
      <div className="row-between"><h1>{t('admin.products')} <span className="muted">({list.length})</span></h1><Link to="/admin/products/new" className="btn btn-sm"><IconPlus size={16} /> {t('admin.addProduct')}</Link></div>
      <input className="input" placeholder={t('search.placeholder')} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th /><th>{t('admin.f.name')}</th><th>{t('product.brand')}</th><th>{t('product.category')}</th><th className="num">{t('catalog.price')}</th><th className="num">{t('admin.f.stock')}</th><th>{t('admin.f.status')}</th><th /></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className={p.active ? '' : 'inactive'}>
                <td><img src={p.image} alt="" className="thumb" /></td>
                <td><Link to={`/admin/products/${p.id}`}>{tr(p.name)}</Link><div className="dots">{p.colors.map((c) => <ColorDot key={c.id} hex={c.hex} size="sm" title={tr(c.name)} />)}</div></td>
                <td>{p.brand.name}</td><td>{tr(p.category.name)}</td>
                <td className="num">{fmt(p.price)}</td>
                <td className={`num ${p.stock === 0 ? 'danger' : ''}`}>{p.stock}</td>
                <td>{p.active ? t('admin.active') : t('admin.hidden')}</td>
                <td><Link to={`/admin/products/${p.id}`} className="icon-btn sm" aria-label={t('common.edit')}><IconEdit size={16} /></Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

const blankProduct = () => ({ brandId: '', categoryId: '', gender: 'unisex', type: 'tshirt', name: { ru: '', ky: '', en: '' }, description: { ru: '', ky: '', en: '' }, price: '', oldPrice: '', popularity: 50, isNew: true, active: true, colors: [{ code: 'black', hex: '#111111', name: { ru: 'Чёрный', ky: 'Кара', en: 'Black' }, variants: SIZE_PRESETS.apparel.map((s) => ({ size: s, stock: 5 })) }] });

/** Средний цвет центральной части фото (без светлого фона) — для предупреждения о несовпадении цвета */
async function dominantColor(dataUrl) {
  const img = await loadImage(dataUrl);
  const c = document.createElement('canvas'); c.width = 48; c.height = 48;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, 48, 48);
  const d = ctx.getImageData(12, 12, 24, 24).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
  }
  return n ? [r / n, g / n, b / n] : null;
}
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

function ProductEditor({ id }) {
  const { t, tr, toast, errText } = useApp();
  const isNew = id === 'new';
  const [p, setP] = useState(isNew ? blankProduct() : null);
  const [brands, setBrands] = useState([]);
  const [cats, setCats] = useState([]);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [upload, setUpload] = useState(null);
  const [checkEdit, setCheckEdit] = useState(null);

  const loadP = () => get(`/api/admin/products/${id}`).then((d) => setP({ ...d, colors: d.colors.map((c) => ({ ...c, variants: c.variants.map((v) => ({ ...v })) })) })).catch(() => setP(false));
  useEffect(() => {
    get('/api/admin/brands').then(setBrands);
    get('/api/admin/categories').then(setCats);
    if (!isNew) loadP();
  }, [id]);
  if (p === false) return <Empty title={t('err.PRODUCT_NOT_FOUND')} />;
  if (!p) return <Spinner />;

  const set = (k, v) => setP((x) => ({ ...x, [k]: v }));
  const setColor = (i, k, v) => setP((x) => ({ ...x, colors: x.colors.map((c, j) => (j === i ? { ...c, [k]: v } : c)) }));
  const save = async (e) => {
    e.preventDefault(); setErrors({}); setBusy(true);
    try {
      const body = { ...p, price: Number(p.price), oldPrice: p.oldPrice ? Number(p.oldPrice) : null };
      const r = isNew ? await post('/api/admin/products', body) : await put(`/api/admin/products/${id}`, body);
      toast(t('toast.saved'), 'ok');
      if (isNew) navigate(`/admin/products/${r.id}`, { replace: true }); else loadP();
    } catch (e2) { setErrors(e2.details || {}); toast(errText(e2), 'error'); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!confirmAction(t('admin.confirmDelete'))) return;
    const r = await del(`/api/admin/products/${id}`);
    toast(r.result === 'deactivated' ? t('admin.deactivated') : t('toast.removed'));
    navigate('/admin/products');
  };

  const pickFile = async (colorId, file) => {
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) { toast(t('err.IMAGE_TOO_LARGE'), 'error'); return; }
    const dataUrl = await fileToDataUrl(file);
    const color = p.colors.find((c) => c.id === colorId);
    let warn = null;
    try {
      const dc = await dominantColor(dataUrl);
      const target = hexRgb(color.hex);
      if (dc && Math.hypot(dc[0] - target[0], dc[1] - target[1], dc[2] - target[2]) > 140) warn = 'color';
    } catch { /* ignore */ }
    setUpload({ colorId, dataUrl, fileName: file.name, checks: Object.fromEntries(CHECK_KEYS.map((k) => [k, false])), warn, force: false, forAr: file.type === 'image/png' });
  };
  const doUpload = async () => {
    try {
      const r = await post(`/api/admin/products/${p.id}/images`, { colorId: upload.colorId, dataUrl: upload.dataUrl, fileName: upload.fileName, checks: upload.checks, force: upload.force, forAr: upload.forAr });
      setUpload(null); toast(t('admin.photoUploaded'), 'ok');
      setP((x) => ({ ...x, allImages: r.allImages }));
    } catch (e) {
      if (e.code === 'PHOTO_BRAND_MISMATCH') setUpload((u) => ({ ...u, brandWarn: e.details?.brand }));
      else toast(errText(e), 'error');
    }
  };
  const imgAction = async (imId, body, method = 'put') => {
    try {
      const r = method === 'del' ? await del(`/api/admin/images/${imId}`) : await put(`/api/admin/images/${imId}`, body);
      setP((x) => ({ ...x, allImages: r.allImages }));
    } catch (e) { toast(errText(e), 'error'); }
  };

  const brand = brands.find((b) => b.id === Number(p.brandId));
  const uploadMatch = upload ? matchOf(upload.checks) : null;
  return (
    <form onSubmit={save} className="editor">
      <div className="row-between">
        <h1>{isNew ? t('admin.addProduct') : tr(p.name)}</h1>
        <div className="row-gap">
          {!isNew && <Link to={`/product/${p.slug}`} className="btn btn-sm btn-outline" target="_blank">{t('admin.view')}</Link>}
          {!isNew && <button type="button" className="btn btn-sm btn-outline danger" onClick={remove}><IconTrash size={14} /> {t('common.delete')}</button>}
          <button className="btn btn-sm" disabled={busy}>{busy ? t('common.wait') : t('common.save')}</button>
        </div>
      </div>
      <div className="card form-grid">
        <Field label={t('product.brand')} error={errors.brandId}>
          <select className="select" value={p.brandId} onChange={(e) => set('brandId', Number(e.target.value))}><option value="">—</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        </Field>
        <Field label={t('product.category')} error={errors.categoryId}>
          <select className="select" value={p.categoryId} onChange={(e) => set('categoryId', Number(e.target.value))}><option value="">—</option>{cats.map((c) => <option key={c.id} value={c.id}>{tr(c.name)}</option>)}</select>
        </Field>
        <Field label={t('catalog.gender')}>
          <select className="select" value={p.gender} onChange={(e) => set('gender', e.target.value)}>{['men', 'women', 'unisex'].map((g) => <option key={g} value={g}>{t(`gender.${g}`)}</option>)}</select>
        </Field>
        <Field label={t('admin.f.type')} hint={t('admin.f.typeHint')} error={errors.type}>
          <select className="select" value={p.type} onChange={(e) => set('type', e.target.value)}>{TYPES.map((x) => <option key={x} value={x}>{t(`type.${x}`)}</option>)}</select>
        </Field>
        {['ru', 'ky', 'en'].map((l) => (
          <Field key={l} label={`${t('admin.f.name')} (${l.toUpperCase()})`} error={l === 'en' ? errors.name : null} className="span-2">
            <input value={p.name[l]} onChange={(e) => set('name', { ...p.name, [l]: e.target.value })} placeholder={brand && l === 'en' ? `${brand.name} …` : ''} />
          </Field>
        ))}
        {['ru', 'ky', 'en'].map((l) => (
          <Field key={l} label={`${t('product.description')} (${l.toUpperCase()})`} className="span-2"><textarea rows="2" value={p.description[l]} onChange={(e) => set('description', { ...p.description, [l]: e.target.value })} /></Field>
        ))}
        <Field label={t('admin.f.price')} error={errors.price}><input type="number" min="1" value={p.price} onChange={(e) => set('price', e.target.value)} /></Field>
        <Field label={t('admin.f.oldPrice')} error={errors.oldPrice} hint={t('common.optional')}><input type="number" min="0" value={p.oldPrice || ''} onChange={(e) => set('oldPrice', e.target.value)} /></Field>
        <Field label={t('admin.f.popularity')}><input type="number" min="0" max="100" value={p.popularity} onChange={(e) => set('popularity', Number(e.target.value))} /></Field>
        <div className="checks-inline">
          <label className="check"><input type="checkbox" checked={!!p.isNew} onChange={(e) => set('isNew', e.target.checked)} /> <span>{t('product.new')}</span></label>
          <label className="check"><input type="checkbox" checked={p.active !== false} onChange={(e) => set('active', e.target.checked)} /> <span>{t('admin.active')}</span></label>
        </div>
      </div>

      <div className="row-between"><h2>{t('admin.colorsStock')}</h2>
        <button type="button" className="btn btn-sm btn-outline" onClick={() => set('colors', [...p.colors, { code: '', hex: '#777777', name: { ru: '', ky: '', en: '' }, variants: SIZE_PRESETS.apparel.map((s) => ({ size: s, stock: 0 })) }])}><IconPlus size={14} /> {t('admin.addColor')}</button>
      </div>
      {errors.colors && <div className="alert alert-error">{errText(errors.colors)}</div>}
      {p.colors.map((c, i) => (
        <div key={c.id || `n${i}`} className="card color-card">
          <div className="color-card-head">
            <input type="color" value={c.hex} onChange={(e) => setColor(i, 'hex', e.target.value)} aria-label="HEX" />
            <input className="input sm" value={c.code} onChange={(e) => setColor(i, 'code', e.target.value)} placeholder={t('admin.colorCodePh')} />
            {['ru', 'ky', 'en'].map((l) => <input key={l} className="input sm" value={c.name[l]} onChange={(e) => setColor(i, 'name', { ...c.name, [l]: e.target.value })} placeholder={`${t('product.color')} ${l.toUpperCase()}`} />)}
            <button type="button" className="icon-btn sm" onClick={() => set('colors', p.colors.filter((_, j) => j !== i))} aria-label={t('common.delete')} disabled={p.colors.length === 1}><IconTrash size={16} /></button>
          </div>
          <div className="variants">
            {c.variants.map((v, k) => (
              <div key={k} className="variant">
                <input className="input sm" value={v.size} onChange={(e) => setColor(i, 'variants', c.variants.map((x, j) => (j === k ? { ...x, size: e.target.value } : x)))} aria-label={t('product.size')} />
                <input className="input sm" type="number" min="0" value={v.stock} onChange={(e) => setColor(i, 'variants', c.variants.map((x, j) => (j === k ? { ...x, stock: Number(e.target.value) } : x)))} aria-label={t('admin.f.stock')} />
                <button type="button" className="icon-btn sm" onClick={() => setColor(i, 'variants', c.variants.filter((_, j) => j !== k))} aria-label={t('common.delete')}>×</button>
              </div>
            ))}
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setColor(i, 'variants', [...c.variants, { size: '', stock: 0 }])}>+ {t('product.size')}</button>
            <select className="select sm" value="" onChange={(e) => e.target.value && setColor(i, 'variants', SIZE_PRESETS[e.target.value].map((s) => ({ size: s, stock: c.variants.find((x) => x.size === s)?.stock ?? 0 })))}>
              <option value="">{t('admin.sizePreset')}</option>
              {Object.keys(SIZE_PRESETS).map((k) => <option key={k} value={k}>{SIZE_PRESETS[k].join(' ')}</option>)}
            </select>
          </div>
          {!isNew && c.id && (
            <div className="photos">
              <span className="eyebrow">{t('admin.photosFor', { color: tr(c.name) || c.code })}</span>
              <div className="photo-row">
                {(p.allImages || []).filter((im) => im.colorId === c.id).map((im, idx) => (
                  <div key={im.id} className="photo">
                    <img src={im.url} alt="" />
                    <span className={`tag ${im.kind !== 'generated' ? '' : 'tag-light'}`}>{im.kind === 'cutout' ? 'AR' : im.kind === 'photo' ? 'Pexels' : im.kind === 'upload' ? t('admin.photoReal') : t('admin.photoGen')}{idx === 0 ? ' · 1' : ''}</span>
                    {im.kind !== 'generated' && (
                      <button type="button" className={`match-badge m-${im.match || 'none'} ${im.verified ? '' : 'off'}`} onClick={() => setCheckEdit({ id: im.id, url: im.url, checks: { ...Object.fromEntries(CHECK_KEYS.map((k) => [k, false])), ...(im.checks || {}) } })} title={t('admin.recheck')}>
                        {t(`match.${im.match || 'none'}`)}
                      </button>
                    )}
                    <div className="photo-actions">
                      {idx > 0 && <button type="button" onClick={() => imgAction(im.id, { makeMain: true })} title={t('admin.makeMain')}><IconCheck size={14} /></button>}
                      <select value={im.colorId} onChange={(e) => imgAction(im.id, { colorId: Number(e.target.value) })} title={t('admin.moveTo')} aria-label={t('admin.moveTo')}>
                        {p.colors.filter((x) => x.id).map((x) => <option key={x.id} value={x.id}>{tr(x.name) || x.code}</option>)}
                      </select>
                      <button type="button" onClick={() => imgAction(im.id, null, 'del')} title={t('common.delete')}><IconTrash size={14} /></button>
                    </div>
                  </div>
                ))}
                <label className="photo add">
                  <IconImage /><span>{t('admin.uploadPhoto')}</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { pickFile(c.id, e.target.files[0]); e.target.value = ''; }} />
                </label>
              </div>
            </div>
          )}
        </div>
      ))}
      {isNew && <p className="muted">{t('admin.photosAfterSave')}</p>}

      <Modal open={!!upload} onClose={() => setUpload(null)} title={t('admin.uploadPhoto')}>
        {upload && (
          <div className="upload-check">
            <img src={upload.dataUrl} alt="" />
            <p><strong>{brand?.name}</strong> · {tr(p.name)} · <ColorDot hex={p.colors.find((c) => c.id === upload.colorId)?.hex} size="sm" /> {tr(p.colors.find((c) => c.id === upload.colorId)?.name)}</p>
            {upload.warn === 'color' && <div className="alert">{t('admin.colorWarn')}</div>}
            {upload.brandWarn && <div className="alert alert-error">{t('admin.brandWarn', { brand: upload.brandWarn })}<label className="check"><input type="checkbox" checked={upload.force} onChange={(e) => setUpload({ ...upload, force: e.target.checked })} /> <span>{t('admin.forceUpload')}</span></label></div>}
            <label className="check"><input type="checkbox" checked={!!upload.forAr} onChange={(e) => setUpload({ ...upload, forAr: e.target.checked })} /> <span>{t('admin.forAr')}</span></label>
            <fieldset className="match-checks">
              <legend>{t('admin.confirmMatch')}</legend>
              {CHECK_KEYS.map((k) => (
                <label key={k} className="check"><input type="checkbox" checked={upload.checks[k]} onChange={(e) => setUpload({ ...upload, checks: { ...upload.checks, [k]: e.target.checked } })} /> <span>{t(`photo.check.${k}`)}</span></label>
              ))}
              <p className={`match-result m-${uploadMatch}`}>{t(`match.${uploadMatch}`)} — {t(`match.${uploadMatch}.text`)}</p>
            </fieldset>
            <button type="button" className="btn btn-block" disabled={uploadMatch === 'rejected' || (upload.brandWarn && !upload.force)} onClick={doUpload}>{t('admin.upload')}</button>
          </div>
        )}
      </Modal>
      <Modal open={!!checkEdit} onClose={() => setCheckEdit(null)} title={t('admin.recheck')}>
        {checkEdit && (
          <div className="upload-check">
            <img src={checkEdit.url} alt="" />
            <fieldset className="match-checks">
              <legend>{t('admin.confirmMatch')}</legend>
              {CHECK_KEYS.map((k) => (
                <label key={k} className="check"><input type="checkbox" checked={checkEdit.checks[k]} onChange={(e) => setCheckEdit({ ...checkEdit, checks: { ...checkEdit.checks, [k]: e.target.checked } })} /> <span>{t(`photo.check.${k}`)}</span></label>
              ))}
              <p className={`match-result m-${matchOf(checkEdit.checks)}`}>{t(`match.${matchOf(checkEdit.checks)}`)} — {t(`match.${matchOf(checkEdit.checks)}.text`)}</p>
            </fieldset>
            <button type="button" className="btn btn-block" onClick={async () => { await imgAction(checkEdit.id, { checks: checkEdit.checks }); setCheckEdit(null); toast(t('toast.saved'), 'ok'); }}>{t('common.save')}</button>
          </div>
        )}
      </Modal>
    </form>
  );
}

function Brands() {
  const { t, tr, toast, errText } = useApp();
  const [list, setList] = useState(null);
  const [edit, setEdit] = useState(null);
  const [errors, setErrors] = useState({});
  const load = () => get('/api/admin/brands').then(setList);
  useEffect(() => { load(); }, []);
  const save = async (e) => {
    e.preventDefault(); setErrors({});
    try { if (edit.id) await put(`/api/admin/brands/${edit.id}`, edit); else await post('/api/admin/brands', edit); setEdit(null); load(); toast(t('toast.saved'), 'ok'); } catch (e2) { setErrors(e2.details || {}); toast(errText(e2), 'error'); }
  };
  const remove = async (b) => { if (!confirmAction(t('admin.confirmDelete'))) return; try { await del(`/api/admin/brands/${b.id}`); load(); } catch (e) { toast(errText(e), 'error'); } };
  if (!list) return <Spinner />;
  return (
    <>
      <div className="row-between"><h1>{t('admin.brands')}</h1><button className="btn btn-sm" onClick={() => setEdit({ name: '', slug: '', country: '', founded: '', description: { ru: '', ky: '', en: '' }, accent: '#ffffff', active: true })}><IconPlus size={16} /> {t('admin.addBrand')}</button></div>
      <div className="table-wrap"><table className="table">
        <thead><tr><th /><th>{t('admin.f.name')}</th><th>{t('brands.country')}</th><th className="num">{t('admin.products')}</th><th /></tr></thead>
        <tbody>{list.map((b) => (
          <tr key={b.id}><td><BrandLogo brand={{ slug: b.slug, name: b.name, logo: b.logo_url }} className="xs" /></td><td><Link to={`/brands/${b.slug}`}>{b.name}</Link></td><td>{b.country} {b.founded}</td><td className="num">{b.products}</td>
            <td className="row-gap"><button className="icon-btn sm" onClick={() => setEdit({ ...b, active: !!b.active })} aria-label={t('common.edit')}><IconEdit size={16} /></button><button className="icon-btn sm" onClick={() => remove(b)} aria-label={t('common.delete')}><IconTrash size={16} /></button></td></tr>
        ))}</tbody>
      </table></div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? edit.name : t('admin.addBrand')} wide>
        {edit && (
          <form onSubmit={save} className="form-grid">
            <Field label={t('admin.f.name')} error={errors.name}><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Slug" error={errors.slug} hint={t('common.optional')}><input value={edit.slug} onChange={(e) => setEdit({ ...edit, slug: e.target.value })} /></Field>
            <Field label={t('brands.country')}><input value={edit.country || ''} onChange={(e) => setEdit({ ...edit, country: e.target.value })} /></Field>
            <Field label={t('brands.founded')}><input type="number" value={edit.founded || ''} onChange={(e) => setEdit({ ...edit, founded: e.target.value })} /></Field>
            {['ru', 'ky', 'en'].map((l) => <Field key={l} label={`${t('product.description')} (${l.toUpperCase()})`} className="span-2"><textarea rows="2" value={edit.description?.[l] || ''} onChange={(e) => setEdit({ ...edit, description: { ...edit.description, [l]: e.target.value } })} /></Field>)}
            <Field label={t('admin.logo')} hint={t('admin.logoHint')} className="span-2">
              <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={async (e) => { const f = e.target.files[0]; if (f) setEdit({ ...edit, logoDataUrl: await fileToDataUrl(f) }); }} />
            </Field>
            {(edit.logoDataUrl || edit.logo_url) && <div className="span-2 row-gap"><img src={edit.logoDataUrl || edit.logo_url} alt="" className="brand-logo xs" /><label className="check"><input type="checkbox" checked={!!edit.removeLogo} onChange={(e) => setEdit({ ...edit, removeLogo: e.target.checked, logoDataUrl: undefined })} /> <span>{t('admin.removeLogo')}</span></label></div>}
            <label className="check"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> <span>{t('admin.active')}</span></label>
            <button className="btn span-2">{t('common.save')}</button>
          </form>
        )}
      </Modal>
    </>
  );
}

function Categories() {
  const { t, tr, toast, errText } = useApp();
  const [list, setList] = useState(null);
  const [edit, setEdit] = useState(null);
  const load = () => get('/api/admin/categories').then(setList);
  useEffect(() => { load(); }, []);
  const save = async (e) => {
    e.preventDefault();
    try { if (edit.id) await put(`/api/admin/categories/${edit.id}`, edit); else await post('/api/admin/categories', edit); setEdit(null); load(); toast(t('toast.saved'), 'ok'); } catch (e2) { toast(errText(e2), 'error'); }
  };
  const remove = async (c) => { try { await del(`/api/admin/categories/${c.id}`); load(); } catch (e) { toast(errText(e), 'error'); } };
  if (!list) return <Spinner />;
  return (
    <>
      <div className="row-between"><h1>{t('admin.categories')}</h1><button className="btn btn-sm" onClick={() => setEdit({ name: { ru: '', ky: '', en: '' }, slug: '', sort: list.length })}><IconPlus size={16} /> {t('admin.addCategory')}</button></div>
      <div className="table-wrap"><table className="table">
        <thead><tr><th>RU</th><th>KY</th><th>EN</th><th>Slug</th><th className="num">{t('admin.products')}</th><th /></tr></thead>
        <tbody>{list.map((c) => <tr key={c.id}><td>{c.name.ru}</td><td>{c.name.ky}</td><td>{c.name.en}</td><td className="muted">{c.slug}</td><td className="num">{c.products}</td>
          <td className="row-gap"><button className="icon-btn sm" onClick={() => setEdit(c)} aria-label={t('common.edit')}><IconEdit size={16} /></button><button className="icon-btn sm" onClick={() => remove(c)} aria-label={t('common.delete')}><IconTrash size={16} /></button></td></tr>)}</tbody>
      </table></div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? tr(edit.name) : t('admin.addCategory')}>
        {edit && (
          <form onSubmit={save} className="form-grid">
            {['ru', 'ky', 'en'].map((l) => <Field key={l} label={`${t('admin.f.name')} (${l.toUpperCase()})`} className="span-2"><input value={edit.name[l]} onChange={(e) => setEdit({ ...edit, name: { ...edit.name, [l]: e.target.value } })} /></Field>)}
            <Field label="Slug" hint={t('common.optional')}><input value={edit.slug} onChange={(e) => setEdit({ ...edit, slug: e.target.value })} /></Field>
            <Field label={t('admin.f.sort')}><input type="number" value={edit.sort} onChange={(e) => setEdit({ ...edit, sort: e.target.value })} /></Field>
            <button className="btn span-2">{t('common.save')}</button>
          </form>
        )}
      </Modal>
    </>
  );
}

function Orders() {
  const { t, fmt, lang, toast, errText } = useApp();
  const [status, setStatus] = useState('');
  const [list, setList] = useState(null);
  const load = () => get(`/api/admin/orders${status ? `?status=${status}` : ''}`).then(setList);
  useEffect(() => { load(); }, [status]);
  const change = async (o, s) => { try { await put(`/api/admin/orders/${o.number}`, { status: s }); toast(t('toast.saved'), 'ok'); load(); } catch (e) { toast(errText(e), 'error'); } };
  return (
    <>
      <div className="row-between"><h1>{t('admin.orders')}</h1>
        <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">{t('catalog.all')}</option>{STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}</select>
      </div>
      {!list ? <Spinner /> : list.length === 0 ? <Empty title={t('account.noOrders')} /> : (
        <div className="orders-list">
          {list.map((o) => (
            <details key={o.number} className="order-row">
              <summary>
                <span className="order-no">{o.number}</span><span className="muted">{date(o.createdAt, lang)}</span>
                <span>{o.name} · {o.phone}</span>
                <span className={`status status-${o.status}`}>{t(`status.${o.status}`)}</span><strong>{fmt(o.total)}</strong>
              </summary>
              <OrderItems items={o.items} />
              <div className="order-foot">
                <span className="muted small">{o.city}, {o.address}{o.comment && ` · «${o.comment}»`} · {t(`pay.${o.paymentMethod}`)} · {t(`paystatus.${o.paymentStatus}`)}{o.promoCode && ` · ${o.promoCode}`}{o.source === 'qr' && ' · QR'}</span>
                <select className="select sm" value={o.status} onChange={(e) => change(o, e.target.value)} aria-label={t('order.status')}>{STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}</select>
              </div>
            </details>
          ))}
        </div>
      )}
    </>
  );
}

function Promos() {
  const { t, fmt, toast, errText } = useApp();
  const [list, setList] = useState(null);
  const [f, setF] = useState({ code: '', kind: 'percent', value: 10, minTotal: 0, maxUses: '', expiresAt: '' });
  const [errors, setErrors] = useState({});
  const load = () => get('/api/admin/promos').then(setList);
  useEffect(() => { load(); }, []);
  const save = async (e) => {
    e.preventDefault(); setErrors({});
    try { await post('/api/admin/promos', f); setF({ ...f, code: '' }); load(); toast(t('toast.saved'), 'ok'); } catch (e2) { setErrors(e2.details || {}); toast(errText(e2), 'error'); }
  };
  if (!list) return <Spinner />;
  return (
    <>
      <h1>{t('admin.promos')}</h1>
      <form className="card form-grid cols-4" onSubmit={save}>
        <Field label={t('cart.promo')} error={errors.code}><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>
        <Field label={t('admin.f.kind')}><select className="select" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{['percent', 'fixed', 'shipping'].map((k) => <option key={k} value={k}>{t(`promo.${k}`)}</option>)}</select></Field>
        <Field label={t('admin.f.value')} error={errors.value}><input type="number" value={f.value} disabled={f.kind === 'shipping'} onChange={(e) => setF({ ...f, value: e.target.value })} /></Field>
        <Field label={t('admin.f.minTotal')}><input type="number" value={f.minTotal} onChange={(e) => setF({ ...f, minTotal: e.target.value })} /></Field>
        <Field label={t('admin.f.maxUses')} hint={t('common.optional')}><input type="number" value={f.maxUses} onChange={(e) => setF({ ...f, maxUses: e.target.value })} /></Field>
        <Field label={t('admin.f.expires')} hint={t('common.optional')}><input type="date" value={f.expiresAt} onChange={(e) => setF({ ...f, expiresAt: e.target.value })} /></Field>
        <button className="btn">{t('common.save')}</button>
      </form>
      <div className="table-wrap"><table className="table">
        <thead><tr><th>{t('cart.promo')}</th><th>{t('admin.f.kind')}</th><th className="num">{t('admin.f.value')}</th><th className="num">{t('admin.f.minTotal')}</th><th className="num">{t('admin.f.uses')}</th><th>{t('admin.f.expires')}</th><th /></tr></thead>
        <tbody>{list.map((p) => (
          <tr key={p.code} className={p.active ? '' : 'inactive'}><td><strong>{p.code}</strong></td><td>{t(`promo.${p.kind}`)}</td><td className="num">{p.kind === 'percent' ? `${p.value}%` : p.kind === 'fixed' ? fmt(p.value) : '—'}</td><td className="num">{fmt(p.min_total)}</td><td className="num">{p.uses}{p.max_uses ? ` / ${p.max_uses}` : ''}</td><td>{p.expires_at || '—'}</td>
            <td><button className="icon-btn sm" onClick={async () => { await del(`/api/admin/promos/${p.code}`); load(); }} aria-label={t('common.delete')}><IconTrash size={16} /></button></td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}

/* ---------- Склад и цены ---------- */
function InventoryRow({ p, onSaved }) {
  const { t, tr, toast, errText, fmt } = useApp();
  const init = () => ({ price: String(p.price), oldPrice: p.oldPrice ? String(p.oldPrice) : '', active: p.active, stocks: {} });
  const [d, setD] = useState(init);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { setD(init()); setErrors({}); }, [p]);
  const stockOf = (v) => (d.stocks[v.id] !== undefined ? d.stocks[v.id] : String(v.stock));
  const dirty = d.price !== String(p.price) || d.oldPrice !== (p.oldPrice ? String(p.oldPrice) : '') || d.active !== p.active || Object.keys(d.stocks).length > 0;
  const total = p.colors.reduce((s, c) => s + c.variants.reduce((x, v) => x + (Number(stockOf(v)) || 0), 0), 0);
  const save = async () => {
    setBusy(true); setErrors({});
    try {
      const stocks = Object.fromEntries(Object.entries(d.stocks).map(([k, v]) => [k, Number(v)]));
      const r = await patch(`/api/admin/inventory/${p.id}`, { price: Number(d.price), oldPrice: d.oldPrice ? Number(d.oldPrice) : null, active: d.active, stocks });
      onSaved(r); toast(t('toast.saved'), 'ok');
    } catch (e) { setErrors(e.details || {}); toast(errText(e), 'error'); } finally { setBusy(false); }
  };
  return (
    <div className={`inv-row card ${p.active ? '' : 'inactive'} ${dirty ? 'dirty' : ''}`}>
      <div className="inv-head">
        <img src={p.image} alt="" className="thumb" />
        <div className="inv-title"><small>{p.brand.name} · {tr(p.category.name)}</small><Link to={`/admin/products/${p.id}`}>{tr(p.name)}</Link></div>
        <label className={`inv-field ${errors.price ? 'has-error' : ''}`}><span>{t('admin.f.price')}</span><input type="number" min="1" inputMode="numeric" value={d.price} onChange={(e) => setD({ ...d, price: e.target.value })} /></label>
        <label className={`inv-field ${errors.oldPrice ? 'has-error' : ''}`}><span>{t('admin.f.oldPrice')}</span><input type="number" min="0" inputMode="numeric" value={d.oldPrice} placeholder="—" onChange={(e) => setD({ ...d, oldPrice: e.target.value })} /></label>
        <label className="check"><input type="checkbox" checked={d.active} onChange={(e) => setD({ ...d, active: e.target.checked })} /> <span>{t('admin.active')}</span></label>
        <span className={`inv-total ${total === 0 ? 'danger' : ''}`}>{t('admin.inv.total', { n: total })}</span>
        <button type="button" className="btn btn-sm" disabled={!dirty || busy} onClick={save}>{busy ? t('common.wait') : t('common.save')}</button>
      </div>
      {(errors.price || errors.oldPrice) && <p className="field-error">{errText(errors.oldPrice || errors.price)}</p>}
      {p.colors.map((c) => (
        <div key={c.id} className="inv-color">
          <span className="inv-color-name"><ColorDot hex={c.hex} size="sm" /> {tr(c.name)}</span>
          <div className="inv-sizes">
            {c.variants.map((v) => {
              const val = stockOf(v);
              return (
                <label key={v.id} className={`inv-size ${Number(val) === 0 ? 'zero' : Number(val) <= 2 ? 'low' : ''} ${errors[`stock.${v.id}`] ? 'has-error' : ''}`} title={v.sku}>
                  <span>{v.size}</span>
                  <input type="number" min="0" inputMode="numeric" value={val} aria-label={`${tr(c.name)} ${v.size}`}
                    onChange={(e) => setD({ ...d, stocks: { ...d.stocks, [v.id]: e.target.value } })} />
                </label>
              );
            })}
          </div>
        </div>
      ))}
      {dirty && Number(d.price) > 0 && Number(d.price) !== p.price && <p className="muted small">{fmt(p.price)} → <strong>{fmt(Number(d.price))}</strong></p>}
    </div>
  );
}

function Inventory() {
  const { t } = useApp();
  const [list, setList] = useState(null);
  const [q, setQ] = useState('');
  const [brand, setBrand] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);
  useEffect(() => { get('/api/admin/inventory').then(setList).catch(() => setList([])); }, []);
  if (!list) return <Spinner />;
  const low = q.toLowerCase();
  const brands = [...new Map(list.map((p) => [p.brand.slug, p.brand])).values()];
  const rows = list.filter((p) => (!low || [p.name.ru, p.name.en, p.name.ky, p.brand.name].join(' ').toLowerCase().includes(low))
    && (!brand || p.brand.slug === brand)
    && (!onlyLow || p.colors.some((c) => c.variants.some((v) => v.stock <= 2))));
  const totalStock = list.reduce((s, p) => s + p.stock, 0);
  const zero = list.reduce((s, p) => s + p.colors.reduce((x, c) => x + c.variants.filter((v) => v.stock === 0).length, 0), 0);
  return (
    <>
      <h1>{t('admin.inventory')}</h1>
      <p className="muted">{t('admin.inv.intro')}</p>
      <div className="stat-grid">
        <div className="stat"><small>{t('admin.stat.products')}</small><strong>{list.length}</strong></div>
        <div className="stat"><small>{t('admin.inv.units')}</small><strong>{totalStock}</strong></div>
        <div className="stat"><small>{t('admin.inv.zero')}</small><strong className={zero ? 'danger' : ''}>{zero}</strong></div>
      </div>
      <div className="inv-filters">
        <input className="input" placeholder={t('search.placeholder')} value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="select" value={brand} onChange={(e) => setBrand(e.target.value)} aria-label={t('nav.brands')}>
          <option value="">{t('nav.brands')}: {t('catalog.all')}</option>
          {brands.map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} /> <span>{t('admin.inv.onlyLow')}</span></label>
      </div>
      <div className="inv-list">
        {rows.map((p) => <InventoryRow key={p.id} p={p} onSaved={(r) => setList((l) => l.map((x) => (x.id === r.id ? r : x)))} />)}
        {rows.length === 0 && <p className="muted">{t('search.nothing')}</p>}
      </div>
    </>
  );
}

function PhotoAudit() {
  const { t, tr } = useApp();
  const [a, setA] = useState(null);
  useEffect(() => { get('/api/admin/photo-audit').then(setA); }, []);
  if (!a) return <Spinner />;
  const Row = ({ x }) => <tr><td><Link to={`/admin/products/${x.productId}`}>{tr(x.name)}</Link></td><td>{x.brand}</td><td><ColorDot hex={x.hex} size="sm" /> {tr(x.color)}</td></tr>;
  return (
    <>
      <h1>{t('admin.photos')}</h1>
      <p className="muted">{t('admin.auditIntro')}</p>
      <div className="stat-grid">
        <div className="stat"><small>{t('admin.audit.total')}</small><strong>{a.total}</strong></div>
        {['exact', 'brand', 'similar'].map((m) => <div key={m} className="stat"><small><span className={`match-dot m-${m}`} /> {t(`match.${m}`)}</small><strong>{a.byMatch?.[m] || 0}</strong></div>)}
        <div className="stat"><small>{t('admin.audit.missing')}</small><strong className={a.noImages.length ? 'danger' : ''}>{a.noImages.length}</strong></div>
        <div className="stat"><small>{t('admin.audit.unverified')}</small><strong>{a.unverified.length}</strong></div>
      </div>
      <div className="card"><h3>{t('admin.audit.rules')}</h3>
        <ul className="check-list">{['exact', 'brand', 'similar', 'rejected'].map((m) => <li key={m}><span className={`match-dot m-${m}`} /> <strong>{t(`match.${m}`)}</strong> — {t(`match.${m}.text`)}</li>)}</ul>
      </div>
      {a.noImages.length > 0 && <div className="card"><h3>{t('admin.audit.missing')}</h3><table className="table"><tbody>{a.noImages.map((x, i) => <Row key={i} x={x} />)}</tbody></table></div>}
      {a.needOfficial?.length > 0 && (
        <div className="card"><h3>{t('admin.audit.needOfficial')}</h3><p className="muted small">{t('admin.audit.needOfficialText')}</p>
          <div className="table-wrap"><table className="table"><tbody>{a.needOfficial.map((x, i) => (
            <tr key={i}><td>{x.image && <img src={x.image} alt="" className="thumb" />}</td><td><Link to={`/admin/products/${x.productId}`}>{tr(x.name)}</Link></td><td>{x.brand}</td><td><ColorDot hex={x.hex} size="sm" /> {tr(x.color)}</td><td><span className={`match-badge static m-${x.match}`}>{t(`match.${x.match}`)}</span></td></tr>
          ))}</tbody></table></div>
        </div>
      )}
      {a.generatedOnly.length > 0 && <div className="card"><h3>{t('admin.audit.generated')}</h3><p className="muted small">{t('admin.audit.generatedText')}</p>
        <div className="table-wrap"><table className="table"><tbody>{a.generatedOnly.map((x, i) => <Row key={i} x={x} />)}</tbody></table></div>
      </div>}
    </>
  );
}
