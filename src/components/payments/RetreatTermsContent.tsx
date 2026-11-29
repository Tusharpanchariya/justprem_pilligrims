import React from 'react';

export default function RetreatTermsContent() {
  return (
    <div className="font-sans text-[14px] leading-relaxed text-[#242320] sm:text-[15px]">
      {/* Header */}
      <div className="border-b border-[#aaa794]/60 pb-5 mb-7">
        <h2 className="font-bold text-xl sm:text-2xl text-[#1f1e1b] tracking-tight">
          Heart of the Himalayas – Nepal Retreat
        </h2>
        <p className="font-bold text-xs sm:text-sm text-[#3b3a35] mt-1.5 tracking-wide">
          24 April – 5 May 2027 | 11 Nights / 12 Days
        </p>
      </div>

      {/* Intro Welcome with Distinct Paragraph Spacing */}
      <div className="space-y-4 mb-8 text-[#2e2d29]">
        <p>
          Welcome to Heart of the Himalayas. We are delighted that you are considering joining us on
          this journey through Nepal&apos;s sacred landscapes.
        </p>
        <p>
          Please read these Terms &amp; Conditions carefully before making your reservation. By
          submitting a booking and paying the required deposit, you acknowledge that you have read,
          understood and agreed to these terms.
        </p>
      </div>

      {/* 1. Booking and Reservation */}
      <section className="mb-7">
        <h3 className="font-bold text-base sm:text-lg text-[#1f1e1b] mb-3">
          1. Booking and Reservation
        </h3>
        <div className="space-y-3">
          <p>
            <strong className="font-bold text-[#1f1e1b]">(a)</strong> Your booking is confirmed once
            we have received your required deposit and you have accepted these Terms &amp; Conditions.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(b)</strong> Places are limited, and
            reservations are accepted on a first-come, first-served basis, subject to availability.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(c)</strong> The booking deposit is
            non-refundable and non-transferable. Please ensure that your travel dates and personal
            availability are confirmed before making your reservation.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(d)</strong> By booking, you confirm that you
            are physically and mentally prepared to participate in a retreat involving trekking,
            mountain travel, walking at altitude and group activities.
          </p>
        </div>
      </section>

      {/* 2. Retreat Price and Payment Terms */}
      <section className="mb-7">
        <h3 className="font-bold text-base sm:text-lg text-[#1f1e1b] mb-3">
          2. Retreat Price and Payment Terms
        </h3>

        <div className="space-y-3">
          <p>
            <strong className="font-bold text-[#1f1e1b]">(a) Retreat Prices</strong>
          </p>
          <p>
            The retreat price is per person and depends on the booking date and selected payment
            method.
          </p>

          {/* Table 1: Retreat Prices */}
          <div className="my-4 overflow-x-auto rounded border border-[#1f1e1b]/80 bg-[#f4f2ea]/60 shadow-xs">
            <table className="w-full min-w-[300px] sm:min-w-[420px] border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#1f1e1b]/80 bg-[#1f1e1b]/5">
                  <th className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 text-left font-bold text-[#1f1e1b]">
                    Booking period
                  </th>
                  <th className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 text-right font-bold text-[#1f1e1b]">
                    Full payment
                  </th>
                  <th className="p-2.5 sm:p-3 text-right font-bold text-[#1f1e1b]">
                    installment plan
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-[#1f1e1b]/80">
                  <td className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 text-[#1f1e1b]">
                    Early Bird (until 31 December 2026)
                  </td>
                  <td className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 text-right font-medium text-[#1f1e1b]">
                    &euro;1,900
                  </td>
                  <td className="p-2.5 sm:p-3 text-right font-medium text-[#1f1e1b]">&euro;1,980</td>
                </tr>
                <tr>
                  <td className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 text-[#1f1e1b]">
                    Standard (from 1 January 2027)
                  </td>
                  <td className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 text-right font-medium text-[#1f1e1b]">
                    &euro;2,350
                  </td>
                  <td className="p-2.5 sm:p-3 text-right font-medium text-[#1f1e1b]">&euro;2,430</td>
                </tr>
              </tbody>
            </table>
          </div>

          <p>
            <strong className="font-bold text-[#1f1e1b]">(b) Full Payment Option</strong>
          </p>
          <p>
            Participants choosing the full payment option must pay the entire retreat fee at the
            time of booking.
          </p>

          <p>
            <strong className="font-bold text-[#1f1e1b]">(c) installment Payment Option</strong>
          </p>
          <p>Participants may choose to pay in three equal installments:</p>

          {/* Table 2: installment Payment Option */}
          <div className="my-4 overflow-x-auto rounded border border-[#1f1e1b]/80 bg-[#f4f2ea]/60 shadow-xs">
            <table className="w-full min-w-[300px] sm:min-w-[420px] border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#1f1e1b]/80 bg-[#1f1e1b]/5">
                  <th className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 text-left font-bold text-[#1f1e1b]">
                    Payment deadline
                  </th>
                  <th className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 text-right font-bold text-[#1f1e1b]">
                    Early Bird
                  </th>
                  <th className="p-2.5 sm:p-3 text-right font-bold text-[#1f1e1b]">Standard</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-[#1f1e1b]/80">
                  <td className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 text-[#1f1e1b]">
                    First installment &ndash; At booking
                  </td>
                  <td className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 text-right font-medium text-[#1f1e1b]">
                    &euro;660
                  </td>
                  <td className="p-2.5 sm:p-3 text-right font-medium text-[#1f1e1b]">&euro;810</td>
                </tr>
                <tr className="border-b border-[#1f1e1b]/80">
                  <td className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 text-[#1f1e1b]">
                    Second installment &ndash; 28 February 2027
                  </td>
                  <td className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 text-right font-medium text-[#1f1e1b]">
                    &euro;660
                  </td>
                  <td className="p-2.5 sm:p-3 text-right font-medium text-[#1f1e1b]">&euro;810</td>
                </tr>
                <tr className="border-b border-[#1f1e1b]/80">
                  <td className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 text-[#1f1e1b]">
                    Final installment &ndash; 30 March 2027
                  </td>
                  <td className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 text-right font-medium text-[#1f1e1b]">
                    &euro;660
                  </td>
                  <td className="p-2.5 sm:p-3 text-right font-medium text-[#1f1e1b]">&euro;810</td>
                </tr>
                <tr className="bg-[#1f1e1b]/5 font-bold">
                  <td className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 font-bold text-[#1f1e1b]">
                    Total
                  </td>
                  <td className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 text-right font-bold text-[#1f1e1b]">
                    &euro;1,980
                  </td>
                  <td className="p-2.5 sm:p-3 text-right font-bold text-[#1f1e1b]">&euro;2,430</td>
                </tr>
              </tbody>
            </table>
          </div>

          <p>The first installment is required to secure the reservation.</p>

          <p>
            <strong className="font-bold text-[#1f1e1b]">(d) installment Deadlines</strong>
          </p>
          <p>
            All installmentsmust be paid by their respective deadlines. Participants booking after
            an installment deadline must settle any installmentsalready due at the time of booking.
            The remaining balance must be paid no later than 30 March 2027.
          </p>
          <p>
            For bookings made on or after 30 March 2027, the full outstanding retreat fee is payable
            immediately upon booking.
          </p>

          <p>
            <strong className="font-bold text-[#1f1e1b]">(e) Payment Conditions</strong>
          </p>
          <p>
            The installment option is a payment arrangement and does not change the cancellation and
            refund conditions outlined in Section 5 of these Terms &amp; Conditions.
          </p>
          <p>
            All payments are non-refundable and non-transferable in the event of participant
            cancellation, subject to applicable law and the cancellation provisions of this
            agreement.
          </p>

          <p>
            <strong className="font-bold text-[#1f1e1b]">(f) Additional Charges</strong>
          </p>
          <p>
            Any additional bank charges, currency conversion fees or international transaction fees
            imposed by banks or payment providers are the participant&apos;s responsibility.
          </p>

          <p>
            <strong className="font-bold text-[#1f1e1b]">(g) Late or Missed Payments</strong>
          </p>
          <p>
            Failure to make payments by the specified deadlines may result in cancellation of the
            reservation and the release of the participant&apos;s place to another applicant. Any
            refund entitlement will be determined by the cancellation policy and applicable law.
          </p>
        </div>
      </section>

      {/* 3. What Is Included and Not Included */}
      <section className="mb-7">
        <h3 className="font-bold text-base sm:text-lg text-[#1f1e1b] mb-3">
          3. What Is Included and Not Included
        </h3>
        <p className="mb-3">
          The retreat package includes the services specifically described on our official retreat
          page.
        </p>

        <p className="font-bold text-[#1f1e1b] mb-2">Included in the price:</p>
        <ul className="list-disc pl-5 space-y-1 mb-4 text-[#2e2d29]">
          <li>Twin-shared accommodation throughout the retreat.</li>
          <li>Daily vegetarian meals.</li>
          <li>Ground transportation between Kathmandu and Pokhara, and return.</li>
          <li>Local transportation during the retreat.</li>
          <li>Guided trekking and excursions.</li>
          <li>Daily yoga, meditation and pranayama practices.</li>
          <li>Kirtan and devotional music sessions.</li>
          <li>Lectures and discussions on yoga philosophy.</li>
          <li>Emergency support and assistance from the retreat team.</li>
        </ul>

        <p className="font-bold text-[#1f1e1b] mb-2">Not included in the price:</p>
        <ul className="list-disc pl-5 space-y-1 mb-3 text-[#2e2d29]">
          <li>International flights to and from Nepal.</li>
          <li>
            Optional domestic flights between Kathmandu and Pokhara, should you prefer to travel by
            air instead of the planned ground transportation.
          </li>
          <li>Travel medical insurance and emergency medical coverage.</li>
          <li>Trekking and helicopter evacuation insurance.</li>
          <li>Trip cancellation and travel interruption insurance.</li>
          <li>Nepal visa fees and passport-related expenses.</li>
          <li>Personal trekking equipment, clothing and medication.</li>
          <li>
            Personal expenses, shopping, laundry and additional meals or activities outside the
            organised programme.
          </li>
          <li>Additional accommodation before or after the retreat.</li>
          <li>Single-room accommodation, unless separately arranged and confirmed.</li>
          <li>
            Any additional costs arising from personal circumstances, delays, early departure or
            medical assistance.
          </li>
        </ul>
        <p className="text-xs text-[#4b4941] italic">
          Please contact the organisers if you require clarification about any specific inclusion
          or exclusion before booking.
        </p>
      </section>

      {/* 4. Travel Arrangements and Documentation */}
      <section className="mb-7">
        <h3 className="font-bold text-base sm:text-lg text-[#1f1e1b] mb-3">
          4. Travel Arrangements and Documentation
        </h3>
        <div className="space-y-3">
          <p>
            <strong className="font-bold text-[#1f1e1b]">(a)</strong> Participants are responsible
            for arranging and paying for their international flights to and from Tribhuvan
            International Airport (KTM), Kathmandu, Nepal.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(b)</strong> Participants are responsible
            for ensuring that their passports are valid for at least six months beyond their intended
            arrival date and that they meet all applicable visa and immigration requirements.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(c)</strong> Participants must
            independently verify entry requirements applicable to their nationality and obtain all
            necessary travel documents before departure.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(d)</strong> The retreat team will provide
            relevant information and guidance regarding arrival arrangements and scheduled
            transportation. However, we cannot accept responsibility for delays, missed
            connections, airline cancellations, visa refusals or other disruptions caused by
            independent travel providers or authorities.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(e)</strong> Participants who choose to
            arrange optional domestic flights instead of the included ground transportation must
            coordinate their arrangements with the retreat organisers in advance.
          </p>
        </div>
      </section>

      {/* 5. Cancellation and Refund Policy */}
      <section className="mb-7">
        <h3 className="font-bold text-base sm:text-lg text-[#1f1e1b] mb-3">
          5. Cancellation and Refund Policy
        </h3>
        <p className="mb-3">
          We understand that unexpected circumstances can arise. However, retreat arrangements,
          accommodation, transportation and local services are organised and committed in advance.
          For this reason, the following cancellation policy applies to all participants, regardless
          of the payment method selected.
        </p>

        <div className="space-y-3">
          <p>
            <strong className="font-bold text-[#1f1e1b]">(a) Cancellation Requests</strong>
          </p>
          <p>
            All cancellation requests must be submitted in writing to connect@justprem.com. A
            cancellation becomes effective on the date the organisers receive the written
            notification.
          </p>

          <p>
            <strong className="font-bold text-[#1f1e1b]">
              (b) Non-Refundable Booking Deposit
            </strong>
          </p>
          <p>
            The initial booking payment is considered a non-refundable and non-transferable deposit.
          </p>
          <p>For cancellation purposes, the deposit amounts are:</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Early Bird booking: &euro;660.</li>
            <li>Standard booking: &euro;810.</li>
          </ul>
          <p>
            These amounts represent the first installment of the respective installment plans and apply
            whether the participant chooses full payment or installments.
          </p>

          <p>
            <strong className="font-bold text-[#1f1e1b]">(c) Refund Schedule</strong>
          </p>
          <p>
            The following cancellation and refund schedule applies according to the date on which
            written cancellation is received:
          </p>

          {/* Table 3: Refund Schedule */}
          <div className="my-4 overflow-x-auto rounded border border-[#1f1e1b]/80 bg-[#f4f2ea]/60 shadow-xs">
            <table className="w-full min-w-[320px] sm:min-w-[480px] border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#1f1e1b]/80 bg-[#1f1e1b]/5">
                  <th className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 text-left font-bold text-[#1f1e1b] w-2/5">
                    Cancellation date
                  </th>
                  <th className="p-2.5 sm:p-3 text-left font-bold text-[#1f1e1b] w-3/5">
                    Refund policy
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-[#1f1e1b]/80">
                  <td className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 font-medium text-[#1f1e1b]">
                    Before 30 January 2027
                  </td>
                  <td className="p-2.5 sm:p-3 font-normal text-[#1f1e1b] leading-relaxed">
                    The booking deposit is retained. All additional payments received beyond the
                    deposit will be refunded in full.
                  </td>
                </tr>
                <tr className="border-b border-[#1f1e1b]/80">
                  <td className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 font-medium text-[#1f1e1b]">
                    30 January &ndash; 27 February 2027
                  </td>
                  <td className="p-2.5 sm:p-3 font-normal text-[#1f1e1b] leading-relaxed">
                    The booking deposit is retained. 50% of all additional payments received beyond
                    the deposit will be refunded.
                  </td>
                </tr>
                <tr>
                  <td className="border-r border-[#1f1e1b]/80 p-2.5 sm:p-3 font-medium text-[#1f1e1b]">
                    From 28 February 2027 onwards
                  </td>
                  <td className="p-2.5 sm:p-3 font-normal text-[#1f1e1b] leading-relaxed">
                    No refunds will be provided for payments already made, including the booking
                    deposit and subsequent installments.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <p>
            <strong className="font-bold text-[#1f1e1b]">(d) Outstanding installments</strong>
          </p>
          <p>
            In the event of cancellation, participants are not required to pay any installmentsthat
            have not yet become due as of the effective cancellation date.
          </p>
          <p>
            Any installmentsthat have already fallen due remain payable in accordance with the
            agreed payment schedule. Future installmentswith payment deadlines after the effective
            cancellation date will be cancelled and will not be charged.
          </p>

          <p>
            <strong className="font-bold text-[#1f1e1b]">
              (e) Early Departure and Unused Services
            </strong>
          </p>
          <p>
            Retreat reservations are made for the full duration of the programme. No additional
            refunds or price reductions will be provided for:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Late arrival or early departure.</li>
            <li>Missed activities, excursions or group transportation.</li>
            <li>Unused accommodation or meals.</li>
            <li>Personal decisions not to participate in specific activities.</li>
          </ul>

          <p>
            <strong className="font-bold text-[#1f1e1b]">(f) Transfer of Reservation</strong>
          </p>
          <p>
            Participants who are unable to attend are encouraged to contact the organisers as soon as
            possible. Any request to transfer a reservation to another person requires prior written
            approval from the organisers and may involve additional costs.
          </p>
        </div>
      </section>

      {/* 6. Travel and Cancellation Insurance */}
      <section className="mb-7">
        <h3 className="font-bold text-base sm:text-lg text-[#1f1e1b] mb-3">
          6. Travel and Cancellation Insurance
        </h3>
        <div className="space-y-3">
          <p>
            <strong className="font-bold text-[#1f1e1b]">(a)</strong> Travel insurance is not
            included in the retreat price. We strongly recommend purchasing comprehensive trip
            cancellation insurance to protect your financial investment in the event of unexpected
            illness, injury, travel disruptions or other unforeseen circumstances.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(b)</strong> We strongly recommend
            comprehensive travel medical insurance that explicitly covers:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              Trekking and hiking activities at the maximum altitude of approximately 3,800 metres.
            </li>
            <li>Emergency medical treatment and hospitalisation.</li>
            <li>Emergency helicopter evacuation and mountain rescue.</li>
            <li>Medical repatriation to your home country.</li>
            <li>Trip cancellation and interruption.</li>
            <li>Travel delays, lost luggage and personal belongings.</li>
          </ul>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(c)</strong> Standard travel insurance
            policies may exclude high-altitude trekking, certain outdoor activities or helicopter
            evacuation. Please carefully check the terms and exclusions of your insurance policy
            before purchasing it.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(d)</strong> We particularly recommend
            separate trip cancellation insurance to protect you against unexpected illness, injury,
            travel disruptions or other circumstances that may prevent you from attending.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(e)</strong> The emergency support
            provided by our retreat team refers to assistance and coordination during an emergency.
            It does not constitute medical insurance, guarantee the availability of rescue services
            or cover the financial costs of medical treatment, transportation, rescue or evacuation.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(f)</strong> Participants are encouraged to
            carry a copy of their insurance policy and emergency contact details throughout the
            journey.
          </p>
        </div>
      </section>

      {/* 7. Health, Fitness and High-Altitude Trekking */}
      <section className="mb-7">
        <h3 className="font-bold text-base sm:text-lg text-[#1f1e1b] mb-3">
          7. Health, Fitness and High-Altitude Trekking
        </h3>
        <p className="mb-3">
          This retreat takes place in the Himalayan mountain region and includes trekking, walking
          through villages and forests, uneven trails, steep stone steps and high-altitude
          environments.
        </p>
        <div className="space-y-3">
          <p>
            <strong className="font-bold text-[#1f1e1b]">(a)</strong> Participants must have a
            reasonable level of physical fitness and be comfortable walking for several hours over
            uneven terrain and steep inclines.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(b)</strong> The journey reaches Muktinath
            at approximately 3,800 metres above sea level. High altitude can affect anyone,
            regardless of age, physical fitness or previous trekking experience.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(c)</strong> Participants acknowledge that
            mountain environments involve inherent risks, including altitude-related illness,
            fatigue, dehydration, changing weather, cold temperatures, strong winds, slippery
            surfaces, falling rocks and limited access to medical facilities.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(d)</strong> We strongly recommend
            consulting a qualified healthcare professional before booking to assess your fitness for
            high-altitude travel and trekking.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(e)</strong> Participants must inform the
            organisers in advance of any relevant medical conditions, injuries, physical
            limitations, allergies or dietary requirements that could affect their participation.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(f)</strong> Participants are responsible
            for bringing their personal medication, appropriate clothing and suitable trekking
            equipment.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(g)</strong> Participants must follow the
            instructions of the retreat leaders, local guides and support team throughout all
            trekking and excursion activities.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(h)</strong> The organisers and guides
            reserve the right to modify, postpone or restrict participation in any activity where
            they reasonably consider it necessary for a participant&apos;s safety or the safety of
            the group.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(i)</strong> If a participant is unable to
            continue the trekking route due to health, fitness or other personal circumstances,
            additional accommodation, transportation, medical treatment or evacuation expenses will
            be the participant&apos;s responsibility, unless covered by their insurance or otherwise
            agreed in writing.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(j)</strong> Participants are expected to
            listen to their bodies, communicate any discomfort immediately and avoid pushing
            themselves beyond their physical capabilities.
          </p>
        </div>
      </section>

      {/* 8. Itinerary Changes and Mountain Conditions */}
      <section className="mb-7">
        <h3 className="font-bold text-base sm:text-lg text-[#1f1e1b] mb-3">
          8. Itinerary Changes and Mountain Conditions
        </h3>
        <div className="space-y-3">
          <p>
            <strong className="font-bold text-[#1f1e1b]">(a)</strong> The Himalayas are a dynamic
            natural environment where weather conditions, road accessibility, mountain trails and
            transportation schedules can change unexpectedly.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(b)</strong> The published itinerary
            represents the planned programme and is subject to adjustments where required due to
            weather, road closures, landslides, transportation disruptions, local restrictions,
            safety considerations or other unforeseen circumstances.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(c)</strong> The retreat organisers
            reserve the right to modify the route, accommodation, transportation, activity schedule
            or specific destinations when necessary.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(d)</strong> Any changes will be made with
            the safety and well-being of participants as the primary consideration, while making
            reasonable efforts to preserve the overall experience and purpose of the retreat.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(e)</strong> Changes to the itinerary that
            arise from circumstances beyond our reasonable control do not automatically entitle
            participants to a refund.
          </p>
        </div>
      </section>

      {/* 9. Cancellation or Changes by the Organisers */}
      <section className="mb-7">
        <h3 className="font-bold text-base sm:text-lg text-[#1f1e1b] mb-3">
          9. Cancellation or Changes by the Organisers
        </h3>
        <div className="space-y-3">
          <p>
            <strong className="font-bold text-[#1f1e1b]">(a)</strong> The organisers reserve the
            right to cancel or postpone the retreat where necessary due to operational, safety or
            unforeseen circumstances.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(b)</strong> In the event that the
            organisers cancel the retreat before its scheduled commencement for reasons within their
            control, participants will receive a refund of the retreat payments made directly to the
            organisers.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(c)</strong> In situations involving force
            majeure, the organisers will communicate the available alternatives, which may include
            rescheduling, a transfer to another retreat or other appropriate arrangements, subject to
            applicable law.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(d)</strong> Refunds or other remedies
            will be handled in accordance with applicable law and the circumstances of the
            cancellation.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(e)</strong> The organisers are not
            responsible for independent travel arrangements, including international flights,
            separately purchased transport, personal accommodation or other expenses booked by
            participants.
          </p>
        </div>
      </section>

      {/* 10. Force Majeure */}
      <section className="mb-7">
        <h3 className="font-bold text-base sm:text-lg text-[#1f1e1b] mb-3">
          10. Force Majeure
        </h3>
        <p className="mb-3">
          <strong className="font-bold text-[#1f1e1b]">(a)</strong> Force majeure refers to
          circumstances beyond the reasonable control of the organisers that prevent or significantly
          affect the delivery of the retreat. Such circumstances may include:
        </p>
        <ul className="list-disc pl-5 space-y-1 mb-3 text-[#2e2d29]">
          <li>Natural disasters, earthquakes, landslides and extreme weather.</li>
          <li>Floods, severe storms or dangerous mountain conditions.</li>
          <li>Pandemics, epidemics or public health emergencies.</li>
          <li>Government restrictions, border closures or travel bans.</li>
          <li>War, civil unrest, terrorism or political instability.</li>
          <li>Strikes, transportation disruptions or other major service interruptions.</li>
        </ul>
        <div className="space-y-3">
          <p>
            <strong className="font-bold text-[#1f1e1b]">(b)</strong> In such circumstances, the
            organisers may modify, postpone or cancel all or part of the programme where reasonably
            necessary.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(c)</strong> The organisers will make
            reasonable efforts to communicate changes promptly and explore practical alternatives.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(d)</strong> Any applicable refunds,
            credits or other remedies will be determined in accordance with the circumstances and
            applicable law.
          </p>
        </div>
      </section>

      {/* 11. Conduct and Responsibilities of Participants */}
      <section className="mb-7">
        <h3 className="font-bold text-base sm:text-lg text-[#1f1e1b] mb-3">
          11. Conduct and Responsibilities of Participants
        </h3>
        <div className="space-y-3">
          <p>
            <strong className="font-bold text-[#1f1e1b]">(a)</strong> Participants are expected to
            treat other guests, retreat leaders, guides, local communities and service providers
            with respect and consideration.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(b)</strong> Participants must respect
            local customs, religious traditions, sacred places, cultural practices and the natural
            environment.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(c)</strong> Participants are expected to
            follow the group&apos;s schedule, comply with reasonable instructions from the retreat
            team and behave responsibly during all activities.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(d)</strong> The organisers reserve the
            right to remove any participant whose behaviour is disruptive, abusive, dangerous or
            seriously compromises the safety or experience of others.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(e)</strong> In such circumstances, no
            refund will be provided for unused retreat services, subject to applicable law. Any
            additional expenses arising from removal from the programme will be the
            participant&apos;s responsibility.
          </p>
        </div>
      </section>

      {/* 12. Personal Belongings and Property */}
      <section className="mb-7">
        <h3 className="font-bold text-base sm:text-lg text-[#1f1e1b] mb-3">
          12. Personal Belongings and Property
        </h3>
        <div className="space-y-3">
          <p>
            <strong className="font-bold text-[#1f1e1b]">(a)</strong> Participants are responsible
            for the security and safety of their personal belongings throughout the retreat.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(b)</strong> We recommend keeping
            passports, money, travel documents, electronic devices and valuables secure.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(c)</strong> The organisers cannot accept
            responsibility for the loss, theft or damage of personal belongings, except where
            responsibility cannot legally be excluded.
          </p>
        </div>
      </section>

      {/* 13. Photography and Videography */}
      <section className="mb-7">
        <h3 className="font-bold text-base sm:text-lg text-[#1f1e1b] mb-3">
          13. Photography and Videography
        </h3>
        <div className="space-y-3">
          <p>
            <strong className="font-bold text-[#1f1e1b]">(a)</strong> By attending the retreat,
            you grant the organisers permission to capture photographs and videos of you during the
            retreat. These materials may be used for promotional purposes, including social media,
            website content, advertising and printed materials, with or without your name attached,
            and without additional compensation. You waive any right to review or approve the final
            photographs, videos or other content in which you appear, to the extent permitted by
            applicable law.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(b)</strong> If you prefer not to be
            photographed or filmed, or do not wish your images to be used for promotional purposes,
            please notify the organisers in writing prior to the retreat.
          </p>
        </div>
      </section>

      {/* 14. Privacy Policy */}
      <section className="mb-7">
        <h3 className="font-bold text-base sm:text-lg text-[#1f1e1b] mb-3">
          14. Privacy Policy
        </h3>
        <div className="space-y-3">
          <p>
            <strong className="font-bold text-[#1f1e1b]">(a)</strong> Your personal information
            will be used solely for retreat-related communications, bookings and administration, and
            will not be shared with third parties without your consent, unless required by law.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(b)</strong> By booking, you consent to
            receiving emails or messages related to the retreat and future retreat offerings. You
            may opt out of receiving promotional communications at any time.
          </p>
        </div>
      </section>

      {/* 15. Governing Law and Jurisdiction */}
      <section className="mb-7">
        <h3 className="font-bold text-base sm:text-lg text-[#1f1e1b] mb-3">
          15. Governing Law and Jurisdiction
        </h3>
        <div className="space-y-3">
          <p>
            <strong className="font-bold text-[#1f1e1b]">(a)</strong> These Terms and Conditions
            shall be governed by and interpreted in accordance with the laws of the country or state
            where the retreat is hosted or where the organising company is registered.
          </p>
          <p>
            <strong className="font-bold text-[#1f1e1b]">(b)</strong> Any disputes arising under or
            in connection with these Terms and Conditions shall be subject to the exclusive
            jurisdiction of the courts of that jurisdiction.
          </p>
        </div>
      </section>

      {/* Thank You for Joining Us */}
      <div className="mt-10 border-t border-[#aaa794]/60 pt-6 text-center text-[#2e2d29] space-y-2">
        <p className="font-bold text-base sm:text-lg text-[#1f1e1b]">
          Thank You for Joining Us
        </p>
        <p>We&apos;re truly happy that you&apos;ve chosen to be part of this journey with us!</p>
        <p>
          We&apos;re looking forward to sharing this experience with you, a journey not only through
          the Himalayas, but also inwards.
        </p>
        <p className="font-medium text-[#1f1e1b] pt-1">
          Thank you for being part of it. We can&apos;t wait to welcome you!
        </p>
      </div>
    </div>
  );
}

