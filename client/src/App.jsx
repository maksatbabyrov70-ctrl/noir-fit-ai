import React, { useEffect, useState } from 'react';
import { AppProvider, useApp } from './lib/store.jsx';
import { useLocation, matchRoute, Link } from './lib/router.jsx';
import { Header, Footer } from './components/Layout.jsx';
import { Toasts, Empty } from './components/Ui.jsx';
import Home from './pages/Home.jsx';
import Catalog from './pages/Catalog.jsx';
import Product from './pages/Product.jsx';
import { BrandsPage, BrandPage } from './pages/Brands.jsx';
import { CartPage, CheckoutPage, OrderPage } from './pages/Shop.jsx';
import { AuthPage, AccountPage } from './pages/Account.jsx';
import { TryOnLanding, ProductQrLanding, MobileSession, MobileTryOn } from './pages/TryOn.jsx';
import AdminPage from './pages/Admin.jsx';

function DemoBanner() {
  const { t } = useApp();
  const [hidden, setHidden] = useState(() => { try { return sessionStorage.getItem('noir_demo_banner') === '0'; } catch { return false; } });
  if (!window.__NOIR_DEMO || hidden) return null;
  const close = () => { setHidden(true); try { sessionStorage.setItem('noir_demo_banner', '0'); } catch { /* приватный режим */ } };
  return (
    <div className="demo-banner">
      <span>{t('demo.banner')}</span>
      <button onClick={() => { window.__NOIR_DEMO_RESET(); window.location.reload(); }}>{t('demo.reset')}</button>
      <button className="demo-x" onClick={close} aria-label={t('common.close')}>✕</button>
    </div>
  );
}

function NotFound() {
  const { t } = useApp();
  return <div className="container page"><Empty title={t('err.NOT_FOUND')} text="404" action={<Link to="/" className="btn">{t('nav.home')}</Link>} /></div>;
}

const ROUTES = [
  ['/', Home],
  ['/catalog', Catalog],
  ['/product/:slug', Product],
  ['/brands', BrandsPage],
  ['/brands/:slug', BrandPage],
  ['/cart', CartPage],
  ['/checkout', CheckoutPage],
  ['/order/:number', OrderPage],
  ['/login', (p) => <AuthPage mode="login" {...p} />],
  ['/register', (p) => <AuthPage mode="register" {...p} />],
  ['/account', AccountPage],
  ['/account/:tab', AccountPage],
  ['/tryon', TryOnLanding],
  ['/tryon/:slug', TryOnLanding],
  ['/p/:slug', ProductQrLanding],
  ['/m/:token', MobileSession],
  ['/m/:token/tryon', MobileTryOn],
  ['/admin', AdminPage],
  ['/admin/:tab', AdminPage],
  ['/admin/:tab/:id', AdminPage],
];

function Shell() {
  const { path } = useLocation();
  const { t } = useApp();
  const m = matchRoute(ROUTES, path);
  const Comp = m ? m.Comp : NotFound;
  const fullscreen = /^\/m\/[^/]+\/tryon/.test(path);
  const bare = path.startsWith('/m/') || path.startsWith('/admin');
  useEffect(() => {
    const titles = { '/': 'NOIR FIT AI', '/catalog': t('nav.catalog'), '/brands': t('nav.brands'), '/cart': t('cart.title'), '/checkout': t('checkout.title'), '/tryon': t('nav.tryon') };
    document.title = titles[path] ? `${titles[path] === 'NOIR FIT AI' ? '' : titles[path] + ' — '}NOIR FIT AI` : 'NOIR FIT AI';
  }, [path, t]);
  return (
    <>
      {!fullscreen && <Header />}
      <main className={fullscreen ? 'main-full' : 'main'} key={path.split('/')[1]}>
        <Comp params={m ? m.params : {}} />
      </main>
      {!fullscreen && !bare && <Footer />}
      <DemoBanner />
      <Toasts />
    </>
  );
}

export default function App() {
  return <AppProvider><Shell /></AppProvider>;
}
