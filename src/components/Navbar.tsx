'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X, ChevronDown, ChevronRight, Globe, Sparkles } from 'lucide-react';
import { useLanguage, LANGUAGES, Language } from '@/context/LanguageContext';

interface NavbarProps {
  onEnquire: () => void;
}

const retreatLinks = [
  { label: 'The Retreat', href: '#intro' },
  { label: 'Journey', href: '#journey' },
  { label: 'Experiences', href: '#experiences' },
  { label: 'Package', href: '#package' },
  { label: 'FAQs', href: '#faq' },
];

export default function Navbar({ onEnquire }: NavbarProps) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const pathname = usePathname();
  const { language, setLanguage } = useLanguage();
  const currentLangObj = LANGUAGES.find((item) => item.code === language) || LANGUAGES[0];

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 50);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [menuOpen]);

  useEffect(() => {
    setMenuOpen(false);
    setLangMenuOpen(false);
  }, [pathname]);

  const isHome = pathname === '/';
  const isIvorySurface = isHome && scrolled;
  const headerSurface = isIvorySurface
    ? 'bg-[#F5F1E8]/95 backdrop-blur-md border-b border-[#E8DFD0]/80 py-3.5 shadow-sm text-[#2D3528]'
    : scrolled
      ? 'bg-near-black/90 backdrop-blur-md border-b border-antique-gold/15 py-4 shadow-2xl text-ivory'
      : 'bg-gradient-to-b from-black/60 via-black/20 to-transparent pt-6 pb-6 text-ivory';

  return (
    <>
      <header className={`fixed top-0 left-0 right-0 z-50 transition-all duration-700 ${headerSurface}`}>
        <nav className="mx-auto flex w-full items-center justify-between px-6 md:px-12 max-w-[1400px]">
          <Link href="/pilgrimages/nepal" className={`group flex items-center gap-2 font-serif text-xl md:text-2xl font-light tracking-wide transition-colors ${isIvorySurface ? 'text-[#2D3528] hover:text-[#70765A]' : 'text-ivory hover:text-antique-gold'}`}>
            <span className={`inline-block font-serif italic text-lg transition-transform group-hover:scale-110 ${isIvorySurface ? 'text-[#70765A]' : 'text-antique-gold'}`}>✦</span>
            <span>JustPrem</span>
          </Link>

          <div className="hidden items-center gap-7 lg:flex">
            <div className="flex items-center gap-6">
              {retreatLinks.map((item) => (
                <a key={item.href} href={item.href} className={`text-[11px] uppercase font-medium tracking-[0.16em] transition-colors ${isIvorySurface ? 'text-[#2D3528]/80 hover:text-[#2D3528]' : 'text-ivory/80 hover:text-ivory'}`}>
                  {item.label}
                </a>
              ))}
            </div>

            <div className={`relative border-l pl-6 ${isIvorySurface ? 'border-[#E8DFD0]' : 'border-antique-gold/20'}`}>
              <button onClick={() => setLangMenuOpen((open) => !open)} className={`flex items-center gap-2 text-[11px] uppercase font-medium tracking-[0.16em] ${isIvorySurface ? 'text-[#2D3528]/75 hover:text-[#2D3528]' : 'text-ivory/70 hover:text-ivory'}`} aria-label="Select language">
                <Globe size={13} /> <span>{currentLangObj.code.toUpperCase()}</span><ChevronDown size={11} />
              </button>
              {langMenuOpen && (
                <div className={`absolute top-full right-0 mt-3 w-44 rounded-sm border p-2 backdrop-blur-xl shadow-2xl ${isIvorySurface ? 'bg-[#F5F1E8] border-[#E8DFD0] text-[#2D3528]' : 'bg-near-black/95 border-antique-gold/20 text-ivory'}`}>
                  {LANGUAGES.map((lang) => (
                    <button key={lang.code} onClick={() => { setLanguage(lang.code as Language); setLangMenuOpen(false); }} className="w-full text-left px-3 py-2 text-xs hover:text-antique-gold">
                      {lang.label} <span className="ml-2 text-[10px] opacity-50">{lang.code.toUpperCase()}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button onClick={onEnquire} className={`group inline-flex items-center gap-2 px-4 py-2 text-[11px] uppercase font-medium tracking-[0.16em] transition-all rounded-sm ${isIvorySurface ? 'border border-[#38392E]/40 text-[#2D3528] hover:bg-[#38392E] hover:text-[#F5F1E8]' : 'border border-antique-gold/40 text-ivory hover:border-antique-gold hover:bg-antique-gold/10'}`}>
              <span>Reserve your spot</span><Sparkles size={12} className="text-antique-gold" />
            </button>
          </div>

          <button onClick={() => setMenuOpen(true)} className={`p-2 lg:hidden ${isIvorySurface ? 'text-[#2D3528]' : 'text-ivory'}`} aria-label="Open navigation menu">
            <Menu size={24} strokeWidth={1.5} />
          </button>
        </nav>
      </header>

      <div className={`fixed inset-0 z-[60] bg-near-black transition-opacity duration-500 lg:hidden ${menuOpen ? 'opacity-100 pointer-events-auto' : 'pointer-events-none opacity-0'}`} aria-hidden={!menuOpen}>
        <div className="flex items-center justify-between px-6 py-6 border-b border-antique-gold/10">
          <Link href="/pilgrimages/nepal" className="font-serif text-2xl font-light text-ivory" onClick={() => setMenuOpen(false)}>JustPrem</Link>
          <button onClick={() => setMenuOpen(false)} className="text-ivory p-2 hover:text-antique-gold" aria-label="Close menu"><X size={24} strokeWidth={1.5} /></button>
        </div>
        <div className="h-[calc(100vh-80px)] overflow-y-auto px-6 pt-6 pb-12 flex flex-col justify-between">
          <ul className="flex flex-col gap-1">
            {retreatLinks.map((item) => (
              <li key={item.href} className="border-b border-antique-gold/10">
                <a href={item.href} onClick={() => setMenuOpen(false)} className="flex items-center justify-between py-4 font-serif text-2xl font-light text-ivory hover:text-antique-gold">
                  <span>{item.label}</span><ChevronRight size={18} className="text-antique-gold/60" />
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-8 pt-6 border-t border-antique-gold/10 flex flex-col gap-4">
            <button onClick={() => { setMenuOpen(false); onEnquire(); }} className="w-full py-3 border border-antique-gold text-center font-serif text-lg text-ivory bg-antique-gold/10">Reserve your spot</button>
            <div className="flex items-center justify-between pt-2 text-xs text-stone/60">
              <span>Language:</span>
              <div className="flex gap-2">{LANGUAGES.map((lang) => (
                <button key={lang.code} onClick={() => setLanguage(lang.code as Language)} className={`px-2 py-1 text-[10px] uppercase border ${language === lang.code ? 'border-antique-gold text-antique-gold' : 'border-stone/20 text-stone/40'}`}>{lang.code}</button>
              ))}</div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
