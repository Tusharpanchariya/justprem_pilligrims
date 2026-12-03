import { useEffect, useState } from 'react';
import mainPageBg from '../../assets/nepal_natureimages/main_page.webp';
import { withBasePath } from '@/lib/public-assets';

interface NepalHeroProps {
  onEnquire: () => void;
}

export default function NepalHero({ onEnquire }: NepalHeroProps) {
  const [scrollY, setScrollY] = useState(0);

  useEffect(() => {
    const onScroll = () => setScrollY(window.scrollY);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const scale = 1 + Math.min(scrollY / 3000, 0.15);
  const opacity = Math.max(1 - scrollY / 600, 0);

  return (
    <section id="hero" className="relative min-h-[90vh] md:min-h-[92vh] w-full overflow-hidden grain flex flex-col justify-start pt-[18vh] md:pt-[22vh]">
      {/* Background image with slow zoom + scroll scale */}
      <div
        className="absolute inset-0"
        style={{
          transform: `scale(${scale})`,
          transition: 'transform 0.1s linear',
        }}
      >
        <img
          src={withBasePath(mainPageBg.src)}
          alt="Himalayan snow peak at sunrise"
          className="h-full w-full object-cover"
          style={{ animation: 'slowZoom 25s ease-out forwards' }}
          fetchPriority="high"
        />
      </div>

      {/* Cinematic overlays */}
      <div className="absolute inset-0 bg-black/10" />
      <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#101012] via-[#101012]/40 to-transparent" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.2)_0%,transparent_70%)]" />

      {/* Content */}
      <div
        className="relative z-10 flex flex-col items-center px-6 text-center w-full max-w-[90%] md:max-w-[75%] mx-auto"
        style={{ opacity, transform: `translateY(${scrollY * 0.15}px)` }}
      >
        {/* Highlighted Journey Dates & Duration */}
        <p className="reveal font-sans text-[12px] sm:text-[15px] md:text-[16.5px] font-medium uppercase tracking-[0.22em] sm:tracking-[0.24em] text-[#FFFDF9] mb-8 md:mb-10 drop-shadow-[0_2px_14px_rgba(0,0,0,0.9)] flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-3">
          <span className="whitespace-nowrap">24 April &ndash; 5 May 2027</span>
          <span className="text-[#DFC498] font-normal tracking-[0.2em] whitespace-nowrap">
            11 NIGHTS / 12 DAYS
          </span>
        </p>

        <h1 className="reveal reveal-delay-1 font-serif font-medium text-[#F1EEE7] text-[clamp(52px,7vw,108px)] leading-[0.95] tracking-[-0.025em] mb-[48px]">
          Heart of the Himalayas
        </h1>

        <p className="reveal reveal-delay-3 font-sans text-[15px] md:text-[18px] font-normal leading-[1.55] max-w-[620px] text-[#F5F2EB]/82 mb-[72px]">
          Sometimes the best thing we can do is step away from our usual lives and take a different path.
          A path through the mountains, towards sacred places, surrounded by nature and the spirit of pilgrimage
        </p>

        <div className="reveal reveal-delay-5 flex flex-col items-center justify-center gap-5">
          <button
            onClick={onEnquire}
            className="flex items-center justify-center h-[52px] px-8 md:px-10 border border-[#E6DCC8]/30 bg-black/10 backdrop-blur-sm transition-colors duration-500 hover:bg-white/5 font-sans text-[10px] md:text-[11px] uppercase font-medium tracking-[0.18em] text-ivory"
          >
            Reserve your Spot
          </button>

          <a
            href="#intro"
            className="group flex items-center gap-2 font-sans text-[10px] md:text-[11px] uppercase font-medium tracking-[0.18em] text-[#EBE7DE]/80 transition-colors duration-500 hover:text-ivory"
          >
            Explore the Retreat
            <span className="inline-block transition-transform duration-500 group-hover:translate-y-0.5">
              &#8595;
            </span>
          </a>
        </div>
      </div>

      {/* Scroll indicator */}
      <div
        className="absolute bottom-0 left-1/2 -translate-x-1/2 z-10"
        style={{ opacity }}
      >
        <div className="flex h-12 w-[1px] justify-center bg-[#E6DCC8]/30">
          <div className="h-4 w-[1px] animate-bounce bg-[#E6DCC8]/70" />
        </div>
      </div>
    </section>
  );
}
