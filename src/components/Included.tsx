import { includedItems, notIncludedItems } from '@/data/nepal-pilgrimage-details';

export default function Included() {
  return (
    <section className="relative bg-charcoal px-6 py-32 md:px-12 md:py-48">
      <div className="mx-auto max-w-[1200px]">
        {/* What is Included */}
        <div className="grid gap-16 lg:grid-cols-2 lg:gap-24">
          {/* Left */}
          <div className="flex flex-col justify-center">
            <p className="reveal mb-6 text-[11px] uppercase tracking-ultra text-antique-gold">
              What is Included
            </p>
            <h2 className="reveal reveal-delay-1 font-serif text-4xl font-light leading-[1.15] text-ivory md:text-5xl lg:text-6xl">
              Everything is <span className="whitespace-nowrap">taken care of.</span>
              <br />
              <span className="text-stone/60 italic">
                So you can be fully present.
              </span>
            </h2>
            <p className="reveal reveal-delay-2 mt-8 max-w-md text-sm font-light leading-relaxed text-stone/55">
              From accommodation and meals to transportation, trekking support, and our daily practices — we take care of the details so you can focus on the journey.
            </p>
          </div>
          {/* Right */}
          <div className="flex flex-col justify-center">
            <ul className="space-y-0">
              {includedItems.map((item, i) => (
                <li
                  key={item.title}
                  className={`reveal reveal-delay-${Math.min(i + 1, 5)} group flex items-start justify-between gap-6 border-b border-antique-gold/10 py-5 transition-colors hover:border-antique-gold/30`}
                >
                  <div className="transition-transform duration-500 group-hover:translate-x-2">
                    <span className="font-serif text-lg font-light text-ivory md:text-xl block">
                      {item.title}
                    </span>
                    {item.note && (
                      <p className="mt-2 font-sans text-xs md:text-[13px] font-light leading-relaxed text-stone/60">
                        {item.note}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 pt-1 text-[10px] uppercase tracking-wide-sm text-antique-gold/50">
                    Included
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* What is Not Included */}
        <div className="mt-24 border-t border-antique-gold/15 pt-20 md:mt-32 md:pt-28">
          <div className="grid gap-16 lg:grid-cols-2 lg:gap-24">
            {/* Left */}
            <div className="flex flex-col justify-center">
              <p className="reveal mb-6 text-[11px] uppercase tracking-ultra text-antique-gold/70">
                What is Not Included
              </p>
              <h3 className="reveal reveal-delay-1 font-serif text-4xl font-light leading-[1.15] text-ivory md:text-5xl lg:text-6xl">
                Clarity for your <br />
                <span className="text-stone/60 italic">peace of mind.</span>
              </h3>
              <p className="reveal reveal-delay-2 mt-8 max-w-md text-sm font-light leading-relaxed text-stone/55">
                To help you prepare your journey comfortably and avoid surprises, please review the personal arrangements and expenses not covered in the retreat fee.
              </p>
            </div>
            {/* Right */}
            <div className="flex flex-col justify-center">
              <ul className="space-y-0">
                {notIncludedItems.map((item, i) => (
                  <li
                    key={item}
                    className={`reveal reveal-delay-${Math.min(i + 1, 5)} group flex items-start justify-between gap-6 border-b border-antique-gold/10 py-5 transition-colors hover:border-antique-gold/30`}
                  >
                    <div className="transition-transform duration-500 group-hover:translate-x-2">
                      <span className="font-serif text-lg font-light text-ivory md:text-xl block leading-snug">
                        {item}
                      </span>
                    </div>
                    <span className="shrink-0 pt-1 text-[10px] uppercase tracking-wide-sm text-stone/40">
                      Not Included
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
