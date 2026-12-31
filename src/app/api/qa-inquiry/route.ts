import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const NOT_SAVED = 'Your message could not be saved. Please try again, or write to connect@justprem.in.';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { name, email, question } = body;

    if (!email || !question) {
      return NextResponse.json(
        { success: false, error: 'Email and question are required.' },
        { status: 400 }
      );
    }

    const { error: sbError } = await supabase.from('Retreat_enquiries').insert({
      name: name || 'Anonymous Guest',
      email: email,
      phone: 'Q&A FAQ Form',
      country: 'Nepal Pilgrimage Q&A',
      payment_method: `Q&A Question: ${question}`,
    });

    if (sbError) {
      console.error('[qa-inquiry] Not saved:', sbError.code);
      return NextResponse.json({ success: false, error: NOT_SAVED }, { status: 503 });
    }

    return NextResponse.json({
      success: true,
      message: 'Your question has been received. Our team will get back to you shortly.',
    });
  } catch (err: any) {
    console.error('Error handling Q&A inquiry:', err);
    return NextResponse.json(
      { success: false, error: NOT_SAVED },
      { status: 500 }
    );
  }
}
