import { Anek_Latin, Saira_Stencil } from 'next/font/google';
import './globals.css';

const text = Anek_Latin({ subsets: ['latin', 'latin-ext'], axes: ['wdth'], variable: '--font-text' });
const stencil = Saira_Stencil({ subsets: ['latin'], weight: '800', adjustFontFallback: false, variable: '--font-stencil' });

export const metadata = {
  title: 'Rice Bran Ledger',
  robots: 'noindex',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Rice Bran', statusBarStyle: 'default' },
  formatDetection: { telephone: false }, // or iPhones turn amounts into phone links
};
export const viewport = { themeColor: '#12392b', viewportFit: 'cover' };

export default function Layout({ children }) {
  return <html lang="en" className={`${text.variable} ${stencil.variable}`}><body>{children}</body></html>;
}
