'use client';

import { useState, useEffect } from 'react';
import { CreditCard, X, ArrowRight, ShieldCheck, Calendar } from 'lucide-react';
import { formatCentsToEuros } from '@/lib/payments/plans';
import { useRetreatPricing } from '@/hooks/useRetreatPricing';

interface PackageProps {
  onEnquire: () => void;
}

export default function Package({ onEnquire }: PackageProps) {
  const [installmentModalOpen, setinstallmentModalOpen] = useState(false);
  const retreatPricing = useRetreatPricing();

  useEffect(() => {
    if (!installmentModalOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setinstallmentModalOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [installmentModalOpen]);

  return (
    <section
      id="package"
      className="relative bg-near-black px-6 py-32 md:px-12 md:py-48 grain overflow-hidden"
    >
      <div className="mx-auto max-w-[1050px] text-center relative z-10">

        {/* Header */}
        <div className="mb-12 md:mb-16">
          <p className="reveal mb-6 font-sans text-[10px] md:text-[11px] font-medium uppercase tracking-[0.28em] text-[#E6DCC8]/75">
            The Retreat
          </p>
          <h2 className="reveal reveal-delay-1 font-serif text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-medium tracking-[-0.025em] text-[#F1EEE7]">
            <span className="whitespace-nowrap">
              <span className="font-sans font-light tracking-normal">11</span> Nights
            </span>{' '}
            <span className="font-light text-[#E6DCC8]/50">/</span>{' '}
            <span className="whitespace-nowrap">
              <span className="font-sans font-light tracking-normal">12</span> Days
            </span>
          </h2>
        </div>

        {/* Subtle Divider */}
        <div className="reveal reveal-delay-2 mx-auto mb-16 h-[1px] w-16 bg-[#E6DCC8]/30 md:mb-20" />

        {/* Early Bird Pricing Area */}
        <div className="reveal reveal-delay-3 flex flex-col items-center mb-24 md:mb-32">

          <div className="inline-flex items-center justify-center border border-[#E6DCC8]/20 px-6 py-2 mb-8">
            <span className="font-sans text-[10px] font-medium uppercase tracking-[0.25em] text-[#E6DCC8]/90">
              {retreatPricing.tier === 'early_bird' ? 'Early Bird' : 'Standard'}
            </span>
          </div>

          <h3 className="mb-8 font-serif text-2xl font-light text-[#F1EEE7] md:text-3xl">
            Reserve Your Journey
          </h3>

          <div className="mb-6 flex flex-col items-center">
            <span className="font-serif text-6xl md:text-7xl lg:text-8xl font-medium tracking-tight text-[#F1EEE7] mb-2 sm:mb-3">
              {retreatPricing.ready ? formatCentsToEuros(retreatPricing.fullPaymentCents) : 'Loading…'}
            </span>

            {/* Subtle installment Payment Message */}
            <div className="mb-4 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center font-sans text-[11px] sm:text-[12px] md:text-[13px] text-[#EBE7DE]/80">
              <span className="inline-flex items-center gap-1.5 font-light text-[#EBE7DE]/75">
                <CreditCard size={13} strokeWidth={1.4} className="text-[#DFC498] shrink-0" />
                Flexible installment options available
              </span>
              <span className="text-[#E6DCC8]/30 hidden sm:inline">&middot;</span>
              <button
                type="button"
                onClick={() => setinstallmentModalOpen(true)}
                className="group/btn inline-flex items-center gap-1 text-[#DFC498] hover:text-[#F1EEE7] transition-colors underline underline-offset-4 decoration-[#DFC498]/40 hover:decoration-[#DFC498] cursor-pointer font-normal py-0.5"
              >
                <span>View payment options</span>
                <span className="transition-transform duration-300 group-hover/btn:translate-x-0.5">&rarr;</span>
              </button>
            </div>

            <span className="font-sans text-[11px] md:text-[12px] uppercase tracking-[0.15em] text-[#E6DCC8]/80 mb-2">
              {retreatPricing.tier === 'early_bird' ? 'Early Bird Rate' : 'Standard Rate'}
            </span>
            {retreatPricing.tier === 'early_bird' && <span className="font-sans text-[12px] md:text-[13px] font-light text-[#EBE7DE]/60">
              Available through 31 December 2026
            </span>}
          </div>

          {retreatPricing.tier === 'early_bird' && <div className="mb-10">
            <span className="font-serif text-2xl md:text-3xl font-light text-[#F1EEE7] line-through decoration-antique-gold/80 decoration-[2px]">
              Standard Rate &euro;2,350
            </span>
          </div>}

          {retreatPricing.tier === 'early_bird' && <p className="max-w-md font-sans text-[13px] md:text-[14px] font-light leading-relaxed text-[#EBE7DE]/70 mb-8">
            Secure the Early Bird rate before 1 January and save &euro;450 on your Retreat.
          </p>}

          <button
            onClick={onEnquire}
            className="group inline-flex h-[56px] items-center justify-center gap-3 border border-[#E6DCC8]/35 bg-transparent px-10 transition-all duration-700 hover:border-antique-gold hover:bg-[#E6DCC8]/10"
          >
            <span className="font-sans text-[10px] md:text-[11px] font-medium uppercase tracking-[0.2em] text-[#F1EEE7] transition-colors duration-700 group-hover:text-white">
              Reserve your Spot
            </span>
            <span className="font-sans text-[#E6DCC8]/70 transition-transform duration-700 group-hover:translate-x-1 group-hover:text-white">
              &rarr;
            </span>
          </button>

        </div>

      </div>

      {/* installment Payment Options Modal */}
      {installmentModalOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/80 backdrop-blur-sm p-4 md:p-6"
          onClick={() => setinstallmentModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="installment-modal-title"
        >
          <div
            className="relative my-auto w-full max-w-xl border border-[#E6DCC8]/25 bg-gradient-to-b from-[#141416] to-[#0E0E10] p-6 text-left shadow-2xl md:p-9"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Corner Accents */}
            <div className="absolute left-0 top-0 h-6 w-6 border-l border-t border-[#E6DCC8]/40" />
            <div className="absolute right-0 top-0 h-6 w-6 border-r border-t border-[#E6DCC8]/40" />
            <div className="absolute bottom-0 left-0 h-6 w-6 border-b border-l border-[#E6DCC8]/40" />
            <div className="absolute bottom-0 right-0 h-6 w-6 border-b border-r border-[#E6DCC8]/40" />

            {/* Close button */}
            <button
              onClick={() => setinstallmentModalOpen(false)}
              className="absolute right-5 top-5 text-[#EBE7DE]/50 transition-colors hover:text-[#F1EEE7]"
              aria-label="Close payment options"
            >
              <X size={18} strokeWidth={1.5} />
            </button>

            {/* Header */}
            <p className="font-sans text-[10px] uppercase font-medium tracking-[0.25em] text-[#E6DCC8]/80 mb-2">
              Payment Options &middot; Heart of the Himalayas
            </p>
            <h3 id="installment-modal-title" className="font-serif text-2xl md:text-3xl font-light text-[#F1EEE7] mb-3">
              Flexible installment Plans
            </h3>
            <p className="font-sans text-[13px] font-light leading-relaxed text-[#EBE7DE]/70 mb-6">
              Reserve your place with an initial booking deposit and pay the remaining balance in scheduled installments before departure.
            </p>

            {/* Early Bird Schedule Card */}
            <div className="border border-[#E6DCC8]/20 bg-[#101012] p-5 mb-5">
              <div className="flex items-center justify-between border-b border-[#E6DCC8]/10 pb-3 mb-4">
                <div>
                  <span className="font-serif text-lg font-normal text-[#F1EEE7]">Early Bird installment Plan</span>
                  <span className="block font-sans text-[11px] text-[#DFC498]">Book by 31 December 2026</span>
                </div>
                <div className="text-right">
                  <span className="font-serif text-xl text-[#F1EEE7]">&euro;1,980</span>
                  <span className="block font-sans text-[10px] text-[#EBE7DE]/50">Total (&euro;660 &times; 3)</span>
                </div>
              </div>

              <div className="space-y-3 font-sans text-[12px] text-[#EBE7DE]/80">
                <div className="flex justify-between items-center">
                  <span className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#DFC498]" />
                    1st Payment &middot; Deposit
                  </span>
                  <span className="text-[#EBE7DE]/60">Due at booking</span>
                  <span className="font-medium text-[#F1EEE7]">&euro;660</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#DFC498]" />
                    2nd Payment
                  </span>
                  <span className="text-[#EBE7DE]/60">28 February 2027</span>
                  <span className="font-medium text-[#F1EEE7]">&euro;660</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#DFC498]" />
                    Final Payment
                  </span>
                  <span className="text-[#EBE7DE]/60">30 March 2027</span>
                  <span className="font-medium text-[#F1EEE7]">&euro;660</span>
                </div>
              </div>
            </div>

            {/* Summary Comparison */}
            <div className="grid grid-cols-2 gap-3 mb-5 font-sans text-[11px]">
              <div className="border border-[#E6DCC8]/10 bg-[#101012]/60 p-3">
                <span className="text-[#EBE7DE]/50 block uppercase tracking-wider text-[9px] mb-1">Full Payment</span>
                <span className="font-serif text-[15px] text-[#F1EEE7] block">&euro;1,900</span>
                <span className="text-[#EBE7DE]/60 text-[10px]">Early Bird rate paid in full</span>
              </div>
              <div className="border border-[#E6DCC8]/10 bg-[#101012]/60 p-3">
                <span className="text-[#EBE7DE]/50 block uppercase tracking-wider text-[9px] mb-1">Standard (From Jan 1)</span>
                <span className="font-serif text-[15px] text-[#F1EEE7] block">&euro;2,430</span>
                <span className="text-[#EBE7DE]/60 text-[10px]">3 &times; &euro;810 scheduled payments</span>
              </div>
            </div>

            {/* Clarity notes */}
            <div className="border-t border-[#E6DCC8]/10 pt-4 mb-6 space-y-2 font-sans text-[11px] leading-relaxed text-[#EBE7DE]/60">
              <p>&bull; <strong>Deposit is part of total:</strong> The &euro;660 deposit is your first installment, non-refundable</p>
              <p>&bull; <strong>Booking deadline:</strong> installment options are available for bookings confirmed by 28 February 2027.</p>
              <p>&bull; <strong>Manual payments:</strong> We do not automatically charge your payment method; future installmentsare paid manually by their deadlines.</p>
            </div>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => {
                  setinstallmentModalOpen(false);
                  onEnquire();
                }}
                className="flex-1 flex h-[48px] items-center justify-center gap-2 border border-[#E6DCC8]/40 bg-[#E6DCC8]/10 text-xs uppercase tracking-[0.18em] font-medium text-[#F1EEE7] transition-all hover:bg-[#E6DCC8]/20"
              >
                <span>Continue to Booking</span>
                <ArrowRight size={14} />
              </button>
              <button
                type="button"
                onClick={() => setinstallmentModalOpen(false)}
                className="border border-[#E6DCC8]/20 px-5 h-[48px] text-[11px] uppercase tracking-[0.15em] text-[#EBE7DE]/60 hover:text-[#F1EEE7] transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
