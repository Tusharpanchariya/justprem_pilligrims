import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const NOT_SAVED = 'Your message could not be saved. Please try again, or write to connect@justprem.in.';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { name, firstName, lastName, email, phone, formType, subscribeNews, message } = body;

    const fullName = (name || `${firstName || ''} ${lastName || ''}`).trim() || 'Visitor';

    const { error } = await supabase.from('Retreat_enquiries').insert({
      name: fullName,
      email: email || '',
      phone: phone || (subscribeNews ? 'Newsletter Subscribed' : ''),
      country: 'Website Connect Form',
      payment_method: formType || message || 'General Enquiry',
    });

    if (error) {
      console.error('[connect] Not saved:', error.code);
      return NextResponse.json({ success: false, error: NOT_SAVED }, { status: 503 });
    }

    return NextResponse.json({ success: true, message: 'Inquiry received successfully' });
  } catch (err: any) {
    console.error('[connect] Error:', err);
    return NextResponse.json({ success: false, error: NOT_SAVED }, { status: 500 });
  }
}
