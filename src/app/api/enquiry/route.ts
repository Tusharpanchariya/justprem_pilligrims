import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const NOT_SAVED = 'Your message could not be saved. Please try again, or write to connect@justprem.in.';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { name, email, phone, country, paymentMethod } = body;

    if (!name || !email) {
      return NextResponse.json(
        { success: false, error: 'Name and email are required.' },
        { status: 400 }
      );
    }

    // Try inserting into Supabase
    let insertError: any = null;
    try {
      const { error } = await supabase.from('Retreat_enquiries').insert({
        name: (name || '').trim(),
        email: (email || '').trim(),
        phone: (phone || '').trim(),
        country: (country || '').trim(),
        payment_method: paymentMethod || 'paypal',
      });
      insertError = error;
    } catch (err) {
      insertError = err;
    }

    if (insertError) {
      console.error('[enquiry] Not saved:', insertError.code || insertError);
      return NextResponse.json({ success: false, error: NOT_SAVED }, { status: 503 });
    }

    // Attempt to trigger email edge function if available
    if (paymentMethod === 'wise') {
      try {
        await supabase.functions.invoke('send-Retreat-email', {
          body: {
            name: (name || '').trim(),
            email: (email || '').trim(),
            phone: (phone || '').trim(),
            country: (country || '').trim(),
            paymentMethod: paymentMethod,
          },
        });
      } catch (fnErr) {
        console.warn('Supabase send-Retreat-email warning:', fnErr);
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Enquiry received successfully',
    });
  } catch (error: any) {
    console.error('API /api/enquiry error:', error);
    return NextResponse.json(
      { success: false, error: NOT_SAVED },
      { status: 500 }
    );
  }
}
